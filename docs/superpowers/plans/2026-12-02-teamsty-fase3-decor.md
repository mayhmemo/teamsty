# Teamsty fase 3: plugin Decor — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Portar a extensão `teams-decor` 0.2.4 para um plugin oficial do Teamsty. Quem usa a extensão e quem usa o Teamsty vê as decorações uns dos outros, e o backup da chave da extensão importa no Teamsty.

**Architecture:**
- O `lib/` da extensão é copiado sem edição por `scripts/sync-decor-lib.mjs`. Os módulos são UMD e só usam Web Crypto, `TextEncoder` e `btoa`/`atob`, que existem no Node do Electron 45 e no preload. Por isso não precisam de ajuste no `teams-decor`.
- O `background.js` vira `native.js`, com a chave por perfil em `profileSecrets`, o cache de imagens em disco e os caches de consulta em memória.
- O `content.js` vira `page.js`.
- O `popup` e as `options` viram `panel.html`. O painel aparece na janela do Teamsty, num iframe `sandbox` que só fala com a janela por `postMessage`. A janela repassa as mensagens ao processo principal presas ao id do plugin.

**Tech Stack:** Electron 45, CommonJS, `node:test`, Web Crypto (`globalThis.crypto.subtle`).

**Spec:** `docs/superpowers/specs/2026-12-02-teamsty-design.md`. Interessam a §7.1 (`panel`), §7.3, §7.4 (painel), §7.5 (perfis), §10 (Decor) e a fase 3 da §13. Fase anterior: `docs/superpowers/plans/2026-12-02-teamsty-fase2-plugins.md`. Extensão de origem: `/home/isaacferrreira/Code/Home/teams-decor` (commit `aa591d4`, `extension/manifest.json` 0.2.4).

## Global Constraints

- Compatível com a extensão 0.2.4. Mantém sem mudança:
  - o payload `teams-decor:v1|<action>|<userHash>|<decorationId>|<ts>`;
  - `userHash = sha256("teams-decor:v1:" + guid minúsculo)` em hex;
  - o prefixo de 4 caracteres hex e no máximo 50 prefixos por requisição;
  - as rotas `GET /health` (`service === "teams-decor"`), `GET /catalog`, `GET /decorations?p=a,b`, `PUT /decoration` (`{userHash, decorationId, ts, sig, pubKey}`) e `DELETE /decoration` (`{userHash, ts, sig}`);
  - o formato do backup (`teams-decor-key` v1, PBKDF2-SHA-256 600 000 + AES-GCM-256) e o nome do arquivo `teams-decor-chave.json`.
- O GUID em texto puro nunca sai da máquina. Ao servidor só vão o hash e o prefixo.
- Limites e prazos iguais aos da extensão:
  - TTL dos prefixos: 4 min;
  - catálogo do servidor: TTL de 5 min, atualização forçada no máximo 1 vez/min, até 200 itens;
  - imagens: até 1 900 000 bytes;
  - cache de imagens: 150 MB / 300 entradas, LRU;
  - página: debounce de 100 ms na consulta e reconsulta a cada 5 min (checada a cada 1 min).
- Textos ao usuário em português, iguais aos da extensão. Onde a extensão fala em "Opções", "popup" ou "aba", o texto vira "painel do Decor" / "Teams".
- Logs sem PII: só nome/código de erro. Nada de GUID, hash, URL ou caminho.
- Arquivos em `app/teamsty/page/` e o `page.js` de plugins começam com `"use strict"`. Nada em `window`, e opções lidas com `own()` (fase 2, C1).
- O servidor padrão é vazio: o usuário configura no painel. O endereço é global (igual em todos os perfis).
- Chave, backup, código do usuário e decoração própria são **por perfil**.
- Ganchos novos ou alterados só entre `// TEAMSTY-HOOK` … `// TEAMSTY-HOOK-END`, registrados em `scripts/teamsty-hooks.json`.
- Nada em `app/teamsty/plugins/decor/lib/` nem em `decorations/` é editado à mão (só pelo script).

## Review Focus

