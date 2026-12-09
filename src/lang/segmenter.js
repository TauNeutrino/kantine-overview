// @ts-check
/**
 * segmenter.js — the DE/EN menu-text pipeline in one module.
 *
 * From outside, only two functions are reachable:
 *   splitLanguage(text, options?) -> { de, en, raw, label, confidence, subScores, courses, notes }
 *   charAffinities(text)          -> per-character language affinity (dev heatmap)
 *
 * blockFormat.js imports four helpers from here (splitTopLevel,
 * GERMAN_FUNCTION_WORDS, scoreSplit, resolveBoundary); those are internal
 * seams between the two implementation files, not part of the interface.
 *
 * FROZEN CONTRACT: splitLanguage always returns { de, en, raw } as
 * bullet-prefixed strings. All other fields are additive.
 *
 * @typedef {Object} SubScores
 * @property {number} anchor
 * @property {number} purity
 * @property {number} course
 * @property {number} coverage
 * @typedef {Object} Course
 * @property {string} de
 * @property {string} en
 * @property {string} allergen
 * @property {boolean} mono
 * @property {boolean} anchored
 */

import { isLoanword } from './loanwords.js';
import { createLangModel } from './langModel.js';
import { LANG_MODEL_SEED } from './langModelSeed.js';

/* ── normalize: text cleanup, allergen paren repair, notes ─────────── */
function isValidAllergen(content) {
    if (typeof content !== 'string' || !content) return false;
    return /^[A-Z](\s*,?\s*[A-Z])*$/.test(content.trim());
}

/**
 * Closes an allergen parenthesis whose closing ')' is missing mid-text
 * (source field corruption, e.g. "soup(GLM  Salat mit ...").
 * A '(' whose content runs to the next '(' without a ')' is unclosed; if its
 * content starts with an uppercase-only token (allergen-code shape, 1-8
 * letters) followed by whitespace and real dish text (lowercase letters),
 * the paren is closed right after the token. Anything else is left as-is —
 * the trailing truncated paren case stays with the dedicated step 3b.
 * @param {string} text
 * @returns {string}
 */
function closeUnclosedAllergenParens(text) {
    if (!text || typeof text !== 'string') return text;
    let out = '';
    let i = 0;
    while (i < text.length) {
        const ch = text[i];
        out += ch;
        if (ch !== '(') {
            i++;
            continue;
        }
        // Content of this paren: up to the next '(' or ')', whichever comes first
        let j = i + 1;
        while (j < text.length && text[j] !== '(' && text[j] !== ')') j++;
        if (j < text.length && text[j] === ')') {
            // Properly closed — copy verbatim
            out += text.slice(i + 1, j + 1);
            i = j + 1;
            continue;
        }
        // Unclosed (next '(' or end of text): try to repair
        const content = text.slice(i + 1, j);
        const m = content.match(/^([A-Z]{1,8})\s+/);
        if (m && /[a-zäöüß]/.test(content.slice(m[0].length))) {
            out += m[1] + ') ' + content.slice(m[0].length);
        } else {
            out += content;
        }
        i = j;
    }
    return out;
}

