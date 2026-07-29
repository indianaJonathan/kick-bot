import { afterEach, beforeEach } from 'vitest';
import type { EmoteRef } from '@/core/types';
import { resetWinner } from '@/kick/adapter/compose';
import { brokenKeys, probeDom } from '@/kick/adapter/probe';
import { performSend } from '@/kick/adapter/send';
import { type Harness, montarChat } from './harness';

const EMOTE: EmoteRef = {
  id: '3753119',
  name: 'asmonSmash',
  imageUrl: 'https://files.kick.com/emotes/3753119/fullsize',
  kind: 'global',
  subscribersOnly: false,
};

let chat: Harness | null = null;

beforeEach(() => {
  resetWinner();
});

afterEach(() => {
  chat?.destruir();
  chat = null;
});

function enviar(opcoes: { confirmTimeoutMs?: number; username?: string | null } = {}) {
  if (!chat) throw new Error('monte o chat primeiro');
  return performSend(EMOTE, {
    root: chat.root,
    username: opcoes.username === undefined ? 'eu' : opcoes.username,
    confirmTimeoutMs: opcoes.confirmTimeoutMs ?? 400,
  });
}

describe('gate do M4: envio contra o fixture', () => {
  it('cinco envios confirmados seguidos', async () => {
    chat = montarChat();
    for (let i = 1; i <= 5; i++) {
      const resultado = await enviar();
      expect(resultado, `envio ${i}`).toEqual({ ok: true, confirmed: true });
    }
    expect(chat.enviadas()).toBe(5);
    // Composer limpo entre envios: nunca sobra payload de um ciclo no outro.
    expect(chat.composer?.textContent).toBe('');
  });

  it('sem botão de envio, cai para o Enter sintético', async () => {
    chat = montarChat({ semBotao: true });
    expect(await enviar()).toEqual({ ok: true, confirmed: true });
    expect(chat.enviadas()).toBe(1);
  });

  it('typeahead engolindo Enter: o caminho do botão vence', async () => {
    // Se o adaptador dependesse do Enter, este cenário falharia — é a razão de o
    // clique no botão ser o caminho preferido.
    chat = montarChat({ typeaheadEngoleEnter: true });
    expect(await enviar()).toEqual({ ok: true, confirmed: true });
    expect(chat.enviadas()).toBe(1);
  });

  it('sem botão E com typeahead engolindo Enter: não confirma e diz por quê', async () => {
    chat = montarChat({ semBotao: true, typeaheadEngoleEnter: true });
    const resultado = await enviar();
    expect(resultado.ok).toBe(false);
    if (resultado.ok) throw new Error('esperava falha');
    expect(resultado.failure).toBe('UNKNOWN');
    expect(resultado.detail).toContain('não esvaziou');
  });

  it('sem composer: BLOCKED_ADAPTER nomeando o que quebrou', async () => {
    chat = montarChat({ semComposer: true });
    const resultado = await enviar();
    expect(resultado.ok).toBe(false);
    if (resultado.ok) throw new Error('esperava falha');
    expect(resultado.failure).toBe('ADAPTER_BROKEN');
    expect(resultado.detail).toContain('campo de texto do chat');
  });

  it('token que sai literal não conta como sucesso', async () => {
    chat = montarChat({ renderizaLiteral: true });
    const resultado = await enviar();
    expect(resultado.ok).toBe(false);
    if (resultado.ok) throw new Error('esperava falha');
    expect(resultado.detail).toContain('sem renderizar');
  });

  it('sem confirmação mas com composer esvaziado: sucesso presumido, marcado como não confirmado', async () => {
    chat = montarChat({ envioSilencioso: true });
    expect(await enviar()).toEqual({ ok: true, confirmed: false });
  });

  it('sem username não tenta enviar', async () => {
    chat = montarChat();
    const resultado = await enviar({ username: null });
    expect(resultado).toMatchObject({ ok: false, failure: 'NOT_LOGGED_IN' });
    expect(chat.enviadas()).toBe(0);
  });

  it('não confirma com mensagem de outra pessoa', async () => {
    // O harness assina como 'outrapessoa'; o adaptador espera 'eu'.
    chat = montarChat({ username: 'outrapessoa' });
    const resultado = await enviar();
    expect(resultado).toEqual({ ok: true, confirmed: false });
  });
});

describe('probe contra o fixture', () => {
  it('resolve os quatro papéis e aprova', () => {
    chat = montarChat();
    const { report, found } = probeDom(chat.root);
    expect(report.ok).toBe(true);
    expect(found.composer).toBeDefined();
    expect(found.sendButton).toBeDefined();
    expect(found.messageList).toBeDefined();
    expect(found.suggestionPanel).toBeDefined();
  });

  it('botão ausente não reprova, porque existe o fallback de Enter', () => {
    chat = montarChat({ semBotao: true });
    const { report, found } = probeDom(chat.root);
    expect(report.ok).toBe(true);
    expect(found.sendButton).toBeUndefined();
    expect(report.entries.find((e) => e.key === 'sendButton')?.matched).toBeNull();
  });

  it('composer ausente reprova e a chave aparece como quebrada', () => {
    chat = montarChat({ semComposer: true });
    const { report } = probeDom(chat.root);
    expect(report.ok).toBe(false);
    expect(brokenKeys(report)).toEqual(['composer']);
  });

  it('cada entrada carrega os candidatos tentados, para o Diagnóstico mostrar', () => {
    chat = montarChat({ semComposer: true });
    const { report } = probeDom(chat.root);
    const entrada = report.entries.find((e) => e.key === 'composer');
    expect(entrada?.candidates.length).toBeGreaterThan(1);
    expect(entrada?.matched).toBeNull();
  });
});