1. **Servidor fora do ar, lento ou com respostas sem sentido** (HTML, JSON sem os campos, 500). A página não mostra decoração nem lança, e o Teams segue normal. O painel mostra a mensagem da extensão (`Não foi possível conectar a …`). (Tasks 5 e 6)
2. **Perfil sem o Teams aberto no painel** (não há GUID conhecido). "Escolher" e "Remover" respondem "Abra o Teams neste perfil para escolher sua decoração." sem efeito. Chave, backup e servidor continuam funcionando. (Tasks 6 e 8)
3. **Importar backup errado:**
   - senha errada → "Senha incorreta ou arquivo corrompido.";
   - arquivo de outro formato ou com mais de 10 000 bytes → "Arquivo inválido: não é um backup do Teams Decor.".
   Em todos os casos a chave atual continua a mesma. (Tasks 6 e 8)
4. **Servidor hostil:**
   - itens fora do formato saem do catálogo (`sanitizeServerCatalog`);
   - bytes que não são imagem ou com mais de 1,9 MB são recusados;
   - o cache em disco nunca passa dos limites;
   - o id da decoração não vira caminho de arquivo.
   (Tasks 5 e 6)
5. **O iframe do painel tenta sair da caixa:**
   - navegar para fora da pasta do plugin é bloqueado;
   - mensagens de outra janela são ignoradas;
   - o painel não chama métodos de outro plugin;
   - a página do Teams não chama métodos só do painel (`caller.source !== "panel"` → recusado).
   (Tasks 2, 3 e 6)

---

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `scripts/sync-decor-lib.mjs` | Copia `extension/lib/*.js` e `extension/decorations/*` do `teams-decor` e grava `SOURCE.json` |
| `app/teamsty/plugins/decor/SOURCE.json` | Commit, versão e sha256 de cada arquivo copiado |
| `app/teamsty/plugins/decor/lib/`, `decorations/` | Cópias (não editar) |
| `app/teamsty/plugins/decor/plugin.json` | Manifesto |
| `app/teamsty/plugins/decor/native/keys.js` | Par de chaves por perfil em `profileSecrets`, impressão digital |
| `app/teamsty/plugins/decor/native/imageCache.js` | Cache de imagens em disco (LRU) |
| `app/teamsty/plugins/decor/native/server.js` | Endereço, requisições, prefixos, catálogo, imagens do servidor |
| `app/teamsty/plugins/decor/native.js` | `start(ctx)`: expõe os métodos (porte de `handlers`) |
| `app/teamsty/plugins/decor/page.js` + `style.css` | Porte de `content.js` e `content.css` |
| `app/teamsty/plugins/decor/panel.html`, `panel.css`, `panel.js`, `panel-bridge.js`, `panel-model.js` | Painel (popup + opções) |
| `app/teamsty/main/plugins/manifest.js` | Campo `panel` |
| `app/teamsty/main/plugins/manager.js` | Erros para o usuário (`code: "user"`), `caller.source`, chamadas do painel |
| `app/teamsty/main/pages.js` | `liveProfiles()` |
| `app/teamsty/main/ipc.js` | Canais do painel |
| `app/teamsty/main/pageIpc.js`, `app/teamsty/page/context.js` | Repassam a mensagem de `code: "user"` |
| `app/teamsty/page/observer.js` | `observe(selector, fn, { attributes })` |
| `app/teamsty/settings-ui/*` | Botão "Abrir painel", vista do painel, repasse de mensagens, CSP |
| `app/teamsty/main/window.js` | Bloqueia navegação de iframes para fora dos painéis |
| `app/index.js` (gancho `main-init`) | Passa também `profiles: profilesManager` |

---

### Task 1: `sync-decor-lib` e a cópia inicial

**Files:**
- Create: `scripts/sync-decor-lib.mjs`, `app/teamsty/plugins/decor/SOURCE.json`, `app/teamsty/plugins/decor/lib/*.js`, `app/teamsty/plugins/decor/decorations/*`
- Modify: `package.json` (scripts `teamsty:sync-decor` e `teamsty:check-decor`), `eslint.config.mjs` (ignorar `app/teamsty/plugins/decor/lib/**`)
- Test: `tests/unit/teamstyDecorSync.test.js`

**Interfaces:**
- Produces:
  - `node scripts/sync-decor-lib.mjs [--from <dir>] [--to <dir>]`. O padrão de `--from` é `../teams-decor`, e o de `--to` é `app/teamsty/plugins/decor`.
  - `node scripts/sync-decor-lib.mjs --check [--to <dir>]` sai com 0 se os arquivos batem com o `SOURCE.json`, e com 1 listando os que diferem.
  - `SOURCE.json` = `{ "repo": "teams-decor", "commit": "<sha completo>", "version": "<manifest.version>", "files": { "lib/ids.js": "<sha256 hex>", "decorations/catalog.json": "…" } }`.
