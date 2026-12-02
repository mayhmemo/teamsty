# Teamsty fase 0 (fork): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar o fork `mayhmemo/teamsty` do teams-for-linux, com identidade própria (instala e roda ao mesmo tempo que o original), pontos de ligação vazios para as próximas fases, checagem automática dos ganchos e CI de sincronização com o upstream.

**Architecture:** Fork no GitHub com remoto `upstream`. Todo código novo fica em `app/teamsty/`, `scripts/teamsty-*`, `tests/unit/teamsty*.test.js` e `.github/workflows/teamsty-*.yml`. Os arquivos do upstream só recebem trechos de 1 a 3 linhas entre `// TEAMSTY-HOOK: <nome>` e `// TEAMSTY-HOOK-END`. Nomes fixos (D-Bus, `/etc`, `/tmp`, MQTT, desktop) vêm de `app/teamsty/identity.js`.

**Tech Stack:** Electron + CommonJS (como o upstream), `node:test`, electron-builder, GitHub Actions, `gh`.

**Spec:** `docs/superpowers/specs/2026-12-02-teamsty-design.md` (seções 5, 11, 12 e a fase 0 da 13).

## Global Constraints

- Licença GPL-3.0-or-later mantida; `LICENSE.md` e o crédito ao autor original continuam.
- Repositório: `github.com/mayhmemo/teamsty`; remoto `upstream` = `https://github.com/IsmaelMartinez/teams-for-linux.git`.
- Upstream entra **só por merge** (nunca rebase nem squash). Merge de PR de sync usa "Create a merge commit".
- Versão própria em semver comum começando em `0.1.0`. A versão do upstream de base **não** entra no número.
- Nenhum arquivo do upstream é apagado ou renomeado. Workflows do upstream são desligados com `gh workflow disable`, não removidos, para não gerar conflito modify/delete nos merges.
- Todo trecho do Teamsty em arquivo do upstream fica entre `// TEAMSTY-HOOK: <nome>` e `// TEAMSTY-HOOK-END` (em JSON, sem comentários, ver Task 5).
- Testes do Teamsty em `tests/unit/teamsty*.test.js` (o script `test:unit` do upstream usa `tests/unit/*.test.js` e não entra em subpastas).
- Valores de identidade (exatos):
  - `appName`: `Teamsty`
  - `desktopName`: `teamsty.desktop`
  - `executableName` / `iconName`: `teamsty`
  - `dbusName`: `com.github.mayhmemo.teamsty`
  - `systemConfigPath`: `/etc/teamsty/config.json`
  - `idleStateFile`: `/tmp/teamsty-idle-state-$USER`
  - `mqttClientId`: `teamsty`
  - `appId` (electron-builder): `io.github.mayhmemo.teamsty`

## Review Focus

1. **Snap/Flatpak:** os ramos `FLATPAK_ID`/`SNAP_INSTANCE_NAME` de `app/index.js` e `jobViewEmitter.js` continuam iguais. Só o ramo "instalação comum" usa a identidade do Teamsty (teste na Task 4).
2. **Config já existente do usuário** com `idleDetection.stateFile` ou `mqtt.clientId` explícitos continua valendo. Só os *defaults* mudam (teste na Task 4).
3. **Canal IPC parecido com o prefixo** (`teamstyx`, `teamsty`, `TEAMSTY:x`) continua bloqueado. Só `teamsty:<algo>` passa, e o payload segue sanitizado (teste na Task 6).
4. **Merge do upstream que apaga ou move um gancho** precisa ser detectado pela checagem, e não passar em silêncio (teste na Task 3: marcador sem END, gancho ausente, literal novo).
5. **Duas instâncias abertas** (teams-for-linux + Teamsty) não podem compartilhar o diretório de dados nem o single-instance lock. Isso vem de `productName` diferente → `userData` diferente (verificação manual na Task 9).

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `app/teamsty/identity.js` (novo) | Constantes de identidade, congeladas |
| `app/teamsty/main/index.js` (novo) | `init({ app, ipcMain, config })`: no-op nesta fase |
| `app/teamsty/main/frames.js` (novo) | `onFrameLoaded(webFrame, { profileId })`: no-op nesta fase |
| `app/teamsty/page/index.js` (novo) | `init(config)`: no-op nesta fase |
| `scripts/teamsty-check-hooks.mjs` (novo) | Confere ganchos e literais proibidos |
| `scripts/teamsty-hooks.json` (novo) | Lista de ganchos esperados + allowlist de literais |
| `scripts/teamsty-upstream-version.mjs` (novo) | Descobre a versão do upstream de base (merge-base) |
| `build/teamsty-icon.svg` (novo) + `build/icons/*.png` (substituídos) | Ícone provisório |
| `docs/TEAMSTY.md` (novo) | Guia de manutenção do fork |
| `.github/workflows/teamsty-ci.yml`, `teamsty-sync.yml`, `teamsty-release.yml` (novos) | CI, sync semanal, release |
| Upstream modificados (ganchos) | `app/index.js`, `app/config/index.js`, `app/config/options.js`, `app/idle/monitor.js`, `app/dbus/controlService.js`, `app/downloadManager/jobViewEmitter.js`, `app/menus/themeIcon.js`, `app/menus/appMenu.js`, `app/mainAppWindow/browserWindowManager.js`, `app/mainAppWindow/index.js`, `app/mainAppWindow/profileViewManager.js`, `app/browser/preload.js`, `app/security/ipcValidator.js`, `package.json`, testes do upstream que fixam literais |

