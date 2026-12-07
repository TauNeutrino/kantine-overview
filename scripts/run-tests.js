#!/usr/bin/env node
// @ts-check
'use strict';
/**
 * scripts/run-tests.js — runs every test in tests/manifest.js, one Node
 * process per file, and exits 1 if any of them fails.
 *
 *   node scripts/run-tests.js                 all tests
 *   node scripts/run-tests.js splitter dom    only files matching a substring
 *   node scripts/run-tests.js --no-bundle     skip tests that need dist/
 *
 * There is no discovery on purpose: a test that is not in the manifest does
 * not exist for CI, `npm test` or the build.
 */
const { spawnSync } = require('child_process');
const path = require('path');
const manifest = require('../tests/manifest.js');

const ROOT = path.join(__dirname, '..');

function parseArgs(argv) {
  const opts = { skipBundle: false, filters: [], list: false };
  for (const arg of argv) {
    if (arg === '--no-bundle') opts.skipBundle = true;
    else if (arg === '--list') opts.list = true;
    else opts.filters.push(arg);
  }
  return opts;
}

function selected(opts) {
  return manifest.tests.filter((t) => {
    if (opts.skipBundle && t.needs === 'bundle') return false;
    if (!opts.filters.length) return true;
    return opts.filters.some((f) => t.file.includes(f));
  });
}

/** Run one test file. Returns { ok, ms, output }. */
function runTest(test) {
  const abs = path.join(ROOT, test.file);
  const started = Date.now();
  const res = spawnSync(process.execPath, [abs], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
  const output = `${res.stdout || ''}${res.stderr || ''}`;
  return {
    ok: res.status === 0,
    ms: Date.now() - started,
    output: res.error ? `${output}\n${res.error.message}` : output,
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const tests = selected(opts);

  if (opts.list) {
    for (const t of tests) console.log(`${t.needs === 'bundle' ? '[bundle] ' : '        '}${t.file}`);
    return 0;
  }

  const failed = [];
  for (const test of tests) {
    const r = runTest(test);
    if (r.ok) console.log(`✔ ${test.file} (${r.ms} ms)`);
    else {
      console.log(`✘ ${test.file} (${r.ms} ms)`);
      console.log(r.output.split('\n').slice(-25).map((l) => `    ${l}`).join('\n'));
      failed.push(test.file);
    }
  }

  if (manifest.quarantine.length) {
    console.log(`\nQuarantined (not in the gate):`);
    for (const q of manifest.quarantine) console.log(`  ! ${q.file} — ${q.reason}`);
  }

  console.log(`\n${tests.length - failed.length}/${tests.length} passed.`);
  return failed.length ? 1 : 0;
}

process.exit(main());
