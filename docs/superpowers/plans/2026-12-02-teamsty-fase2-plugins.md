# Teamsty fase 2 (runtime de plugins): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar ao Teamsty um sistema de plugins oficiais: formato `plugin.json`, parte de página e parte nativa com a API `ctx` (inclusive por perfil), configurações com formulário automático, ligar/desligar sem reiniciar, isolamento de erros, modo seguro, botão discreto na barra do Teams, opção de links `msteams://` e um plugin de exemplo.

**Architecture:**
- **Processo principal** (`app/teamsty/main/plugins/`):
  - `manifest` lê e valida o `plugin.json`;
  - `storage` guarda dados e segredos;
  - `nativeContext` monta o `ctx` da parte nativa;
  - `manager` liga, desliga e isola falhas.
- **Páginas do Teams:** `main/pages.js` sabe quais webContents do Teams existem e de qual perfil é cada um. `main/pageIpc.js` atende os canais `teamsty:page:*`.
- **Lado da página** (`app/teamsty/page/`): roda no preload do Teams, no mesmo mundo JS da página (`contextIsolation: false`).
  - `loader` dá `require` na parte de página de cada plugin e chama `start(ctx)`;
  - `context` monta o `ctx` da página;
  - `observer` é o MutationObserver compartilhado;
  - `button` é o botão na barra.
- **Nada novo em arquivos do upstream**, exceto uma linha a mais dentro do gancho `profiles`, que já existe.

**Tech Stack:**
- Electron (`ipcMain.handle`, `webContents.send`, `safeStorage`, `net.fetch`, `app.relaunch`).
- `electron-store`.
- `node:test`.
- DOM puro na página, sem framework.

**Spec:** `docs/superpowers/specs/2026-12-02-teamsty-design.md` (§5.2 links `msteams://`, §7 plugins, §9 janela, fase 2 da §13). Fases anteriores: `docs/superpowers/plans/2026-12-02-teamsty-fase0-fork.md`, `docs/superpowers/plans/2026-12-02-teamsty-fase1-temas-janela.md`.

## Resultado do teste dos iframes (§7.3)

O teste foi feito em 02/12/2026, no Teams V2 com a conta do autor, pelo depurador remoto:

- A interface do Teams (lista de chats, mensagens, avatares `.fui-Avatar`, `[data-tid="me-control-avatar"]`) fica **toda no frame principal**.
- O único iframe visto foi o calendário do Outlook, que é de **outra origem**.

**Decisão:**
- A parte de página roda **só no frame principal** de cada webContents do Teams (janela raiz e perfis). O preload do upstream já roda lá, então não há gancho novo.
- `"frames": "all"` é aceito no `plugin.json` e tratado como `"main"` nesta fase. Se algum plugin precisar de iframes, isso volta a ser avaliado.

Também ficou confirmado:
- A página impõe **Trusted Types**: `innerHTML` e `<script>` com texto são bloqueados. Plugins montam o DOM com `createElement` e `textContent`.
- Imagens `data:` e `blob:` carregam, então `ctx.assetUrl` usa `data:` URL, sem protocolo próprio.
- O ponto do botão do Teamsty na barra é `[data-tid="titlebar-end-slot"]`, logo antes de `[data-tid="more-options-header"]` (o "…" ao lado do avatar).

## Global Constraints

- Tudo das fases 0 e 1 continua valendo: ganchos com marcadores, `teamsty:check` verde, testes em `tests/unit/teamsty*.test.js`, merge commit, textos da interface em português, logs sem PII (só `name`/`code` de erros, nunca mensagens com caminho ou URL).
- **Formato:** `plugin.json` como na spec §7.1. `apiVersion` aceito: `1`. `id` casa `/^[a-z0-9][a-z0-9-]{1,31}$/` e é igual ao nome da pasta.
- **Plugins oficiais:** `app/teamsty/plugins/<id>/`. Vêm **desligados** por padrão.
- **Estado:** store `teamsty` (`<userData>/teamsty.json`):
  - chave `plugins` = `{ enabled: string[], settings: { [id]: { [key]: value } } }`;
  - chave `general` = `{ msteams: boolean }`, com padrão `false`.
