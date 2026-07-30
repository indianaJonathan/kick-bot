import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  activeChannel,
  bindTab,
  getTab,
  ping,
  powerOff,
  powerOn,
  unbindTab,
} from '@/background/binding';
import type { Channels } from '@/core/types';
import type { Heartbeat } from '@/messaging';
import { channels, IDLE_RUNTIME, power, runtime } from '@/storage';

const { sendMessageMock } = vi.hoisted(() => ({ sendMessageMock: vi.fn() }));

vi.mock('@/messaging', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/messaging')>()),
  sendMessage: sendMessageMock,
}));

const SALVOS: Channels = [{ slug: 'canal', addedAt: 1, verifiedAt: null }];

function beat(over: Partial<Heartbeat> = {}): Heartbeat {
  return { slug: 'canal', username: 'eu', probe: null, ...over };
}

/** Responde ao `ping` do bind; qualquer outra mensagem é erro de teste. */
function responderPing(heartbeat: Heartbeat | Error): void {
  sendMessageMock.mockImplementation(async (tipo: string) => {
    if (tipo !== 'ping') throw new Error(`mensagem inesperada: ${tipo}`);
    if (heartbeat instanceof Error) throw heartbeat;
    return heartbeat;
  });
}

/** `tabs.query` do fakeBrowser não filtra por `lastFocusedWindow`. */
function abasAtivas(abas: Array<{ id?: number; url?: string }>): void {
  vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue(abas as never);
}

async function criarAba(url = 'https://kick.com/canal'): Promise<number> {
  const aba = await fakeBrowser.tabs.create({ url });
  return aba.id ?? 1;
}

beforeEach(() => {
  sendMessageMock.mockReset();
  // Os spies são sobre o `fakeBrowser`, que é o mesmo objeto entre testes.
  vi.restoreAllMocks();
});

describe('getTab', () => {
  it('devolve a aba existente e null quando ela não existe', async () => {
    const tabId = await criarAba();
    expect(await getTab(tabId)).toMatchObject({ id: tabId });
    expect(await getTab(4242)).toBeNull();
  });
});

describe('ping', () => {
  it('devolve o heartbeat da aba', async () => {
    responderPing(beat());
    expect(await ping(1)).toEqual(beat());
  });

  it('devolve null quando o content script não responde, em vez de lançar', async () => {
    responderPing(new Error('sem receptor'));
    expect(await ping(1)).toBeNull();
  });
});

describe('bindTab', () => {
  it('recusa aba que não existe mais', async () => {
    expect(await bindTab(4242)).toEqual({ ok: false, reason: 'A aba não existe mais.' });
  });

  it('recusa aba fora de uma página de canal', async () => {
    const tabId = await criarAba('https://kick.com/video/123');
    expect(await bindTab(tabId)).toMatchObject({ ok: false });
  });

  it('recusa canal fora da lista — a trava contra postar no chat de um estranho', async () => {
    const tabId = await criarAba();
    await channels.setValue([]);
    responderPing(beat());

    const r = await bindTab(tabId);
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.reason).toContain('canal');
    // Nem chega a falar com a aba: a lista é conferida antes.
    expect(sendMessageMock).not.toHaveBeenCalled();
  });

  it('recusa quando o content script não responde', async () => {
    const tabId = await criarAba();
    await channels.setValue(SALVOS);
    responderPing(new Error('sem receptor'));
    expect(await bindTab(tabId)).toMatchObject({ ok: false });
  });

  it('recusa quando a aba diz estar em outro canal que a URL', async () => {
    const tabId = await criarAba();
    await channels.setValue(SALVOS);
    responderPing(beat({ slug: 'outro' }));

    const r = await bindTab(tabId);
    expect(r.ok === false && r.reason).toContain('outro');
  });

  it('recusa usuário deslogado', async () => {
    const tabId = await criarAba();
    await channels.setValue(SALVOS);
    responderPing(beat({ username: null }));

    const r = await bindTab(tabId);
    expect(r.ok === false && r.reason).toContain('logado');
  });

  it('atacha e protege a aba do descarte por inatividade', async () => {
    const tabId = await criarAba();
    await channels.setValue(SALVOS);
    responderPing(beat());
    const update = vi.spyOn(fakeBrowser.tabs, 'update');

    const r = await bindTab(tabId);
    expect(r).toMatchObject({ ok: true, binding: { tabId, channelSlug: 'canal' } });
    expect(update).toHaveBeenCalledWith(tabId, { autoDiscardable: false });
  });
});

