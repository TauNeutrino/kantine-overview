const { lang } = require('./harness');

const sb = lang.load();

function assert(c, msg) {
  if (!c) { console.error('❌', msg); process.exit(1); }
}
function countBullets(s) { return s.split('•').filter(x => x.trim()).length; }
function hasEnglishWord(s) {
  return /\b(with|and|the|of|from|soup|salad|cream|cake|style|small|portion|noodles|rice)\b/i.test(s.replace(/\([^)]*\)/g, ''));
}
function hasGermanWord(s) {
  return /\b(mit|und|auf|von|für|im|am|der|die|das|Portion|Gebäck|Gemüse|Kartoffel)\b/.test(s.replace(/\([^)]*\)/g, ''));
}

// --- New block format (Bessa layout since 2026-04) ---

// Comma-separated English block; head noun "Fusilli" must not leak into the soup.
const commaBlock = sb.splitLanguage('Rindsuppe m. Kaspressknödel (LMCGA) Putengeschnetzeltes in Kokos Currysauce m. Basmatireis (LMCFO) Obstgarten (G) Beef soup with cheese dumplings, Turkey strips in coconut curry sauce with basmati rice, curd cream');
assert(countBullets(commaBlock.de) === 3, 'comma-block de 3 courses');
assert(countBullets(commaBlock.en) === 3, 'comma-block en 3 courses');
assert(!hasEnglishWord(commaBlock.de), 'comma-block de has no english text');
assert(commaBlock.en.includes('Beef soup with cheese dumplings (LMCGA)'), 'comma-block en soup keeps its allergen');
assert(commaBlock.en.includes('Turkey strips in coconut curry sauce with basmati rice (LMCFO)'), 'comma-block en main');
assert(['high','medium'].includes(commaBlock.label), 'comma-block label high/medium');

// English block with mirrored allergen codes covering every boundary.
const mirroredBlock = sb.splitLanguage('Rindsuppe m. Kaspressknödel (LMCGA) Zanderfilet in Olivenkruste mit pikanten Tomaten Bulgur (DAG) Obstgarten (G) Beef soup with cheese dumplings (LMCGA) Pike-perch fillet in olive crust with spicy tomatoes Bulgur (DAG) curd cream');
assert(countBullets(mirroredBlock.de) === 3, 'mirrored-block de 3 courses');
assert(countBullets(mirroredBlock.en) === 3, 'mirrored-block en 3 courses');
assert(!hasEnglishWord(mirroredBlock.de), 'mirrored-block de has no english text');
assert(mirroredBlock.en.includes('Pike-perch fillet'), 'mirrored-block en main');
assert(mirroredBlock.en.includes('curd cream (G)'), 'mirrored-block en dessert');
assert(['high','medium'].includes(mirroredBlock.label), 'mirrored-block label high/medium');

// English block without any separator except "small portion".
const portionBlock = sb.splitLanguage('Rindsuppe m. Kaspressknödel (LMCGA) kleine Portion: Putengeschnetzeltes in Kokos Currysauce mit Basmatireis (LMCFO) Beef soup with cheese dumplings   small portion of turkey strips in coconut curry sauce with basmati rice');
assert(countBullets(portionBlock.de) === 2, 'portion-block de 2 courses');
assert(countBullets(portionBlock.en) === 2, 'portion-block en 2 courses');
assert(portionBlock.en.includes('small portion of turkey strips'), 'portion-block cue split');

// Addendum fragments merge into the previous course.
const addendumBlock = sb.splitLanguage('Rindsuppe m. Kaspressknöde(LMCGA) überbackene Schinkenfleckerl(LMCGA) m. Schnittlauchdip(G) Obstgarten (G) Beef broth with cheese dumplings (LMCGA)  gratin ham dumplings  with chive dip, curd cream');
assert(countBullets(addendumBlock.de) === 3, 'addendum-block de 3 courses');
assert(addendumBlock.de.includes('m. Schnittlauchdip'), 'addendum-block keeps dip text');
assert(!/\n• m\. Schnittlauchdip/.test(addendumBlock.de), 'addendum-block dip is not its own course');

// Undistributable English block: German column stays clean, English stays complete.
const gracefulBlock = sb.splitLanguage('Gemüsebouillon mit Grießnockerl (ACGLM) Saures Rindfleisch (LM) Schokopudding (G) Vegetable soup with semolina dumplings (ACGLM) Sour beef chocolate pudding');
assert(countBullets(gracefulBlock.de) === 3, 'graceful-block de 3 courses');
assert(!hasEnglishWord(gracefulBlock.de), 'graceful-block de stays german');
assert(gracefulBlock.en.includes('Vegetable soup with semolina dumplings'), 'graceful-block en keeps full block');
assert(gracefulBlock.en.includes('chocolate pudding'), 'graceful-block en block is complete');
assert(gracefulBlock.label === 'medium', 'graceful-block label medium');

