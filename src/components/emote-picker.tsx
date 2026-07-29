import { RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { isInRotation } from '@/core/rotation';
import type { EmoteKind, EmoteRef, RotationItem } from '@/core/types';
import { cn } from '@/lib/utils';

const GRUPOS: { valor: EmoteKind | 'todos'; rotulo: string }[] = [
  { valor: 'todos', rotulo: 'Todos' },
  { valor: 'global', rotulo: 'Globais' },
  { valor: 'emoji', rotulo: 'Emojis' },
  { valor: 'collectibles', rotulo: 'Collectibles' },
];

type Props = {
  emotes: EmoteRef[];
  rotation: RotationItem[];
  carregando: boolean;
  /** Texto acionável, nunca spinner eterno. */
  erro: string | null;
  onRecarregar: () => void;
  onAlternar: (emote: EmoteRef) => void;
};

export function EmotePicker({
  emotes,
  rotation,
  carregando,
  erro,
  onRecarregar,
  onAlternar,
}: Props) {
  const [busca, setBusca] = useState('');
  const [grupo, setGrupo] = useState<EmoteKind | 'todos'>('todos');

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return emotes.filter(
      (emote) =>
        (grupo === 'todos' || emote.kind === grupo) &&
        (termo === '' || emote.name.toLowerCase().includes(termo)),
    );
  }, [emotes, busca, grupo]);

  return (
    <section className="flex flex-col gap-2 border-border border-t p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium text-text-muted text-xs uppercase tracking-wide">Emotes</h2>
        <button
          type="button"
          onClick={onRecarregar}
          disabled={carregando}
          className="flex items-center gap-1 text-text-muted text-xs hover:text-text disabled:opacity-40"
        >
          <RefreshCw className={cn('size-3', carregando && 'animate-spin')} />
          Recarregar
        </button>
      </div>

      {erro ? (
        <div className="flex flex-col gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
          <p className="text-amber-300 text-xs">{erro}</p>
          <button
            type="button"
            onClick={onRecarregar}
            className="self-start rounded-md border border-amber-500/40 px-2 py-1 text-amber-200 text-xs hover:bg-amber-500/20"
          >
            Tentar de novo
          </button>
        </div>
      ) : carregando && emotes.length === 0 ? (
        <p className="text-text-muted text-xs">Carregando o catálogo…</p>
      ) : (
        <>
          <div className="flex gap-1">
            {GRUPOS.map(({ valor, rotulo }) => (
              <button
                key={valor}
                type="button"
                onClick={() => setGrupo(valor)}
                className={cn(
                  'rounded-md px-2 py-1 text-xs',
                  grupo === valor ? 'bg-accent/20 text-accent' : 'text-text-muted hover:text-text',
                )}
              >
                {rotulo}
              </button>
            ))}
          </div>

          <input
            value={busca}
            onChange={(evento) => setBusca(evento.target.value)}
            placeholder="buscar por nome"
            className="rounded-md border border-border bg-surface-raised px-2 py-1.5 text-sm placeholder:text-text-muted focus:border-accent focus:outline-none"
          />

          {visiveis.length === 0 ? (
            <p className="text-text-muted text-xs">Nenhum emote com esse nome.</p>
          ) : (
            <ul className="grid max-h-40 grid-cols-6 gap-1 overflow-y-auto">
              {visiveis.map((emote) => {
                const escolhido = isInRotation(rotation, emote.id);
                return (
                  <li key={emote.id}>
                    <button
                      type="button"
                      onClick={() => onAlternar(emote)}
                      title={`${emote.name}${escolhido ? ' — na rotação' : ''}`}
                      className={cn(
                        'flex size-11 items-center justify-center rounded-md border p-1',
                        escolhido
                          ? 'border-accent bg-accent/15'
                          : 'border-transparent hover:border-border',
                      )}
                    >
                      <img
                        src={emote.imageUrl}
                        alt={emote.name}
                        loading="lazy"
                        className="max-h-full max-w-full"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-text-muted text-xs">
            {visiveis.length} de {emotes.length} emotes. Emote de canal fica fora: a rotação vale em
            qualquer canal da sua lista.
          </p>
        </>
      )}
    </section>
  );
}