function normalize(text) {
    let modifiedText = text;
    let notes = [];

    // 1. Repair allergen-internal slashes: (A/F/N) -> (AFN)
    modifiedText = modifiedText.replace(/\(([A-Z](?:\/[A-Z])+)\)/g, (match, p1) => {
        return '(' + p1.replace(/\//g, '') + ')';
    });

    // 2. Repair slash-before-allergen: /ACLM) -> (ACLM)
    modifiedText = modifiedText.replace(/\/([A-Z]{1,8})\)/g, '($1)');

    // 2b. Close an allergen parenthesis whose ')' was dropped by the source,
    //     e.g. "soup(GLM  Salat mit ..." -> "soup(GLM) Salat mit ...".
    //     An unclosed paren mid-text otherwise swallows the following dishes
    //     into one paren group, hiding the top-level '/' dish separators.
    modifiedText = closeUnclosedAllergenParens(modifiedText);

    // 4. Detect and park notes (doing it before step 3 to use the 6 spaces rule)
    
    // Pass 1: Extract "Achtung Änderung" specifically as requested
    const aaRegex = /Achtung Änderung/gi;
    const aaMatches = modifiedText.match(aaRegex);
    if (aaMatches) {
        aaMatches.forEach(m => {
            notes.push(m.trim());
            modifiedText = modifiedText.replace(m, ' ');
        });
    }

    // Pass 2: Detect based on combinations
    let parts = modifiedText.split(/ {6,}/);
    if (parts.length > 1) {
        let lastPart = parts[parts.length - 1];
        let hasA = /!!!|!{3,}/.test(lastPart);
        let hasB = /[A-ZÄÖÜ]{6,}/.test(lastPart);
        let hasC = /ACHTUNG|Achtung|Änderung|ABHOLUNG|WERKSRESTAURANT/i.test(lastPart);
        let hasD = !lastPart.includes(' / ') && !isValidAllergen(lastPart.replace(/[()]/g, ''));
        
        if ((hasA && hasB) || (hasA && hasC) || (hasB && hasC) || (hasD && hasC)) {
            notes.push(lastPart.trim());
            modifiedText = modifiedText.substring(0, modifiedText.lastIndexOf(lastPart)).trim();
        }
    } else {
        let exclIndex = modifiedText.indexOf('!!!');
        if (exclIndex !== -1) {
            let lastPart = modifiedText.substring(exclIndex);
            let hasA = true;
            let hasB = /[A-ZÄÖÜ]{6,}/.test(lastPart);
            let hasC = /ACHTUNG|Achtung|Änderung|ABHOLUNG|WERKSRESTAURANT/i.test(lastPart);
            let hasD = false;
            
            if ((hasA && hasB) || (hasA && hasC) || (hasB && hasC) || (hasD && hasC)) {
                notes.push(lastPart.trim());
                modifiedText = modifiedText.substring(0, exclIndex).trim();
            }
        }
    }

    // 3. Collapse whitespace
    modifiedText = modifiedText.replace(/\s{2,}/g, ' ').trim();

    // 3b. Drop a truncated trailing parenthetical (the source field limit cuts
    // mid-allergen, e.g. "... and yoghurt (")
    modifiedText = modifiedText.replace(/\(\s*$/, '').trim();

    return {
        text: modifiedText,
        notes: notes
    };
}

/* ── templates: fixed translations for known menu lines ────────────── */
const TEMPLATES = [
  {
    test: (t) => /^Suppe\s*\/\s*Soup\s+Salat\s*\/\s*Salad\s+Dessert$/i.test(String(t).trim()),
    result: {
      de: '• Suppe\n• Salat\n• Dessert',
      en: '• Soup\n• Salad\n• Dessert',
      raw: '• Suppe / Soup\n• Salat / Salad\n• Dessert',
      label: 'template',
      confidence: 1.0,
      subScores: { anchor: 1, purity: 1, course: 1, coverage: 1 },
      notes: [],
    },
  },
  {
    test: (t) => /^Suppe\s*\/\s*Soup\s+Salat\s*\/\s*Salad\s*\/\s*Dessert$/i.test(String(t).trim()),
    result: {
      de: '• Suppe\n• Salat\n• Dessert',
      en: '• Soup\n• Salad\n• Dessert',
      raw: '• Suppe / Soup\n• Salat / Salad\n• Dessert',
      label: 'template',
      confidence: 1.0,
      subScores: { anchor: 1, purity: 1, course: 1, coverage: 1 },
      notes: [],
    },
  },
  {
    test: (t) => /^Suppr\s*\/\s*Soup\s+Salat\s*\/\s*Salad\s+Dessert$/i.test(String(t).trim()),
    result: {
      de: '• Suppe\n• Salat\n• Dessert',
      en: '• Soup\n• Salad\n• Dessert',
      raw: '• Suppe / Soup\n• Salat / Salad\n• Dessert',
      label: 'template',
      confidence: 1.0,
      subScores: { anchor: 1, purity: 1, course: 1, coverage: 1 },
      notes: [],
    },
  },
  {
    test: (t) => /^Suppe,\s*kleiner\s+(Salat|Beilagensalat)\s*\+\s*Des+ert\s*[/,]\s*(soup,?\s*)?small\s+salad\s+and\s+dessert$/i.test(String(t).trim()),
    result: (t) => {
      const parts = String(t).match(/^(.*?)\s*(?:\/|,)\s*((?:soup,?\s*)?small\s+salad\s+and\s+dessert)$/i);
      return {
        de: '• ' + (parts ? parts[1].trim() : String(t).trim()),
        en: '• ' + (parts ? parts[2].trim() : String(t).trim()),
        raw: '• ' + String(t).trim(),
        label: 'template',
        confidence: 1.0,
        subScores: { anchor: 1, purity: 1, course: 1, coverage: 1 },
        notes: [],
      };
    },
  },
];

function matchTemplate(normalizedText) {
  if (typeof normalizedText !== 'string' || !normalizedText) return null;

  for (const tpl of TEMPLATES) {
    if (tpl.test(normalizedText)) {
      return typeof tpl.result === 'function' ? tpl.result(normalizedText) : tpl.result;
    }
  }

  return null;
}

/* ── alignTrailing: move trailing English to the English side ──────── */
const MIN_ENGLISH_SCORE = -0.8;
const MIN_DETECT_CONFIDENCE = 0.7;

export const GERMAN_FUNCTION_WORDS = new Set([
    'mit', 'und', 'auf', 'von', 'vom', 'nach', 'zu', 'aus',
    'bei', 'für', 'über', 'unter', 'der', 'die', 'das', 'des', 'dem', 'den',
]);

export function splitTopLevel(text) {
    if (!text || typeof text !== 'string') return [];

    const phrases = [];
    let current = '';
    let parenDepth = 0;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === '(' || ch === '[' || ch === '{') {
            parenDepth++;
            current += ch;
        } else if (ch === ')' || ch === ']' || ch === '}') {
            parenDepth--;
            current += ch;
        } else if (parenDepth === 0 && (ch === ',' || ch === '/')) {
            const trimmed = current.trim();
            if (trimmed) phrases.push(trimmed);
            current = '';
        } else {
            current += ch;
        }
    }

    const trimmed = current.trim();
    if (trimmed) phrases.push(trimmed);
    return phrases;
}

