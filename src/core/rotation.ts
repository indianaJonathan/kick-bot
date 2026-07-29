import type { Rng } from './schedule';
import type { Config, EmoteRef, RotationItem } from './types';

export type RotationPick = { item: RotationItem; nextCursor: number };

export type RotationInput = Pick<Config, 'rotation' | 'cursor' | 'order'>;

/** Cursor sempre dentro da faixa, inclusive se a rotação encolheu. */
export function normalizeCursor(cursor: number, length: number): number {
  if (length <= 0 || !Number.isFinite(cursor)) return 0;
  return ((Math.trunc(cursor) % length) + length) % length;
}

/**
 * Próximo item habilitado, e onde o cursor deve ficar depois dele. `null`
 * quando não há nada habilitado — quem chama trata como "não há o que enviar",
 * não como erro.
 */
export function pickNext(
  { rotation, cursor, order }: RotationInput,
  rng: Rng = Math.random,
): RotationPick | null {
  const start = normalizeCursor(cursor, rotation.length);

  if (order === 'random') {
    const enabled = rotation.filter((item) => item.enabled);
    // `rng()` pode devolver 1 quando injetado em teste; Math.min segura o índice.
    const item = enabled[Math.min(Math.floor(rng() * enabled.length), enabled.length - 1)];
    if (!item) return null;
    // Ordem aleatória não consome o cursor: ele fica normalizado, pronto para o
    // dia em que o usuário voltar para 'sequential'.
    return { item, nextCursor: start };
  }

  for (let step = 0; step < rotation.length; step++) {
    const at = (start + step) % rotation.length;
    const item = rotation[at];
    if (item?.enabled) return { item, nextCursor: (at + 1) % rotation.length };
  }
  return null;
}

// --- edição da rotação. Chaveada por `emote.id`, sem `itemId` separado.

export function isInRotation(rotation: RotationItem[], emoteId: string): boolean {
  return rotation.some((item) => item.emote.id === emoteId);
}

/** Idempotente: o mesmo emote não entra duas vezes. Novo item entra habilitado. */
export function addToRotation(rotation: RotationItem[], emote: EmoteRef): RotationItem[] {
  if (isInRotation(rotation, emote.id)) return rotation;
  return [...rotation, { emote, enabled: true }];
}

export function removeFromRotation(rotation: RotationItem[], emoteId: string): RotationItem[] {
  return rotation.filter((item) => item.emote.id !== emoteId);
}

export function toggleRotationItem(rotation: RotationItem[], emoteId: string): RotationItem[] {
  return rotation.map((item) =>
    item.emote.id === emoteId ? { ...item, enabled: !item.enabled } : item,
  );
}