- **Dados de plugin:** em `<userData>/teamsty-plugins/<id>/`:
  - `storage.json` e `secrets.json`;
  - `profiles/<perfil>/storage.json` e `profiles/<perfil>/secrets.json`;
  - `cache/`.
  - `<perfil>` é o id do perfil quando ele casa `/^[\w-]{1,64}$/`. Senão, é `p-` + sha256(id)[0..12]. A janela raiz usa `default`.
- **Segredos:** `safeStorage.encryptString`, guardado em base64. Sem criptografia disponível, a operação falha com `code: "secrets-unavailable"` e nunca grava em texto puro.
- **Canais:**
  - `teamsty:page:*` são os únicos que a página do Teams usa: `hello`, `call`, `error`, `open-window`, e os eventos `plugins` e `event`.
  - A janela usa `teamsty:plugins:*`, `teamsty:general:*` e `teamsty:safe-mode:*`.
- **Página:**
  - todo arquivo em `app/teamsty/page/` começa com `"use strict"` (regra do upstream contra vazamento do `ipcRenderer`, `tests/unit/preloadIpcLeak.test.js`);
  - nada vai para `window`;
  - `init` roda uma vez só (a página pode disparar o próprio `DOMContentLoaded`);
  - sem `innerHTML`.
- **Modo seguro:** `--teamsty-safe-mode` ou 2 inícios seguidos sem chegar a 20 s de uso. Desliga plugins **e** temas.
- **Botão na barra:** some em silêncio se o seletor não existir, e nunca lança.

## Review Focus

1. **Plugin que lança** no `start` da página, no `start` nativo ou num callback do `observe` fica marcado com erro na lista. O Teams e os outros plugins seguem funcionando. (Tasks 3 e 6)
2. **Desligar remove tudo:** estilos, observers, listeners de evento e de configuração, sem sobras. Religar não duplica nada. (Tasks 5 e 6)
3. **O Teams recarrega ou um perfil é fechado:** o preload roda de novo e manda outro `hello`. O registro esquece webContents destruídos, e eventos não vão para páginas mortas. (Task 4)
4. **A página chama método de plugin desligado, método que não existe ou método de outro plugin:** recusado com `code: "not-available"`, sem efeito. (Tasks 3 e 4)
5. **Dois perfis:** `profileStorage` e `profileSecrets` ficam separados, e `emitTo` chega só ao perfil certo. (Tasks 2, 3 e 4)

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `app/teamsty/main/plugins/manifest.js` | `readManifest`, esquema de configurações |
| `app/teamsty/main/plugins/storage.js` | JSON por arquivo e segredos com `safeStorage` |
| `app/teamsty/main/plugins/nativeContext.js` | `ctx` da parte nativa |
| `app/teamsty/main/plugins/manager.js` | Descobrir, ligar, desligar, chamar, isolar erros |
| `app/teamsty/main/pages.js` | Registro de páginas do Teams e perfil de cada webContents |
| `app/teamsty/main/pageIpc.js` | Canais `teamsty:page:*` |
| `app/teamsty/main/safeMode.js` | Modo seguro |
| `app/teamsty/main/protocols.js` | Opção de links `msteams://` (já existe; ganha leitura do store e troca ao vivo) |
| `app/teamsty/page/{index,loader,context,observer,button}.js` | Lado da página |
| `app/teamsty/plugins/exemplo/` | Plugin de exemplo |
| `app/teamsty/main/ipc.js`, `settings-ui/*` | Abas Plugins e Sobre com opções, faixa do modo seguro |
| Upstream | `app/mainAppWindow/profileViewManager.js`: uma linha a mais dentro do gancho `profiles` |

---

### Task 1: Manifesto e esquema de configurações

**Files:**
- Create: `app/teamsty/main/plugins/manifest.js`
- Test: `tests/unit/teamstyPluginManifest.test.js`

**Interfaces:**
- `readManifest(dir) -> { ok: true, manifest } | { ok: false, error }`. `manifest` contém:
  - os campos da spec;
  - os padrões `frames: "main"`, `styles: []`, `assets: []`, `settings: {}` e `requiresReload: false`;
  - os caminhos `page`, `native`, `styles[]` e `assets[]` **resolvidos para absolutos e verificados**: precisam ficar dentro de `dir` depois de `realpath`, e `page`/`native`/`styles` precisam ser arquivos que existem.
