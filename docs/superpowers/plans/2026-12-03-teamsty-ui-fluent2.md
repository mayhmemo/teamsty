# Janela do Teamsty no padrão Fluent 2 — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A janela do Teamsty (`app/teamsty/settings-ui/`) passa a seguir o Fluent 2 (tema Teams), com navegação lateral, em claro e escuro.

**Architecture:** Só CSS à mão com tokens do Fluent 2 como variáveis CSS, HTML reorganizado em navegação lateral + conteúdo, e um módulo UMD `icons.js` com ícones do Fluent System Icons (SVG via `createElementNS`). O `app.js` só troca a marcação mínima (botões de ícone, barra de mensagem); ids, IPC e preload não mudam.

**Tech Stack:** HTML/CSS/JS sem build, Electron 45, `node:test` (testes estáticos sobre os arquivos + `icons.js` com documento falso).

**Spec:** `docs/superpowers/specs/2026-12-03-teamsty-ui-fluent2-design.md`

## Global Constraints

- Nenhuma dependência nova, nenhuma etapa de build, nenhum arquivo do upstream alterado (só `app/teamsty/`, `tests/unit/teamsty*`, `docs/`).
- CSP da janela inalterada: `style-src 'self'` — nada de `<style>`, atributo `style=` ou `element.style` no HTML/JS da janela.
- Ids do HTML, canais de IPC, preload e textos das telas não mudam (só entram rótulos de acessibilidade novos).
- Busca na aba Plugins fora de escopo; painel do plugin (iframe), diálogos nativos e botão na barra do Teams fora de escopo.
- Claro e escuro por `prefers-color-scheme`; cores só por tokens.
- Janela continua 860×640.
- Acessibilidade: foco visível, papéis ARIA, teclado (setas na navegação) continuam funcionando; botão só de ícone sempre tem `aria-label` e `title`.
- Comentários de código em inglês, textos de interface em português (padrão do projeto).

## Review Focus

1. Escuro: nenhum componente com cor fixa clara → texto ilegível. Teste: fora dos blocos de tokens, `style.css` não tem cor literal (Task 2).
2. Foco por teclado visível em navegação, interruptores e botões de ícone nos dois temas. Teste: regra `:focus-visible` usa `var(--colorStrokeFocus2)` (Task 2).
3. Janela estreita (<560px): navegação vira só ícones, mas cada item mantém nome acessível. Teste: no media query estreito o rótulo usa o padrão "visualmente oculto", nunca `display: none` (Task 2).
4. Botões só de ícone sem nome acessível. Teste: `iconButton` sempre põe `aria-label` e `title` (Task 1).
5. Nomes longos de plugin/tema e caminhos longos quebrando o layout. Conferência manual (Task 4) — `overflow-wrap: anywhere` mantido nas classes de nome, caminho e logs.

---

## Tokens (valores do tema Teams do Fluent 2)

Variáveis CSS com o nome do token Fluent precedido de `--`. Valores de `teamsLightTheme` / `teamsDarkTheme` (`@fluentui/tokens`); se o executor encontrar divergência na documentação oficial (fluent2.microsoft.design), vale a oficial, com ruling.

