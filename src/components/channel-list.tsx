import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Channels } from '@/core/types';
import { normalizeChannelInput } from '@/kick/channel';
import type { ActiveChannel } from '@/messaging';

type Props = {
  canais: Channels;
  /** `null` enquanto a detecção não respondeu. */
  sugestao: ActiveChannel | null;
  onAdicionar: (slug: string) => void;
  onRemover: (slug: string) => void;
};

const SEM_SUGESTAO: Record<Exclude<ActiveChannel, { detected: true }>['reason'], string> = {
  'no-tab': 'Nenhuma aba ativa.',
  'not-kick': 'A aba atual não é da Kick.',
  'not-a-channel': 'A aba atual não é uma página de canal.',
};

export function ChannelList({ canais, sugestao, onAdicionar, onRemover }: Props) {
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  function adicionarDigitado() {
    const slug = normalizeChannelInput(texto);
    if (!slug) {
      setErro('Não reconheci isso como canal. Use o nome do canal ou a URL dele.');
      return;
    }
    setErro(null);
    setTexto('');
    onAdicionar(slug);
  }

  return (
    <section className="flex flex-col gap-3 p-4">
      <h2 className="font-medium text-xs uppercase tracking-wide text-text-muted">Canais</h2>

      {/* Sugestão da aba atual: detecta, mas nunca adiciona sozinha. */}
      {sugestao?.detected && !sugestao.saved && (
        <button
          type="button"
          onClick={() => onAdicionar(sugestao.slug)}
          className="flex items-center gap-2 rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-left text-xs hover:bg-accent/20"
        >
          <Plus className="size-4 shrink-0 text-accent" />
          <span className="truncate">
            Adicionar <strong className="font-semibold">{sugestao.slug}</strong>, da aba atual
          </span>
        </button>
      )}
      {sugestao && !sugestao.detected && (
        <p className="text-text-muted text-xs">{SEM_SUGESTAO[sugestao.reason]}</p>
      )}

      {canais.length === 0 ? (
        <p className="text-text-muted text-xs">
          Nenhum canal salvo. O bot só liga em canal desta lista.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {canais.map((canal) => (
            <li
              key={canal.slug}
              className="flex items-center justify-between gap-2 rounded-md bg-surface-raised px-3 py-2"
            >
              <span className="min-w-0 truncate text-sm">{canal.slug}</span>
              <div className="flex shrink-0 items-center gap-2">
                {canal.verifiedAt === null && (
                  <span
                    className="text-text-muted text-xs"
                    title="Ainda não foi confirmado: nenhum bind funcionou neste canal"
                  >
                    não confirmado
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onRemover(canal.slug)}
                  aria-label={`Remover ${canal.slug}`}
                  className="text-text-muted hover:text-text"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <input
          value={texto}
          onChange={(evento) => setTexto(evento.target.value)}
          onKeyDown={(evento) => {
            if (evento.key === 'Enter') adicionarDigitado();
          }}
          placeholder="nome do canal ou URL"
          className="min-w-0 flex-1 rounded-md border border-border bg-surface-raised px-2 py-1.5 text-sm placeholder:text-text-muted focus:border-accent focus:outline-none"
        />
        <button
          type="button"
          onClick={adicionarDigitado}
          disabled={texto.trim() === ''}
          className="rounded-md border border-border px-3 py-1.5 text-sm hover:border-accent disabled:opacity-40"
        >
          Adicionar
        </button>
      </div>
      {erro && <p className="text-xs text-amber-400">{erro}</p>}
    </section>
  );
}