- `error` é um texto curto em português, sem caminho:
  - "plugin.json ausente ou inválido"
  - "Requer uma versão mais nova do Teamsty" (quando `apiVersion !== 1`)
  - "id inválido"
  - "arquivo fora do plugin: <campo>"
  - "configuração inválida: <chave>"
- **Esquema de `settings`:** `{ [key]: { type: "boolean"|"string"|"number"|"select", label: string, default, options?: { value, label }[] } }`. `select` exige `options`, e `default` precisa ser do tipo declarado.
- `settingsDefaults(schema) -> object`
- `isValidSetting(schema, key, value) -> boolean`:
  - `string`: até 1000 caracteres;
  - `number`: finito;
  - `select`: um dos valores de `options`.

- [ ] **Step 1: Testes** (pastas temporárias):
  - `lê um plugin mínimo e aplica padrões`
  - `recusa apiVersion 2 com mensagem`
  - `recusa id que não casa com a pasta`
  - `recusa page fora da pasta (../x.js e symlink para fora)`
  - `recusa select sem options e default de tipo errado`
  - `isValidSetting checa tipo, tamanho e opções`
  - `frames all é aceito`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** `npm run test:unit` → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): manifesto de plugins"`

---

### Task 2: Armazenamento e segredos

**Files:**
- Create: `app/teamsty/main/plugins/storage.js`
- Test: `tests/unit/teamstyPluginStorage.test.js`

**Interfaces:**
- `createJsonStorage(file) -> { get(key, fallback), set(key, value), delete(key), keys() }`. Lê o arquivo de forma preguiçosa e grava com escrita atômica (`.tmp` + rename). Os valores precisam caber em JSON. Um arquivo corrompido vira `{}` com aviso, sem lançar.
- `createSecrets(file, safeStorage) -> { get(key), set(key, value: string), delete(key) }`. Guarda `{ [key]: base64(encryptString(value)) }`. Com `!safeStorage.isEncryptionAvailable()`, lança `code: "secrets-unavailable"`.
- `profileKey(profileId) -> string`: `null`/`undefined` → `"default"`. Os demais valores seguem a regra das Global Constraints.
- `pluginPaths(dataDir, id) -> { storage, secrets, cacheDir, profile(profileId) -> { storage, secrets } }`

- [ ] **Step 1: Testes:**
  - `set/get sobrevive a nova instância`
  - `arquivo corrompido vira vazio`
  - `segredo fica cifrado no disco e volta em claro` (`safeStorage` falso que inverte o texto)
  - `sem criptografia lança secrets-unavailable e não grava`
  - `profileKey: null vira default, id seguro fica, id estranho vira hash`
  - `perfis diferentes caem em arquivos diferentes`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): armazenamento e segredos de plugins"`

---

### Task 3: Contexto nativo e gerenciador de plugins

**Files:**
- Create: `app/teamsty/main/plugins/nativeContext.js`, `app/teamsty/main/plugins/manager.js`
- Test: `tests/unit/teamstyPluginManager.test.js` (plugins falsos em pasta temporária)

**Interfaces:**
- `createPluginManager({ store, pluginsDir, dataDir, fetch, safeStorage, pages, safeMode = false, requireFn = require })`. `pages` é o registro da Task 4: `{ broadcast(channel, payload), sendTo(profileKey, channel, payload) }`. O manager expõe:
  - `list() -> PluginInfo[]`, ordenado por nome. Cada item tem `{ id, name, description, version, authors, official: true, enabled, error: string|null, settings: schema, values, requiresReload, hasPage, hasNative }`. Plugins com manifesto inválido aparecem com `error` e não podem ser ligados.
  - `setEnabled(id, on)`:
    - ao **ligar**, grava e dá `start` na parte nativa;
    - ao **desligar**, dá `stop`, roda `dispose` e grava;
    - nos dois casos, avisa as páginas (`broadcast("teamsty:page:plugins")`) e emite `changed`.
  - `setSetting(id, key, value)`: valida com `isValidSetting`, grava, avisa `ctx.settings.onChange` na parte nativa e as páginas, e emite `changed`.
  - `pagePlugins() -> PagePlugin[]`: plugins ligados que têm `page` ou `styles` e não estão com erro nativo. Cada item tem `{ id, page, styles: string[] (conteúdo CSS lido), assetsDirs, frames, values }`. Volta vazio no modo seguro.
  - `call(id, method, args, { profileKey })`:
    - lança `code: "not-available"` se o plugin está desligado, com erro, sem nativo, ou se o método não foi exposto;
    - senão devolve `await method(call, ...args)`.
  - `reportPageError(id)`: marca `error = "Falhou na página"` e emite `changed`.
  - `startAll()`, `stopAll()`, `on("changed", fn)`.
