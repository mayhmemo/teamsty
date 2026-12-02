# Teamsty: guia de manutenção do fork

Teamsty é um fork do [teams-for-linux](https://github.com/IsmaelMartinez/teams-for-linux) com temas e plugins. O design completo está em [`docs/superpowers/specs/2026-12-02-teamsty-design.md`](superpowers/specs/2026-12-02-teamsty-design.md).

A regra de ouro: **o código do Teamsty fica em arquivos do Teamsty**. Arquivos do upstream só recebem trechos pequenos entre marcadores, para que os merges do upstream continuem baratos.

## Onde fica cada coisa

| Caminho | O que é |
|---|---|
| `app/teamsty/` | Todo o código do Teamsty |
| `app/teamsty/identity.js` | Nomes que diferem do teams-for-linux (D-Bus, `/etc`, `/tmp`, MQTT, desktop) |
| `app/teamsty/main/hooks.js` | Único ponto que os arquivos do upstream chamam. Cada função captura os próprios erros |
| `scripts/teamsty-check-hooks.mjs` + `scripts/teamsty-hooks.json` | Checagem dos ganchos e dos nomes do upstream (`npm run teamsty:check`) |
| `scripts/teamsty-upstream-version.mjs` | Versão do upstream em que a `HEAD` se baseia |
| `scripts/teamsty-icons.sh` + `build/teamsty-icon.svg` | Ícone (provisório) e geração dos PNGs |
| `io.github.mayhmemo.teamsty.appdata.xml` | Metadados AppStream e notas de release do Teamsty |
| `tests/unit/teamsty*.test.js` | Testes do Teamsty |
| `.github/workflows/teamsty-*.yml` | CI, sync semanal e release |

Os workflows do upstream continuam no repositório (apagá-los geraria conflito), mas ficam **desligados** no GitHub. O **Teamsty sync** desliga, a cada execução, qualquer workflow ativo que não seja `teamsty-*`, inclusive os que o upstream criar no futuro.

## Configuração única do repositório

1. **Token do sync:** crie um *fine-grained personal access token* só para `mayhmemo/teamsty`, com **Contents**, **Pull requests**, **Workflows** e **Actions** em *Read and write*. Salve-o como secret `TEAMSTY_SYNC_TOKEN` (`gh secret set TEAMSTY_SYNC_TOKEN -R mayhmemo/teamsty`). Ele é necessário porque o `GITHUB_TOKEN` padrão não consegue enviar mudanças em `.github/workflows/` (o upstream muda esses arquivos com frequência) e porque PRs abertos com ele não disparam o Teamsty CI.
2. **`gh` local:** rode `gh repo set-default mayhmemo/teamsty` no clone. Com um remoto chamado `upstream`, o `gh` escolheria o repositório original.
3. **Permissões de Actions no fork.** Em forks, o GitHub registra os workflows com atraso, às vezes só depois de um push na `main`. Um push na `main` também dispara os workflows do upstream (o `build.yml` publica release e o `release-please` abre PRs de versão). Por isso:
   - antes de qualquer merge na `main` de um fork novo: `gh api -X PUT repos/mayhmemo/teamsty/actions/permissions -F enabled=true -f allowed_actions=local_only`. Assim nenhuma action externa roda, e os workflows do upstream falham na partida, sem efeito;
   - depois do merge, desligue todos os workflows que não são `teamsty-*` (`gh workflow disable …`, confira com `gh workflow list --all`) e deixe só as actions do próprio GitHub: `allowed_actions=selected`, com `github_owned_allowed=true`, `verified_allowed=false` e `patterns_allowed=[]`. São as únicas que os workflows do Teamsty usam.
   - Workflows do upstream disparados por release (`snap-release`, `flathub-beta-bump`, `flatpak-smoke`) só são registrados no primeiro evento de release. O `snap-release` fica bloqueado pela permissão de actions, e os outros falham por falta de segredos. O sync semanal desliga todos depois.

## Ganchos no código do upstream

Todo trecho do Teamsty em arquivo do upstream fica assim:

```js
// TEAMSTY-HOOK: identity-dbus
const DEFAULT_BUS_NAME = require("../teamsty/identity").dbusName;
// TEAMSTY-HOOK-END
```

O `package.json` não aceita comentários: lá o gancho `branding` é conferido por valor (nome, appId, publicação).

Ganchos atuais (fonte: `scripts/teamsty-hooks.json`):

| Gancho | Arquivo | Para quê |
|---|---|---|
| `identity-app`, `identity-desktop-name` | `app/index.js` | Nome do app e do `.desktop` |
| `identity-etc`, `identity-etc-log`, `identity-etc-export` | `app/config/index.js` | `/etc/teamsty/config.json` |
| `identity-idle-default`, `identity-mqtt` | `app/config/options.js` | Defaults do arquivo de inatividade e do MQTT |
| `identity-idle` | `app/idle/monitor.js` | Fallback do arquivo de inatividade |
| `identity-dbus` | `app/dbus/controlService.js` | Nome D-Bus |
| `identity-desktop`, `identity-jobview-name` | `app/downloadManager/jobViewEmitter.js` | Nome e ícone no progresso de downloads (KDE) |
| `identity-menu` | `app/menus/appMenu.js` | Título do menu |
| `menu` | `app/menus/appMenu.js` | Item "Teamsty…" (`Ctrl+Shift+,`) no menu e na bandeja |
| `identity-icon` | `app/menus/themeIcon.js` | Nome do ícone personalizado do lançador |
| `identity-title` | `app/mainAppWindow/browserWindowManager.js` | Título da janela |
| `identity-test-dbus`, `identity-test-theme-menu`, `identity-test-theme-icon` | `tests/unit/…` | Testes do upstream que fixavam os nomes antigos |
| `ipc-test-allowlist` | `tests/unit/ipcValidator.test.js` | Canais `teamsty:*` são liberados por padrão, não pela lista do upstream |
| `protocols` | `app/index.js` | Só toma os links `msteams://` se a opção "Links do Teams" (aba Sobre) estiver ligada |
| `branding` | `package.json` | Nome, `desktopName`, appId, publicação |
| `appdata-release-info`, `appdata-debian` | `scripts/generate*.js` | Notas de release a partir do appdata do Teamsty |
| `main-init` | `app/index.js` | Inicialização do Teamsty no processo principal |
| `preload` | `app/browser/preload.js` | Inicialização do lado da página |
| `frames` | `app/mainAppWindow/index.js` | Iframes da janela principal |
| `profiles` | `app/mainAppWindow/profileViewManager.js` | Iframes dos perfis secundários; lembra qual perfil é cada página (armazenamento por perfil dos plugins) |
| `profiles-descendants` | `app/mainAppWindow/profileViewManager.js` | Pop-outs de um perfil secundário contam como desse perfil |
| `ipc` | `app/security/ipcValidator.js` | Libera canais `teamsty:*` |
| `ipc-sender` | `app/security/ipcValidator.js` | Canais `teamsty:*` só respondem a páginas do app (exceto `teamsty:page:*`) |

Nomes do upstream que **ficaram** de propósito estão na `allow` do `teamsty-hooks.json`, cada um com o motivo.

## Plugins

Plugins oficiais ficam em `app/teamsty/plugins/<id>/`, vêm com o app e são revisados. O `exemplo` é a referência viva de tudo abaixo.

### Formato

`plugin.json` (validado por `app/teamsty/main/plugins/manifest.js`):

| Campo | Regra |
|---|---|
| `id` | `[a-z0-9][a-z0-9-]{1,31}`, igual ao nome da pasta |
| `name`, `version` | Obrigatórios |
| `description`, `authors` | Opcionais |
| `apiVersion` | `1`. Outro valor: "Requer uma versão mais nova do Teamsty" |
| `page` | JS da parte que roda dentro do Teams |
| `native` | JS da parte que roda no processo principal |
| `styles` | Lista de CSS injetados com o plugin ligado |
| `assets` | Pastas que a página pode ler com `ctx.assetUrl` |
| `frames` | `"main"` (padrão) ou `"all"` |
| `settings` | `{ chave: { type, label, default, options? } }`, com `type` `boolean`, `string` (até 1000 caracteres), `number` ou `select`. A janela gera o formulário sozinha |
| `requiresReload` | `true` mostra "Recarregar o Teams" ao ligar ou desligar |

Todo caminho precisa ficar dentro da pasta do plugin (links simbólicos para fora são recusados).

### Parte nativa (`native`)

```js
module.exports = {
  start(ctx) { /* até 5 s */ },
  stop() { /* até 5 s */ },
};
```

`ctx`:

- `expose({ metodo(call, ...args) {} })`: métodos que a página chama. `call` traz `caller.profileId`, `profileStorage` e `profileSecrets` do perfil que chamou;
- `emit(evento, dados)` para todas as páginas, `emitTo(perfil, evento, dados)` para um perfil;
- `storage` e `secrets` globais (`get(chave, padrão)`, `set`, `delete`). `secrets` usa o `safeStorage` do Electron e falha com `secrets-unavailable` sem chaveiro;
- `fetch` (rede do Electron), `cacheDir`, `settings.get()`/`settings.onChange(fn)`, `log.info/warn/error`.

Uma exceção no `start` marca o plugin com "Falhou ao iniciar" e não afeta os outros. Um método que lança erro chega à página com o código `plugin-error`.

### Parte de página (`page`)

Exporta `start(ctx)` e `stop()`. `ctx`:

- `native.call(metodo, ...args)` (Promise; erro com `code` `not-available` ou `plugin-error`) e `native.on(evento, fn)`;
- `settings.get()`/`settings.onChange(fn)`, ao vivo;
- `injectCSS(css)`, `assetUrl(caminho)` (vira `data:` URL), `observe(seletor, fn)` (para cada elemento que aparece, com um único `MutationObserver` para todos os plugins), `log`.

Tudo que o `ctx` registra é desfeito ao desligar. Regras da página:

- O Teams exige **Trusted Types**: nada de `innerHTML` ou scripts inline. Monte o DOM com `createElement` e `textContent`. Imagens `data:` e `blob:` funcionam;
- O preload divide o mundo JS com a página (`contextIsolation: false`). Todo arquivo começa com `"use strict"` e nada vai para `window`;
- Uma exceção em `start` ou num callback marca "Falhou na página". O plugin não é reiniciado até ser desligado e ligado de novo.

### Modo seguro

Abrir com `--teamsty-safe-mode`, ou duas aberturas seguidas que não chegam a 20 s, desliga plugins e temas sem perder nada salvo. A janela do Teamsty mostra uma faixa com "Sair do modo seguro". O estado fica em `<userData>/teamsty-startup.json`.

### Onde ficam os dados

Em `<userData>/teamsty-plugins/<id>/`:

- `storage.json` e `secrets.json` (globais);
- `cache/`;
- `profiles/<perfil>/storage.json` e `profiles/<perfil>/secrets.json`.

Quais plugins estão ligados e as configurações ficam em `<userData>/teamsty.json`.

## Como sincronizar com o upstream

Toda segunda-feira o workflow **Teamsty sync** espelha `upstream/main` na branch `upstream-sync` e abre (ou atualiza) o PR "Sync com o teams-for-linux X.Y.Z". O **Teamsty CI** roda sobre o resultado do merge. Não faça commits na `upstream-sync`: ela é sobrescrita a cada semana.

- **Sem conflito e CI verde:** faça o merge com **Create a merge commit**. Nunca use squash nem rebase: o histórico do upstream precisa entrar inteiro para os próximos merges funcionarem.
- **Com conflito** (o PR fica como rascunho, com a lista de arquivos):

  ```sh
  git fetch upstream
  git checkout -b sync/$(date +%F) origin/main
  git merge upstream/main
  # resolva os conflitos
  npm run lint && npm run test:unit && npm run teamsty:check
  git push -u origin HEAD   # e abra um PR para a main (merge commit)
  ```

### Conflitos esperados

- **`"version"` no `package.json` e no `package-lock.json`** (4 linhas), a cada release do upstream: mantenha sempre a versão do Teamsty.
- **Trechos entre marcadores:** mantenha o gancho e reaplique em volta dele a mudança que o upstream fez.
- Se o `teamsty:check` acusar `identity literal`, o upstream criou um nome fixo novo. Troque-o por um valor do `identity.js` (com marcador) ou, se ele não atrapalhar rodar os dois apps juntos, inclua na `allow` com o motivo.
- Se acusar `missing hook`, o upstream mexeu no trecho em volta do gancho: recoloque o gancho no lugar equivalente.

## Como lançar uma versão

1. Suba `version` no `package.json` e no `package-lock.json` (`npm version X.Y.Z --no-git-tag-version`).
2. Adicione um `<release version="X.Y.Z" date="AAAA-MM-DD">` no topo de `io.github.mayhmemo.teamsty.appdata.xml`, com as novidades. Sem isso, o build falha.
3. Commit, merge na `main`, depois `git tag vX.Y.Z && git push origin vX.Y.Z`.
4. O workflow **Teamsty release** gera os pacotes Linux x64, publica a release e anota "Baseado no teams-for-linux X.Y.Z".

## Ambiente local

- `npm ci` não baixa mais o binário do Electron. Rode `npx install-electron --no` depois.
- Atrás de proxy com certificado próprio: `NODE_OPTIONS=--use-system-ca npx install-electron --no` (o mesmo vale para `npm run pack`).
- Não grave logs dentro do repositório durante `npm run pack`: o build empacota o repositório inteiro (herdado do upstream), e um arquivo crescendo durante o empacotamento corrompe o `app.asar`.
- Os docs gerados do upstream (`npm run generate-config-docs`) **não** são regenerados no fork, para não criar conflito em `docs-site/`.

## Falhas herdadas do upstream

Nenhuma na linha de base (upstream `4aec1c13`: lint ok, 1500 testes unitários passando).
