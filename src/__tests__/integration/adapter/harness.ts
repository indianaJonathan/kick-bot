import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Emula o chat da Kick a partir do markup do fixture.
 *
 * O comportamento de edição aqui reproduz o que o spike do M1 **mediu** no
 * navegador real, não o que seria conveniente para o adaptador passar:
 *
 * - `beforeinput insertText` com a string inteira insere (substituindo a seleção)
 * - `beforeinput deleteContentBackward` com tudo selecionado esvazia
 * - o composer mantém modelo próprio: escrever `textContent` de fora não conta
 *
 * O que **não** é emulado: `paste`, porque o jsdom não tem `ClipboardEvent` nem
 * `DataTransfer`. Esse degrau está coberto pela medição no navegador, registrada
 * em `docs/kick-notes.md`; aqui os testes exercitam o degrau `beforeinput`, que é
 * o fallback de produção.
 */

// Ancorado na raiz do projeto: sob o transform do Vitest, `import.meta.url` não
// vem como URL `file:`.
const CAMINHO_FIXTURE = resolve(
  process.cwd(),
  'src/__tests__/integration/adapter/fixtures/chat-editor.html',
);

export type OpcoesDoHarness = {
  /** Remove o botão de envio, forçando o fallback de Enter. */
  semBotao?: boolean;
  /** Remove o composer: é a quebra de seletor obrigatório. */
  semComposer?: boolean;
  /** Typeahead que engole o Enter de propósito, como o da Kick faria. */
  typeaheadEngoleEnter?: boolean;
  /** A mensagem sai com o token literal em vez de renderizar o emote. */
  renderizaLiteral?: boolean;
  /** Envio simplesmente não produz mensagem nenhuma (para testar timeout). */
  envioSilencioso?: boolean;
  /** Nome que aparece como autor das mensagens. */
  username?: string;
};

export type Harness = {
  root: HTMLElement;
  composer: HTMLElement | null;
  sendButton: HTMLElement | null;
  /** Quantas mensagens o harness emitiu. */
  enviadas: () => number;
  destruir: () => void;
};

export function montarChat(opcoes: OpcoesDoHarness = {}): Harness {
  const { username = 'eu', ...flags } = opcoes;

  const root = document.createElement('div');
  root.innerHTML = readFileSync(CAMINHO_FIXTURE, 'utf8');
  document.body.append(root);

  const composer = root.querySelector<HTMLElement>('[data-testid="chat-input"]');
  const botao = root.querySelector<HTMLElement>('#send-message-button');
  const lista = root.querySelector<HTMLElement>('#lista-virtual');
  if (!composer || !botao || !lista) throw new Error('fixture inconsistente');

  if (flags.semComposer) composer.remove();
  if (flags.semBotao) botao.remove();

  let indice = 0;
  let enviadas = 0;

  /** Seleção cobrindo todo o composer, como o `selectAll` do adaptador faz. */
  const selecaoCobreTudo = (): boolean => {
    const selecao = document.getSelection();
    if (!selecao || selecao.rangeCount === 0) return false;
    const faixa = selecao.getRangeAt(0);
    // Colapsada não cobre nada; é o que distingue "substituir tudo" de "inserir".
    return !faixa.collapsed && composer.contains(faixa.commonAncestorContainer);
  };

  const escrever = (texto: string): void => {
    composer.textContent = texto;
  };

  const aoBeforeInput = (evento: Event): void => {
    const entrada = evento as InputEvent;
    if (entrada.inputType === 'insertText') {
      const atual = selecaoCobreTudo() ? '' : (composer.textContent ?? '');
      escrever(atual + (entrada.data ?? ''));
      evento.preventDefault();
      return;
    }
    if (entrada.inputType === 'deleteContentBackward') {
      // Só esvazia com tudo selecionado; é o que a medição mostrou funcionar.
      escrever(selecaoCobreTudo() ? '' : (composer.textContent ?? '').slice(0, -1));
      evento.preventDefault();
      return;
    }
    // `deleteContent` e afins não fazem nada, como medido.
  };

  const emitirMensagem = (conteudo: string): void => {
    enviadas += 1;
    if (flags.envioSilencioso) {
      escrever('');
      return;
    }
    const no = document.createElement('div');
    no.setAttribute('data-index', String(indice++));
    no.style.transform = `translateY(${indice * 30}px)`;

    const id = conteudo.match(/\[emote:(\d+):/)?.[1];
    const corpo =
      flags.renderizaLiteral || !id
        ? conteudo
        : `<img src="https://files.kick.com/emotes/${id}/fullsize" alt="emote" />`;
    no.innerHTML = `<button class="inline font-bold">${username}</button><span>${corpo}</span>`;

    lista.append(no);
    escrever('');
  };

  const aoClicar = (): void => emitirMensagem(composer.textContent ?? '');

  const aoKeyDown = (evento: Event): void => {
    const tecla = evento as KeyboardEvent;
    if (tecla.key !== 'Enter') return;
    if (flags.typeaheadEngoleEnter) {
      // O autocomplete captura o Enter e ele nunca chega no envio.
      evento.preventDefault();
      evento.stopPropagation();
      return;
    }
    emitirMensagem(composer.textContent ?? '');
  };

  composer.addEventListener('beforeinput', aoBeforeInput);
  composer.addEventListener('keydown', aoKeyDown);
  botao.addEventListener('click', aoClicar);

  return {
    root,
    composer: flags.semComposer ? null : composer,
    sendButton: flags.semBotao ? null : botao,
    enviadas: () => enviadas,
    destruir: () => root.remove(),
  };
}
