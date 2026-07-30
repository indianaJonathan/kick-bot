import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Primitivas compartilhadas entre os painéis do popup. Cada uma existe porque a
 * mesma marcação aparecia repetida em vários painéis — não por completude.
 */

/** Cabeçalho de painel. A mesma classe estava copiada em todos os painéis. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="font-medium text-text-muted text-xs uppercase tracking-wide">{children}</h2>
  );
}

/** Botão de um grupo de segmento (filtro de grupo, ordem da rotação). */
export function SegmentButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-md px-2 py-1 text-xs',
        active ? 'bg-accent/20 text-accent' : 'text-text-muted hover:text-text',
      )}
    >
      {children}
    </button>
  );
}
