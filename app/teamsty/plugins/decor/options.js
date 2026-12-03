const $ = (id) => document.getElementById(id);
const host = globalThis.TeamsDecorHost;
const call = (type, extra) => host.call(type, extra);

function status(el, text, kind = '') {
  el.textContent = text;
  el.className = `status ${kind}`;
}

async function withBusy(form, fn) {
  const btn = form.querySelector('button');
  btn.disabled = true;
  try {
    await fn();
  } finally {
    btn.disabled = false;
  }
}

let hasKey = false;

async function refresh() {
  const info = await call('keyInfo');
  hasKey = info.exists;
  $('fingerprint').textContent = info.exists ? info.fingerprint : 'nenhuma chave ainda';
  $('replace-row').hidden = !info.exists;
  const exportBtn = $('export-form').querySelector('button');
  exportBtn.disabled = !info.exists || !info.exportable;
  if (!info.exists) status($('export-status'), 'Ainda não há chave. Ela é criada quando você escolhe a primeira decoração.');
  else if (!info.exportable) {
    status(
      $('export-status'),
      'Esta chave foi criada numa versão antiga e não pode ser exportada. Remova sua decoração no popup e escolha de novo para gerar uma chave exportável.',
      'error',
    );
  }
}

$('export-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const out = $('export-status');
  if ($('export-pass').value !== $('export-pass2').value) return status(out, 'As senhas não conferem.', 'error');
  withBusy(form, async () => {
    status(out, 'Cifrando…');
    try {
      const { backup } = await call('exportKey', { passphrase: $('export-pass').value });
      await host.saveFile('teams-decor-chave.json', backup);
      form.reset();
      status(out, 'Arquivo gerado. Guarde-o junto com a senha.', 'ok');
    } catch (err) {
      status(out, err.message, 'error');
    }
  });
});

$('import-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const out = $('import-status');
  if (hasKey && !$('replace-ok').checked) return status(out, 'Confirme que quer substituir a chave atual.', 'error');
  const file = $('import-file').files[0];
  if (!file) return status(out, 'Escolha o arquivo.', 'error');
  if (file.size > 10_000) return status(out, 'Arquivo inválido: não é um backup do Teams Decor.', 'error');
  withBusy(form, async () => {
    status(out, 'Decifrando…');
    try {
      const { fingerprint } = await call('importKey', { backup: await file.text(), passphrase: $('import-pass').value });
      form.reset();
      await refresh();
      status(out, `Chave importada (${fingerprint}). Abra o popup no Teams para conferir sua decoração.`, 'ok');
    } catch (err) {
      status(out, err.message, 'error');
    }
  });
});

async function refreshServer() {
  const { apiBase, custom, defaultApiBase } = await call('getServer');
  $('server-current').textContent = apiBase || 'nenhum (configure abaixo)';
  $('server-url').value = custom ? apiBase : '';
  $('server-reset').hidden = !custom;
  $('server-reset').textContent = defaultApiBase ? 'Restaurar padrão' : 'Limpar';
  if (!apiBase) $('advanced').open = true;
}

async function saveServer(apiBase, form) {
  const out = $('server-status');
  await withBusy(form, async () => {
    status(out, 'Testando conexão…');
    try {
      const res = await call('setServer', { apiBase });
      await refreshServer();
      status(out, res.apiBase ? `Conectado a ${res.apiBase}.` : 'Servidor removido.', 'ok');
    } catch (err) {
      status(out, err.message, 'error');
    }
  });
}

$('server-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!$('server-url').value.trim()) return status($('server-status'), 'Informe o endereço do servidor.', 'error');
  saveServer($('server-url').value, e.currentTarget);
});

$('server-reset').addEventListener('click', () => saveServer('', $('server-form')));

if (location.hash === '#server') $('advanced').open = true;

async function refreshUserCode() {
  const { code, live } = await call('userCode');
  $('copy-code').hidden = !code;
  if (!code) {
    $('user-code').textContent = '—';
    status($('code-status'), 'Abra o Teams web numa aba e recarregue esta página.');
    return;
  }
  // Em grupos de 8 só para leitura; a cópia vai sem espaços.
  $('user-code').textContent = code.match(/.{8}/g).join(' ');
  $('copy-code').onclick = async () => {
    try {
      await host.copyText(code);
      status($('code-status'), 'Código copiado.', 'ok');
    } catch {
      status($('code-status'), 'Não foi possível copiar; selecione o código e copie manualmente.', 'error');
    }
  };
  if (!live) status($('code-status'), 'Código da última vez que você usou o Teams com a extensão.');
}

refresh().catch((err) => status($('export-status'), err.message, 'error'));
refreshUserCode().catch((err) => status($('code-status'), err.message, 'error'));
refreshServer().catch((err) => status($('server-status'), err.message, 'error'));
