import type { LogEntry } from './types';

/** Ring buffer do log de execução, mostrado no painel de status do popup. */
export const LOG_LIMIT = 50;

/** Acrescenta ao fim e descarta o excedente pela frente. Não muta a entrada. */
export function appendLog(log: LogEntry[], entry: LogEntry, limit = LOG_LIMIT): LogEntry[] {
  const next = [...log, entry];
  return next.length > limit ? next.slice(next.length - limit) : next;
}
