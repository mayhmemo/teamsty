# Teamsty fase 4: plugins externos — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Quem cria um plugin testa sem recompilar. O Teamsty lê plugins de `~/.config/Teamsty/plugins/<id>/`, mas **só** com o modo desenvolvedor ligado e depois de um aviso aceito. A janela ganha a seção Desenvolvedor: modo desenvolvedor, abrir a pasta, recarregar os plugins e logs.

**Architecture:**
- **`plugins/discovery.js` (novo):** lê as duas pastas. Diz a origem de cada plugin (`official` ou `external`) e separa as pastas externas recusadas.
- **Gerenciador:**
  - o modo desenvolvedor, salvo em `store` (`developer.enabled`);
  - `reload()`, que reconstrói a lista e reinicia os plugins ligados com código novo;
  - uma `revision` por plugin, que faz a página reiniciar a parte de página.
- **`logBuffer.js` (novo):** guarda em memória as últimas linhas de log dos plugins.
- **Avisos:** são diálogos nativos do processo principal (`dialog.showMessageBox`). Assim a janela não consegue pular o aceite.
- **Ganchos:** nenhum gancho novo no código do upstream. Tudo fica em `app/teamsty/`.

**Tech Stack:** Electron 45, CommonJS, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-02-teamsty-design.md`:
- §4.2 (modelo híbrido);
- §7.2 (origem e confiança);
- §9 (seção Desenvolvedor);
- §13, fase 4: "Um plugin externo carrega só depois do aceite do aviso".

**Repositório:** `teamsty`, branch `teamsty/fase4`, a partir de `main` (`72287af`).

## Global Constraints

- **Pasta externa:** `path.join(app.getPath("userData"), "plugins")`, ou seja, `~/.config/Teamsty/plugins/` no Linux. O Teamsty só cria a pasta ao "Abrir pasta de plugins".
- **Modo desenvolvedor desligado:**
  - a pasta externa não é nem listada;
  - um plugin externo nunca inicia, nem a parte nativa nem a de página.
- **Ligar o modo desenvolvedor** exige aceitar o aviso 1. Ao desligar, todo plugin externo é parado e sai da lista de ligados. Ao religar, nenhum externo volta ligado sozinho.
- **Ligar um plugin externo com `native`** exige aceitar o aviso 2, a cada vez que ele é ligado.
- **Selos na lista:**
  - oficiais: "Oficial";
  - externos: "Não revisado", com estilo de alerta.
- **Conflito de id:** o oficial vence. A pasta externa vai para a lista de ignorados com o motivo "Já existe um plugin oficial com esse id".
- **Modo seguro:** continua desligando tudo, inclusive os externos. A seção Desenvolvedor segue disponível.
- **Logs no console:** sem caminhos, URLs, GUIDs nem hashes. Só nome ou código do erro, como hoje.
- **Buffer de logs:**
  - fica só em memória;
  - guarda as linhas que o próprio plugin escreveu com `ctx.log`, e a janela mostra isso sem filtro;
  - máximo de 200 linhas, cada uma com até 500 caracteres.
- **Textos dos avisos** (exatos):
  - **Aviso 1:**
    - título "Ligar o modo desenvolvedor?";
    - mensagem "Plugins externos não são revisados.";
    - detalhe "Um plugin externo roda com acesso total à sua sessão do Teams e ao seu computador: pode ler suas conversas, enviar mensagens em seu nome, ler e gravar seus arquivos e rodar programas. Só instale plugins de quem você confia." (revisado após a revisão final);
    - botões ["Cancelar", "Ligar"], com `defaultId: 0` e `cancelId: 0`.
  - **Aviso 2:**
    - título `Ligar ${name}?`;
    - mensagem "Este plugin tem uma parte nativa.";
    - detalhe "Além da página do Teams, ele roda código no processo principal do Teamsty, o tempo todo enquanto o app estiver aberto. Ligue só se você confia em quem fez o plugin." (revisado após a revisão final);
    - mesmos botões.

## Review Focus

1. **Plugin externo ligado, depois modo desenvolvedor desligado e religado:** o plugin não pode voltar a rodar sem o usuário ligá-lo de novo. (Task 3, `setDeveloperMode`)
2. **"Recarregar plugins" depois de editar `page.js`, `native.js` ou um arquivo que eles fazem `require`:**
   - o código novo roda, nas páginas abertas e no processo principal, sem reiniciar o Teams;
   - não fica instância antiga rodando.
   (Tasks 3 e 4: limpar o `require.cache` da pasta toda e mudar a `revision`)
3. **Pasta externa com lixo:**
   - um arquivo solto, uma pasta sem `plugin.json`, um id diferente do nome da pasta ou um id igual ao de um oficial;
   - a lista mostra os válidos e os ignorados, nada lança, e os oficiais seguem funcionando.
   (Task 2)
4. **Plugin externo cujo `native` lança ou trava:** é marcado "Falhou ao iniciar", a linha aparece nos logs, e o Teams segue. A regra já existe; o teste prova que vale para os externos e que a falha chega ao buffer. (Task 3)
5. **Chamada direta ao IPC `teamsty:plugins:set-enabled` para um externo com `native`:** o aviso 2 aparece mesmo sem passar pela interface. Cancelar não liga. (Task 5)

---

### Task 1: Buffer de logs dos plugins

**Files:**
- Create: `app/teamsty/main/logBuffer.js`
- Modify: `app/teamsty/main/plugins/nativeContext.js` (`createLog` também escreve no buffer)
- Test: `tests/unit/teamstyLogBuffer.test.js`, `tests/unit/teamstyPluginManager.test.js` (um caso)

**Interfaces:**
- Produces:
  - `createLogBuffer({ max = 200, maxText = 500, now = Date.now } = {}) -> { add(level, source, args), list() -> Array<{ time: number, level: "info"|"warn"|"error", source: string, text: string }>, clear() }`;
  - `createNativeContext({ ..., logs })`: `logs` é um buffer opcional, e `ctx.log.info/warn/error` chamam `logs?.add(level, id, args)` além do console.

- [ ] **Step 1: Write the failing tests**

`teamstyLogBuffer.test.js`:
- `guarda em ordem e corta nas 200 mais novas`: 205 `add` → `list().length === 200`, e o primeiro `text` é o da chamada 6;
- `junta os args como texto`: `add("info", "alfa", ["a", 1, { b: 2 }])` → `text === 'a 1 {"b":2}'`;
- um `Error` vira `"<name>: <message>"`;
- um valor circular vira `"[objeto]"`, sem lançar;
- `corta texto longo`: 600 caracteres → `text.length === 500`, terminando em `"…"`;
- `level desconhecido vira info`;
- `list devolve cópia`: mexer no array devolvido não muda o buffer.

`teamstyPluginManager.test.js`: `ctx.log do nativo chega ao buffer`. Um plugin cujo `start` chama `ctx.log.warn("oi")`, com o gerenciador criado com `logs` → `logs.list()` contém `{ level: "warn", source: "<id>", text: "oi" }`. O gerenciador repassa `logs` ao `createNativeContext`; o parâmetro novo é `logs` em `createPluginManager`.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/unit/teamstyLogBuffer.test.js tests/unit/teamstyPluginManager.test.js`
Expected: FAIL (módulo inexistente; o caso novo do gerenciador falha).

