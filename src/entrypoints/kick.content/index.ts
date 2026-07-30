import { defineContentScript } from '#imports';
import type { ProbeReport } from '@/core/types';
import { probeDom } from '@/kick/adapter/probe';
import { performSend } from '@/kick/adapter/send';
import { channelSlugFromUrl } from '@/kick/channel';
import { fetchChannelEmotes } from '@/kick/emotes';
import {
  type FetchEmotesResult,
  HEARTBEAT_INTERVAL_MS,
  type Heartbeat,
  onMessage,
  sendMessage,
} from '@/messaging';

/** A cada quantos ciclos reconsultar quem está logado (1 min). */
const CICLOS_POR_CONSULTA_DE_USUARIO = 4;

/**
 * Executor sem relógio: não tem timer que envie nada, só responde RPC e reporta
 * heartbeat. Ser declarativo é o que conserta a falha nº 2 — reload reinjeta
 * sozinho, o tabId continua o mesmo e o binding segue valendo.
 *
 * Toda a lógica vive em `kick/adapter/`; aqui é fiação.
 */
export default defineContentScript({
  matches: ['https://kick.com/*'],
  async main() {
    let username: string | null = null;
    let jaViComposer = false;

    /**
     * Antes de o chat montar, "não achei o composer" não é quebra — é página
     * carregando. Reportar isso viraria `BLOCKED_ADAPTER` a cada F5 e derrubaria
     * a cadência, que é exatamente a falha nº 2. Então até ver o composer uma
     * vez, o probe é reportado como desconhecido.
     */
    function medirProbe(): ProbeReport | null {
      const { report, found } = probeDom();
      if (found.composer) jaViComposer = true;
      return report.ok || jaViComposer ? report : null;
    }

    const beat = (): Heartbeat => ({
      slug: channelSlugFromUrl(location.href),
      username,
      probe: medirProbe(),
    });

    // Handlers primeiro, para um ping que chegue durante o await abaixo não se perder.
    onMessage('ping', () => beat());
    onMessage('performSend', ({ data }) => performSend(data, { username }));
    onMessage('fetchEmotes', async ({ data }): Promise<FetchEmotesResult> => {
      try {
        return { ok: true, emotes: await fetchChannelEmotes(data) };
      } catch (erro) {
        return { ok: false, reason: erro instanceof Error ? erro.message : String(erro) };
      }
    });

    // Web Lock isenta a aba de congelamento; WebSocket não isenta. Nunca resolve.
    void navigator.locks.request('kick-chat-bot-awake', () => new Promise<never>(() => undefined));

    await consultarUsuario();
    void enviarHeartbeat();

    let ciclos = 0;
    setInterval(() => {
      void (async () => {
        ciclos += 1;
        // Reconsulta de vez em quando, ou sempre que parece deslogado.
        if (username === null || ciclos % CICLOS_POR_CONSULTA_DE_USUARIO === 0) {
          await consultarUsuario();
        }
        await enviarHeartbeat();
      })();
    }, HEARTBEAT_INTERVAL_MS);

    /**
     * `/api/v1/user` devolve a conta inteira, com e-mail, telefone e afins.
     * Lemos **só** o `username`, e nada disso é persistido.
     *
     * Deslogado e "a rota não respondeu" não são a mesma coisa, e tratar os dois
     * como `null` fazia o popup dizer `Parado: você não está logado` por causa de
     * um 500 ou de um blip de rede — motivo errado na tela é pior que motivo
     * nenhum. Só 401/403 e resposta sem `username` significam deslogado; qualquer
     * outra falha mantém o último valor conhecido, e quem denuncia é a falha de
     * envio, com o motivo cru no log.
     */
    async function consultarUsuario(): Promise<void> {
      try {
        const resposta = await fetch('/api/v1/user', { headers: { accept: 'application/json' } });
        if (resposta.status === 401 || resposta.status === 403) {
          username = null;
          return;
        }
        if (!resposta.ok) {
          console.warn(`[kick-chat-bot] /api/v1/user respondeu ${resposta.status}`);
          return;
        }
        const corpo: unknown = await resposta.json();
        const valor = (corpo as { username?: unknown } | null)?.username;
        username = typeof valor === 'string' ? valor : null;
      } catch (erro) {
        console.warn('[kick-chat-bot] /api/v1/user falhou; mantendo o último username', erro);
      }
    }

    /**
     * Falhar aqui é rotina — service worker dormindo ou extensão recarregada — e
     * o próximo ciclo resolve, então não há o que tratar. Mas o erro também pode
     * vir do handler do SW, que roda `reconcile()`: engolir sem dizer nada
     * apagava a única evidência desse caso.
     */
    async function enviarHeartbeat(): Promise<void> {
      try {
        await sendMessage('heartbeat', beat());
      } catch (erro) {
        console.debug('[kick-chat-bot] heartbeat não chegou ao service worker', erro);
      }
    }
  },
});
