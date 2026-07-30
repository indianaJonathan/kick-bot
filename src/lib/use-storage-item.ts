import { useEffect, useState } from 'react';

/**
 * Tipado estruturalmente para casar com qualquer item do WXT sem depender dos
 * genéricos de metadado da biblioteca.
 */
type Observavel<T> = {
  getValue(): Promise<T>;
  watch(callback: (novo: T) => void): () => void;
};

/**
 * O storage é a fonte de verdade e o popup não é dono de estado: aqui ele só lê
 * e observa. Reatividade por `storage.watch`, nunca por porta aberta — porta
 * mantém o service worker vivo à força e perde mensagem no ciclo de vida.
 *
 * Devolve `undefined` enquanto a primeira leitura não chegou.
 */
export function useStorageItem<T>(item: Observavel<T>): T | undefined {
  const [valor, setValor] = useState<T>();

  useEffect(() => {
    let vivo = true;
    item.getValue().then(
      (inicial) => {
        if (vivo) setValor(inicial);
      },
      (erro: unknown) => {
        // Sem isto o popup ficava eternamente no estado "primeira leitura não
        // chegou", com todos os campos vazios e nenhum motivo em lugar nenhum.
        console.error('[kick-chat-bot] leitura inicial do storage falhou', erro);
      },
    );
    const parar = item.watch((novo) => setValor(novo));
    return () => {
      vivo = false;
      parar();
    };
  }, [item]);

  return valor;
}
