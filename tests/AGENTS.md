# Test Guide

## OVERVIEW

The kantine-overview test suite is a collection of plain Node scripts. There is no Jest, Vitest, or Mocha here.

## HARNESS

- Each test is a standalone script that exits with code `1` on failure and `0` on success.
- `tests/harness.js` is the one sandbox loader. `loadModules(filePaths, overrides)` runs ES6 modules in a Node `vm` context: it strips `import`/`export`, promotes top-level `const`/`let` to `var` so they leak into the sandbox object, concatenates the files in the order given, and returns the sandbox. The default sandbox already provides `console`, `Date`, real timers, a minimal `document.createElement`, an in-memory `localStorage`, `langMode: 'de'`, `window` (= the sandbox) and a `fetch` that **throws** — a test that reaches the network stubs `fetch` itself.
- `lang.PIPELINE` lists the 13 `src/lang/*.js` files in dependency order; `lang.load(overrides, names?)` loads all of them or a named subset (`['langModel', 'score']`) in that order.
- `makeStorage(initial)` and `cleanSrc(src)` are exported for tests that need a storage mock or a source transformation before loading.
- A test declares only what differs from the defaults. Do not copy the loader into a test file.
- `test_logic.js` reads `dist/kantine.bundle.js` and executes it via `vm.runInNewContext`, then loads `src/lang/*.js` and `src/utils.js` into the same sandbox to exercise `splitLanguage`, `escapeHtml`, `translateDay`, and `getLocalizedText`.
- `tests/stats-integration.test.js` inspects `dist/kantine.bundle.js` for `StatsTracker` APIs and the expected placeholder tokens.

## WHAT RUNS, AND WHERE

`tests/manifest.js` is the single list of tests. `npm test` (`scripts/run-tests.js`) and the build's test step (`scripts/build.js`, `stepTests`) both read it, and CI runs `npm run build` — so a test is in the gate exactly when it has an entry in the manifest. Nothing is discovered automatically.

- Add a test: add one `{ file: 'tests/<name>.js' }` entry. Mark it `needs: 'bundle'` if it reads `dist/`; those tests run after `npm run build` (`node scripts/run-tests.js --no-bundle` skips them).
- Run a subset: `node scripts/run-tests.js splitter dom` (substring match); list the selection with `--list`.
- `tests/manifest.js` also lists `quarantine` (scripts that fail today, with the reason; not in the gate until fixed) and `tools` (executables under `tests/` that are not tests). Keep both honest: fix a quarantined script, then move it to `tests`.

`tests/test_lang_regression.js` is the **language regression gate**: it runs every known menu text (627 fixture descriptions from `tests/test_kantine_menuCache.json` plus the 80 live-week descriptions in `tests/fixtures/lang_live_weeks.json`) through the splitter and compares label, confidence, course counts and a text signature against `tests/lang_regression_snapshot.json`. After an intended change to `src/lang/`, regenerate the snapshot with `UPDATE_LANG_SNAPSHOT=1 node tests/test_lang_regression.js` and review the diff.

## HOW TO ADD A TEST

1. Create a new file under `tests/`.
2. Exit with `process.exit(1)` on failure and log success before exiting.
3. Load source with the harness: `const { loadModules, lang } = require('./harness'); const sb = lang.load({ langMode: 'en' });` or `loadModules(['src/api.js'], overrides)`.
4. For bundle-level checks, read `dist/kantine.bundle.js` and run it in a `vm` context with the mocks the code expects.
5. Add the file to `tests/manifest.js`. Nothing else.

## CONVENTIONS

- Mock `Date` and timers; do not let tests depend on the current wall-clock time.
- Do not `require` files from `src/` directly — they are ES6 modules; load them through the harness.
- Keep assertion helpers inside the test file; do not add a shared assertion library (the harness loads modules and provides default stubs, it asserts nothing).
- Name unit tests `test_<topic>.js` and integration/smoke tests `<topic>.test.js`.
- **A missing `import` in `src/` is invisible to the vm-based tests**: `loadModules` concatenates files and promotes declarations to sandbox globals, so a symbol used without its import still resolves in `test_segmenter.js` & co. Only the bundle tests (`test_logic.js`, `tests/test_dom.js`) catch it, because webpack resolves real ES imports. After touching imports in `src/`, run a bundle test too — or build the bundle and check it.
-
