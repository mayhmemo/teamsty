"use strict";
// The discreet Teamsty button in the Teams title bar, right before the "…"
// next to the avatar. If Teams changes and the bar is gone, it simply does
// not show; it never throws.
const { own } = require("./own");

const SVG_NS = "http://www.w3.org/2000/svg";
const BUTTON_ID = "teamsty-open-button";
const STYLE_ID = "teamsty-button-style";
const CHECK_MS = 2000;

const CSS = `
#${BUTTON_ID} {
  display: inline-flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; margin: 0 2px; padding: 0;
  border: 0; border-radius: 4px; background: transparent; cursor: pointer;
}
#${BUTTON_ID}:hover { background: rgba(128, 128, 128, 0.18); }
#${BUTTON_ID}:focus-visible { outline: 2px solid #6b4ce6; outline-offset: 1px; }
#${BUTTON_ID} svg { width: 20px; height: 20px; }
`;

function svg(document, tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function buildButton(document, onClick) {
  const button = document.createElement("button");
  button.id = BUTTON_ID;
  button.setAttribute("type", "button");
  button.setAttribute("aria-label", "Teamsty");
  button.setAttribute("title", "Teamsty");
  const icon = svg(document, "svg", { viewBox: "64 64 896 896", "aria-hidden": "true" });
  icon.append(
    svg(document, "rect", { x: "64", y: "64", width: "896", height: "896", rx: "220", fill: "#6b4ce6" }),
    svg(document, "path", { d: "M232 440 Q512 760 792 440 Q512 560 232 440 Z", fill: "#2a1a5e" }),
    svg(document, "path", { d: "M232 440 Q512 760 792 440", fill: "none", stroke: "#fff", "stroke-width": "44", "stroke-linecap": "round" }),
    svg(document, "path", { d: "M432 560 Q432 800 540 800 Q648 800 640 560 Z", fill: "#ff6f91" }),
    svg(document, "circle", { cx: "372", cy: "330", r: "46", fill: "#fff" }),
    svg(document, "circle", { cx: "652", cy: "330", r: "46", fill: "#fff" }),
  );
  button.appendChild(icon);
  button.addEventListener("click", (event) => {
    event.preventDefault?.();
    event.stopPropagation?.();
    onClick();
  });
  return button;
}

function mountButton(options) {
  const document = own(options, "document");
  const observer = own(options, "observer");
  const onClick = own(options, "onClick");
  const setInterval = own(options, "setInterval") ?? globalThis.setInterval;
  const clearInterval = own(options, "clearInterval") ?? globalThis.clearInterval;
  let button = null;
  let style = null;

  function place() {
    try {
      const slot = document.querySelector('[data-tid="titlebar-end-slot"]');
      if (!slot) return;
      if (button?.isConnected && slot.contains(button)) return;
      button ??= buildButton(document, onClick);
      if (!style?.isConnected) {
        style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = CSS;
        (document.head ?? document.documentElement).appendChild(style);
      }
      let anchor = slot.querySelector('[data-tid="more-options-header"]');
      while (anchor && anchor.parentNode !== slot) anchor = anchor.parentNode;
      slot.insertBefore(button, anchor ?? null);
    } catch {
      // the bar changed shape; stay out of the way
    }
  }

  const offSlot = observer.observe('[data-tid="titlebar-end-slot"]', place);
  const offMore = observer.observe('[data-tid="more-options-header"]', place);
  const timer = setInterval(place, CHECK_MS);
  timer?.unref?.(); // Node only (tests); a no-op in the page
  place();

  return () => {
    offSlot();
    offMore();
    clearInterval(timer);
    button?.remove();
    style?.remove();
  };
}

module.exports = { mountButton };