function stripAllergenFromEnd(text, allergen) {
    if (!allergen) return text;
    const suffix = ` (${allergen})`;
    if (text.endsWith(suffix)) return text.slice(0, -suffix.length).trim();
    const idx = text.lastIndexOf(`(${allergen})`);
    if (idx !== -1) return text.slice(0, idx).trim();
    return text;
}

function hasGermanMarker(text) {
    if (/[äöüßÄÖÜ]/.test(text)) return true;
    const words = text.toLowerCase().match(/[a-zäöüß]+/g) || [];
    return words.some(w => GERMAN_FUNCTION_WORDS.has(w) && !isLoanword(w));
}

function isStronglyEnglish(text, langModel) {
    if (!text || hasGermanMarker(text)) return false;
    return langModel.scoreLang(text) <= MIN_ENGLISH_SCORE;
}

function looksLikeAllergenParens(text) {
    return /\(\s*[A-Z](\s*,?\s*[A-Z])*\s*\)\s*$/.test(text.trim());
}

function attachAllergenToPhrase(phrase, allergen) {
    let enPhrase = phrase.replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (allergen && !looksLikeAllergenParens(enPhrase)) {
        enPhrase = `${enPhrase} (${allergen})`;
    }
    return enPhrase;
}

function repairMonoTail(courses, langModel) {
    const last = courses[courses.length - 1];
    if (!last || last.anchored || !last.mono) return courses;

    const tailText = last.de || '';
    const phrases = splitTopLevel(tailText);
    if (phrases.length < 2) return courses;

    const germanCourses = courses.slice(0, -1);
    if (germanCourses.length !== phrases.length) return courses;
    if (germanCourses.some(c => !c.mono)) return courses;

    let detectConfidence = 1.0;
    for (const phrase of phrases) {
        if (!isStronglyEnglish(phrase, langModel)) return courses;
        if (langModel.scoreLang(phrase) > MIN_ENGLISH_SCORE - 0.5) detectConfidence -= 0.2;
    }
    if (detectConfidence < MIN_DETECT_CONFIDENCE) return courses;

    return germanCourses.map((course, i) => ({
        de: course.de,
        en: attachAllergenToPhrase(phrases[i], course.allergen),
        allergen: course.allergen,
        mono: false,
        anchored: course.anchored,
    }));
}

function repairInterleavedEnglish(courses, langModel) {
    if (courses.length < 2) return courses;

    const changed = courses.slice();
    let modified = false;

    for (let i = 0; i < changed.length - 1; i++) {
        const course = changed[i];
        const next = changed[i + 1];
        if (!course.mono || !next.mono) continue;

        const nextText = stripAllergenFromEnd(next.de, next.allergen);
        const phrases = splitTopLevel(nextText);
        if (phrases.length === 0) continue;

        const leading = phrases[0];
        if (!isStronglyEnglish(leading, langModel)) continue;

        const rest = phrases.slice(1).join(', ').trim();
        if (!rest) continue;
        const restHasGerman = (langModel.scoreLang(rest) > 0 || /[äöüßÄÖÜ]/.test(rest)) && /[a-zäöüß]{3,}/i.test(rest);
        if (!restHasGerman) continue;

        changed[i] = {
            de: course.de,
            en: attachAllergenToPhrase(leading, course.allergen),
            allergen: course.allergen,
            mono: false,
            anchored: course.anchored,
        };

        if (rest) {
            const newAllergen = next.allergen ? ` (${next.allergen})` : '';
            changed[i + 1] = {
                ...next,
                de: `${rest}${newAllergen}`,
                en: `${rest}${newAllergen}`,
                mono: true,
            };
        } else {
            changed.splice(i + 1, 1);
            i--;
        }
        modified = true;
    }

    return modified ? changed : courses;
}

