# Teamsty fase 3: plugin Decor sobre um núcleo compartilhado — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O Decor do Teamsty e a extensão `teams-decor` rodam o **mesmo código**. Quem usa uma vê as decorações de quem usa a outra, e o backup da chave da extensão importa no Teamsty.

**Architecture:** Primeiro, o `teams-decor` ganha um núcleo sem dependência de navegador, em `extension/lib/`:
- `service.js`: a lógica do `background.js`;
- `page-core.js`: a lógica do `content.js`.

As telas `popup` e `options` passam a falar com um objeto `TeamsDecorHost`, que um `host.js` de cada ambiente fornece. A extensão vira uma camada fina de adaptadores para o Chrome.

No Teamsty, o plugin `decor` tem três partes:
- a cópia desse núcleo e das telas, feita por `scripts/sync-decor-lib.mjs` e nunca editada à mão;
- adaptadores próprios: `native.js`, `page.js` e um `host.js`;
- as telas da extensão abertas como painel, num iframe `sandbox` da janela do Teamsty.

**Tech Stack:** Electron 45, CommonJS, `node:test`, Web Crypto. No `teams-decor`: `node --test test/*.test.mjs` e o worker em processo (`worker/src/handler.js` + `memory-store.js`) para testar contra o servidor real.

**Spec:** `docs/superpowers/specs/2026-12-02-teamsty-design.md`. Interessam a §7.1 (`panel`), §7.3, §7.4, §7.5, §10 e a fase 3 da §13. Esta versão do plano segue a decisão do usuário (2026-12-03) de compartilhar o código em vez de portar. Isso amplia o "código compartilhado" da §10 de `lib/` para o núcleo e as telas.

**Repositórios:**
- `teams-decor`: `/home/isaacferrreira/Code/Home/teams-decor`, branch `teamsty-core` a partir de `main` (`aa591d4`). O `worker/wrangler.toml` tem uma mudança não commitada do usuário: não tocar nem commitar.
- `teamsty`: branch `teamsty/fase3`.

## Global Constraints

- **Protocolo intocado.** Os mesmos de 0.2.4:
  - payload `teams-decor:v1|<action>|<userHash>|<decorationId>|<ts>`;
  - `userHash = sha256("teams-decor:v1:" + guid minúsculo)`;
  - prefixo de 4 hex, no máximo 50 por requisição;
  - as rotas `/health`, `/catalog`, `/decorations?p=`, `PUT|DELETE /decoration`;
  - o formato do backup e o nome `teams-decor-chave.json`.
- **A extensão continua igual para quem usa:** mesmos textos, telas, limites e armazenamento. A chave existente no IndexedDB continua valendo.
- **Limites:**
  - TTL dos prefixos: 4 min;
  - catálogo do servidor: TTL de 5 min, forçado no máximo 1×/min, até 200 itens;
  - imagens: até 1 900 000 bytes;
  - cache de imagens: 150 MB / 300 entradas, LRU;
  - página: debounce de 100 ms, reconsulta a cada 5 min (checada a cada 1 min).
- **O núcleo não toca em `chrome.*`, `indexedDB`, `fetch` global, `document` global nem relógio global:** tudo é injetado. Os módulos são UMD como os atuais: `module.exports` quando há `module`, senão `globalThis.TeamsDecor<Nome>`. Dependências entre módulos do `lib/` usam `require` quando existe, senão o global.
- **Erros para o usuário** são `Object.assign(new Error(texto), { code: "user" })`. A extensão mostra qualquer mensagem, como hoje. O Teamsty só repassa as de `code: "user"`.
- **Privacidade:** o GUID nunca sai da máquina. Os logs do Teamsty não têm GUID, hash, URL nem caminho.
- **Teamsty:**
  - a página só usa `"use strict"` e `own()`, e não põe nada em `window`;
  - ganchos só entre marcadores;
  - `app/teamsty/plugins/decor/` não tem arquivo editado à mão fora dos adaptadores listados.