- Copia todos os `extension/lib/*.js` e todos os arquivos de `extension/decorations/`. Antes, apaga `lib/` e `decorations/` no destino, para que arquivos removidos na origem sumam.
- Recusa (código 1, mensagem em português) se `git -C <from> status --porcelain -- extension` não vier vazio: a cópia precisa corresponder a um commit.

- [ ] **Step 1: Testes**
  - `'copia lib e decorations e grava o commit'`: cria um repositório git temporário com `extension/manifest.json` (`version: "9.9.9"`), `extension/lib/a.js`, `extension/decorations/x.svg` e um commit. Roda o script com `--from`/`--to` temporários. Espera:
    - os dois arquivos copiados;
    - `SOURCE.json.commit` igual a `git rev-parse HEAD`;
    - `version === "9.9.9"`;
    - os sha256 conferem.
  - `'recusa origem com mudança não commitada'`: altera `extension/lib/a.js` sem commitar. Espera código ≠ 0 e o destino intacto.
  - `'--check acusa arquivo editado à mão'`: depois da cópia, edita `lib/a.js` no destino. Espera `--check` com código 1 e `lib/a.js` na saída.
  - `'a cópia do Decor no repositório confere com o SOURCE.json'`: roda `--check` no destino real.
- [ ] **Step 2:** `node --test tests/unit/teamstyDecorSync.test.js` → FAIL (script não existe).
- [ ] **Step 3:** Implementar o script com `node:child_process` (`execFileSync("git", …)`), `node:crypto` e `node:fs`. Não usa dependências.
- [ ] **Step 4:** Rodar `npm run teamsty:sync-decor` (origem real, commit `aa591d4`). Se `extension/` estiver suja, parar e perguntar ao usuário. Conferir que vieram 9 arquivos de `lib/` e 6 de `decorations/`.
- [ ] **Step 5:** Teste → PASS. `npm run lint` ok.
- [ ] **Step 6:** Commit `feat(teamsty): sync-decor-lib e cópia do lib do teams-decor`.

### Task 2: Runtime: painel, erros ao usuário, origem da chamada e perfis

**Files:**
- Modify:
  - `app/teamsty/main/plugins/manifest.js`
  - `app/teamsty/main/plugins/manager.js`
  - `app/teamsty/main/pages.js`
  - `app/teamsty/main/ipc.js`
  - `app/teamsty/main/pageIpc.js`
  - `app/teamsty/page/context.js`
  - `app/teamsty/main/index.js`
  - `app/teamsty/main/hooks.js`
  - `app/index.js` (gancho `main-init`)
- Test: `tests/unit/teamstyPluginManifest.test.js`, `teamstyPluginManager.test.js`, `teamstyPages.test.js`, `teamstyIpc.test.js`, `teamstyPageContext.test.js`

**Interfaces:**
- Produces:
  - **Manifesto:** `manifest.panel` é o caminho real de um `.html` dentro da pasta do plugin, ou `null`. Fora da pasta → `arquivo fora do plugin: panel`. Outra extensão → `plugin.json ausente ou inválido`.
  - **`list()`:** ganha `hasPanel: boolean` e `panelUrl: string|null` (`pathToFileURL(manifest.panel).href`).
  - **Erro para o usuário:** um método exposto que lança erro com `code === "user"` e `message` string resulta em `fail("user", message)`. Esse é o único caso em que a mensagem passa adiante. O log continua só com nome/código. Os demais erros continuam virando `plugin-error`.
  - **`manager.call(id, method, args, { profileKey, source })`:** `source` é `"page"` (padrão) ou `"panel"`. O método recebe `call.caller = { profileId, source }`.
  - **`pageIpc`:** `teamsty:page:call` devolve `{ ok:false, code:"user", message }` quando `code === "user"`.
  - **`context.js`:** `native.call` rejeita com `Error(message)` e `code: "user"` nesse caso.
  - **`pages.liveProfiles()`** → `[{ key, profileId }]`: um item por perfil com página viva, sem repetir chave. `profileId` é `null` na janela raiz.
  - **`registerPluginIpc`**, novos canais só para a janela do app:
    - `teamsty:plugins:panel-profiles` (`pluginId`) → `[{ key, name }]`. O `name` vem de `profiles.list()` pelo id. Sem registro, ou na raiz, o nome é `"Conta principal"`.
    - `teamsty:plugins:panel-call` (`pluginId`, `profileKey`, `method`, `args`) → `{ ok, value }` / `{ ok:false, code, message? }`. Recusa com `code: "invalid"` se o plugin não tem painel, ou se `profileKey` não está em `liveProfiles()` e não é `"default"`.
    - `teamsty:plugins:save-file` (`defaultName`, `text`) → abre `dialog.showSaveDialog` (filtro JSON) e grava. Devolve `{ ok:true, saved:boolean }`.
    - `teamsty:plugins:copy-text` (`text`) → `clipboard.writeText`. Recusa texto acima de 100 000 caracteres.
  - **Gancho `main-init`:** passa `{ app, ipcMain, config, profiles: profilesManager }`. O `init` repassa `profiles` ao `registerPluginIpc`.