- `call` é o **contexto da chamada**: `{ caller: { profileId: profileKey }, profileStorage, profileSecrets }`. Ruling da spec: `ctx.caller.profileId` vive em `call.caller`, porque um `ctx.caller` global quebraria com chamadas assíncronas simultâneas.
- `createNativeContext({ manifest, paths, values, fetch, safeStorage, pages, log })` → `{ ctx, exposed, settingsChanged(values), dispose() }`. O `ctx` tem:
  - `expose(obj)`, `emit(event, data)`, `emitTo(profileKey, event, data)`;
  - `storage`, `secrets`, `fetch`, `cacheDir` (criado ao primeiro uso);
  - `settings: { get(), onChange(fn) -> off }`;
  - `log: { info, warn, error }`, com prefixo `[teamsty:<id>]`.
  - Eventos vão por `teamsty:page:event` com `{ pluginId, event, data }`.
  - `dispose` remove os listeners de configuração e esvazia `exposed`.
- **Isolamento:**
  - `start` e `stop` rodam em try/catch e com timeout de 5 s, pois um `start` assíncrono que nunca resolve não pode travar os outros. Falha → `error = "Falhou ao iniciar"`, o plugin continua ligado no store, e a página não o recebe;
  - erro em `require` do `native.js` conta como falha ao iniciar;
  - erro num método exposto é devolvido à página como `code: "plugin-error"`, sem derrubar nada;
  - o log registra só `name`/`code`.

- [ ] **Step 1: Testes:**
  - `plugins vêm desligados e aparecem na lista`
  - `ligar dá start na parte nativa e avisa as páginas`
  - `desligar dá stop e remove métodos expostos`
  - `start que lança marca erro e não derruba os outros`
  - `start que nunca resolve vira erro em 5 s` (timeout injetável)
  - `call de método não exposto, de plugin desligado ou de outro plugin dá not-available`
  - `call passa caller e profileStorage do perfil certo`
  - `setSetting inválido lança e não grava, válido avisa onChange`
  - `emitTo manda só para o perfil pedido`
  - `modo seguro: nada inicia e pagePlugins vem vazio`
  - `manifesto inválido aparece com erro e não liga`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): gerenciador de plugins com isolamento de erros"`

---

### Task 4: Páginas do Teams, perfis e canais `teamsty:page:*`

**Files:**
- Create: `app/teamsty/main/pages.js`, `app/teamsty/main/pageIpc.js`
- Modify: `app/mainAppWindow/profileViewManager.js` (dentro do gancho `profiles`), `app/teamsty/main/hooks.js`
- Test: `tests/unit/teamstyPages.test.js`

**Interfaces:**
- `createPageRegistry()`:
  - `rememberProfile(wcId, profileId)`;
  - `add(webContents)`, que guarda o webContents com `profileKey(profileOf(wc.id))`. O que não foi lembrado vira `default`, que é a janela raiz;
  - `broadcast(channel, payload)` e `sendTo(profileKey, channel, payload)`, que pulam webContents destruídos;
  - `profileKeyOf(webContents)`, `all()` (webContents vivos) e `size()`;
  - `add` é idempotente, e `destroyed` remove o webContents.
- Singleton em `pages.js`: `getPageRegistry()`.
- **Gancho `profiles`:** dentro do bloco que já existe, antes do listener, acrescentar `require("../teamsty/main/hooks").teamstyProfileView(view.webContents.id, profileId);`.
  - `hooks.teamstyProfileView` chama `rememberProfile` dentro de `guard`.
  - Isso acontece na criação da view, então antes de qualquer `hello` da página, que chega no `DOMContentLoaded`, antes do `did-frame-finish-load`.
