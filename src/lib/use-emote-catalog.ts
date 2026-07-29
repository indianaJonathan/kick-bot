import { useQuery } from '@tanstack/react-query';
import type { EmoteRef } from '@/core/types';
import { type FetchEmotesResult, sendMessage } from '@/messaging';
import { EMOTE_CACHE_TTL_MS, emoteCache } from '@/storage';

/** A aba da Kick por onde a busca sai; sem ela não há como buscar. */
export type AlvoDeBusca = { slug: string; tabId: number };

/**
 * O cache que importa vive no storage, não na memória do TanStack Query: o popup
 * remonta a cada abertura, então TTL em memória não sobreviveria à segunda
 * abertura. O Query cuida de carregamento, erro e retry dentro de uma abertura.
 */
export function useEmoteCatalog(alvo: AlvoDeBusca | null) {
  return useQuery<EmoteRef[]>({
    // Uma chave só: o catálogo não depende do canal.
    queryKey: ['emotes'],
    enabled: alvo !== null,
    retry: 1,
    queryFn: async () => {
      if (!alvo) throw new Error('Sem aba da Kick para buscar os emotes.');
      const guardado = await emoteCache.getValue();
      if (guardado && Date.now() - guardado.fetchedAt < EMOTE_CACHE_TTL_MS) {
        return guardado.emotes;
      }

      let resultado: FetchEmotesResult;
      try {
        resultado = await sendMessage('fetchEmotes', alvo.slug, alvo.tabId);
      } catch {
        // Exceção aqui só acontece quando ninguém escuta na aba. O caso comum é
        // a extensão ter sido recarregada depois de a aba já estar aberta: o
        // Chrome não reinjeta content script em aba existente.
        throw new Error(
          'A aba da Kick não respondeu. Se você recarregou a extensão, dê F5 na página da Kick.',
        );
      }
      if (!resultado.ok) throw new Error(`A Kick recusou a busca de emotes: ${resultado.reason}`);

      await emoteCache.setValue({ fetchedAt: Date.now(), emotes: resultado.emotes });
      return resultado.emotes;
    },
  });
}

/** Descarta o cache em disco antes de buscar de novo. */
export async function invalidarCatalogo(): Promise<void> {
  await emoteCache.setValue(null);
}
