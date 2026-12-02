"use strict";
// Example plugin, page part: a small badge right after your avatar in the
// title bar. Clicking it asks the native part to count, per profile.
// Builds its DOM with createElement/textContent (Teams enforces Trusted Types).
let badge = null;

function render(values) {
  if (!badge) return;
  badge.textContent = values.texto || "Tasty";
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
        const count = await ctx.native.call("click");
        badge.title = `Cliques neste perfil: ${count}`;
      } catch (err) {
        ctx.log.warn("click failed", err?.code);
      }
    });
    render(ctx.settings.get());
    trigger.after(badge);
  });
  ctx.settings.onChange(render);
}

function stop() {
  badge?.remove();
  badge = null;
}

module.exports = { start, stop };
