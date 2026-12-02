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
  tab.focus();
}
for (const tab of tabs) {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step) selectTab(tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length]);
  });
}

// Theme list
function themeRow(theme, index, enabledCount) {
  const tools = [];
  if (theme.enabled) {
    tools.push(
      el("button", { className: "icon", text: "↑", title: "Subir", "aria-label": `Subir ${theme.name}`, disabled: index === 0,
        on: { click: () => run(() => api.themes.move(theme.id, index - 1)) } }),
      el("button", { className: "icon", text: "↓", title: "Descer", "aria-label": `Descer ${theme.name}`, disabled: index === enabledCount - 1,
        on: { click: () => run(() => api.themes.move(theme.id, index + 1)) } }),
    );
  }
  if (theme.source === "url") {
    tools.push(
      el("button", { text: "Atualizar", on: { click: () => run(() => api.themes.refreshUrl(theme.id), { success: `${theme.name} atualizado` }) } }),
      el("button", { text: "Remover", on: { click: () => run(() => api.themes.removeUrl(theme.id), { success: `${theme.name} removido` }) } }),
    );
  }
  const meta = [theme.author && `por ${theme.author}`, theme.description].filter(Boolean).join(". ");
  return el("li", { className: theme.enabled ? "theme on" : "theme" }, [
    el("input", { type: "checkbox", className: "switch", role: "switch", checked: theme.enabled, "aria-label": `Usar ${theme.name}`,
      on: { change: (e) => run(() => api.themes.setEnabled(theme.id, e.target.checked)) } }),
    el("div", {}, [
      el("div", { className: "theme-name" }, [theme.name, el("span", { className: "badge", text: SOURCE_LABEL[theme.source] ?? theme.source })]),
      ...(meta ? [el("div", { className: "theme-meta", text: meta })] : []),
    ]),
    el("div", { className: "theme-tools" }, tools),
  ]);
}

async function renderThemes() {
  const themes = await api.themes.list();
  const enabledCount = themes.filter((t) => t.enabled).length;
  const focusedLabel = document.activeElement?.getAttribute("aria-label");
  $("theme-list").replaceChildren(...themes.map((t, i) => themeRow(t, i, enabledCount)));
  if (focusedLabel) document.querySelector(`[aria-label="${CSS.escape(focusedLabel)}"]`)?.focus();
}

api.themes.onChanged(() => renderThemes());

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
  quickState.textContent = "";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      const result = await api.quickCss.set(quickcss.value);
      const failed = result?.ok === false;
      quickState.textContent = failed ? ERROR_TEXT[result.code] ?? "Não salvo" : "salvo";
      quickState.classList.toggle("error", failed);
    } catch {
      quickState.textContent = "Não salvo";
      quickState.classList.add("error");
    }
  }, 500);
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

renderThemes();
api.quickCss.get().then((text) => { quickcss.value = text; });
renderAbout();
