# Teamsty fase 1 (temas + janela): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar ao Teamsty uma janela própria ("Teamsty…") com a seção **Temas**: vários temas ativos ao mesmo tempo, em ordem, vindos de quatro fontes (embutidos do upstream, pastas do upstream, arquivos `.css` soltos e links), mais um editor **QuickCSS**. Tudo aplicado ao vivo em todos os frames e perfis, sem reiniciar.

**Architecture:** Tudo no processo principal, em `app/teamsty/main/themes/`, dividido em partes pequenas:
- `sources`: lista os temas disponíveis.
- `state`: guarda quais estão ligados e em que ordem.
- `remote`: temas por link.
- `injector`: aplica o CSS nos frames.
- `index`: o serviço que junta as partes e observa arquivos.

A janela (`app/teamsty/main/window.js` + `app/teamsty/settings-ui/`) roda com `contextIsolation`/`sandbox` e fala com o serviço por canais `teamsty:*`, que só páginas do próprio app podem usar. No upstream entram dois ganchos novos (`menu`, `ipc-sender`), e o gancho `frames` muda de lugar.

**Tech Stack:**
- Electron (`webContents.insertCSS`, `webFrameMain.executeJavaScript`, `net.fetch`, `contextBridge`).
- `electron-store` (já é dependência do upstream).
- `node:test`.
- HTML/CSS/JS puros na janela, sem framework, como o upstream.

**Spec:** `docs/superpowers/specs/2026-12-02-teamsty-design.md` (seções 8, 9 e a fase 1 da 13). Fase 0: `docs/superpowers/plans/2026-12-02-teamsty-fase0-fork.md`.

## Global Constraints

- Tudo das Global Constraints da fase 0 continua valendo: ganchos com marcadores, `teamsty:check` verde, testes em `tests/unit/teamsty*.test.js`, merge commit.
- **Pasta de temas:** `<userData>/themes/`, a mesma do upstream. As pastas com `theme.json` continuam do upstream (formato dele). Os arquivos `*.css` soltos são do Teamsty.
- **QuickCSS:** arquivo `<userData>/quickcss.css`.
- **Cache de temas por link:** `<userData>/teamsty-theme-cache/<id>.css`.
- **Estado:** `electron-store` com `name: "teamsty"` (arquivo `<userData>/teamsty.json`), chave `themes`: `{ enabled: string[], urls: { id: string, url: string }[] }`. A ordem de `enabled` é a ordem de aplicação.
- **IDs de tema:** `builtin:<id>`, `folder:<id>`, `file:<nome do arquivo>`, `url:<sha256(url)[0..12]>`.
- **Ordem da cascata:**
  1. Tema escolhido no menu do upstream (como hoje, intocado).
  2. Temas ligados no Teamsty, na ordem da lista.
  3. QuickCSS.
- **Limite por tema/QuickCSS:** 2 MB (2 * 1024 * 1024 bytes). Acima disso, o tema é ignorado com aviso.
- **Links:** só `https:`. Resposta precisa ser 200 e corpo ≤ 2 MB. Em falha, o cache anterior é mantido.
- **Canais IPC:** `teamsty:<área>:<ação>`, em minúsculas. Todo `teamsty:*` é **só para páginas do app**, exceto o prefixo reservado `teamsty:page:` (para a fase 2).
- **Atalho da janela:** `CmdOrCtrl+Shift+,`. Item de menu: `Teamsty…`.
- **Textos da interface:** em português.
- **Logs sem PII:** nada de caminhos de usuário ou URLs completas (regra do `AGENTS.md`). Para link, logar só o id.

## Review Focus

