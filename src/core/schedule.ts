import type { Config } from './types';

/**
 * Piso nosso, não da API: `alarms` não impõe mínimo com a extensão carregada
 * unpacked, e é sempre assim que esta roda. Abaixo de 30s é território de rate
 * limit, não de configuração.
 */
export const MIN_DELAY_MS = 30_000;

export const MAX_DELAY_MS = 24 * 60 * 60 * 1000;

/** Teto do backoff: 8× o intervalo configurado. */
export const MAX_BACKOFF = 8;

/** Injetável para o jitter ser testável. */
export type Rng = () => number;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** 2^falhas, limitado a `MAX_BACKOFF`. Sem falha, fator 1. */
export function backoffFactor(consecutiveFailures: number): number {
  if (consecutiveFailures <= 0) return 1;
  return Math.min(2 ** consecutiveFailures, MAX_BACKOFF);
}

export type ScheduleInput = Pick<Config, 'intervalMs' | 'jitterMs'> & {
  consecutiveFailures?: number;
};

/**
 * Delay do próximo tick, em ms inteiros (vai para `alarms.create({ when })`).
 *
 * O clamp vem **depois** do jitter de propósito: clampar antes deixaria o
 * jitter empurrar o resultado abaixo do piso.
 */
export function nextDelayMs(
  { intervalMs, jitterMs, consecutiveFailures = 0 }: ScheduleInput,
  rng: Rng = Math.random,
): number {
  const base = intervalMs * backoffFactor(consecutiveFailures);
  const jitter = jitterMs === 0 ? 0 : (rng() * 2 - 1) * jitterMs;
  return clamp(Math.round(base + jitter), MIN_DELAY_MS, MAX_DELAY_MS);
}
