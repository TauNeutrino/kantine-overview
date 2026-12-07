// @ts-check
'use strict';
/**
 * tests/manifest.js — the single list of what counts as a test.
 *
 * Read by `scripts/run-tests.js` (npm test) and by the build's test step, so
 * CI, `npm test` and `npm run build` can never run different sets again.
 * Paths are relative to the project root.
 *
 * Adding a test = adding one entry here. Nothing else.
 */

/**
 * @property {string} file    path from the project root
 * @property {'bundle'} [needs]  requires the built `dist/` artifacts, so it
 *                              runs only after `npm run build`
 */
const tests = Object.freeze([
  // ── src/ unit tests (no build needed) ────────────────────────────────
  { file: 'tests/test_utils.js' },
  { file: 'tests/test_actions.js' },
  { file: 'tests/test_api.js' },
  { file: 'tests/stats-tracker.test.js' },
  { file: 'tests/test_image_search.js' },
  { file: 'tests/test_worker_scoring.js' },
  { file: 'tests/test_langmodel.js' },
  { file: 'tests/test_templates.js' },
  { file: 'tests/test_normalize.js' },
  { file: 'tests/test_segment.js' },
  { file: 'tests/test_boundary.js' },
  { file: 'tests/test_score.js' },
  { file: 'tests/test_align_trailing.js' },
  { file: 'tests/test_block_format.js' },
  { file: 'tests/test_splitter.js' },
  { file: 'tests/test_heatmap.js' },

  // ── language regression gate (fixtures + snapshot) ───────────────────
  { file: 'tests/test_lang_regression.js' },
  { file: 'tests/test_no_info_lost.js' },

  // ── need the built bundle / bootloader in dist/ ──────────────────────
  { file: 'test_logic.js', needs: 'bundle' },
  { file: 'tests/stats-integration.test.js', needs: 'bundle' },
  { file: 'tests/test_dom.js', needs: 'bundle' },
  { file: 'tests/auto-update-bootloader.test.js', needs: 'bundle' },
]);

/** Known-failing scripts, with the reason; not part of the gate until fixed. */
const quarantine = Object.freeze([]);

/** Executable helpers under tests/ that are not tests. */
const tools = Object.freeze([
  { file: 'tests/benchmark_tags.js', what: 'tag benchmark, run by hand' },
  { file: 'tests/harness.js', what: 'sandbox harness, required by tests' },
]);

module.exports = { tests, quarantine, tools };
