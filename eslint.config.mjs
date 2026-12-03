import globals from "globals";
import pluginJs from "@eslint/js";

export default [
  // Flat config does not read .gitignore, so local build trees (Flatpak, snap)
  // that copy the app sources are listed here too.
  {
    ignores: [
      ".claude/", "dist/", "docs-site/build/", "docs-site/.docusaurus/",
      "test-results/", "playwright-report/",
      "parts/", ".flatpak-builder/", "flatpak-build/", "snap/.snapcraft/",
      // Copied from teams-decor by scripts/sync-decor-lib.mjs (linted there).
      "app/teamsty/plugins/decor/lib/", "app/teamsty/plugins/decor/popup.js", "app/teamsty/plugins/decor/options.js",
    ],
  },
  { files: ["**/*.js"], languageOptions: { sourceType: "commonjs" } },
  {
    files: ["tests/e2e/**/*.js", "playwright.config.js"],
    ignores: ["tests/e2e/authenticated/helpers.js"],
    languageOptions: { sourceType: "module" },
  },
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  pluginJs.configs.recommended,
  {
    rules: {
      "no-var": "error",
      "eqeqeq": ["error", "always", { null: "ignore" }],
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  // Playwright requires a destructuring pattern for the fixtures argument,
  // so `async ({}, testInfo) =>` is the only way to reach testInfo.
  { files: ["tests/e2e/**/*.js"], rules: { "no-empty-pattern": "off" } },
];