| Token | Claro | Escuro |
|---|---|---|
| colorNeutralBackground1 | #ffffff | #292929 |
| colorNeutralBackground1Hover | #f5f5f5 | #3d3d3d |
| colorNeutralBackground1Pressed | #e0e0e0 | #1f1f1f |
| colorNeutralBackground1Selected | #ebebeb | #383838 |
| colorNeutralBackground2 | #fafafa | #1f1f1f |
| colorNeutralBackground3 | #f5f5f5 | #141414 |
| colorSubtleBackgroundHover | #f5f5f5 | #383838 |
| colorSubtleBackgroundPressed | #e0e0e0 | #2e2e2e |
| colorSubtleBackgroundSelected | #ebebeb | #333333 |
| colorNeutralForeground1 | #242424 | #ffffff |
| colorNeutralForeground2 | #424242 | #d6d6d6 |
| colorNeutralForeground3 | #616161 | #adadad |
| colorNeutralForegroundDisabled | #bdbdbd | #5c5c5c |
| colorNeutralForegroundOnBrand | #ffffff | #ffffff |
| colorNeutralStroke1 | #d1d1d1 | #666666 |
| colorNeutralStroke1Hover | #c7c7c7 | #757575 |
| colorNeutralStroke2 | #e0e0e0 | #525252 |
| colorNeutralStrokeAccessible | #616161 | #adadad |
| colorNeutralBackgroundDisabled | #f0f0f0 | #141414 |
| colorBrandBackground | #5b5fc7 | #4f52b2 |
| colorBrandBackgroundHover | #4f52b2 | #5b5fc7 |
| colorBrandBackgroundPressed | #383966 | #383966 |
| colorBrandBackground2 | #e8ebfa | #2f2f4a |
| colorBrandForeground1 | #5b5fc7 | #7f85f5 |
| colorBrandForegroundLink | #4f52b2 | #7f85f5 |
| colorCompoundBrandStroke | #5b5fc7 | #7f85f5 |
| colorStrokeFocus2 | #000000 | #ffffff |
| colorStatusDangerForeground1 | #b10e1c | #dc626d |
| colorStatusDangerBackground1 | #fdf3f4 | #3b0509 |
| colorStatusDangerBorder1 | #eeacb2 | #b10e1c |
| colorStatusWarningForeground1 | #bc4b09 | #faa06b |
| colorStatusWarningBackground1 | #fff9f5 | #411200 |
| colorStatusWarningBorder1 | #fdcfb4 | #da3b01 |
| shadow4 | `0 0 2px rgba(0,0,0,.12), 0 2px 4px rgba(0,0,0,.14)` | `0 0 2px rgba(0,0,0,.24), 0 2px 4px rgba(0,0,0,.28)` |

Sem tema (iguais nos dois): `--borderRadiusSmall: 2px`, `--borderRadiusMedium: 4px`, `--borderRadiusLarge: 6px`, `--borderRadiusXLarge: 8px`, `--borderRadiusCircular: 10000px`, `--durationFaster: 100ms`, `--curveEasyEase: cubic-bezier(0.33,0,0.67,1)`, `--fontFamilyBase: "Segoe UI", "Segoe UI Web (West European)", -apple-system, BlinkMacSystemFont, Roboto, Ubuntu, Cantarell, "Helvetica Neue", sans-serif`, `--fontFamilyMonospace: Consolas, "Courier New", ui-monospace, monospace`.

Rampa de tipo: body1 14px/20px 400; caption1 12px/16px; body1Strong 14/20 600; subtitle2 16px/22px 600; title3 20px/28px 600.

---

### Task 1: Ícones do Fluent (`icons.js`)

**Files:**
- Create: `app/teamsty/settings-ui/icons.js`
- Create: `tests/unit/teamstySettingsUi.test.js`

**Interfaces:**
- Produces (UMD, como `panelHost.js`: `module.exports` no Node, `window.TeamstyIcons` na janela):
  - `ICONS: Record<string, string[]>` — nome → lista de `d` de `<path>`, viewBox `0 0 20 20`.
  - `iconSvg(doc, name): SVGElement` — `<svg class="icon-svg" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">` com um `<path fill="currentColor">` por `d`. Nome desconhecido lança `Error("unknown icon")`.
  - `iconButton(doc, name, label, { onClick, disabled = false, className = "" } = {}): HTMLButtonElement` — `<button type="button" class="icon-button …">` com `aria-label=label`, `title=label`, o SVG dentro, `disabled`, listener de clique.

Nomes (pasta do repositório `microsoft/fluentui-system-icons`, variante `20_regular`): `puzzle` (Puzzle Piece), `paint` (Paint Brush), `code` (Code), `info` (Info), `up` (Arrow Up), `down` (Arrow Down), `delete` (Delete), `refresh` (Arrow Clockwise), `folder` (Folder Open), `copy` (Copy), `back` (Arrow Left), `add` (Add), `upload` (Arrow Upload), `warning` (Warning), `error` (Error Circle), `settings` (Settings), `open` (Open).

- [ ] **Step 1: Baixar os SVGs** de `https://raw.githubusercontent.com/microsoft/fluentui-system-icons/main/assets/<Pasta>/SVG/ic_fluent_<snake>_20_regular.svg` para o scratchpad e extrair os `d`. Ícone sem variante 20 regular: escolher o mais próximo e registrar ruling.

