'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

describe('teamsty logo (coelho de língua de fora)', () => {
  const icon = read('build/teamsty-icon.svg');

  it('ícone do app: coelho do Fluent Emoji sobre o quadrado roxo do Teams', () => {
    assert.match(icon, /viewBox="0 0 32 32"/);
    assert.match(icon, /<rect width="32" height="32" rx="7" fill="#5B5FC7"\/>/);
    assert.match(icon, /fill="#CDC4D6"/); // head from the Rabbit face emoji
    assert.match(icon, /fill="#FF6F91"/); // tongue
    assert.match(icon, /fluentui-emoji/);
  });

  it('logo da janela é o mesmo desenho', () => {
    const html = read('app/teamsty/settings-ui/index.html');
    const mark = html.slice(html.indexOf('<svg class="mark"'), html.indexOf('</svg>', html.indexOf('<svg class="mark"')));
    assert.match(mark, /viewBox="0 0 32 32"/);
    assert.match(mark, /fill="#5B5FC7"/);
    assert.match(mark, /fill="#FF6F91"/);
    assert.doesNotMatch(mark, /#6b4ce6/);
  });

  it('botão na barra do Teams usa o coelho sem fundo (v1, olhos abertos)', () => {
    const button = read('app/teamsty/page/button.js');
    assert.match(button, /viewBox: "0 0 32 32"/);
    assert.match(button, /#CDC4D6/);
    assert.match(button, /#FF6F91/);
    assert.match(button, /#1C1C1C/); // open eyes from the emoji
    assert.doesNotMatch(button, /#5B5FC7"\s*\}\)/); // no purple tile
    assert.doesNotMatch(button, /#6b4ce6/);
  });

  it('PNGs gerados a partir do novo ícone', () => {
    for (const size of [16, 32, 256, 1024]) {
      const png = fs.readFileSync(path.join(ROOT, `build/icons/${size}x${size}.png`));
      assert.equal(png.readUInt32BE(16), size);
      assert.equal(png.readUInt32BE(20), size);
    }
  });

  it('aviso de licença dos ícones e emojis da Microsoft vai no app', () => {
    const notice = read('app/teamsty/THIRD_PARTY_NOTICES.md');
    assert.match(notice, /fluentui-emoji/);
    assert.match(notice, /fluentui-system-icons/);
    assert.match(notice, /MIT License/);
    assert.match(notice, /Copyright \(c\) Microsoft Corporation\./);
  });
});

describe('teamsty logo na bandeja e na janela', () => {
  const TrayIconChooser = require('../../app/browser/tools/trayIconChooser');
  const iconFolder = path.join(ROOT, 'app/teamsty/assets/icons');

  it('o escolhedor da bandeja usa os ícones do Teamsty', () => {
    for (const appIconType of ['default', 'light', 'dark']) {
      const file = new TrayIconChooser({ appIconType }).getFile();
      assert.equal(path.dirname(file), iconFolder, appIconType);
      assert.ok(fs.existsSync(file), file);
    }
  });

  it('ícone escolhido pelo usuário continua valendo', () => {
    assert.equal(new TrayIconChooser({ appIcon: '/tmp/meu.png', appIconType: 'default' }).getFile(), '/tmp/meu.png');
  });

  it('existem todos os tamanhos e variações, com o tamanho certo', () => {
    for (const name of ['icon', 'icon-monochrome-dark', 'icon-monochrome-light']) {
      for (const size of [16, 96]) {
        const png = fs.readFileSync(path.join(iconFolder, `${name}-${size}x${size}.png`));
        assert.equal(png.readUInt32BE(16), size, `${name} ${size}`);
        assert.equal(png.readUInt32BE(20), size, `${name} ${size}`);
      }
    }
  });
});
