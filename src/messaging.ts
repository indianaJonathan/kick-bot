import { defineExtensionMessaging } from '@webext-core/messaging';
import type { EmoteRef, ProbeReport, SendFailure } from './core/types';

/**
 * Cadência do heartbeat. Vive aqui porque é contrato entre os dois lados: o
 * content script emite nesse ritmo e o SW calcula a tolerância a partir dele.
 */
export const HEARTBEAT_INTERVAL_MS = 15_000;

/**
 * O que o content script reporta — na resposta do `ping` e a cada ciclo de
 * heartbeat. `username: null` significa deslogado.
 */
export type Heartbeat = {
  slug: string | null;
  username: string | null;
  /** Preenchido a partir do M4, quando o probe existir. */
  probe: ProbeReport | null;
};

export type SendResult =
  | { ok: true; confirmed: boolean }
  | { ok: false; failure: SendFailure; detail?: string };

export type FetchEmotesResult = { ok: true; emotes: EmoteRef[] } | { ok: false; reason: string };

/**
 * Canal detectado na aba ativa, para o popup sugerir. `detected: false` cobre os
 * três casos em que não há o que sugerir, com o motivo, para o popup poder dizer
 * qual é.
 */
export type ActiveChannel =
  | { detected: false; reason: 'no-tab' | 'not-kick' | 'not-a-channel' }
  | { detected: true; tabId: number; slug: string; saved: boolean };

type Protocol = {
  /** SW → content script */
  ping(): Heartbeat;
  performSend(emote: EmoteRef): SendResult;
  /**
   * popup → content script. Sai daqui, e não do service worker, porque a rota
   * responde 403 do Cloudflare fora do navegador.
   *
   * Devolve resultado em vez de lançar, para o popup distinguir "a Kick recusou
   * a rota" de "o content script não está nesta aba" — que têm consertos
   * diferentes e não podem virar a mesma mensagem opaca.
   */
  fetchEmotes(slug: string): FetchEmotesResult;
  /** content script → SW */
  heartbeat(data: Heartbeat): void;
  /** popup → SW. O popup nunca agenda nada; só manda comando e lê o storage. */
  powerOn(tabId: number): { ok: boolean; reason?: string };
  powerOff(): void;
  activeChannel(): ActiveChannel;
};

export const { sendMessage, onMessage } = defineExtensionMessaging<Protocol>();
