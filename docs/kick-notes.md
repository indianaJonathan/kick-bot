# Achados do spike na Kick

Medição feita **antes** de escrever o adaptador, para que nenhuma decisão de DOM saísse de
suposição. É a referência a consultar quando a Kick mudar a UI.

**Data:** 28/07/2026 · **Chrome:** 150.0.0.0 (Linux x86_64)

Medido em dois canais reais com conta logada. Nomes de canal, nome de conta e ids numéricos foram
substituídos por placeholders: nada aqui depende dos valores, só das **formas**.

Levantado por snippet de console em aba logada. Cada item aqui foi observado, não inferido; onde
houve inferência está dito. Quando a Kick mudar a UI, o que quebra primeiro é a seção
"Seletores" — e o conserto é adicionar candidato em `src/kick/adapter/selectors.ts`.

## Envio na wire — formato confirmado

Mandando **um emote pelo picker nativo** da Kick, o que sai é:

```
POST https://kick.com/api/v2/messages/send/<chatroomId>
{"content":"[emote:5747917:collectiblesPogChamp]","type":"message","message_ref":"1785281908282"}
```

- O token `[emote:<id>:<name>]` está **confirmado em produção**, dentro de `content`.
- `message_ref` é o epoch em ms como string.
- **O id da rota de envio não é o id do canal.** O envio foi para o id do **chatroom**, enquanto
  `/emotes/<slug>` e o handshake do WebSocket usam o id do **canal** — dois números diferentes na
  mesma sessão. Não nos afeta — nós enviamos pelo DOM, não por REST — mas se algum dia alguém pensar
  em atalhar por REST, `channel.id` não serve.
- Ruído a ignorar em qualquer escuta de rede: `POST *.litix.io` (analytics do Mux) e o WS
  `{"type":"channel_handshake"}`.

## `GET /emotes/<slug>` — shape real

Status 200 same-origin. O corpo é um **array de 4 grupos, heterogêneo**:

| Índice | O que é | Chaves |
|---|---|---|
| 0 | o próprio canal | `id` (= id do canal), `user_id`, `slug`, `is_banned`, `playback_url`, `vod_enabled`, `subscription_enabled`, `is_affiliate`, `can_host`, `user{...}`, `emotes[]` |
| 1 | `{ id: "Global", name: "Global" }` | `emotes[]` (63) |
| 2 | `{ id: "Emoji", name: "Emojis" }` | `emotes[]` (66) |
| 3 | `{ id: "Collectibles", name: "Collectibles" }` | `emotes[]` (8) |

Emote individual: `{ id: number, channel_id: number | null, name: string, subscribers_only: boolean }`.

Consequências para os tipos do domínio:

- Um `kind: 'global' | 'channel' | 'subscriber'` **não corresponderia ao que a API devolve**.
  Os grupos reais são canal / Global / Emoji / Collectibles, e "subscriber" não é grupo: é o campo
  `subscribers_only`, por emote. O certo é
  `kind: 'channel' | 'global' | 'emoji' | 'collectibles'` mais `subscribersOnly: boolean`.
- Grupo do canal se identifica por ter `slug`/`user`; os outros três por `id` ser string.
- `id` vem como **number**; o `EmoteRef` usa string. Normalizar com `String(id)` na borda.
- `imageUrl` é derivado, não vem no payload: `https://files.kick.com/emotes/<id>/fullsize`
  (confirmado no markup do painel de sugestão).

## Fonte do próprio username

- `GET /api/v1/user` → 200, campo `username`. **É esta.**
- `GET /api/v2/channels/me` → 404, não existe.

**Cuidado:** `/api/v1/user` devolve a conta inteira — `email`, `phone`, `birthdate`, `country`,
`is_2fa_setup`, `intercom_hash` etc. Ler **só** `username` e nunca persistir o resto.

## Seletores (Chrome 150, 28/07/2026)

| Papel | Seletor | Obrigatório |
|---|---|---|
| composer | `div[data-testid="chat-input"][data-lexical-editor="true"]` (também `[role="textbox"]`, `[data-input="true"]`, `.editor-input`) | sim |
| wrapper do composer | `#chat-input-wrapper` | não |
| botão de envio | `button#send-message-button` | não (tem fallback Enter) |
| lista de mensagens | `#chatroom-messages[data-testid="chatroom-messages"]` | sim |
| painel de sugestão de emote | `#chat-emote-suggestion-panel` | não |
| footer do chat | `#chatroom-footer` | não |
| container do chat | `#channel-chatroom` | não |

Dois detalhes que mudam o desenho do adaptador:

