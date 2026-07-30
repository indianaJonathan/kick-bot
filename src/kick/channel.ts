/**
 * Conhecimento de URL da Kick. Puro, e importado tanto pelo service worker
 * (binding) quanto pelo content script — daí não morar em nenhum dos dois.
 *
 * Não é seletor de DOM: a regra do `AGENTS.md` sobre `selectors.ts` não se
 * aplica aqui.
 */

/**
 * Formato de slug aceito, tanto vindo de URL quanto do campo de texto. É
 * **aposta** sobre o formato de username da Kick, não fato medido: serve para
 * recusar lixo óbvio, e a validação de verdade é o bind funcionar (é o que grava
 * `verifiedAt`).
 */
const FORMATO_DE_SLUG = /^[a-z0-9_-]{1,32}$/;

/**
 * Slug **candidato** a partir de uma URL. Página de canal é caminho de um único
 * segmento (`https://kick.com/<slug>`), então qualquer coisa com mais segmentos
 * não é canal.
 *
 * "Candidato" porque `/browse` e afins também têm um segmento. Quem decide de
 * verdade é o probe do adaptador, que exige o composer do chat — ligar numa
 * página sem chat termina em `BLOCKED_ADAPTER`, com o motivo na tela.
 */
export function channelSlugFromUrl(rawUrl: string | undefined | null): string | null {
  const url = parse(rawUrl);
  if (!url) return null;
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length !== 1) return null;
  const slug = segments[0]?.toLowerCase();
  // Mesmo formato exigido do que o usuário digita: o slug entra na whitelist e é
  // interpolado na rota `/emotes/<slug>`, e o caminho da URL não é mais confiável
  // que o campo de texto.
  return slug && FORMATO_DE_SLUG.test(slug) ? slug : null;
}

/** Serve para o popup distinguir "não é a Kick" de "é a Kick, mas não é canal". */
export function isKickHost(rawUrl: string | undefined | null): boolean {
  return parse(rawUrl) !== null;
}

/**
 * Aceita o que o usuário colar: slug puro, `@slug`, `kick.com/slug` ou a URL
 * inteira. `null` quando não dá para extrair um slug plausível.
 */
export function normalizeChannelInput(raw: string): string | null {
  const texto = raw.trim();
  if (!texto) return null;
  if (texto.includes('/')) {
    return channelSlugFromUrl(texto.startsWith('http') ? texto : `https://${texto}`);
  }
  const slug = texto.toLowerCase().replace(/^@/, '');
  return FORMATO_DE_SLUG.test(slug) ? slug : null;
}

function parse(rawUrl: string | undefined | null): URL | null {
  if (!rawUrl) return null;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.hostname !== 'kick.com' && !url.hostname.endsWith('.kick.com')) return null;
  return url;
}
