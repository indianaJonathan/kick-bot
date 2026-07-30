import { channelSlugFromUrl, isKickHost, normalizeChannelInput } from '@/kick/channel';

describe('channelSlugFromUrl', () => {
  it('extrai o slug de uma página de canal', () => {
    expect(channelSlugFromUrl('https://kick.com/canal-exemplo')).toBe('canal-exemplo');
    expect(channelSlugFromUrl('https://kick.com/outro-canal?foo=1#bar')).toBe('outro-canal');
  });

  it('normaliza caixa, porque a URL não distingue', () => {
    expect(channelSlugFromUrl('https://kick.com/Canal-Exemplo')).toBe('canal-exemplo');
  });

  it('recusa caminho com mais de um segmento', () => {
    expect(channelSlugFromUrl('https://kick.com/video/123')).toBeNull();
    expect(channelSlugFromUrl('https://kick.com/canal-exemplo/videos')).toBeNull();
  });

  it('recusa a raiz', () => {
    expect(channelSlugFromUrl('https://kick.com/')).toBeNull();
    expect(channelSlugFromUrl('https://kick.com')).toBeNull();
  });

  it('recusa outro host e http', () => {
    expect(channelSlugFromUrl('https://kick.com.evil.test/canal-exemplo')).toBeNull();
    expect(channelSlugFromUrl('https://twitch.tv/canal-exemplo')).toBeNull();
    expect(channelSlugFromUrl('http://kick.com/canal-exemplo')).toBeNull();
  });

  it('aceita subdomínio da Kick', () => {
    expect(channelSlugFromUrl('https://www.kick.com/canal-exemplo')).toBe('canal-exemplo');
  });

  it('recusa segmento que não tem formato de slug', () => {
    expect(channelSlugFromUrl('https://kick.com/%3Cscript%3E')).toBeNull();
    expect(channelSlugFromUrl('https://kick.com/canal.exemplo')).toBeNull();
    expect(channelSlugFromUrl(`https://kick.com/${'a'.repeat(33)}`)).toBeNull();
  });

  it('recusa entrada vazia ou inválida', () => {
    expect(channelSlugFromUrl(undefined)).toBeNull();
    expect(channelSlugFromUrl(null)).toBeNull();
    expect(channelSlugFromUrl('')).toBeNull();
    expect(channelSlugFromUrl('não é url')).toBeNull();
    expect(channelSlugFromUrl('chrome://extensions')).toBeNull();
  });
});

describe('isKickHost', () => {
  it('distingue "não é a Kick" de "é a Kick mas não é canal"', () => {
    expect(isKickHost('https://kick.com/browse')).toBe(true);
    expect(isKickHost('https://kick.com/video/1')).toBe(true);
    expect(isKickHost('https://twitch.tv/x')).toBe(false);
    expect(isKickHost('https://kick.com.evil.test/x')).toBe(false);
    expect(isKickHost(undefined)).toBe(false);
  });
});

describe('normalizeChannelInput', () => {
  it('aceita slug puro', () => {
    expect(normalizeChannelInput('canal-exemplo')).toBe('canal-exemplo');
    expect(normalizeChannelInput('  Canal-Exemplo  ')).toBe('canal-exemplo');
    expect(normalizeChannelInput('@canal-exemplo')).toBe('canal-exemplo');
  });

  it('aceita URL colada, com e sem protocolo', () => {
    expect(normalizeChannelInput('https://kick.com/canal-exemplo')).toBe('canal-exemplo');
    expect(normalizeChannelInput('kick.com/canal-exemplo')).toBe('canal-exemplo');
    expect(normalizeChannelInput('https://kick.com/canal-exemplo?x=1')).toBe('canal-exemplo');
  });

  it('recusa URL que não é de canal', () => {
    expect(normalizeChannelInput('kick.com/video/123')).toBeNull();
    expect(normalizeChannelInput('https://twitch.tv/canal-exemplo')).toBeNull();
  });

  it('recusa vazio e caracteres fora do formato', () => {
    expect(normalizeChannelInput('')).toBeNull();
    expect(normalizeChannelInput('   ')).toBeNull();
    expect(normalizeChannelInput('nome com espaço')).toBeNull();
    expect(normalizeChannelInput('emoji🙂')).toBeNull();
    expect(normalizeChannelInput('a'.repeat(33))).toBeNull();
  });
});
