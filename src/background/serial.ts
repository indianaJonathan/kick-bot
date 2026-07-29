import type { Runtime } from '@/core/types';
import { runtime } from '@/storage';

/**
 * Fila única para **tudo** que lê-modifica-escreve `session:runtime`.
 *
 * Sem ela, um comando e um `reconcile` leem o mesmo snapshot e o último a
 * escrever apaga o trabalho do outro. Foi exatamente esse o bug: `powerOn`
 * gravava `channels` para marcar o canal como verificado, isso disparava
 * `channels.watch` → `reconcile`, o reconcile lia o runtime com `binding: null`,
 * o `powerOn` gravava o binding, e o reconcile escrevia o snapshot velho de
 * volta — resultado, `power` ligado com `binding` nulo e nenhum erro na tela.
 *
 * Serializar o `reconcile` contra si mesmo não bastava: a corrida é entre
 * escritores diferentes.
 *
 * **Não chamar `serialize` de dentro de `serialize`** — a fila não é reentrante
 * e o aninhamento travaria. Comandos rodam aqui dentro; quem chama `reconcile()`
 * é o entrypoint, depois de o comando terminar.
 */
let fila: Promise<unknown> = Promise.resolve();

export function serialize<T>(operacao: () => Promise<T>): Promise<T> {
  const proxima = fila.then(operacao, operacao);
  // A fila nunca fica envenenada por uma operação que rejeitou.
  fila = proxima.catch(() => undefined);
  return proxima;
}

/**
 * Leitura-modificação-escrita atômica do runtime. Use isto em vez de
 * `runtime.getValue()` + `runtime.setValue({ ...antigo })`, que é a forma exata
 * do bug acima.
 */
export function updateRuntime(mudar: (atual: Runtime) => Runtime): Promise<Runtime> {
  return serialize(async () => {
    const proximo = mudar(await runtime.getValue());
    await runtime.setValue(proximo);
    return proximo;
  });
}
