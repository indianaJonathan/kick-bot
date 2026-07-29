import { browser } from 'wxt/browser';

/**
 * Nome fixo, e é isso que mata a falha nº 1 por construção: a API de alarmes é
 * um mapa por nome, então `create()` com nome existente **substitui**. Dois
 * agendadores concorrentes são impossíveis por semântica da API, não por
 * convenção nossa.
 */
export const TICK_ALARM = 'KICK_TICK';

/**
 * ÚNICO módulo do projeto que toca a API de alarme (ver `AGENTS.md`).
 * `armTick` e `clearTick` só podem ser chamados por `reconcile()`. `onTick` é
 * registro de listener, não agendamento — por isso o entrypoint pode chamá-lo.
 */

export async function getTickAlarm() {
  return await browser.alarms.get(TICK_ALARM);
}

export async function armTick(whenMs: number): Promise<void> {
  // `when` em vez de `delayInMinutes`: valor abaixo de 0.5 loga warning a cada
  // tick. One-shot em vez de periódico porque o jitter exige recalcular o delay
  // a cada ciclo, e alarme periódico reancora depois de sleep, gerando drift.
  await browser.alarms.create(TICK_ALARM, { when: whenMs });
}

export async function clearTick(): Promise<void> {
  await browser.alarms.clear(TICK_ALARM);
}

export function onTick(handler: () => void): void {
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === TICK_ALARM) handler();
  });
}
