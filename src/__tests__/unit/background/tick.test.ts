import { fakeBrowser } from 'wxt/testing/fake-browser';
import { MAX_CONSECUTIVE_FAILURES, runTick } from '@/background/tick';
import type { Channels, Config, EmoteRef, Power, Runtime } from '@/core/types';
import type { SendResult } from '@/messaging';
import { channels, config, DEFAULT_CONFIG, IDLE_RUNTIME, power, runtime } from '@/storage';

const { sendMessageMock } = vi.hoisted(() => ({ sendMessageMock: vi.fn() }));

vi.mock('@/messaging', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/messaging')>()),
  sendMessage: sendMessageMock,
}));

const LIGADO: Power = { on: true, since: 1 };
const SALVOS: Channels = [{ slug: 'canal', addedAt: 1, verifiedAt: 1 }];

function emote(id: string): EmoteRef {
  return {
    id,
    name: `emote${id}`,
    imageUrl: `https://files.kick.com/emotes/${id}/fullsize`,
    kind: 'global',
    subscribersOnly: false,
  };
}

function comRotacao(over: Partial<Config> = {}): Config {
  return {
    ...DEFAULT_CONFIG,
    rotation: [
      { emote: emote('1'), enabled: true },
      { emote: emote('2'), enabled: true },
    ],
    ...over,
  };
}

function atachado(tabId: number, over: Partial<Runtime> = {}): Runtime {
  return {
    ...IDLE_RUNTIME,
    status: 'ARMED',
    binding: { tabId, channelSlug: 'canal', boundAt: 1 },
    username: 'eu',
    lastHeartbeatAt: Date.now(),
    ...over,
  };
}

/** Aba na Kick, canal na lista e runtime atachado: o cenário em que o tick envia. */
async function semearPronto(
  cfg: Config = comRotacao(),
  rt: Partial<Runtime> = {},
  pwr: Power = LIGADO,
): Promise<number> {
  const aba = await fakeBrowser.tabs.create({ url: 'https://kick.com/canal' });
  const tabId = aba.id ?? 1;
  await power.setValue(pwr);
  await config.setValue(cfg);
  await channels.setValue(SALVOS);
  await runtime.setValue(atachado(tabId, rt));
  return tabId;
}

function responderEnvio(resultado: SendResult | Error): void {
  sendMessageMock.mockImplementation(async () => {
    if (resultado instanceof Error) throw resultado;
    return resultado;
  });
}

beforeEach(() => {
  sendMessageMock.mockReset();
});

describe('runTick', () => {
  it('com power desligado não envia, só reconcilia', async () => {
    await semearPronto(comRotacao(), {}, { on: false, since: null });
    await runTick();

    expect(sendMessageMock).not.toHaveBeenCalled();
    expect((await runtime.getValue()).status).toBe('IDLE');
  });

  it('em PAUSED_ERRORS não envia — sair da parede é comando do usuário', async () => {
    await semearPronto(comRotacao(), { status: 'PAUSED_ERRORS' });
    await runTick();

    expect(sendMessageMock).not.toHaveBeenCalled();
    expect((await runtime.getValue()).status).toBe('PAUSED_ERRORS');
  });

  it('sem rotação habilitada rearma e sai sem sujar o log', async () => {
    await semearPronto(comRotacao({ rotation: [{ emote: emote('1'), enabled: false }] }));
    await runTick();

    expect(sendMessageMock).not.toHaveBeenCalled();
    const rt = await runtime.getValue();
    expect(rt.status).toBe('ARMED');
    expect(rt.log).toHaveLength(0);
  });

  it('envia o emote do cursor, avança o cursor e registra o envio', async () => {
    const tabId = await semearPronto();
    responderEnvio({ ok: true, confirmed: true });

    await runTick();

    expect(sendMessageMock).toHaveBeenCalledWith('performSend', emote('1'), tabId);
    expect((await config.getValue()).cursor).toBe(1);
    const rt = await runtime.getValue();
    expect(rt).toMatchObject({ status: 'ARMED', consecutiveFailures: 0 });
    expect(rt.log).toEqual([
      { at: expect.any(Number), kind: 'sent', emoteName: 'emote1', confirmed: true },
    ]);
  });

  it('na falha não avança o cursor e conta a falha', async () => {
    await semearPronto();
    responderEnvio({ ok: false, failure: 'ADAPTER_BROKEN', detail: 'composer sumiu' });

    await runTick();

    expect((await config.getValue()).cursor).toBe(0);
    const rt = await runtime.getValue();
    expect(rt).toMatchObject({ status: 'ARMED', consecutiveFailures: 1 });
    expect(rt.log[0]).toMatchObject({
      kind: 'failed',
      emoteName: 'emote1',
      failure: 'ADAPTER_BROKEN',
      detail: 'composer sumiu',
    });
  });

  it('RPC que lança vira falha UNKNOWN em vez de derrubar o tick', async () => {
    await semearPronto();
    responderEnvio(new Error('sem receptor'));

    await runTick();

    const rt = await runtime.getValue();
    expect(rt.consecutiveFailures).toBe(1);
    expect(rt.log[0]).toMatchObject({ kind: 'failed', failure: 'UNKNOWN' });
  });

  it('três falhas seguidas param o bot', async () => {
    await semearPronto(comRotacao(), { consecutiveFailures: MAX_CONSECUTIVE_FAILURES - 1 });
    responderEnvio({ ok: false, failure: 'UNKNOWN' });

    await runTick();

    const rt = await runtime.getValue();
    expect(rt).toMatchObject({ status: 'PAUSED_ERRORS', consecutiveFailures: 3 });
    // Invariante do reconcile: parado não tem alarme armado.
    expect(await fakeBrowser.alarms.get('KICK_TICK')).toBeUndefined();
  });

  it('descarta o resultado de um tick residual quando o epoch mudou no meio', async () => {
    await semearPronto();
    sendMessageMock.mockImplementation(async () => {
      // Um toggle do usuário no meio do envio: o epoch avança.
      const atual = await runtime.getValue();
      await runtime.setValue({ ...atual, epoch: atual.epoch + 1 });
      return { ok: true, confirmed: true } satisfies SendResult;
    });

    await runTick();

    expect((await runtime.getValue()).log).toHaveLength(0);
  });

  it('não roda dois ticks sobrepostos: um envio lento não gera dois envios', async () => {
    await semearPronto();
    let resolver: (r: SendResult) => void = () => {};
    sendMessageMock.mockImplementation(
      () =>
        new Promise<SendResult>((resolve) => {
          resolver = resolve;
        }),
    );

    const primeiro = runTick();
    await vi.waitFor(() => expect(sendMessageMock).toHaveBeenCalled());
    const segundo = runTick();
    resolver({ ok: true, confirmed: false });
    await Promise.all([primeiro, segundo]);

    expect(sendMessageMock).toHaveBeenCalledTimes(1);
  });

  it('não envia quando o reconcile do início do tick bloqueia', async () => {
    // Aba fechada entre o alarme e o tick: o reconcile derruba para BLOCKED_NO_TAB.
    await power.setValue(LIGADO);
    await config.setValue(comRotacao());
    await channels.setValue(SALVOS);
    await runtime.setValue(atachado(4242));

    await runTick();

    expect(sendMessageMock).not.toHaveBeenCalled();
    expect((await runtime.getValue()).status).toBe('BLOCKED_NO_TAB');
  });
});
