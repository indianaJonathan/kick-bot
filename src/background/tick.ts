import { appendLog } from '@/core/log';
import { pickNext } from '@/core/rotation';
import type { EmoteRef } from '@/core/types';
import { type SendResult, sendMessage } from '@/messaging';
import { config, power, runtime } from '@/storage';
import { reconcile } from './reconcile';
import { updateRuntime } from './serial';

/** Três falhas seguidas param o bot. Sai por comando do usuário. */
export const MAX_CONSECUTIVE_FAILURES = 3;

/** Guard que serializa ticks sobrepostos: um envio lento não gera dois ticks. */
let rodando = false;

export async function runTick(): Promise<void> {
  if (rodando) return;
  rodando = true;
  try {
    await tick();
  } finally {
    rodando = false;
  }
}

async function tick(): Promise<void> {
  const [pwr, cfg, rt] = await Promise.all([
    power.getValue(),
    config.getValue(),
    runtime.getValue(),
  ]);

  if (!pwr.on || rt.status === 'PAUSED_ERRORS') {
    await reconcile('tick sem power');
    return;
  }

  // Capturado agora e conferido antes de aplicar o resultado: é o que descarta
  // tick residual de antes de um toggle ou de uma mudança de config.
  const epoch = rt.epoch;

  const escolha = pickNext(cfg);
  if (!escolha) {
    // Nada habilitado não é falha, é configuração: rearma e sai sem sujar o log.
    await reconcile('tick sem rotação habilitada');
    return;
  }

  // SENDING primeiro, e o rearme do próximo alarme antes do envio: é o que
  // sustenta a invariante e o que faz a cadência sobreviver à morte do SW no
  // meio de um envio.
  await updateRuntime((atual) => ({ ...atual, status: 'SENDING' }));
  const armado = await reconcile('início do tick');
  if (armado.status !== 'SENDING' || !armado.binding) return;

  const resultado = await enviar(armado.binding.tabId, escolha.item.emote);
  const now = Date.now();

  if (resultado.ok) {
    await config.setValue({ ...cfg, cursor: escolha.nextCursor });
  }

  await updateRuntime((atual) => {
    // Tick residual: config ou toggle mudou no meio. Descarta o resultado.
    if (atual.epoch !== epoch) return atual;

    if (resultado.ok) {
      return {
        ...atual,
        status: 'ARMED',
        consecutiveFailures: 0,
        log: appendLog(atual.log, {
          at: now,
          kind: 'sent',
          emoteName: escolha.item.emote.name,
          confirmed: resultado.confirmed,
        }),
      };
    }
    // Cursor não avança na falha: o mesmo emote é tentado de novo.
    const falhas = atual.consecutiveFailures + 1;
    return {
      ...atual,
      status: falhas >= MAX_CONSECUTIVE_FAILURES ? 'PAUSED_ERRORS' : 'ARMED',
      consecutiveFailures: falhas,
      log: appendLog(atual.log, {
        at: now,
        kind: 'failed',
        emoteName: escolha.item.emote.name,
        failure: resultado.failure,
        detail: resultado.detail,
      }),
    };
  });

  await reconcile('fim do tick');
}

async function enviar(tabId: number, emote: EmoteRef): Promise<SendResult> {
  try {
    return await sendMessage('performSend', emote, tabId);
  } catch (e) {
    return { ok: false, failure: 'UNKNOWN', detail: `RPC falhou: ${String(e)}` };
  }
}
