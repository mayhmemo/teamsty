"use strict";
// Decor, parte da página: liga o núcleo do teams-decor (lib/page-core.js) ao Teams do Teamsty.
// Também conta à parte nativa quem está logado neste perfil, para o painel saber o GUID.
const path = require("node:path");

const ME = '[data-tid="me-control-avatar"]';
const CHECK_MS = 10_000; // o avatar pode trocar de src depois de aparecer
const RESEND_MS = 5 * 60_000; // a parte nativa guarda o GUID só em memória

function createAdapter(ctx, env) {
  const catalog = require(path.join(__dirname, "decorations", "catalog.json"));
  const builtin = new Map(catalog.map((d) => [d.id, ctx.assetUrl(`decorations/${path.basename(d.file)}`)]));

  const core = env.createDecorPage({
    document: env.document,
    MutationObserver: env.MutationObserver,
    builtin,
    call: (type, msg) => ctx.native.call(type, msg),
    onChanged: (fn) => ctx.native.on("changed", fn),
  });

  let sent = null;
  function report(force = false) {
    const guid = core.findOwnGuid();
    if (!guid || (guid === sent && !force)) return;
    sent = guid;
    ctx.native.call("me", guid).catch((err) => {
      sent = null;
      ctx.log.warn("me failed", err?.code);
    });
  }

  core.start();
  ctx.observe(ME, () => report());
  const timers = [env.setInterval(() => report(), CHECK_MS), env.setInterval(() => report(true), RESEND_MS)];

  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      for (const id of timers) env.clearInterval(id);
      core.stop();
    },
  };
}

let adapter = null;

function start(ctx) {
  const { createDecorPage } = require("./lib/page-core.js");
  adapter = createAdapter(ctx, {
    document: globalThis.document,
    MutationObserver: globalThis.MutationObserver,
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    createDecorPage,
  });
}

function stop() {
  adapter?.stop();
  adapter = null;
}

module.exports = { start, stop, createAdapter };
