import {
  addToRotation,
  isInRotation,
  normalizeCursor,
  pickNext,
  removeFromRotation,
  toggleRotationItem,
} from '@/core/rotation';
import type { RotationItem, RotationOrder } from '@/core/types';

function item(name: string, enabled = true): RotationItem {
  return {
    emote: {
      id: `id-${name}`,
      name,
      imageUrl: `https://files.kick.com/emotes/id-${name}/fullsize`,
      kind: 'global',
      subscribersOnly: false,
    },
    enabled,
  };
}

const sequential: RotationOrder = 'sequential';
const random: RotationOrder = 'random';

describe('normalizeCursor', () => {
  it('devolve 0 para rotação vazia', () => {
    expect(normalizeCursor(3, 0)).toBe(0);
  });

  it('faz wrap de cursor além do fim', () => {
    expect(normalizeCursor(7, 3)).toBe(1);
    expect(normalizeCursor(3, 3)).toBe(0);
  });

  it('trata cursor negativo e não-finito', () => {
    expect(normalizeCursor(-1, 3)).toBe(2);
    expect(normalizeCursor(Number.NaN, 3)).toBe(0);
  });
});

describe('pickNext sequencial', () => {
  it('devolve null com rotação vazia', () => {
    expect(pickNext({ rotation: [], cursor: 0, order: sequential })).toBeNull();
  });

  it('devolve null quando nada está habilitado', () => {
    const rotation = [item('a', false), item('b', false)];
    expect(pickNext({ rotation, cursor: 0, order: sequential })).toBeNull();
  });

  it('anda a partir do cursor e faz wrap no fim', () => {
    const rotation = [item('a'), item('b'), item('c')];
    expect(pickNext({ rotation, cursor: 0, order: sequential })).toMatchObject({
      item: { emote: { name: 'a' } },
      nextCursor: 1,
    });
    expect(pickNext({ rotation, cursor: 2, order: sequential })).toMatchObject({
      item: { emote: { name: 'c' } },
      nextCursor: 0,
    });
  });

  it('percorre a lista inteira em ciclo, sem repetir antes da volta', () => {
    const rotation = [item('a'), item('b'), item('c')];
    let cursor = 0;
    const vistos: string[] = [];
    for (let i = 0; i < 4; i++) {
      const escolha = pickNext({ rotation, cursor, order: sequential });
      if (!escolha) throw new Error('esperava escolha');
      vistos.push(escolha.item.emote.name);
      cursor = escolha.nextCursor;
    }
    expect(vistos).toEqual(['a', 'b', 'c', 'a']);
  });

  it('pula os desabilitados', () => {
    const rotation = [item('a'), item('b', false), item('c')];
    const escolha = pickNext({ rotation, cursor: 1, order: sequential });
    expect(escolha?.item.emote.name).toBe('c');
    expect(escolha?.nextCursor).toBe(0);
  });

  it('normaliza cursor fora da faixa em vez de estourar', () => {
    const rotation = [item('a'), item('b')];
    expect(pickNext({ rotation, cursor: 9, order: sequential })?.item.emote.name).toBe('b');
  });
});

describe('pickNext aleatório', () => {
  it('usa o RNG injetado e só escolhe habilitados', () => {
    const rotation = [item('a', false), item('b'), item('c')];
    expect(pickNext({ rotation, cursor: 0, order: random }, () => 0)?.item.emote.name).toBe('b');
    expect(pickNext({ rotation, cursor: 0, order: random }, () => 0.99)?.item.emote.name).toBe('c');
  });

  it('não estoura o índice com rng() === 1', () => {
    const rotation = [item('a'), item('b')];
    expect(pickNext({ rotation, cursor: 0, order: random }, () => 1)?.item.emote.name).toBe('b');
  });

  it('não consome o cursor, só o normaliza', () => {
    const rotation = [item('a'), item('b')];
    expect(pickNext({ rotation, cursor: 5, order: random }, () => 0)?.nextCursor).toBe(1);
  });

  it('devolve null quando nada está habilitado', () => {
    const rotation = [item('a', false)];
    expect(pickNext({ rotation, cursor: 0, order: random }, () => 0)).toBeNull();
  });
});

describe('edição da rotação', () => {
  const a = item('a').emote;
  const b = item('b').emote;

  it('adiciona habilitado e sem mutar', () => {
    const original: RotationItem[] = [];
    const nova = addToRotation(original, a);
    expect(nova).toEqual([{ emote: a, enabled: true }]);
    expect(original).toHaveLength(0);
  });

  it('adicionar o mesmo emote duas vezes é no-op', () => {
    const uma = addToRotation([], a);
    expect(addToRotation(uma, a)).toBe(uma);
  });

  it('reconhece o que já está na rotação', () => {
    const uma = addToRotation([], a);
    expect(isInRotation(uma, a.id)).toBe(true);
    expect(isInRotation(uma, b.id)).toBe(false);
  });

  it('remove só o emote pedido', () => {
    const duas = addToRotation(addToRotation([], a), b);
    expect(removeFromRotation(duas, a.id).map((i) => i.emote.name)).toEqual(['b']);
    expect(removeFromRotation(duas, 'inexistente')).toHaveLength(2);
  });

  it('alterna habilitado sem tocar nos outros', () => {
    const duas = addToRotation(addToRotation([], a), b);
    const depois = toggleRotationItem(duas, a.id);
    expect(depois[0]?.enabled).toBe(false);
    expect(depois[1]?.enabled).toBe(true);
    expect(duas[0]?.enabled).toBe(true);
  });

  it('desabilitar tudo faz o pickNext devolver null', () => {
    const uma = toggleRotationItem(addToRotation([], a), a.id);
    expect(pickNext({ rotation: uma, cursor: 0, order: sequential })).toBeNull();
  });
});