1. **Tema apagado ou renomeado enquanto ligado:** some da lista e o CSS dele sai dos frames. O id fica guardado em `enabled` e volta a funcionar se o arquivo voltar. Nada quebra. (Task 6)
2. **Teams recarrega ou navega** (logout, troca de conta, refresh): os temas voltam a ser aplicados no frame principal e nos iframes, sem duplicar `<style>`. (Task 5)
3. **CSS com `` ` ``, `</style>` ou `${}`** é injetado como texto, sem quebrar o script nem executar nada. (Task 5)
4. **Link que responde HTML, 404, timeout ou redireciona para `http:`** é recusado com mensagem clara, e o cache anterior continua aplicado. (Task 4)
5. **Abrir "Teamsty…" duas vezes** foca a janela existente. Fechar a janela principal do Teams fecha a do Teamsty. (Task 8)

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `app/teamsty/main/themes/sources.js` | Lista os temas das 4 fontes. `parseCssMeta` |
| `app/teamsty/main/themes/state.js` | Ligados e ordem, sobre um store `{ get, set }` |
| `app/teamsty/main/themes/remote.js` | Adicionar, atualizar e remover temas por link |
| `app/teamsty/main/themes/injector.js` | Aplica e remove CSS nos frames dos webContents do Teams |
| `app/teamsty/main/themes/index.js` | `createThemeService`: liga as partes, observa arquivos e emite `changed` |
| `app/teamsty/main/ipc.js` | Handlers `teamsty:*` da janela |
| `app/teamsty/main/window.js` | Janela do Teamsty (instância única) |
| `app/teamsty/main/buildInfo.js` + `scripts/teamsty-build-info.mjs` + `app/teamsty/.gitignore` | Versão do upstream de base para a tela "Sobre" |
| `app/teamsty/settings-ui/{index.html,app.js,style.css,preload.js}` | Interface da janela |
| Upstream | `app/security/ipcValidator.js` (gancho `ipc-sender`), `app/mainAppWindow/index.js` (gancho `frames` movido), `app/menus/appMenu.js` (gancho `menu`) |

---

### Task 1: Guia de manutenção atualizado com a experiência da fase 0

**Files:**
- Modify: `docs/TEAMSTY.md` (seção "Configuração única do repositório")

Substituir o passo 3 ("Primeira publicação") pelo que de fato funcionou:
1. Em forks, o GitHub registra os workflows com atraso, às vezes só depois de um push na `main`.
2. Antes do primeiro merge na `main`, use `gh api -X PUT repos/mayhmemo/teamsty/actions/permissions -F enabled=true -f allowed_actions=local_only`.
3. Depois do merge, desligue os workflows não `teamsty-*` e deixe `allowed_actions=selected` com `github_owned_allowed=true`, `verified_allowed=false` e `patterns_allowed=[]`.

Acrescentar uma nota:
- Workflows do upstream disparados por release (`snap-release`, `flathub-beta-bump`, `flatpak-smoke`) só são registrados no primeiro evento de release.
- O `snap-release` fica bloqueado pela permissão de actions. Os outros falham por falta de segredos.
- O sync desliga todos depois.

Acrescentar também: "não grave logs dentro do repositório durante `npm run pack`; o build empacota o repositório inteiro".

- [ ] **Step 1:** Editar. `npm run teamsty:check` → `TEAMSTY-CHECK: ok`
- [ ] **Step 2:** `git commit -m "docs(teamsty): permissões de Actions no fork e cuidado com o pack"`

---

### Task 2: Canais `teamsty:*` só para páginas do app

**Files:**
- Modify: `app/security/ipcValidator.js` `isSenderAllowed` (novo gancho `ipc-sender`)
- Modify: `scripts/teamsty-hooks.json`
- Test: `tests/unit/teamstySeams.test.js` (acrescentar)

**Interfaces:**
- Produces: `isSenderAllowed(channel, event)`:
  - Para `teamsty:*` que não seja `teamsty:page:*`, aplica a mesma regra de `appPageOnlyChannels`: o frame precisa ser `file:` dentro do diretório do app.
  - `teamsty:page:*` aceita qualquer remetente.

- [ ] **Step 1: Testes**
  - `isSenderAllowed recusa teamsty:themes:list vindo do Teams` (`senderFrame.url = 'https://teams.microsoft.com/v2/'`) → `false`
  - `isSenderAllowed aceita teamsty:themes:list vindo de página do app` (`url = pathToFileURL(path.join(appDir, 'teamsty/settings-ui/index.html')).href`) → `true`
  - `isSenderAllowed recusa teamsty:themes:list de arquivo fora do app` (`file:///tmp/x.html`) → `false`
  - `isSenderAllowed aceita teamsty:page:ping de qualquer frame` → `true`
  - `isSenderAllowed recusa frame descartado` (getter `senderFrame` que lança) → `false`
