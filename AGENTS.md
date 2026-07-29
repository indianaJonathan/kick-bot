# kick-chat-bot — convenções

Extensão Chrome (MV3) que envia emotes no chat da Kick em intervalo configurável.

**Leia isto antes de mexer em qualquer coisa.** O que foi medido no DOM e nas rotas da Kick está em
[`docs/kick-notes.md`](docs/kick-notes.md), e é a referência quando um seletor quebrar.

## As quatro falhas que este projeto existe para consertar

Começou como um snippet de console que enviava mensagens em intervalo fixo. Ele funcionava, e
acumulou quatro limitações que nenhum ajuste no script resolvia. Comentários no código citam essas
falhas por número, e é aqui que os números moram:

1. **Timers duplicados** — rodar o snippet duas vezes criava dois loops independentes, e a segunda
   execução deixava o primeiro timer sem referência para parar.
2. **Morria a cada reload** — snippet de DevTools não se reinjeta.
3. **Sem interface** — intervalo, conteúdo e liga/desliga eram constantes no código-fonte.
4. **Frágil e opaco** — quando um seletor mudava, o único sinal era um `console.warn` que ninguém
   estava olhando.

`M0`…`M5` aparecem em alguns comentários: eram as fases de construção, e sobrevivem só como
referência histórica.

## Premissa de escopo

Ferramenta pessoal, carregada sempre unpacked. **Nunca vai para loja** — nem Chrome Web Store, nem
Edge Add-ons. É distribuída como zip em GitHub Release, e isso segue sendo premissa de design, não
detalhe:

- Não adicionar nada por completude ou "boa prática" genérica. Cada peça existe para consertar uma
  das quatro falhas acima, todas concretas e observadas.
- **Distribuir não reabre a porta para preocupações de loja.** Sem telemetria, sem i18n (o público é
  pt-BR), sem acessibilidade além do que o uso exige. Onboarding é o `README.md`, e nada além dele.
- Não criar seção de "escopo futuro" nem deixar trabalho parado a título de deferimento. Cortar
  escopo significa apagar, não estacionar.

## Stack

pnpm (nunca npm/yarn) · WXT sobre Vite · React 19 · TypeScript 6 estrito · Tailwind v4 (sem
`tailwind.config.*`; `@import "tailwindcss"` + `@theme inline`) · `@base-ui/react` com imports por
subpath · TanStack Query · Biome · Vitest.

**Sem TanStack Router e sem TanStack Form** — decisão tomada, não relitigar sem motivo novo: popup
não tem URL nem histórico, e os campos são poucos e controlados.

API de extensão: usar o `browser` tipado do WXT (`import { browser } from 'wxt/browser'`), não
`chrome.*` com `@types/chrome`.

## Regras de arquitetura

Cada uma sustenta uma garantia do plano. Quebrar qualquer uma reintroduz um bug já vivido:

1. **Só `src/background/alarm.ts` toca a API de alarme, e só `reconcile()` o chama.** É o que garante
   um único agendador. Alarme de nome fixo (`KICK_TICK`); `create()` com nome existente substitui,
   então dois timers concorrentes são impossíveis por semântica da API.
2. **Todo seletor do DOM da Kick vive em `src/kick/adapter/selectors.ts`**, em uma única tabela com
   candidatos e flag `required`, mais as constantes de estrutura interna (`PANEL_INNER`). Nenhum
   `querySelector` com string literal em outro arquivo. Duas exceções, e só estas: o seletor da
   imagem do emote mora em `kick/emotes.ts` (`emoteImageSelector`), junto do `emoteImageUrl` de que
   ele deriva, para os dois não divergirem; e o harness de teste, que **constrói** o fixture em vez
   de consumir o DOM da Kick.
3. **`src/core/**` é puro** — zero import de `chrome.*`/`browser`, zero DOM. É o que tem teste.
4. **O bot só liga em canal da lista `local:channels`**, e a lista é conferida a cada `reconcile()`,
   não só no momento de ligar. A detecção pela URL da aba **apenas sugere** — ela não sabe distinguir
   um canal de uma página como `/browse`, e por isso não pode autorizar nada. É a trava contra postar
   no chat de um estranho.
5. **Nada escreve `session:runtime` fora da fila de `src/background/serial.ts.`** Use
   `updateRuntime(fn)`, ou `serialize()` quando a operação for maior; nunca
   `runtime.getValue()` seguido de `runtime.setValue({ ...antigo })`. Essa forma é o bug que fez o
   `powerOn` reportar sucesso e o binding voltar a `null`: dois escritores leram o mesmo snapshot e o
   último apagou o trabalho do outro.

Outras: o formato de mensagem (`[emote:<id>:<name>]`) só é conhecido por `src/kick/protocol.ts`; o
popup não agenda nada e não é dono de estado (o storage é a fonte de verdade, reatividade via
`storage.watch`); todo HTTP para a Kick sai do content script (o SW leva 403 do Cloudflare).

## Antes de commitar

```bash
pnpm verify   # typecheck + lint + test + build
```

Se falhar, corrigir antes de commitar. O CI roda o mesmo `verify` a cada push na `main`, mas como
última linha de defesa antes de publicar artefato — não como substituto do gate local.

## Git

- Uma única branch permanente: **`main`**, com remote em `github.com/indianaJonathan/kick-bot`
  (público). O remote é backup, sincronização e distribuição, **não** camada de revisão: sem PR e sem
  branch de integração — é uma pessoa mexendo numa ferramenta pessoal, e isso aqui seria cerimônia
  sem função.
- Branch de trabalho a partir da `main` para cada bloco de trabalho, com prefixo: `feat/`, `fix/`,
  `chore/`, `refactor/`, `docs/`, `test/`. Merge na `main` com o `pnpm verify` limpo, e push da
  `main`. Branch de trabalho não vai para o remote.
- Commits em **Conventional Commits** (`feat(scheduler): ...`, `fix(adapter): ...`). Isso não é
  estética: **a versão sai daí**. `feat` → minor, `fix`/`perf` → patch, `!` ou `BREAKING CHANGE` →
  major, e qualquer outro tipo não gera release.
- **Release é automática.** Todo push na `main` com commit releasável faz o CI subir a versão no
  `package.json`, commitar `chore(release): vX.Y.Z`, tagear e publicar o zip. Consequência prática:
  depois de uma release a `main` local fica atrás — **dê `git pull` antes do próximo trabalho**. Para
  publicar sem commit releasável, use o `workflow_dispatch` do workflow com o bump escolhido.
- **Não assinar commits nem PRs.** Sem trailer `Co-Authored-By` de ferramenta/agente, sem rodapé
  "Generated with ...". Mensagem e corpo contêm só o conteúdo técnico.

## Testes

`src/__tests__/` espelhando a árvore de `src/`, dividido em `unit/` e `integration/`, arquivos
`*.test.ts(x)`. Sem threshold de cobertura — o alvo é `src/core/**` e `src/background/reconcile.ts`,
que é a lógica que quebrou no protótipo. Entrypoints e componentes não têm teste automatizado, e isso
é decisão, não lacuna.
