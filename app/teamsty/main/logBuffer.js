// The last lines plugins wrote with ctx.log, plus plugin failures, for the
// Developer section of the Teamsty window. Memory only: nothing is saved.
const LEVELS = new Set(["info", "warn", "error"]);

function asText(value) {
  if (typeof value === "string") return value;
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return "[objeto]";
  }
}

function createLogBuffer({ max = 200, maxText = 500, now = Date.now } = {}) {
  let lines = [];
  return {
    add(level, source, args) {
      let text = (Array.isArray(args) ? args : [args]).map(asText).join(" ");
      if (text.length > maxText) text = `${text.slice(0, maxText - 1)}…`;
      lines.push({ time: now(), level: LEVELS.has(level) ? level : "info", source: String(source), text });
      if (lines.length > max) lines.shift();
    },
    list: () => lines.map((line) => ({ ...line })),
    clear() {
      lines = [];
    },
  };
}

module.exports = { createLogBuffer };
