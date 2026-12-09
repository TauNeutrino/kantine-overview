# PROJECT KNOWLEDGE BASE

**Generated:** 2026-07-20T08:50:28Z  
**Commit:** cdcc081  
**Branch:** main

## OVERVIEW

Web bookmarklet wrapper for the Bessa Knapp-Kantine (`https://web.bessa.app/knapp-kantine`). Injects a weekly-menu overlay as an ES6-module app bundled by Webpack 5 and minified by Terser. No frontend framework — plain DOM manipulation with a singleton state module.

This is a **live production system** with real financial impact. See `.agent/rules/rules.md` for mandatory operational protocols (approval for orders/credentials, testing policy, requirements consistency).

## STRUCTURE

```
.
├── src/                  # ES6 source modules
│   └── lang/             # DE/EN language detection subsystem
├── stats/                # Chart.js usage dashboard (deployed to dist/stats/)
├── dist/                 # Build artifacts (committed, GitHub Pages)
├── tests/                # Standalone Node tests (no framework)
├── scripts/              # Build & release automation
├── tools/                # Lang-model training / evaluation helpers
├── docs/                 # Architecture, design system, setup guides
├── .agent/rules/         # Always-on agent rules
└── .agents/skills/       # UI design system skill
```

## WHERE TO LOOK

| Task | Location | Notes |
|------|----------|-------|
| Add a feature / fix business logic | `src/actions.js` | 23 exports: API, cache, orders, flags |
| Change rendering / UI components | `src/ui_helpers.js`, `src/ui.js` | See `.agents/skills/kantine-ui-system/SKILL.md` |
| Add event handlers | `src/events.js` | Login, nav, refresh, highlights |
| Modify state shape | `src/state.js` | Singleton module-level vars + setters |
| Add API endpoints / headers | `src/api.js`, `src/constants.js` | Constants registry in `constants.js` |
| Change build outputs | `scripts/build.js`, `webpack.config.js` | Build is 10 steps, includes tests |
| Update tests | `tests/`, `test_logic.js` | List tests in `tests/manifest.js`, load src via `tests/harness.js`; see `tests/AGENTS.md` |
| Change stats dashboard / usage charts | `stats/index.html` | Chart.js dashboard; CI copies `stats/` to `dist/stats/` |
| Train language model | `tools/train-langmodel.js` | Writes `src/lang/langModelSeed.js` |

## CODE MAP

Highest-centrality symbols (ranked by cross-file references):

| Symbol | Type | Location | Refs | Role |
|--------|------|----------|------|------|
| `renderVisibleWeeks` | function | `src/ui_helpers.js:106` | 10 | Main DOM re-render funnel |
| `loadMenuDataFromAPI` | function | `src/actions.js:903` | 5 | Primary API → state loader |
| `t` | function | `src/i18n.js` | 20+ | All UI text localization |
| `showToast` | function | `src/actions.js:1130` | 9 | User feedback |
| `updateNextWeekBadge` | function | `src/ui_helpers.js:17` | 6 | Next-week button state |
| `updateAlarmBell` | function | `src/ui_helpers.js:857` | 5 | Flag-availability bell icon |
| `allWeeks` | variable | `src/state.js:4` | 8+ | Central menu data structure |
| `authToken` | variable | `src/state.js:8` | 8+ | Auth gate for API calls |
| `state.js` | module | `src/state.js` | 8 | Imported by most modules |
| `constants.js` | module | `src/constants.js` | 8 | Constants + LS key registry |
| `renderDashboard` | function | `stats/index.html:209` | 1 | Renders all Chart.js usage-dashboard charts |
| `fetchGistData` | function | `stats/index.html:196` | 1 | Loads aggregated stats from the public Gist |

## CONVENTIONS

