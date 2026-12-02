# Agent instructions

## Project overview

- This repository is Dugar Portfolio, a static Progressive Web App for an Indian family portfolio.
- It uses plain HTML, CSS, JavaScript, browser APIs, vendored libraries, and a Cloudflare relay. There is no build system or npm package manifest.
- The app is loaded from `index.html`; JavaScript script order is significant.
- Portfolio state is primarily stored in browser `localStorage` under `fp_state_v1`, cached market data under `fp_cache_v1`, and documents in IndexedDB. Preserve these keys and compatibility with existing saved data.
- Optional account sync encrypts portfolio data before uploading it to the user's own Google Drive app folder. API credentials remain sensitive and must not be committed.

## Repository layout

- `index.html` is the application shell and defines script load order.
- `css/app.css` contains the shared UI styles.
- `js/app.js` owns application state, UI, screen rendering, forms, save/load, network refresh, and PWA behavior.
- `js/core.js` contains shared state migration and pure portfolio, date, FD, holding, and formatting logic.
- `js/analytics.js`, `js/fdparse.js`, `js/fdocr.js`, `js/fdgroup.js`, `js/gsearch.js`, `js/mfcodes.js`, and `js/pdfdocs.js` are focused browser/Node-compatible modules.
- `js/account.js`, `js/secure.js`, `js/gdrive.js`, `js/config.js`, `js/vault.js`, `js/net.js`, and `js/livedata.js` handle account security, sync, local documents, and network integrations.
- `tests/*.test.js` are standalone Node.js tests.
- `lib/` contains vendored browser libraries and OCR/PDF resources. Do not replace vendored files with package downloads unless explicitly required.
- `sw.js` controls offline caching; `manifest.webmanifest` controls PWA installation; `relay/worker.js` is the optional Cloudflare relay.
- `README.md` documents releases and important feature behavior.

## Development rules

- Prefer the smallest change that fixes the root cause and existing behavior.
- Add or update focused tests under `tests/` for new behavior or bugs.
- Keep browser modules compatible with Node tests where they already expose `module.exports`; avoid DOM-only dependencies in pure modules.
- New DOM-facing modules should follow existing `window.*` naming and load in `index.html` in dependency order.
- Use existing helpers in `js/core.js` and nearby modules instead of duplicating parsing, formatting, migration, or matching logic.
- Use Indian formatting conventions and IST calculations already present in the code. Use `Core.parseDate`, `Core.isoDate`, `Core.fmtINR`, and `Core.fmtShort` rather than introducing unrelated formatting implementations.
- Escape user-derived HTML with the existing `esc()` pattern or an equivalent repository-standard guard.
- Preserve support for desktop and mobile PWA layouts, and keep keyboard and accessibility behavior intact.
- Do not add runtime dependencies or introduce a build tool for a plain change.

## State and migrations

- Treat `S` as existing application state and cache data as replaceable when practical.
- When changing persisted state shape, update `C.migrate()` and add an idempotent migration test.
- Preserve state/storage keys, snapshot keys, and document vault compatibility unless a migration explicitly replaces them.
- One-time or compatibility changes should keep a safety copy when existing behavior requires recovery.
- Validate imported, restored, decrypted, or manually edited state before using it.

## Security and privacy

- Data stays on the user's device unless they explicitly enable backup, sync, or sharing.
- Never log, display, or commit passwords, Recovery Keys, OAuth tokens, API secrets, or decrypted portfolio data.
- `js/config.js` may contain public OAuth client configuration, but never private credentials.
- Keep `net.js` and the service worker from intercepting or caching Google/Drive/Gmail origins.
- Mask PAN, Aadhaar, bank, DP, folio, and other sensitive identifiers in UI and PDF output according to existing patterns.

## PWA and release changes

- When adding or moving a local JS/CSS/image/font/PDF asset used by the app shell, add it to `SHELL` in `sw.js`.
- Keep `APP_VERSION` in `js/app.js`, `VERSION` in `sw.js`, and `version.json.version` synchronized.
- Add concise release notes to `version.json` for released-version changes.
- Cross-origin price, NAV, news, Google, Drive, and Gmail requests must continue to be network-only and must not be intercepted or cached by `sw.js`.

## Validation

- Run syntax checks for JavaScript:
  `for f in js/*.js sw.js relay/worker.js; do node --check "$f"; done`
- Run the standalone tests:
  `mkdir -p /tmp/t && for t in tests/*.test.js; do node "$t" || break; done`
- Every test file should end with `all checks passed` or `all passed`; a test failure is not solved by changing the assertion unless the required behavior truly changed.
- For PDF tests, ensure `/tmp/t/` exists before running `tests/pdfdocs.test.js`.
- Use the smallest relevant test command during development, then run the full suite before completion.
- Also verify PWA behavior through a local HTTP server because service-worker registration does not run from `file:` URLs.
