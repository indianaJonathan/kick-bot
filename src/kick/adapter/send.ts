import type { EmoteRef } from '@/core/types';
import type { SendResult } from '@/messaging';
import { encodeEmote } from '../protocol';
import { composeToken, readPayload } from './compose';
import { describeBroken, probeDom } from './probe';
import { submit } from './submit';
import { watchForSend } from './verify';

export type SendContext = {
  /** Injetável para o fixture; em produção é o `document` da aba. */
  root?: ParentNode;
  /** `null` quando o content script não conseguiu ler o username. */
  username: string | null;
  /** Injetável só para teste não esperar os 6s do caminho sem confirmação. */
  confirmTimeoutMs?: number;
};

/**
 * Um envio, ponta a ponta: probe → compõe → submete → confirma.
 *
 * Sobre a classificação de falha: só devolvemos o que sabemos observar —
 * `ADAPTER_BROKEN`, `NOT_LOGGED_IN` e `UNKNOWN`. **Não há classificador de slow
 * mode** porque ninguém mediu como o slow mode se manifesta no DOM da Kick, e
 * inventar seletor para isso seria adivinhação. Quando acontecer ao vivo, o
 * `detail` do log carrega a evidência crua, e aí o classificador nasce com base
 * em medição — igual a todo o resto do adaptador.
 */
export async function performSend(emote: EmoteRef, ctx: SendContext): Promise<SendResult> {
  const { report, found } = probeDom(ctx.root ?? document);
  if (!report.ok) {
    return { ok: false, failure: 'ADAPTER_BROKEN', detail: describeBroken(report) };
  }
  if (!ctx.username) {
    return { ok: false, failure: 'NOT_LOGGED_IN', detail: 'sem username nesta aba' };
  }

  const composer = found.composer as HTMLElement;
  const messageList = found.messageList as Element;
  const token = encodeEmote(emote);

  // Armado ANTES de compor e submeter: se fosse depois, a mensagem poderia
  // aparecer no intervalo e a confirmação se perderia.
  const observador = watchForSend({
    messageList,
    username: ctx.username,
    emoteId: emote.id,
    timeoutMs: ctx.confirmTimeoutMs,
  });

  try {
    const composto = await composeToken(composer, token);
    if (!composto.ok) {
      return { ok: false, failure: 'ADAPTER_BROKEN', detail: composto.detail };
    }

    const enviado = await submit({
      composer,
      sendButton: (found.sendButton as HTMLElement | undefined) ?? null,
      suggestionPanel: found.suggestionPanel ?? null,
      token,
    });
    if (!enviado.ok) {
      return { ok: false, failure: 'UNKNOWN', detail: enviado.detail };
    }

    const confirmacao = await observador.done;
    if (confirmacao.kind === 'rendered') return { ok: true, confirmed: true };
    if (confirmacao.kind === 'literal') {
      return {
        ok: false,
        failure: 'UNKNOWN',
        detail: `a mensagem saiu sem renderizar o emote: "${confirmacao.text}"`,
      };
    }

    // Sem confirmação. O composer ter esvaziado é sucesso **presumido**, e vai
    // marcado como não confirmado justamente para não parecer sucesso real.
    if (readPayload(composer) === '') return { ok: true, confirmed: false };
    return {
      ok: false,
      failure: 'UNKNOWN',
      detail: 'nada apareceu no chat e o composer não esvaziou',
    };
  } finally {
    observador.cancel();
  }
}