function repairSlashTail(courses, langModel) {
    if (courses.length < 2) return courses;

    const last = courses[courses.length - 1];
    if (!last || last.anchored || last.mono) return courses;

    const lastDe = stripAllergenFromEnd(last.de, last.allergen);
    const lastEn = stripAllergenFromEnd(last.en, last.allergen);
    if (!lastDe || !lastEn || lastDe === lastEn) return courses;

    const germanCourses = courses.slice(0, -1);
    let slashPhrases = splitTopLevel(lastEn);

    // Format "DE1 (A) DE2 (B) EN1 / EN2": segmentation cuts the trailing block at
    // the first slash, so EN1 lands on the course's de-side. When that de-side is
    // itself strongly English, split the full trailing text to recover every EN dish.
    if (slashPhrases.length !== germanCourses.length && isStronglyEnglish(lastDe, langModel)) {
        const fullPhrases = splitTopLevel(lastDe + ' / ' + lastEn);
        if (fullPhrases.length === germanCourses.length) slashPhrases = fullPhrases;
    }

    if (slashPhrases.length < 2) return courses;
    if (germanCourses.length !== slashPhrases.length) return courses;
    if (germanCourses.some(c => !c.mono)) return courses;

    for (const phrase of slashPhrases) {
        if (!isStronglyEnglish(phrase, langModel)) return courses;
    }

    return germanCourses.map((course, i) => ({
        de: course.de,
        en: attachAllergenToPhrase(slashPhrases[i], course.allergen),
        allergen: course.allergen,
        mono: false,
        anchored: course.anchored,
    }));
}

function alignTrailingEnglish(courses, langModel) {
    if (!Array.isArray(courses) || courses.length < 2) return courses;

    let result = repairInterleavedEnglish(courses, langModel);
    result = repairMonoTail(result, langModel);
    result = repairSlashTail(result, langModel);
    return result;
}

/* ── boundary: language boundary inside a mixed chunk ──────────────── */
export function resolveBoundary(fragment, langModel) {
    const MIN_BOUNDARY_CONFIDENCE = 1.5;
    const MIN_LEFT_ENGLISH = 1.0;
    
    // Handle empty fragment
    if (!fragment || fragment.trim() === '') {
        return { enPart: '', deCut: '' };
    }

    const words = fragment.trim().split(/\s+/);
    
    if (words.length < 2) {
        return { enPart: fragment, deCut: '' };
    }

    let bestK = -1;
    let maxScore = -9999;

    for (let k = 1; k < words.length; k++) {
        const leftWords = words.slice(0, k);
        const rightWords = words.slice(k);

        const leftText = leftWords.join(' ');
        const rightText = rightWords.join(' ');

        const leftScore = langModel.scoreLang(leftText);
        const rightScore = langModel.scoreLang(rightText);

        const leftLooksEnglish = leftScore < -MIN_LEFT_ENGLISH;
        const rightLooksGerman = rightScore > 0;

        const boundaryScore = (-leftScore) + rightScore;

        if (leftLooksEnglish && rightLooksGerman && boundaryScore > maxScore) {
            maxScore = boundaryScore;
            bestK = k;
        }
    }

    if (bestK !== -1 && maxScore > MIN_BOUNDARY_CONFIDENCE) {
        return {
            enPart: words.slice(0, bestK).join(' '),
            deCut: words.slice(bestK).join(' ')
        };
    }

    return { enPart: fragment, deCut: '' };
}

/* ── dishes: split slash-separated combined dishes ─────────────────── */
// Split a reconstructed bilingual segment "DE1 / EN1 DE2 / EN2 ..." into individual
// dishes. The separator-slash count is the structural skeleton (every bilingual dish
// is "German / English"); allergens are optional anchors handled by the caller.
//
// Each returned dish = { de, en, mono }. The caller (splitter.js) reattaches the
// allergen to the LAST dish and assigns the `anchored` flag.
function splitDishes(text, langModel) {
    const t = String(text || '').replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ').trim();
    if (!t) return [];

    const tokens = t.split(' ');
    const slashIdxs = [];
    for (let i = 0; i < tokens.length; i++) {
        if (tokens[i] === '/') slashIdxs.push(i);
    }

    // No slash -> a single mono dish (e.g. "Vanillapudding").
    if (slashIdxs.length === 0) {
        return [{ de: t, en: t, mono: true }];
    }

    // Exactly one slash -> a single bilingual dish.
    if (slashIdxs.length === 1) {
        const si = slashIdxs[0];
        const de = tokens.slice(0, si).join(' ').trim();
        const en = tokens.slice(si + 1).join(' ').trim();
        if (!de || !en) {
            const solo = de || en;
            return [{ de: solo, en: solo, mono: true }];
        }
        return [{ de, en, mono: false }];
    }

    // Two or more slashes -> peel the first dish, recurse on the remainder.
    // Structure between the first two slashes is "EN_1 ... DE_2"; the EN_1 -> DE_2
    // boundary is resolved via the multi-signal detector below.
    const s1 = slashIdxs[0];
    const s2 = slashIdxs[1];
    const de1 = tokens.slice(0, s1).join(' ').trim();
    const mid = tokens.slice(s1 + 1, s2); // EN_1 ... DE_2
    const tail = tokens.slice(s2 + 1).join(' ').trim();
    // Bilingual dishes usually share their head noun ("Fusilli mit ... /
    // Fusilli with ..."). If the word opening the tail (EN_2) also occurs
    // inside mid, it most likely opens DE_2 — pass it as a bonus signal.
    const k = findDishBoundary(mid, langModel, headBonusKey(mid, tail));
    const en1 = mid.slice(0, k).join(' ').trim();
    const de2 = mid.slice(k).join(' ').trim();

    const first = { de: de1, en: en1 || de1, mono: false };
    const remainder = (de2 ? de2 + ' / ' : '/ ') + tail;
    return [first, ...splitDishes(remainder, langModel)];
}