- **Chave, backup, código do usuário e decoração própria são por perfil no Teamsty.** O endereço do servidor é global.

## Review Focus

1. **Extensão depois da refatoração:**
   - a chave antiga no IndexedDB é a mesma;
   - o servidor salvo continua;
   - o popup e as opções funcionam no Chrome e no Firefox (`npm run build` gera os dois zips).
   Coberto pela verificação manual da Task A4 e pelos testes do núcleo.
2. **Servidor fora do ar ou com respostas sem sentido:**
   - a página não desenha nem lança;
   - o painel mostra a mensagem da extensão.
   (Tasks A1, A2, B4 e B5)
3. **Perfil do Teamsty sem o Teams aberto:** "escolher" mostra "Abra o Teams neste perfil para escolher sua decoração." Chave, backup e servidor continuam. (Tasks B4 e B6)
4. **Backup errado** (senha, formato, mais de 10 000 bytes): mensagens da extensão, e a chave atual fica. (Tasks A1 e B4)
5. **O iframe do painel tenta sair da caixa:**
   - navegação para fora da pasta do plugin é bloqueada;
   - mensagem de outra janela é ignorada;
   - outro plugin não é chamável;
   - a página do Teams não chama métodos só do painel.
   (Tasks B2, B3 e B4)

---

# Parte A — `teams-decor`

Testes: `npm test` na raiz do `teams-decor`. Commits na branch `teamsty-core`. Nada é enviado ao GitHub sem o OK do usuário.

### Task A1: `lib/service.js`: a lógica do background, com dependências injetadas

**Files:**
- Create: `extension/lib/service.js`, `test/service.test.mjs`
- Modify: `extension/lib/backup.js` e `extension/lib/server.js` (as mensagens lançadas ganham `code: "user"`; o texto fica igual)

**Interfaces:**
- `createDecorService(deps)` devolve `{ handle(type, msg, identity) }`. As dependências:
  - `fetch(url, init)`;
  - `defaultApiBase` (string);
  - `now()`;
  - `settings`: assíncrono, `{ get(key), set(key, value), remove(key) }`. Global. Guarda `apiBase`.
  - `session`: assíncrono, `{ get(keys[]) → obj, set(obj), remove(key), clear() }`. É o cache de prefixos (`p:<prefixo>`) e de catálogo (`catalog:<base>`).
  - `images`: assíncrono, `{ get(key) → dataUrl|null, put(key, dataUrl) }`. A LRU fica a cargo do ambiente.
  - `notifyChanged()`: avisa as páginas para reconsultar.
- `createIdentity({ keyStore, ownHash, findGuid })` devolve `identity`. Por identidade:
  - `keyStore`: `{ load() → { privateKey, publicKey } | null, save(pair) }`;
  - `ownHash`: `{ get(), set(hash) }`;
  - `findGuid()` → `guid | null`.
  A identidade guarda o par carregado em memória, como o `keyPairPromise` de hoje.
- **`handle`** atende os mesmos `type` e devolve os mesmos campos do `background.js`: `serverCatalog`, `decorationImage`, `getServer`, `setServer`, `keyInfo`, `exportKey`, `importKey`, `lookup`, `userCode`, `getMine`, `setDecoration` e `removeDecoration`. Detalhes:
  - em `getMine`, `setDecoration` e `removeDecoration`, `msg.guid` é opcional; sem ele, usa `identity.findGuid()`;
  - sem GUID, lança `userError("Não foi possível identificar seu usuário no Teams.")`, a mensagem atual;
  - `type` desconhecido lança `userError("Ação desconhecida.")`.
- **Exportados também:** `sanitizeServerCatalog`, `fingerprint(publicKey)` e `userError(text)`.
- Os textos ficam idênticos aos do `background.js`, inclusive `NOT_CONFIGURED` e `KEY_MISMATCH`. A extensão não muda para quem usa.

