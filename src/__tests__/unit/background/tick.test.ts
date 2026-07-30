import { fakeBrowser } from 'wxt/testing/fake-browser';
import { TICK_ALARM } from '@/background/alarm';
import { MAX_CONSECUTIVE_FAILURES, runTick } from '@/background/tick';
import type { Runtime } from '@/core/types';
import { channels, config, DEFAULT_CONFIG, IDLE_RUNTIME, power, runtime } from '@/storage';

/**
 * O que se afirma aqui é o contrário de silêncio: uma exceção no meio do ciclo
 * tem que virar entrada no log, falha contada e alarme coerente com o status —
 * antes ela rejeitava dentro de um `void runTick()` e o bot parava sem motivo em
 * lugar nenhum.
 */

const EMOTE = {
  id: '1',
  name: 'emote',
  imageUrl: 'https://files.kick.com/emotes/1/fullsize',
  kind: 'global' as const,
  subscribersOnly: false,
};

function atachado(over: Partial<Runtime> = {}): Runtime {
  return {
    ...IDLE_RUNTIME,
    status: 'ARMED',
    binding: { tabId: 1, channelSlug: 'canal', boundAt: 1 },
    username: 'eu',
    lastHeartbeatAt: Date.now(),
    ...over,
  };
}

async function semear(rt: Runtime): Promise<void> {
  await fakeBrowser.tabs.create({ url: 'https://kick.com/canal' });
  await channels.setValue([{ slug: 'canal', addedAt: 1, verifiedAt: 1 }]);
  await power.setValue({ on: true, since: 1 });
  await config.setValue({ ...DEFAULT_CONFIG, rotation: [{ emote: EMOTE, enabled: true }] });
  await runtime.setValue(rt);
}

/** Uma rejeição só: o `reconcile` da recuperação precisa do storage de volta. */
function derrubarPrimeiraLeitura(): void {
  vi.spyOn(power, 'getValue').mockRejectedValueOnce(new Error('storage caiu'));
}

describe('runTick com exceção no ciclo', () => {
  it('registra o motivo no log e conta a falha', async () => {
    await semear(atachado());
    derrubarPrimeiraLeitura();

    await runTick();

    const rt = await runtime.getValue();
    expect(rt.consecutiveFailures).toBe(1);
    expect(rt.log).toContainEqual(
      expect.objectContaining({ kind: 'error', detail: 'storage caiu' }),
    );
  });

  it('deixa o alarme coerente com o status em vez de perder a cadência', async () => {
    await semear(atachado());
    derrubarPrimeiraLeitura();

    await runTick();

    expect(await fakeBrowser.alarms.get(TICK_ALARM)).toBeDefined();
    expect((await runtime.getValue()).status).toBe('ARMED');
  });

  it('pausa e limpa o alarme na enésima falha seguida', async () => {
    await semear(atachado({ consecutiveFailures: MAX_CONSECUTIVE_FAILURES - 1 }));
    derrubarPrimeiraLeitura();

    await runTick();

    const rt = await runtime.getValue();
    expect(rt.status).toBe('PAUSED_ERRORS');
    expect(await fakeBrowser.alarms.get(TICK_ALARM)).toBeUndefined();
  });
});