- [ ] **Step 2:** → FAIL nos três primeiros
- [ ] **Step 3:** No início de `isSenderAllowed`, dentro do gancho: `const teamstyAppOnly = typeof channel === "string" && channel.startsWith("teamsty:") && !channel.startsWith("teamsty:page:");`. A primeira linha do upstream passa a ser `if (!appPageOnlyChannels.has(channel) && !teamstyAppOnly) return true;` (essa linha fica dentro do gancho).
- [ ] **Step 4:** `npm run test:unit && npm run teamsty:check` → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): canais teamsty:* restritos às páginas do app"`

---

### Task 3: Fontes de temas

**Files:**
- Create: `app/teamsty/main/themes/sources.js`
- Test: `tests/unit/teamstyThemeSources.test.js`

**Interfaces:**
- Produces:
  - `parseCssMeta(cssText: string) -> { name?: string, author?: string, description?: string, version?: string }`: lê só o primeiro comentário `/** … */` do arquivo, nas linhas `@name`, `@author`, `@description` e `@version`.
  - `listThemes({ configPath, themesDir, cacheDir, urls }) -> Theme[]`, com `Theme = { id, source: 'builtin'|'folder'|'file'|'url', name, author?, description?, cssPath, url? }`. A ordem é a das fontes: builtin, folder, file (por nome) e url (ordem de `urls`).
  - `MAX_THEME_BYTES = 2 * 1024 * 1024`.
- Consumes: `BUILTIN_THEMES` e `discoverThemes(configPath)` de `app/customCSS/themes.js`, sem modificá-los.

Regras:
- **file:** só arquivos regulares `*.css` diretamente em `themesDir`, sem symlink para fora da pasta e com até `MAX_THEME_BYTES`. O nome vem de `@name` ou, na falta, do nome do arquivo sem `.css`.
- **url:** um tema só aparece se `<cacheDir>/<id>.css` existe. O nome vem de `@name` ou do último segmento do caminho da URL.
- Erros de leitura de um tema não derrubam a lista: o tema é pulado com `console.warn` sem caminho.

- [ ] **Step 1: Testes** (diretórios em `fs.mkdtempSync`):
  - `parseCssMeta lê @name, @author e @description do primeiro comentário`
  - `parseCssMeta ignora metadados fora do primeiro comentário` → `{}`
  - `lista os temas embutidos do upstream como builtin:<id>` (ex.: contém `builtin:compactDark`)
  - `lista pastas do upstream como folder:<id>` (pasta `glass` com `theme.json` `{id:'glass',name:'Glass',css:'t.css'}`)
  - `lista .css soltos como file:<arquivo> com nome do @name`
  - `usa o nome do arquivo quando não há @name`
  - `ignora .css acima de 2 MB`
  - `ignora symlink que aponta para fora da pasta de temas`
  - `lista temas por link só quando há cache`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): fontes de temas"`

---

### Task 4: Temas por link

**Files:**
- Create: `app/teamsty/main/themes/remote.js`
- Test: `tests/unit/teamstyThemeRemote.test.js`

**Interfaces:**
- Produces `createRemoteThemes({ store, cacheDir, fetch })`, com:
  - `urlId(url) -> 'url:<12 hex>'`
  - `add(url) -> Promise<{ id }>`: valida, baixa, grava o cache e acrescenta em `themes.urls` (sem duplicar).
  - `refresh(id) -> Promise<void>`
  - `remove(id) -> void`: tira de `urls` e de `enabled` e apaga o cache.
  - Os erros são `Error` com `code` em `'invalid-url' | 'http-error' | 'too-large' | 'not-css' | 'network'`.
