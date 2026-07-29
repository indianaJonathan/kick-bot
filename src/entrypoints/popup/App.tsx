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
  const detalhe = erro instanceof Error ? erro.message : String(erro);
  return `O service worker não respondeu (${detalhe}). Recarregue a extensão em chrome://extensions e tente de novo.`;
}

export default function App() {
  const canais = useStorageItem(channels);
  const cfg = useStorageItem(config);
  // `local:power` é intenção e não é lido aqui: quem manda na UI é o status de
  // execução, que vive no runtime.
  const rt = useStorageItem(runtime);

  const [sugestao, setSugestao] = useState<ActiveChannel | null>(null);
  const [erroAoLigar, setErroAoLigar] = useState<string | null>(null);

  // Detecção da aba ativa: o popup remonta a cada abertura, então isso roda de
  // novo toda vez, que é o comportamento desejado.
  const detectar = useCallback(async () => {
    try {
      setSugestao(await sendMessage('activeChannel', undefined));
    } catch {
      setSugestao({ detected: false, reason: 'no-tab' });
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
        erro={erroAoLigar}
        onLigar={() => {
          void (async () => {
            if (!sugestao?.detected) return;
            setErroAoLigar(null);
            try {
              const resposta = await sendMessage('powerOn', sugestao.tabId);
              if (!resposta.ok) setErroAoLigar(resposta.reason ?? 'Não foi possível ligar.');
            } catch (erro) {
              // Sem isto a promessa rejeitava em silêncio e o clique parecia
              // não ter efeito nenhum.
              setErroAoLigar(falhaDeRpc(erro));
            }
          })();
        }}
        onDesligar={() => {
          void (async () => {
            setErroAoLigar(null);
            try {
              await sendMessage('powerOff', undefined);
            } catch (erro) {
              setErroAoLigar(falhaDeRpc(erro));
            }
          })();
        }}
      />

      <ChannelList
        canais={lista}
        sugestao={sugestao}
        onAdicionar={(slug) => {
          void (async () => {
            await channels.setValue(addChannel(await channels.getValue(), slug, Date.now()));
            await detectar();
          })();
        }}
        onRemover={(slug) => {
          void (async () => {
            await channels.setValue(removeChannel(await channels.getValue(), slug));
            await detectar();
          })();
        }}
      />

      <RotationList
        rotation={rotation}
        onAlternarHabilitado={(emoteId) => {
          void editarRotacao((atual) => toggleRotationItem(atual, emoteId));
        }}
        onRemover={(emoteId) => {
          void editarRotacao((atual) => removeFromRotation(atual, emoteId));
        }}
      />

      <EmotePicker
        emotes={catalogo.data ?? []}
        rotation={rotation}
        carregando={catalogo.isFetching}
        erro={erroDoCatalogo}
        onRecarregar={() => {
          void (async () => {
            await invalidarCatalogo();
            await catalogo.refetch();
          })();
        }}
        onAlternar={(emote) => {
          void editarRotacao((atual) =>
            isInRotation(atual, emote.id)
              ? removeFromRotation(atual, emote.id)
              : addToRotation(atual, emote),
          );
        }}
      />

      <IntervalField config={cfg} onMudar={(mudanca) => void editarCadencia(mudanca)} />

      <StatusPanel runtime={rt} />

      <Diagnostics probe={rt?.probe ?? null} />
    </main>
  );
}