- `registerPageIpc({ ipcMain, manager, pages, openWindow, safeMode })`:
  - `teamsty:page:hello` (invoke): `pages.add(event.sender)` e devolve `{ safeMode, plugins: manager.pagePlugins() }`.
  - `teamsty:page:call` (invoke, args `(pluginId: string, method: string, args: array)`): valida os tipos (`TypeError` se errar) e chama `manager.call(pluginId, method, args, { profileKey: pages.profileKeyOf(event.sender) })`. Erros com `code` voltam como `{ ok: false, code }`, e sucesso volta como `{ ok: true, value }`.
  - `teamsty:page:error` (on, arg `pluginId: string`): `manager.reportPageError(pluginId)`.
  - `teamsty:page:open-window` (on): `openWindow(BrowserWindow.fromWebContents(event.sender) ?? null)`. A janela raiz é dona das views de perfil: `openWindow` recebe a janela do Teams.

- [ ] **Step 1: Testes:**
  - `registro lembra o perfil da view e usa default para a raiz`
  - `broadcast pula webContents destruídos e esquece no destroyed`
  - `sendTo só chega ao perfil pedido`
  - `hello registra o remetente e devolve plugins`
  - `call com tipos errados lança TypeError`
  - `call usa o perfil do remetente`
  - `call com erro de código vira { ok:false, code }`
  - `error marca o plugin`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar. Registrar o gancho alterado (o nome continua `profiles`) e conferir `npm run teamsty:check`.
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): canais de página e perfis"`

---

### Task 5: Observer compartilhado e `ctx` da página

**Files:**
- Create: `app/teamsty/page/observer.js`, `app/teamsty/page/context.js`
- Test: `tests/unit/teamstyPageContext.test.js` (DOM falso mínimo e MutationObserver falso, injetados)

**Interfaces:**
- `createSharedObserver({ document, MutationObserver })` → `{ observe(selector, fn) -> off, disconnect() }`:
  - um único `MutationObserver` em `document.documentElement` (`childList`, `subtree`), criado no primeiro `observe` e desligado quando ninguém mais observa;
  - `fn(el)` roda para cada elemento que já casa o seletor e para cada elemento novo que casa, inclusive descendentes de nós adicionados;
  - cada elemento roda no máximo uma vez por inscrição (`WeakSet`);
  - erro em `fn` é capturado e repassado a `onError(selector, err)`.
- `createPageContext({ plugin, ipc, document, observer, readFile, onError })` → `{ ctx, emit(event, data), settingsChanged(values), dispose() }`. O `ctx` tem:
  - `native.call(method, ...args)`: `ipc.invoke("teamsty:page:call", id, method, args)`. Com `{ ok:false, code }`, rejeita com `Error` que carrega o `code`;
  - `native.on(event, fn) -> off`;
  - `settings.get()` e `settings.onChange(fn) -> off`;
  - `injectCSS(css) -> remove`: `<style data-teamsty-plugin="<id>">` com `textContent`;
  - `assetUrl(relPath) -> string`: `data:` URL com MIME pela extensão (`png`, `jpg`/`jpeg`, `gif`, `webp`, `svg` → `image/svg+xml`, `apng`, `json` → `application/json`), guardada em cache. O caminho precisa ficar dentro de um dos `assetsDirs`, senão lança;
  - `observe(selector, fn) -> off`, sobre o observer compartilhado;
  - `log`.
  - `dispose()` remove estilos, inscrições, listeners de evento e de configuração.

- [ ] **Step 1: Testes:**
  - `observe pega elementos existentes e novos, uma vez cada`
  - `off para de chamar e desliga o MutationObserver quando ninguém observa`
  - `erro no callback vai para onError e não para os outros`
  - `injectCSS cria style marcado e remove`
  - `assetUrl gera data: URL e recusa ../`
  - `native.call devolve o valor e rejeita com code`
  - `dispose remove tudo`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar (`"use strict"` nos dois arquivos)
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): ctx da página e observer compartilhado"`

---

### Task 6: Carregador da página e botão na barra

**Files:**
- Create: `app/teamsty/page/loader.js`, `app/teamsty/page/button.js`
- Modify: `app/teamsty/page/index.js`
- Test: `tests/unit/teamstyPageLoader.test.js`