- [ ] **Step 2: Escrever os testes que falham** em `tests/unit/teamstySettingsUi.test.js`, `describe('teamsty settings ui: ícones')`, com um documento falso mínimo (`createElement`, `createElementNS` devolvendo objetos com `setAttribute`, `getAttribute`, `append`, `addEventListener`, `children`):
  - `todo ícone tem ao menos um path` — para cada nome da lista acima, `ICONS[name].length > 0` e cada `d` casa `/^[Mm][\d\s.,\-MmLlHhVvCcSsQqTtAaZz]+$/`.
  - `iconSvg monta svg decorativo` — `viewBox` `0 0 20 20`, `aria-hidden` `"true"`, `focusable` `"false"`, namespace `http://www.w3.org/2000/svg`, número de paths = `ICONS.copy.length`, `fill` `currentColor`.
  - `iconSvg recusa nome desconhecido` — `assert.throws(() => iconSvg(doc, 'nada'), /unknown icon/)`.
  - `iconButton tem nome acessível` — `aria-label` e `title` iguais ao rótulo, `type` `button`, classe contém `icon-button`, contém o svg; `disabled: true` reflete; clique chama `onClick`.

- [ ] **Step 3: Rodar e ver falhar**

Run: `node --test tests/unit/teamstySettingsUi.test.js`
Expected: FAIL com `Cannot find module '../../app/teamsty/settings-ui/icons'`.

- [ ] **Step 4: Implementar `icons.js`** no formato UMD do `panelHost.js`. Cabeçalho com a atribuição: "Icons from Fluent UI System Icons, © Microsoft Corporation, MIT License" e o link do repositório.

- [ ] **Step 5: Rodar e ver passar** — mesmo comando. Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/teamsty/settings-ui/icons.js tests/unit/teamstySettingsUi.test.js
git commit -m "feat(teamsty): ícones do Fluent para a janela"
```

### Task 2: Tokens, base e navegação lateral

**Files:**
- Modify: `app/teamsty/settings-ui/style.css` (reescrita da base: tokens, corpo, layout, navegação, foco)
- Modify: `app/teamsty/settings-ui/index.html` (header vira `<nav>` lateral; títulos de seção)
- Modify: `app/teamsty/settings-ui/app.js:56-73` (teclado das abas; ícones da navegação)
- Test: `tests/unit/teamstySettingsUi.test.js`

**Interfaces:**
- Consumes: `iconSvg(doc, name)` (Task 1).
- Produces: estrutura `body > .shell > nav.sidebar + main.content`; classes `.sidebar`, `.brand`, `.nav-item`, `.nav-label`, `.nav-icon[data-icon]`, `.page-title`, `.card`; `index.html` carrega `icons.js` antes de `app.js`. O teclado das abas fica dentro de `app.js` (sem DOM no Node: coberto pela conferência manual da Task 4).

Marcação da navegação (por item; `data-icon` preenchido pelo `app.js` com `iconSvg`):

```html
<nav class="sidebar" aria-label="Teamsty">
  <div class="brand"><svg class="mark" …mesmo logo…></svg><span class="wordmark">Teamsty</span></div>
  <div class="tabs" role="tablist" aria-label="Seções" aria-orientation="vertical">
    <button role="tab" id="tab-plugins" class="nav-item" aria-controls="panel-plugins" aria-selected="true">
      <span class="nav-icon" data-icon="puzzle"></span><span class="nav-label">Plugins</span>
    </button>
    … temas → paint, dev → code, sobre → info …
  </div>
</nav>
```

Cada `section[role=tabpanel]` ganha no topo `<h1 class="page-title">` com o nome da seção. A barra de modo seguro vai para o topo de `main.content`.

- [ ] **Step 1: Escrever os testes que falham** em `describe('teamsty settings ui: estrutura e estilo')` (lendo os arquivos com `fs`):
  - `mantém todos os ids usados pelo app.js` — todo id de `$("…")` e `getElementById("…")` em `app.js` existe como `id="…"` em `index.html`.
  - `sem estilo inline (CSP)` — `index.html` não casa `/<style[\s>]/` nem `/\sstyle=/`; `app.js` e `icons.js` não casam `/\.style\b/`.
  - `navegação vertical com ícones conhecidos` — tablist com `aria-orientation="vertical"`; ids `tab-plugins`, `tab-temas`, `tab-dev`, `tab-sobre` presentes; todo `data-icon="x"` existe em `ICONS`; `icons.js` é carregado antes de `app.js`.
  - `tokens nos dois temas` — `:root` define cada token da tabela de Tokens; o bloco `@media (prefers-color-scheme: dark)` redefine todos os tokens de cor e sombra; claro `--colorBrandBackground: #5b5fc7`, escuro `#4f52b2`.
  - `cores só por token` — removendo de `style.css` o bloco `:root{…}` e o bloco do media query escuro que só redefine `:root`, não sobra `/#[0-9a-f]{3,8}\b/i` nem `/rgba?\(/`.
  - `identidade antiga removida` — `style.css` não contém `--tongue`, `--violet`, `#6b4ce6`.
  - `foco visível com token` — existe regra `:focus-visible` com `var(--colorStrokeFocus2)`.
  - `janela estreita mantém rótulos acessíveis` — existe `@media (max-width: 560px)` e, dentro dele, a regra de `.nav-label` não contém `display: none` e contém `clip`.