- [ ] **Step 1: Testes**
  - manifest:
    - `'panel dentro da pasta vira caminho real'`;
    - `'panel fora da pasta ou não .html é recusado'`.
  - manager:
    - `'erro com code user passa a mensagem'`;
    - `'erro comum continua plugin-error sem mensagem'`;
    - `'caller.source chega ao método'` (padrão `"page"`, e `"panel"` quando pedido);
    - `'list traz hasPanel e panelUrl'`.
  - pages: `'liveProfiles lista uma vez por perfil e esquece páginas destruídas'`.
  - ipc:
    - `'panel-profiles nomeia pelos perfis do upstream e chama a raiz de Conta principal'`;
    - `'panel-call usa source panel e o perfil pedido'`;
    - `'panel-call recusa plugin sem painel e perfil desconhecido'`;
    - `'copy-text recusa texto enorme'`.
  - pageIpc: `'call devolve message para code user'`.
  - context: `'native.call rejeita com a mensagem do usuário'`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. Em `app/index.js`, só os argumentos do gancho mudam (dentro dos marcadores). `profilesManager` já existe nesse ponto.
- [ ] **Step 4:** `npm run test:unit`, `npm run lint`, `npm run teamsty:check` → verdes.
- [ ] **Step 5:** Commit `feat(teamsty): painel de plugin, erros para o usuário e perfis`.

### Task 3: Painel na janela do Teamsty

**Files:**
- Modify:
  - `app/teamsty/settings-ui/index.html` (CSP: acrescentar `frame-src file:`)
  - `app/teamsty/settings-ui/app.js`
  - `app/teamsty/settings-ui/style.css`
  - `app/teamsty/settings-ui/preload.js`
  - `app/teamsty/main/window.js`
- Create: `app/teamsty/settings-ui/panelHost.js` (lógica pura de repasse, testável)
- Test: `tests/unit/teamstyPanelHost.test.js`, `tests/unit/teamstyWindow.test.js`

**Interfaces:**
- Consumes: os canais da Task 2 via `window.teamsty.plugins.{panelProfiles, panelCall, saveFile, copyText}`, que entram no preload.
- **Protocolo do painel:** mensagens com o campo `teamstyPanel: 1`.
  - **Iframe → janela:**
    - `{ teamstyPanel:1, id:<número>, op:"profiles" }`
    - `{ …, op:"call", profile:<key>, method, args:[] }`
    - `{ …, op:"saveFile", name, text }`
    - `{ …, op:"copy", text }`
  - **Janela → iframe:** `{ teamstyPanel:1, id, ok:true, value }` ou `{ teamstyPanel:1, id, ok:false, code, message? }`.
- `createPanelHost({ pluginId, frameWindow, api, post })` devolve `{ onMessage(event) }`. Comportamento:
  - ignora eventos cujo `event.source !== frameWindow` ou sem `teamstyPanel === 1`;
  - `op` desconhecido → `{ ok:false, code:"invalid" }`;
  - só chama a API com o `pluginId` fixado na criação;
  - responde via `post(message)`, que faz `frameWindow.postMessage(message, "*")`.