1. **O composer é um editor Lexical** (`data-lexical-editor="true"`). Ele mantém modelo próprio e
   reconcilia o DOM, então escrever em `textContent`/`innerText` não funciona (inferência a partir
   do modelo do Lexical, não testado diretamente) e comandos legados são inconfiáveis — ver
   "Composição" abaixo.
2. **A lista de mensagens é virtualizada.** As mensagens entram como
   `div[data-index="<n>"]` posicionados por `transform: translateY(...)` dentro de
   `#chatroom-messages > div.no-scrollbar.relative`. Para o `verify.ts`: observar
   `#chatroom-messages` com `subtree: true` e casar **por conteúdo** (autor + `img` do emote
   esperado), nunca por posição ou índice, porque os nós são reciclados.
3. O painel de sugestão é animado por **opacidade** (`div.transition-opacity` interno). Estar no
   DOM não significa estar aberto: `offsetParent` continua válido com o painel fechado — testar
   por altura + `opacity` computada + contagem de `li`.

Estrutura de uma mensagem renderizada, para o `verify.ts`:
`div[data-index] > div.group > div > span(hora) + div > button(autor) + span(conteúdo)`, e o emote
é um `img` com `src` em `files.kick.com/emotes/<id>/fullsize` e `alt` igual ao nome do emote.

## Composição no Lexical

Escada testada contra o composer, com o editor vazio:

| Degrau | Resultado |
|---|---|
| `paste` sintético (`ClipboardEvent` + `DataTransfer` com `text/plain`) | **payload exato.** Vencedor |
| `beforeinput` com `inputType: 'insertText'` e a string inteira | payload exato. Fallback |
| `execCommand('insertText')` | inconfiável: acumulou em cima do conteúdo anterior. **Fora da escada** |

### Limpar o composer

| Estratégia | Esvaziou? |
|---|---|
| `selectAll` + `execCommand('delete')` | não |
| `selectAll` + `paste` de string vazia | não |
| `selectAll` + `beforeinput deleteContent` | não |
| `selectAll` + `beforeinput deleteContentBackward` | **sim** |

`selectAll` aqui é `Range.selectNodeContents(composer)` + `Selection.addRange`, com o composer
focado. A última linha é a **única** primitiva de limpeza que funciona, e a escada de composição depende
dela ("limpar e subir um degrau" quando o payload sai sujo). Foi a falta dela que contaminou a
primeira rodada de medição: os tokens foram somando, 1 → 2 → 3 cópias.

### Uma inserção atômica, nunca caractere por caractere

`beforeinput insertText` disparado **repetidamente** insere só o primeiro caractere — depois do
primeiro insert a seleção do DOM fica obsoleta pela reconciliação do Lexical e os eventos seguintes
são descartados. Não é limitação a contornar: os dois degraus da escada mandam a string inteira de
uma vez.

### Typeahead: não é ameaça nos caminhos que usamos

Com `paste` do token inteiro, `#chat-emote-suggestion-panel` **ficou fechado do começo ao fim**
(altura 0). O `Escape` não alterou o payload — era risco real que ele limpasse o composer.

Como medir aberto/fechado, porque isso engana: o painel é um shell permanente no DOM, com
`display: block`, `visibility: visible` e **um `li` fixo escrito "Emote não encontrado"**, mantido
em `height: 0` e `opacity: 0`. Logo **nem `offsetParent` nem contagem de `li` servem de teste** — o
teste válido é `getBoundingClientRect().height > 0`.

Se o typeahead abre quando um humano digita o token à mão **continua sem resposta**, porque a sonda
de digitação foi invalidada pelo item anterior. **Decisão: não perseguir.** Nenhum caminho de
produção digita caractere por caractere, então a resposta não mudaria uma linha de código. A
checagem de listbox antes do submit fica no `submit.ts` como seguro contra redesign, não como
contorno de problema conhecido.

## Prova de que funciona

Composição por `paste`, `Escape`, clique em `#send-message-button`:

```json
{ "renderizado": true,
  "src": "https://files.kick.com/emotes/3753119/fullsize",
  "alt": "asmonSmash" }
```

Fecha a pergunta que era a bifurcação do projeto: **um `[emote:<id>:<name>]` posto no composer sem
passar pelo picker nativo renderiza como emote**. A alternativa (a composição acionar o picker da
Kick) está descartada.

O composer **esvaziou sozinho depois do envio**, então o sinal de fallback ("input
esvaziou") existe. Segue valendo tratá-lo como *não confirmado* na UI: a confirmação real vem do
`MutationObserver` casando autor + `img` do emote esperado.

Não deu para comparar o `content` de saída do envio programático com o do picker na mesma aba — a
escuta de rede tinha sido desfeita por F5. Não faz falta: o emote renderizado com o `id` que
compusemos é evidência mais forte que o corpo do POST.
