import type { ProbeReport } from '@/core/types';
import { SELECTORS, type SelectorKey } from '@/kick/adapter/selectors';
import { cn } from '@/lib/utils';

type Props = { probe: ProbeReport | null };

/**
 * É a peça que conserta a falha nº 4 do protótipo: quando a Kick muda a UI, aqui
 * aparece **qual chave quebrou e quais candidatos foram tentados**. Ler a linha
 * vermelha e acrescentar um candidato em `selectors.ts` é o conserto inteiro.
 */
export function Diagnostics({ probe }: Props) {
  return (
    <section className="flex flex-col gap-2 border-border border-t p-4">
      <h2 className="font-medium text-text-muted text-xs uppercase tracking-wide">Diagnóstico</h2>

      {!probe ? (
        <p className="text-text-muted text-xs">
          Sem relatório ainda. Abra uma aba de canal da Kick com o chat carregado.
        </p>
      ) : (
        <>
          <p className={cn('text-xs', probe.ok ? 'text-accent' : 'text-amber-300')}>
            {probe.ok
              ? 'Todos os seletores obrigatórios resolveram.'
              : 'Um seletor obrigatório não resolveu: o bot não envia até isso ser consertado.'}
          </p>

          <ul className="flex flex-col gap-1">
            {probe.entries.map((entrada) => {
              const quebrou = entrada.required && entrada.matched === null;
              const descricao = SELECTORS[entrada.key as SelectorKey]?.description ?? entrada.key;
              return (
                <li
                  key={entrada.key}
                  className={cn(
                    'rounded-md px-2 py-1.5 text-xs',
                    quebrou ? 'bg-red-500/15 text-red-300' : 'bg-surface-raised',
                  )}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate">{descricao}</span>
                    <span className="shrink-0 text-text-muted">
                      {entrada.matched ? 'ok' : entrada.required ? 'quebrado' : 'ausente'}
                    </span>
                  </div>
                  {quebrou && (
                    <div className="mt-1 flex flex-col gap-0.5 font-mono text-[10px] text-red-200/80">
                      <span>candidatos tentados:</span>
                      {entrada.candidates.map((candidato) => (
                        <span key={candidato} className="break-all">
                          {candidato}
                        </span>
                      ))}
                    </div>
                  )}
                  {entrada.matched && (
                    <div className="mt-0.5 break-all font-mono text-[10px] text-text-muted">
                      {entrada.matched}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <p className="text-text-muted text-xs">
            Medido em {new Date(probe.at).toLocaleTimeString('pt-BR', { hour12: false })}.
          </p>
        </>
      )}
    </section>
  );
}