// Normalized comparison key for head-noun matching (case-insensitive,
// punctuation-stripped). Returns '' when the tail opener is not a usable
// signal: too short or lowercase (filters function words like "with").
function headBonusKey(midTokens, tail) {
    const first = String(tail || '').split(' ')[0] || '';
    if (!/^[A-ZÄÖÜ]/.test(first)) return '';
    const key = first.toLowerCase().replace(/[^a-zäöüß]/g, '');
    if (key.length < 3) return '';
    const wanted = new Set(midTokens.map(t => String(t).toLowerCase().replace(/[^a-zäöüß]/g, '')));
    return wanted.has(key) ? key : '';
}
// Continuous language evidence per token: the trigram model's signed score
// (positive = German, negative = English). Loanwords are neutral — they occur
// on both sides ("Kichererbsencurry" vs "chickpea curry").
// Capitalization is NOT used as evidence here: English dish text in the source
// data capitalizes freely ("Indian: Mix Sabji", "Vegetables"), so a hard
// "capital => German" rule drowns the model signal. It only breaks ties.
function findDishBoundary(midTokens, langModel, headKey = '') {
    const n = midTokens.length;
    if (n <= 1) return n;

    const EPS = 1e-9;
    const HEAD_BONUS = 3.0;
    const scores = midTokens.map(t => isLoanword(t) ? 0 : langModel.scoreLang(t));
    const norm = t => String(t).toLowerCase().replace(/[^a-zäöüß]/g, '');

    let bestK = 1;
    let bestPenalty = Infinity;
    let bestCap = -1;

    for (let k = 1; k < n; k++) {
        // Left of the boundary should be English, right should be German:
        // penalize German evidence left + English evidence right.
        let penalty = 0;
        for (let i = 0; i < k; i++) if (scores[i] > 0) penalty += scores[i];
        for (let i = k; i < n; i++) if (scores[i] < 0) penalty -= scores[i];

        const cap = /^[A-ZÄÖÜ]/.test(midTokens[k]) ? 1 : 0;
        if (headKey && norm(midTokens[k]) === headKey && cap) penalty -= HEAD_BONUS;

        if (penalty < bestPenalty - EPS || (Math.abs(penalty - bestPenalty) <= EPS && cap > bestCap)) {
            bestPenalty = penalty;
            bestCap = cap;
            bestK = k;
        }
    }

    return bestK;
}

/* ── score: rate the split, assign confidence label ────────────────── */
const WEIGHT_ANCHOR = 0.35;
const WEIGHT_PURITY = 0.30;
const WEIGHT_COURSE = 0.20;
const WEIGHT_COVERAGE = 0.15;

const THRESHOLD_HIGH = 0.80;
const THRESHOLD_MEDIUM = 0.55;

function tokenize(text) {
  return (text || '').toLowerCase().match(/[a-zäöüß]{2,}/g) || [];
}

function countGermanIntrusionsInEnglish(enClean) {
  const tokens = enClean.split(/\s+/);
  let count = 0;
  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!/^[A-ZÄÖÜ]/.test(tok)) continue;
    const word = tok.toLowerCase().replace(/[^a-zäöüß]/g, '');
    if (word.length < 3 || isLoanword(tok)) continue;
    count++;
  }
  return count;
}

