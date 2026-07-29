import { emoteImageSelector } from '../emotes';
import { TOKEN_PREFIX } from '../protocol';

/**
 * Confirmação de envio. O observer é armado **antes** do submit — se fosse
 * depois, a mensagem poderia aparecer no intervalo e a confirmação se perderia.
 *
 * Casa por **conteúdo** (autor + `img` do emote esperado), nunca por posição: a
 * lista de mensagens da Kick é virtualizada, com `div[data-index]` reposicionado
 * por `translateY` e nós reciclados — medido no M1.
 */

export const CONFIRM_TIMEOUT_MS = 6_000;

export type Confirmation =
  /** Emote renderizado como imagem: é o sucesso de verdade. */
  | { kind: 'rendered'; src: string }
  /** A mensagem saiu, mas com o token como texto literal. */
  | { kind: 'literal'; text: string }
  | { kind: 'timeout' };

export type Watcher = { done: Promise<Confirmation>; cancel: () => void };

export type WatchOptions = {
  messageList: Element;
  /** Nosso próprio nome, para não confirmar com a mensagem de outra pessoa. */
  username: string;
  emoteId: string;
  timeoutMs?: number;
};

export function watchForSend({
  messageList,
  username,
  emoteId,
  timeoutMs = CONFIRM_TIMEOUT_MS,
}: WatchOptions): Watcher {
  let encerrar: (() => void) | undefined;

  const done = new Promise<Confirmation>((resolve) => {
    const observador = new MutationObserver((mutacoes) => {
      for (const mutacao of mutacoes) {
        for (const no of mutacao.addedNodes) {
          if (!(no instanceof Element)) continue;
          const texto = no.textContent ?? '';
          // Mensagem de outra pessoa não confirma o nosso envio.
          if (!texto.includes(username)) continue;

          const imagem = no.querySelector(emoteImageSelector(emoteId));
          if (imagem) {
            finalizar({ kind: 'rendered', src: imagem.getAttribute('src') ?? '' });
            return;
          }
          if (texto.includes(TOKEN_PREFIX)) {
            finalizar({ kind: 'literal', text: texto.slice(0, 120) });
            return;
          }
        }
      }
    });

    const cronometro = setTimeout(() => finalizar({ kind: 'timeout' }), timeoutMs);

    function finalizar(resultado: Confirmation): void {
      clearTimeout(cronometro);
      observador.disconnect();
      resolve(resultado);
    }

    encerrar = () => finalizar({ kind: 'timeout' });
    observador.observe(messageList, { childList: true, subtree: true });
  });

  return { done, cancel: () => encerrar?.() };
}
