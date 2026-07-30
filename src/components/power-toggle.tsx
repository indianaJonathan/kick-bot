import { Switch } from '@base-ui/react/switch';
import type { Runtime, Status } from '@/core/types';
import { cn } from '@/lib/utils';

const ROTULO: Record<Status, string> = {
  IDLE: 'Desligado',
  ARMED: 'Ligado',
  SENDING: 'Enviando',
  BLOCKED_NO_TAB: 'Parado: a aba sumiu',
  BLOCKED_CHANNEL_MISMATCH: 'Parado: a aba trocou de canal',
  BLOCKED_CHANNEL_NOT_SAVED: 'Parado: canal fora da sua lista',
  BLOCKED_LOGIN: 'Parado: você não está logado',
  BLOCKED_ADAPTER: 'Parado: o chat da Kick mudou',
  PAUSED_ERRORS: 'Pausado por erros seguidos',
};

type Props = {
  runtime: Runtime | undefined;
  /** `null` quando não há como ligar; o texto é o motivo, mostrado ao usuário. */
  impedimento: string | null;
  /** Falha da última ação do popup, seja ela qual for. Nunca fica invisível. */
  erro: string | null;
  onLigar: () => void;
  onDesligar: () => void;
};

export function PowerToggle({ runtime, impedimento, erro, onLigar, onDesligar }: Props) {
  const status = runtime?.status ?? 'IDLE';
  const ultimoMotivo = runtime?.log.at(-1);
  const detalhe = ultimoMotivo?.kind === 'blocked' ? ultimoMotivo.detail : undefined;

  // Reflete execução, não intenção. `local:power` sobrevive a reinício mas o
  // binding vive em `session:` e não — mostrar o toggle ligado nesse estado seria
  // dizer que o bot está rodando quando ele está parado. Clicar num toggle
  // parado tenta atachar de novo à aba atual.
  const rodando = status === 'ARMED' || status === 'SENDING';

  return (
    <section className="flex flex-col gap-2 border-border border-b p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-medium text-sm">Kick Chat Bot</h1>
          <p className={cn('truncate text-xs', rodando ? 'text-accent' : 'text-text-muted')}>
            {ROTULO[status]}
          </p>
        </div>

        <Switch.Root
          checked={rodando}
          disabled={!rodando && impedimento !== null}
          onCheckedChange={(marcado) => (marcado ? onLigar() : onDesligar())}
          className="h-6 w-10 shrink-0 rounded-full bg-border p-0.5 transition-colors data-[checked]:bg-accent data-[disabled]:opacity-40"
        >
          <Switch.Thumb className="block size-5 rounded-full bg-text transition-transform data-[checked]:translate-x-4" />
        </Switch.Root>
      </div>

      {detalhe && <p className="text-text-muted text-xs">{detalhe}</p>}
      {!rodando && impedimento && <p className="text-text-muted text-xs">{impedimento}</p>}
      {erro && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-amber-300 text-xs">
          {erro}
        </p>
      )}
    </section>
  );
}
