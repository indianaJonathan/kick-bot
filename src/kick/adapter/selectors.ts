/**
 * TABELA ÚNICA de seletores do DOM da Kick. Nenhum `querySelector` com string
 * literal em qualquer outro arquivo — é a regra 2 do `AGENTS.md`, e é o que faz
 * um redesenho da Kick ser conserto de minutos: ler a linha vermelha do painel
 * de Diagnóstico e acrescentar um candidato aqui.
 *
 * O **primeiro** candidato de cada chave é o que o spike mediu em 28/07/2026,
 * Chrome 150 (ver `docs/kick-notes.md`). Os seguintes são degradação em ordem de
 * especificidade.
 */

/**
 * Descendentes do painel de sugestão, relativos a ele. Ficam aqui, e não soltos
 * no `submit.ts`, porque também são estrutura do DOM da Kick — medidos no M1.
 */
export const PANEL_INNER = {
  /** É por opacidade que o painel é animado, e onde ela é legível. */
  animated: '.transition-opacity',
  items: 'li',
} as const;

export type SelectorKey = 'composer' | 'sendButton' | 'messageList' | 'suggestionPanel';

export type SelectorSpec = {
  /** Em ordem: o primeiro que casar vence. */
  candidates: string[];
  /** Miss em `required` → `BLOCKED_ADAPTER`. */
  required: boolean;
  /** Aparece no painel de Diagnóstico, em português, para leitura humana. */
  description: string;
};

export const SELECTORS: Record<SelectorKey, SelectorSpec> = {
  composer: {
    required: true,
    description: 'campo de texto do chat',
    candidates: [
      'div[data-testid="chat-input"][data-lexical-editor="true"]',
      'div[data-testid="chat-input"]',
      '#chat-input-wrapper div[contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
    ],
  },
  sendButton: {
    // Não é obrigatório porque existe o fallback de Enter sintético.
    required: false,
    description: 'botão de envio',
    // Candidato único de propósito: um seletor genérico de botão poderia casar
    // com outro botão do rodapé, e clicar em botão errado é pior que cair para
    // o Enter. Se a Kick renomear o id, o Diagnóstico avisa e a gente acrescenta
    // o novo aqui.
    candidates: ['#send-message-button'],
  },
  messageList: {
    // Obrigatório: sem ela não há como confirmar envio, e sucesso presumido não
    // pode parecer sucesso real.
    required: true,
    description: 'lista de mensagens',
    candidates: [
      '#chatroom-messages[data-testid="chatroom-messages"]',
      '#chatroom-messages',
      '[data-testid="chatroom-messages"]',
    ],
  },
  suggestionPanel: {
    required: false,
    description: 'painel de sugestão de emote',
    candidates: ['#chat-emote-suggestion-panel'],
  },
};