- [ ] **Step 1: Testes.** `fetch` é ligado ao worker real (`handle(new Request(url, init), deps)` com `createMemoryStore()`).
  - `'escolher assina e o servidor real aceita; lookup devolve a decoração'`;
  - `'remover apaga no servidor'`;
  - `'403 vira a mensagem de chave diferente'` (o usuário foi registrado por outra chave);
  - `'lookup usa cache por 4 min e pede em lotes de 50'`;
  - `'setServer recusa quem não é teams-decor e não salva'`;
  - `'servidor fora do ar vira "Não foi possível conectar a …"'`;
  - `'catálogo hostil é saneado'` e `'imagem que não é imagem ou grande demais é recusada'`;
  - `'exportKey/importKey preservam a impressão digital; senha errada mantém a chave'`;
  - `'sem GUID na mensagem usa identity.findGuid'`;
  - `'erros para o usuário têm code user'`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar `service.js`, movendo o código do `background.js` sem mudar o comportamento.
- [ ] **Step 4:** `npm test` → PASS (testes antigos inclusive).
- [ ] **Step 5:** Commit `refactor: núcleo do background em lib/service.js`.

### Task A2: `lib/page-core.js`: a lógica do content script

**Files:**
- Create: `extension/lib/page-core.js`, `test/page-core.test.mjs`, `test/fake-dom.mjs` (DOM mínimo, só o que o núcleo usa)

**Interfaces:**
- `createDecorPage(deps)` devolve `{ start(), stop(), findOwnGuid(), refresh() }`. As dependências:
  - `document`, `MutationObserver`;
  - `call(type, msg)` → `Promise<payload>`, que rejeita em erro;
  - `builtin`: `Map<id, url>`;
  - `onChanged(fn)` → função de cancelar;
  - opcionais, com padrão nos globais: `now`, `setTimeout`/`clearTimeout`, `setInterval`/`clearInterval`, `requestAnimationFrame`, `getComputedStyle`.
- **Comportamento:** o mesmo do `content.js`. Mudanças:
  - `guidForAvatar` não usa `:scope`: percorre `host.children`;
  - o observer e os timers são do núcleo;
  - `refresh()` reconsulta tudo, como no `decorVersion`;
  - `stop()` desconecta o observer, limpa timers e listeners e remove overlays e a classe `teams-decor-host`.

- [ ] **Step 1: Testes**
  - `'avatar com decoração embutida ganha overlay'`;
  - `'src trocado (lista reciclada) troca a decoração'`;
  - `'onChanged limpa e reconsulta'`;
  - `'call que falha não desenha nem lança'`;
  - `'stop remove tudo e para os timers'`;
  - `'findOwnGuid lê o me-control-avatar'`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS.
- [ ] **Step 5:** Commit `refactor: núcleo do content script em lib/page-core.js`.

### Task A3: Telas sobre `TeamsDecorHost`

**Files:**
- Create: `extension/host.js`, a implementação Chrome de `globalThis.TeamsDecorHost`
- Modify: `extension/popup.html` e `extension/options.html` (carregam `host.js` antes do script da tela), `extension/popup.js`, `extension/options.js`

**Interfaces:**
- `TeamsDecorHost`:
  - `call(type, extra)` → payload, ou lança `Error(message)`;
  - `findGuid()`;
  - `builtinCatalog()` → `[{ id, name, src }]`;
  - `openOptions()`;
  - `saveFile(name, text)`;
  - `copyText(text)`.
- O `popup.js` e o `options.js` deixam de usar `chrome.*`, `fetch` e `navigator.clipboard` direto: tudo passa pelo host.
- Textos e comportamento idênticos.

- [ ] **Step 1:** `grep -n "chrome\.\|fetch(\|navigator\.clipboard\|createObjectURL" extension/popup.js extension/options.js` → só existe em `host.js` depois da mudança. Fica no teste `test/host-boundary.test.mjs` (`'telas só falam com o host'`).
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS.
- [ ] **Step 5:** Commit `refactor: popup e opções falam com TeamsDecorHost`.

### Task A4: Extensão como adaptador; versão; verificação