export function scoreSplit({ courses, notes, raw, langModel }) {
  // anchor score
  const anchoredCount = courses.filter(c => c.anchored).length;
  const anchor = anchoredCount / Math.max(courses.length, 1);

  // purity score
  let puritySum = 0;
  let purityCount = 0;
  for (const course of courses) {
    if (!course.mono) {
      const deClean = (course.de || '').replace(/\([^)]*\)/g, '').trim();
      const enClean = (course.en || '').replace(/\([^)]*\)/g, '').trim();
      
      const deScoreLang = langModel.scoreLang(deClean);
      const enScoreLang = langModel.scoreLang(enClean);
      
      const de_purity = Math.max(0, deScoreLang) / (Math.abs(deScoreLang) + 1);
      let en_purity = Math.max(0, -enScoreLang) / (Math.abs(enScoreLang) + 1);
      if (countGermanIntrusionsInEnglish(enClean) > 0) {
        en_purity = Math.min(en_purity, 0.2);
      }

      puritySum += de_purity + en_purity;
      purityCount += 2;
    }
  }
  const purity = purityCount > 0 ? puritySum / purityCount : 1.0;

  // course score
  const baseCourseScore = (courses.length === 1 || courses.length === 3) ? 1.0 : 0.0;
  let penalties = 0;
  for (const course of courses) {
    if (!course.mono) {
      if (!course.de || course.de.length === 0 || !course.en || course.en.length === 0) {
        penalties += 0.3;
      }
    }
  }
  const courseScore = Math.max(0, baseCourseScore - penalties);

  // coverage score
  const rawTokens = tokenize(raw);
  const splitText = courses.map(c => (c.de || '') + ' ' + (c.en || '')).join(' ') + ' ' + (notes || []).join(' ');
  const splitTokenSet = new Set(tokenize(splitText));
  const covered = rawTokens.filter(t => splitTokenSet.has(t)).length;
  const coverage = covered / Math.max(rawTokens.length, 1);

  // composite confidence
  const confidence = Math.max(0, Math.min(1,
    anchor * WEIGHT_ANCHOR +
    purity * WEIGHT_PURITY +
    courseScore * WEIGHT_COURSE +
    coverage * WEIGHT_COVERAGE
  ));

  const corrupted = courses.some(c => hasSeparatorSlash(c.en) || hasSeparatorSlash(c.de));
  const suspiciousCourseCount = courses.length === 2;

  let label = 'low';
  if (!corrupted && !suspiciousCourseCount && confidence >= THRESHOLD_HIGH) {
    label = 'high';
  } else if (!corrupted && confidence >= THRESHOLD_MEDIUM) {
    label = 'medium';
  }

  let finalConfidence = confidence;
  if (corrupted) {
    finalConfidence = Math.min(finalConfidence, THRESHOLD_MEDIUM - 0.05);
  } else if (suspiciousCourseCount) {
    finalConfidence = Math.min(finalConfidence, THRESHOLD_HIGH - 0.01);
  }

  return {
    confidence: finalConfidence,
    subScores: {
      anchor,
      purity,
      course: courseScore,
      coverage
    },
    label
  };
}

/* ── segment: text -> candidate courses ────────────────────────────── */
/**
 * Segments a normalized menu text into separate course objects.
 * 
 * @param {string} normalizedText 
 * @returns {Array<{de: string, en: string, allergen: string, mono: boolean, anchored: boolean}>}
 */
function segment(normalizedText) {
  if (!normalizedText || typeof normalizedText !== 'string') {
    return [];
  }

  const courses = [];
  const parenRegex = /\(([^()]+)\)\s*(?!\s*\/)/g;
  let match;
  let lastScanIndex = 0;

  while ((match = parenRegex.exec(normalizedText)) !== null) {
    const content = match[1];
    if (isValidAllergen(content)) {
      // End of this course segment is at the end of the matched parenthesis
      const segmentEndIndex = match.index + match[0].length;
      let segmentText = normalizedText.substring(lastScanIndex, segmentEndIndex);
      
      courses.push(processSegment(segmentText, content, true));
      lastScanIndex = segmentEndIndex;
    }
  }

  // Any remaining text after the last valid allergen is an unanchored segment
  if (lastScanIndex < normalizedText.length) {
    const remainingText = normalizedText.substring(lastScanIndex).trim();
    if (remainingText) {
      courses.push(processSegment(remainingText, "", false));
    }
  }

  return courses;
}

