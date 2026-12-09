const { lang, loadModules } = require('./harness');

const sb = lang.load({ langMode: 'en' });

// image_search.js (getMainCourseLine) runs in its own sandbox with the real
// constants.js; it only reads split.de/en/label, so the plain split objects
// produced by the lang sandbox cross over fine.
const imgSb = loadModules(['src/constants.js', 'src/image_search.js']);
const { getMainCourseLine } = imgSb;

function assert(cond, msg) {
    if (!cond) {
        console.error('❌', msg);
        process.exit(1);
    }
}

function countBullets(s) {
    // Bullet-prefixed lines only: a leading menu label line ("WEIHNACHSMENÜ:")
    // carries no bullet and must not count as a course.
    return (s || '').split('\n').filter(x => x.trim().startsWith('•')).length;
}

function firstLine(s) {
    return (s || '').split('\n').map(x => x.trim()).filter(Boolean)[0] || '';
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
assert(!r.de.includes('Stuffed'), 'issue34 de has no english text');

// Menu label design (2026-12): the leading all-caps label is its own
// menuLabel field and the FIRST line of de/en — not a trailing note.
assert(r.menuLabel === 'WEIHNACHSMENÜ:', 'issue34 menuLabel field');
assert(firstLine(r.de) === 'WEIHNACHSMENÜ:', 'issue34 label is the FIRST line of de');
assert(firstLine(r.en) === 'WEIHNACHSMENÜ:', 'issue34 label is the FIRST line of en');
const deLines = r.de.split('\n').map(s => s.trim()).filter(Boolean);
const enLines = r.en.split('\n').map(s => s.trim()).filter(Boolean);
assert(deLines[deLines.length - 1] !== 'WEIHNACHSMENÜ:', 'issue34 label is not the last line of de');
assert(enLines[enLines.length - 1] !== 'WEIHNACHSMENÜ:', 'issue34 label is not the last line of en');
assert(!(r.notes || []).includes('WEIHNACHSMENÜ:'), 'issue34 label no longer parked in notes');
assert(r.de.includes('WEIHNACHSMENÜ:'), 'issue34 label still present in de');

// Index regression: with the label as first line, getMainCourseLine() must
// still resolve the SECOND course line — the chicken breast, not the soup.
const main = getMainCourseLine(r, 'de');
assert(main && main.lang === 'de', 'issue34 getMainCourseLine(de) resolves a line');
assert(main && main.text.includes('Gefüllte Hühnerbrust'), 'issue34 main course line is the chicken breast (label line skipped)');
assert(!(main && main.text.includes('Zwiebelsuppe')), 'issue34 main course line is not the soup');
const mainEn = getMainCourseLine(r, 'en');
assert(mainEn && mainEn.text.includes('Stuffed chicken breast'), 'issue34 main course line en is the stuffed chicken breast');

// Counter-check: a text WITHOUT a label behaves exactly as before.
const noLabel = sb.splitLanguage('Zwiebelsuppe / Onion soup(AGLM) Schnitzel / Schnitzel(A)');
assert(!noLabel.menuLabel, 'no-label split has empty menuLabel');
assert(firstLine(noLabel.de).includes('Zwiebelsuppe'), 'no-label split keeps the soup as first line');
const noLabelMain = getMainCourseLine(noLabel, 'de');
assert(noLabelMain && noLabelMain.text.includes('Schnitzel'), 'no-label getMainCourseLine still returns line 2');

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