**Files:**
- Modify:
  - `extension/background.js`: IndexedDB para chave e imagens (com LRU por `pickEvictions`, como hoje), `chrome.storage` para `settings`/`session`, `findGuid` pelas abas, `notifyChanged` = `decorVersion`, despacho de mensagens → `service.handle`;
  - `extension/content.js`: `createDecorPage` com `chrome.runtime.sendMessage`, URLs do catálogo e `chrome.storage.onChanged`;
  - `extension/manifest.json`: lista de scripts com `service.js` e `page-core.js`, versão `0.2.5`;
  - `README.md`: uma frase sobre o núcleo compartilhado com o Teamsty.

- [ ] **Step 1:** `npm test` e `npm run build` → verdes, com os dois zips gerados.
- [ ] **Step 2:** Verificação com o usuário: carregar `extension/` sem empacotar no navegador onde a extensão já está instalada.
  - A impressão digital continua a mesma.
  - A decoração aparece no Teams web.
  - O popup troca a decoração.
  - As opções exportam a chave e testam o servidor.
- [ ] **Step 3:** Commit `refactor: extensão sobre o núcleo compartilhado (0.2.5)`. Perguntar ao usuário antes de enviar a branch.

# Parte B — Teamsty

Testes: `npm run test:unit`, `npm run lint`, `npm run teamsty:check`.

### Task B1: `sync-decor-lib` e a cópia

**Files:**
- Create: `scripts/sync-decor-lib.mjs`, `app/teamsty/plugins/decor/SOURCE.json` e a cópia
- Modify: `package.json` (`teamsty:sync-decor`), `eslint.config.mjs` (ignorar os arquivos copiados)
- Test: `tests/unit/teamstyDecorSync.test.js`

**Interfaces:**
- Copia de `<from>/extension/` para `app/teamsty/plugins/decor/`:
  - `lib/**`;
  - `decorations/**`;
  - `popup.html`, `popup.js`, `options.html`, `options.js`, `content.css` (vira `style.css`).
  Não copia `host.js`, `background.js`, `content.js`, `config.js`, `manifest.json` nem `icons/`.
- Antes de copiar, apaga do destino só os arquivos listados no `SOURCE.json` anterior. Os adaptadores do Teamsty ficam.
- `SOURCE.json` = `{ repo, commit, version, files: { caminho: sha256 } }`.
- Recusa a origem com mudança não commitada em `extension/`.
- `--check` compara a cópia com o `SOURCE.json`.