**Interfaces:**
- `createLoader({ ipc, document, observer, requireFn = require, readFile })` → `{ apply(plugins), dispatch({ pluginId, event, data }), stopAll() }`:
  - `apply` compara a lista nova com os plugins que estão rodando. Ele para o que saiu, inicia o que entrou e avisa `settingsChanged` quando os `values` mudam.
  - **Iniciar** é: `injectCSS` de cada style, `requireFn(page)` e `await start(ctx)`. Falha em qualquer passo → `dispose`, `ipc.send("teamsty:page:error", id)` e segue para o próximo.
  - **Parar** é: `stop?.()` em try/catch, depois `dispose`. O cache do `require` desse arquivo é limpo, para religar com código novo (útil na fase 4).
- `mountButton({ document, observer, onClick }) -> off`:
  - observa `[data-tid="titlebar-end-slot"]` e insere `<button id="teamsty-open-button" aria-label="Teamsty" title="Teamsty">` antes de `[data-tid="more-options-header"]`, ou no fim do slot se ele não existir;
  - o ícone é um SVG da boca com a língua, feito com `createElementNS`;
  - reinsere se o Teams remover o botão;
  - estilo próprio via `<style>` com `textContent`, discreto e com contraste nos temas claro e escuro do Teams;
  - nunca lança.
- `page/index.js` `init(config)`:
  - roda uma vez (flag no módulo);
  - `ipcRenderer.invoke("teamsty:page:hello")`, depois `loader.apply(plugins)`;
  - escuta `teamsty:page:plugins` → `apply`, e `teamsty:page:event` → `dispatch`;
  - monta o botão com `onClick = () => ipcRenderer.send("teamsty:page:open-window")`;
  - no modo seguro, só monta o botão;
  - tudo em try/catch com log `name`.

- [ ] **Step 1: Testes:**
  - `apply inicia plugins novos e para os removidos`
  - `start que lança avisa teamsty:page:error e não impede os outros`
  - `religar não duplica estilo`
  - `values novos chegam no onChange`
  - `dispatch entrega evento só ao plugin certo`
  - `botão entra antes do more-options e volta se for removido`
  - `botão não lança sem a barra`
  - `init roda uma vez só`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** `npm run test:unit` → PASS (inclui `preloadIpcLeak` do upstream)
- [ ] **Step 5:** `git commit -m "feat(teamsty): carregador de plugins na página e botão na barra"`

---

### Task 7: Modo seguro e ligação no `init`

**Files:**
- Create: `app/teamsty/main/safeMode.js`
- Modify: `app/teamsty/main/index.js`, `app/teamsty/main/themes/index.js` (opção `disabled`)
- Test: `tests/unit/teamstySafeMode.test.js`

**Interfaces:**
- `createSafeMode({ argv, file, timeoutMs = 20000, setTimer = setTimeout })` → `{ active, reason: "flag"|"crashes"|null, markHealthy(), exitArgs() }`. O arquivo é `<userData>/teamsty-startup.json` = `{ pending: boolean, failures: number }`:
  - na criação, se o início anterior ficou `pending`, `failures += 1`;
  - fica ativo com `argv.includes("--teamsty-safe-mode")` (`reason = "flag"`) ou com `failures >= 2` (`reason = "crashes"`);
  - grava `pending: true` e agenda `markHealthy` em `timeoutMs` (timer `unref`);
  - `markHealthy` grava `{ pending: false, failures: 0 }`. Também é chamado no `will-quit` do app, porque sair normal não é falha;
  - `exitArgs()` devolve `argv` sem a flag, para o `app.relaunch`.
- `createThemeService({ ..., disabled = false })`: com `disabled`, sempre aplica `""` e não observa arquivos.
- `main/index.js` `init` cria, nesta ordem:
  1. o modo seguro;
  2. o serviço de temas (`disabled: safeMode.active`);
  3. o registro de páginas;
  4. o manager (`pluginsDir = path.join(__dirname, "..", "plugins")`, `dataDir = <userData>/teamsty-plugins`);
  5. `manager.startAll()`;
  6. os IPCs da janela e da página;
  7. `app.on("will-quit", () => { manager.stopAll(); safeMode.markHealthy(); })`.

- [ ] **Step 1: Testes:**
  - `flag ativa o modo seguro`
  - `dois inícios pendentes seguidos ativam`
  - `um início pendente não ativa`
  - `markHealthy zera`
  - `exitArgs tira a flag`
  - `arquivo corrompido conta como zero`
  - `serviço de temas desligado aplica vazio`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): modo seguro"`

---

