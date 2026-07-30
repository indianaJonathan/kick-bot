import { emoteImageUrl, normalizeEmoteCatalog } from '@/kick/emotes';

/**
 * Formato real de `GET /emotes/<slug>`, copiado do que o spike do M1 mediu: um
 * array de quatro grupos, o primeiro sendo o canal (com id numérico e `slug`) e
 * os outros três com id string.
 */
const PAYLOAD = [
  {
    id: 8047414,
    user_id: 123,
    slug: 'outro-canal',
    subscription_enabled: true,
    emotes: [
      { id: 2376782, channel_id: 8047414, name: 'canalexemploEmote', subscribers_only: false },
    ],
    user: { id: 123, username: 'outro-canal' },
  },
  {
    name: 'Global',
    id: 'Global',
    emotes: [
      { id: 3753119, channel_id: null, name: 'asmonSmash', subscribers_only: false },
      { id: 37232, channel_id: null, name: 'PeepoClap', subscribers_only: false },
    ],
  },
  {
    name: 'Emojis',
    id: 'Emoji',
    emotes: [{ id: 1730752, channel_id: null, name: 'emojiAngel', subscribers_only: false }],
  },
  {
    name: 'Collectibles',
    id: 'Collectibles',
    emotes: [{ id: 5747891, channel_id: null, name: 'collectiblesLife', subscribers_only: false }],
  },
];

describe('normalizeEmoteCatalog', () => {
  it('descarta o grupo do canal e mantém os outros três', () => {
    const catalogo = normalizeEmoteCatalog(PAYLOAD);
    expect(catalogo.map((e) => e.name)).toEqual([
      'asmonSmash',
      'PeepoClap',
      'emojiAngel',
      'collectiblesLife',
    ]);
    expect(catalogo.some((e) => e.name === 'canalexemploEmote')).toBe(false);
  });

  it('mapeia grupo para kind', () => {
    const porNome = new Map(normalizeEmoteCatalog(PAYLOAD).map((e) => [e.name, e]));
    expect(porNome.get('asmonSmash')?.kind).toBe('global');
    expect(porNome.get('emojiAngel')?.kind).toBe('emoji');
    expect(porNome.get('collectiblesLife')?.kind).toBe('collectibles');
  });

  it('normaliza id numérico para string e deriva a imagem', () => {
    const primeiro = normalizeEmoteCatalog(PAYLOAD)[0];
    expect(primeiro?.id).toBe('3753119');
    expect(primeiro?.imageUrl).toBe('https://files.kick.com/emotes/3753119/fullsize');
    expect(primeiro?.subscribersOnly).toBe(false);
  });

  it('lê subscribers_only quando vem true', () => {
    const catalogo = normalizeEmoteCatalog([
      { id: 'Global', emotes: [{ id: 1, name: 'x', subscribers_only: true }] },
    ]);
    expect(catalogo[0]?.subscribersOnly).toBe(true);
  });

  it('não duplica emote repetido entre grupos', () => {
    const catalogo = normalizeEmoteCatalog([
      { id: 'Global', emotes: [{ id: 1, name: 'x' }] },
      { id: 'Emoji', emotes: [{ id: 1, name: 'x' }] },
    ]);
    expect(catalogo).toHaveLength(1);
    expect(catalogo[0]?.kind).toBe('global');
  });

  it('sobrevive a payload fora do formato em vez de estourar', () => {
    expect(normalizeEmoteCatalog(null)).toEqual([]);
    expect(normalizeEmoteCatalog({})).toEqual([]);
    expect(normalizeEmoteCatalog(['lixo', 42, null])).toEqual([]);
    expect(normalizeEmoteCatalog([{ id: 'Global' }])).toEqual([]);
    expect(normalizeEmoteCatalog([{ id: 'Global', emotes: 'não é array' }])).toEqual([]);
    expect(normalizeEmoteCatalog([{ id: 'Desconhecido', emotes: [{ id: 1, name: 'x' }] }])).toEqual(
      [],
    );
  });

  it('descarta emote sem id ou sem nome', () => {
    const catalogo = normalizeEmoteCatalog([
      {
        id: 'Global',
        emotes: [{ name: 'sem id' }, { id: 5 }, { id: 6, name: '' }, { id: 7, name: 'bom' }],
      },
    ]);
    expect(catalogo.map((e) => e.name)).toEqual(['bom']);
  });

  it('descarta id que não é seguro em URL nem em seletor', () => {
    const catalogo = normalizeEmoteCatalog([
      {
        id: 'Global',
        emotes: [
          { id: '../../outro', name: 'travessia' },
          { id: '1"] , img[src], [x="', name: 'seletor' },
          { id: 'a'.repeat(33), name: 'longo' },
          { id: 42, name: 'bom' },
        ],
      },
    ]);
    expect(catalogo.map((e) => e.name)).toEqual(['bom']);
  });

  it('descarta nome que quebraria o token da mensagem', () => {
    const catalogo = normalizeEmoteCatalog([
      {
        id: 'Global',
        emotes: [
          { id: 1, name: 'fecha] resto solto' },
          { id: 2, name: 'abre [emote:3:x' },
          { id: 3, name: 'quebra\nlinha' },
          { id: 4, name: 'bom' },
        ],
      },
    ]);
    expect(catalogo.map((e) => e.name)).toEqual(['bom']);
  });
});

describe('emoteImageUrl', () => {
  it('monta a URL do CDN confirmada no spike', () => {
    expect(emoteImageUrl('42')).toBe('https://files.kick.com/emotes/42/fullsize');
  });
});