function processSegment(segmentText, allergen, anchored) {
  // 1. Strip the allergen code from the end of the segment text if it exists
  let textWithoutAllergen = segmentText;
  if (allergen) {
    const suffix = `(${allergen})`;
    if (textWithoutAllergen.endsWith(suffix)) {
      textWithoutAllergen = textWithoutAllergen.substring(0, textWithoutAllergen.length - suffix.length);
    } else {
      // In case of whitespace before the parenthesis in the raw segment
      const lastParenIndex = textWithoutAllergen.lastIndexOf(`(${allergen})`);
      if (lastParenIndex !== -1) {
        textWithoutAllergen = textWithoutAllergen.substring(0, lastParenIndex);
      }
    }
  }
  textWithoutAllergen = textWithoutAllergen.trim();

  // 2. Split DE|EN at the FIRST slash that is NOT inside parentheses
  //    (skips slashes in e.g. "(Schwein/Rind)" or "(pork/beef)")
  let de, en, mono;
  let slashIdx = -1;
  let parenDepth = 0;
  for (let i = 0; i < textWithoutAllergen.length; i++) {
    const ch = textWithoutAllergen[i];
    if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth--;
    else if (ch === '/' && parenDepth === 0) { slashIdx = i; break; }
  }
  if (slashIdx === -1 && parenDepth > 0) {
    const openIdx = textWithoutAllergen.indexOf('(');
    parenDepth = 0;
    for (let i = 0; i < textWithoutAllergen.length; i++) {
      const ch = textWithoutAllergen[i];
      if (i === openIdx) continue;
      if (ch === '(') parenDepth++;
      else if (ch === ')') parenDepth--;
      else if (ch === '/' && parenDepth === 0) { slashIdx = i; break; }
    }
  }
  if (slashIdx !== -1) {
    // Expand to surrounding whitespace (equivalent to the old /\s*\/\s*/ match)
    let left = slashIdx;
    let right = slashIdx + 1;
    while (left > 0 && textWithoutAllergen[left - 1] === ' ') left--;
    while (right < textWithoutAllergen.length && textWithoutAllergen[right] === ' ') right++;
    de = textWithoutAllergen.substring(0, left).trim();
    en = textWithoutAllergen.substring(right).trim();
    mono = false;
  } else {
    de = textWithoutAllergen;
    en = textWithoutAllergen;
    mono = true;
  }

  // 3. Re-attach allergen if it exists and not already present
  if (allergen) {
    const aSuffix = ` (${allergen})`;
    de = de.includes(`(${allergen})`) ? de : `${de}${aSuffix}`;
    en = en.includes(`(${allergen})`) ? en : `${en}${aSuffix}`;
  }

  return {
    de,
    en,
    allergen,
    mono,
    anchored
  };
}

/* ── splitter: the orchestrator ────────────────────────────────────── */
// The lang model is immutable after construction (no delta/learning mutations),
// so a single module-level instance is reused across all splits instead of
// rebuilding the trigram tables on every splitLanguage() call.
const SHARED_LANG_MODEL = createLangModel(LANG_MODEL_SEED);

function stripAllergen(text, allergen) {
    if (!text) return '';
    let out = text;
    if (allergen) {
        const suffix = `(${allergen})`;
        const idx = out.lastIndexOf(suffix);
        if (idx !== -1) out = out.slice(0, idx) + out.slice(idx + suffix.length);
    }
    return out.replace(/\s+/g, ' ').trim();
}

function attachAllergen(dish, allergen, anchored) {
    let de = dish.de || '';
    let en = dish.en || '';
    if (allergen) {
        const tag = ` (${allergen})`;
        if (!de.includes(`(${allergen})`)) de = de + tag;
        if (!en.includes(`(${allergen})`)) en = en + tag;
    }
    return { de, en, allergen: allergen || '', mono: !!dish.mono, anchored: !!anchored };
}

// Allergen-internal slashes are repaired during normalization, so a "/" surviving
// paren removal can only be a dish separator => merged dishes.
function hasSeparatorSlash(text) {
    return (text || '').replace(/\([^)]*\)/g, '').indexOf('/') !== -1;
}

function repairMergedCourses(courses, langModel) {
    const repaired = [];
    for (const course of courses) {
        if (!course.mono && hasSeparatorSlash(course.en)) {
            const allergen = course.allergen || '';
            const fullText = stripAllergen(course.de, allergen) + ' / ' + stripAllergen(course.en, allergen);
            const dishes = splitDishes(fullText, langModel);
            if (dishes.length >= 2) {
                dishes.forEach((dish, idx) => {
                    const isLast = idx === dishes.length - 1;
                    repaired.push(attachAllergen(dish, isLast ? allergen : '', isLast ? course.anchored : false));
                });
                continue;
            }
        }
        repaired.push(course);
    }
    return repaired;
}

function peelGluedTailFromUnanchored(courses, langModel) {
    for (let i = 0; i < courses.length; i++) {
        const course = courses[i];
        if (!course.anchored && course.en && !hasSeparatorSlash(course.en) && langModel.scoreLang(course.en) > 0) {
            const { enPart, deCut } = resolveBoundary(course.en, langModel);
            if (deCut) {
                if (course.mono) {
                    course.en = enPart;
                    course.de = deCut;
                    course.mono = false;
                } else {
                    courses[i].en = enPart;
                    courses.splice(i + 1, 0, { de: deCut, en: deCut, mono: true, anchored: false });
                }
            }
        }
    }
    return courses;
}

