'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { ICONS, iconSvg, iconButton } = require('../../app/teamsty/settings-ui/icons');

const SVG_NS = 'http://www.w3.org/2000/svg';
const NAMES = ['puzzle', 'paint', 'code', 'info', 'up', 'down', 'delete', 'refresh', 'folder', 'copy', 'back', 'add', 'upload', 'warning', 'error', 'settings', 'open', 'sparkle'];

// Minimal DOM stand-in: enough for icons.js to build elements.
function fakeNode(tag, ns = null) {
  const attrs = new Map();
  const listeners = {};
  return {
    tagName: tag,
    namespaceURI: ns,
    children: [],
    disabled: false,
    type: '',
    className: '',
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    append(...nodes) { this.children.push(...nodes); },
    addEventListener(ev, fn) { (listeners[ev] ??= []).push(fn); },
    click() { for (const fn of listeners.click ?? []) fn({}); },
  };
}
const doc = {
  createElement: (tag) => fakeNode(tag),
  createElementNS: (ns, tag) => fakeNode(tag, ns),
};

describe('teamsty settings ui: ícones', () => {
  it('todo ícone tem ao menos um path', () => {
    for (const name of NAMES) {
      assert.ok(Array.isArray(ICONS[name]) && ICONS[name].length > 0, name);
      for (const d of ICONS[name]) assert.match(d, /^[Mm][\d\s.,\-MmLlHhVvCcSsQqTtAaZz]+$/, name);
    }
  });

  it('iconSvg monta svg decorativo', () => {
    const svg = iconSvg(doc, 'copy');
    assert.equal(svg.namespaceURI, SVG_NS);
    assert.equal(svg.getAttribute('viewBox'), '0 0 20 20');
    assert.equal(svg.getAttribute('aria-hidden'), 'true');
    assert.equal(svg.getAttribute('focusable'), 'false');
    assert.equal(svg.children.length, ICONS.copy.length);
    for (const path of svg.children) {
      assert.equal(path.namespaceURI, SVG_NS);
      assert.equal(path.getAttribute('fill'), 'currentColor');
    }
  });

  it('iconSvg recusa nome desconhecido', () => {
    assert.throws(() => iconSvg(doc, 'nada'), /unknown icon/);
  });

  it('iconButton tem nome acessível', () => {
    let clicks = 0;
    const button = iconButton(doc, 'delete', 'Remover Tema', { onClick: () => clicks++, disabled: true, className: 'extra' });
    assert.equal(button.tagName, 'button');
    assert.equal(button.type, 'button');
    assert.equal(button.getAttribute('aria-label'), 'Remover Tema');
    assert.equal(button.getAttribute('title'), 'Remover Tema');
    assert.match(button.className, /\bicon-button\b/);
    assert.match(button.className, /\bextra\b/);
    assert.equal(button.disabled, true);
    assert.equal(button.children[0].namespaceURI, SVG_NS);
    button.click();
    assert.equal(clicks, 1);
  });
});

const fs = require('node:fs');
const path = require('node:path');
const UI_DIR = path.join(__dirname, '../../app/teamsty/settings-ui');
const read = (file) => fs.readFileSync(path.join(UI_DIR, file), 'utf8');

const COLOR_TOKENS = [
  'colorNeutralBackground1', 'colorNeutralBackground1Hover', 'colorNeutralBackground1Pressed', 'colorNeutralBackground1Selected',
  'colorNeutralBackground2', 'colorNeutralBackground3', 'colorSubtleBackgroundHover', 'colorSubtleBackgroundPressed',
  'colorSubtleBackgroundSelected', 'colorNeutralForeground1', 'colorNeutralForeground2', 'colorNeutralForeground3',
  'colorNeutralForegroundDisabled', 'colorNeutralForegroundOnBrand', 'colorNeutralStroke1', 'colorNeutralStroke1Hover',
  'colorNeutralStroke2', 'colorNeutralStrokeAccessible', 'colorNeutralBackgroundDisabled', 'colorBrandBackground',
  'colorBrandBackgroundHover', 'colorBrandBackgroundPressed', 'colorBrandBackground2', 'colorBrandForeground1',
  'colorBrandForegroundLink', 'colorCompoundBrandStroke', 'colorStrokeFocus2', 'colorStatusDangerForeground1',
  'colorStatusDangerBackground1', 'colorStatusDangerBorder1', 'colorStatusWarningForeground1', 'colorStatusWarningBackground1',
  'colorStatusWarningBorder1', 'shadow4',
];
const OTHER_TOKENS = [
  'borderRadiusSmall', 'borderRadiusMedium', 'borderRadiusLarge', 'borderRadiusXLarge', 'borderRadiusCircular',
  'durationFaster', 'curveEasyEase', 'fontFamilyBase', 'fontFamilyMonospace',
];

