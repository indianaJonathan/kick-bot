# kick-chat-bot

Extensão Chrome (MV3) que envia emotes no chat da Kick em intervalo configurável, com um único
agendador garantido por construção, estado que sobrevive a reload da página e motivo visível sempre
que ela para.

Ferramenta **pessoal**, carregada sempre sem compactação (unpacked). Não vai para a Chrome Web Store,
e isso é premissa de design: nada aqui existe por completude, cada peça conserta uma falha concreta
que o protótipo de console tinha.

## Requisitos

- Node **>= 20.19**
- pnpm **11** (nunca npm ou yarn)
- Chrome ou Chromium

## Instalar

Não está em loja nenhuma, e não vai estar. A distribuição é o zip da release.

### Pelo zip pronto

1. Baixe o `.zip` da [última release](https://github.com/indianaJonathan/kick-bot/releases/latest)
2. Descompacte numa pasta **que você não vá apagar nem mover**: o Chrome carrega a extensão de lá, e
   apagar a pasta desinstala
3. Abra `chrome://extensions`, ligue o **modo desenvolvedor** no canto superior direito
4. **Carregar sem compactação** → aponte para a pasta descompactada

Duas consequências de instalar assim, e não há como evitá-las fora de loja:

- **não atualiza sozinho.** Para atualizar, baixe o zip novo, substitua os arquivos na mesma pasta e
  clique em recarregar no `chrome://extensions`;
- o Chrome mostra um aviso sobre extensões em modo desenvolvedor a cada início. É chato e é inofensivo.

### A partir do código

```bash
pnpm install
pnpm build     # gera .output/chrome-mv3, que é a pasta para carregar
```

Para desenvolver com HMR, use `pnpm dev` e carregue `.output/chrome-mv3-dev`.

> **Sempre que você recarregar a extensão, dê F5 na aba da Kick.** O Chrome não reinjeta content
> script em aba que já estava aberta, e sem isso o popup diz que a aba não respondeu.

## Usar

Com uma aba de canal da Kick aberta e **logado**, abra o popup:

1. **Canais** — o popup detecta o canal da aba atual e oferece adicioná-lo. A lista funciona como
   whitelist: **o bot só liga em canal que está nela**. Também dá para digitar o nome do canal ou
   colar a URL; nesse caso o canal entra marcado como *não confirmado* até um bind funcionar nele.
2. **Emotes** — escolha os emotes clicando na grade. Há busca por nome e filtro por grupo (Globais,
   Emojis, Collectibles). Clicar move o emote para a Rotação.
3. **Rotação** — a lista que rotaciona. Cada item pode ser ativado ou desativado sem sair da lista.
   Rotacionar existe para contornar o filtro de mensagem repetida da Kick.
4. **Cadência** — intervalo e jitter em segundos, mais a ordem (em ordem ou aleatório). O mínimo é
   **30s**; o jitter sorteia dentro de ±N e o resultado nunca cai abaixo do mínimo. Mudar o intervalo
   reagenda na hora.
5. **Ligue o toggle.** Ele fica desabilitado, com o motivo escrito, enquanto não houver aba de canal
   da Kick na lista.

O popup pode ser fechado: ele não é dono de nada, só lê o estado e manda comandos. Quem mostra o que
está acontecendo é o **badge do ícone**:

| Badge | Significa |
|---|---|
| `ON` verde | rodando |
| `!` âmbar | parou por algum motivo — abra o popup para ler qual |
| vazio | desligado |

### A aba tem que ficar aberta

O envio acontece no DOM da aba, e todo HTTP para a Kick sai de lá (a API responde 403 do Cloudflare
fora do navegador). Então:

- **a aba precisa existir e ficar no canal** — se você navegar nela, mesmo para outro canal da Kick,
  o bot para com `a aba trocou de canal`, de propósito, para nunca postar no chat de outro canal em
  silêncio;
- **ela não precisa estar ativa nem visível** — segundo plano funciona. Ao ligar, a extensão marca a
  aba como não descartável e o content script segura um Web Lock, que a isenta de congelamento;
- **vale fixar a aba**, porque fechá-la é o único jeito de derrubar o bot sem querer.

## Quando algo para

O bot nunca falha em silêncio. O painel **Atividade** mostra o log dos últimos envios, distinguindo
*confirmado* (o emote apareceu renderizado no chat) de *não confirmado* (só o campo de texto
esvaziou), e o motivo de cada parada:

| O que aparece | O que aconteceu |
|---|---|
| `Parado: a aba sumiu` | a aba foi fechada, ou parou de responder por 3 ciclos |
| `Parado: a aba trocou de canal` | a aba saiu do canal atachado |
| `Parado: canal fora da sua lista` | o canal foi removido da lista com o bot rodando |
| `Parado: você não está logado` | a sessão da Kick caiu naquela aba |
| `Parado: o chat da Kick mudou` | um seletor obrigatório não resolve mais — veja Diagnóstico |
| `erro no ciclo: ...` | o ciclo levantou exceção (storage, alarme); conta como falha |
| `Pausado por erros seguidos` | 3 falhas consecutivas; sai religando o toggle |

Bloqueios se recuperam sozinhos quando a condição volta, com uma exceção deliberada: **pausa por
erros só sai por ação sua**, para o bot nunca insistir contra uma parede.

### A Kick mudou a UI e parou de enviar

É o risco mais provável de se concretizar, e o conserto é curto. O painel **Diagnóstico** mostra cada
papel do DOM que a extensão precisa, se resolveu, e **quais seletores foram tentados** quando não
resolveu. Com a linha vermelha em mãos:

1. Abra `src/kick/adapter/selectors.ts`
2. Acrescente o seletor novo na lista `candidates` da chave que quebrou (a ordem importa: o primeiro
   que casar vence)
3. `pnpm verify`, recarregue a extensão, F5 na aba

Nenhum seletor do DOM da Kick vive fora desse arquivo, justamente para o conserto ser sempre aqui.

## Limites, todos por decisão

- **Emote de canal fica fora do catálogo.** Só Globais, Emojis e Collectibles, que valem em qualquer
  canal — a rotação é global, e um emote do canal A não faria sentido rodando no canal B.
- **Um canal por vez.** A lista serve para escolher rápido, não para rodar em vários ao mesmo tempo.
- **Mínimo de 30s.** A API de alarme não impõe piso com a extensão unpacked; abaixo disso é território
  de rate limit, não de configuração.

## Desenvolvimento

```bash
pnpm verify        # typecheck + lint + test + build. Rode antes de commitar
pnpm test          # só os testes
pnpm test:watch    # em watch
pnpm check         # formata e corrige o que o Biome consegue
```

Publicar versão nova não tem passo manual: a cada push na `main`, o CI lê os Conventional Commits
desde a última tag, decide o bump (`feat` → minor, `fix`/`perf` → patch, `!` → major), roda o
`verify` e só então sobe a versão, tagea e publica o zip. Commit de `docs` ou `chore` não gera
release.

- Convenções, regras de arquitetura, as quatro falhas de origem e fluxo de git:
  [`AGENTS.md`](AGENTS.md)
- O que foi medido no DOM e nas rotas da Kick, com data e versão do Chrome:
  [`docs/kick-notes.md`](docs/kick-notes.md)

## Uso responsável

No seu próprio canal, isto equivale a um timer de Nightbot ou Botrix. **Em canal alheio é spam**, e
rende timeout ou ban. A ferramenta não sabe a diferença — por isso a lista de canais é whitelist, o
binding é a uma aba concreta capturada por você, e a troca de canal para o bot em vez de seguir
sozinha. São as três travas que existem para essa distinção ser sua, e não um acidente.
