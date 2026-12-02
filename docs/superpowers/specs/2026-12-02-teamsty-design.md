# Teamsty: design

> Data: 2026-12-02 · Status: rascunho para aprovação
> Este arquivo vai para `docs/superpowers/specs/` do fork assim que o repositório existir.

## 1. Intenção

Teamsty é um fork do [teams-for-linux](https://github.com/IsmaelMartinez/teams-for-linux) que faz pelo Teams o que o Vencord faz pelo Discord: **temas e plugins criados pela comunidade**, ligados e desligados pelo usuário.

O ponto central é **continuar recebendo as atualizações e correções do projeto original**. O upstream é muito ativo (~50 commits entre setembro e dezembro de 2026, releases automáticas via release-please), então o fork precisa ser barato de manter atualizado para sempre, e não só no primeiro dia.

O primeiro plugin é o **Decor**: decorações em volta dos avatares, portado da extensão `teams-decor` (`~/Code/Home/teams-decor`) e compatível com ela.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Fazer merge do upstream com conflitos restritos a poucas linhas conhecidas.
- Ter um sistema de plugins com uma parte que roda na página do Teams, uma parte nativa (processo principal), armazenamento, mensagens entre as duas partes, CSS, assets e painel de configurações.
- Ter temas por arquivo local e por link, vários ativos ao mesmo tempo, com recarga automática e um editor de CSS rápido ("QuickCSS").
- Ter uma janela própria do Teamsty para gerenciar plugins e temas.
- Ter o plugin Decor funcionando e interoperando com a extensão do navegador.

**Não-objetivos (v1)**
- Loja ou catálogo online de plugins e temas.
- Injetar a tela de configurações dentro das configurações do próprio Teams.
- Converter os ~25 "tools" existentes do upstream (`app/browser/tools/`) em plugins do Teamsty.
- Contas pessoais (`8:live:`) no Decor, mantendo o escopo da extensão.

**Anti-objetivos** (falharia mesmo "funcionando")
- Fork que vai ficando para trás porque cada merge vira dor de cabeça.
- Mudanças do Teamsty espalhadas por arquivos do upstream.
- Plugin com bug que impede login, chamadas ou abertura do Teams sem que o usuário tenha uma saída (modo seguro).
- Plugin de terceiros rodando sem que o usuário tenha optado conscientemente por isso. Teams é quase sempre conta corporativa.
- Teamsty que se auto-atualiza para o teams-for-linux original, ou que conflita com ele instalado lado a lado.

## 3. Restrições

- **Licença GPL-3.0-or-later** (herdada). O `teams-decor` é MIT, compatível.
- **A janela do Teams roda com `contextIsolation: false` e `sandbox: false`** (`app/mainAppWindow/browserWindowManager.js:130`). Todo código de página, incluindo o do Teamsty, divide o mesmo contexto JS com o Teams. Qualquer coisa exposta em `window` é visível para scripts da página.
- **O IPC passa por allowlist** (`app/security/ipcSecurity.js` + `ipcValidator.js`). Os canais do Teamsty precisam ser liberados.
- **O Teams V2 renderiza boa parte em iframes.** O preload roda só no frame principal, e o upstream injeta nos iframes via `did-frame-finish-load` + `webFrameMain.executeJavaScript` (`app/mainAppWindow/index.js:1070`, `app/customCSS/index.js`).
- **Há multiperfil**: `profileViewManager.js` cria views que usam o mesmo `app/browser/preload.js`. O gancho do preload cobre o frame principal das duas, mas os iframes das views de perfil precisam de um gancho próprio (`profiles`, 5.1), porque elas não ligam `did-frame-finish-load`.
- **O DOM do Teams muda sem aviso.** Plugins que dependem de seletores exigem manutenção e precisam falhar em silêncio.
- **O upstream é CommonJS puro, sem bundler**, com testes em `node --test` e Playwright.

## 4. Abordagens consideradas

### 4.1 Relação com o upstream (decisão: fork com pasta isolada)

| | Como funciona | Trade-off |
|---|---|---|
| **1. Fork + `app/teamsty/` + poucos ganchos** ✅ | O upstream entra como remoto, o Teamsty vive numa pasta própria e mexe em ~13 pontos de uma linha cada no upstream (ver 5.1 e 5.2) | O git faz o trabalho e os conflitos ficam pequenos e previsíveis. Gera pacotes próprios |
| 2. Repositório separado + patches no build | Script baixa o upstream e aplica `.patch` | Patches quebram em silêncio e exigem um sistema de build próprio |
| 3. Injetor estilo Vencord | Modifica o teams-for-linux instalado | Updates de graça, mas não funciona em Snap/Flatpak, quebra a cada update e o fuse de integridade do asar o inviabiliza |

Escolhida a 1 pelo usuário.

### 4.2 Modelo de plugins (decisão: híbrido)

| | Como funciona | Trade-off |
|---|---|---|
| A. Estilo Vencord | Plugins só no repositório, via PR revisado | Seguro e simples. O mantenedor revisa tudo e plugins pessoais exigem recompilar |
| B. Estilo BetterDiscord | Qualquer plugin instalável pela interface | Ecossistema rápido, mas risco alto em conta corporativa |
| **C. Híbrido** ✅ | Oficiais embutidos e revisados. Externos só com "Modo desenvolvedor" + aviso | Segurança do A, e quem cria plugin testa sem recompilar |

Escolhida a C pelo usuário. Temas, em qualquer modelo, são livres (arquivo ou link), como no Vencord.

## 5. Repositório e sincronização com o upstream

- **Fork no GitHub em `github.com/mayhmemo/teamsty`**, a partir do `IsmaelMartinez/teams-for-linux`, com o remoto `upstream` apontando para o original.
- **A `main` do Teamsty recebe o upstream por `git merge`** (não rebase), para preservar o histórico e permitir merges recorrentes sem reescrever nada.
- **CI semanal de sincronização:** faz `git merge upstream/main` numa branch, roda lint, testes unitários e a checagem de ganchos (abaixo), e abre PR. Se houver conflito, o PR abre como rascunho com a lista de arquivos.
- **Versão:** o Teamsty tem numeração própria em semver comum, começando em `0.1.0` (decisão do usuário). A versão do upstream de base **não** entra no número. Um sufixo `-algo` faria do número um pré-lançamento no semver, e o electron-updater trata pré-lançamentos de forma especial. A versão de base aparece na tela "Sobre" e nas notas de cada release ("baseado no teams-for-linux 2.33.1"). O builder decide como registrá-la no build (por exemplo, um campo `teamsty.upstreamVersion` no `package.json` ou um arquivo gerado no release). Mudanças que quebram plugins sobem o número principal (ou o do meio, enquanto for `0.x`), e o `apiVersion` dos plugins acompanha.
- O release-please do upstream fica desligado no fork, substituído por um fluxo de release do Teamsty.

### 5.1 Pontos de ligação no código do upstream ("ganchos")

Todo trecho do Teamsty em arquivo do upstream fica entre os marcadores `// TEAMSTY-HOOK: <nome>` e `// TEAMSTY-HOOK-END`, com o mínimo possível de código (normalmente um `require` + uma chamada). Um script `scripts/teamsty-check-hooks.mjs` confere que todos os ganchos esperados existem; ele roda no CI e depois de cada merge.

| Gancho | Arquivo do upstream | O que faz |
|---|---|---|
| `main-init` | `app/index.js` | `require('./teamsty/main').init({ app, ipcMain, config })` depois do `app.ready` |
| `preload` | `app/browser/preload.js` (fim) | `require('../teamsty/page').init(config)`: carrega a parte de página dos plugins no frame principal |
| `frames` | `app/mainAppWindow/index.js` (`onDidFrameFinishLoad`) | Repassa cada iframe para o Teamsty injetar temas e o código de página dos plugins com `frames: "all"` |
| `ipc` | `app/security/ipcValidator.js` | Libera o prefixo de canal `teamsty:` |
| `menu` | `app/menus/` | Item "Teamsty…" que abre a janela do Teamsty |
| `branding` | `package.json` | `name`, `productName`, `appId`, `publish` (releases do fork), ícones |
| `profiles` | `app/mainAppWindow/profileViewManager.js` | Liga `did-frame-finish-load` das views de perfil ao Teamsty, para temas e plugins chegarem aos iframes dos perfis secundários |
| `identity-*` | ver 5.2 | Troca nomes fixos do upstream por valores de `app/teamsty/identity.js` |

### 5.2 Rodar junto com o teams-for-linux

**Requisito do usuário:** o Teamsty e o teams-for-linux precisam poder estar **instalados e abertos ao mesmo tempo**.

Identidade separada:
- `appId`, nome e diretório de dados próprios (`~/.config/Teamsty`). Isso também separa o *single-instance lock* do Electron.
- Consequência aceita: o usuário faz login de novo no Teamsty.
- O auto-update aponta só para as releases do fork.

Todos os nomes vêm de um único módulo, `app/teamsty/identity.js`. Cada ponto do upstream vira um gancho de uma linha, que troca o literal por esse valor:

| Gancho | Arquivo | Nome no upstream → Teamsty |
|---|---|---|
| `identity-app` | `app/index.js` | `app.setName("Teams for Linux")` / `setDesktopName("teams-for-linux.desktop")` → `Teamsty` / `teamsty.desktop` |
| `identity-dbus` | `app/dbus/controlService.js` | `com.github.IsmaelMartinez.teams_for_linux` → `com.github.mayhmemo.teamsty` |
| `identity-etc` | `app/config/index.js` | `/etc/teams-for-linux/config.json` → `/etc/teamsty/config.json` |
| `identity-idle` | `app/idle/monitor.js` | `/tmp/teams-for-linux-idle-state-$USER` → `/tmp/teamsty-idle-state-$USER` |
| `identity-mqtt` | `app/config/options.js` | `clientId: "teams-for-linux"` → `"teamsty"` |
| `identity-desktop` | `app/downloadManager/jobViewEmitter.js` | desktop ID → `teamsty.desktop` |

O builder deve procurar outros literais `teams-for-linux` / `teams_for_linux` com efeito em runtime (`grep`) e tratá-los do mesmo jeito. O `teamsty-check-hooks` passa a acusar literais novos desse tipo que apareçam em merges do upstream.

**Links `msteams://`** *(decisão do autor)*: o Teamsty não se registra como manipulador padrão na instalação. Ele oferece isso como opção na janela do Teamsty, para não roubar os links de quem usa os dois.

Se o upstream aceitar no futuro um gancho oficial para carregar código extra, os ganchos `main-init`, `preload` e `frames` se reduzem a esse ponto. Isso é opcional e fica para a fase 5.

## 6. Estrutura de `app/teamsty/`

```
app/teamsty/
  main/            processo principal: PluginManager, ThemeManager, janela de configurações,
                   IPC teamsty:*, armazenamento, modo seguro
  page/            roda no contexto do Teams: carregador da parte de página, API ctx
  settings-ui/     janela do Teamsty (HTML/JS, contextIsolation: true, sandbox: true, preload próprio)
  plugins/         plugins oficiais (um diretório por plugin)
    decor/
  shared/          utilitários comuns às duas partes
```

## 7. Plugins

### 7.1 Formato

Cada plugin é um diretório com um `plugin.json`:

```json
{
  "id": "decor",
  "name": "Decor",
  "description": "Decorações em volta dos avatares.",
  "version": "1.0.0",
  "authors": ["…"],
  "apiVersion": 1,
  "page": "page.js",
  "native": "native.js",
  "styles": ["style.css"],
  "assets": ["decorations/"],
  "frames": "all",
  "settings": { "...": "esquema simples, ver 7.4" },
  "panel": "panel.html"
}
```

`page`, `native`, `styles`, `assets`, `settings` e `panel` são opcionais. `apiVersion` permite recusar plugins incompatíveis com uma mensagem clara.

### 7.2 Origem e confiança

- **Oficiais:** `app/teamsty/plugins/`, vêm no pacote e entram por PR revisado. Todos vêm **desligados** por padrão.
- **Externos:** `~/.config/Teamsty/plugins/<id>/`. Só são lidos com o **Modo desenvolvedor** ligado, que exige confirmação explícita com um aviso sobre o acesso total à sessão do Teams. Na lista, aparecem com o selo "não revisado". Plugins externos com parte `native` mostram um segundo aviso ao serem ativados.

### 7.3 API

Cada parte recebe um objeto `ctx` no `start(ctx)` e pode exportar `stop()`. Toda função devolvida/registrada é limpa automaticamente no `stop`.

**Parte de página** (`page.js`, contexto do Teams):
- `ctx.native.call(method, ...args)`: chama um método exposto pela parte nativa (Promise).
- `ctx.native.on(event, fn)`: eventos enviados pela parte nativa.
- `ctx.settings.get()` / `ctx.settings.onChange(fn)`.
- `ctx.injectCSS(css)`: devolve uma função de remoção.
- `ctx.assetUrl(path)`: URL de um asset do plugin, utilizável apesar da CSP do Teams (o builder decide entre `data:` URL ou um protocolo próprio registrado no Electron).
- `ctx.observe(selector, fn)`: um helper sobre um MutationObserver compartilhado, para os plugins não criarem um observer cada.
- `ctx.log`.

**Parte nativa** (`native.js`, processo principal):
- `ctx.expose({ metodo: fn })`: o que a página pode chamar.
- `ctx.emit(event, data)`: envia um evento para as páginas (todos os frames e perfis).
- `ctx.storage`: chave-valor persistente por plugin (arquivo JSON por plugin).
- `ctx.secrets`: chave-valor cifrado com `safeStorage` do Electron.
- `ctx.fetch`: `net.fetch` do Electron (sem CORS/CSP da página).
- `ctx.cacheDir`: diretório de cache por plugin.
- `ctx.settings`, `ctx.log`.

**Código de página nos iframes** *(decisão do autor)*: o preload não roda em iframes, e código injetado com `executeJavaScript` não tem acesso a `ipcRenderer`. A fase 2 começa com um teste rápido para descobrir se os iframes do Teams V2 são da mesma origem do frame principal.
- **Se forem:** o preload do frame principal roda a parte de página dos plugins dentro deles por closures (`iframe.contentWindow`), sem gancho novo.
- **Se não forem:** liga `nodeIntegrationInSubFrames` para o preload do Teamsty rodar em cada frame. Isso custa um gancho a mais em `browserWindowManager.js` e outro em `profileViewManager.js`.

Em nenhum caso a ponte passa por `postMessage` ou por global visível na página.

**Segurança da ponte:** como `contextIsolation` está desligado, a parte de página do Teamsty **não** coloca nada em `window`. O `ctx` vive em closures do preload, e um plugin só consegue chamar os métodos que a sua própria parte nativa expôs. Os canais `teamsty:*` validam o `id` do plugin e se ele está ativo.

### 7.4 Configurações

- `settings` no `plugin.json` gera o formulário automaticamente (tipos: booleano, texto, número, seleção). Cobre a maioria dos plugins.
- `panel` (opcional) é uma página HTML própria, mostrada na janela do Teamsty dentro de um `<webview>`/iframe isolado, com acesso apenas a `ctx.native` e `ctx.settings` do próprio plugin. O Decor precisa disso (grade de decorações, backup da chave).

### 7.5 Perfis

Plugins e temas funcionam em **todos os perfis** (contas) já na v1.
- **Globais (iguais em todos os perfis):** quais plugins e temas estão ligados, as configurações dos plugins e o QuickCSS.
- **Por perfil:** dados que pertencem a uma conta. `ctx.storage` e `ctx.secrets` ganham uma variante `ctx.profileStorage` / `ctx.profileSecrets`, chaveada pelo id do perfil (partição) de quem chamou. Na parte nativa, cada chamada vinda da página traz `ctx.caller.profileId`.
- `ctx.emit` vai para todos os perfis, e `ctx.emitTo(profileId, …)` para um só.

### 7.6 Ciclo de vida e falhas

- Ligar e desligar sem reiniciar sempre que possível. Se o plugin declarar `"requiresReload": true`, a interface oferece "Recarregar o Teams".
- Erros em `start`/`stop` e em callbacks são isolados (try/catch). O plugin é marcado com erro na lista, e o Teams segue funcionando.
- **Modo seguro:** iniciar com `--teamsty-safe-mode`, ou se o app fechar com erro 2 vezes seguidas na inicialização, sobe sem plugins e temas e avisa na janela do Teamsty.

## 8. Temas

- **Fontes:** os temas embutidos do upstream (`app/customCSS/themes.js`), arquivos `.css` em `~/.config/Teamsty/themes/` e links (URL baixado e guardado em cache, com botão "atualizar").
- **Vários temas ativos ao mesmo tempo**, na ordem da lista. Mais o **QuickCSS**: um editor de texto simples na janela do Teamsty, aplicado por último.
- **Recarga automática** quando um arquivo local muda (`fs.watch`), sem recarregar o Teams.
- **Injeção** em todos os frames, com a mesma técnica do `customCSS` do upstream (elemento `<style id="teamsty-theme-…">`). A camada do Teamsty é aplicada depois do tema configurado no upstream, sem substituí-lo.
- Metadados opcionais no topo do CSS (`/** @name … @author … @description … */`, como no Vencord e no BetterDiscord) para mostrar nome e autor.

## 9. Janela do Teamsty

- É uma `BrowserWindow` própria, com `contextIsolation: true`, `sandbox: true` e preload próprio.
- Abre pelo menu, pela bandeja, por um atalho e por um botão discreto injetado na barra do Teams. O botão falha em silêncio se o seletor sumir.
- Seções:
  - **Plugins:** busca, liga/desliga, configurações e selo oficial/não revisado.
  - **Temas:** lista, ordem, adicionar arquivo/link, QuickCSS.
  - **Desenvolvedor:** modo desenvolvedor, abrir pasta de plugins, recarregar plugins, logs.
  - **Sobre:** versão do Teamsty e versão do upstream de base.
- O estilo visual fica a critério do builder (seguir a aparência clara/escura do sistema).

## 10. Plugin Decor

Porte da extensão `teams-decor` 0.2.4, **compatível com ela**: o mesmo servidor (Cloudflare Worker), o mesmo protocolo assinado `teams-decor:v1`, o mesmo cálculo de `userHash` e a mesma consulta por prefixo. Quem usa a extensão e quem usa o Teamsty vê as decorações uns dos outros.

| Extensão | Teamsty |
|---|---|
| `content.js` (todos os frames) | `page.js` com `frames: "all"`. `chrome.runtime.sendMessage` vira `ctx.native.call` e `chrome.storage.onChanged` vira `ctx.native.on` |
| `background.js` | `native.js`. A chave ECDSA fica em `ctx.secrets` (JWK cifrado com `safeStorage`) em vez de IndexedDB; o cache de imagens fica em `ctx.cacheDir` em disco (mesmos limites: 150 MB / 300 imagens, LRU); as chamadas usam `ctx.fetch`; o cache de prefixos fica em memória (TTL de 4 min) |
| `popup` + `options` | `panel.html`: escolher decoração, endereço do servidor (+ "Salvar e testar" via `/health`), exportar/importar chave, código do usuário, impressão digital da chave |
| `decorations/` + `catalog.json` | Assets do plugin |

- **Backup:** o formato do arquivo é idêntico (PBKDF2-SHA-256 600k + AES-GCM-256). Importar o backup da extensão traz a mesma identidade.
- **Código compartilhado:** `extension/lib/` (ids, signing, backup, images, server, catalog-cache, image-memo) é a fonte única. Ele é copiado para `app/teamsty/plugins/decor/lib/` por um script `scripts/sync-decor-lib.mjs`, que registra o commit de origem do `teams-decor`. Nada é editado à mão na cópia. Adaptações de ambiente (IndexedDB, `chrome.*`) ficam em módulos do plugin, não no `lib/`. Se algum módulo de `lib/` depender de API de navegador, ele é ajustado no `teams-decor` para receber a dependência injetada. *(Decisão do autor; um pacote npm seria a alternativa se a cópia incomodar.)*
- **Servidor padrão:** como na extensão, vazio por padrão, configurado pelo usuário.
- O GUID do usuário vem do mesmo `[data-tid="me-control-avatar"]`, separado por perfil.
- **A chave e o backup são por perfil** (`ctx.profileSecrets`), porque cada perfil é uma conta com outro GUID. O painel mostra de qual perfil é a identidade que está sendo editada.

## 11. Marca

- O nome vem de **Teams + Tasty**. A ideia do usuário para o ícone é **uma boca com a língua para fora**.
- Ainda não há ícone. A fase 0 usa um ícone provisório (SVG simples nessa linha, exportado nos tamanhos que o electron-builder pede). O ícone definitivo é uma tarefa à parte, sem bloquear nenhuma fase.

## 12. Distribuição

- Releases no GitHub do fork, com os mesmos alvos do upstream (AppImage, deb, rpm, tar.gz; Windows/macOS se o build do upstream continuar funcionando sem esforço extra). Snap e Flatpak ficam fora da v1.
- O auto-update (`electron-updater`) aponta para as releases do fork.

## 13. Fases

| Fase | Entrega | Pronto quando |
|---|---|---|
| 0. Fork | Fork em `mayhmemo/teamsty`, remoto upstream, branding/appId/publish, ícone provisório, `identity.js` + ganchos de identidade, ganchos vazios, `teamsty-check-hooks`, CI de sync | Teamsty e teams-for-linux abrem ao mesmo tempo sem interferir, e um merge de teste do upstream conflita só nos ganchos (ou não conflita) |
| 1. Temas + janela | Janela do Teamsty, ThemeManager, QuickCSS, temas por link | Tema local recarrega ao salvar, inclusive nos iframes |
| 2. Runtime de plugins | Teste dos iframes (7.3), PluginManager, API `ctx` (página + nativa, perfis), formulário automático, modo seguro, plugin de exemplo | O plugin de exemplo liga/desliga sem reiniciar em todos os perfis, e um erro nele não derruba o Teams |
| 3. Decor | Porte completo + `sync-decor-lib` | Decoração escolhida no Teamsty aparece na extensão e vice-versa, e o backup da extensão importa no Teamsty |
| 4. Plugins externos | Modo desenvolvedor, pasta de plugins, avisos, recarregar | Um plugin externo carrega só depois do aceite do aviso |
| 5. (Opcional) Upstream | PR propondo um gancho oficial de extensão no teams-for-linux | — |

## 14. Decisões deixadas para quem construir

- Nomes exatos de funções/eventos da API, desde que cubram a seção 7.3.
- Como servir assets apesar da CSP (`data:` vs protocolo próprio).
- Visual da janela do Teamsty.
- Como os testes se dividem (unitários em `node --test` e e2e no Playwright, como o upstream).
- Formato exato do esquema de `settings`.

## 15. Riscos

- **Mudanças grandes no upstream** em `preload.js`, `index.js` ou na injeção de frames podem mover os ganchos. A checagem de ganchos e o CI semanal detectam isso cedo.
- **DOM do Teams** quebra seletores de plugins (Decor incluído). Falhar em silêncio e corrigir depois.
- **Plugins externos** em conta corporativa. Mitigado pelo modo desenvolvedor + avisos, sem eliminar o risco.
- **Políticas corporativas:** alguns tenants podem não gostar de clientes modificados. Nada técnico a fazer além de documentar.
