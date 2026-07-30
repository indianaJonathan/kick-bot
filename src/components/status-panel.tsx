import { useEffect, useState } from 'react';
import type { LogEntry, Runtime } from '@/core/types';
import { cn } from '@/lib/utils';

type Props = { runtime: Runtime | undefined };

/**
 * Log dos últimos envios. A distinção que importa é **confirmado** (o emote
 * apareceu renderizado no chat) contra **não confirmado** (só o composer
 * esvaziou): sucesso presumido nunca pode parecer sucesso real.
 */
export function StatusPanel({ runtime }: Props) {
  const agora = useRelogio(runtime?.nextFireAt != null);
  const log = runtime?.log ?? [];
  const proximo = runtime?.nextFireAt;
  const faltam = proximo != null ? Math.max(0, Math.round((proximo - agora) / 1000)) : null;

  return (
    <section className="flex flex-col gap-2 border-border border-t p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-medium text-text-muted text-xs uppercase tracking-wide">Atividade</h2>
        {faltam !== null && (
          <span className="text-text-muted text-xs">próximo envio em ~{faltam}s</span>
        )}
      </div>

      {runtime && runtime.consecutiveFailures > 0 && (
        <p className="text-amber-300 text-xs">
          {runtime.consecutiveFailures} falha(s) seguida(s). Na terceira o bot pausa.
        </p>
      )}

      {log.length === 0 ? (
        <p className="text-text-muted text-xs">Nada ainda.</p>
      ) : (
        <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto">
          {[...log].reverse().map((entrada) => (
            <li key={chave(entrada)} className="flex items-baseline gap-2 text-xs">
              <span className="shrink-0 text-text-muted tabular-nums">{hora(entrada.at)}</span>
              <Linha entrada={entrada} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Linha({ entrada }: { entrada: LogEntry }) {
  if (entrada.kind === 'sent') {
    return (
      <span
        className={cn('min-w-0 break-words', entrada.confirmed ? 'text-accent' : 'text-text-muted')}
      >
        {entrada.emoteName}{' '}
        <span className="text-text-muted">
          {entrada.confirmed ? '· confirmado' : '· não confirmado'}
        </span>
      </span>
    );
  }
  if (entrada.kind === 'failed') {
    return (
      <span className="min-w-0 break-words text-amber-300">
        {entrada.emoteName} falhou ({entrada.failure})
        {entrada.detail && <span className="text-text-muted"> · {entrada.detail}</span>}
      </span>
    );
  }
  if (entrada.kind === 'error') {
    return (
      <span className="min-w-0 break-words text-amber-300">erro no ciclo · {entrada.detail}</span>
    );
  }
  return (
    <span className="min-w-0 break-words text-amber-300">
      parou{entrada.detail ? `: ${entrada.detail}` : ` (${entrada.status})`}
    </span>
  );
}

/**
 * O log não tem id. Índice como chave seria errado aqui, porque a lista é
 * renderizada invertida e um item novo desloca todos — então a chave sai do
 * conteúdo. Colidir exigiria dois eventos no mesmo milissegundo, com o mesmo
 * tipo e o mesmo emote.
 */
function chave(entrada: LogEntry): string {
  const alvo =
    entrada.kind === 'blocked'
      ? entrada.status
      : entrada.kind === 'error'
        ? entrada.detail
        : entrada.emoteName;
  return `${entrada.at}-${entrada.kind}-${alvo}`;
}

function hora(at: number): string {
  return new Date(at).toLocaleTimeString('pt-BR', { hour12: false });
}

/** Só liga o relógio quando há contagem para mostrar. */
function useRelogio(ativo: boolean): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!ativo) return;
    const id = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [ativo]);
  return agora;
}
