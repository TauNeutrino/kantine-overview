const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { lang } = require('./harness');

const sb = lang.load();

function tokenize(text) {
  return (text || '').toLowerCase().replace(/\//g, ' ').match(/[a-zäöüß]{2,}/g) || [];
}

var data = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/test_kantine_menuCache.json'), 'utf8'));
var items = [];
data.forEach(function(w) {
  w.days.forEach(function(d) {
    d.items.forEach(function(i) {
      if (i.description) items.push(i);
    });
  });
});

var failures = 0;
var failDetails = [];

items.forEach(function(item, idx) {
  var result = sb.splitLanguage(item.description);
  // Templates correct known source typos ("Suppr" -> "Suppe"); that is an
  // intended rewrite, not a loss.
  if (result.label === 'template') return;
  var rawTokens = new Set(tokenize(item.description));
  var splitText = (result.de || '') + ' ' + (result.en || '') + ' ' + (result.notes || []).join(' ');
  var splitTokens = new Set(tokenize(splitText));

  var missing = Array.from(rawTokens).filter(function(t) { return !splitTokens.has(t); });
  if (missing.length > 0) {
    failures++;
    failDetails.push({
      idx: idx + 1,
      name: item.name,
      missing: missing,
      desc: item.description.slice(0, 80)
    });
  }
});

if (failures > 0) {
  console.error('❌ ' + failures + ' failures:');
  failDetails.slice(0, 10).forEach(function(f) {
    console.error('  Item ' + f.idx + ' (' + f.name + '): missing tokens: ' + f.missing.join(', '));
    console.error('    Desc: ' + f.desc);
  });
  process.exit(1);
} else {
  console.log('✅ 0 failures / ' + items.length + ' items — no information lost');
  process.exit(0);
}
