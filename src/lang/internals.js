// @ts-check
/**
 * internals.js — shared internal seams between segmenter.js and blockFormat.js.
 *
 * These helpers belong to the DE/EN pipeline implementation; they are NOT part
 * of the public interface (that is splitLanguage + charAffinities in
 * segmenter.js). Both implementation files import from here, which keeps the
 * dependency acyclic: segmenter.js -> blockFormat.js -> internals.js.
 */

import { isLoanword } from './loanwords.js';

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

  const corrupted = courses.some(c => (hasSeparatorSlash(c.en) || hasSeparatorSlash(c.de)) && !c.internalSlash);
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


export function hasSeparatorSlash(text) {
    return (text || '').replace(/\([^)]*\)/g, '').indexOf('/') !== -1;
}

// The graceful tier: the translation block could not be distributed across the
// German courses (blockFormat.js). It is a fixed low-confidence outcome. The
// values live here, next to scoreSplit, so the confidence/label policy is in
// one place instead of hardcoded at the call site.
export const GRACEFUL_TIER = Object.freeze({
    label: 'medium',
    confidence: 0.6,
    subScores: Object.freeze({ anchor: 1, purity: 0.5, course: 0.6, coverage: 0.9 }),
});

/**
 * Build the result for a split whose English block could not be distributed.
 * Same shape as scoreSplit's buildResult; `courses` is null (no per-course
 * split was resolved).
 */
export function unresolvedSplit({ de, en, raw, courses = null }) {
    return {
        courses,
        de,
        en,
        raw,
        label: GRACEFUL_TIER.label,
        confidence: GRACEFUL_TIER.confidence,
        subScores: { ...GRACEFUL_TIER.subScores },
    };
}
