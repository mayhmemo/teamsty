// Tudo o que as telas do Decor (popup e opções, copiadas do teams-decor) pedem ao ambiente: esta
// é a versão do Teamsty. A tela roda num iframe isolado da janela do Teamsty e só fala com ela por
// postMessage (veja settings-ui/panelHost.js). O perfil vem de ?profile= na URL.
(function (root) {
  'use strict';

  const FALLBACK = 'Não foi possível falar com o Teamsty.';
  const CLOSED = 'Este perfil não está aberto. Abra o Teams nele e tente de novo.';

  function createHost({ win, parent, location, document }) {
    let nextId = 1;
    const pending = new Map();

    win.addEventListener('message', (event) => {
      if (event.source !== parent) return;
      const data = event.data;
      if (!data || typeof data !== 'object' || data.teamstyPanel !== 1 || !pending.has(data.id)) return;
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.ok === true) resolve(data.value);
      else reject(new Error(typeof data.message === 'string' ? data.message : data.code === 'invalid' ? CLOSED : FALLBACK));
    });

    function send(op, fields) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        parent.postMessage({ teamstyPanel: 1, id, op, ...fields }, '*');
      });
    }

    const fromUrl = new URLSearchParams(location.search).get('profile');
    let profilesPromise = null;
    const profiles = () => (profilesPromise ??= send('profiles', {}).catch(() => []));
    let profilePromise = null;
    const profile = () =>
      (profilePromise ??= fromUrl ? Promise.resolve(fromUrl) : profiles().then((list) => list[0]?.key ?? 'default'));

    const pageUrl = (page, key) => `${page}?profile=${encodeURIComponent(key)}`;
    const currentPage = () => (/options\.html$/.test(location.pathname ?? '') ? 'options.html' : 'popup.html');

    const host = {
      texts: { noTeams: 'Abra o Teams neste perfil para escolher sua decoração.' },
      /** Chama a parte nativa do Decor. Devolve o resultado ou lança Error com a mensagem para o usuário. */
      async call(type, extra = {}) {
        return send('call', { profile: await profile(), method: type, args: [extra] });
      },
      /** GUID de quem está logado no Teams deste perfil (null se o Teams não estiver aberto nele). */
      async findGuid() {
        return (await host.call('whoami')).guid ?? null;
      },
      builtinCatalog() {
        return host.call('builtinCatalog');
      },
      async openOptions() {
        location.href = pageUrl('options.html', await profile());
      },
      async saveFile(name, text) {
        await send('saveFile', { name, text });
      },
      async copyText(text) {
        await send('copy', { text });
      },

      /** Barra do Teamsty no topo da tela: de qual perfil é a identidade e as duas telas. */
      async mountBar() {
        const [list, key] = await Promise.all([profiles(), profile()]);
        const el = (tag, props = {}, children = []) => {
          const node = document.createElement(tag);
          for (const [k, v] of Object.entries(props)) {
            if (k === 'text') node.textContent = v;
            else node.setAttribute(k, v);
          }
          for (const child of children) node.appendChild(child);
          return node;
        };

        const style = el('link', { rel: 'stylesheet', href: 'host.css' });
        document.head.appendChild(style);

        const select = el('select', { id: 'teamsty-profile', 'aria-label': 'Perfil' });
        const known = list.some((p) => p.key === key) ? list : [...list, { key, name: key === 'default' ? 'Conta principal' : key }];
        for (const p of known) select.appendChild(el('option', { value: p.key, text: p.name }));
        select.value = key;
        if (known.length < 2) select.setAttribute('disabled', '');
        select.addEventListener('change', () => {
          location.href = pageUrl(currentPage(), select.value);
        });

        const bar = el('nav', { class: 'teamsty-bar', 'aria-label': 'Decor' }, [
          el('label', { for: 'teamsty-profile', text: 'Identidade de:' }),
          select,
          el('span', { class: 'teamsty-links' }, [
            el('a', { href: pageUrl('popup.html', key), text: 'Decoração' }),
            el('a', { href: pageUrl('options.html', key), text: 'Chave e servidor' }),
          ]),
        ]);
        document.body.insertBefore(bar, document.body.children[0] ?? null);
      },
    };
    return host;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createHost };
    return;
  }
  const host = createHost({ win: root, parent: root.parent, location: root.location, document: root.document });
  root.TeamsDecorHost = host;
  root.document.addEventListener('DOMContentLoaded', () => {
    host.mountBar().catch(() => {});
  });
})(globalThis);