- **UI:**
  - Na lista de plugins, o botão "Abrir painel" aparece em plugin com `hasPanel`, ligado e sem erro.
  - Ele abre uma vista na aba Plugins, com "← Voltar", o nome do plugin e `<iframe sandbox="allow-scripts allow-forms" src=panelUrl>`. O iframe ocupa a altura disponível.
  - "Voltar" remove o iframe e o listener.
  - Se o plugin for desligado, a vista fecha.
- **`window.js`:**
  - `will-frame-navigate` bloqueia qualquer navegação de iframe (não do quadro principal) cuja URL não seja `file:` dentro da pasta `app/teamsty/plugins`;
  - `setWindowOpenHandler` continua negando.

- [ ] **Step 1: Testes**
  - panelHost:
    - `'ignora mensagem de outra janela'`;
    - `'call usa o pluginId fixo e devolve o valor'`;
    - `'erro com message chega ao iframe'`;
    - `'op desconhecido responde invalid'`.
  - window: `'iframe não navega para fora da pasta de plugins'` (`event.preventDefault` chamado para `https://exemplo.com` e não chamado para um `file:` dentro de `plugins/`).
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. O `panelHost.js` é carregado pelo `index.html` antes do `app.js` e não usa `innerHTML` com dados.
- [ ] **Step 4:** Suíte, lint e check → verdes.
- [ ] **Step 5:** Commit `feat(teamsty): painel de plugin na janela do Teamsty`.

### Task 4: Observar mudança de atributo

**Files:**
- Modify: `app/teamsty/page/observer.js`, `app/teamsty/page/context.js`, `tests/unit/teamstyFakeDom.js` (registros de mutação de atributo, `closest`, `children`, `parentElement`, `isConnected` e `classList` onde faltarem)
- Test: `tests/unit/teamstyPageContext.test.js`

**Interfaces:**
- Produces: `observer.observe(selector, fn, { attributes: ["src"] })` e `ctx.observe(selector, fn, { attributes })`. Comportamento:
  - `fn` roda uma vez para cada elemento que aparece, como antes;
  - roda de novo quando um atributo listado muda no próprio elemento ou num descendente: o alvo da mutação sobe por `closest(selector)`;
  - o `MutationObserver` compartilhado observa `attributes` com `attributeFilter` igual à união das listas de todas as inscrições ativas;
  - sem inscrições com atributos, ele não observa atributos.
  As opções são lidas com `own()`.

- [ ] **Step 1: Testes**
  - `'mudança de src num img dentro do avatar chama fn de novo com o avatar'`;
  - `'atributo fora da lista não chama'`;
  - `'sem inscrição com atributos, o observer não pede attributes'`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Suíte verde.
- [ ] **Step 5:** Commit `feat(teamsty): observe com atributos`.

### Task 5: Decor nativo: chave, servidor e caches

**Files:**
- Create:
  - `app/teamsty/plugins/decor/plugin.json`
  - `app/teamsty/plugins/decor/native/keys.js`
  - `app/teamsty/plugins/decor/native/imageCache.js`
  - `app/teamsty/plugins/decor/native/server.js`
- Test: `tests/unit/teamstyDecorNative.test.js` (com um servidor falso em memória, `fakeDecorServer(...)`, definido no próprio teste)

**Interfaces:**
- `plugin.json`:
  ```json
  {
    "id": "decor", "name": "Decor",
    "description": "Decorações em volta dos avatares, compatíveis com a extensão Teams Decor.",
    "version": "0.2.4", "authors": ["Teamsty"], "apiVersion": 1,
    "page": "page.js", "native": "native.js", "styles": ["style.css"],
    "assets": ["decorations"], "frames": "main", "panel": "panel.html"
  }
  ```
  `frames: "main"` é decisão registrada: na fase 2 vimos que todos os avatares do Teams V2 ficam no quadro principal.
- **`keys.js`**, usando `../lib/signing.js` e `../lib/backup.js`:
  - `createKeys(secrets)` devolve `{ get(), has(), replace(pair), fingerprint(publicKey) }`.
  - Guarda em `secrets.get/set("keyPair")` o JSON `{ privateJwk, publicJwk }`.
  - `get()` gera o par (`generateKeyPair(true)`) e o salva quando ainda não existe.
  - O par importado do JWK tem a privada **exportável** (`extractable: true`), como exige `exportBackup`.
  - A impressão digital é igual à da extensão: sha256 de `x + y` (JWK pública), 6 primeiros bytes em hex, em grupos de 4 separados por `-`.
