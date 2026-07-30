import { useCallback, useEffect, useState } from 'react';
import { ChannelList } from '@/components/channel-list';
import { Diagnostics } from '@/components/diagnostics';
import { EmotePicker } from '@/components/emote-picker';
import { IntervalField } from '@/components/interval-field';
import { PowerToggle } from '@/components/power-toggle';
import { RotationList } from '@/components/rotation-list';
import { StatusPanel } from '@/components/status-panel';
import { addChannel, isChannelSaved, removeChannel } from '@/core/channels';
import {
  addToRotation,
  isInRotation,
  removeFromRotation,
  toggleRotationItem,
} from '@/core/rotation';
import type { Config, RotationItem } from '@/core/types';
import { type AlvoDeBusca, invalidarCatalogo, useEmoteCatalog } from '@/lib/use-emote-catalog';
import { useStorageItem } from '@/lib/use-storage-item';
import { type ActiveChannel, sendMessage } from '@/messaging';
import { channels, config, runtime } from '@/storage';

/**
 * Falha de RPC do popup para o service worker. O caso comum é a extensão ter
 * sido recarregada com o popup aberto, ou o SW ter morrido com erro no cold
 * start — nos dois o conserto é recarregar a extensão.
 */
function falhaDeRpc(erro: unknown): string {
  return `O service worker não respondeu (${detalhar(erro)}). Recarregue a extensão em chrome://extensions e tente de novo.`;
}

function detalhar(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

export default function App() {
  const canais = useStorageItem(channels);
  const cfg = useStorageItem(config);
  // `local:power` é intenção e não é lido aqui: quem manda na UI é o status de
  // execução, que vive no runtime.
  const rt = useStorageItem(runtime);

  const [sugestao, setSugestao] = useState<ActiveChannel | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  /**
   * Toda ação do popup é async e sai de um handler síncrono. Com `void` cru, uma
   * escrita de storage que rejeitasse deixava o clique sem efeito e sem
   * explicação — o mesmo sintoma que o `powerOn` já tinha. Toda ação passa por
   * aqui, e o motivo aparece no banner do toggle.
   */
  const executar = useCallback((oQue: string, acao: () => Promise<unknown>) => {
    setErro(null);
    void acao().catch((causa: unknown) => {
      setErro(`Não foi possível ${oQue} (${detalhar(causa)}).`);
    });
  }, []);

  // Detecção da aba ativa: o popup remonta a cada abertura, então isso roda de
  // novo toda vez, que é o comportamento desejado.
  const detectar = useCallback(async () => {
    try {
      setSugestao(await sendMessage('activeChannel', undefined));
    } catch (causa) {
      // O motivo `no-tab` sozinho virava "abra uma aba da Kick", que manda
      // consertar a coisa errada quando o problema é o service worker.
      setSugestao({ detected: false, reason: 'no-tab' });
      setErro(falhaDeRpc(causa));
    }
  }, []);

  useEffect(() => {
    void detectar();
  }, [detectar]);

  const lista = canais ?? [];
  const rotation = cfg?.rotation ?? [];

  // A aba atachada é o alvo preferido; sem ela, a aba detectada serve. O catálogo
  // é o mesmo em qualquer canal, então qualquer aba da Kick resolve.
  const alvo: AlvoDeBusca | null = rt?.binding
    ? { slug: rt.binding.channelSlug, tabId: rt.binding.tabId }
    : sugestao?.detected
      ? { slug: sugestao.slug, tabId: sugestao.tabId }
      : null;

  const catalogo = useEmoteCatalog(alvo);

  const impedimento = (() => {
    if (!sugestao) return 'Verificando a aba atual…';
    if (!sugestao.detected) return 'Abra a aba de um canal da Kick para ligar.';
    if (!isChannelSaved(lista, sugestao.slug)) {
      return `Adicione "${sugestao.slug}" à lista antes de ligar.`;
    }
    return null;
  })();

  const erroDoCatalogo =
    alvo === null
      ? 'Abra uma aba de canal da Kick para carregar os emotes.'
      : (catalogo.error?.message ?? null);

  /** Lê o config na hora de escrever, para não gravar em cima de estado velho. */
  async function editarRotacao(mudar: (atual: RotationItem[]) => RotationItem[]): Promise<void> {
    const atual = await config.getValue();
    await config.setValue({ ...atual, rotation: mudar(atual.rotation) });
  }

  async function editarCadencia(mudanca: Partial<Config>): Promise<void> {
    const atual = await config.getValue();
    await config.setValue({ ...atual, ...mudanca });
  }

  return (
    <main className="flex flex-col">
      <PowerToggle
        runtime={rt}
        impedimento={impedimento}
        erro={erro}
        onLigar={() => {
          executar('ligar', async () => {
            if (!sugestao?.detected) return;
            try {
              const resposta = await sendMessage('powerOn', sugestao.tabId);
              if (!resposta.ok) setErro(resposta.reason ?? 'Não foi possível ligar.');
            } catch (causa) {
              // RPC tem conserto próprio (recarregar a extensão), e por isso a
              // mensagem é outra em vez da genérica do `executar`.
              setErro(falhaDeRpc(causa));
            }
          });
        }}
        onDesligar={() => {
          executar('desligar', async () => {
            try {
              await sendMessage('powerOff', undefined);
            } catch (causa) {
              setErro(falhaDeRpc(causa));
            }
          });
        }}
      />

      <ChannelList
        canais={lista}
        sugestao={sugestao}
        onAdicionar={(slug) => {
          executar(`adicionar "${slug}"`, async () => {
            await channels.setValue(addChannel(await channels.getValue(), slug, Date.now()));
            await detectar();
          });
        }}
        onRemover={(slug) => {
          executar(`remover "${slug}"`, async () => {
            await channels.setValue(removeChannel(await channels.getValue(), slug));
            await detectar();
          });
        }}
      />

      <RotationList
        rotation={rotation}
        onAlternarHabilitado={(emoteId) => {
          executar('mudar a rotação', () =>
            editarRotacao((atual) => toggleRotationItem(atual, emoteId)),
          );
        }}
        onRemover={(emoteId) => {
          executar('mudar a rotação', () =>
            editarRotacao((atual) => removeFromRotation(atual, emoteId)),
          );
        }}
      />

      <EmotePicker
        emotes={catalogo.data ?? []}
        rotation={rotation}
        carregando={catalogo.isFetching}
        erro={erroDoCatalogo}
        onRecarregar={() => {
          executar('recarregar os emotes', async () => {
            await invalidarCatalogo();
            await catalogo.refetch();
          });
        }}
        onAlternar={(emote) => {
          executar('mudar a rotação', () =>
            editarRotacao((atual) =>
              isInRotation(atual, emote.id)
                ? removeFromRotation(atual, emote.id)
                : addToRotation(atual, emote),
            ),
          );
        }}
      />

      <IntervalField
        config={cfg}
        onMudar={(mudanca) => executar('mudar a cadência', () => editarCadencia(mudanca))}
      />

      <StatusPanel runtime={rt} />

      <Diagnostics probe={rt?.probe ?? null} />
    </main>
  );
}
