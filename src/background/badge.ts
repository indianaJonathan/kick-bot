import { browser } from 'wxt/browser';
import type { Status } from '@/core/types';

const LIGADO = { text: 'ON', color: '#53fc18' };
const ALERTA = { text: '!', color: '#f59e0b' };
const APAGADO = { text: '', color: '#000000' };

/**
 * O badge existe porque o popup fica fechado quase sempre: é o único lugar onde
 * um bloqueio aparece sem o usuário ir procurar.
 */
export function badgeFor(status: Status): { text: string; color: string } {
  if (status === 'ARMED' || status === 'SENDING') return LIGADO;
  if (status === 'IDLE') return APAGADO;
  return ALERTA;
}

export async function paintBadge(status: Status): Promise<void> {
  const { text, color } = badgeFor(status);
  await browser.action.setBadgeText({ text });
  await browser.action.setBadgeBackgroundColor({ color });
}