- **`imageCache.js`:** `createImageCache(dir, { limits = DEFAULT_LIMITS, now = Date.now })` devolve `{ get(key) → dataUrl|null, put(key, dataUrl) }`.
  - Cada imagem fica em `<dir>/images/<sha256(key)>.txt`. O índice fica em `<dir>/images.json` = `{ [key]: { file, size, at } }`.
  - `get` atualiza `at`.
  - `put` aplica `pickEvictions` com `keep: key` e apaga os arquivos das vítimas.
  - Índice corrompido conta como vazio.
- **`server.js`:** `createServerApi({ fetch, storage, cache, now = Date.now })` devolve:
  - `getApiBase()` / `getServer()` / `setServer(input)`: guardado em `storage("apiBase")`. Mesmas regras e mensagens de `getServer`/`setServer`/`checkServer` da extensão. Limpa os caches em memória.
  - `request(base, path, init)` e `api(path, init)`, com as mensagens `NOT_CONFIGURED` (texto: `Servidor não configurado. Defina o endereço no painel do Decor.`) e `Não foi possível conectar a ${base}.`.
  - `lookup(prefixes)`: porte de `lookup` com cache em memória (TTL 4 min) e lotes de 50.
  - `invalidatePrefix(prefix)` e `clear()`.
  - `serverCatalog({ fresh })` e `findCatalogItem(id)`: `createCatalogCache` em memória, um por endereço, com `sanitizeServerCatalog` portado sem mudança.
  - `serverImage(item)`: porte de `serverImage`, usando `imageCache`.
- Todo erro destinado ao usuário é `Object.assign(new Error(texto), { code: "user" })`, por meio de um helper `userError(text)` em `server.js`, exportado.

- [ ] **Step 1: Testes**
  - `'hash do usuário é o da extensão'`: `lib/ids.hashUserId(guid)` é igual a `sha256("teams-decor:v1:"+guid)` calculado com `node:crypto`.
  - `'chave nasce uma vez por segredo e sobrevive a recriar'`.
  - `'perfis diferentes têm chaves diferentes'`.
  - `'backup da extensão importa e mantém a impressão digital'`: gera o par com `lib/signing.generateKeyPair(true)`, exporta com `lib/backup.exportBackup` (como a extensão faz), importa por `keys.replace(await importBackup(...))` e compara `fingerprint`.
  - `'assinatura confere com a chave pública enviada'`: `crypto.subtle.verify` sobre `buildPayload(...)`.
  - `'cache de imagens respeita limites e mantém a recém-gravada'` (limites pequenos no teste).
  - `'índice corrompido não quebra o cache'`.
  - `'lookup usa cache por 4 min e pede em lotes de 50'` (relógio falso; contar chamadas ao servidor falso).
  - `'catálogo hostil é saneado'` (itens inválidos, `..` na URL, mais de 200).
  - `'imagem que não é imagem ou grande demais é recusada'`.
  - `'setServer recusa servidor que não é teams-decor'` (mensagem da extensão).
  - `'servidor fora do ar vira mensagem de conexão'` (`fetch` rejeita).
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. Os módulos são carregados pela parte nativa com `require("../lib/<arquivo>.js")`. Os módulos do `lib/` exportam por `module.exports` quando há `module`.
- [ ] **Step 4:** Teste → PASS. Lint ok.
- [ ] **Step 5:** Commit `feat(teamsty): Decor nativo — chave, servidor e caches`.

### Task 6: Decor nativo: métodos expostos

**Files:**
- Create: `app/teamsty/plugins/decor/native.js`
- Test: `tests/unit/teamstyDecorNative.test.js` (mais casos, pelo `createPluginManager` real com o `pluginsDir` do repositório e `fetch` falso)

