import { backoffFactor, clamp, MAX_DELAY_MS, MIN_DELAY_MS, nextDelayMs } from '@/core/schedule';

describe('clamp', () => {
  it('segura nas duas pontas e devolve o valor no meio', () => {
    expect(clamp(5, 10, 20)).toBe(10);
    expect(clamp(25, 10, 20)).toBe(20);
    expect(clamp(15, 10, 20)).toBe(15);
  });
});

describe('backoffFactor', () => {
  it('vale 1 sem falha', () => {
    expect(backoffFactor(0)).toBe(1);
    expect(backoffFactor(-1)).toBe(1);
  });

  it('dobra por falha até o teto de 8×', () => {
    expect(backoffFactor(1)).toBe(2);
    expect(backoffFactor(2)).toBe(4);
    expect(backoffFactor(3)).toBe(8);
    expect(backoffFactor(10)).toBe(8);
  });
});

describe('nextDelayMs', () => {
  it('sem jitter devolve o intervalo', () => {
    expect(nextDelayMs({ intervalMs: 60_000, jitterMs: 0 })).toBe(60_000);
  });

  it('aplica o jitter na faixa [-jitterMs, +jitterMs]', () => {
    const input = { intervalMs: 60_000, jitterMs: 10_000 };
    expect(nextDelayMs(input, () => 0)).toBe(50_000);
    expect(nextDelayMs(input, () => 0.5)).toBe(60_000);
    expect(nextDelayMs(input, () => 1)).toBe(70_000);
  });

  it('clampa no piso quando o jitter é maior que o intervalo', () => {
    // É o caso que o gate do M2 exige: jitter > interval não pode produzir
    // delay negativo nem abaixo do piso.
    expect(nextDelayMs({ intervalMs: 45_000, jitterMs: 60_000 }, () => 0)).toBe(MIN_DELAY_MS);
    expect(nextDelayMs({ intervalMs: MIN_DELAY_MS, jitterMs: 90_000 }, () => 0)).toBe(MIN_DELAY_MS);
  });

  it('nunca cai abaixo do piso, varrendo a faixa inteira do RNG', () => {
    const amostras = 200;
    for (let i = 0; i <= amostras; i++) {
      const delay = nextDelayMs({ intervalMs: 31_000, jitterMs: 120_000 }, () => i / amostras);
      expect(delay).toBeGreaterThanOrEqual(MIN_DELAY_MS);
      expect(delay).toBeLessThanOrEqual(MAX_DELAY_MS);
    }
  });

  it('clampa no teto de um dia', () => {
    expect(nextDelayMs({ intervalMs: MAX_DELAY_MS, jitterMs: 60_000 }, () => 1)).toBe(MAX_DELAY_MS);
  });

  it('multiplica o intervalo pelo backoff das falhas seguidas', () => {
    const base = { intervalMs: 60_000, jitterMs: 0 };
    expect(nextDelayMs({ ...base, consecutiveFailures: 1 })).toBe(120_000);
    expect(nextDelayMs({ ...base, consecutiveFailures: 2 })).toBe(240_000);
    expect(nextDelayMs({ ...base, consecutiveFailures: 9 })).toBe(480_000);
  });

  it('devolve inteiro, porque `when` do alarme é em ms', () => {
    const delay = nextDelayMs({ intervalMs: 60_000, jitterMs: 7_777 }, () => 0.3333);
    expect(Number.isInteger(delay)).toBe(true);
  });
});
