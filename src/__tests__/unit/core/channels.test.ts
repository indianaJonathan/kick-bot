import {
  addChannel,
  findChannel,
  isChannelSaved,
  markVerified,
  removeChannel,
} from '@/core/channels';
import type { Channels } from '@/core/types';

const lista: Channels = [
  { slug: 'canal-exemplo', addedAt: 100, verifiedAt: 200 },
  { slug: 'outro-canal', addedAt: 150, verifiedAt: null },
];

describe('lista de canais', () => {
  it('acha e reconhece o que está salvo', () => {
    expect(findChannel(lista, 'canal-exemplo')?.addedAt).toBe(100);
    expect(isChannelSaved(lista, 'outro-canal')).toBe(true);
    expect(isChannelSaved(lista, 'outro')).toBe(false);
  });

  it('adiciona sem mutar a lista original', () => {
    const nova = addChannel(lista, 'outro', 300);
    expect(nova).toHaveLength(3);
    expect(nova.at(-1)).toEqual({ slug: 'outro', addedAt: 300, verifiedAt: null });
    expect(lista).toHaveLength(2);
  });

  it('adicionar canal já salvo é no-op, e não reescreve o addedAt', () => {
    const nova = addChannel(lista, 'canal-exemplo', 999);
    expect(nova).toBe(lista);
    expect(findChannel(nova, 'canal-exemplo')?.addedAt).toBe(100);
  });

  it('remove só o canal pedido', () => {
    expect(removeChannel(lista, 'canal-exemplo').map((c) => c.slug)).toEqual(['outro-canal']);
    expect(removeChannel(lista, 'inexistente')).toHaveLength(2);
  });

  it('marca verificado sem tocar nos outros', () => {
    const nova = markVerified(lista, 'outro-canal', 400);
    expect(findChannel(nova, 'outro-canal')?.verifiedAt).toBe(400);
    expect(findChannel(nova, 'canal-exemplo')?.verifiedAt).toBe(200);
    expect(findChannel(lista, 'outro-canal')?.verifiedAt).toBeNull();
  });

  it('marcar canal que não está na lista não inventa entrada', () => {
    expect(markVerified(lista, 'fantasma', 400)).toHaveLength(2);
  });
});
