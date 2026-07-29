import { fakeBrowser } from 'wxt/testing/fake-browser';
import { TICK_ALARM } from '@/background/alarm';
import { badgeFor } from '@/background/badge';
import { healStartupState } from '@/background/binding';
import {
  decide,
  HEARTBEAT_STALE_MS,
  isUserFacingConfigChange,
  reconcile,
  shouldHaveAlarm,
} from '@/background/reconcile';
import { updateRuntime } from '@/background/serial';
import { MIN_DELAY_MS } from '@/core/schedule';
import type { Channels, Config, Power, ProbeReport, Runtime, Status } from '@/core/types';
import { HEARTBEAT_INTERVAL_MS } from '@/messaging';
import { channels, config, DEFAULT_CONFIG, IDLE_RUNTIME, power, runtime } from '@/storage';

const TODOS_OS_STATUS: Status[] = [
  'IDLE',
  'ARMED',
  'SENDING',
  'BLOCKED_NO_TAB',
  'BLOCKED_CHANNEL_MISMATCH',
  'BLOCKED_CHANNEL_NOT_SAVED',
  'BLOCKED_LOGIN',
  'BLOCKED_ADAPTER',
  'PAUSED_ERRORS',
];

const LIGADO: Power = { on: true, since: 1 };
const DESLIGADO: Power = { on: false, since: null };
const ABA_EM_CANAL = { url: 'https://kick.com/canal' };
const SALVOS: Channels = [{ slug: 'canal', addedAt: 1, verifiedAt: 1 }];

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

function probe(ok: boolean): ProbeReport {
  return {
    at: 1,
    ok,
    entries: [{ key: 'composer', required: true, matched: null, candidates: [] }],
  };
}

/** Cria a aba 1 apontando para o canal atachado. */
async function criarAba(url = ABA_EM_CANAL.url): Promise<number> {
  const aba = await fakeBrowser.tabs.create({ url });
  return aba.id ?? 1;
}

async function semear(
  pwr: Power,
  rt: Runtime,
  cfg: Config = DEFAULT_CONFIG,
  lista: Channels = SALVOS,
): Promise<void> {
  await power.setValue(pwr);
  await runtime.setValue(rt);
  await config.setValue(cfg);
  await channels.setValue(lista);
}

async function alarme() {
  return await fakeBrowser.alarms.get(TICK_ALARM);
}