- [ ] **Step 2: Rodar e ver falhar** — `node --test tests/unit/teamstySettingsUi.test.js`. Expected: FAIL nos testes de estrutura/estilo; os de ícones seguem PASS.

- [ ] **Step 3: Implementar.**
  - `style.css`: tokens (tabela acima) em `:root` e no media query escuro; `body` em `colorNeutralBackground3`, `colorNeutralForeground1`, body1, `--fontFamilyBase`; `.shell` em grid `220px 1fr`, altura 100vh; `.sidebar` em `colorNeutralBackground2`, borda direita `colorNeutralStroke2`, padding 12px 8px; `.nav-item` 40px de altura, raio Medium, ícone 20px + rótulo, hover `colorSubtleBackgroundHover`, selecionado `colorSubtleBackgroundSelected` + body1Strong + barra de 3px × 16px `colorCompoundBrandStroke` à esquerda (pseudo-elemento, raio Circular); `main.content` rolável, padding 24px 32px, conteúdo com `max-width: 720px`; `.page-title` title3, margem inferior 16px; `.section-title` subtitle2; `.hint`, `.note`, `.status` caption1 `colorNeutralForeground3`; foco `outline: 2px solid var(--colorStrokeFocus2); outline-offset: 1px` com raio Medium; abaixo de 560px a sidebar tem 56px, `.wordmark` e `.nav-label` visualmente ocultos (clip/1px/absolute).
  - `index.html`: estrutura acima; `<script src="icons.js">` antes de `panelHost.js`/`app.js`.
  - `app.js`: ao iniciar, preencher cada `[data-icon]` com `TeamstyIcons.iconSvg(document, name)`; teclado das abas: `ArrowDown`/`ArrowRight` → próximo, `ArrowUp`/`ArrowLeft` → anterior (circular), `Home`/`End` → primeiro/último, com `preventDefault` quando tratado.

- [ ] **Step 4: Rodar e ver passar** — `node --test tests/unit/teamstySettingsUi.test.js && npm run lint`. Expected: PASS; lint sem erros.

- [ ] **Step 5: Commit**

```bash
git add app/teamsty/settings-ui tests/unit/teamstySettingsUi.test.js
git commit -m "feat(teamsty): janela com tokens Fluent 2 e navegação lateral"
```

### Task 3: Componentes Fluent

**Files:**
- Modify: `app/teamsty/settings-ui/style.css` (componentes)
- Modify: `app/teamsty/settings-ui/index.html` (ícones nos botões de ação, barra de mensagem do modo seguro)
- Modify: `app/teamsty/settings-ui/app.js` (botões de ícone nas linhas; classes de status)
- Test: `tests/unit/teamstySettingsUi.test.js`

**Interfaces:**
- Consumes: `iconButton`, `iconSvg` (Task 1); `.card`, tokens (Task 2).
- Produces: classes `.button` não são criadas — os estilos valem para `button` (secundário), `button.primary`, `button.quiet` (sutil) e `.icon-button`, mantendo as classes que `app.js` já usa.