- `fetch` é injetado (em produção, `net.fetch` do Electron), com assinatura de `fetch` padrão. Usar `redirect: 'manual'` e seguir até 3 redirecionamentos, só para `https:`.
- O `store` é `{ get(key, default), set(key, value) }`, o mesmo formato do `electron-store`.

Regras para considerar a resposta CSS:
- Status 200.
- `content-type` ausente, `text/css` ou `text/plain`.
- O corpo não começa (depois de espaços) com `<`.

- [ ] **Step 1: Testes** (fetch falso):
  - `add grava o cache e registra a url`
  - `add do mesmo link não duplica`
  - `recusa http:` → `code === 'invalid-url'`
  - `recusa 404` → `'http-error'`
  - `recusa resposta HTML` → `'not-css'`
  - `recusa corpo acima de 2 MB` → `'too-large'`
  - `recusa redirecionamento para http:` → `'invalid-url'`
  - `falha de rede vira network`
  - `refresh com erro mantém o cache anterior` (conteúdo antigo continua no arquivo)
  - `remove apaga cache, urls e enabled`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): temas por link"`

---

### Task 5: Injeção de CSS nos frames

**Files:**
- Create: `app/teamsty/main/themes/injector.js`
- Modify: `app/teamsty/main/hooks.js` (`teamstyFrameFinishLoad` passa a tratar o frame principal também), `app/teamsty/main/frames.js`
- Modify: `app/mainAppWindow/index.js`: o gancho `frames` sobe para **antes** do `if (isMainFrame) return;` do upstream e chama `teamstyFrameFinishLoad(isMainFrame, frameProcessId, frameRoutingId, { profileId: null })`
- Test: `tests/unit/teamstyThemeInjector.test.js`, `tests/unit/teamstySeams.test.js` (ajustar)

**Interfaces:**
- Produces `createInjector()`, com:
  - `attachFrame(webFrame, { isMainFrame })`: registra o `webContents` do frame (via `webContents.fromFrame` injetável) e aplica o CSS atual.
  - `setCss(cssText: string)`: guarda o CSS e reaplica em todos os webContents registrados, no frame principal e em todos os `mainFrame.framesInSubtree`.
  - `size() -> number`: número de webContents vivos, para testes.
- `frames.onFrameLoaded(webFrame, { isMainFrame, profileId })` chama `themeService.injector.attachFrame`.

Regras:
- **Frame principal:** `webContents.insertCSS(css)`, guardando a chave. Ao reaplicar, faz `removeInsertedCSS(chaveAnterior)` antes. No evento `did-finish-load` do webContents, a chave é esquecida (a página nova não tem o CSS) e o CSS é reaplicado.
- **Subframes:** `webFrame.executeJavaScript(script)`. O script faz upsert de `<style id="teamsty-themes">` com `textContent = <JSON.stringify(css)>`, ou o remove se o CSS for vazio. Erros de `executeJavaScript` são engolidos com `console.debug`, como o upstream faz.
- **Limpeza:** no `destroyed` do webContents, ele sai do registro.

- [ ] **Step 1: Testes** (webContents e frames falsos que registram as chamadas):
  - `aplica no frame principal com insertCSS`
  - `reaplicar remove a chave anterior antes de inserir`
  - `aplica em subframes com style#teamsty-themes`
  - `CSS com crase, </style> e ${} vira string JSON no script` (o script contém `JSON.stringify(css)` e não contém o CSS cru)
  - `CSS vazio remove o style dos subframes e o CSS do principal`
  - `did-finish-load reaplica sem duplicar` (após o evento, só uma chave ativa)
  - `webContents destruído sai do registro`
  - `erro de executeJavaScript não propaga`
  - hooks: `teamstyFrameFinishLoad repassa frames principais` (`isMainFrame: true` chega a `frames.onFrameLoaded`)
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar e mover o gancho `frames`
- [ ] **Step 4:** `npm run test:unit && npm run teamsty:check` → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): injeção de CSS em todos os frames e perfis"`