---

### Task 1: Fork, clone e linha de base

**Files:**
- Create: `docs/superpowers/specs/2026-12-02-teamsty-design.md`, `docs/superpowers/plans/2026-12-02-teamsty-fase0-fork.md` (movidos de `~/Code/Home/teamsty-plan/`)

- [ ] **Step 1: Confirmar a conta do `gh`**

Run: `gh auth status`
Expected: logado como `mayhmemo`. Se não, pare e peça ao usuário `! gh auth login`.

- [ ] **Step 2: Criar o fork (ação externa: confirmar com o usuário antes)**

Run: `gh repo fork IsmaelMartinez/teams-for-linux --fork-name teamsty --clone=false && git clone https://github.com/mayhmemo/teamsty.git ~/Code/Home/teamsty && cd ~/Code/Home/teamsty && git remote add upstream https://github.com/IsmaelMartinez/teams-for-linux.git && git fetch upstream`
Expected: `git remote -v` lista `origin` (mayhmemo/teamsty) e `upstream`.

- [ ] **Step 3: Desligar os workflows do upstream no fork**

Run: `for w in $(ls .github/workflows); do gh workflow disable "$w" -R mayhmemo/teamsty || true; done` e `gh repo edit mayhmemo/teamsty --enable-merge-commit --enable-squash-merge=false --enable-rebase-merge=false`
Expected: `gh workflow list -R mayhmemo/teamsty --all` mostra todos como `disabled_manually`.

- [ ] **Step 4: Linha de base dos testes**

Run: `npm ci && npm run lint && npm run test:unit 2>&1 | tail -5`
Expected: tudo passa. Se algo já falhar no upstream, anote os nomes em `docs/TEAMSTY.md` (seção "Falhas herdadas") para não confundir com regressão.

- [ ] **Step 5: Mover o design e este plano para o repo e commitar**

```bash
git checkout -b teamsty/fase0
mkdir -p docs/superpowers/specs docs/superpowers/plans
mv ~/Code/Home/teamsty-plan/2026-12-02-teamsty-design.md docs/superpowers/specs/
mv ~/Code/Home/teamsty-plan/2026-12-02-teamsty-fase0-fork.md docs/superpowers/plans/
git add docs/superpowers && git commit -m "docs: design do Teamsty e plano da fase 0"
```

---

### Task 2: Módulo de identidade

**Files:**
- Create: `app/teamsty/identity.js`
- Test: `tests/unit/teamstyIdentity.test.js`

**Interfaces:**
- Produces: `require('app/teamsty/identity')` → objeto congelado com as chaves `appName, desktopName, executableName, iconName, dbusName, systemConfigPath, idleStateFile, mqttClientId, repository` (`repository` = `"mayhmemo/teamsty"`), valores das Global Constraints.

- [ ] **Step 1: Teste**

