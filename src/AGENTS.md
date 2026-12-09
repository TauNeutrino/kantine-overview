# Source Module Guide

## OVERVIEW

`src/` is the ES6 module tree for the bookmarklet app: boot, API glue, singleton state, actions, DOM rendering, and events. Language detection lives in `src/lang/` and has its own AGENTS.md.

## STRUCTURE

- `index.js` Webpack entry; boot sequence.
- `state.js` Singleton module-level state and setters.
- `menu_session.js` Owns "state changed ⇒ UI updated": the re-render/notify tail plus the menu/flag/tag operations. Deps (render, toast, …) are injected at boot so this module has no import cycle.
- `actions.js` Business logic, API calls, orders, cache, flags, polling.
- `ui.js` Initial DOM skeleton injection.
- `ui_helpers.js` Render functions: day cards, toasts, version modal, alarm bell.
- `events.js` Event handlers: login, navigation, refresh.
- `api.js` Header factories.
- `constants.js` API_BASE, VENUE_ID, MENU_ID, localStorage keys, placeholders.
- `utils.js` Helpers: getISOWeek, escapeHtml, splitLanguage re-export.
- `i18n.js` `t()` localization.
- `image_search.js` Dish image search: query derivation, keyless proxy/Openverse image client with cache.
- `stats-tracker.js`, `stats-hash.js` Pseudonymous stats.
- `lang/` Separate AGENTS.md.

## WHERE TO LOOK

- Boot sequence / entry point → `index.js`
- Feature or business logic → `actions.js`
- DOM skeleton / layout → `ui.js`
- Re-render components / cards / toasts → `ui_helpers.js`
- Event wiring / login / nav / refresh → `events.js`
- State shape / data mutation → `state.js`
- Headers / auth signatures → `api.js`
- Endpoints / IDs / storage keys / placeholders → `constants.js`
- Translations → `i18n.js`
- Bildsuche / Gerichtsbild-Popup → `src/image_search.js` (+ Modal in `ui_helpers.js`)
- Date/week / HTML escaping / language detection entry → `utils.js`
- Pseudonymous stats → `stats-tracker.js`, `stats-hash.js`
- Language detection internals → `src/lang/AGENTS.md`

## DATA FLOW

Bessa API → `api.js` headers → `actions.js` → `state.js` → `ui_helpers.js` → DOM.

`loadMenuDataFromAPI` fetches menu and user data, populates `allWeeks` and `authToken`. `renderVisibleWeeks` reads `allWeeks` and redraws visible day cards. `showToast` provides feedback. Re-rendering and notify (badge, alarm bell) go through `menu_session.publish()`; the flag and highlight-tag operations (`setFlag`, `addTag`, `removeTag`) and the menu load (`loadMenu`) live in `menu_session.js` so callers no longer hand-sequence "state → cache → render → notify".

`menu_session.js` owns the re-render/notify tail and the flag/tag/menu operations; its render/notify/toast dependencies are injected in `index.js` at boot, so it imports only `state.js` and `constants.js` (no import cycle). `ui_helpers.js` imports `placeOrder`/`cancelOrder` from `actions.js` and `setFlag` from `menu_session.js`; `actions.js` imports `publish`/`loadMenu`/cache helpers from `menu_session.js`. The former `actions.js` ↔ `ui_helpers.js` cycle is gone.

## CONVENTIONS

- ES6 `import`/`export` only; named exports.
- No semicolons; camelCase; single quotes.
- All UI text routed through `t()` in `src/i18n.js`.
- State is a singleton: module-level `export let` variables plus `setX()` mutators in `src/state.js`.
- Storage keys always from `constants.js` `LS` registry; never raw localStorage strings.
- DOM IDs are `kebab-case` with `btn-` / `btn-` prefixes; CSS classes are `kebab-case`.

## ANTI-PATTERNS

- Do not import `src/lang/` internals directly; go through `src/utils.js`.
- Do not reintroduce an `actions.js` ↔ `ui_helpers.js` import cycle; route re-render/notify through `menu_session.publish()` instead. `menu_session.js` must stay a leaf (imports only `state.js`/`constants.js`) — the render/toast deps are injected, never imported.