describe('decide', () => {
  const agora = 1_000_000;

  it('sem power é IDLE', () => {
    expect(decide(DESLIGADO, atachado(), ABA_EM_CANAL, SALVOS, agora)).toEqual({ status: 'IDLE' });
  });

  it('com power e sem binding é BLOCKED_NO_TAB', () => {
    const d = decide(LIGADO, atachado({ binding: null }), ABA_EM_CANAL, SALVOS, agora);
    expect(d.status).toBe('BLOCKED_NO_TAB');
  });

  it('aba fechada é BLOCKED_NO_TAB, com o motivo', () => {
    const d = decide(LIGADO, atachado(), null, SALVOS, agora);
    expect(d).toMatchObject({ status: 'BLOCKED_NO_TAB', detail: 'a aba foi fechada' });
  });

  it('troca de canal é BLOCKED_CHANNEL_MISMATCH e nomeia os dois canais', () => {
    const d = decide(LIGADO, atachado(), { url: 'https://kick.com/outro' }, SALVOS, agora);
    expect(d.status).toBe('BLOCKED_CHANNEL_MISMATCH');
    expect(d.detail).toContain('outro');
    expect(d.detail).toContain('canal');
  });

  it('sai de um canal para uma página que não é canal e também falha fechado', () => {
    const d = decide(LIGADO, atachado(), { url: 'https://kick.com/video/123' }, SALVOS, agora);
    expect(d.status).toBe('BLOCKED_CHANNEL_MISMATCH');
  });

  it('tolera silêncio dentro dos 3 ciclos — é o que salva a cadência no F5', () => {
    const doisCiclos = atachado({ lastHeartbeatAt: agora - HEARTBEAT_INTERVAL_MS * 2 });
    expect(decide(LIGADO, doisCiclos, ABA_EM_CANAL, SALVOS, agora).status).toBe('ARMED');
  });

  it('passa de 3 ciclos sem heartbeat e vira BLOCKED_NO_TAB', () => {
    const mudo = atachado({ lastHeartbeatAt: agora - HEARTBEAT_STALE_MS - 1 });
    expect(decide(LIGADO, mudo, ABA_EM_CANAL, SALVOS, agora)).toMatchObject({
      status: 'BLOCKED_NO_TAB',
      detail: 'a aba parou de responder',
    });
  });

  it('nunca teve heartbeat é BLOCKED_NO_TAB', () => {
    const d = decide(LIGADO, atachado({ lastHeartbeatAt: null }), ABA_EM_CANAL, SALVOS, agora);
    expect(d.status).toBe('BLOCKED_NO_TAB');
  });

  it('sem username é BLOCKED_LOGIN', () => {
    const d = decide(
      LIGADO,
      atachado({ lastHeartbeatAt: agora, username: null }),
      ABA_EM_CANAL,
      SALVOS,
      agora,
    );
    expect(d.status).toBe('BLOCKED_LOGIN');
  });

  it('probe reprovado é BLOCKED_ADAPTER, e aprovado é ARMED', () => {
    const base = { lastHeartbeatAt: agora };
    expect(
      decide(LIGADO, atachado({ ...base, probe: probe(false) }), ABA_EM_CANAL, SALVOS, agora)
        .status,
    ).toBe('BLOCKED_ADAPTER');
    expect(
      decide(LIGADO, atachado({ ...base, probe: probe(true) }), ABA_EM_CANAL, SALVOS, agora).status,
    ).toBe('ARMED');
  });

  it('preserva SENDING no meio do tick', () => {
    const d = decide(
      LIGADO,
      atachado({ status: 'SENDING', lastHeartbeatAt: agora }),
      ABA_EM_CANAL,
      SALVOS,
      agora,
    );
    expect(d.status).toBe('SENDING');
  });

  it('canal fora da lista é BLOCKED_CHANNEL_NOT_SAVED, e a lista vale continuamente', () => {
    const d = decide(LIGADO, atachado(), ABA_EM_CANAL, [], agora);
    expect(d).toMatchObject({ status: 'BLOCKED_CHANNEL_NOT_SAVED' });
    expect(d.detail).toContain('canal');
  });

  it('a whitelist é conferida antes da aba, então tirar da lista para mesmo com a aba aberta', () => {
    const outroCanalSalvo: Channels = [{ slug: 'outro', addedAt: 1, verifiedAt: 1 }];
    expect(decide(LIGADO, atachado(), ABA_EM_CANAL, outroCanalSalvo, agora).status).toBe(
      'BLOCKED_CHANNEL_NOT_SAVED',
    );
  });

  it('canal na lista sem nunca ter sido verificado ainda liga', () => {
    // Slug digitado à mão entra com verifiedAt null; é o bind que confirma.
    const naoVerificado: Channels = [{ slug: 'canal', addedAt: 1, verifiedAt: null }];
    expect(decide(LIGADO, atachado(), ABA_EM_CANAL, naoVerificado, agora).status).toBe('ARMED');
  });

  it('PAUSED_ERRORS é grudento mesmo com tudo em ordem', () => {
    const d = decide(
      LIGADO,
      atachado({ status: 'PAUSED_ERRORS', lastHeartbeatAt: agora }),
      ABA_EM_CANAL,
      SALVOS,
      agora,
    );
    expect(d.status).toBe('PAUSED_ERRORS');
  });
});

