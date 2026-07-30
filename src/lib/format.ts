/** Formatação pt-BR compartilhada. O público é pt-BR, então o locale é fixo. */

/** Hora no formato 24h, para o log de atividade e o carimbo do diagnóstico. */
export function horaBR(at: number): string {
  return new Date(at).toLocaleTimeString('pt-BR', { hour12: false });
}
