// Teamsty window UI. Talks to the main process only through window.teamsty.
// Theme names and authors come from files and links: always set as text.
const api = window.teamsty;

const SOURCE_LABEL = { builtin: "Embutido", folder: "Pasta", file: "Arquivo", url: "Link" };
const ERROR_TEXT = {
  "invalid-url": "Use um link https://",
  "http-error": "O servidor respondeu com erro",
  "not-css": "O link não parece ser um arquivo CSS",
  "too-large": "O tema passa de 2 MB",
  network: "Não foi possível baixar",
  timeout: "O servidor demorou demais para responder",
  io: "Não foi possível ler ou gravar o arquivo",
};
const IMPORT_ERROR_TEXT = {
  "not-css": "Escolha um arquivo .css",
  "too-large": "O tema passa de 2 MB",
  io: "Não foi possível ler ou gravar o arquivo",
};

const $ = (id) => document.getElementById(id);
const { iconSvg, iconButton } = window.TeamstyIcons;

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "text") node.textContent = value;
    else if (key === "on") for (const [ev, fn] of Object.entries(value)) node.addEventListener(ev, fn);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

// Switch with its state as text on the left, like Teams settings. The text
// comes from CSS and is hidden from screen readers (the switch says it).
function switchField(props) {
  return el("span", { className: "switch-field" }, [
    el("span", { className: "switch-state", "aria-hidden": "true" }),
    el("input", { type: "checkbox", className: "switch", role: "switch", ...props }),
  ]);
}

function setStatus(text, isError = false) {
  const status = $("status");
  status.textContent = text;
  status.classList.toggle("error", isError);
}

async function run(task, { success, errors = ERROR_TEXT } = {}) {
  try {
    const result = await task();
    if (result && result.ok === false) {
      if (result.code !== "canceled") setStatus(errors[result.code] ?? "Algo deu errado", true);
      return false;
    }
    if (success) setStatus(success);
    return true;
  } catch {
    setStatus("Algo deu errado", true);
    return false;
  }
}

// Tabs
const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(tab) {
  for (const t of tabs) {
    const selected = t === tab;
    t.setAttribute("aria-selected", String(selected));
    t.tabIndex = selected ? 0 : -1;
    $(t.getAttribute("aria-controls")).hidden = !selected;
  }
  $("page-title").textContent = tab.querySelector(".nav-label").textContent;
  tab.focus();
}
// Vertical list: up/down move, left/right too, Home/End jump to the ends.
const TAB_KEYS = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
for (const tab of tabs) {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (e) => {
    const at = tabs.indexOf(tab);
    let next = null;
    if (e.key in TAB_KEYS) next = (at + TAB_KEYS[e.key] + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next === null) return;
    e.preventDefault();
    selectTab(tabs[next]);
  });
}

// Static icons in the page (navigation, buttons, message bar).
for (const slot of document.querySelectorAll("[data-icon]")) {
  slot.replaceChildren(iconSvg(document, slot.dataset.icon));
}

// Theme list
function themeRow(theme, index, enabledCount) {
  const tools = [];
  if (theme.enabled) {
    tools.push(
      iconButton(document, "up", `Subir ${theme.name}`, { disabled: index === 0,
        onClick: () => run(() => api.themes.move(theme.id, index - 1)) }),
      iconButton(document, "down", `Descer ${theme.name}`, { disabled: index === enabledCount - 1,
        onClick: () => run(() => api.themes.move(theme.id, index + 1)) }),
    );
  }
  if (theme.source === "url") {
    tools.push(
      iconButton(document, "refresh", `Atualizar ${theme.name}`, {
        onClick: () => run(() => api.themes.refreshUrl(theme.id), { success: `${theme.name} atualizado` }) }),
      iconButton(document, "delete", `Remover ${theme.name}`, {
        onClick: () => run(() => api.themes.removeUrl(theme.id), { success: `${theme.name} removido` }) }),
    );
  }
  const meta = theme.missing
    ? "Não foi baixado. Clique em Atualizar para tentar de novo."
    : [theme.author && `por ${theme.author}`, theme.description].filter(Boolean).join(". ");
  return el("li", { className: theme.enabled ? "theme on" : "theme" }, [
    el("div", { className: "setting-text" }, [
      el("div", { className: "theme-name" }, [
        theme.name,
        el("span", { className: "badge", text: SOURCE_LABEL[theme.source] ?? theme.source }),
        ...(theme.missing ? [el("span", { className: "badge missing", text: "Sem cópia" })] : []),
      ]),
      ...(meta ? [el("div", { className: theme.missing ? "theme-meta error" : "theme-meta", text: meta })] : []),
    ]),
    el("div", { className: "theme-tools" }, [
      ...tools,
      switchField({ checked: theme.enabled, "aria-label": `Usar ${theme.name}`,
        on: { change: (e) => run(() => api.themes.setEnabled(theme.id, e.target.checked)) } }),
    ]),
  ]);
}