- [ ] **Step 3: Implement `logBuffer.js`, `logs` no `nativeContext` e no gerenciador**

- `text` junta os args com espaço:
  - string, como está;
  - `Error`, como `name: message`;
  - qualquer outro valor, com `JSON.stringify` dentro de try/catch.
- O buffer é um array com `shift` quando passa de `max`.

- [ ] **Step 4: Run them to verify they pass**

Run: `npm run test:unit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/teamsty/main/logBuffer.js app/teamsty/main/plugins/nativeContext.js app/teamsty/main/plugins/manager.js tests/unit/teamstyLogBuffer.test.js tests/unit/teamstyPluginManager.test.js
git commit -m "feat(teamsty): buffer de logs dos plugins"
```

### Task 2: Descoberta de plugins oficiais e externos

**Files:**
- Create: `app/teamsty/main/plugins/discovery.js`
- Modify: `app/teamsty/main/plugins/manager.js` (troca `discover` pelo módulo novo, sem mudar o comportamento ainda)
- Test: `tests/unit/teamstyPluginDiscovery.test.js`

**Interfaces:**
- Consumes: `readManifest(dir)` de `manifest.js`.
- Produces:
  - `discoverPlugins({ officialDir, externalDir = null }) -> { plugins: Map<string, { source: "official"|"external", result }>, ignored: Array<{ folder: string, reason: string }> }`;
  - `result` é o retorno de `readManifest`.

