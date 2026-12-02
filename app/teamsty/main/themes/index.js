// Teamsty theme service entry point. The injector is a process-wide singleton
// so frame hooks can attach frames before the service is fully configured.
const { createInjector } = require("./injector");

let injector = null;

function getInjector() {
  injector ??= createInjector();
  return injector;
}

module.exports = { getInjector };
