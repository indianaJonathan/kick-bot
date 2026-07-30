import { browser } from 'wxt/browser';
import { defineBackground } from '#imports';
import { onTick } from '@/background/alarm';
import { activeChannel, healStartupState, powerOff, powerOn } from '@/background/binding';
import { dispatch } from '@/background/dispatch';
import { isUserFacingConfigChange, reconcile } from '@/background/reconcile';
import { updateRuntime } from '@/background/serial';
import { runTick } from '@/background/tick';
import { onMessage } from '@/messaging';
import { channels, config, power, runtime } from '@/storage';

/**
 * Só fiação: cada origem de evento chama `reconcile()` ou `runTick()`, e
 * nenhuma decisão de agendamento vive aqui.
 */
export default defineBackground(() => {
  onTick(() => dispatch('tick', runTick));

  browser.runtime.onInstalled.addListener(() =>
    dispatch('onInstalled', () => reconcile('onInstalled')),
  );
  // Rearma depois de reinício do navegador, independente de persistAcrossSessions.
  browser.runtime.onStartup.addListener(() => dispatch('onStartup', () => reconcile('onStartup')));

  browser.tabs.onRemoved.addListener((tabId) => {
    dispatch('aba fechada', async () => {
      const rt = await runtime.getValue();
      if (rt.binding?.tabId === tabId) await reconcile('aba fechada');
    });
  });

  // Dispara também em navegação de SPA (pushState), que é como a Kick troca de
  // canal sem reload. O heartbeat de 15s é a rede de segurança disso.
  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (!changeInfo.url) return;
    dispatch('URL da aba mudou', async () => {
      const rt = await runtime.getValue();
      if (rt.binding?.tabId === tabId) await reconcile('URL da aba mudou');
    });
  });

  onMessage('heartbeat', async ({ data, sender }) => {
    const agora = Date.now();
    const depois = await updateRuntime((atual) =>
      // Heartbeat de aba não atachada é ignorado: o binding é explícito.
      atual.binding && sender.tab?.id === atual.binding.tabId
        ? { ...atual, lastHeartbeatAt: agora, username: data.username, probe: data.probe }
        : atual,
    );
    if (depois.lastHeartbeatAt === agora) await reconcile('heartbeat');
  });

  onMessage('powerOn', async ({ data }) => {
    const resultado = await powerOn(data);
    await reconcile('powerOn');
    return resultado;
  });

  onMessage('powerOff', async () => {
    await powerOff();
    await reconcile('powerOff');
  });

  onMessage('activeChannel', () => activeChannel());

  // O storage é a fonte de verdade: o popup edita config e o SW reage, em vez
  // de o popup mandar comando para cada campo.
  config.watch((novo, antigo) => {
    if (antigo && !isUserFacingConfigChange(antigo, novo)) return;
    dispatch('config mudou', async () => {
      await updateRuntime((atual) => ({ ...atual, epoch: atual.epoch + 1 }));
      // `rearm`: mexer no intervalo tem que valer agora, não no ciclo seguinte.
      await reconcile('config mudou', { rearm: true });
    });
  });

  // Tirar da lista o canal em que o bot está rodando tem que parar o bot: a
  // whitelist vale continuamente, não só no momento de ligar.
  channels.watch(() => dispatch('lista de canais mudou', () => reconcile('lista de canais mudou')));

  // Cold start do SW: um service worker terminado se cura sozinho aqui. A cura
  // entra na fila agora, de forma síncrona, para vir antes dos reconciles que os
  // listeners acima venham a disparar.
  const curado = healStartupState();
  dispatch('cold start', () => curado.then(() => reconcile('cold start')));
});
