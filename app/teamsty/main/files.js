// Files the user saves from a plugin panel (key backups): readable only by the
// owner. `mode` only applies when the file is created, so an overwritten file
// gets chmod too.
const fs = require("node:fs/promises");

async function writePrivate(file, text) {
  await fs.writeFile(file, text, { mode: 0o600 });
  await fs.chmod(file, 0o600);
}

module.exports = { writePrivate };