**Interfaces:**
- Consumes: Task 2 (`call.caller.source`, erros `code: "user"`) e Task 5.
- `start(ctx)` cria `server` com `ctx.storage` global, `ctx.fetch` e `createImageCache(ctx.cacheDir)`, mais um `Map` em memória de perfil → GUID. Expõe:
  - **Página e painel:**
    - `lookup(call, prefixes)` → `{ decorations }`;
    - `decorationImage(call, { id, knownUrl })` → `{ unchanged:true }` ou `{ url, dataUrl }`.
  - **Só página:** `me(call, guid)`, que guarda o GUID (validado por `GUID_RE`) do perfil de `call.caller.profileId` e grava `ownHash` em `call.profileStorage`. Chamado pelo painel, é recusado.
  - **Só painel** (`caller.source === "panel"`; vindo da página, lança `userError("Disponível só no painel.")`):
    - `builtinCatalog()` → `[{ id, name, dataUrl }]`, lido de `decorations/catalog.json` pela pasta do plugin (`__dirname`);
    - `serverCatalog({ fresh })`;
    - `getServer()`, `setServer({ apiBase })`;
    - `keyInfo()`, `exportKey({ passphrase })`, `importKey({ backup, passphrase })`;
    - `userCode()` → `{ code, live }`;
    - `getMine()`, `setDecoration({ decorationId })`, `removeDecoration()`.
  - Os métodos de chave e decoração usam `call.profileSecrets`, `call.profileStorage` e o GUID do perfil chamador. Sem GUID → `userError("Abra o Teams neste perfil para escolher sua decoração.")`.
  - 403 em PUT/DELETE vira o texto `KEY_MISMATCH` da extensão, com "em Opções" trocado por "no painel do Decor".
  - `importKey` recusa backup acima de 10 000 caracteres com a mensagem de arquivo inválido. Com senha errada, a chave anterior continua.
- Depois de `setServer`, `setDecoration`, `removeDecoration` e `importKey`: `ctx.emit("changed")`, que faz todas as páginas reconsultarem. Antes disso, o prefixo do usuário sai do cache.

- [ ] **Step 1: Testes**
  - `'escolher no painel assina e o servidor aceita'`: o servidor falso verifica a assinatura com o `pubKey` recebido e guarda.
  - `'a decoração de quem usa a extensão aparece no lookup'`: grava no servidor falso por um par gerado só com o `lib/`, simulando a extensão.
  - `'chave registrada por outra instalação dá a mensagem de chave diferente'` (o servidor falso responde 403).
  - `'perfil sem Teams aberto não escolhe decoração'`.
  - `'método do painel chamado pela página é recusado'` e `'me chamado pelo painel é recusado'`.
  - `'importar com senha errada mantém a chave'`.
  - `'setServer e setDecoration emitem changed'`.
  - `'perfis têm código do usuário e chave separados'`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Suíte verde.
- [ ] **Step 5:** Commit `feat(teamsty): Decor nativo — métodos`.

### Task 7: Decor na página

**Files:**
- Create: `app/teamsty/plugins/decor/page.js`, `app/teamsty/plugins/decor/style.css` (as regras de `content.css`, mesmas classes `teams-decor-host` e `teams-decor-overlay`)
- Test: `tests/unit/teamstyDecorPage.test.js`

**Interfaces:**
- Consumes:
  - `ctx.observe('.fui-Avatar', fn, { attributes: ["src"] })` (Task 4);
  - `ctx.observe('[data-tid="me-control-avatar"]', …)` → `ctx.native.call("me", guid)`;
  - `ctx.native.call("lookup" | "decorationImage")`, `ctx.native.on("changed")`;
  - `ctx.assetUrl("decorations/<file>")` para as decorações embutidas.
- É o porte de `content.js`, com as diferenças:
  - o catálogo embutido vem de `require("./decorations/catalog.json")`;
  - `extractUserId`, `hashUserId`, `prefixOf` e `createImageMemo` vêm de `require("./lib/…")`;
  - `guidForAvatar` não usa seletores `:scope`: percorre `host.children` para achar o `<img>` direto que não é overlay;
  - o batch por `requestAnimationFrame`, o debounce de 100 ms e a reconsulta a cada 5 min seguem como na extensão;
  - `stop()` remove todos os overlays e as classes `teams-decor-host`, limpa os timers e tira o listener de `visibilitychange`.
- Falha de `lookup` ou `decorationImage` (servidor fora) não lança e não desenha.

- [ ] **Step 1: Testes** (com o DOM falso e um `ctx` real via `createLoader`)
  - `'avatar com decoração embutida ganha overlay com data: URL'`;
  - `'avatar reciclado (src trocado) troca a decoração'`;
  - `'changed limpa e reconsulta'`;
  - `'me-control manda o GUID uma vez'`;
  - `'servidor fora do ar não desenha nem lança'`;
  - `'desligar remove overlays, classes e timers'`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. O arquivo começa com `"use strict"`, e a parte de página não deixa nada em `window`.
