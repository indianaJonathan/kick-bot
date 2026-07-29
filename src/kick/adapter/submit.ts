import { readPayload } from './compose';
import { PANEL_INNER } from './selectors';

/**
 * Submit em escada. Clicar no botão é o caminho preferido porque torna o Enter e
 * o typeahead irrelevantes; o Enter sintético é fallback para quando o botão não
 * resolveu na tabela de seletores.
 */

export type SubmitOutcome = { ok: true; via: 'button' | 'enter' } | { ok: false; detail: string };

/** Leituras cruas do painel de sugestão, separadas do julgamento. */
export type PanelMeasure = { present: boolean; height: number; opacity: number; items: number };

/**
 * Medir e julgar são funções diferentes de propósito: no jsdom
 * `getBoundingClientRect()` devolve 0 para tudo, então o julgamento é testado à
 * parte, com valores sintéticos.
 */
export function measurePanel(panel: Element | null): PanelMeasure {
  if (!panel) return { present: false, height: 0, opacity: 0, items: 0 };
  const janela = panel.ownerDocument.defaultView;
  const animado = panel.querySelector(PANEL_INNER.animated) ?? panel.firstElementChild ?? panel;
  const opacidade = janela ? Number(janela.getComputedStyle(animado).opacity) : 1;
  return {
    present: true,
    height: panel.getBoundingClientRect().height,
    opacity: Number.isFinite(opacidade) ? opacidade : 1,
    items: panel.querySelectorAll(PANEL_INNER.items).length,
  };
}

/**
 * O painel é um shell permanente no DOM: `display: block`, `visibility: visible`
 * e **um `li` fixo escrito "Emote não encontrado"**, mantido em `height: 0` e
 * `opacity: 0` quando fechado — medido no M1. Logo, nem presença no DOM nem
 * contagem de `li` servem de teste; altura é o sinal confiável.
 */
export function isPanelOpen(medida: PanelMeasure): boolean {
  return medida.present && medida.height > 0 && medida.opacity > 0.1 && medida.items > 0;
}

function apertarEscape(el: HTMLElement): void {
  el.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      keyCode: 27,
      bubbles: true,
      cancelable: true,
    } as KeyboardEventInit),
  );
}

function apertarEnter(el: HTMLElement): void {
  for (const tipo of ['keydown', 'keypress', 'keyup']) {
    el.dispatchEvent(
      new KeyboardEvent(tipo, {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        bubbles: true,
        cancelable: true,
      } as KeyboardEventInit),
    );
  }
}

export type SubmitContext = {
  composer: HTMLElement;
  sendButton: HTMLElement | null;
  suggestionPanel: Element | null;
  /** O que o composer tem que conter, exatamente. */
  token: string;
};

export async function submit({
  composer,
  sendButton,
  suggestionPanel,
  token,
}: SubmitContext): Promise<SubmitOutcome> {
  // 1. Escape primeiro, para derrubar qualquer listbox de autocomplete aberta.
  apertarEscape(composer);
  await new Promise((resolve) => setTimeout(resolve, 30));

  // 2. Conferir o payload DEPOIS do Escape: se uma sugestão mutilou o texto, ou
  //    se o Escape limpou o campo, não enviamos nada sujo.
  const payload = readPayload(composer);
  if (payload !== token) {
    return { ok: false, detail: `payload sujo antes do submit: "${payload}"` };
  }

  const painelAberto = isPanelOpen(measurePanel(suggestionPanel));

  // 3. Botão é o caminho preferido: torna Enter e typeahead irrelevantes.
  if (sendButton) {
    sendButton.click();
    return { ok: true, via: 'button' };
  }

  // 4. Sem botão, o Enter é o fallback — mas não contra um autocomplete aberto,
  //    que engoliria o Enter ou inseriria a sugestão em vez de enviar. Falha
  //    fechada é melhor que mandar o payload errado.
  if (painelAberto) {
    return {
      ok: false,
      detail: 'listbox de autocomplete aberta e sem botão de envio; não vou apertar Enter',
    };
  }

  apertarEnter(composer);
  return { ok: true, via: 'enter' };
}