- [ ] **Step 1: Testes**
  - `'copia o núcleo e as telas e grava o commit'` (repositório git temporário);
  - `'recusa origem com mudança não commitada'`;
  - `'não apaga os adaptadores do Teamsty'`;
  - `'--check acusa arquivo editado à mão'`;
  - `'a cópia no repositório confere com o SOURCE.json'`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar e rodar contra `teams-decor@teamsty-core`. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(teamsty): sync-decor-lib e cópia do núcleo do teams-decor`.

### Task B2: Runtime: painel, erros ao usuário, origem da chamada e perfis

**Files:**
- Modify: `app/teamsty/main/plugins/{manifest,manager}.js`, `app/teamsty/main/{pages,ipc,pageIpc,index,hooks}.js`, `app/teamsty/page/context.js`, `app/index.js` (gancho `main-init`)
- Test: os arquivos `teamsty*` correspondentes

**Interfaces:**
- **Manifesto:** `manifest.panel` é o caminho real de um `.html` dentro da pasta, ou `null`. Fora da pasta → `arquivo fora do plugin: panel`.
- **`list()`:** `+ hasPanel`, `+ panelUrl` (`pathToFileURL`).
- **Erros:** um método que lança `code === "user"` com `message` string → `fail("user", message)`. É o único caso em que a mensagem passa. Os logs continuam só com nome/código.
- **`manager.call(id, method, args, { profileKey, source = "page" })`:** o método recebe `call.caller = { profileId, source }`.
- **Página:** `teamsty:page:call` devolve `{ ok:false, code:"user", message }`, e `ctx.native.call` rejeita com `Error(message)` e `code:"user"`.
- **`pages.liveProfiles()`** → `[{ key, profileId }]`, sem chave repetida.
- **`registerPluginIpc`**, canais só para a janela do app:
  - `teamsty:plugins:panel-profiles(pluginId)` → `[{ key, name }]`, com o nome vindo de `profiles.list()`. A raiz, ou sem registro, é `"Conta principal"`.
  - `teamsty:plugins:panel-call(pluginId, profileKey, method, args)` → `source:"panel"`. Recusa (`invalid`) plugin sem painel e perfil fora de `liveProfiles()` que não seja `"default"`.
  - `teamsty:plugins:save-file(defaultName, text)` → diálogo de salvar (JSON) → `{ saved }`.
  - `teamsty:plugins:copy-text(text)` → `clipboard.writeText`. No máximo 100 000 caracteres.
- **Gancho `main-init`:** passa `profiles: profilesManager`.

- [ ] **Step 1: Testes**
  - manifest: `'panel dentro da pasta vira caminho real'`, `'panel fora da pasta ou não .html é recusado'`;
  - manager:
    - `'erro com code user passa a mensagem'`;
    - `'erro comum continua plugin-error'`;
    - `'caller.source chega ao método'`;
    - `'list traz hasPanel e panelUrl'`;
  - pages: `'liveProfiles lista uma vez por perfil'`;
  - ipc:
    - `'panel-profiles nomeia pelos perfis do upstream'`;
    - `'panel-call usa source panel e o perfil pedido'`;
    - `'panel-call recusa plugin sem painel e perfil desconhecido'`;
    - `'copy-text recusa texto enorme'`;
  - pageIpc/context: `'code user chega à página com a mensagem'`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** Suíte, lint e check verdes.
- [ ] **Step 5:** Commit `feat(teamsty): painel de plugin, erros para o usuário e perfis`.

### Task B3: Painel na janela do Teamsty

**Files:**
- Modify: `app/teamsty/settings-ui/{index.html,app.js,style.css,preload.js}`, `app/teamsty/main/window.js`
- Create: `app/teamsty/settings-ui/panelHost.js`
- Test: `tests/unit/teamstyPanelHost.test.js`, `tests/unit/teamstyWindow.test.js`

**Interfaces:**
- **Protocolo** (campo `teamstyPanel: 1`):
  - **Iframe → janela:** `{ id, op }`, com `op` igual a `"profiles"`, `"call"` (`profile`, `method`, `args`), `"saveFile"` (`name`, `text`) ou `"copy"` (`text`).
  - **Janela → iframe:** `{ id, ok, value }` ou `{ id, ok:false, code, message? }`.
- `createPanelHost({ pluginId, frameWindow, api, post })` → `{ onMessage(event) }`. Comportamento:
  - aceita só `event.source === frameWindow`. Continua valendo depois que o iframe navega entre páginas do plugin, porque o `WindowProxy` é o mesmo;
  - `op` desconhecido → `invalid`;
  - o `pluginId` é fixo.
- **UI:**
  - "Abrir painel" aparece em plugin ligado, sem erro e com `hasPanel`.
  - A vista tem "← Voltar", o nome do plugin e `<iframe sandbox="allow-scripts allow-forms" src=panelUrl>`.
  - Desligar o plugin fecha a vista.
  - O CSP da janela ganha `frame-src file:`.
- **`window.js`:** `will-frame-navigate` só deixa um iframe navegar para `file:` dentro de `app/teamsty/plugins/`.

- [ ] **Step 1: Testes**
  - `'ignora mensagem de outra janela'`;
  - `'call usa o pluginId fixo'`;
  - `'erro com message chega ao iframe'`;
  - `'op desconhecido responde invalid'`;
  - `'iframe não navega para fora da pasta de plugins'`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** Verde.
- [ ] **Step 5:** Commit `feat(teamsty): painel de plugin na janela do Teamsty`.
- [ ] **Step 6 (spike rápido no app de verdade):** abrir um painel de teste e conferir três coisas:
  - um `.html` de plugin com `<script src>` relativo carrega no iframe `sandbox` de origem opaca;
  - o `<style>` embutido aplica;
  - o `postMessage` funciona.
  Se algo falhar, registrar uma decisão e ajustar antes da B6.

### Task B4: Decor nativo (adaptador do `service.js`)

**Files:**
- Create: `app/teamsty/plugins/decor/plugin.json`, `native.js`, `native/imageStore.js`, `native/keyStore.js`
- Test: `tests/unit/teamstyDecorNative.test.js` (com um servidor falso simples; o protocolo já é testado no `teams-decor`)

**Interfaces:**
- **`plugin.json`:**
  - `id` `decor`, `name` `Decor`, `version` = a do `SOURCE.json`, `apiVersion` 1;
  - `page.js`, `native.js`, `styles: ["style.css"]`, `assets: ["decorations"]`, `frames: "main"`, `panel: "popup.html"`.
  - `frames: "main"` segue a fase 2: todos os avatares estão no quadro principal.
- **`keyStore.js`:** `createKeyStore(secrets)` guarda `{ privateJwk, publicJwk }` como JSON em `secrets("keyPair")`. Ao ler, importa com a privada **exportável**.
- **`imageStore.js`:** `createImageStore(dir, { limits, now })`. Cada imagem fica em `<dir>/images/<sha256(key)>.txt`, com o índice em `images.json`. LRU por `lib/image-cache.pickEvictions`. Índice corrompido conta como vazio.
- **`native.js`:** `start(ctx)` cria um `createDecorService` com:
  - `settings` = `ctx.storage`;
  - `session` = um `Map` em memória;
  - `images` = `imageStore(ctx.cacheDir)`;
  - `fetch` = `ctx.fetch`;
  - `notifyChanged` = `ctx.emit("changed")`.
  Cada perfil tem uma identidade, guardada num `Map`:
  - `keyStore(call.profileSecrets)`;
  - `ownHash` em `call.profileStorage`;
  - `findGuid` lê o GUID que a página daquele perfil informou.
  Expõe:
  - **Página e painel:** `lookup` e `decorationImage`.
  - **Só página** (vindo do painel → `userError("Disponível só no Teams.")`): `me(guid)`, que valida e guarda o GUID do perfil.
  - **Só painel** (vindo da página → `userError("Disponível só no painel.")`):
    - todos os demais tipos do `service`;
    - `builtinCatalog()` → `[{ id, name, src: dataUrl }]`;
    - `whoami()` → `{ guid|null }`.
  - Sem GUID no perfil, `getMine`/`setDecoration` lançam `userError("Abra o Teams neste perfil para escolher sua decoração.")`.
  - O `NOT_CONFIGURED` e o `KEY_MISMATCH` que citam "Opções" são aceitos como estão (as telas do painel também se chamam Opções).
  - Erros sem `code: "user"` viram `plugin-error`.
  - `importKey` com mais de 10 000 caracteres → mensagem de arquivo inválido.

- [ ] **Step 1: Testes**
  - `'chave por perfil, gerada uma vez, sobrevive a reiniciar'`;
  - `'backup gerado pelo lib importa e mantém a impressão digital'`;
  - `'cache de imagens respeita limites'`;
  - `'perfil sem Teams aberto não escolhe'`;
  - `'método do painel vindo da página é recusado'` e `'me vindo do painel é recusado'`;
  - `'setServer emite changed'`;
  - `'erro do service chega como code user'`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** Verde.
- [ ] **Step 5:** Commit `feat(teamsty): Decor nativo sobre o núcleo do teams-decor`.

### Task B5: Decor na página (adaptador do `page-core.js`)

**Files:**
- Create: `app/teamsty/plugins/decor/page.js`
- Test: `tests/unit/teamstyDecorPage.test.js`

**Interfaces:**
- `start(ctx)` cria um `createDecorPage` com:
  - `document` e `MutationObserver` da página;
  - `call` = `ctx.native.call`;
  - `builtin` = um `Map` de `catalog.json`, com `ctx.assetUrl("decorations/<file>")`;
  - `onChanged` = `ctx.native.on("changed")`.
- `ctx.observe('[data-tid="me-control-avatar"]', …)` manda `ctx.native.call("me", core.findOwnGuid())` quando o GUID muda.
- `stop()` chama `core.stop()`.

- [ ] **Step 1: Testes** (loader real e DOM falso)
  - `'decoração embutida aparece com data: URL'`;
  - `'me-control manda o GUID uma vez'`;
  - `'desligar remove os overlays'`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** Verde.
- [ ] **Step 5:** Commit `feat(teamsty): Decor na página`.

### Task B6: Painel do Decor (adaptador `host.js`)

**Files:**
- Create: `app/teamsty/plugins/decor/host.js`, `app/teamsty/plugins/decor/host.css`
- Test: `tests/unit/teamstyDecorHost.test.js`

**Interfaces:**
- O `host.js` do Teamsty define `globalThis.TeamsDecorHost` sobre o protocolo da B3:
  - `call` → `op:"call"` com o perfil escolhido;
  - `findGuid` → `whoami`;
  - `builtinCatalog` → `call("builtinCatalog")`;
  - `openOptions` → navega para `options.html?profile=<key>`;
  - `saveFile` e `copyText` → os `op` correspondentes.
- O perfil vem de `?profile=` na URL. Sem ele, é o primeiro de `profiles`. Não usa `localStorage`/`sessionStorage`, que lançam em origem opaca.
- No `DOMContentLoaded`, insere no topo uma barra feita com `createElement`. Ela tem:
  - o seletor de perfil ("Identidade de: <nome>"), que recarrega a página com o `?profile=` novo;
  - os links "Decoração" (`popup.html`) e "Chave e servidor" (`options.html`), mantendo o perfil.
  O estilo vem do `host.css`, que a barra injeta como `<link>`.

- [ ] **Step 1: Testes**
  - `'call manda o perfil da URL'`;
  - `'resposta de erro vira Error com message'`;
  - `'mensagem sem teamstyPanel é ignorada'`;
  - `'openOptions mantém o perfil'`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** Verde.
- [ ] **Step 5:** Commit `feat(teamsty): painel do Decor com as telas da extensão`.

### Task B7: Guia, verificação com o usuário e PRs

- [ ] **Step 1: `docs/TEAMSTY.md`:**
  - na seção Plugins: `panel`, o protocolo do painel, `code:"user"`, `caller.source`;
  - seção "Decor": o núcleo vive no `teams-decor`, mudanças vão lá, `npm run teamsty:sync-decor` traz;
  - na tabela de ganchos: `main-init` passa `profiles`.
  Commit `docs(teamsty): Decor e painéis`.
- [ ] **Step 2:** Com o usuário, no app empacotado e com a extensão (0.2.5) no navegador:
  - "Abrir painel": o perfil aparece pelo nome;
  - configurar o servidor;
  - importar o backup da extensão: mesma impressão digital;
  - escolher no Teamsty → aparece na extensão;
  - escolher na extensão → aparece no Teamsty;
  - uma decoração do servidor aparece;
  - um segundo perfil tem outra identidade;
  - desligar o Decor tira tudo.
- [ ] **Step 3:** Revisão final das duas branches (revisor novo), correções, e então dois PRs, depois do OK do usuário:
  - `teams-decor`: `teamsty-core` → `main`;
  - `teamsty`: `teamsty/fase3` → `main`, com merge commit e CI verde.

## Fora desta fase

- `observe` com atributos no runtime (o núcleo do Decor usa o próprio observer, como a extensão).
- Apagar dados de perfil removido (M4 da fase 2).
- Plugins externos e Modo desenvolvedor: fase 4. Lançar a v0.1.0: quando o usuário pedir.