- **Modules**: ES6 `import`/`export` only; named exports; no `require` in `src/`.
- **Style**: No semicolons, camelCase, single quotes. See `CONTRIBUTING.md`.
- **State**: Singleton module pattern — `export let` variables plus `setX()` mutators.
- **Strings**: All UI text routed through `t()` in `src/i18n.js`.
- **Storage**: Always use `LS.*` constants from `src/constants.js`; never raw localStorage keys.
- **DOM IDs**: `kebab-case` with `btn-`/`btn-` prefixes. CSS classes: `kebab-case`.
- **Commits**: Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`).
- **Versioning**: Bump `version.txt` for every feature/bugfix; update `changelog.md`.

## ANTI-PATTERNS (THIS PROJECT)

- **Never** use raw localStorage key strings — use `constants.js` `LS` registry.
- **Never** set `overflow` on `html` — breaks `position: sticky`.
- **Never** apply opacity/filter directly to `.menu-card` — breaks sticky header; target children.
- **Never** persist passwords; tokens in localStorage only (`REQUIREMENTS.md` NFR-003).
- **Never** let `{{PLACEHOLDER}}` strings survive the build — `scripts/build.js` fails fatally.
- **Never** allow a raw GitHub PAT in the bundle — build has a secret-scanning guard.

## COMMANDS

```bash
npm run build          # Webpack → Terser → inject placeholders → tests → size guard
npm test               # Run every test in tests/manifest.js (bundle tests need dist/ first)
npm run release        # Bump patch version + commit + push to main — CI/CD does build, deploy and tag
npm run train-langmodel # Regenerate src/lang/langModelSeed.js from fixture data
```

> **Release/Deploy**: `npm run release` bumpt die Patch-Version in `version.txt`, commitet und pusht nach `main`. Alles Weitere übernimmt CI/CD (`.github/workflows/build-and-deploy.yml`): Build mit echten Secrets, GitHub-Pages-Deploy und Erstellen/Pushen des Git-Tags. Das frühere lokale Tag/Push-Verhalten wurde entfernt — es würde den CI-Tag mit lokal gebauten, secrets-freien Artefakten überschreiben.
>
> **Update-Kanäle**: Dev-Clients folgen automatisch `version.json` auf Pages (jeder CI-Run). Stable-Clients (nicht-dev) folgen **`rel-version.json` im Repo-Root auf main** — diese Datei wird bewusst MANUELL pro freigegebener Version gebumpt (CI fasst sie nicht an; ohne Bump bleiben Stable-Clients auf der alten Version). Der 🆕-Badge listet für Stable-Clients nur echte GitHub Releases (manuell anlegen), für Dev-Clients alle Tags. Details: `docs/ARCHITECTURE.md#update-kanäle-dev-vs-stable`.
>
> **⚠ STANDING INSTRUCTION (wichtig): Nach jedem GitHub Release `git pull --rebase` ausführen, BEVOR weitergearbeitet/gepusht wird.** Der `update-rel-version.yml`-Workflow committet bei jedem Release automatisch `rel-version.json` auf `main` — das lokale Repo liegt danach behind remote, und der nächste Push scheitert mit non-fast-forward. Bewusste Entscheidung (2026-09): KEIN Umbau von Bootloader/Release-CI (Bootloader kann sich nicht selbst updaten, Reinstall durch User nötig — zu großer Eingriff); stattdessen Rebase-Workflow + dieses Memory. Verworfene Alternative: Stable-Pointer als Release-Asset (`releases/latest/download/…`) — GitHub sendet auf Asset-Downloads keinen CORS-Header (live mit Probe-Asset verifiziert), der Ansatz ist tot.

## NOTES

- **Build requires env vars**: `GIST_PAT`, `GIST_ID`, `GIST_SALT` or `scripts/build.js` exits with FATAL.
- **Lokaler Build nicht zielführend**: Der echte Build mit gültigen GIST-Secrets läuft auf GitHub Actions (CI/CD). Lokale Builds mit Dummy-Werten produzieren unbrauchbare `dist/`-Artefakte. Source-Änderungen committed, CI/CD baut.
- **dist/ is committed**: CI copies `stats/` into `dist/` and deploys to GitHub Pages.
- **No test framework**: Tests are plain Node scripts using `vm.runInNewContext` or `jsdom`.
- **No action/ui_helpers cycle**: `menu_session.js` owns the re-render/notify tail and flag/tag/menu ops; its render/toast deps are injected at boot, so it stays a leaf. Do not add two-way imports between `actions.js` and `ui_helpers.js`.
- **Auto-update**: Bootloader in `dist/bookmarklet.txt` loads the bundle from jsDelivr or local cache; bootloader itself never updates.
- **Versionierung**: Bei jedem Push auf `main` muss die Patch-Nummer in `version.txt` erhöht werden (`v2.0.x` → `v2.0.x+1`). Nur so wird ein neuer Git-Tag erstellt und das Bundle auf jsDelivr CDN ausgeliefert. Ohne Versionssprung liefert der CDN das alte Bundle aus.
- **Bootloader-Update-Erinnerung**: Seit v2.0.6 prüft `checkBootloaderVersion()` in `src/ui_helpers.js` beim Start, ob der Bootloader alt ist. Der Bootloader schreibt seine Version beim Laden via `localStorage._k_boot_ver` (`LS.BOOTLOADER_VERSION_KEY`). Der Check vergleicht gegen `MIN_BOOTLOADER_VERSION` in `src/constants.js` (aktuell `v2.0.5`). Fehlt der Key oder ist die Version < MIN, erscheint ein animiertes ⚠️-Badge. **Zukünftiges Update erzwingen**: `MIN_BOOTLOADER_VERSION` auf die gewünschte neue Version setzen und sicherstellen, dass der Bootloader in `scripts/build.js` diese Version auch schreibt. Alle User mit älterem Bootloader sehen dann die Meldung.