Especificação dos componentes (Fluent 2, tamanho médio):
- **Botão:** min-height 32px, padding 5px 12px, raio Medium, body1Strong; secundário `colorNeutralBackground1` + borda `colorNeutralStroke1` (hover `colorNeutralBackground1Hover` / `colorNeutralStroke1Hover`, pressionado `…Pressed`); primário `colorBrandBackground` + `colorNeutralForegroundOnBrand`, sem borda visível (hover/pressionado com os tokens da marca); sutil fundo transparente, hover `colorSubtleBackgroundHover`; desabilitado `colorNeutralBackgroundDisabled` / `colorNeutralForegroundDisabled`, sem opacidade. Botão com ícone + texto: ícone 20px, gap 6px.
- **Botão só de ícone** (`.icon-button`): 32×32, sutil, `colorNeutralForeground2`.
- **Interruptor** (`.switch`): trilho 40×20, raio Circular, borda 1px `colorNeutralStrokeAccessible`, polegar 14px `colorNeutralForeground3`; ligado: trilho `colorBrandBackground` sem borda, polegar `colorNeutralForegroundOnBrand`; hover escurece (tokens Hover); transição `--durationFaster` `--curveEasyEase`, desligada em `prefers-reduced-motion`.
- **Campos** (`input[type=url|text|number]`, `select`, `textarea`): altura 32px (textarea livre), raio Medium, borda 1px `colorNeutralStroke1`, borda inferior `colorNeutralStrokeAccessible`, fundo `colorNeutralBackground1`; foco: borda inferior 2px `colorCompoundBrandStroke` (via `box-shadow: inset 0 -2px 0 …`, sem outline extra); rótulo caption1/body1 `colorNeutralForeground1`.
- **Selo** (`.badge`): caption1 600, padding 0 6px, altura 20px, raio Circular; "Oficial" `colorNeutralBackground1Selected`/`colorNeutralForeground2`; `.unreviewed` e `.missing` com os tokens Warning/Danger (fundo Background1, texto Foreground1, borda Border1).
- **Cartão/lista** (`.plugin-list`, `.theme-list`, `.dev-logs`, `.editor textarea`, `dl.about` envolto em `.card`): fundo `colorNeutralBackground1`, raio Large, `box-shadow: var(--shadow4)`, sem borda; separador entre itens `colorNeutralStroke2`; linhas sem hover (não são clicáveis).
- **Barra de mensagem** (`.message-bar.warning` para o modo seguro, `.message-bar.error` reservado): raio Medium, borda 1px Border1, fundo Background1, ícone (`warning`/`error`) na cor Foreground1 do status, texto `colorNeutralForeground1`, botão à direita.
- **Status de erro** (`.status.error`, `.saved.error`, `.plugin-error`, `.theme-meta.error`): `colorStatusDangerForeground1`.
- **Links** (`.about a`): `colorBrandForegroundLink`, sublinhado só no hover.

Troca no `app.js` (mesmos rótulos e ações): subir/descer → `iconButton(document, "up"|"down", \`Subir ${name}\`…)`; "Remover" de tema por link → `iconButton("delete", \`Remover ${name}\`)`; "Atualizar" de tema → `iconButton("refresh", \`Atualizar ${name}\`)`. Botões de texto que ganham ícone à esquerda (no HTML): Adicionar link → `add`, Importar arquivo… → `upload`, Abrir pasta de temas / Abrir pasta de plugins → `folder`, Recarregar plugins → `refresh`, Atualizar logs → `refresh`, Copiar → `copy`, ← Voltar → `back` (texto vira "Voltar"), Abrir painel → `open`, Configurações → `settings`. O texto antigo da mensagem "Clique em Atualizar…" continua válido porque o botão mantém o nome "Atualizar …".

- [ ] **Step 1: Escrever os testes que falham** em `describe('teamsty settings ui: componentes')`:
  - `ícones referenciados existem` — todo `iconButton(document, "x"` e `iconSvg(document, "x"` em `app.js` e todo `data-icon="x"` em `index.html` existe em `ICONS`.
  - `modo seguro é barra de mensagem` — `id="safe-banner"` tem classe `message-bar` e `warning`, e contém `data-icon="warning"`.
  - `componentes estilizados` — `style.css` tem regras para `.switch:checked` com `var(--colorBrandBackground)`, `.icon-button`, `.message-bar.warning`, `.badge.unreviewed` com `var(--colorStatusWarning`, e `button:disabled` sem `opacity`.
  - `sem setas de texto` — `app.js` não contém `text: "↑"` nem `text: "↓"`; `index.html` não contém `← Voltar`.

- [ ] **Step 2: Rodar e ver falhar** — `node --test tests/unit/teamstySettingsUi.test.js`. Expected: FAIL nos quatro testes novos.

