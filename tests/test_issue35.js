const { lang } = require('./harness');

const sb = lang.load({ langMode: 'en' });

function assert(cond, msg) {
    if (!cond) {
        console.error('❌', msg);
        process.exit(1);
    }
}

function countBullets(s) {
    return (s || '').split('\n').filter(x => x.trim().startsWith('•')).length;
}

function lines(s) {
    return (s || '').split('\n').map(x => x.trim()).filter(Boolean);
}

// Issue #35: top-level slash structure is DE1 / EN1 / DE-block(DE2, DE3) / EN2.
// The dessert (Stracciatellajoghurt) is a product name without a translation
// and stays a mono course in both columns. The trailing English translation
// belongs to the main course (same allergen code AFO), not to the dessert.
const issueText = 'Erbsencremesuppe / Creamy pea soup /  Spinatknödel mit Champignonsauce (AFO), Stracciatellajoghurt (F)/ Spinach dumplings with mushroom sauce(AFO)';
const r = sb.splitLanguage(issueText);
assert(r.label !== 'fallback', 'issue35 not fallback');
assert(['high', 'medium'].includes(r.label), 'issue35 label high/medium');
assert(countBullets(r.de) === 3, 'issue35 de 3 courses');
assert(countBullets(r.en) === 3, 'issue35 en 3 courses');
assert(!/^\s*[•,]+\s*,/m.test(r.de), 'issue35 de has no leading comma');
assert(lines(r.de)[0] === '• Erbsencremesuppe', 'issue35 de soup');
assert(lines(r.de)[1] === '• Spinatknödel mit Champignonsauce (AFO)', 'issue35 de main with AFO');
assert(lines(r.de)[2] === '• Stracciatellajoghurt (F)', 'issue35 de dessert with F');
assert(lines(r.en)[0] === '• Creamy pea soup', 'issue35 en soup');
assert(lines(r.en)[1] === '• Spinach dumplings with mushroom sauce (AFO)', 'issue35 en main with AFO');
assert(lines(r.en)[2] === '• Stracciatellajoghurt (F)', 'issue35 en dessert with F');
assert(!r.de.includes('Creamy'), 'issue35 de has no english soup');
assert(!r.de.includes('Spinach'), 'issue35 de has no english main');
assert(!r.en.includes('Erbsen'), 'issue35 en has no german soup');
assert(!r.en.includes('Spinat'), 'issue35 en has no german main');

// Counter-check (a): the fixed #34 text still yields 3 courses with the German
// main course in the DE column.
const issue34Text = 'Zwiebelsuppe / Onion soup(AGLM) /Currywurst mit Pommes (Pork) Curry sausage with fries(M) Balisto(ACGHO)';
const r34 = sb.splitLanguage(issue34Text);
assert(r34.label !== 'fallback', 'issue34 not fallback');
assert(countBullets(r34.de) === 3, 'issue34 de 3 courses');
assert(countBullets(r34.en) === 3, 'issue34 en 3 courses');
assert(r34.de.includes('Currywurst mit Pommes (Pork)'), 'issue34 de main course');
assert(r34.en.includes('Curry sausage with fries'), 'issue34 en main course');
assert(!r34.de.includes('Curry sausage'), 'issue34 de has no english main');
assert(!r34.de.includes('Onion'), 'issue34 de has no english soup');

// Counter-check (b): dataset variants of slash/comma formats do not flip.
// (The full 707-text snapshot gate is tests/test_lang_regression.js.)
const w27Text = 'Basilikumcremesuppe / Basil cream soup(GLM) Mediterrane Ofenkartoffel  mit Gemüse, Kräuter-Zitronenöl und Sonnenblumenkerne / Mediterranean baked potaoes with vegetables , lemon herb oil and sunflower seeds(GLMHN) / Corny(ACGHO)';
const w27 = sb.splitLanguage(w27Text);
assert(countBullets(w27.de) === 3, 'w27 de 3 courses');
assert(countBullets(w27.en) === 3, 'w27 en 3 courses');
assert(lines(w27.de)[2] === '• Corny (ACGHO)', 'w27 de mono dessert Corny');
assert(lines(w27.en)[2] === '• Corny (ACGHO)', 'w27 en mono dessert Corny');

const commaFormat = sb.splitLanguage('Rindsuppe (A) Schnitzel (B) beef soup, pork schnitzel');
assert(countBullets(commaFormat.de) === 2, 'comma format de 2 courses');
assert(countBullets(commaFormat.en) === 2, 'comma format en 2 courses');
assert(commaFormat.en.includes('beef soup (A)'), 'comma format en soup');
assert(commaFormat.en.includes('pork schnitzel (B)'), 'comma format en main');

const slashPair = sb.splitLanguage('Suppe / Soup (A) Gulasch / Goulash (B)');
assert(countBullets(slashPair.de) === 2, 'slash pair de 2 courses');
assert(countBullets(slashPair.en) === 2, 'slash pair en 2 courses');

// Counter-check (c): a text without slash stays one unchanged course on both sides.
const noSlash = sb.splitLanguage('Schnitzel mit Pommes und Salat');
assert(countBullets(noSlash.de) === 1, 'no-slash de 1 course');
assert(countBullets(noSlash.en) === 1, 'no-slash en 1 course');
assert(noSlash.de === '• Schnitzel mit Pommes und Salat', 'no-slash de unchanged');
assert(noSlash.en === '• Schnitzel mit Pommes und Salat', 'no-slash en unchanged');

console.log('✅ test_issue35 passed');
process.exit(0);
