import type { Channels, SavedChannel } from './types';

/**
 * A lista de canais é whitelist: ligar o bot só é possível num canal que está
 * aqui. Isso substitui a tentativa de adivinhar pela URL se uma página é canal
 * — a detecção agora só sugere, e quem autoriza é esta lista.
 *
 * Puro: operações sobre a lista, sempre devolvendo lista nova.
 */

export function findChannel(list: Channels, slug: string): SavedChannel | undefined {
  return list.find((canal) => canal.slug === slug);
}

export function isChannelSaved(list: Channels, slug: string): boolean {
  return findChannel(list, slug) !== undefined;
}

/** Idempotente: canal já salvo não duplica nem perde o `addedAt` original. */
export function addChannel(list: Channels, slug: string, at: number): Channels {
  if (isChannelSaved(list, slug)) return list;
  return [...list, { slug, addedAt: at, verifiedAt: null }];
}

export function removeChannel(list: Channels, slug: string): Channels {
  return list.filter((canal) => canal.slug !== slug);
}

/**
 * Marca que o canal foi visto de verdade: aba nele, content script respondendo
 * e usuário logado. É o que distingue um slug digitado à mão de um confirmado.
 */
export function markVerified(list: Channels, slug: string, at: number): Channels {
  return list.map((canal) => (canal.slug === slug ? { ...canal, verifiedAt: at } : canal));
}
