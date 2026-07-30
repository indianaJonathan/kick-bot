import { isChannelSaved } from '@/core/channels';
import { appendLog } from '@/core/log';
import { nextDelayMs } from '@/core/schedule';
import type { Channels, Config, Power, Runtime, Status } from '@/core/types';
import { channelSlugFromUrl } from '@/kick/channel';
import { HEARTBEAT_INTERVAL_MS } from '@/messaging';
import { channels, config, power, runtime } from '@/storage';
import { armTick, clearTick, getTickAlarm } from './alarm';
import { paintBadge } from './badge';
import { getTab } from './binding';
import { serialize } from './serial';

/** Três ciclos de silêncio antes de declarar a aba muda — é o que tolera o F5. */
export const HEARTBEAT_TOLERANCE = 3;
export const HEARTBEAT_STALE_MS = HEARTBEAT_INTERVAL_MS * HEARTBEAT_TOLERANCE;

/**
 * A invariante que o teste afirma:
 * `alarms.get('KICK_TICK') !== undefined ⟺ status ∈ {ARMED, SENDING}`.
 *
 * `SENDING` entra porque o tick rearma **antes** de enviar: se o SW morrer no
 * meio de um envio, a cadência não morre com ele.
 */
export function shouldHaveAlarm(status: Status): boolean {
  return status === 'ARMED' || status === 'SENDING';
}

type Decision = { status: Status; detail?: string };

/**
 * Puro: recebe o estado em vez de ler. É a tabela de desligamento automático do
 * plano, e cada saída bloqueada carrega o motivo que vai para o log e para a
 * tela.
 */
export function decide(
  pwr: Power,
  rt: Runtime,
  tab: { url?: string } | null,
  savedChannels: Channels,
  now: number,
): Decision {
  // Grudento de propósito: nunca insistir contra uma parede. Sai só por comando
  // do usuário, que zera as falhas e incrementa o epoch.
  if (rt.status === 'PAUSED_ERRORS') return { status: 'PAUSED_ERRORS' };
  if (!pwr.on) return { status: 'IDLE' };
  if (!rt.binding) return { status: 'BLOCKED_NO_TAB', detail: 'nenhuma aba atachada' };
  // A whitelist vale continuamente, não só no momento de ligar: tirar o canal
  // da lista com o bot rodando para o bot.
  if (!isChannelSaved(savedChannels, rt.binding.channelSlug)) {
    return {
      status: 'BLOCKED_CHANNEL_NOT_SAVED',
      detail: `"${rt.binding.channelSlug}" saiu da sua lista de canais`,
    };
  }
  if (!tab) return { status: 'BLOCKED_NO_TAB', detail: 'a aba foi fechada' };

  const slug = channelSlugFromUrl(tab.url);
  if (slug !== rt.binding.channelSlug) {
    // A transição mais perigosa, e falha fechada: a Kick é SPA, então seguir
    // sozinho passaria a postar no chat de outro canal, em silêncio.
    return {
      status: 'BLOCKED_CHANNEL_MISMATCH',
      detail: `a aba está em "${slug ?? 'nenhum canal'}", e o bot foi atachado a "${rt.binding.channelSlug}"`,
    };
  }
  if (rt.lastHeartbeatAt === null || now - rt.lastHeartbeatAt > HEARTBEAT_STALE_MS) {
    return { status: 'BLOCKED_NO_TAB', detail: 'a aba parou de responder' };
  }
  if (!rt.username) return { status: 'BLOCKED_LOGIN' };
  if (rt.probe && !rt.probe.ok) {
    return { status: 'BLOCKED_ADAPTER', detail: 'seletor obrigatório não resolveu' };
  }

  // Preserva SENDING: quem devolve para ARMED é o fim do tick.
  return { status: rt.status === 'SENDING' ? 'SENDING' : 'ARMED' };
}

/**
 * ÚNICA função que cria ou limpa o alarme, e a única chamadora de `alarm.ts`.
 * Idempotente: chamar 100 vezes produz um alarme.
 *
 * Não reagenda um alarme que já existe — se reagendasse, o heartbeat de 15s
 * empurraria o próximo tick para sempre e o bot nunca enviaria nada.
 *
 * Roda na fila de `serial.ts`, a mesma dos comandos: reconcile faz
 * leitura-modificação-escrita do runtime, e sem a fila compartilhada ele apaga o
 * binding que um `powerOn` concorrente acabou de gravar.
 */
export function reconcile(reason: string, opcoes: ReconcileOptions = {}): Promise<Runtime> {
  return serialize(() => aplicar(reason, opcoes));
}

export type ReconcileOptions = {
  /**
   * Força reagendar mesmo havendo alarme. Use **só** quando a cadência em si
   * mudou (intervalo, jitter): sem isso, mexer no intervalo só valeria a partir
   * do próximo tick.
   *
   * Fora desse caso, jamais: o heartbeat chama `reconcile` a cada 15s, e
   * reagendar em toda chamada empurraria o tick para sempre.
   */
  rearm?: boolean;
};

async function aplicar(reason: string, opcoes: ReconcileOptions): Promise<Runtime> {
  const [pwr, cfg, rt, lista] = await Promise.all([
    power.getValue(),
    config.getValue(),
    runtime.getValue(),
    channels.getValue(),
  ]);
  const tab = rt.binding ? await getTab(rt.binding.tabId) : null;
  const now = Date.now();
  const decision = decide(pwr, rt, tab, lista, now);

  let nextFireAt: number | null = null;
  if (shouldHaveAlarm(decision.status)) {
    // `create()` com nome existente substitui, então rearmar não precisa limpar.
    const existente = opcoes.rearm ? undefined : await getTickAlarm();
    if (existente) {
      nextFireAt = existente.scheduledTime;
    } else {
      nextFireAt = now + nextDelayMs({ ...cfg, consecutiveFailures: rt.consecutiveFailures });
      await armTick(nextFireAt);
    }
  } else {
    await clearTick();
  }

  const mudou = rt.status !== decision.status;
  const next: Runtime = {
    ...rt,
    status: decision.status,
    nextFireAt,
    log:
      mudou && decision.status !== 'ARMED' && decision.status !== 'IDLE'
        ? appendLog(rt.log, {
            at: now,
            kind: 'blocked',
            status: decision.status,
            detail: decision.detail,
          })
        : rt.log,
  };

  await runtime.setValue(next);
  // O badge é espelho, não estado: se pintar falhar, o estado já está gravado e
  // deixar a rejeição subir transformaria um erro cosmético em ciclo perdido.
  try {
    await paintBadge(next.status);
  } catch (erro) {
    console.error('[kick-chat-bot] não consegui pintar o badge', erro);
  }
  if (mudou) {
    console.debug(
      `[kick-chat-bot] ${rt.status} → ${next.status} (${reason})`,
      decision.detail ?? '',
    );
  }
  return next;
}

/**
 * Avanço de cursor é escrita interna do tick e **não** conta como mudança do
 * usuário: se contasse, cada tick incrementaria o epoch e invalidaria o
 * seguinte.
 */
export function isUserFacingConfigChange(prev: Config, next: Config): boolean {
  return (
    prev.intervalMs !== next.intervalMs ||
    prev.jitterMs !== next.jitterMs ||
    prev.order !== next.order ||
    JSON.stringify(prev.rotation) !== JSON.stringify(next.rotation)
  );
}
