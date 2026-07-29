import { isPanelOpen, type PanelMeasure } from '@/kick/adapter/submit';
import { encodeEmote, TOKEN_PREFIX } from '@/kick/protocol';

describe('encodeEmote', () => {
  it('produz o token confirmado em produção no M1', () => {
    expect(encodeEmote({ id: '3753119', name: 'asmonSmash' })).toBe('[emote:3753119:asmonSmash]');
    expect(encodeEmote({ id: '5747917', name: 'collectiblesPogChamp' })).toBe(
      '[emote:5747917:collectiblesPogChamp]',
    );
  });

  it('o prefixo usado para detectar token não renderizado casa com o que ele gera', () => {
    expect(encodeEmote({ id: '1', name: 'x' }).startsWith(TOKEN_PREFIX)).toBe(true);
  });
});

/**
 * O julgamento é testado aqui com valores sintéticos porque no jsdom
 * `getBoundingClientRect()` devolve 0 para tudo — não há como montar um painel
 * com altura de verdade.
 */
describe('isPanelOpen', () => {
  const medida = (over: Partial<PanelMeasure> = {}): PanelMeasure => ({
    present: true,
    height: 120,
    opacity: 1,
    items: 3,
    ...over,
  });

  it('aberto é altura, opacidade e itens ao mesmo tempo', () => {
    expect(isPanelOpen(medida())).toBe(true);
  });

  it('altura zero é fechado, mesmo com opacidade e itens', () => {
    // É o caso real medido: o painel é shell permanente com height 0.
    expect(isPanelOpen(medida({ height: 0 }))).toBe(false);
  });

  it('opacidade zero é fechado, mesmo com altura', () => {
    expect(isPanelOpen(medida({ opacity: 0 }))).toBe(false);
  });

  it('o li fixo de "Emote não encontrado" não conta como aberto', () => {
    // Medido no M1: fechado, o painel mantém 1 li com esse texto e altura 0.
    expect(isPanelOpen(medida({ items: 1, height: 0, opacity: 0 }))).toBe(false);
  });

  it('sem itens é fechado', () => {
    expect(isPanelOpen(medida({ items: 0 }))).toBe(false);
  });

  it('ausente do DOM é fechado', () => {
    expect(isPanelOpen(medida({ present: false }))).toBe(false);
  });
});