### Task 8: Opção de links `msteams://`

**Files:**
- Modify: `app/teamsty/main/protocols.js`
- Test: `tests/unit/teamstyProtocols.test.js` (o teste da fase 0 em `teamstySeams` continua valendo)

**Interfaces:**
- `registerDefaultProtocolClients(app, schemes, execPath, { enabled = readMsteamsSetting() } = {})`. Ele guarda `app`, `schemes` e `execPath` no módulo para uso posterior. O gancho `protocols` no `app/index.js` **não muda**.
- `readMsteamsSetting({ Store } = {}) -> boolean` lê `general.msteams` do store `teamsty`. Qualquer erro → `false`.
- `setMsteamsEnabled(on, { store })`:
  - grava `general.msteams`;
  - com `on`, chama `setAsDefaultProtocolClient` para cada esquema;
  - com `off`, chama `removeAsDefaultProtocolClient` só nos esquemas em que `isDefaultProtocolClient(scheme, execPath)` é verdadeiro, para não tirar os links do teams-for-linux.

- [ ] **Step 1: Testes** (`app` falso):
  - `padrão desligado não registra`
  - `ligado registra cada esquema`
  - `desligar remove só onde o Teamsty é o padrão`
  - `erro ao ler o store vira false`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): opção de abrir links msteams:// no Teamsty"`

---

### Task 9: Janela: aba Plugins, opções e modo seguro

**Files:**
- Modify: `app/teamsty/main/ipc.js`, `app/teamsty/settings-ui/{index.html,app.js,style.css,preload.js}`
- Test: `tests/unit/teamstyIpc.test.js` (acrescentar)

**Interfaces:**
- Canais novos (`ipcMain.handle`, com argumentos validados):

  | Canal | Chama |
  |---|---|
  | `teamsty:plugins:list` | `manager.list()` |
  | `teamsty:plugins:set-enabled` | `(id: string, on: boolean)` |
  | `teamsty:plugins:set-setting` | `(id: string, key: string, value)` → `{ ok }` ou `{ ok:false, code:"invalid" }` |
  | `teamsty:plugins:reload-teams` | `reload()` em cada webContents de `pages.all()` |
  | `teamsty:general:get` | `{ msteams }` |
  | `teamsty:general:set-msteams` | `(on: boolean)` → `setMsteamsEnabled` |
  | `teamsty:safe-mode:get` | `{ active, reason }` |
  | `teamsty:safe-mode:exit` | `app.relaunch({ args: safeMode.exitArgs() })`, `safeMode.markHealthy()`, `app.exit(0)` |

  Evento `teamsty:plugins:changed` vai para a janela, no `changed` do manager.
- `preload.js` ganha `window.teamsty.plugins` (`list`, `setEnabled`, `setSetting`, `reloadTeams`, `onChanged`), `general` (`get`, `setMsteams`) e `safeMode` (`get`, `exit`).
- **Interface:**
  - **Abas:** Plugins, Temas e Sobre. Plugins é a primeira.
  - **Plugins:** lista com interruptor, nome, versão, autores, descrição e selo "Oficial". O erro aparece em vermelho, com o texto do manager.
  - **Configurações do plugin:** botão "Configurações" abre o formulário gerado do esquema:
    - `boolean` → interruptor;
    - `string` → campo de texto, salvo 500 ms após digitar;
    - `number` → campo numérico;
    - `select` → `<select>`.
  - **`requiresReload`:** depois de ligar ou desligar, aparece "Recarregar o Teams".
  - **Lista vazia:** "Nenhum plugin instalado."
  - **Sobre:** ganha a seção "Links do Teams", com o interruptor "Abrir links msteams:// no Teamsty" e a nota "Desligado, os links continuam abrindo no app que já cuida deles."
  - **Modo seguro:** faixa no topo de todas as abas: "Modo seguro: plugins e temas estão desligados." mais o motivo ("Você abriu com --teamsty-safe-mode" / "O Teamsty fechou com erro duas vezes ao iniciar") e o botão "Sair do modo seguro".

- [ ] **Step 1: Testes:**
  - `registra os canais novos`
  - `set-setting inválido devolve invalid`
  - `set-msteams exige boolean`
  - `changed do manager chega à janela`
  - `safe-mode:exit reinicia sem a flag`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar o processo principal e depois a interface (sem `innerHTML`, como na fase 1)