```js
const identity = require('../../app/teamsty/identity');
it('expõe a identidade do Teamsty', () => {
  assert.equal(identity.appName, 'Teamsty');
  assert.equal(identity.desktopName, 'teamsty.desktop');
  assert.equal(identity.executableName, 'teamsty');
  assert.equal(identity.iconName, 'teamsty');
  assert.equal(identity.dbusName, 'com.github.mayhmemo.teamsty');
  assert.equal(identity.systemConfigPath, '/etc/teamsty/config.json');
  assert.equal(identity.idleStateFile, '/tmp/teamsty-idle-state-$USER');
  assert.equal(identity.mqttClientId, 'teamsty');
  assert.equal(identity.repository, 'mayhmemo/teamsty');
});
it('é imutável', () => assert.ok(Object.isFrozen(identity)));
```

- [ ] **Step 2:** `node --test tests/unit/teamstyIdentity.test.js` → FAIL (módulo não existe)
- [ ] **Step 3:** Implementar `app/teamsty/identity.js` (`module.exports = Object.freeze({...})`)
- [ ] **Step 4:** `node --test tests/unit/teamstyIdentity.test.js` → PASS
- [ ] **Step 5:** `git add app/teamsty tests/unit/teamstyIdentity.test.js && git commit -m "feat(teamsty): módulo de identidade"`

---

### Task 3: Checagem de ganchos

**Files:**
- Create: `scripts/teamsty-check-hooks.mjs`, `scripts/teamsty-hooks.json`
- Modify: `package.json` (só o script `teamsty:check`; o `package.json` inteiro vira gancho na Task 5)
- Test: `tests/unit/teamstyCheckHooks.test.js` (fixtures criadas em diretório temporário dentro do teste)

**Interfaces:**
- Produces: `node scripts/teamsty-check-hooks.mjs [--root <dir>]`, com saída 0 se OK, ou 1 com uma linha `TEAMSTY-CHECK: <problema>` por falha. Exporta `checkHooks(rootDir) -> { errors: string[] }` para os testes.
- `scripts/teamsty-hooks.json`:
  ```json
  {
    "hooks": [ { "name": "identity-app", "file": "app/index.js" } ],
    "literals": { "pattern": "teams-for-linux|teams_for_linux|Teams for Linux", "scan": "app", "allow": [ { "file": "app/customBackground/index.js" } ] }
  }
  ```
  Cada task seguinte acrescenta os seus ganchos aqui. A lista final está na Task 8.

Regras do `checkHooks`:
1. Cada `hooks[i]` precisa ter, no arquivo, `TEAMSTY-HOOK: <name>` seguido, mais abaixo, de `TEAMSTY-HOOK-END`. Faltando → `missing hook <name> in <file>`.
2. Um `TEAMSTY-HOOK:` sem `END` antes do próximo `TEAMSTY-HOOK:` ou do fim do arquivo → `unterminated hook <name> in <file>`.
3. Um `TEAMSTY-HOOK: <name>` presente no código mas ausente do JSON → `unknown hook <name> in <file>`.
4. Literais: em `app/**/*.js`, linhas que casam com `pattern` e não são comentário (`//`, ` *`, `/*`), fora de gancho, fora da allowlist (`file` e, opcionalmente, `line` contendo um trecho) → `identity literal in <file>:<linha>`.
5. Ganchos JSON (`{ "name", "file", "json": { "<caminho.com.pontos>": valor } }`), para arquivos sem comentário como o `package.json`: cada caminho precisa ter exatamente o valor → `json hook <name>: <caminho> is <atual>, expected <valor>`.

O teste é CommonJS e o script é ESM: no teste, `const { checkHooks } = await import('../../scripts/teamsty-check-hooks.mjs')`.

- [ ] **Step 1: Testes**, um por regra, montando um mini-projeto num `fs.mkdtempSync`:
  - `aceita gancho bem formado` → `errors` vazio
  - `acusa gancho ausente` → contém `missing hook x in a.js`
  - `acusa gancho sem END` → contém `unterminated hook x in a.js`
  - `acusa gancho desconhecido` → contém `unknown hook y in a.js`
  - `acusa literal de identidade fora de gancho` → contém `identity literal in app/a.js:1`
  - `ignora literal em comentário, dentro de gancho e na allowlist` → vazio
  - `confere chaves do gancho json` → com `{"name":"x"}` e esperado `teamsty`, contém `json hook branding: name is x, expected teamsty`