function peelTrailingMonoCourse(courses) {
    if (courses.length !== 2) return courses;
    const last = courses[1];
    const allergen = last.allergen || '';

    const enWords = stripAllergen(last.en, allergen).split(/\s+/);
    if (enWords.length < 2) return courses;

    const word = enWords[enWords.length - 1];
    if (!/^[A-ZÄÖÜ][a-zäöüß]/.test(word)) return courses;

    const newEn = enWords.slice(0, -1).join(' ');
    const deNoAllergen = stripAllergen(last.de, allergen);
    const deWords = deNoAllergen.split(/\s+/);
    const newDe = (deWords.length >= 2 && deWords[deWords.length - 1] === word)
        ? deWords.slice(0, -1).join(' ')
        : deNoAllergen;

    courses[1] = { de: newDe, en: newEn, allergen: '', mono: newDe === newEn, anchored: false };
    const monoText = allergen ? `${word} (${allergen})` : word;
    courses.push({ de: monoText, en: monoText, allergen, mono: true, anchored: !!allergen });
    return courses;
}

// Merge a trailing mono course that is only a non-allergen parenthetical
// ingredient/meat annotation back into the previous anchored course.
// Example (Friday single-course menus): "... (ACGLMF)(Beef, Pork)" should be
// one course, not three.
function mergeTrailingAnnotations(courses) {
    if (courses.length < 2) return courses;
    const last = courses[courses.length - 1];
    if (last.anchored || !last.mono) return courses;

    const text = (last.de || '').trim();
    // Parenthetical with comma- or slash-separated words (meat/ingredient lists).
    // Must not look like an allergen code (those are handled by segment()).
    if (!/^\(\s*[A-Za-z][A-Za-z]*(?:\s*[，,\/]\s*[A-Za-z][A-Za-z]*)*\s*\)$/.test(text)) {
        return courses;
    }

    const prev = courses[courses.length - 2];
    prev.de = ((prev.de || '') + ' ' + text).trim();
    prev.en = ((prev.en || '') + ' ' + text).trim();
    courses.pop();
    return courses;
}

// Per-character language affinity for the dev-mode heatmap. The UI used to
// build its own lang model for this; it goes through the segmenter now.
export function charAffinities(text) {
    return SHARED_LANG_MODEL.scoreCharAffinities(text);
}

export function splitLanguage(text, options = {}) {
    if (!text) return { de: '', en: '', raw: '', confidence: 0, subScores: {anchor:0,purity:0,course:0,coverage:0}, label: 'fallback', notes: [] };

    const { text: normText, notes } = normalize(text);

    const tplResult = matchTemplate(normText);
    if (tplResult) {
        tplResult.raw = '• ' + text;
        tplResult.notes = notes;
        return tplResult;
    }

    const langModel = (options && options.langModel) ? options.langModel : SHARED_LANG_MODEL;

    const blockResult = splitBlockFormat(normText, langModel);
    if (blockResult) {
        const noteText = notes.length > 0 ? '\n' + notes.join(' ') : '';
        blockResult.de += noteText;
        blockResult.en += noteText;
        blockResult.raw += noteText;
        blockResult.notes = notes;
        return blockResult;
    }

    let courses = segment(normText);
    courses = mergeTrailingAnnotations(courses);
    courses = alignTrailingEnglish(courses, langModel);
    courses = repairMergedCourses(courses, langModel);
    courses = peelGluedTailFromUnanchored(courses, langModel);
    courses = peelTrailingMonoCourse(courses);

    const deParts = [];
    const enParts = [];

    for (const course of courses) {
        const dePart = course.de;
        const enPart = course.en;
        deParts.push(dePart);
        enParts.push(enPart);
    }

    if (deParts.length > 3 || enParts.length > 3) {
        const formattedRaw = '• ' + text.replace(/(?:\(|(?:\/|\s|^))([A-Z,]+)\)\s*(?=\S)(?!\s*\/)/g, '($1)\n• ').replace(/^• • /, '• ');
        return { de: formattedRaw, en: formattedRaw, raw: formattedRaw, label: 'fallback', confidence: 0, subScores: {anchor:0,purity:0,course:0,coverage:0}, notes };
    }

    const de = deParts.length > 0 ? '• ' + deParts.join('\n• ') : '';
    const en = enParts.length > 0 ? '• ' + enParts.join('\n• ') : '';
    const raw = de;

    const { confidence, subScores, label } = scoreSplit({ courses, notes, raw: normText, langModel });

    const noteText = notes.length > 0 ? '\n' + notes.join(' ') : '';
    return { de: de + noteText, en: en + noteText, raw: raw + noteText, confidence, subScores, label, notes };
}
