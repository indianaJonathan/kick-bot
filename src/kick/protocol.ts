import type { EmoteRef } from '@/core/types';

/**
 * Fonte ÚNICA do formato de mensagem — nenhum outro arquivo conhece o token
 * (ver `AGENTS.md`).
 *
 * Confirmado em produção no spike do M1: o token vai literal dentro do `content`
 * da mensagem, e a Kick renderiza como imagem. Tanto o picker nativo quanto a
 * composição programática produzem exatamente esta string.
 */
export function encodeEmote(emote: Pick<EmoteRef, 'id' | 'name'>): string {
  return `[emote:${emote.id}:${emote.name}]`;
}

/**
 * Prefixo do token. Serve para detectar o caso ruim: a mensagem apareceu no chat
 * com o token **como texto literal**, ou seja, não renderizou.
 */
export const TOKEN_PREFIX = '[emote:';