- [ ] **Step 2:** `node --test tests/unit/teamstyCheckHooks.test.js` → FAIL
- [ ] **Step 3:** Implementar `checkHooks` (ESM, só `node:fs`/`node:path`) e o CLI. Adicionar `"teamsty:check": "node scripts/teamsty-check-hooks.mjs"` em `package.json`.
- [ ] **Step 4:** testes → PASS. Rodar `npm run teamsty:check` no repo real → FAIL listando os literais (esperado; eles somem na Task 4).
- [ ] **Step 5:** `git commit -m "feat(teamsty): checagem de ganchos e literais de identidade"`

---

### Task 4: Ganchos de identidade

**Files (cada um com marcador `identity-*`):**
- Modify: `app/index.js:54` (`setName`) e `:66` (só o ramo `else` do `setDesktopName`) → `identity-app`
- Modify: `app/config/index.js:27` e `:58` → `identity-etc`
- Modify: `app/config/options.js:174` → `identity-idle-default`; `:1023` → `identity-mqtt`
- Modify: `app/idle/monitor.js:23` → `identity-idle`
- Modify: `app/dbus/controlService.js:1` (`DEFAULT_BUS_NAME`; `OBJECT_PATH` fica) → `identity-dbus`
- Modify: `app/downloadManager/jobViewEmitter.js:56` (só o `return` final) → `identity-desktop`
- Modify: `app/menus/themeIcon.js:9` → `identity-icon`
- Modify: `app/menus/appMenu.js:7` → `identity-menu`
- Modify: `app/mainAppWindow/browserWindowManager.js:104` → `identity-title`
- Modify: testes do upstream que falharem por causa dessas trocas (esperados: `dbusControlService.test.js`, `themeIcon.test.js`, `launcherEntryEmitter.test.js`, `configStartupDeprecation.test.js`): trocar o literal por `require('../../app/teamsty/identity').<chave>` dentro de marcador `identity-test-<arquivo>`
- Modify: `scripts/teamsty-hooks.json` (ganchos acima + allowlist: `app/customBackground/index.js` (caminho do CDN da Microsoft), `app/mainAppWindow/documentPictureInPicture.js` (nome de frame aleatório), `app/mainAppWindow/index.js` (partição `persist:teams-for-linux-session`, que já fica isolada pelo `userData`), `app/menus/appMenu.js` e `app/menus/index.js` (links e texto do original, que continuam creditando o upstream nesta fase), `app/mqtt/homeAssistantDiscovery.js`, `app/documentationWindow/index.js`, `app/customStickers/index.js`, `app/config/options.js` (linha com `describe:` do D-Bus))
- Test: `tests/unit/teamstyIdentityHooks.test.js`

**Interfaces:**
- Consumes: `identity` (Task 2), `checkHooks` (Task 3).

- [ ] **Step 1: Testes de comportamento**
  - `getSystemConfigFilePath usa /etc/teamsty`: a função não é exportada hoje; exportá-la dentro do gancho `identity-etc` (`module.exports.getSystemConfigFilePath = getSystemConfigFilePath;`) e testar `=== '/etc/teamsty/config.json'`.
  - `default do idle aponta para /tmp/teamsty-idle-state-$USER`: ler o default do yargs em `app/config/options.js` (seguir o padrão de `tests/unit/configMergeDefaults.test.js`).
  - `default do mqtt.clientId é teamsty` (mesmo padrão).
  - `config explícita do usuário vence o default` (Review Focus 2): com `idleDetection.stateFile: '/x'` o monitor usa `/x` (seguir o padrão de teste existente do `IdleMonitor`, se houver; se não, testar a expressão do gancho isolada).
  - `D-Bus usa com.github.mayhmemo.teamsty sem FLATPAK_ID` e `usa FLATPAK_ID quando presente` (Review Focus 1), reaproveitando o `fixture()` de `dbusControlService.test.js`.
  - `jobViewEmitter devolve teamsty sem SNAP/FLATPAK e mantém os ramos SNAP/FLATPAK`.
  - `checkHooks(repo) não acusa literais`.
