import { storage } from '#imports';
import type { Channels, Config, EmoteCatalog, Power, Runtime } from './core/types';

// Os defaults abaixo são devolvidos por referência pelo `fallback` do WXT.
// Tratar como imutáveis: atualizar sempre criando objeto novo (`{ ...atual }`).

export const DEFAULT_CONFIG: Config = {
  rotation: [],
  cursor: 0,
  intervalMs: 60_000,
  jitterMs: 5_000,
  order: 'sequential',
};

export const POWER_OFF: Power = { on: false, since: null };

export const IDLE_RUNTIME: Runtime = {
  status: 'IDLE',
  epoch: 0,
  binding: null,
  nextFireAt: null,
  consecutiveFailures: 0,
  username: null,
  probe: null,
  lastHeartbeatAt: null,
  log: [],
};

export const EMOTE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * `version: 1` declarado agora para que migração fique disponível se um dia
 * precisar. Não há migração escrita, e não vai haver especulativa.
 */
export const config = storage.defineItem<Config>('local:config', {
  fallback: DEFAULT_CONFIG,
  version: 1,
});

export const power = storage.defineItem<Power>('local:power', {
  fallback: POWER_OFF,
  version: 1,
});

/** Whitelist de canais. Ligar fora dela é impossível — ver `core/channels.ts`. */
export const channels = storage.defineItem<Channels>('local:channels', {
  fallback: [],
  version: 1,
});

/**
 * `session` é em memória: **sobrevive à terminação do service worker**, morre
 * com a sessão do navegador e nunca vai a disco. É o que faz o SW se curar
 * sozinho sem persistir estado de execução.
 */
export const runtime = storage.defineItem<Runtime>('session:runtime', {
  fallback: IDLE_RUNTIME,
});

/**
 * Catálogo inteiro numa entrada, não uma por canal: sem os emotes do canal ele
 * não depende do canal. `null` até a primeira busca.
 */
export const emoteCache = storage.defineItem<EmoteCatalog | null>('local:emoteCache', {
  fallback: null,
  version: 1,
});
