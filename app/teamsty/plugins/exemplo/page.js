"use strict";
// Example plugin, page part: a small badge right after your avatar in the
// title bar, with this profile's click count. Clicking it asks the native
// part to count. Builds its DOM with createElement/textContent (Teams
// enforces Trusted Types).
let badge = null;
let clicks = 0;
let current = {};

function render(values) {
  current = values;
  if (!badge) return;
  const text = values.texto || "Tasty";
  badge.textContent = clicks > 0 ? `${text} ${clicks}` : text;
  badge.title = `Cliques neste perfil: ${clicks}`;
  badge.setAttribute("data-cor", values.cor);
  if (values.mostrar) badge.removeAttribute("hidden");
  else badge.setAttribute("hidden", "");
}

function start(ctx) {
  ctx.observe('[data-tid="me-control-avatar-trigger"]', (trigger) => {
    badge?.remove();
    badge = trigger.ownerDocument.createElement("span");
    badge.className = "teamsty-exemplo";
    badge.setAttribute("role", "button");
    badge.setAttribute("tabindex", "0");
    badge.addEventListener("click", async () => {
      try {
        clicks = await ctx.native.call("click");
        render(current);
      } catch (err) {
        ctx.log.warn("click failed", err?.code);
      }
    });
    render(ctx.settings.get());
    trigger.after(badge);
    ctx.native.call("count").then(
      (count) => { clicks = count; render(current); },
      (err) => ctx.log.warn("count failed", err?.code),
    );
  });
  ctx.settings.onChange(render);
}

function stop() {
  badge?.remove();
  badge = null;
  clicks = 0;
}

module.exports = { start, stop };
