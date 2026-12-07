// @ts-check
'use strict';
/**
 * tests/harness.js — the one place that knows how src/ ES6 modules are run
 * under plain Node (no webpack, no test framework).
 *
 * A test declares only what differs from the default sandbox:
 *
 *   const { loadModules, lang, makeStorage } = require('./harness');
 *   const sb = loadModules(['src/lang/score.js', 'src/lang/splitter.js'], { langMode: 'en' });
 *   const sb2 = lang.load({ langMode: 'de' }, ['normalize', 'segment']);
 *
 * Rules (tests/AGENTS.md): tests still exit 0/1 on their own and keep their
 * assertions in-file. The harness provides loading and default stubs only.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

/**
 * Turn an ES6 module source into something `vm` can run as plain script:
 * imports are dropped (files are concatenated in dependency order instead),
 * exports are dropped (top-level declarations become sandbox properties).
 * @param {string} src
 * @returns {string}
 */
function cleanSrc(src) {
  return src
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?/gm, '')
    .replace(/^import\s+['"][^'"]+['"];?/gm, '')
    .replace(/^export\s+/gm, '')
    // const/let at the top level of a vm context are block-scoped and do not
    // leak to the sandbox object. Promote them to var so tests can read them.
    .replace(/^(const|let) /gm, 'var ');
}

/**
 * In-memory localStorage stand-in. Starts empty; seed it with the returned
 * setItem/getItem or via `initial`.
 * @param {Record<string, string>} [initial]
 * @returns {Storage & { clear(): void }}
 */
function makeStorage(initial = {}) {
  const data = Object.assign({}, initial);
  return {
    get length() { return Object.keys(data).length; },
    key: (i) => Object.keys(data)[i] ?? null,
    getItem: (k) => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
    setItem: (k, v) => { data[String(k)] = String(v); },
    removeItem: (k) => { delete data[k]; },
    clear: () => { for (const k of Object.keys(data)) delete data[k]; },
  };
}

/**
 * Minimal DOM: enough for modules that create an element to read text metrics.
 */
function makeDocument() {
  return { createElement: (tag) => ({ tag, textContent: '', style: {} }) };
}

/** Default sandbox: what most src/ modules expect to find in a browser. */
function defaultSandbox() {
  return {
    console,
    Date,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    document: makeDocument(),
    localStorage: makeStorage(),
    // Fail loudly: a test that reaches the network must stub fetch itself.
    fetch: () => { throw new Error('harness: fetch is not stubbed in this test'); },
    langMode: 'de',
  };
}

/**
 * Load ES6 modules into one vm sandbox and return it. Top-level functions,
 * classes and vars of every file become properties of the returned object.
 * @param {string[]} filePaths - relative to the project root, dependency order first
 * @param {object} [overrides] - sandbox properties to add or replace
 * @returns {object} the sandbox
 */
function loadModules(filePaths, overrides = {}) {
  const sandbox = Object.assign(defaultSandbox(), overrides);
  vm.createContext(sandbox);
  sandbox.window = sandbox.window || sandbox;
  const combined = filePaths
    .map((relPath) => cleanSrc(fs.readFileSync(path.resolve(ROOT, relPath), 'utf8')))
    .join('\n');
  vm.runInContext(combined, sandbox, { filename: 'harness-bundle.js' });
  return sandbox;
}

/** The DE/EN splitter pipeline in dependency order. */
const LANG_PIPELINE = Object.freeze([
  'src/lang/types.js',
  'src/lang/normalize.js',
  'src/lang/templates.js',
  'src/lang/langModel.js',
  'src/lang/langModelSeed.js',
  'src/lang/loanwords.js',
  'src/lang/alignTrailing.js',
  'src/lang/segment.js',
  'src/lang/boundary.js',
  'src/lang/score.js',
  'src/lang/blockFormat.js',
  'src/lang/dishes.js',
  'src/lang/splitter.js',
]);

/**
 * Lang-pipeline loader. Loads the whole pipeline, or the named subset
 * (basenames without `src/lang/` and `.js`, e.g. `['langModel', 'score']`)
 * in pipeline order.
 */
const lang = {
  PIPELINE: LANG_PIPELINE,
  files(names) {
    if (!names || !names.length) return [...LANG_PIPELINE];
    const wanted = names.map((n) => `src/lang/${n}.js`);
    const missing = wanted.filter((f) => !LANG_PIPELINE.includes(f));
    if (missing.length) throw new Error(`harness: not in the lang pipeline: ${missing.join(', ')}`);
    return LANG_PIPELINE.filter((f) => wanted.includes(f));
  },
  /** Whole pipeline (or `names` subset) into one sandbox. */
  load(overrides = {}, names) {
    return loadModules(lang.files(names), overrides);
  },
};

module.exports = { ROOT, cleanSrc, makeStorage, makeDocument, loadModules, lang };
