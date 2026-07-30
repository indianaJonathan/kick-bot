import type { EmoteKind, EmoteRef } from '@/core/types';

/**
 * CDN público: `<img src>` em página de extensão é carregamento de imagem comum,
 * e o CSP de `extension_pages` restringe `script-src`, não `img-src`. Nenhuma
 * permissão é necessária para `files.kick.com`.
 */
export function emoteImageUrl(id: string): string {
  return `https://files.kick.com/emotes/${id}/fullsize`;
}

/**
 * Casa a imagem de um emote já renderizada no chat. Vive aqui, junto de
 * `emoteImageUrl`, porque deriva da mesma forma de URL do CDN — se uma mudar, as
 * duas mudam no mesmo arquivo.
 */
export function emoteImageSelector(id: string): string {
  return `img[src*="/emotes/${id}/"]`;
}

/**
 * Grupo → kind. O grupo do canal **não está aqui de propósito**: ele vem com
 * `id` numérico e `slug`, e fica fora do catálogo (ver `EmoteKind`).
 */
const KIND_POR_GRUPO: Record<string, EmoteKind> = {
  Global: 'global',
  Emoji: 'emoji',
  Collectibles: 'collectibles',
};

/**
 * O `id` é interpolado em URL (`emoteImageUrl`) e em seletor CSS
 * (`emoteImageSelector`), então só passa o que é seguro nos dois: um id com `"`
 * ou `]` faria o `querySelector` do `verify.ts` lançar, e um com `/` ou `..`
 * apontaria o `src` para outro caminho do CDN.
 */
const FORMATO_DE_ID = /^[A-Za-z0-9_-]{1,32}$/;

/**
 * O `name` vai literal dentro do token (`[emote:<id>:<name>]`), que é o `content`
 * da mensagem. `]`, `[` ou quebra de linha no nome quebram o token e fazem o
 * resto virar texto solto no chat.
 */
const FORMATO_DE_NOME = /^[^[\]\p{Cc}]{1,64}$/u;

/**
 * Normaliza o corpo de `GET /emotes/<slug>`, que é um array heterogêneo de
 * quatro grupos — formato medido no spike, em `docs/kick-notes.md`.
 *
 * É payload externo: qualquer coisa fora do formato esperado é descartada em vez
 * de derrubar o popup. Um redesenho da rota vira "catálogo vazio", que a UI
 * mostra como erro acionável.
 */
export function normalizeEmoteCatalog(payload: unknown): EmoteRef[] {
  if (!Array.isArray(payload)) return [];
  const porId = new Map<string, EmoteRef>();

  for (const grupo of payload) {
    const idDoGrupo = (grupo as { id?: unknown } | null)?.id;
    // Grupo do canal tem id numérico; os outros três têm id string.
    if (typeof idDoGrupo !== 'string') continue;
    const kind = KIND_POR_GRUPO[idDoGrupo];
    if (!kind) continue;

    const emotes = (grupo as { emotes?: unknown }).emotes;
    if (!Array.isArray(emotes)) continue;

    for (const bruto of emotes) {
      const item = bruto as { id?: unknown; name?: unknown; subscribers_only?: unknown } | null;
      // A API devolve `id` numérico; o domínio usa string.
      const id =
        typeof item?.id === 'number'
          ? String(item.id)
          : typeof item?.id === 'string' && item.id !== ''
            ? item.id
            : null;
      if (id === null || !FORMATO_DE_ID.test(id)) continue;
      if (typeof item?.name !== 'string' || !FORMATO_DE_NOME.test(item.name)) continue;
      if (porId.has(id)) continue;
      porId.set(id, {
        id,
        name: item.name,
        imageUrl: emoteImageUrl(id),
        kind,
        subscribersOnly: item.subscribers_only === true,
      });
    }
  }

  return [...porId.values()];
}

/**
 * Só o content script pode chamar isso: same-origin, com cookie e fingerprint
 * reais. Do service worker a rota responde 403 do Cloudflare — medido no M1.
 */
export async function fetchChannelEmotes(slug: string): Promise<EmoteRef[]> {
  const resposta = await fetch(`/emotes/${encodeURIComponent(slug)}`, {
    headers: { accept: 'application/json' },
  });
  if (!resposta.ok) throw new Error(`/emotes/${slug} respondeu ${resposta.status}`);
  return normalizeEmoteCatalog(await resposta.json());
}
