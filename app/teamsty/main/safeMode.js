// Safe mode (spec 7.6): start without plugins and themes when asked with
// --teamsty-safe-mode, or after two starts in a row that never reached 20 s
// of use (the app crashed while starting). A normal quit counts as healthy,
// unless a Teams page crashed first (upstream quits the app when that
// happens, which would otherwise look like a clean exit).
const fs = require("node:fs");
const path = require("node:path");

const FLAG = "--teamsty-safe-mode";
const HEALTHY_AFTER_MS = 20000;
const MAX_FAILURES = 2;

function read(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return { pending: data?.pending === true, failures: Number.isInteger(data?.failures) ? data.failures : 0 };
  } catch {
    return { pending: false, failures: 0 };
  }
}

function write(file, data) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(data));
    fs.renameSync(`${file}.tmp`, file);
  } catch {
    console.warn("[teamsty] Could not record the startup state.");
  }
}

function createSafeMode({ argv = process.argv, file, timeoutMs = HEALTHY_AFTER_MS, setTimer = setTimeout }) {
  const previous = read(file);
  const failures = previous.pending ? previous.failures + 1 : previous.failures;
  const flag = argv.includes(FLAG);
  const reason = flag ? "flag" : failures >= MAX_FAILURES ? "crashes" : null;

  write(file, { pending: true, failures });

  let healthy = false;
  let crashed = false;
  function markHealthy() {
    if (healthy || crashed) return;
    healthy = true;
    write(file, { pending: false, failures: 0 });
  }
  setTimer(markHealthy, timeoutMs)?.unref?.();

  return {
    active: reason !== null,
    reason,
    markHealthy,
    markCrashed() {
      if (!healthy) crashed = true;
    },
    exitArgs: () => argv.slice(1).filter((arg) => arg !== FLAG),
  };
}

module.exports = { createSafeMode, FLAG };
