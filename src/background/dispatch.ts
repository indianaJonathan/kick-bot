/**
 * Os listeners do service worker são síncronos e o trabalho deles é async, então
 * cada um dispara uma promessa que ninguém espera. Com `void` cru, uma rejeição
 * (storage indisponível, alarme que não criou) desaparecia sem rastro: o listener
 * seguinte rodava como se nada tivesse acontecido, e o único sinal era o bot
 * parado. Isto é o mínimo que faz o motivo sobreviver — o console do service
 * worker, com o nome da origem do evento.
 *
 * Não é lugar de tratar erro: quem sabe tratar é `reconcile()`, e a falha aqui é
 * justamente ele não ter conseguido rodar.
 */
export function dispatch(origem: string, tarefa: () => Promise<unknown>): void {
  void tarefa().catch((erro: unknown) => {
    console.error(`[kick-chat-bot] falha em "${origem}"`, erro);
  });
}