describe('reconcile', () => {
  it('sem power não deixa alarme e fica IDLE', async () => {
    await semear(DESLIGADO, atachado());
    const rt = await reconcile('teste');
    expect(rt.status).toBe('IDLE');
    expect(rt.nextFireAt).toBeNull();
    expect(await alarme()).toBeUndefined();
  });

  it('atachado e válido arma exatamente um alarme', async () => {
    await criarAba();
    await semear(LIGADO, atachado());
    const rt = await reconcile('teste');
    expect(rt.status).toBe('ARMED');
    const alarmes = await fakeBrowser.alarms.getAll();
    expect(alarmes).toHaveLength(1);
    expect(alarmes[0]?.name).toBe(TICK_ALARM);
    expect(rt.nextFireAt).toBe(alarmes[0]?.scheduledTime);
  });

  it('respeita o piso e o intervalo configurado no delay', async () => {
    await criarAba();
    await semear(LIGADO, atachado(), { ...DEFAULT_CONFIG, intervalMs: 60_000, jitterMs: 5_000 });
    const antes = Date.now();
    const rt = await reconcile('teste');
    const delay = (rt.nextFireAt ?? 0) - antes;
    expect(delay).toBeGreaterThanOrEqual(MIN_DELAY_MS);
    expect(delay).toBeLessThanOrEqual(65_000);
  });

  it('ligado 20× em laço produz um alarme, e sem empurrar o horário', async () => {
    // É a falha nº 1 do protótipo, agora impossível por semântica da API — e o
    // "sem empurrar o horário" é o que impede o heartbeat de 15s de adiar o
    // tick para sempre.
    await criarAba();
    await semear(LIGADO, atachado());
    const primeiro = await reconcile('teste 1');
    const horario = primeiro.nextFireAt;

    for (let i = 2; i <= 20; i++) {
      const rt = await reconcile(`teste ${i}`);
      expect(rt.nextFireAt).toBe(horario);
      expect(await fakeBrowser.alarms.getAll()).toHaveLength(1);
    }
  });

  it('rearm reagenda com o intervalo novo; sem rearm o horário fica de pé', async () => {
    // Sem `rearm`, mexer no intervalo só valeria a partir do próximo tick — e o
    // campo de intervalo do popup ficaria parecendo quebrado.
    await criarAba();
    await semear(LIGADO, atachado(), { ...DEFAULT_CONFIG, intervalMs: 60_000, jitterMs: 0 });
    const primeiro = await reconcile('arma');

    expect((await reconcile('sem rearm')).nextFireAt).toBe(primeiro.nextFireAt);

    await config.setValue({ ...DEFAULT_CONFIG, intervalMs: 120_000, jitterMs: 0 });
    const reagendado = await reconcile('intervalo mudou', { rearm: true });

    expect(reagendado.nextFireAt).not.toBe(primeiro.nextFireAt);
    expect((reagendado.nextFireAt ?? 0) - (primeiro.nextFireAt ?? 0)).toBeGreaterThan(50_000);
    expect(await fakeBrowser.alarms.getAll()).toHaveLength(1);
  });

  it('aba inexistente limpa o alarme e grava o motivo no log', async () => {
    await criarAba();
    await semear(LIGADO, atachado());
    await reconcile('arma');
    expect(await alarme()).toBeDefined();

    await runtime.setValue(atachado({ binding: { tabId: 999, channelSlug: 'canal', boundAt: 1 } }));
    const rt = await reconcile('aba fechada');

    expect(rt.status).toBe('BLOCKED_NO_TAB');
    expect(rt.nextFireAt).toBeNull();
    expect(await alarme()).toBeUndefined();
    expect(rt.log.at(-1)).toMatchObject({ kind: 'blocked', status: 'BLOCKED_NO_TAB' });
  });

  it('troca de canal desarma e registra o motivo', async () => {
    const tabId = await criarAba('https://kick.com/outro');
    await semear(LIGADO, atachado({ binding: { tabId, channelSlug: 'canal', boundAt: 1 } }));
    const rt = await reconcile('teste');

    expect(rt.status).toBe('BLOCKED_CHANNEL_MISMATCH');
    expect(await alarme()).toBeUndefined();
    expect(rt.log.at(-1)).toMatchObject({ kind: 'blocked', status: 'BLOCKED_CHANNEL_MISMATCH' });
  });

  it('PAUSED_ERRORS não arma nada', async () => {
    await criarAba();
    await semear(LIGADO, atachado({ status: 'PAUSED_ERRORS', consecutiveFailures: 3 }));
    const rt = await reconcile('teste');
    expect(rt.status).toBe('PAUSED_ERRORS');
    expect(await alarme()).toBeUndefined();
  });

  it('não repete a entrada de log enquanto o motivo do bloqueio não muda', async () => {
    await semear(LIGADO, atachado({ binding: { tabId: 999, channelSlug: 'canal', boundAt: 1 } }));
    const primeiro = await reconcile('teste');
    const segundo = await reconcile('teste');
    expect(primeiro.log).toHaveLength(1);
    expect(segundo.log).toHaveLength(1);
  });

  it('reconcile concorrente não apaga o binding que um comando acabou de gravar', async () => {
    // Regressão do bug real: `powerOn` gravava `channels`, isso disparava
    // `channels.watch` → `reconcile`, o reconcile lia o runtime sem binding e
    // escrevia `{ ...rt }` depois de o `powerOn` ter gravado o binding — e o
    // binding voltava a null com `powerOn` reportando sucesso.
    const tabId = await criarAba();
    await semear(LIGADO, atachado({ binding: null, status: 'IDLE', lastHeartbeatAt: null }));

    // Reconcile começa primeiro e o comando escreve no meio do trabalho dele.
    await Promise.all([
      reconcile('concorrente'),
      updateRuntime((atual) => ({
        ...atual,
        status: 'ARMED',
        binding: { tabId, channelSlug: 'canal', boundAt: 1 },
        username: 'eu',
        lastHeartbeatAt: Date.now(),
      })),
    ]);

    const final = await runtime.getValue();
    expect(final.binding).not.toBeNull();
    expect(final.username).toBe('eu');
  });

  it('comando concorrente não perde o alarme que o reconcile armou', async () => {
    const tabId = await criarAba();
    await semear(LIGADO, atachado({ binding: null, status: 'IDLE', lastHeartbeatAt: null }));

    // Agora na ordem inversa: o comando escreve primeiro.
    await Promise.all([
      updateRuntime((atual) => ({
        ...atual,
        status: 'ARMED',
        binding: { tabId, channelSlug: 'canal', boundAt: 1 },
        username: 'eu',
        lastHeartbeatAt: Date.now(),
      })),
      reconcile('concorrente'),
    ]);

    expect((await runtime.getValue()).binding).not.toBeNull();
    expect(await alarme()).toBeDefined();
  });

  it('mantém a invariante alarme ⟺ status ∈ {ARMED, SENDING} para todo status', async () => {
    for (const status of TODOS_OS_STATUS) {
      fakeBrowser.reset();
      await criarAba();

      // Arma primeiro, de propósito: sem isso o caso bloqueado nunca exercita a
      // limpeza do alarme, e a invariante passaria por vacuidade.
      await semear(LIGADO, atachado({ status: 'ARMED' }));
      await reconcile('invariante: arma antes');
      expect(await alarme()).toBeDefined();

      await runtime.setValue(atachado({ status }));
      const rt = await reconcile(`invariante ${status}`);
      const existe = (await alarme()) !== undefined;
      expect(existe, `status resultante ${rt.status} (semeado ${status})`).toBe(
        shouldHaveAlarm(rt.status),
      );
    }
  });
});