- [ ] **Step 2:** `node --test tests/unit/teamstyIdentityHooks.test.js` → FAIL
- [ ] **Step 3:** Aplicar os ganchos. Forma de cada um:
  ```js
  // TEAMSTY-HOOK: identity-dbus
  const DEFAULT_BUS_NAME = require("../teamsty/identity").dbusName;
  // TEAMSTY-HOOK-END
  ```
  No `app/index.js`, `app.setName(identity.appName)` continua entre o `getPath`/`setPath` do upstream.
- [ ] **Step 4:** `npm run lint && npm run test:unit && npm run teamsty:check` → tudo PASS (ajustar os testes do upstream listados acima até passar, cada ajuste dentro de marcador)
- [ ] **Step 5:** `git commit -m "feat(teamsty): identidade própria para rodar ao lado do teams-for-linux"`

---

### Task 5: Marca, versão e publicação

**Files:**
- Modify: `package.json`
- Create: `build/teamsty-icon.svg`, `scripts/teamsty-icons.sh`, `scripts/teamsty-upstream-version.mjs`
- Replace: `build/icons/{16,24,32,48,64,96,128,256,512,1024}x*.png`
- Test: `tests/unit/teamstyBranding.test.js`, `tests/unit/teamstyUpstreamVersion.test.js`

**Interfaces:**
- Produces: `node scripts/teamsty-upstream-version.mjs` imprime a versão do `package.json` do upstream no `git merge-base HEAD upstream/main` (ex.: `2.33.1`). Exporta `upstreamVersion({ cwd, ref = 'upstream/main' }) -> string`.

O `package.json` não aceita comentários, então ele entra no `teamsty-hooks.json` como gancho JSON `branding` (regra 5 da Task 3), com as chaves `name`, `productName`, `build.appId`, `build.linux.executableName`, `build.linux.publish.owner` e `build.linux.publish.repo`.

- [ ] **Step 1: Testes**
  - branding: `name === 'teamsty'`, `productName === 'Teamsty'`, `version === '0.1.0'`, `build.appId === 'io.github.mayhmemo.teamsty'`, `build.linux.executableName === 'teamsty'`, `build.linux.desktop.entry.Name === 'Teamsty'`, `build.linux.publish.owner === 'mayhmemo'`, `build.linux.publish.repo === 'teamsty'`, `repository.url` contém `mayhmemo/teamsty`, `license === 'GPL-3.0-or-later'`, `author.name === 'Ismael Martinez'` (crédito mantido) e `contributors` inclui `mayhmemo`.
  - upstream version: num repo git temporário com dois commits (`upstream` com `package.json` `2.33.1`, `HEAD` com `0.1.0`), `upstreamVersion({ cwd, ref })` → `'2.33.1'`.
- [ ] **Step 2:** testes → FAIL
- [ ] **Step 3:** Editar o `package.json` (também `description`, `homepage`, `synopsis`, `desktop.entry.Comment` = "Cliente do Microsoft Teams com temas e plugins, baseado no teams-for-linux"; `releaseType` passa a `"release"`). Implementar `upstreamVersion` com `git merge-base` + `git show <base>:package.json`.
- [ ] **Step 4: Ícone provisório.** `build/teamsty-icon.svg`: um círculo roxo com uma boca sorrindo e a língua para fora (vetor simples, 1024×1024). `scripts/teamsty-icons.sh` gera os PNGs com `convert -background none -resize NxN` (ImageMagick está instalado; `rsvg-convert` não). Rodar e conferir `file build/icons/256x256.png` → `256 x 256`.
- [ ] **Step 5:** `npm run test:unit && npm run teamsty:check && npm run pack` → passa, e `dist/linux-unpacked/teamsty` existe
- [ ] **Step 6:** `git commit -m "feat(teamsty): marca, versão 0.1.0 e publicação no fork"`

---

### Task 6: Pontos de ligação vazios (main, preload, frames, perfis, IPC)