// Truncated source field must not leave an open parenthesis in the output.
const truncated = sb.splitLanguage('Ofenkarotten mit warmen Bohnenmus grüner Salsa und Joghurt (NG) Oven carrots with warm bean puree, green salsa and yoghurt (');
const balanced = s => (s.match(/\(/g) || []).length === (s.match(/\)/g) || []).length;
assert(balanced(truncated.de), 'truncated de has balanced parens');
assert(balanced(truncated.en), 'truncated en has balanced parens');

// --- Guard: slash format must keep going through the regular pipeline ---
const slashFormat = sb.splitLanguage('Suppe / Soup (A) Gulasch / Goulash (B)');
assert(countBullets(slashFormat.de) === 2, 'slash-format de 2 courses');
assert(countBullets(slashFormat.en) === 2, 'slash-format en 2 courses');
assert(slashFormat.en.includes('Soup'), 'slash-format en soup');
assert(slashFormat.en.includes('Goulash'), 'slash-format en main');

// --- Guard: trailing English behind a slash is not treated as block format ---
const trail = sb.splitLanguage('Brokklolicremesuppe (GLM) Quinoa Auflauf mit Rotkraut Cole slaw (CG) broccoli cream soup / quinoa casserole with red cabbage cole slaw');
assert(countBullets(trail.de) === 2, 'trailing-en de 2 courses');
assert(countBullets(trail.en) === 2, 'trailing-en en 2 courses');
assert(trail.en.includes('quinoa casserole'), 'trailing-en en main');

// --- Guard: mixed comma format keeps working ---
const mixedComma = sb.splitLanguage('Rindsuppe (A) Schnitzel (B) beef soup, pork schnitzel');
assert(countBullets(mixedComma.de) === 2, 'mixed-comma de 2 courses');
assert(countBullets(mixedComma.en) === 2, 'mixed-comma en 2 courses');
assert(mixedComma.en.includes('beef soup (A)'), 'mixed-comma en soup');
assert(mixedComma.en.includes('pork schnitzel (B)'), 'mixed-comma en main');

// Inline translation of the first course plus a trailing block (mixed source row).
const inlineBlock = sb.splitLanguage('Süßkartoffel Blumenkohlsuppe (LMCOG) Potato Cauliflower Soup (LMCOG) Beef Stew (Kartoffel, Zwiebel,Sellerie,Erbsen) (LMCOG) mit Sauerrahm, Gebäck (A) Donut (ACGH) Beef Stew ( Onion,Celery,Potatoes, Peas) with sour cream, pastries, donut');
assert(countBullets(inlineBlock.de) === 3, 'inline-block de 3 courses');
assert(countBullets(inlineBlock.en) === 3, 'inline-block en 3 courses');
assert(inlineBlock.de.includes('Süßkartoffel Blumenkohlsuppe (LMCOG)'), 'inline-block de soup');
assert(inlineBlock.de.includes('Donut (ACGH)'), 'inline-block de dessert');
assert(!/Potato Cauliflower/.test(inlineBlock.de), 'inline-block de keeps no english soup');
assert(inlineBlock.en.includes('Potato Cauliflower Soup (LMCOG)'), 'inline-block inline translation kept');
assert(inlineBlock.en.includes('pastries (A)'), 'inline-block addendum translated');

// Variant arbitration: the addendum merge must not swallow a real course.
const variantCase = sb.splitLanguage('Gemüsecremesuppe (L) Spinatlasagne (AFO) mit Tomatensauce, Beeren Nusskuchen (AFH) Vegetable cream soup, Spinach lasagna with tomato sauce, berries nut cake');
assert(countBullets(variantCase.de) === 3, 'variant-case de 3 courses');
assert(variantCase.de.includes('Spinatlasagne (AFO)'), 'variant-case lasagne stays its own course');
assert(variantCase.en.includes('berries nut cake (AFH)'), 'variant-case en dessert');
assert(['high','medium'].includes(variantCase.label), 'variant-case label high/medium');

// Ambiguous cue words ("Sauce") must not make English segments look German.
const sauceCue = sb.splitLanguage('Süßkartoffel Blumenkohlsuppe (LMCOG) Gebratene Hühnerbrust in cremiger Whiskeysauce mit Spätzle (LMCOG) Donut (ACGH) Sweet Potato Cauliflower Soup (LMCOG) Roasted Chicken Breast in Creamy Whiskey Sauce with Spaetzle, Donut');
assert(countBullets(sauceCue.de) === 3, 'sauce-cue de 3 courses');
assert(!/Roasted Chicken/.test(sauceCue.de), 'sauce-cue de has no english main');
assert(sauceCue.de.includes('Donut (ACGH)'), 'sauce-cue de dessert');

