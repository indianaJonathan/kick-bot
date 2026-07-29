/**
 * Escada de composição, medida no navegador real durante o M1 (ver
 * `docs/kick-notes.md`). O composer da Kick é um editor **Lexical**: ele mantém
 * modelo próprio e reconcilia o DOM, então escrever em `textContent` não
 * funciona e comandos legados são inconfiáveis.
 *
 * Ordem: `paste` sintético (vencedor na medição) → `beforeinput insertText` com a
 * string inteira. `execCommand('insertText')` **não está aqui**: acumulou em cima
 * do conteúdo anterior e foi descartado.
 *
 * Os dois degraus inserem a string **de uma vez**. É por isso que o typeahead não
 * acorda: não passa keystroke nenhum. Disparar `beforeinput` caractere por
 * caractere também não funcionaria — depois do primeiro insert a seleção fica
 * obsoleta pela reconciliação e os eventos seguintes são descartados.
 */

export type Rung = 'paste' | 'beforeinput';

/** Degrau que funcionou por último. O plano pede o vencedor em cache. */
let vencedor: Rung | null = null;

/** Só para os testes: a escada é estado de módulo. */
export function resetWinner(): void {
  vencedor = null;
}

export function winner(): Rung | null {
  return vencedor;
}

/**
 * O jsdom não implementa `ClipboardEvent`/`DataTransfer`, e um navegador antigo
 * também poderia não ter. Sem eles o degrau `paste` simplesmente não existe e a
 * escada começa no `beforeinput`.
 */
function pasteDisponivel(): boolean {
  return typeof DataTransfer !== 'undefined' && typeof ClipboardEvent !== 'undefined';
}

/**
 * Texto do composer, normalizado. `innerText` não existe no jsdom, daí o
 * fallback; e o Lexical deixa zero-width e quebras que não fazem parte do
 * payload.
 */
export function readPayload(el: Element): string {
  const bruto = (el as HTMLElement).innerText ?? el.textContent ?? '';
  return bruto
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function selecionarTudo(el: HTMLElement): void {
  el.focus();
  const documento = el.ownerDocument;
  const selecao = documento.defaultView?.getSelection();
  const faixa = documento.createRange();
  faixa.selectNodeContents(el);
  selecao?.removeAllRanges();
  selecao?.addRange(faixa);
}

function dispararBeforeInput(el: HTMLElement, inputType: string, data?: string): void {
  el.dispatchEvent(
    new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true }),
  );
}

function colar(el: HTMLElement, texto: string): void {
  const dados = new DataTransfer();
  dados.setData('text/plain', texto);
  el.dispatchEvent(
    new ClipboardEvent('paste', { clipboardData: dados, bubbles: true, cancelable: true }),
  );
}

/** Espera a condição em vez de dormir um tempo fixo: o Lexical reconcilia async. */
async function aguardarAte(
  condicao: () => boolean,
  limiteMs = 600,
  passoMs = 20,
): Promise<boolean> {
  const fim = Date.now() + limiteMs;
  for (;;) {
    if (condicao()) return true;
    if (Date.now() >= fim) return false;
    await new Promise((resolve) => setTimeout(resolve, passoMs));
  }
}

/**
 * ÚNICA primitiva de limpeza que funciona no Lexical — medido: `selectAll` +
 * `execCommand('delete')`, `paste` de string vazia e `beforeinput deleteContent`
 * todos falharam; só `deleteContentBackward` com tudo selecionado esvazia.
 *
 * A escada depende disto: sem limpeza confiável, tentar o degrau seguinte
 * duplicaria o payload em vez de substituí-lo.
 */
export async function clearComposer(el: HTMLElement): Promise<boolean> {
  if (readPayload(el) === '') return true;
  selecionarTudo(el);
  dispararBeforeInput(el, 'deleteContentBackward');
  return await aguardarAte(() => readPayload(el) === '', 500);
}

function degrausNaOrdem(): Rung[] {
  const todos: Rung[] = pasteDisponivel() ? ['paste', 'beforeinput'] : ['beforeinput'];
  if (vencedor && todos.includes(vencedor)) {
    return [vencedor, ...todos.filter((degrau) => degrau !== vencedor)];
  }
  return todos;
}

export type ComposeOutcome =
  | { ok: true; rung: Rung }
  | { ok: false; detail: string; payload: string };

/**
 * Deixa o composer com **exatamente** o token, ou falha. Nunca deixa payload
 * sujo: cada degrau limpa antes de tentar, e o resultado é conferido caractere a
 * caractere contra o pretendido.
 */
export async function composeToken(el: HTMLElement, token: string): Promise<ComposeOutcome> {
  for (const degrau of degrausNaOrdem()) {
    if (!(await clearComposer(el))) {
      return { ok: false, detail: 'não consegui esvaziar o composer', payload: readPayload(el) };
    }

    el.focus();
    if (degrau === 'paste') colar(el, token);
    else dispararBeforeInput(el, 'insertText', token);

    if (await aguardarAte(() => readPayload(el) === token)) {
      vencedor = degrau;
      return { ok: true, rung: degrau };
    }
  }

  const payload = readPayload(el);
  return {
    ok: false,
    detail: `nenhum degrau da escada produziu o payload exato (composer ficou com "${payload}")`,
    payload,
  };
}
