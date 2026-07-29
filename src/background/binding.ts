import { browser } from 'wxt/browser';
import { isChannelSaved, markVerified } from '@/core/channels';
import type { Binding } from '@/core/types';
import { channelSlugFromUrl, isKickHost } from '@/kick/channel';
import { type ActiveChannel, type Heartbeat, sendMessage } from '@/messaging';
import { channels, power, runtime } from '@/storage';
import { serialize } from './serial';

/**
 * O binding é explícito e nunca implícito: a aba é capturada quando o usuário
 * liga o toggle, e **nunca** escolhida automaticamente entre várias — é assim
 * que se spammeia o chat de um estranho.
 *
 * Este módulo não importa `reconcile`. Quem chama um comando daqui chama
 * `reconcile()` em seguida; é o que evita import circular.
 */

/** `tabs.get` rejeita no Chrome e devolve `undefined` no fakeBrowser. */
export async function getTab(tabId: number) {
  try {
    return (await browser.tabs.get(tabId)) ?? null;
  } catch {
    return null;
  }
}

export async function ping(tabId: number): Promise<Heartbeat | null> {
  try {
    return await sendMessage('ping', undefined, tabId);
  } catch {
    return null;
  }
}

/** Evita o Chrome descartar a aba atachada por inatividade. */
async function setAutoDiscardable(tabId: number, value: boolean): Promise<void> {
  try {
    await browser.tabs.update(tabId, { autoDiscardable: value });
  } catch {
    return; // a aba já foi; não há o que reverter
  }
}

type BindResult =
  | { ok: true; binding: Binding; heartbeat: Heartbeat }
  | { ok: false; reason: string };

export async function bindTab(tabId: number): Promise<BindResult> {
  const tab = await getTab(tabId);
  if (!tab) return { ok: false, reason: 'A aba não existe mais.' };

  const slug = channelSlugFromUrl(tab.url);
  if (!slug) return { ok: false, reason: 'A aba não está numa página de canal da Kick.' };

  // A trava principal: fora da lista não liga. Substitui a tentativa de deduzir
  // pela URL se a página é canal — quem autoriza é a lista do usuário.
  if (!isChannelSaved(await channels.getValue(), slug)) {
    return { ok: false, reason: `Adicione "${slug}" à sua lista de canais antes de ligar.` };
  }

  const beat = await ping(tabId);
  if (!beat) {
    return { ok: false, reason: 'O content script não respondeu. Recarregue a página da Kick.' };
  }
  if (beat.slug !== slug) {
    return { ok: false, reason: `A aba diz estar em "${beat.slug}" e a URL, em "${slug}".` };
  }
  if (!beat.username) return { ok: false, reason: 'Você não está logado na Kick nesta aba.' };

  await setAutoDiscardable(tabId, false);
  return { ok: true, binding: { tabId, channelSlug: slug, boundAt: Date.now() }, heartbeat: beat };
}

export async function unbindTab(binding: Binding | null): Promise<void> {
  if (!binding) return;
  await setAutoDiscardable(binding.tabId, true);
}

/**
 * Comando do popup. O `epoch++` é o que descarta tick residual e o que
 * destrava um `PAUSED_ERRORS` — sair da parede é decisão do usuário.
 */
export function powerOn(tabId: number): Promise<{ ok: boolean; reason?: string }> {
  // Tudo dentro da fila: a escrita de `channels` aqui dispara `channels.watch` →
  // `reconcile`, e sem a fila esse reconcile apagava o binding gravado logo
  // acima. Nada de `reconcile()` aqui dentro — quem chama é o entrypoint.
  return serialize(async () => {
    const result = await bindTab(tabId);
    if (!result.ok) return { ok: false, reason: result.reason };

    const rt = await runtime.getValue();
    const now = Date.now();
    await runtime.setValue({
      ...rt,
      status: 'ARMED',
      epoch: rt.epoch + 1,
      binding: result.binding,
      consecutiveFailures: 0,
      username: result.heartbeat.username,
      probe: result.heartbeat.probe,
      lastHeartbeatAt: now,
    });
    await power.setValue({ on: true, since: now });
    // Bind funcionou: o canal deixa de ser "digitado à mão" e passa a confirmado.
    await channels.setValue(
      markVerified(await channels.getValue(), result.binding.channelSlug, now),
    );
    return { ok: true };
  });
}

/**
 * Canal da aba ativa, para o popup sugerir. Não decide nada: se a aba não é da
 * Kick, não sugere.
 *
 * A detecção é por URL, e continua não sabendo distinguir um canal de uma página
 * como `/browse` — as duas são caminho de um segmento. Isso é aceitável porque
 * nada entra na lista sem confirmação do usuário, e nada liga fora da lista.
 */
export async function activeChannel(): Promise<ActiveChannel> {
  // `lastFocusedWindow` em vez de `currentWindow`: no service worker não há
  // janela corrente.
  const [aba] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  if (!aba?.id || !aba.url) return { detected: false, reason: 'no-tab' };
  if (!isKickHost(aba.url)) return { detected: false, reason: 'not-kick' };
  const slug = channelSlugFromUrl(aba.url);
  if (!slug) return { detected: false, reason: 'not-a-channel' };
  return {
    detected: true,
    tabId: aba.id,
    slug,
    saved: isChannelSaved(await channels.getValue(), slug),
  };
}

export function powerOff(): Promise<void> {
  return serialize(powerOffInterno);
}

/** Sem fila: só para quem já está dentro dela. */
async function powerOffInterno(): Promise<void> {
  {
    const rt = await runtime.getValue();
    await unbindTab(rt.binding);
    await power.setValue({ on: false, since: null });
    await runtime.setValue({
      ...rt,
      status: 'IDLE',
      epoch: rt.epoch + 1,
      binding: null,
      consecutiveFailures: 0,
      nextFireAt: null,
      lastHeartbeatAt: null,
    });
  }
}

/**
 * Cura o estado no cold start do service worker: `local:power` sobrevive a
 * reinício do navegador e a recarga da extensão, mas o binding vive em
 * `session:` e não. "Ligado sem aba atachada" é estado que o usuário não pediu,
 * então desliga limpo.
 *
 * Entra na fila de forma **síncrona**, para ficar na frente de qualquer
 * `reconcile` que um listener dispare — senão esse reconcile enxerga o estado
 * transitório e grava "nenhuma aba atachada" no log, poluindo o painel de
 * Atividade com um motivo que não foi o que aconteceu.
 */
export function healStartupState(): Promise<void> {
  return serialize(async () => {
    const [pwr, rt] = await Promise.all([power.getValue(), runtime.getValue()]);
    if (pwr.on && !rt.binding) await powerOffInterno();
  });
}
