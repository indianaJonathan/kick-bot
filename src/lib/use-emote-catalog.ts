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
      } catch (causa) {
        // Exceção aqui só acontece quando ninguém escuta na aba. O caso comum é
        // a extensão ter sido recarregada depois de a aba já estar aberta: o
        // Chrome não reinjeta content script em aba existente. O motivo cru vai
        // junto porque "não respondeu" sozinho não distingue esse caso de um
        // erro dentro do handler.
        throw new Error(
          `A aba da Kick não respondeu (${causa instanceof Error ? causa.message : String(causa)}). Se você recarregou a extensão, dê F5 na página da Kick.`,
        );
      }
      if (!resultado.ok) throw new Error(`A Kick recusou a busca de emotes: ${resultado.reason}`);

      // O cache é otimização: falhar em gravar não pode transformar uma busca que
      // deu certo em erro na tela. O preço é refetch na próxima abertura.
      try {
        await emoteCache.setValue({ fetchedAt: Date.now(), emotes: resultado.emotes });
      } catch (erro) {
        console.warn('[kick-chat-bot] não consegui guardar o catálogo de emotes', erro);
      }
      return resultado.emotes;
    },
  });
}

/** Descarta o cache em disco antes de buscar de novo. */
export async function invalidarCatalogo(): Promise<void> {
  await emoteCache.setValue(null);
}