- [ ] **Step 4:** `npm run lint && npm run test:unit` → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): aba Plugins, links msteams e modo seguro na janela"`

---

### Task 10: Plugin de exemplo

**Files:**
- Create: `app/teamsty/plugins/exemplo/{plugin.json,page.js,native.js,style.css}`
- Test: `tests/unit/teamstyExamplePlugin.test.js`

**Comportamento:**
- **`plugin.json`:** `id` `exemplo`, nome "Exemplo", descrição "Mostra um selo ao lado da sua foto e conta os cliques, por perfil.", `apiVersion: 1`. Configurações:
  - `texto` (string, "Texto do selo", padrão `"Tasty"`);
  - `cor` (select, "Cor", `rosa`/`roxo`, padrão `rosa`);
  - `mostrar` (boolean, "Mostrar o selo", padrão `true`).
- **`page.js`:**
  - observa `[data-tid="me-control-avatar-trigger"]` e insere logo depois um `<span class="teamsty-exemplo">` com o texto;
  - clique → `native.call("click")` → atualiza o `title` com "Cliques neste perfil: N";
  - aplica a cor e o `mostrar` ao vivo pelo `settings.onChange`;
  - `stop` remove o selo.
- **`native.js`:** `expose({ click(call) { n = (call.profileStorage.get("clicks", 0)) + 1; set; return n; } })`.

- [ ] **Step 1: Testes:**
  - `manifesto do exemplo é válido` (com `readManifest` real)
  - `click conta por perfil` (manager real + `call` com dois `profileKey`)
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): plugin de exemplo"`

---

### Task 11: Pendências pequenas da fase 1

**Files:**
- Modify: `app/teamsty/main/window.js`, `app/teamsty/main/themes/sources.js`, `app/teamsty/settings-ui/app.js`
- Test: `tests/unit/teamstyWindow.test.js`, `tests/unit/teamstyThemeSources.test.js`

O que muda:
- **Menu:** a janela do Teamsty chama `removeMenu()` (o `Alt` mostrava o menu do app).
- **Link com `%` malformado:** o nome usa o host como reserva em vez de sumir com o tema.
- **Link sem arquivo em cache:** aparece com `missing: true` e o nome do link, para poder ser atualizado ou removido. Ele não entra na composição.
- **QuickCSS editado por fora:** com a janela aberta, se o textarea não foi editado desde o último salvamento, o `changed` relê o QuickCSS.

- [ ] **Step 1: Testes:**
  - `janela sem menu`
  - `link com % malformado aparece com o host`
  - `link sem cache aparece como missing e fica fora do CSS`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "fix(teamsty): pendências da fase 1"`

---

### Task 12: Atualizar o guia e verificar com o usuário

**Files:**
- Modify: `docs/TEAMSTY.md`:
  - seção "Plugins": formato, API `ctx` com o contexto de chamada, regras de página (Trusted Types, `"use strict"`, nada em `window`), modo seguro, pastas de dados;
  - tabela de ganchos: `profiles` agora também lembra o perfil.

- [ ] **Step 1:** Editar o guia. `npm run teamsty:check` → ok. Commit `docs(teamsty): guia de plugins`.
- [ ] **Step 2:** Com o usuário, no app empacotado (`NODE_OPTIONS=--use-system-ca npm run pack`, log fora do repositório):
  - o botão na barra abre a janela;
  - ligar "Exemplo" → o selo aparece sem reiniciar;
  - trocar texto e cor → muda ao vivo;
  - clicar → contador;
  - desligar → some tudo;
  - num segundo perfil, o contador é separado;
  - `--teamsty-safe-mode` → faixa, nada aplicado, e "Sair do modo seguro" volta ao normal;
  - ligar a opção `msteams://` e desligar.
- [ ] **Step 3:** Revisão final da branch (revisor novo), correções, PR `teamsty/fase2` → `main` com merge commit e CI verde.

## Fora desta fase

- Plugins externos, Modo desenvolvedor, aba "Desenvolvedor", selo "não revisado" e recarregar plugins: fase 4.
- `panel.html` (painel próprio de plugin): chega com o Decor na fase 3, que é o primeiro plugin que precisa dele.
- Parte de página em iframes: reavaliar se um plugin precisar.
