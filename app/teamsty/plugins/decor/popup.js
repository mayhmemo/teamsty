const statusEl = document.getElementById('status');
const sectionsEl = document.getElementById('sections');
const removeBtn = document.getElementById('remove');

let guid = null;
let current = null;
/** [{ key, title, items: [{ id, name, src | null }] }] */
let sections = [];
/** id -> data: URL das prévias das decorações do servidor */
const serverPreviews = new Map();
/** ids cuja prévia já foi pedida (só as visíveis são pedidas) */
const previewRequested = new Set();
/** seções abertas com "Ver todas" */
const expanded = new Set();
/** Itens por seção antes do "Ver todas"; o botão ocupa a 6ª célula da grade de 3 colunas. */
const SECTION_LIMIT = 5;
const { visibleItems } = globalThis.TeamsDecorPopupList;
const host = globalThis.TeamsDecorHost;

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

const call = (type, extra) => host.call(type, extra);

function setBusy(busy) {
  for (const b of document.querySelectorAll('button')) b.disabled = busy;
}

function itemButton(d) {
  const btn = document.createElement('button');
  btn.className = 'item';
  btn.setAttribute('aria-pressed', String(d.id === current));
  btn.innerHTML = '<div class="preview"><div class="avatar"></div><img alt=""></div><span></span>';
  const img = btn.querySelector('img');
  const src = d.src ?? serverPreviews.get(d.id);
  if (src) img.src = src;
  else img.hidden = true;
  btn.querySelector('span').textContent = d.name;
  btn.addEventListener('click', () => choose(d.id));
  return btn;
}

/** Pede as prévias das decorações do servidor que estão visíveis (as escondidas ficam para depois). */
function requestPreviews(items) {
  for (const d of items) {
    if (d.src || previewRequested.has(d.id)) continue;
    previewRequested.add(d.id);
    call('decorationImage', { id: d.id })
      .then(({ dataUrl }) => {
        serverPreviews.set(d.id, dataUrl);
        render();
      })
      .catch(() => {});
  }
}

function toggleButton(section, hidden) {
  const btn = document.createElement('button');
  btn.className = 'item more';
  if (hidden) {
    btn.innerHTML = '<span class="count"></span><span>Ver todas</span>';
    btn.querySelector('.count').textContent = `+${hidden}`;
    btn.setAttribute('aria-label', `Ver todas as ${section.items.length} decorações de "${section.title}"`);
  } else {
    btn.innerHTML = '<span>Ver menos</span>';
  }
  btn.addEventListener('click', () => {
    if (hidden) expanded.add(section.key);
    else expanded.delete(section.key);
    render();
  });
  return btn;
}

function render() {
  sectionsEl.replaceChildren(
    ...sections
      .filter((s) => s.items.length)
      .map((s) => {
        const isExpanded = expanded.has(s.key);
        const { shown, hidden } = visibleItems(s.items, { limit: SECTION_LIMIT, expanded: isExpanded, current });
        requestPreviews(shown);
        const wrap = document.createElement('section');
        const h = document.createElement('h2');
        h.textContent = s.title;
        const grid = document.createElement('div');
        grid.className = 'grid';
        grid.append(...shown.map(itemButton));
        if (hidden) grid.append(toggleButton(s, hidden));
        else if (isExpanded && s.items.length > SECTION_LIMIT + 1) grid.append(toggleButton(s, 0));
        wrap.append(h, grid);
        return wrap;
      }),
  );
  removeBtn.hidden = !current;
}

async function choose(decorationId) {
  setBusy(true);
  setStatus('Salvando…');
  try {
    await call('setDecoration', { guid, decorationId });
    current = decorationId;
    render();
    setStatus('Decoração salva.');
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    setBusy(false);
  }
}

removeBtn.addEventListener('click', async () => {
  setBusy(true);
  setStatus('Removendo…');
  try {
    await call('removeDecoration', { guid });
    current = null;
    render();
    setStatus('Decoração removida.');
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    setBusy(false);
  }
});

document.getElementById('manage').addEventListener('click', (e) => {
  e.preventDefault();
  host.openOptions();
});

async function loadSections() {
  const builtIn = await host.builtinCatalog();
  let server = [];
  try {
    server = (await call('serverCatalog', { fresh: true })).decorations;
  } catch {
    // sem servidor configurado: só as padrão
  }
  // As prévias do servidor são pedidas no render, só para os itens visíveis.
  sections = [
    { key: 'builtin', title: 'Padrão', items: builtIn.map((d) => ({ id: d.id, name: d.name, src: d.src })) },
    { key: 'server', title: 'Deste servidor', items: server.map((d) => ({ id: d.id, name: d.name, src: null })) },
  ];
}

(async () => {
  await loadSections();
  guid = await host.findGuid();
  if (!guid) {
    setStatus(host.texts?.noTeams ?? 'Abra o Teams (teams.microsoft.com) nesta aba para escolher sua decoração.');
    return;
  }
  try {
    current = (await call('getMine', { guid })).decorationId;
    const known = sections.some((s) => s.items.some((d) => d.id === current));
    if (!current) setStatus('Escolha uma decoração.');
    else if (!known) setStatus('Sua decoração atual não está disponível nesta versão ou neste servidor.');
    else setStatus('');
  } catch (err) {
    setStatus(err.message, true);
  }
  render();
})();