---

### Task 6: Estado e serviço de temas

**Files:**
- Create: `app/teamsty/main/themes/state.js`, `app/teamsty/main/themes/index.js`
- Modify: `app/teamsty/main/index.js` (cria o serviço no `init`), `app/teamsty/main/frames.js`
- Test: `tests/unit/teamstyThemeState.test.js`, `tests/unit/teamstyThemeService.test.js`

**Interfaces:**
- `createThemeState(store)`:
  - `enabled() -> string[]`
  - `setEnabled(id, on)`: ligar acrescenta no fim; desligar remove.
  - `move(id, toIndex)`
- `createThemeService({ store, userData, configPath, fetch, injector, watch = fs.watch })` →
  - `list() -> (Theme & { enabled: boolean })[]`: ligados primeiro, na ordem, e depois os desligados na ordem de `listThemes`.
  - `setEnabled(id, on)`, `move(id, toIndex)`
  - `addUrl(url)`, `refreshUrl(id)`, `removeUrl(id)`
  - `importFile(srcPath)`: copia um `.css` para `themesDir`, recusando acima de 2 MB ou com nome repetido (nesse caso sufixa `-1`, `-2`…).
  - `getQuickCss() -> string`, `setQuickCss(text)`: recusa acima de 2 MB.
  - `paths() -> { themesDir, quickCssPath }`
  - `on('changed', fn)`
  - `close()`
- **Composição:** a cada mudança, monta `css = [cada tema ligado e existente, em ordem] + quickcss`, separados por `\n/* teamsty: <id> */\n`, e chama `injector.setCss(css)`. Ids ligados sem tema correspondente são ignorados, mas não apagados de `enabled`.
- **Observação de arquivos:** `watch(themesDir)` e `watch(quickCssPath)`, com debounce de 200 ms → recompõe e emite `changed`. Cria `themesDir` e `quickcss.css` vazios se não existirem.
- **`main/index.js`:** `init({ app, ipcMain, config })` cria o store com `new Store({ name: "teamsty" })` e o serviço com `userData = app.getPath("userData")`, `configPath = userData` e `fetch = net.fetch`. Também registra o IPC (Task 8). O serviço fica acessível por `require("./themes").getThemeService()`, que `frames.js` usa.

- [ ] **Step 1: Testes** (store em memória, injector falso, diretórios temporários e `watch` real):
  - state: `ligar acrescenta no fim`, `desligar remove`, `move reordena`, `move de id desligado não faz nada`
  - service:
    - `list mostra ligados primeiro, na ordem`
    - `compõe na ordem ligados + quickcss`
    - `tema ligado apagado do disco some do CSS e da lista, mas continua em enabled` (Review Focus 1)
    - `editar um .css ligado reaplica em até 1 s`
    - `setQuickCss reaplica`
    - `importFile copia e não sobrescreve`
    - `recusa QuickCSS acima de 2 MB`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** `npm run test:unit` → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): serviço de temas com recarga ao vivo"`

---

### Task 7: Versão do upstream para a tela "Sobre"

**Files:**
- Create: `scripts/teamsty-build-info.mjs`, `app/teamsty/main/buildInfo.js`, `app/teamsty/.gitignore` (conteúdo: `build-info.json`)
- Modify: `.github/workflows/teamsty-release.yml` (rodar `node scripts/teamsty-build-info.mjs` antes do build), `package.json` (script `teamsty:build-info`, sem mexer nas chaves do gancho `branding`)
- Test: `tests/unit/teamstyBuildInfo.test.js`