describe('unbindTab', () => {
  it('devolve a aba ao descarte automático', async () => {
    const tabId = await criarAba();
    const update = vi.spyOn(fakeBrowser.tabs, 'update');
    await unbindTab({ tabId, channelSlug: 'canal', boundAt: 1 });
    expect(update).toHaveBeenCalledWith(tabId, { autoDiscardable: true });
  });

  it('sem binding não mexe em aba nenhuma', async () => {
    const update = vi.spyOn(fakeBrowser.tabs, 'update');
    await unbindTab(null);
    expect(update).not.toHaveBeenCalled();
  });

  it('não quebra quando a aba já foi fechada', async () => {
    await expect(
      unbindTab({ tabId: 4242, channelSlug: 'canal', boundAt: 1 }),
    ).resolves.toBeUndefined();
  });
});

describe('powerOn', () => {
  it('grava binding, liga o power e confirma o canal na lista', async () => {
    const tabId = await criarAba();
    await channels.setValue(SALVOS);
    responderPing(beat({ probe: { at: 1, ok: true, entries: [] } }));

    expect(await powerOn(tabId)).toEqual({ ok: true });

    const rt = await runtime.getValue();
    expect(rt).toMatchObject({
      status: 'ARMED',
      username: 'eu',
      consecutiveFailures: 0,
      binding: { tabId, channelSlug: 'canal' },
    });
    // O epoch avança para descartar tick residual e destravar PAUSED_ERRORS.
    expect(rt.epoch).toBe(IDLE_RUNTIME.epoch + 1);
    expect(rt.lastHeartbeatAt).not.toBeNull();
    expect((await power.getValue()).on).toBe(true);
    expect((await channels.getValue())[0]?.verifiedAt).not.toBeNull();
  });

  it('destrava um PAUSED_ERRORS: é decisão do usuário sair da parede', async () => {
    const tabId = await criarAba();
    await channels.setValue(SALVOS);
    await runtime.setValue({ ...IDLE_RUNTIME, status: 'PAUSED_ERRORS', consecutiveFailures: 3 });
    responderPing(beat());

    await powerOn(tabId);
    expect(await runtime.getValue()).toMatchObject({ status: 'ARMED', consecutiveFailures: 0 });
  });

  it('não mexe em nada quando o bind falha', async () => {
    await channels.setValue([]);
    expect(await powerOn(4242)).toMatchObject({ ok: false });
    expect((await power.getValue()).on).toBe(false);
    expect(await runtime.getValue()).toEqual(IDLE_RUNTIME);
  });
});

describe('powerOff', () => {
  it('desliga, solta o binding e avança o epoch', async () => {
    const tabId = await criarAba();
    await channels.setValue(SALVOS);
    responderPing(beat());
    await powerOn(tabId);
    const update = vi.spyOn(fakeBrowser.tabs, 'update');

    await powerOff();

    expect(await power.getValue()).toEqual({ on: false, since: null });
    expect(await runtime.getValue()).toMatchObject({
      status: 'IDLE',
      binding: null,
      consecutiveFailures: 0,
      nextFireAt: null,
      lastHeartbeatAt: null,
      epoch: IDLE_RUNTIME.epoch + 2,
    });
    expect(update).toHaveBeenCalledWith(tabId, { autoDiscardable: true });
  });
});

describe('activeChannel', () => {
  it('não sugere quando não há aba', async () => {
    abasAtivas([]);
    expect(await activeChannel()).toEqual({ detected: false, reason: 'no-tab' });
  });

  it('não sugere fora da Kick', async () => {
    abasAtivas([{ id: 1, url: 'https://example.com/canal' }]);
    expect(await activeChannel()).toEqual({ detected: false, reason: 'not-kick' });
  });

  it('não sugere numa página da Kick que não é canal', async () => {
    abasAtivas([{ id: 1, url: 'https://kick.com/video/123' }]);
    expect(await activeChannel()).toEqual({ detected: false, reason: 'not-a-channel' });
  });

  it('sugere o canal e diz se ele já está salvo', async () => {
    abasAtivas([{ id: 7, url: 'https://kick.com/Canal' }]);

    expect(await activeChannel()).toEqual({
      detected: true,
      tabId: 7,
      slug: 'canal',
      saved: false,
    });

    await channels.setValue(SALVOS);
    expect(await activeChannel()).toMatchObject({ detected: true, saved: true });
  });
});