async function renderThemes() {
  const themes = await api.themes.list();
  const enabledCount = themes.filter((t) => t.enabled).length;
  const focusedLabel = document.activeElement?.getAttribute("aria-label");
  $("theme-list").replaceChildren(...themes.map((t, i) => themeRow(t, i, enabledCount)));
  if (focusedLabel) document.querySelector(`[aria-label="${CSS.escape(focusedLabel)}"]`)?.focus();
}

// QuickCSS edited elsewhere (the file in the folder) shows up here, unless
// the user has unsaved typing in the box.
let quickDirty = false;
api.themes.onChanged(() => {
  renderThemes();
  if (!quickDirty) api.quickCss.get().then((text) => { if (!quickDirty) quickcss.value = text; });
});

// Actions
$("add-url").addEventListener("click", () => {
  $("url-form").hidden = false;
  $("url-input").focus();
});
$("url-cancel").addEventListener("click", () => {
  $("url-form").hidden = true;
  $("url-input").value = "";
});
$("url-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const url = $("url-input").value.trim();
  if (!url) return;
  const submit = e.submitter;
  submit.disabled = true;
  setStatus("Baixando…");
  const ok = await run(() => api.themes.addUrl(url), { success: "Tema adicionado. Ligue-o na lista." });
  submit.disabled = false;
  if (ok) {
    $("url-input").value = "";
    $("url-form").hidden = true;
  }
});
$("import-file").addEventListener("click", () =>
  run(() => api.themes.importFile(), { success: "Tema importado. Ligue-o na lista.", errors: IMPORT_ERROR_TEXT }));
$("open-folder").addEventListener("click", () => run(() => api.themes.openFolder()));

// QuickCSS: saves 500 ms after the last keystroke.
const quickcss = $("quickcss");
const quickState = $("quickcss-state");
let saveTimer = null;
quickcss.addEventListener("input", () => {
  quickDirty = true;
  quickState.textContent = "";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      const sent = quickcss.value;
      const result = await api.quickCss.set(sent);
      const failed = result?.ok === false;
      if (!failed && quickcss.value === sent) quickDirty = false;
      quickState.textContent = failed ? ERROR_TEXT[result.code] ?? "Não salvo" : "salvo";
      quickState.classList.toggle("error", failed);
    } catch {
      quickState.textContent = "Não salvo";
      quickState.classList.add("error");
    }
  }, 500);
});
// Plugins
const SAFE_REASON = {
  flag: "Você abriu com --teamsty-safe-mode.",
  crashes: "O Teamsty fechou com erro duas vezes ao iniciar.",
};
const openSettings = new Set();
const needsReload = new Set();
const textTimers = new Map();

function setPluginStatus(text, isError = false) {
  const status = $("plugin-status");
  status.textContent = text;
  status.classList.toggle("error", isError);
}

async function saveSetting(plugin, key, value) {
  try {
    const result = await api.plugins.setSetting(plugin.id, key, value);
    if (result?.ok === false) setPluginStatus("Valor inválido para essa configuração", true);
    else setPluginStatus("");
  } catch {
    setPluginStatus("Algo deu errado", true);
  }
}

function settingField(plugin, key, def) {
  const fieldId = `set-${plugin.id}-${key}`;
  const value = plugin.values[key];
  let input;
  if (def.type === "boolean") {
    input = switchField({ id: fieldId, checked: value === true,
      on: { change: (e) => saveSetting(plugin, key, e.target.checked) } });
  } else if (def.type === "select") {
    input = el("select", { on: { change: (e) => {
      const option = def.options.find((o) => String(o.value) === e.target.value);
      if (option) saveSetting(plugin, key, option.value);
    } } }, def.options.map((o) => el("option", { value: String(o.value), text: o.label, selected: o.value === value })));
  } else if (def.type === "number") {
    input = el("input", { type: "number", value: String(value), on: { change: (e) => {
      const n = Number(e.target.value);
      if (e.target.value !== "" && Number.isFinite(n)) saveSetting(plugin, key, n);
    } } });
  } else {
    input = el("input", { type: "text", value, maxLength: 1000, spellcheck: false, on: { input: (e) => {
      const timerKey = fieldId;
      clearTimeout(textTimers.get(timerKey));
      textTimers.set(timerKey, setTimeout(() => saveSetting(plugin, key, e.target.value), 500));
    } } });
  }
  if (def.type !== "boolean") input.id = fieldId;
  return el("div", { className: "setting-row" }, [
    el("label", { className: "setting-label", htmlFor: fieldId, text: def.label }),
    input,
  ]);
}

