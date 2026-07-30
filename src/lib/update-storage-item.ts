/**
 * Leitura-modificação-escrita de um item do storage, para o popup não repetir
 * `getValue()` seguido de `setValue({ ...atual })` em cada edição.
 *
 * Sem fila de propósito: é para os itens `local:` que o popup edita (config,
 * channels), onde a fonte de verdade é o storage e a reação vive nos `watch` do
 * service worker. O `session:runtime` **não** passa por aqui — ele tem regra
 * própria em `background/serial.ts` (`updateRuntime`), com a fila que evita a
 * corrida entre escritores.
 */
type WritableItem<T> = {
  getValue(): Promise<T>;
  setValue(value: T): Promise<void>;
};

export async function updateStorageItem<T>(
  item: WritableItem<T>,
  mudar: (atual: T) => T,
): Promise<void> {
  await item.setValue(mudar(await item.getValue()));
}
