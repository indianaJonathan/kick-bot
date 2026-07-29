import type { ProbeEntry, ProbeReport } from '@/core/types';
import { SELECTORS, type SelectorKey, type SelectorSpec } from './selectors';

export type ResolvedDom = Partial<Record<SelectorKey, Element>>;

export type ProbeOutcome = { report: ProbeReport; found: ResolvedDom };

/**
 * Resolve a tabela contra o DOM e devolve o relatório **e** os elementos. Quem
 * chama usa os elementos daqui em vez de consultar o DOM de novo — é assim que a
 * regra do seletor único se sustenta na prática.
 */
export function probeDom(root: ParentNode = document, agora = Date.now()): ProbeOutcome {
  const entries: ProbeEntry[] = [];
  const found: ResolvedDom = {};

  for (const [key, spec] of Object.entries(SELECTORS) as [SelectorKey, SelectorSpec][]) {
    let matched: string | null = null;
    for (const candidate of spec.candidates) {
      const elemento = root.querySelector(candidate);
      if (elemento) {
        matched = candidate;
        found[key] = elemento;
        break;
      }
    }
    entries.push({ key, required: spec.required, matched, candidates: spec.candidates });
  }

  const ok = entries.every((entrada) => !entrada.required || entrada.matched !== null);
  return { report: { at: agora, ok, entries }, found };
}

/** Chaves obrigatórias que não resolveram — o que o Diagnóstico pinta de vermelho. */
export function brokenKeys(report: ProbeReport): SelectorKey[] {
  return report.entries
    .filter((entrada) => entrada.required && entrada.matched === null)
    .map((entrada) => entrada.key as SelectorKey);
}

/** Motivo legível, para o log e para a tela. */
export function describeBroken(report: ProbeReport): string {
  const quebradas = brokenKeys(report);
  if (quebradas.length === 0) return '';
  const nomes = quebradas.map((key) => SELECTORS[key].description);
  return `não achei no DOM da Kick: ${nomes.join(', ')}`;
}