function pluginRow(plugin) {
  const hasSettings = Object.keys(plugin.settings ?? {}).length > 0;
  const tools = [];
  if (plugin.hasPanel && plugin.enabled && !plugin.error) {
    tools.push(el("button", { on: { click: () => openPanel(plugin) } }, [iconSvg(document, "open"), "Abrir painel"]));
  }
  if (hasSettings) {
    const open = openSettings.has(plugin.id);
    tools.push(el("button", { "aria-expanded": String(open), on: { click: () => {
      if (openSettings.has(plugin.id)) openSettings.delete(plugin.id);
      else openSettings.add(plugin.id);
      renderPlugins();
    } } }, [iconSvg(document, "settings"), "Configurações"]));
  }
  const meta = [plugin.version && `v${plugin.version}`, plugin.authors?.length && `por ${plugin.authors.join(", ")}`].filter(Boolean).join(", ");
  const heading = [
    el("h2", { className: "card-title theme-name" }, [
      plugin.name,
      plugin.official === false
        ? el("span", { className: "badge unreviewed", text: "Não revisado" })
        : el("span", { className: "badge", text: "Oficial" }),
    ]),
    ...(plugin.description ? [el("p", { className: "card-desc", text: plugin.description })] : []),
    ...(meta ? [el("p", { className: "card-desc", text: meta })] : []),
    ...(plugin.error ? [el("p", { className: "plugin-error", text: plugin.error })] : []),
  ];
  const toggle = switchField({ checked: plugin.enabled, "aria-label": `Usar ${plugin.name}`, disabled: plugin.valid === false,
    on: { change: async (e) => {
      e.target.disabled = true;
      try {
        const result = await api.plugins.setEnabled(plugin.id, e.target.checked);
        if (result?.ok !== false && plugin.requiresReload) needsReload.add(plugin.id);
      } catch {
        setPluginStatus("Não foi possível mudar esse plugin", true);
      }
      renderPlugins();
    } } });
  const body = [];
  if (tools.length) body.push(el("div", { className: "actions" }, tools));
  if (hasSettings && openSettings.has(plugin.id)) {
    body.push(el("div", { className: "plugin-settings" },
      Object.entries(plugin.settings).map(([key, def]) => settingField(plugin, key, def))));
  }
  if (needsReload.has(plugin.id)) {
    body.push(el("div", {}, [el("button", { className: "primary", text: "Recarregar o Teams", on: { click: async () => {
      needsReload.delete(plugin.id);
      await api.plugins.reloadTeams();
      renderPlugins();
    } } })]));
  }
  const iconSlot = el("span", { className: "card-icon" }, [iconSvg(document, "puzzle")]);
  return el("li", { className: "plugin card" }, [
    el("div", { className: "card-header" }, [iconSlot, el("div", { className: "card-heading" }, heading), toggle]),
    ...(body.length ? [el("div", { className: "card-body" }, body)] : []),
  ]);
}

// Plugin panel: the plugin's page in a sandboxed iframe (no same-origin, so no
// preload API); it talks to the main process only through TeamstyPanelHost.
let panel = null;

function closePanel() {
  if (!panel) return;
  window.removeEventListener("message", panel.listener);
  $("panel-frame").replaceChildren();
  $("plugin-panel").hidden = true;
  $("plugin-list").hidden = false;
  $("plugin-status").hidden = false;
  panel = null;
}

function openPanel(plugin) {
  closePanel();
  const frame = el("iframe", { title: plugin.name, sandbox: "allow-scripts allow-forms" });
  $("panel-title").textContent = plugin.name;
  $("plugin-list").hidden = true;
  $("plugin-status").hidden = true;
  $("plugin-panel").hidden = false;
  $("panel-frame").replaceChildren(frame);
  frame.src = plugin.panelUrl;
  const host = window.TeamstyPanelHost.createPanelHost({
    pluginId: plugin.id,
    frameWindow: frame.contentWindow,
    api: api.plugins,
    post: (msg) => frame.contentWindow?.postMessage(msg, "*"),
  });
  panel = { id: plugin.id, listener: (event) => host.onMessage(event) };
  window.addEventListener("message", panel.listener);
  $("panel-back").focus();
}
$("panel-back").addEventListener("click", () => {
  closePanel();
  renderPlugins();
});