- [ ] **Step 1: Write the failing tests**

- `sem externalDir lê só os oficiais`: todos com `source: "official"`, e `ignored` vazio;
- `lê os externos com source external`;
- `externalDir que não existe não lança` → só oficiais;
- `pasta externa com id de oficial vai para ignored`:
  - `ignored` deve ser `[{ folder: "decor", reason: "Já existe um plugin oficial com esse id" }]`;
  - em `plugins.get("decor")`, `source` deve ser `"official"`.
- `arquivo solto é ignorado sem aviso`: um arquivo em `externalDir` não entra em `plugins` nem em `ignored`;
- `pasta externa sem plugin.json entra com result.ok false`:
  - a chave é o nome da pasta, e `source` é `"external"`;
  - `result.error` é `"plugin.json ausente ou inválido"`;
  - ela aparece na lista como inválida, como já acontece com os oficiais.
- `pasta oculta é pulada`: `.git` e `.cache` não aparecem.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/unit/teamstyPluginDiscovery.test.js`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implement `discoverPlugins` and use it in `manager.js`**

- `manager.js` chama `discoverPlugins({ officialDir: pluginsDir })`.
- O resto do gerenciador continua lendo `plugins.get(id).result` no lugar de `plugins.get(id)`.

- [ ] **Step 4: Run the suite**

Run: `npm run test:unit`
Expected: PASS, com os testes do gerenciador intactos.

- [ ] **Step 5: Commit**

```bash
git add app/teamsty/main/plugins/discovery.js app/teamsty/main/plugins/manager.js tests/unit/teamstyPluginDiscovery.test.js
git commit -m "feat(teamsty): descoberta de plugins oficiais e externos"
```

### Task 3: Modo desenvolvedor e recarregar no gerenciador

**Files:**
- Modify: `app/teamsty/main/plugins/manager.js`
- Test: `tests/unit/teamstyPluginManager.test.js`

**Interfaces:**
- Consumes:
  - `discoverPlugins` (Task 2);
  - `logs` (Task 1).
- Produces, no objeto do gerenciador:
  - `createPluginManager({ ..., externalDir, logs, clearRequire })`. `clearRequire(dir)` tira do `require.cache` todo arquivo dentro de `dir`; o padrão é a implementação real, e os testes injetam um registrador.
  - `isDeveloperMode() -> boolean`, que lê `store.get("developer", {}).enabled === true`.
  - `async setDeveloperMode(on: boolean)`:
    - ao ligar: grava, rediscobre com `externalDir` e chama `notify()`;
    - ao desligar: para os nativos externos, tira os ids externos de `enabled`, grava, rediscobre só os oficiais e chama `notify()`.
  - `ignored() -> Array<{ folder, reason }>`: vazio com o modo desligado.
  - `async reload()`:
    - para todos os nativos rodando;
    - chama `clearRequire(dir)` para cada plugin descoberto;
    - rediscobre e limpa `nativeErrors` e `pageErrors`;
    - incrementa a `revision` de todo plugin;
    - chama `startAll()` e `notify()`.
  - `list()`: cada item ganha `source` e `official: source === "official"`.
  - `pagePlugins()`: cada item ganha `revision: number`, que começa em 0.
  - `isExternal(id) -> boolean`, `hasNative(id) -> boolean`: usados pela Task 5.
  - `logFailure` e `reportPageError` também chamam `logs?.add("error", id, [texto])`:
    - na falha de start: `"Falhou ao iniciar (<name>)"`;
    - na falha de stop: `"Falhou ao parar (<name>)"`;
    - na falha de um método: `"Falhou em <method> (<name>)"`;
    - na falha de página: `"Falhou na página"`.
- Ao construir o gerenciador, ele já descobre os externos se o modo estiver ligado no `store`.
- `stopNative` também chama `clearRequire(dir)`, para que ligar e desligar carregue o arquivo de novo.

- [ ] **Step 1: Write the failing tests**

Neste arquivo, `externalDir = path.join(root, "external")`, e o helper `plugin` ganha um parâmetro de pasta.

- **Modo desligado:**
  - `externo não aparece com modo desligado`: `list()` não tem o id;
  - `setEnabled` do externo lança com `code: "invalid"`.
- `ligar o modo lista o externo desligado e com selo`: `list()` tem `{ id: "ext", source: "external", official: false, enabled: false }`.
- `externo só inicia depois de ligado` (o critério da fase):
  - `native.js` registra `start` em `__teamstyTestLog`;
  - o log fica vazio até `setDeveloperMode(true)` e `setEnabled("ext", true)`.
- **Desligar e religar o modo** (Review Focus 1):
  - `desligar o modo para e tira da lista de ligados`: com o externo ligado, depois de `setDeveloperMode(false)`, o log tem `stop`, `store.data.plugins.enabled` não tem `ext`, e `pagePlugins()` não tem `ext`;
  - `religar o modo não religa o externo`: `enabled` continua `false` e não há um novo `start`.
- `oficial continua ligado ao desligar o modo`.
- **Recarregar** (Review Focus 2):
  - `reload pega código novo do nativo`: reescrever `native.js` para registrar `start2` e chamar `reload()` → o log termina em `stop`, `start2`, e `clearRequire` foi chamado com a pasta;
  - `reload sobe a revision`: `pagePlugins()[0].revision` vai de 0 para 1.
- `reload limpa o erro de página`.
- `externo que lança no start é marcado e vai para os logs` (Review Focus 4): `list()` mostra o erro `"Falhou ao iniciar"`, e `logs.list()` tem `{ level: "error", source: "ext" }`.
- `ignored vem da descoberta só com modo ligado`.
- `modo ligado no store descobre externos já no início`.
- `safe mode não inicia externo ligado`.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/unit/teamstyPluginManager.test.js`
Expected: FAIL nos casos novos.