**Interfaces:**
- `scripts/teamsty-build-info.mjs` grava `app/teamsty/build-info.json` = `{ upstreamVersion }`, usando `upstreamVersion()` da fase 0.
- `getAbout({ appVersion, readFile = fs.readFileSync }) -> { version, upstreamVersion, repository }`. Se o arquivo não existe, `upstreamVersion = null` (a interface mostra "desconhecida"). `repository` vem de `identity.repository`.

- [ ] **Step 1: Testes:** `getAbout lê build-info.json` e `getAbout sem build-info devolve upstreamVersion null`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): versão do upstream de base no build"`

---

### Task 8: Janela do Teamsty e IPC

**Files:**
- Create: `app/teamsty/main/window.js`, `app/teamsty/main/ipc.js`, `app/teamsty/settings-ui/{index.html,app.js,style.css,preload.js}`
- Modify: `app/teamsty/main/hooks.js` (`teamstyOpenWindow(parentWindow)`)
- Test: `tests/unit/teamstyIpc.test.js`, `tests/unit/teamstyWindow.test.js`

**Interfaces:**
- `registerIpc({ ipcMain, service, about, shell, dialog, getWindow })`. Handlers, todos `ipcMain.handle`:

  | Canal | Chama |
  |---|---|
  | `teamsty:themes:list` | `service.list()` |
  | `teamsty:themes:set-enabled` | `(id, on)` |
  | `teamsty:themes:move` | `(id, toIndex)` |
  | `teamsty:themes:add-url` | `(url)` → `{ ok: true }` ou `{ ok: false, code }` |
  | `teamsty:themes:refresh-url` | `(id)` → mesmo formato |
  | `teamsty:themes:remove-url` | `(id)` |
  | `teamsty:themes:import-file` | abre `dialog.showOpenDialog` filtrando `.css` e chama `importFile` |
  | `teamsty:themes:open-folder` | `shell.openPath(themesDir)` |
  | `teamsty:quickcss:get` / `teamsty:quickcss:set` | `getQuickCss()` / `setQuickCss(text)` |
  | `teamsty:about` | `getAbout()` |

  Também valida os argumentos: `id` e `url` são strings, `on` é boolean, `toIndex` é inteiro ≥ 0, `text` é string. Argumento inválido gera um erro sem efeito no serviço. No `service.on('changed')`, envia `teamsty:themes:changed` para a janela, se aberta.
- `openTeamstyWindow(parent)`, instância única:
  - `BrowserWindow` 860×640, redimensionável, `autoHideMenuBar`, `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `preload: settings-ui/preload.js`.
  - Carrega `settings-ui/index.html` (com `loadFile`).
  - Abrir de novo só foca a existente.
  - O `closed` do `parent` fecha a janela.
  - `setWindowOpenHandler` → `deny`. `will-navigate` → `preventDefault` (links externos abrem com `shell.openExternal`, só se forem `https:`).
- `preload.js` expõe `window.teamsty` via `contextBridge`, com:
  - `themes`: `list`, `setEnabled`, `move`, `addUrl`, `refreshUrl`, `removeUrl`, `importFile`, `openFolder`, `onChanged`
  - `quickCss`: `get`, `set`
  - `about()`

  Cada função é um `ipcRenderer.invoke`/`on` com o canal da tabela.
- **Interface** (`index.html` com CSP `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:`):
  - **Abas:** "Temas" e "Sobre".
  - **Temas:**
    - lista com interruptor, nome, autor, selo da fonte (Embutido, Pasta, Arquivo, Link) e botões ↑/↓ para os ligados;
    - botões "Adicionar link", "Importar arquivo…" e "Abrir pasta de temas";
    - em itens de link, "Atualizar" e "Remover";
    - aviso fixo: "Temas por link podem carregar imagens e fontes de outros sites."
  - **QuickCSS:** `<textarea>` monoespaçado que aplica 500 ms depois da última digitação, com indicador "salvo".
  - **Sobre:** versão do Teamsty, "Baseado no teams-for-linux X" (ou "desconhecida") e link do repositório.
  - **Cores:** tema claro/escuro via `prefers-color-scheme`.
  - **Erros de link** em mensagem legível:
    - `invalid-url`: "Use um link https://"
    - `http-error`: "O servidor respondeu com erro"
    - `not-css`: "O link não parece ser um arquivo CSS"
    - `too-large`: "O tema passa de 2 MB"
    - `network`: "Não foi possível baixar"

- [ ] **Step 1: Testes**
  - ipc (ipcMain, service e dialog falsos):
    - `registra todos os canais da tabela`
    - `set-enabled repassa (id, on)`
    - `set-enabled com on não booleano lança e não chama o serviço`
    - `add-url devolve { ok:false, code } quando o serviço falha com código`
    - `import-file cancelado não chama importFile`
    - `changed é enviado à janela aberta`
  - janela (`BrowserWindow` falso injetado):
    - `segunda abertura só foca`
    - `fechar o pai fecha a janela`
    - `webPreferences isoladas`
    - `navegação bloqueada`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar o processo principal e depois a interface
- [ ] **Step 4:** `npm run lint && npm run test:unit` → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): janela do Teamsty com temas e QuickCSS"`