**Files:**
- Create: `app/teamsty/main/index.js`, `app/teamsty/main/frames.js`, `app/teamsty/page/index.js`
- Modify: `app/index.js` (dentro de `handleAppReady`, depois do setup do upstream) → `main-init`
- Modify: `app/browser/preload.js` (fim do arquivo) → `preload`
- Modify: `app/mainAppWindow/index.js` `onDidFrameFinishLoad` (depois do `customCSS.onDidFrameFinishLoad`) → `frames`
- Modify: `app/mainAppWindow/profileViewManager.js` (ao lado do `view.webContents.on("did-finish-load"` da linha ~564: registrar `did-frame-finish-load` que chama `frames.onFrameLoaded` para frames não principais) → `profiles`
- Modify: `app/security/ipcValidator.js` `validateIpcChannel` → `ipc`
- Test: `tests/unit/teamstySeams.test.js`

**Interfaces:**
- Produces (as próximas fases preenchem):
  - `main.init({ app, ipcMain, config }) -> void`
  - `frames.onFrameLoaded(webFrame: Electron.WebFrameMain, { profileId: string | null }) -> void`
  - `page.init(config) -> void`
  - Canais IPC: qualquer `teamsty:<nome>` passa a allowlist e continua passando por `sanitizePayload`.

- [ ] **Step 1: Testes**
  - `validateIpcChannel aceita teamsty:ping`
  - `validateIpcChannel rejeita teamsty, teamstyx:ping, TEAMSTY:ping` (Review Focus 3)
  - `validateIpcChannel sanitiza payload de teamsty:*` (payload com `__proto__` é limpo, como nos testes existentes de `ipcSecurity.test.js`)
  - `main.init, frames.onFrameLoaded e page.init não lançam com argumentos mínimos`
  - `um erro dentro de frames.onFrameLoaded não propaga` (o gancho envolve a chamada em try/catch)
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implementar os stubs e os ganchos. Cada gancho envolve a chamada ao Teamsty em `try { … } catch (err) { console.error("[teamsty]", err); }` para que um erro do Teamsty nunca derrube o fluxo do upstream. No `ipcValidator`: `const isTeamstyChannel = /^teamsty:[a-z0-9:-]+$/.test(channel);` dentro do gancho, usado na condição do allowlist.
- [ ] **Step 4:** Acrescentar `main-init`, `preload`, `frames`, `profiles`, `ipc` ao `teamsty-hooks.json`. `npm run lint && npm run test:unit && npm run teamsty:check` → PASS
- [ ] **Step 5:** `npm run start:dev` → o Teams abre e faz login normalmente; o log mostra a janela com título "Teamsty". Ctrl+C.
- [ ] **Step 6:** `git commit -m "feat(teamsty): pontos de ligação vazios para temas e plugins"`

---

### Task 7: CI do fork e sync semanal

**Files:**
- Create: `.github/workflows/teamsty-ci.yml`, `.github/workflows/teamsty-sync.yml`

`teamsty-ci.yml`: em `push` para `main` e em `pull_request`. Node 24, `npm ci`, `npm run lint`, `npm run test:unit`, `npm run teamsty:check`.

`teamsty-sync.yml`: `schedule: cron "0 9 * * 1"` + `workflow_dispatch`. Passos:
1. Checkout com `fetch-depth: 0`, `git remote add upstream …`, `git fetch upstream main`.
2. `git push --force origin upstream/main:refs/heads/upstream-sync` (espelho do upstream).
3. Se não existe PR aberto de `upstream-sync` → `main`: `gh pr create --base main --head upstream-sync --title "Sync com o teams-for-linux $(versão do upstream/main)" --body "<instruções de docs/TEAMSTY.md>"`. Se `gh pr view --json mergeable` = `CONFLICTING`, marcar como rascunho (`gh pr ready --undo`) e comentar a lista de arquivos de `git merge-tree --write-tree --name-only origin/main upstream/main`.
4. Permissões: `contents: write`, `pull-requests: write`.

O `teamsty-ci.yml` roda no PR de sync sobre o commit de merge. Isso cobre os testes + a checagem de ganchos depois do merge.