// --- GitHub #31: mixed space-separated segment with allergen code ---
// "vegetable cream soup Spinatlasagne" (AFO) is one segment: the English
// prefix translates the soup, "Spinatlasagne" opens the next German course.
const issue31 = sb.splitLanguage('Gemüsecremesuppe (L) vegetable cream soup  Spinatlasagne (AFO) mit Tomatensauce, Schoko-Himbeerkuchen (AF)  spinach lasagne with tomato sauce, cholate raspberry cake');
assert(countBullets(issue31.de) === 3, 'issue31 de 3 courses');
assert(countBullets(issue31.en) === 3, 'issue31 en 3 courses');
assert(issue31.de.includes('Gemüsecremesuppe (L)'), 'issue31 de soup');
assert(issue31.de.includes('Spinatlasagne'), 'issue31 de lasagne stays german');
assert(!hasEnglishWord(issue31.de), 'issue31 de has no english text');
assert(issue31.en.includes('vegetable cream soup'), 'issue31 en soup translation');
assert(issue31.en.includes('spinach lasagne with tomato sauce'), 'issue31 en lasagne translation');
assert(issue31.en.includes('cholate raspberry cake'), 'issue31 en dessert keeps source typo');
assert(!hasGermanWord(issue31.en), 'issue31 en has no german text');

// --- GitHub #32: slash whose right half is itself mixed (EN + DE) ---
// "Lauchcremesuppe / leek cream soup Kartoffel -Gemüsegulasch": the English
// inline translation is followed by the next German course behind one slash.
const issue32 = sb.splitLanguage('Lauchcremesuppe / leek cream soup Kartoffel -Gemüsegulasch (L) mit Serviettenknödel (A) Schoko Kokospudding (F) / potato vegetable goulasch with dumpling, cololate coconut pudding');
assert(countBullets(issue32.de) === 3, 'issue32 de 3 courses');
assert(countBullets(issue32.en) === 3, 'issue32 en 3 courses');
assert(issue32.de.includes('Lauchcremesuppe'), 'issue32 de soup');
assert(issue32.de.includes('Kartoffel -Gemüsegulasch'), 'issue32 de goulash stays german');
assert(issue32.de.includes('Serviettenknödel'), 'issue32 de dumpling');
assert(!hasEnglishWord(issue32.de), 'issue32 de has no english text');
assert(issue32.en.includes('leek cream soup'), 'issue32 en soup translation');
assert(issue32.en.includes('potato vegetable goulasch'), 'issue32 en goulash translation');
assert(issue32.en.includes('cololate coconut pudding'), 'issue32 en dessert keeps source typo');
assert(!hasGermanWord(issue32.en), 'issue32 en has no german text');

// --- Information loss found by tests/test_no_info_lost.js ---
// An addendum anchor ("mit Spiralen (AC)") must not drop the allergen code
// of the dish it continues.
const doubleCode = sb.splitLanguage('Knoblauchcremesuppe (LMCGA) Putengeschnetzeltes Züricher Art (LMGCO) mit Spiralen (AC) Obstgarten (G) garlic cream soup / turkey strips with noodles / curd cream');
assert(countBullets(doubleCode.de) === 3, 'double-code de 3 courses');
assert(countBullets(doubleCode.en) === 3, 'double-code en 3 courses');
assert(doubleCode.de.includes('Putengeschnetzeltes Züricher Art (LMGCO) mit Spiralen (AC)'), 'double-code keeps both allergen codes');
assert(doubleCode.en.includes('turkey strips with noodles (AC)'), 'double-code en main');
assert(['high','medium'].includes(doubleCode.label), 'double-code label high/medium');

// Two dishes behind one allergen anchor, separated by a comma: the English
// block has one slash part more than there are anchored German segments.
const commaDishes = sb.splitLanguage('Zucchini Zitronencremesuppe, Süsskartkoffel Brokkolicurry (AFN) mit Basmatireis, Brombeer Joghurt (F) zucchini lemon soup / sweet potato broccoli curry with rice / berry yogurt');
assert(countBullets(commaDishes.de) === 3, 'comma-dishes de 3 courses');
assert(countBullets(commaDishes.en) === 3, 'comma-dishes en 3 courses');
assert(commaDishes.de.includes('Zucchini Zitronencremesuppe'), 'comma-dishes de soup');
assert(commaDishes.de.includes('Süsskartkoffel Brokkolicurry (AFN) mit Basmatireis'), 'comma-dishes de curry keeps its addendum and code');
assert(commaDishes.de.includes('Brombeer Joghurt (F)'), 'comma-dishes de yogurt');
assert(commaDishes.en.includes('zucchini lemon soup'), 'comma-dishes en soup translation');
assert(commaDishes.en.includes('sweet potato broccoli curry with rice (AFN)'), 'comma-dishes en curry');
assert(commaDishes.en.includes('berry yogurt (F)'), 'comma-dishes en yogurt');
assert(!hasEnglishWord(commaDishes.de), 'comma-dishes de has no english text');
assert(!hasGermanWord(commaDishes.en), 'comma-dishes en has no german text');

console.log('✅ All block format tests passed!');