---

### Task 9: Item "Teamsty…" no menu e na bandeja

**Files:**
- Modify: `app/menus/appMenu.js`: gancho `menu`, logo depois de "Return to Teams": `{ label: "Teamsty…", accelerator: "CmdOrCtrl+Shift+,", click: () => require("../teamsty/main/hooks").teamstyOpenWindow(Menus.window) }`
- Modify: `scripts/teamsty-hooks.json` (`menu`, `ipc-sender`)
- Test: `tests/unit/teamstySeams.test.js`

- [ ] **Step 1: Teste** `appMenu tem o item Teamsty… que abre a janela`: montar com o mesmo stub de `Menus` usado em `tests/unit/themeSelectionFlow.test.js`, ou um mínimo com `configGroup.startupConfig`. Achar o item pelo label e chamar `click()` com `hooks.teamstyOpenWindow` mockado → chamado com `Menus.window`.
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Aplicar o gancho
- [ ] **Step 4:** `npm run test:unit && npm run teamsty:check` → PASS
- [ ] **Step 5:** `git commit -m "feat(teamsty): item Teamsty… no menu e na bandeja"`

---

### Task 10: Verificação manual e entrega

- [ ] **Step 1:** Criar `<userData>/themes/teste.css` com `/** @name Teste */ body::after { content: ""; position: fixed; inset: 0; border: 6px solid #ff6f91; pointer-events: none; z-index: 2147483647; }` (um `outline` no `body` fica escondido sob as camadas do Teams). Abrir o app com `NODE_OPTIONS=--use-system-ca npm run pack && ./dist/linux-unpacked/teamsty --no-sandbox`, com o log **fora** do repositório.
- [ ] **Step 2:** Com o usuário olhando:
  - abrir **Teamsty…** pelo menu e depois pelo atalho;
  - ligar "Teste" → a borda aparece sem reiniciar;
  - editar o arquivo → muda ao salvar;
  - QuickCSS `* { font-family: monospace !important; }` → aplica;
  - desligar → some;
  - "Sobre" mostra 0.1.0 e "desconhecida" (sem build-info local).
- [ ] **Step 3:** Revisão final da branch (fresh reviewer), correções, PR `teamsty/fase1` → `main` com merge commit, CI verde.
- [ ] **Step 4:** Perguntar ao usuário se quer lançar a `v0.1.0` agora. Se sim:
  - adicionar a entrada do appdata;
  - `git tag v0.1.0 && git push origin v0.1.0`;
  - acompanhar o **Teamsty release**.

## Fora desta fase

- O botão discreto dentro da barra do Teams (spec §9) entra na fase 2, junto com o código de página.
- As seções "Plugins" e "Desenvolvedor" chegam com as fases 2 e 4.
- A opção "abrir links `msteams://` no Teamsty" (spec §5.2) entra na fase 2, junto com as configurações gerais.