- [ ] **Step 3: Implement**

`plugins` passa a ser `let`, recalculado por uma função `rediscover()`. A `revision` fica em `Map<id, number>`.

`clearRequire` padrão:

```js
(dir) => { for (const key of Object.keys(require.cache)) if (key === dir || key.startsWith(dir + path.sep)) delete require.cache[key]; }
```

- [ ] **Step 4: Run the suite**

Run: `npm run test:unit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/teamsty/main/plugins/manager.js tests/unit/teamstyPluginManager.test.js
git commit -m "feat(teamsty): modo desenvolvedor e recarregar plugins no gerenciador"
```

### Task 4: Página reinicia o plugin quando a revision muda

**Files:**
- Modify: `app/teamsty/page/loader.js`
- Test: `tests/unit/teamstyPageLoader.test.js`

**Interfaces:**
- Consumes: o campo `revision` nas entradas de `teamsty:page:plugins` (Task 3).
- Produces:
  - `normalize` copia `revision`, um número, com 0 por padrão;
  - `applyNow` para e reinicia um plugin rodando quando `page` **ou** `revision` mudam;
  - um plugin em `failed` com `revision` nova tenta de novo;
  - `clearRequire` padrão passa a receber a **pasta** (`entry.plugin.dir`) e limpa todo o cache dentro dela, com a mesma regra da Task 3. A opção injetável `clearRequire(dir)` muda de assinatura.

- [ ] **Step 1: Write the failing tests**