- [ ] **Step 3: Implementar** conforme a especificação acima.

- [ ] **Step 4: Rodar suíte e lint** — `npm run test:unit > <workspace>/unit.log 2>&1; tail -5 <workspace>/unit.log && npm run lint && npm run teamsty:check`. Expected: todos passando (1834 + novos), lint e ganchos limpos.

- [ ] **Step 5: Commit**

```bash
git add app/teamsty/settings-ui tests/unit/teamstySettingsUi.test.js
git commit -m "feat(teamsty): componentes Fluent 2 na janela"
```

### Task 4: Docs, app empacotado e PR

**Files:**
- Modify: `docs/TEAMSTY.md` (uma linha: a janela segue o Fluent 2 / tema Teams, claro e escuro do sistema; ícones Fluent System Icons, MIT)

- [ ] **Step 1: Atualizar a doc** e commitar: `git commit -m "docs(teamsty): janela no padrão Fluent 2"`.
- [ ] **Step 2: Empacotar** — `NODE_OPTIONS=--use-system-ca npm run pack`. Expected: `dist/linux-unpacked/teamsty` gerado.
- [ ] **Step 3: Conferência manual com o usuário** (fechar o Teamsty aberto antes; `./dist/linux-unpacked/teamsty --no-sandbox`, abrir a janela pelo menu), em claro e escuro do sistema:
  - navegação lateral com ícones, item ativo com barra roxa; setas ↑/↓, Home/End trocam de seção; foco visível;
  - interruptores, botões, selos "Oficial"/"Não revisado", configurações de plugin, painel do Decor abre e "Voltar" funciona;
  - Temas: adicionar link, importar, subir/descer/atualizar/remover por ícone (dica ao passar o mouse), QuickCSS;
  - Desenvolvedor: modo, caminho longo quebra linha, ignorados, logs, copiar;
  - Sobre: dados e interruptor de links;
  - janela estreitada (<560px): navegação só com ícones;
  - modo seguro (`--teamsty-safe-mode`): barra de aviso amarela no topo do conteúdo.
- [ ] **Step 4: Com o OK explícito do usuário**, push de `teamsty/ui-fluent2` e PR para `main` (merge commit, CI verde); merge só com o OK dele.

### Task 5: Layout das Configurações do Teams (retorno da conferência)

Na conferência o usuário mandou a captura da tela de Configurações do Teams e pediu a janela mais parecida com ela. Referência:
- Cabeçalho no topo de cada coluna (barra lateral: logo + "Teamsty"; conteúdo: título da seção, `#page-title`, atualizado ao trocar de aba), com divisória embaixo; divisória vertical entre as colunas.
- Navegação compacta (32px), sem negrito; item ativo com fundo + borda fina e ícone na cor da marca, sem barra lateral; "Sobre" no rodapé (`.nav-bottom`).
- Conteúdo em cartões (`.card`, borda fina, sem sombra) com cabeçalho `.card-header` (ícone, `.card-title`, `.card-desc`) e linhas `.setting-row` (texto à esquerda, controle à direita), recuadas no alinhamento do título.
- Interruptores à direita com o estado em texto: `.switch-field` = `.switch-state` (aria-hidden, "Ligado"/"Desligado" por CSS com `:has(.switch:checked)`) + `.switch`.
- Plugins: cada plugin é um cartão (ícone, nome + selo, descrição/meta/erro; interruptor no cabeçalho à direita; botões e configurações nas linhas). Temas: cartão da lista (ações, formulário, linhas nome/meta à esquerda, ferramentas + interruptor à direita) e cartão do QuickCSS. Desenvolvedor: cartão do modo (linha com interruptor, pasta, botões, ignorados) e cartão de logs. Sobre: cartão de versão e cartão de links.
- Novos ícones: `link`, `document`, `color`.

Testes (`describe('teamsty settings ui: layout do Teams')`): dois `.pane-header` e `id="page-title"`; "Sobre" é o último `role="tab"` e tem `nav-bottom`; cada tabpanel tem `class="card`; nº de `class="switch"` no HTML = nº de `switch-state`, e `app.js` cria `switch-state`; CSS tem `:has(.switch:checked) .switch-state::after` com "Ligado"; sem `.nav-item[aria-selected="true"]::before`; `.card` sem `box-shadow`.
