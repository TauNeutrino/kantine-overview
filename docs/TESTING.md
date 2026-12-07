# Test-Anleitung

Diese Anleitung beschreibt, wie Tests für das Web-Bookmarklet ausgeführt und geschrieben werden.

---

## Test-Suite ausführen

```bash
npm test
```

Die Liste der Tests steht in `tests/manifest.js` — einmal, und sowohl `npm test` als auch der Build (`npm run build`, Schritt „Running tests“) lesen sie. CI führt `npm run build` aus; ein Test gehört damit genau dann zur Absicherung, wenn er im Manifest steht. Details: `tests/AGENTS.md`.

```bash
node scripts/run-tests.js              # alles (braucht dist/ für Bundle-Tests)
node scripts/run-tests.js --no-bundle  # nur Tests ohne Build
node scripts/run-tests.js splitter dom # Teilmenge (Teilstring-Treffer)
node scripts/run-tests.js --list       # Auswahl anzeigen
```

## Einzelne Tests ausführen

```bash
node tests/test_utils.js
node tests/test_actions.js
node test_logic.js
node tests/test_api.js
node tests/test_dom.js
```

## Testdateien

Im Manifest eingetragen (21): `test_utils`, `test_actions`, `test_api`, `stats-tracker.test`, `test_image_search`, `test_worker_scoring`, `test_langmodel`, `test_templates`, `test_normalize`, `test_segment`, `test_boundary`, `test_score`, `test_align_trailing`, `test_block_format`, `test_splitter`, `test_heatmap`, `test_lang_regression` (Sprach-Regressionsgate), `test_no_info_lost` (kein Informationverlust beim Split), sowie mit Build `test_logic`, `stats-integration.test`, `test_dom` und `auto-update-bootloader.test`.

In Quarantäne: keine.

Keine Tests: `benchmark_tags.js` (Benchmark), `harness.js` (Sandbox-Loader für alle Tests).

Module aus `src/` werden in Tests über `tests/harness.js` geladen (`loadModules`, `lang.load`), nicht per eigenem Regex und `vm`-Kontext pro Datei.

## Manuelles UI-Testing

Öffne `dist/kantine-standalone.html` im Browser – dieses nutzt Mock-Daten und benötigt keine API.

---

## Test-Philosophie

### Fokus

- **Business Logic testen** – Aktionen, State-Transitionen, Utilities
- **Externe Dependencies mocken** – API, Storage
- **UI-State-Transitionen testen** – nicht pixelgenaues Rendering

### Regression

- Schreibe einen Regression-Test **bevor** du einen Bug fixst
- Der Test reproduziert den Bug → Fix → Test wird grün

### Beispiel

```javascript
// Beispiel: Test für actions.js
const assert = require('assert');
// Mock-Abhängigkeiten, rufe Funktion auf, prüfe Ergebnis
```

---

## CI (GitHub Actions)

Das Projekt verwendet **GitHub Actions** für Continuous Integration.

### `Build & Deploy` (`.github/workflows/build-and-deploy.yml`)

- **Trigger:** Push/PR auf `main`, manueller Dispatch
- **Schritte:**
  - `npm ci` + `npm run build` (Webpack + Bookmarklet)
  - Erzeugt Git-Tag aus `version.txt`
  - Deployed `dist/` auf GitHub Pages
- **Secrets:** `GIST_PAT`, `GIST_ID`, `GIST_SALT`, `GIT_PAT`

### Hinweis

Release-Builds (Git-Tagging, GitHub Pages Deploy) sind auf GitHub Actions angewiesen, da die benötigten Secrets nur dort hinterlegt sind.