- [ ] **Step 4:** Suíte verde.
- [ ] **Step 5:** Commit `feat(teamsty): Decor na página`.

### Task 8: Painel do Decor

**Files:**
- Create:
  - `app/teamsty/plugins/decor/panel.html`, com CSP própria: `default-src 'none'; script-src 'self'; style-src 'self'; img-src data:`
  - `panel.css`
  - `panel-bridge.js`: cliente do protocolo da Task 3, `call(op, payload) → Promise`. Rejeita com `Error(message ?? "Erro desconhecido")` e `code`.
  - `panel-model.js`: funções puras
  - `panel.js`: o DOM, só com `createElement`/`textContent`
- Test: `tests/unit/teamstyDecorPanel.test.js` (bridge e model)

**Interfaces:**
- **Seções do painel:**
  1. Perfil: um seletor com `profiles`. Com um perfil só, aparece como texto "Identidade de: <nome>".
  2. Decoração: grades "Padrão" e "Deste servidor", com "Ver todas"/"Ver menos" via `lib/popup-list.visibleItems` (limite 5). Mais "Remover minha decoração" e o status.
  3. Chave: impressão digital; exportar (senha + repetir, `saveFile("teams-decor-chave.json", backup)`); importar (arquivo + senha + "substituir a atual" quando já há chave).
  4. Código do usuário: código em grupos de 8 e "Copiar código" (`copy`).
  5. Servidor: em uso, endereço, "Salvar e testar", "Restaurar padrão"/"Limpar". Aberto por padrão quando não há servidor.
- Textos e estados copiados do `popup.js`/`options.js`, trocando "aba"/"popup"/"Opções" por "Teams"/"painel".
- **`panel-model.js`:**
  - `buildSections(builtin, server)` → `[{ key, title, items }]`;
  - `formatUserCode(hash)` → grupos de 8 separados por espaço;
  - `profileLabel(profiles, key)`.

- [ ] **Step 1: Testes**
  - bridge:
    - `'call casa resposta pelo id'`;
    - `'resposta de erro vira Error com message e code'`;
    - `'mensagem sem teamstyPanel é ignorada'`.
  - model:
    - `'buildSections separa Padrão e Deste servidor'`;
    - `'formatUserCode agrupa de 8 em 8'`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Suíte, lint e check → verdes.
- [ ] **Step 5:** Commit `feat(teamsty): painel do Decor`.

### Task 9: Guia, verificação com o usuário e PR

**Files:**
- Modify: `docs/TEAMSTY.md`:
  - na seção Plugins: `panel` e o protocolo do painel, `code: "user"`, `caller.source`, `observe` com atributos;
  - nova seção "Decor": como atualizar a cópia (`npm run teamsty:sync-decor`), regra de não editar `lib/`, compatibilidade;
  - tabela de ganchos: `main-init` agora passa `profiles`.

- [ ] **Step 1:** Editar o guia. `npm run teamsty:check` → ok. Commit `docs(teamsty): Decor e painéis`.
- [ ] **Step 2:** Com o usuário, no app empacotado. Precisa do servidor `teams-decor` do usuário e da extensão instalada num navegador.
  - ligar o Decor e "Abrir painel": o perfil aparece com o nome;
  - configurar o servidor ("Salvar e testar");
  - importar o backup da chave da extensão: a impressão digital é igual à do navegador;
  - escolher uma decoração no Teamsty: aparece no avatar no Teams do Teamsty e, em até 5 min (ou ao recarregar), no Teams web com a extensão;
  - escolher outra na extensão: aparece no Teamsty;
  - decoração do servidor (não embutida) aparece;
  - num segundo perfil: outra identidade, e o código do usuário muda;
  - desligar o Decor: tudo some.
- [ ] **Step 3:** Revisão final da branch (revisor novo), correções, e PR `teamsty/fase3` → `main` com merge commit e CI verde, depois do OK do usuário.

## Fora desta fase

- Apagar dados de plugin de um perfil removido (pendência M4 da fase 2). Agora fica simples com `profiles` no `init`, mas não é preciso para o Decor.
- Parte de página em iframes (`frames: "all"` real).
- Plugins externos e Modo desenvolvedor: fase 4.
- Lançar a v0.1.0: só quando o usuário pedir.
