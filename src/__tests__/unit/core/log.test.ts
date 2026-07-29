import { appendLog, LOG_LIMIT } from '@/core/log';
import type { LogEntry } from '@/core/types';

function entrada(at: number): LogEntry {
  return { at, kind: 'sent', emoteName: `e${at}`, confirmed: true };
}

describe('appendLog', () => {
  it('acrescenta no fim sem mutar a lista original', () => {
    const original: LogEntry[] = [entrada(1)];
    const novo = appendLog(original, entrada(2));
    expect(novo.map((e) => e.at)).toEqual([1, 2]);
    expect(original).toHaveLength(1);
  });

  it('descarta pela frente ao passar do limite', () => {
    let log: LogEntry[] = [];
    for (let i = 1; i <= LOG_LIMIT + 10; i++) log = appendLog(log, entrada(i));
    expect(log).toHaveLength(LOG_LIMIT);
    expect(log[0]?.at).toBe(11);
    expect(log.at(-1)?.at).toBe(LOG_LIMIT + 10);
  });
});
