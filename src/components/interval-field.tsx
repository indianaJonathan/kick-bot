import { NumberField } from '@base-ui/react/number-field';
import { MIN_DELAY_MS } from '@/core/schedule';
import type { Config, RotationOrder } from '@/core/types';
import { cn } from '@/lib/utils';

const PISO_EM_SEGUNDOS = MIN_DELAY_MS / 1000;

type Props = {
  config: Config | undefined;
  onMudar: (mudanca: Partial<Pick<Config, 'intervalMs' | 'jitterMs' | 'order'>>) => void;
};

/**
 * Intervalo, jitter e ordem. Em segundos na tela, milissegundos no storage.
 *
 * O piso de 30s é escolha nossa, não da API: alarme não tem mínimo com a
 * extensão carregada unpacked, e abaixo disso é território de rate limit.
 */
export function IntervalField({ config, onMudar }: Props) {
  const intervaloEmSegundos = Math.round((config?.intervalMs ?? 60_000) / 1000);
  const jitterEmSegundos = Math.round((config?.jitterMs ?? 5_000) / 1000);
  const ordem: RotationOrder = config?.order ?? 'sequential';

  return (
    <section className="flex flex-col gap-3 border-border border-t p-4">
      <h2 className="font-medium text-text-muted text-xs uppercase tracking-wide">Cadência</h2>

      {/* Empilhados: dois campos lado a lado não cabem em 22rem, porque o input
          do NumberField tem largura intrínseca de 20 caracteres. */}
      <div className="flex flex-col gap-2">
        <Campo
          rotulo="Intervalo"
          sufixo="s"
          valor={intervaloEmSegundos}
          minimo={PISO_EM_SEGUNDOS}
          onMudar={(segundos) => onMudar({ intervalMs: segundos * 1000 })}
        />
        <Campo
          rotulo="Jitter"
          sufixo="±s"
          valor={jitterEmSegundos}
          minimo={0}
          onMudar={(segundos) => onMudar({ jitterMs: segundos * 1000 })}
        />
      </div>

      <div className="flex gap-1">
        {(['sequential', 'random'] as RotationOrder[]).map((valor) => (
          <button
            key={valor}
            type="button"
            onClick={() => onMudar({ order: valor })}
            className={cn(
              'rounded-md px-2 py-1 text-xs',
              ordem === valor ? 'bg-accent/20 text-accent' : 'text-text-muted hover:text-text',
            )}
          >
            {valor === 'sequential' ? 'Em ordem' : 'Aleatório'}
          </button>
        ))}
      </div>

      <p className="text-text-muted text-xs">
        Mínimo de {PISO_EM_SEGUNDOS}s. O jitter sorteia dentro de ±{jitterEmSegundos}s, e o
        resultado nunca cai abaixo do mínimo.
      </p>
    </section>
  );
}

function Campo({
  rotulo,
  sufixo,
  valor,
  minimo,
  onMudar,
}: {
  rotulo: string;
  sufixo: string;
  valor: number;
  minimo: number;
  onMudar: (valor: number) => void;
}) {
  return (
    <NumberField.Root
      value={valor}
      min={minimo}
      step={5}
      onValueChange={(novo) => {
        // `null` quando o campo fica vazio: aí não escrevemos nada.
        if (novo !== null) onMudar(Math.max(minimo, Math.round(novo)));
      }}
      className="flex w-full min-w-0 items-center justify-between gap-3"
    >
      <NumberField.ScrubArea className="min-w-0">
        <span className="text-text-muted text-xs">
          {rotulo} ({sufixo})
        </span>
      </NumberField.ScrubArea>
      <NumberField.Group className="flex w-28 shrink-0 items-center overflow-hidden rounded-md border border-border bg-surface-raised focus-within:border-accent">
        <NumberField.Decrement className="shrink-0 px-2 py-1 text-text-muted hover:text-text">
          −
        </NumberField.Decrement>
        {/* `size={1}` mata a largura intrínseca do input; o flex cuida do resto. */}
        <NumberField.Input
          size={1}
          className="min-w-0 flex-1 bg-transparent py-1 text-center text-sm focus:outline-none"
        />
        <NumberField.Increment className="shrink-0 px-2 py-1 text-text-muted hover:text-text">
          +
        </NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  );
}
