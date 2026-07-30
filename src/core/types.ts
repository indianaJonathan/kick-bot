// Tipos de domínio. Puro por regra: nada de `browser`, nada de DOM.

/**
 * Sem `'channel'` de propósito: emote de canal ficou fora do catálogo. A rotação
 * é global e vale para qualquer canal da lista, então um emote do canal A não
 * teria sentido rodando no canal B.
 */
export type EmoteKind = 'global' | 'emoji' | 'collectibles';

/**
 * `id` é string aqui, mas `/emotes/<slug>` devolve number — a normalização
 * acontece na borda, em `kick/emotes.ts`. `imageUrl` também é derivado
 * (`files.kick.com/emotes/<id>/fullsize`), não vem no payload.
 * Ver `docs/kick-notes.md`.
 */
export type EmoteRef = {
  id: string;
  name: string;
  imageUrl: string;
  kind: EmoteKind;
  subscribersOnly: boolean;
};

/**
 * Chaveado por `emote.id`: o mesmo emote duas vezes na rotação não serve para
 * nada (a Kick filtra duplicata consecutiva), então não há `itemId` separado.
 */
export type RotationItem = {
  emote: EmoteRef;
  enabled: boolean;
};

export type RotationOrder = 'sequential' | 'random';

export type Config = {
  rotation: RotationItem[];
  cursor: number;
  intervalMs: number;
  jitterMs: number;
  order: RotationOrder;
};

/** Intenção do usuário, não estado de execução. Sobrevive a reinício. */
export type Power = { on: boolean; since: number | null };

/**
 * Canal que o usuário adicionou à lista. `verifiedAt` só é preenchido quando um
 * bind funcionou de verdade nesse canal — um slug digitado à mão entra com
 * `null` e continua assim até ser confirmado.
 */
export type SavedChannel = { slug: string; addedAt: number; verifiedAt: number | null };

/** Whitelist: o bot só liga em canal que está aqui. */
export type Channels = SavedChannel[];

export type Binding = { tabId: number; channelSlug: string; boundAt: number };

export type Status =
  | 'IDLE'
  | 'ARMED'
  | 'SENDING'
  | 'BLOCKED_NO_TAB'
  | 'BLOCKED_CHANNEL_MISMATCH'
  /** O canal atachado saiu da lista de canais salvos. */
  | 'BLOCKED_CHANNEL_NOT_SAVED'
  | 'BLOCKED_LOGIN'
  | 'BLOCKED_ADAPTER'
  | 'PAUSED_ERRORS';

/**
 * O mínimo acionável: cada valor leva a uma decisão diferente no tick.
 *
 * Sem `SLOW_MODE`: ninguém mediu como o slow mode aparece no DOM da Kick, e
 * inventar um seletor para isso seria adivinhação. Enquanto isso ele cai em
 * `UNKNOWN` com o motivo cru no `detail` — quando aparecer ao vivo, o valor e o
 * classificador nascem juntos, com base em medição.
 */
export type SendFailure = 'NOT_LOGGED_IN' | 'ADAPTER_BROKEN' | 'UNKNOWN';

/** Uma chave da tabela de seletores, resolvida contra o DOM da Kick. */
export type ProbeEntry = {
  key: string;
  required: boolean;
  matched: string | null;
  candidates: string[];
};

export type ProbeReport = { at: number; ok: boolean; entries: ProbeEntry[] };

export type LogEntry =
  | { at: number; kind: 'sent'; emoteName: string; confirmed: boolean }
  | { at: number; kind: 'failed'; emoteName: string; failure: SendFailure; detail?: string }
  | { at: number; kind: 'blocked'; status: Status; detail?: string }
  /**
   * Exceção do próprio ciclo, e não do envio: storage que rejeitou, alarme que
   * não criou. Existe porque sem ela esse caso não aparecia em lugar nenhum —
   * o `void runTick()` engolia a rejeição e o badge seguia verde com o bot
   * parado, que é a falha nº 4 de volta.
   */
  | { at: number; kind: 'error'; detail: string };

export type Runtime = {
  status: Status;
  epoch: number;
  binding: Binding | null;
  nextFireAt: number | null;
  consecutiveFailures: number;
  username: string | null;
  probe: ProbeReport | null;
  /**
   * Último heartbeat do content script. Existe para tolerar os 3 ciclos que o
   * plano prevê antes de declarar a aba muda — sem essa tolerância um F5
   * derrubaria a cadência, que é exatamente a falha nº 2.
   */
  lastHeartbeatAt: number | null;
  log: LogEntry[];
};

/**
 * Uma entrada só, não uma por canal: sem os emotes do canal, o catálogo é o
 * mesmo em qualquer lugar da Kick, e cachear por slug seria refetch idêntico a
 * cada troca de canal.
 */
export type EmoteCatalog = { fetchedAt: number; emotes: EmoteRef[] };