async function renderPlugins() {
  const plugins = await api.plugins.list();
  if (panel) {
    const open = plugins.find((p) => p.id === panel.id);
    if (!open?.hasPanel || !open.enabled || open.error) closePanel();
  }
  const focusedId = document.activeElement?.id;
  const focusedLabel = document.activeElement?.getAttribute("aria-label");
  $("plugin-list").replaceChildren(...plugins.map(pluginRow));
  const again = (focusedId && document.getElementById(focusedId)) ||
    (focusedLabel && document.querySelector(`[aria-label="${CSS.escape(focusedLabel)}"]`));
  again?.focus();
}

api.plugins.onChanged(() => {
  renderDeveloper();
  // Do not rebuild under someone typing in a settings field.
  if (document.activeElement?.matches?.('.plugin-settings input[type="text"]')) return;
  renderPlugins();
});

// Developer: external plugins (the warnings are native dialogs from the main process).
const devMode = $("dev-mode");

function setDevStatus(text, isError = false) {
  $("dev-status").textContent = text;
  $("dev-status").classList.toggle("error", isError);
}

async function renderDeveloper() {
  const dev = await api.developer.get();
  devMode.checked = dev.enabled;
  $("dev-tools").hidden = !dev.enabled;
  $("dev-path").textContent = dev.pluginsDir;
  $("dev-ignored").hidden = dev.ignored.length === 0;
  $("dev-ignored-list").replaceChildren(...dev.ignored.map((i) => el("li", { text: `${i.folder}: ${i.reason}` })));
}

const pad = (n) => String(n).padStart(2, "0");
function logLine({ time, level, source, text }) {
  const d = new Date(time);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${level} [${source}] ${text}`;
}

let logText = "";
async function renderLogs() {
  const lines = await api.developer.logs();
  logText = lines.map(logLine).join("\n");
  $("dev-logs").textContent = logText || "Nenhum log ainda.";
}

devMode.addEventListener("change", async () => {
  const wanted = devMode.checked;
  devMode.disabled = true;
  try {
    const result = await api.developer.setEnabled(wanted);
    if (result?.ok === false) devMode.checked = !wanted;
    setDevStatus("");
  } catch {
    devMode.checked = !wanted;
    setDevStatus("Algo deu errado", true);
  }
  devMode.disabled = false;
  renderDeveloper();
});
$("dev-open-folder").addEventListener("click", async () => {
  try {
    await api.developer.openFolder();
  } catch {
    setDevStatus("Não foi possível abrir a pasta", true);
  }
});
$("dev-reload").addEventListener("click", async (e) => {
  const button = e.currentTarget;
  button.disabled = true;
  setDevStatus("Recarregando…");
  try {
    await api.developer.reload();
    setDevStatus("Plugins recarregados.");
  } catch {
    setDevStatus("Algo deu errado", true);
  }
  button.disabled = false;
  renderLogs();
});
$("dev-logs-refresh").addEventListener("click", () => renderLogs());
$("dev-logs-copy").addEventListener("click", async () => {
  if (!logText) return;
  try {
    await api.plugins.copyText(logText.slice(-100000));
    setDevStatus("Logs copiados.");
  } catch {
    setDevStatus("Não foi possível copiar", true);
  }
});

async function renderSafeMode() {
  const state = await api.safeMode.get();
  $("safe-banner").hidden = !state.active;
  $("safe-reason").textContent = SAFE_REASON[state.reason] ?? "";
}
$("safe-exit").addEventListener("click", () => api.safeMode.exit());

// General options
const msteams = $("msteams");
msteams.addEventListener("change", async () => {
  try {
    await api.general.setMsteams(msteams.checked);
  } catch {
    msteams.checked = !msteams.checked;
  }
});

const splash = $("splash");
splash.addEventListener("change", async () => {
  try {
    await api.general.setSplash(splash.checked);
  } catch {
    splash.checked = !splash.checked;
  }
});

// About
async function renderAbout() {
  const about = await api.about();
  $("about-version").textContent = `Teamsty ${about.version}`;
  $("about-upstream").textContent = `Baseado no teams-for-linux ${about.upstreamVersion ?? "(versão desconhecida)"}`;
  const repo = $("about-repo");
  repo.textContent = `github.com/${about.repository}`;
  repo.href = `https://github.com/${about.repository}`;
  repo.target = "_blank";
}

renderPlugins();
renderDeveloper();
renderLogs();
renderSafeMode();
api.general.get().then((g) => {
  msteams.checked = g.msteams === true;
  splash.checked = g.splash !== false;
});
renderThemes();
api.quickCss.get().then((text) => { quickcss.value = text; });
renderAbout();