- [ ] **Step 1:** Escrever os dois workflows. Validar a sintaxe: `npx --yes @action-validator/cli .github/workflows/teamsty-ci.yml .github/workflows/teamsty-sync.yml` → sem erros
- [ ] **Step 2:** Commit, push da branch `teamsty/fase0` e PR para `main` (ação externa: confirmar com o usuário). O `teamsty-ci` roda no PR → verde.
Se o upstream não tiver commits novos, `gh pr create` falha com "No commits between". O workflow trata isso como sucesso (sem PR).

- [ ] **Step 3:** Depois do merge da fase 0: `gh workflow run teamsty-sync.yml -R mayhmemo/teamsty`. Expected: o run termina verde. Se o upstream andou, aparece o PR "Sync com o teams-for-linux …" com o `teamsty-ci` rodando sobre ele; se não andou, nenhum PR.

---

### Task 8: Release e guia de manutenção

**Files:**
- Create: `.github/workflows/teamsty-release.yml`, `docs/TEAMSTY.md`
- Modify: `scripts/teamsty-hooks.json` (lista final conferida)

`teamsty-release.yml`: em `push` de tag `v*`. Job Linux x64: `npm ci`, `npm run dist:linux:x64 -- --publish always` com `GH_TOKEN`. Antes, gera as notas com "Baseado no teams-for-linux `$(node scripts/teamsty-upstream-version.mjs)`" (precisa de `git fetch upstream`). Windows/macOS ficam de fora até alguém precisar (spec §12: "se funcionar sem esforço extra").

`docs/TEAMSTY.md` (em português):
- O que é o fork e onde fica cada coisa (`app/teamsty/`, ganchos, scripts).
- **Como sincronizar:** aprovar o PR "Sync com o teams-for-linux" com *merge commit*. Se houver conflito: `git fetch upstream && git checkout -b sync/<data> main && git merge upstream/main`, resolver, `npm run test:unit && npm run teamsty:check`, push e PR.
- **Conflitos esperados:** a linha `version` do `package.json` (sempre manter a do Teamsty) e os trechos entre marcadores (manter o gancho e reaplicar a mudança do upstream em volta).
- **Como lançar uma versão:** subir `version`, `git tag vX.Y.Z && git push --tags`.
- Lista de ganchos (gerada do `teamsty-hooks.json`).
- Falhas herdadas do upstream (Task 1 Step 4).

Lista final de ganchos esperada: `identity-app`, `identity-etc`, `identity-idle-default`, `identity-mqtt`, `identity-idle`, `identity-dbus`, `identity-desktop`, `identity-icon`, `identity-menu`, `identity-title`, `identity-test-*` (os que a Task 4 criou), `branding`, `main-init`, `preload`, `frames`, `profiles`, `ipc`. O gancho `menu` (item "Teamsty…") entra na fase 1, junto com a janela.

- [ ] **Step 1:** Escrever o workflow e o guia. `npm run teamsty:check` → PASS
- [ ] **Step 2:** `git commit -m "docs(teamsty): guia de manutenção e workflow de release"`

---

### Task 9: Verificação da fase 0

- [ ] **Step 1: Os dois abertos ao mesmo tempo** (Review Focus 5). Com o teams-for-linux instalado aberto, rodar `npm run pack && ./dist/linux-unpacked/teamsty`. Expected:
  - As duas janelas abertas, cada uma com o seu login.
  - `ls ~/.config | grep -i teams` mostra `teams-for-linux` e `Teamsty`.
  - Fechar um não fecha o outro.
  - Com `dbus.enabled` em ambos: `busctl --user list | grep -E "teams_for_linux|mayhmemo.teamsty"` mostra os dois nomes.
- [ ] **Step 2: Merge sem atrito.** `git merge-tree --write-tree --name-only main upstream/main` → sem conflitos (ou só nos ganchos, se o upstream andou). O primeiro PR real do `teamsty-sync` é o teste de aceite definitivo; anotar o resultado em `docs/TEAMSTY.md`.
- [ ] **Step 3:** `npm run lint && npm run test:unit && npm run teamsty:check` → tudo PASS, e PR da fase 0 mesclado com merge commit. Tag `v0.1.0` só depois da fase 1 (não há nada para o usuário ver ainda).
