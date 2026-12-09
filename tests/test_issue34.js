const { lang } = require('./harness');

const sb = lang.load({ langMode: 'en' });

function assert(cond, msg) {
    if (!cond) {
        console.error('❌', msg);
        process.exit(1);
    }
}

function countBullets(s) {
    return (s || '').split('•').filter(x => x.trim()).length;
}

// Issue #34: DE/EN splitter must not fall back to raw list.
const issueText = 'WEIHNACHSMENÜ: Cremige Zwiebelsuppe / Creamy onion soup(AGLM) Gefüllte Hühnerbrust (Bratapfel-Semmelfülle) auf Thymiansauce  mit Gemüse / Stuffed chicken breast with thyme sauce / vegetables(ACGLM) Spekulatiuscreme mit Orangenconfit / biscuit cream(ACGHO)';
const r = sb.splitLanguage(issueText);
assert(r.label !== 'fallback', 'issue34 not fallback');
assert(r.label === 'high', 'issue34 label high');
assert(r.confidence >= 0.85, 'issue34 confidence ~0.9');
assert(countBullets(r.de) === 3, 'issue34 de 3 courses');
assert(countBullets(r.en) === 3, 'issue34 en 3 courses');
assert(r.de.includes('Cremige Zwiebelsuppe'), 'issue34 de soup');
assert(r.en.includes('Creamy onion soup'), 'issue34 en soup');
assert(r.de.includes('Gefüllte Hühnerbrust (Bratapfel-Semmelfülle) auf Thymiansauce mit Gemüse'), 'issue34 de main');
assert(r.en.includes('Stuffed chicken breast with thyme sauce / vegetables'), 'issue34 en main keeps internal slash');
assert(r.de.includes('Spekulatiuscreme mit Orangenconfit'), 'issue34 de dessert');
assert(r.en.includes('biscuit cream'), 'issue34 en dessert');
assert(r.de.includes('WEIHNACHSMENÜ:'), 'issue34 label preserved in notes/de');
assert(!r.de.includes('Stuffed'), 'issue34 de has no english text');

// Regression (W17 2026-04-20 M2 Gourmetteller MO 2): the slash after
// "(AGLM)" is a real dish boundary (the right side opens with a capitalized
// German dish name); the following "Currywurst mit Pommes (Pork) Curry
// sausage with fries(M)" is a glued DE/EN pair that must split at the
// language boundary. 3 courses, no cross-language text in either column.
const w17Text = 'Zwiebelsuppe / Onion soup(AGLM) /Currywurst mit Pommes (Pork) Curry sausage with fries(M) Balisto(ACGHO)';
const w17 = sb.splitLanguage(w17Text);
assert(w17.label !== 'fallback', 'w17 not fallback');
assert(countBullets(w17.de) === 3, 'w17 de 3 courses');
assert(countBullets(w17.en) === 3, 'w17 en 3 courses');
assert(w17.de.includes('Zwiebelsuppe'), 'w17 de soup');
assert(w17.de.includes('Currywurst mit Pommes (Pork)'), 'w17 de main course');
assert(w17.de.includes('Balisto (ACGHO)'), 'w17 de dessert');
assert(!w17.de.includes('Curry sausage'), 'w17 de has no english text');
assert(!w17.de.includes('Onion'), 'w17 de has no english soup');
assert(w17.en.includes('Onion soup'), 'w17 en soup');
assert(w17.en.includes('Curry sausage with fries'), 'w17 en main course');
assert(w17.en.includes('Balisto (ACGHO)'), 'w17 en dessert');
assert(!w17.en.includes('Currywurst'), 'w17 en has no german text');
assert(!w17.en.includes('Pommes'), 'w17 en has no german main');

// False-split: english phrase with internal slash must not be torn apart.
const slashPhrase = sb.splitLanguage('Suppe / Soup Gefüllte Hühnerbrust auf Thymiansauce mit Gemüse / Stuffed chicken breast with thyme sauce / vegetables (ACGLM) Kuchen / Cake (ACGHO)');
assert(countBullets(slashPhrase.de) === 3, 'slash-phrase de 3');
assert(countBullets(slashPhrase.en) === 3, 'slash-phrase en 3');
assert(slashPhrase.en.includes('Stuffed chicken breast with thyme sauce / vegetables'), 'slash-phrase keeps slash');

// Slash inside parentheses must not act as a dish separator.
const parenSlash = sb.splitLanguage('Fleisch (Schwein/Rind) / Meat (pork/beef)');
assert(countBullets(parenSlash.de) === 1, 'paren-slash de 1');
assert(countBullets(parenSlash.en) === 1, 'paren-slash en 1');
assert(parenSlash.de.includes('Fleisch (Schwein/Rind)'), 'paren-slash de keeps paren');

// Friday single-course with meat annotation stays one course.
const friday = sb.splitLanguage('Faschierter Braten mit Paprikagemüse und Bratkartoffeln / Mince meat roast with bell pepper vegetables and fried potatoes (ACGLMF)(Beef, Pork)');
assert(countBullets(friday.de) === 1, 'friday de 1');
assert(countBullets(friday.en) === 1, 'friday en 1');

console.log('✅ test_issue34 passed');
process.exit(0);