- `revision nova reinicia o plugin`: `apply([{..., revision: 0}])` e depois `apply([{..., revision: 1}])` → o `mod` falso registra `start, stop, start`, e `clearRequire` foi chamado com `dir`.
- `mesma revision não reinicia`.
- `plugin que falhou tenta de novo com revision nova`: o primeiro `start` lança e o segundo funciona. `teamsty:page:error` é enviado só uma vez.
- Ajustar o teste existente que conferia `clearRequire(file)` para conferir `clearRequire(dir)`.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/unit/teamstyPageLoader.test.js`
Expected: FAIL nos casos novos.

- [ ] **Step 3: Implement in `loader.js`**

Guardar a `revision` de quem falhou num `Map<id, revision>`, no lugar do `Set` atual.

- [ ] **Step 4: Run the suite**

Run: `npm run test:unit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/teamsty/page/loader.js tests/unit/teamstyPageLoader.test.js
git commit -m "feat(teamsty): página reinicia plugin recarregado"
```

### Task 5: IPC do Desenvolvedor e avisos

**Files:**
- Modify: `app/teamsty/main/ipc.js` (`registerPluginIpc`)
- Modify: `app/teamsty/main/index.js` (`externalDir`, `logs`, `confirm`, `shell`)
- Modify: `app/teamsty/settings-ui/preload.js`
- Test: `tests/unit/teamstyIpc.test.js`

**Interfaces:**
- Consumes, do gerenciador (Task 3): `isDeveloperMode`, `setDeveloperMode`, `ignored`, `reload`, `isExternal`, `hasNative`, `list`.
- Produces:
  - **Novas dependências de `registerPluginIpc`:**
    - `confirm({ title, message, detail }) -> Promise<boolean>`;
    - `logs` (Task 1);
    - `externalDir: string`;
    - `shell` (`openPath`);
    - `mkdir(dir)`.
  - **No `index.js`:**
    - `confirm` usa `dialog.showMessageBox(janela do Teamsty, { type: "warning", title, message, detail, buttons: ["Cancelar", "Ligar"], defaultId: 0, cancelId: 0, noLink: true })` e devolve `response === 1`;
    - `mkdir` é `fs.promises.mkdir(dir, { recursive: true })`.
  - **Canais novos em `PLUGIN_CHANNELS`:**
    - `teamsty:developer:get` → `{ enabled, pluginsDir: externalDir, ignored }`;
    - `teamsty:developer:set-enabled(on: boolean)`:
      - ligando: mostra o aviso 1. Se o usuário cancela, devolve `{ ok: false, code: "canceled" }`; senão chama `setDeveloperMode(true)` e devolve `{ ok: true }`;
      - desligando: não mostra aviso.
    - `teamsty:developer:open-folder` → `mkdir(externalDir)` e depois `shell.openPath(externalDir)`;
    - `teamsty:developer:reload` → `manager.reload()`;
    - `teamsty:developer:logs` → `logs.list()`.
  - **`teamsty:plugins:set-enabled` passa a devolver `{ ok: true }` ou `{ ok: false, code: "canceled" }`:**
    - com `on === true`, `isExternal(id)` e `hasNative(id)`, mostra o aviso 2 com o `name` vindo de `list()`;
    - cancelado, não chama `setEnabled`.
  - **Preload:** `window.teamsty.developer = { get, setEnabled, openFolder, reload, logs }`.

- [ ] **Step 1: Write the failing tests**

- Atualizar `registra os canais novos` com os 5 canais.
- `ligar o modo mostra o aviso 1 com o texto exato e cancelar não liga`:
  - `confirm` falso devolve `false`;
  - a chamada recebida é igual aos textos da seção Global Constraints;
  - `setDeveloperMode` não foi chamado, e o retorno é `{ ok: false, code: "canceled" }`.
- `aceitar liga`.
- `desligar o modo não pergunta`.
- `externo com nativo pergunta (aviso 2) mesmo por IPC direto` (Review Focus 5): o título é `"Ligar Ext?"`; cancelado, `setEnabled` não é chamado.
- `externo sem nativo e oficial com nativo não perguntam`.
- `desligar externo com nativo não pergunta`.
- `abrir pasta cria e abre`: `mkdir` e depois `openPath`, com `externalDir`.
- `logs devolve o buffer`.
- `get devolve estado, pasta e ignorados`.
- `set-enabled do modo valida boolean`.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/unit/teamstyIpc.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement in `ipc.js`, `index.js` and `preload.js`**

- O `index.js` passa ao gerenciador:
  - `externalDir: path.join(userData, "plugins")`;
  - `logs: createLogBuffer()`.
- Os mesmos `externalDir` e `logs` vão para o IPC.

- [ ] **Step 4: Run the suite and the checks**

Run: `npm run test:unit && npm run lint && npm run teamsty:check`
Expected: PASS e `TEAMSTY-CHECK: ok`.

- [ ] **Step 5: Commit**

```bash
git add app/teamsty/main/ipc.js app/teamsty/main/index.js app/teamsty/settings-ui/preload.js tests/unit/teamstyIpc.test.js
git commit -m "feat(teamsty): IPC do modo desenvolvedor com avisos nativos"
```

### Task 6: Seção Desenvolvedor na janela, selo e documentação

**Files:**
- Modify: `app/teamsty/settings-ui/index.html`, `app.js`, `style.css`
- Modify: `docs/TEAMSTY.md` (nova subseção "Plugins externos" em Plugins; "Onde ficam os dados" ganha a pasta externa)

**Interfaces:**
- Consumes:
  - `window.teamsty.developer.*` (Task 5);
  - `list()` com `official` e `source` (Task 3);
  - `setEnabled` devolvendo `{ ok:false, code:"canceled" }`.
- Produces:
  - **Aba "Desenvolvedor"**, entre Temas e Sobre (`tab-dev`, `panel-dev`), com:
    - o interruptor "Modo desenvolvedor" e a dica "Carrega plugins da pasta abaixo. Eles não são revisados.";
    - com o modo ligado:
      - a pasta (texto);
      - os botões "Abrir pasta de plugins" e "Recarregar plugins", com o status "Plugins recarregados.";
      - a lista "Ignorados" (`pasta: motivo`), só se houver itens.
    - **"Logs"**:
      - um `<pre>` no formato `HH:MM:SS nível [fonte] texto`;
      - os botões "Atualizar" e "Copiar" (usa `plugins.copyText`);
      - o texto "Nenhum log ainda." quando vazio.
  - **Na lista de plugins:**
    - o selo `"Oficial"` ou `"Não revisado"` (classe `badge unreviewed`);
    - `setEnabled` cancelado volta o interruptor e não mostra erro.
  - **Ao mudar o modo:** a lista de plugins é refeita, porque o gerenciador emite `changed`.

- [ ] **Step 1: Implement the UI**

- Tudo com `el()` e `textContent`, sem `innerHTML`.
- O interruptor do modo:
  - fica desabilitado enquanto espera;
  - volta ao estado anterior se o resultado for `canceled`.

- [ ] **Step 2: Write the docs**

Em `docs/TEAMSTY.md`, ### Plugins externos:
- como ligar o modo;
- a pasta e o id igual ao nome da pasta;
- a sugestão de copiar `app/teamsty/plugins/exemplo` e trocar o id;
- os dois avisos;
- o que "Recarregar plugins" faz;
- os logs: os nativos aparecem na janela; os da página ficam no console das ferramentas de desenvolvedor do Teams;
- os ignorados;
- limitação: o aviso 2 vale no momento de ligar. Se o autor acrescentar `native` a um plugin já ligado, o recarregar não pergunta.

- [ ] **Step 3: Verify**

Run: `npm run test:unit && npm run lint && npm run teamsty:check`
Expected: PASS.

Depois, empacotar e abrir:

```bash
NODE_OPTIONS=--use-system-ca npm run pack
./dist/linux-unpacked/teamsty --no-sandbox
```

Com uma cópia do `exemplo` em `~/.config/Teamsty/plugins/meu-exemplo/` (id `meu-exemplo`):
- com o modo desligado, ela não aparece;
- aviso 1 → aparece "Não revisado";
- ligar → aviso 2, porque o `exemplo` tem `native`;
- editar o texto do plugin e "Recarregar plugins" → o texto muda no Teams;
- desligar o modo → o plugin some e para.

Sem erros `[teamsty]` no terminal.

- [ ] **Step 4: Commit**

```bash
git add app/teamsty/settings-ui docs/TEAMSTY.md
git commit -m "feat(teamsty): seção Desenvolvedor e selo de plugin não revisado"
```

### Task 7: Teste manual com o usuário e PR

- [ ] **Step 1:** Rodar uma revisão final da branch (`git diff main...teamsty/fase4`) e corrigir o que for crítico ou importante.
- [ ] **Step 2:** Com o usuário, no app empacotado, repetir o roteiro da Task 6, Step 3, e acrescentar:
  - um plugin externo com o id `decor` aparece em Ignorados;
  - o modo seguro não carrega externos.
- [ ] **Step 3:** Com o OK do usuário: push de `teamsty/fase4` e PR para `main` (merge commit, CI verde). Perguntar antes de cada ação externa.
