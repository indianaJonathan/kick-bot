import { config, DEFAULT_CONFIG, IDLE_RUNTIME, power, runtime } from '@/storage';

// storage.ts é declarativo, mas a API do WXT é fácil de usar errado — e o
// `session:` precisa existir no fakeBrowser para os testes do M3 valerem algo.
// Estes testes existem para provar as duas coisas, não por cobertura.

describe('storage', () => {
  it('devolve os defaults quando nada foi gravado', async () => {
    expect(await config.getValue()).toEqual(DEFAULT_CONFIG);
    expect(await power.getValue()).toEqual({ on: false, since: null });
  });

  it('grava e lê de volta em local:', async () => {
    await config.setValue({ ...DEFAULT_CONFIG, intervalMs: 90_000, order: 'random' });
    const lido = await config.getValue();
    expect(lido.intervalMs).toBe(90_000);
    expect(lido.order).toBe('random');
  });

  it('grava e lê de volta em session:', async () => {
    expect(await runtime.getValue()).toEqual(IDLE_RUNTIME);
    await runtime.setValue({ ...IDLE_RUNTIME, status: 'ARMED', epoch: 3 });
    expect(await runtime.getValue()).toMatchObject({ status: 'ARMED', epoch: 3 });
  });

  it('o reset do fakeBrowser isola cada teste', async () => {
    // Se o setup não resetasse, o intervalMs de 90s do teste acima vazaria.
    expect((await config.getValue()).intervalMs).toBe(DEFAULT_CONFIG.intervalMs);
    expect((await runtime.getValue()).status).toBe('IDLE');
  });
});