// Body of the block opened at `start` (index of its "{"), braces balanced.
function blockAt(css, start) {
  let depth = 0;
  for (let i = start; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(start + 1, i);
  }
  return '';
}
function block(css, header) {
  const at = css.indexOf(header);
  return at < 0 ? null : blockAt(css, css.indexOf('{', at));
}
const declares = (body, token) => new RegExp(`--${token}\\s*:`).test(body);

describe('teamsty settings ui: estrutura e estilo', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');

  it('mantém todos os ids usados pelo app.js', () => {
    const ids = new Set([...app.matchAll(/(?:\$|getElementById)\("([\w-]+)"\)/g)].map((m) => m[1]));
    assert.ok(ids.size > 20);
    for (const id of ids) assert.match(html, new RegExp(`id="${id}"`), id);
  });

  it('sem estilo inline (CSP)', () => {
    assert.doesNotMatch(html, /<style[\s>]/);
    assert.doesNotMatch(html, /\sstyle=/);
    assert.doesNotMatch(app, /\.style\b/);
    assert.doesNotMatch(read('icons.js'), /\.style\b/);
  });

  it('navegação vertical com ícones conhecidos', () => {
    assert.match(html, /role="tablist"[^>]*aria-orientation="vertical"/);
    for (const id of ['tab-plugins', 'tab-temas', 'tab-dev', 'tab-sobre']) assert.match(html, new RegExp(`id="${id}"`));
    const icons = [...html.matchAll(/data-icon="([\w-]+)"/g)].map((m) => m[1]);
    assert.ok(icons.length >= 4);
    for (const name of icons) assert.ok(Object.hasOwn(ICONS, name), name);
    const iconsAt = html.indexOf('src="icons.js"');
    assert.ok(iconsAt > 0 && iconsAt < html.indexOf('src="app.js"'));
  });

  it('tokens nos dois temas', () => {
    const light = block(css, ':root');
    const dark = block(block(css, '@media (prefers-color-scheme: dark)') ?? '', ':root');
    assert.ok(light && dark);
    for (const token of [...COLOR_TOKENS, ...OTHER_TOKENS]) assert.ok(declares(light, token), `claro: ${token}`);
    for (const token of COLOR_TOKENS) assert.ok(declares(dark, token), `escuro: ${token}`);
    assert.match(light, /--colorBrandBackground:\s*#5b5fc7;/i);
    assert.match(dark, /--colorBrandBackground:\s*#4f52b2;/i);
  });

  it('cores só por token', () => {
    const rest = css.replace(/:root\s*\{[^}]*\}/g, '');
    assert.doesNotMatch(rest, /#[0-9a-f]{3,8}\b/i);
    assert.doesNotMatch(rest, /rgba?\(/);
  });

  it('identidade antiga removida', () => {
    for (const old of ['--tongue', '--violet', '#6b4ce6']) assert.ok(!css.includes(old), old);
  });

  it('foco visível com token', () => {
    assert.match(css, /:focus-visible[^{]*\{[^}]*var\(--colorStrokeFocus2\)/);
  });

  it('janela estreita mantém rótulos acessíveis', () => {
    const narrow = block(css, '@media (max-width: 560px)');
    assert.ok(narrow);
    const label = narrow.match(/\.nav-label[^{]*\{([^}]*)\}/);
    assert.ok(label);
    assert.doesNotMatch(label[1], /display:\s*none/);
    assert.match(label[1], /clip/);
  });
});

describe('teamsty settings ui: componentes', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');

  it('ícones referenciados existem', () => {
    const used = [
      ...app.matchAll(/icon(?:Button|Svg)\(document, "([\w-]+)"/g),
      ...html.matchAll(/data-icon="([\w-]+)"/g),
    ].map((m) => m[1]);
    assert.ok(used.some((n) => n === 'delete'));
    for (const name of used) assert.ok(Object.hasOwn(ICONS, name), name);
  });

  it('modo seguro é barra de mensagem', () => {
    const banner = html.slice(html.indexOf('id="safe-banner"'), html.indexOf('id="safe-exit"'));
    assert.match(html, /<div id="safe-banner" class="[^"]*\bmessage-bar\b[^"]*\bwarning\b/);
    assert.match(banner, /data-icon="warning"/);
  });

  it('componentes estilizados', () => {
    assert.match(css, /\.switch:checked\s*\{[^}]*var\(--colorBrandBackground\)/);
    assert.match(css, /\.icon-button\s*[{,]/);
    assert.match(css, /\.message-bar\.warning\s*[{,]/);
    assert.match(css, /\.badge\.unreviewed\s*\{[^}]*var\(--colorStatusWarning/);
    const disabled = css.match(/button:disabled\s*\{([^}]*)\}/);
    assert.ok(disabled);
    assert.doesNotMatch(disabled[1], /opacity/);
  });

  it('sem setas de texto', () => {
    assert.ok(!app.includes('text: "↑"'));
    assert.ok(!app.includes('text: "↓"'));
    assert.ok(!html.includes('← Voltar'));
  });
});

describe('teamsty settings ui: ajustes da revisão', () => {
  const css = read('style.css');
  const rule = (selector) => {
    const m = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.[\]()+:]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
    return m ? m[1] : null;
  };

  it('itens da navegação alinhados à esquerda e sem negrito fora do selecionado', () => {
    const item = rule('.nav-item');
    assert.ok(item);
    assert.match(item, /justify-content:\s*flex-start/);
    assert.match(item, /font-weight:\s*400/);
  });

  it('atributo hidden sempre esconde (painel do plugin, formulários)', () => {
    assert.match(css, /(?:^|\n)\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/);
  });

  it('separa os temas ligados dos desligados', () => {
    const sep = rule('.theme.on + .theme:not(.on)');
    assert.ok(sep);
    assert.match(sep, /border-top:\s*2px solid var\(--colorNeutralStroke1\)/);
  });
});

describe('teamsty settings ui: layout do Teams', () => {
  const html = read('index.html');
  const css = read('style.css');
  const app = read('app.js');
  const panel = (id) => {
    const start = html.indexOf(`<section id="${id}"`);
    return html.slice(start, html.indexOf('</section>', start));
  };

  it('cabeçalho nas duas colunas, título da seção no conteúdo', () => {
    assert.equal((html.match(/class="pane-header"/g) ?? []).length, 2);
    assert.match(html, /<h1 id="page-title" class="page-title">Plugins<\/h1>/);
    assert.match(app, /\$\("page-title"\)\.textContent/);
  });

  it('Sobre é a última aba, no rodapé da navegação', () => {
    const tabs = [...html.matchAll(/<button role="tab"[^>]*>/g)].map((m) => m[0]);
    assert.equal(tabs.length, 4);
    assert.match(tabs.at(-1), /id="tab-sobre"/);
    assert.match(tabs.at(-1), /\bnav-bottom\b/);
  });

  it('cada seção é feita de cartões', () => {
    for (const id of ['panel-temas', 'panel-dev', 'panel-sobre']) assert.match(panel(id), /class="card\b/, id);
    assert.match(app, /className: "plugin card"/);
  });

  it('interruptor com estado em texto', () => {
    const switches = (html.match(/class="switch"/g) ?? []).length;
    assert.ok(switches >= 2);
    assert.equal((html.match(/class="switch-state" aria-hidden="true"/g) ?? []).length, switches);
    assert.match(app, /switch-state/);
    assert.match(css, /:has\(\.switch:checked\)\s+\.switch-state::after\s*\{[^}]*"Ligado"/);
    assert.match(css, /\.switch-state::after\s*\{[^}]*"Desligado"/);
  });

  it('item ativo sem barra lateral e cartão sem sombra', () => {
    assert.doesNotMatch(css, /\.nav-item\[aria-selected="true"\]::before/);
    const card = css.match(/(?:^|\n)\.card\s*\{([^}]*)\}/);
    assert.ok(card);
    assert.doesNotMatch(card[1], /box-shadow/);
    assert.match(card[1], /border:\s*1px solid/);
  });

  it('opção da animação de abertura na aba Temas, salva pelo preload', () => {
    const temas = html.slice(html.indexOf('id="panel-temas"'), html.indexOf('id="panel-dev"'));
    assert.match(temas, /data-icon="sparkle"/);
    assert.ok(temas.indexOf('data-icon="sparkle"') < temas.indexOf('data-icon="color"'), 'primeiro cartão da aba, sem rolar');
    assert.match(temas, /volta a logo animada do Teams/);
    assert.match(temas, /Animação de abertura/);
    assert.match(temas, /<label for="splash" class="setting-label">/);
    assert.match(temas, /<input type="checkbox" id="splash" class="switch" role="switch">/);
    assert.match(app, /api\.general\.setSplash\(splash\.checked\)/);
    assert.match(app, /splash\.checked = g\.splash !== false/);
    assert.match(read('preload.js'), /setSplash: invoke\("teamsty:general:set-splash"\)/);
  });
});