describe('healStartupState', () => {
  it('desliga limpo quando o power sobreviveu mas o binding não', async () => {
    // `local:power` sobrevive a reinício do navegador e a recarga da extensão; o
    // binding vive em `session:` e não.
    await semear(LIGADO, atachado({ binding: null }));
    await healStartupState();

    expect(await power.getValue()).toEqual({ on: false, since: null });
    const rt = await runtime.getValue();
    expect(rt.status).toBe('IDLE');
    // E sem sujar o log: não foi desligamento automático, foi estado que o
    // usuário não pediu.
    expect(rt.log).toHaveLength(0);
  });

  it('não mexe em nada quando há binding', async () => {
    await criarAba();
    await semear(LIGADO, atachado());
    await healStartupState();

    expect((await power.getValue()).on).toBe(true);
    expect((await runtime.getValue()).binding).not.toBeNull();
  });

  it('não mexe em nada com o power desligado', async () => {
    await semear(DESLIGADO, atachado({ binding: null, status: 'IDLE' }));
    await healStartupState();
    expect((await power.getValue()).on).toBe(false);
  });

  it('vem antes de um reconcile enfileirado depois dela', async () => {
    // A corrida real: um listener dispara reconcile no cold start e, sem a fila,
    // ele decide sobre o estado transitório "ligado sem aba" e grava
    // "nenhuma aba atachada" no log.
    await semear(LIGADO, atachado({ binding: null }));

    const cura = healStartupState();
    const doListener = reconcile('listener no cold start');
    const [, decidido] = await Promise.all([cura, doListener]);

    // Afirmar o **que o reconcile decidiu**, e não o estado final: fora da fila,
    // a escrita da cura apagaria a entrada de log do reconcile e os dois
    // caminhos terminariam iguais, com o teste passando por acaso.
    expect(decidido.status).toBe('IDLE');
    expect((await runtime.getValue()).log).toHaveLength(0);
  });
});

describe('badgeFor', () => {
  it('mostra ON rodando, vazio parado e ! bloqueado', () => {
    expect(badgeFor('ARMED').text).toBe('ON');
    expect(badgeFor('SENDING').text).toBe('ON');
    expect(badgeFor('IDLE').text).toBe('');
    for (const status of TODOS_OS_STATUS.filter((s) => !['ARMED', 'SENDING', 'IDLE'].includes(s))) {
      expect(badgeFor(status).text).toBe('!');
    }
  });
});

describe('isUserFacingConfigChange', () => {
  it('ignora avanço de cursor, que é escrita interna do tick', () => {
    const antes = { ...DEFAULT_CONFIG, cursor: 0 };
    expect(isUserFacingConfigChange(antes, { ...antes, cursor: 3 })).toBe(false);
  });

  it('reconhece mudança de intervalo, jitter, ordem e rotação', () => {
    const base = DEFAULT_CONFIG;
    expect(isUserFacingConfigChange(base, { ...base, intervalMs: 90_000 })).toBe(true);
    expect(isUserFacingConfigChange(base, { ...base, jitterMs: 1 })).toBe(true);
    expect(isUserFacingConfigChange(base, { ...base, order: 'random' })).toBe(true);
    expect(
      isUserFacingConfigChange(base, {
        ...base,
        rotation: [
          {
            enabled: true,
            emote: {
              id: '1',
              name: 'a',
              imageUrl: 'https://files.kick.com/emotes/1/fullsize',
              kind: 'global',
              subscribersOnly: false,
            },
          },
        ],
      }),
    ).toBe(true);
  });
});
