// @ts-check

import { splitTopLevel, GERMAN_FUNCTION_WORDS, scoreSplit, resolveBoundary, unresolvedSplit } from './internals.js';

// Bessa changed the menu layout in 2026-04: descriptions no longer interleave
// "DE1 / EN1 DE2 / EN2" pairs. Instead one German block carries the allergen
// anchors and the English translation block follows as a whole:
//
//   "Rindsuppe m. Kaspressknödel (LMCGA) Zanderfilet ... (DAG) Obstgarten (G)
//    Beef soup with cheese dumplings (LMCGA) Pike-perch fillet ... (DAG) curd cream"
//
// The English block is separated by mirrored allergen codes, by commas, or by
// nothing at all ("... small portion of ..."). Source rows also mix shapes:
// a course can be translated inline ("DE1 (A) EN1 DE2 (B) ..."), and a stray
// slash can separate an inline translation from the next German course
// ("DE1 (A) EN1 / DE2 (B) ..."). Those mixed segments are split at their
// language boundary instead of being classified as a whole.
//
// The classic slash format ("DE1 / EN1 DE2 / EN2") must keep going through
// the regular pipeline — a German-left/English-right slash inside a segment
// is the marker for it and makes this module bail out.

const ALLERGEN_RE = /\(\s*([A-Z]{1,10}(?:\s*,\s*[A-Z]{1,10})*)\s*\)/g;
const BLOCK_CUES = /\b(Gebäck|Gemüse|Kartoffel|Salat|Suppe|Menü|Käse|Obstgarten)\b/;
const ADDENDUM_RE = /^(m\.|mit|und)\s/i;
const SMALL_PORTION_DE_RE = /kleine?n?\s*Portion/i;
const SMALL_PORTION_EN_RE = /\bsmall portion\b/i;

function isGermanish(segment, langModel) {
    if (!segment) return false;
    if (/[äöüßÄÖÜ]/.test(segment)) return true;
    const words = segment.toLowerCase().match(/[a-zäöüß]+/g) || [];
    if (words.some(w => GERMAN_FUNCTION_WORDS.has(w))) return true;
    if (BLOCK_CUES.test(segment)) return true;
    return langModel.scoreLang(segment) > 1;
}

function isEnglishish(segment, langModel) {
    if (!segment || /[äöüßÄÖÜ]/.test(segment)) return false;
    return langModel.scoreLang(segment) < -2;
}

// 'unknown' covers loanword-only dish names ("Donut", "Sushi"): too little
// signal for the language model, but structurally part of the German block.
function classifySegment(segment, langModel) {
    if (isGermanish(segment, langModel)) return 'de';
    if (isEnglishish(segment, langModel)) return 'en';
    return 'unknown';
}

// Splits at top-level separators, ignoring separators inside parentheses.
function splitTopLevelBy(text, chars) {
    const parts = [];
    let current = '';
    let depth = 0;
    for (const ch of text) {
        if (ch === '(') { depth++; current += ch; }
        else if (ch === ')') { depth--; current += ch; }
        else if (depth === 0 && chars.includes(ch)) {
            const trimmed = current.trim();
            if (trimmed) parts.push(trimmed);
            current = '';
        } else current += ch;
    }
    const trimmed = current.trim();
    if (trimmed) parts.push(trimmed);
    return parts;
}

function collectAnchors(text) {
    const anchors = [];
    ALLERGEN_RE.lastIndex = 0;
    let match;
    while ((match = ALLERGEN_RE.exec(text)) !== null) {
        anchors.push({ code: match[1].replace(/\s/g, ''), start: match.index, end: match.index + match[0].length });
    }
    return anchors;
}

function collectSegments(text) {
    const segments = [];
    let cursor = 0;
    for (const anchor of collectAnchors(text)) {
        const segment = text.slice(cursor, anchor.start).trim();
        if (segment) segments.push({ text: segment, code: anchor.code, start: cursor });
        cursor = anchor.end;
    }
    const tail = text.slice(cursor).trim();
    if (tail) segments.push({ text: tail, code: '', start: cursor });
    return segments;
}

// Fragments like "m. Schnittlauchdip" or "mit Sauerrahm, Gebäck" continue the
// dish before them — the source anchors them separately, the translation does not.
function mergeAddenda(courses) {
    const merged = [];
    for (const course of courses) {
        if (merged.length > 0 && ADDENDUM_RE.test(course.text)) {
            const previous = merged[merged.length - 1];
            // The addendum carries its own anchor ("mit Spiralen (AC)"). The
            // code of the dish it continues stays with that dish in the text,
            // otherwise it is lost when the addendum's code takes over.
            if (previous.code && course.code && previous.code !== course.code) {
                previous.text += ` (${previous.code})`;
            }
            previous.text += ' ' + course.text;
            previous.code = course.code;
            if (course.enInline) previous.enInline = (previous.enInline ? previous.enInline + ' ' : '') + course.enInline;
        } else {
            merged.push({ ...course });
        }
    }
    return merged;
}

function withCode(text, code) {
    return code ? `${text} (${code})` : text;
}

// Boundary splits cut on word joins, so a phrase can keep a trailing comma
// ("herb sour cream,"). Trim it before the fragment becomes output text.
function stripTrailingPunctuation(text) {
    return text.replace(/[\s,]+$/, '');
}

function bulletList(parts) {
    return parts.length > 0 ? '• ' + parts.join('\n• ') : '';
}

function normalizeKey(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[^a-z0-9äöüß ]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

// A product name that ends the German block ("Balisto") shows up verbatim at
// the end of the English block, and the dish before it may contain commas
// ("couscous with cranberries, pistachios and ..."). Aligning on that name
// recovers the split when a plain comma split would cut the dish apart.
function alignByCourseText(englishBlock, targets) {
    if (targets.length !== 2) return null;
    const key = normalizeKey(targets[1].text);
    if (!key) return null;
    const index = englishBlock.toLowerCase().lastIndexOf(key);
    if (index <= 0) return null;
    const prefix = englishBlock.slice(0, index).replace(/[\s,]+$/, '').trim();
    const suffix = englishBlock.slice(index).trim();
    if (!prefix || !suffix) return null;
    return [prefix, suffix];
}

function distributeEnglish(englishBlock, targets, smallPortionCourseIndex) {
    const count = targets.length;
    const anchors = collectAnchors(englishBlock);
    if (anchors.length > 0) {
        const parts = [];
        let cursor = 0;
        for (const anchor of anchors) {
            parts.push(englishBlock.slice(cursor, anchor.start).trim());
            cursor = anchor.end;
        }
        const tail = englishBlock.slice(cursor).trim();
        if (tail) parts.push(tail);
        if (parts.length === count && parts.every(Boolean)) return { parts, trivial: false };
    }

    // A slash-separated English block holds one course per part.
    const slashParts = splitTopLevelBy(englishBlock, '/');
    if (slashParts.length === count) return { parts: slashParts, trivial: count === 1 };

    const phrases = splitTopLevel(englishBlock);
    if (phrases.length === count) return { parts: phrases, trivial: false };

    const aligned = alignByCourseText(englishBlock, targets);
    if (aligned) return { parts: aligned, trivial: false };

    const enIndex = englishBlock.search(SMALL_PORTION_EN_RE);
    if (count === 2 && enIndex > 0 && smallPortionCourseIndex > 0) {
        return { parts: [englishBlock.slice(0, enIndex).trim(), englishBlock.slice(enIndex).trim()], trivial: false };
    }

    return null;
}

// Inline translations show up in the trailing block again in malformed source
// rows — drop the inline bullet in that case instead of printing it twice.
function dropDuplicates(inlinePieces, englishBlock) {
    const blockKey = englishBlock.toLowerCase().replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ');
    return inlinePieces.filter(piece => {
        const key = piece.toLowerCase().replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
        return !key || !blockKey.includes(key);
    });
}

function buildResult(scored, normalizedText, langModel) {
    const result = scoreSplit({ courses: scored, notes: [], raw: normalizedText, langModel });
    return {
        courses: scored,
        de: bulletList(scored.map(c => c.de)),
        en: bulletList(scored.map(c => c.en)),
        raw: '• ' + normalizedText,
        label: result.label,
        confidence: result.confidence,
        subScores: result.subScores
    };
}

function attachInline(courses, text, index) {
    const target = index === undefined ? courses.length - 1 : index;
    const course = courses[target];
    if (!course) return;
    course.enInline = course.enInline ? course.enInline + ' ' + text : text;
}

// True when any part of the segment reads German (an English-only segment
// before it is an inline translation, not the trailing block).
function containsGerman(segment, langModel) {
    for (const part of splitTopLevelBy(segment.text, '/')) {
        const phrases = splitTopLevelBy(part, ',');
        if (phrases.some(p => classifySegment(p, langModel) !== 'en')) return true;
    }
    return false;
}

// A mixed segment ("vegetable cream soup Spinatlasagne") hides an inline
// translation at its language boundary: the English prefix translates the
// previous course, the German remainder opens the next one. resolveBoundary()
// needs the German tail to score German on its own — a bare dish name
// ("Spinatlasagne") often does not — so the caller can pass the following
// segment's text as scoring context for the relaxed pass. The relaxed pass
// never splits from a single-word English prefix and rejects remainders that
// read English on their own, so a pure English segment followed by a German
// one ("beef soup" + "mit Tomatensauce ...") stays untouched.
function resolveInlineBoundary(text, langModel, contextText) {
    // A remainder starting with a parenthesis is ingredient detail that
    // belongs to the dish before the boundary, not the next course.
    const strict = resolveBoundary(text, langModel);
    if (strict.deCut && strict.enPart && strict.enPart !== text && !/^\(/.test(strict.deCut)) return strict;

    if (!contextText || !isGermanish(contextText, langModel)) return null;
    if (isEnglishish(text, langModel) && !mixedWithNeutralTail(text, langModel)) return null;

    const words = text.trim().split(/\s+/);
    let bestK = -1;
    let maxScore = -Infinity;
    for (let k = 2; k < words.length; k++) {
        const leftText = words.slice(0, k).join(' ');
        const rightText = words.slice(k).join(' ');
        const leftScore = langModel.scoreLang(leftText);
        const rightScore = langModel.scoreLang(rightText);
        const contextScore = langModel.scoreLang(rightText + ' ' + contextText);
        if (leftScore < -1 && rightScore > -2 && contextScore > 0 && !/^\(/.test(rightText)) {
            const boundaryScore = -leftScore + contextScore;
            if (boundaryScore > maxScore) { maxScore = boundaryScore; bestK = k; }
        }
    }
    if (bestK !== -1) {
        return { enPart: words.slice(0, bestK).join(' '), deCut: words.slice(bestK).join(' ') };
    }
    return null;
}

// True when the segment ends in a word that is neither clearly English nor
// clearly German ("Spinatlasagne") — the signature of a mixed segment whose
// language model scores alone are too weak for a strict boundary.
function mixedWithNeutralTail(text, langModel) {
    const words = text.trim().split(/\s+/);
    if (words.length < 2) return false;
    return langModel.scoreLang(words[words.length - 1]) >= -2;
}

// A German segment can hold two dishes behind one allergen anchor
// ("Zucchini Zitronencremesuppe, Süsskartkoffel Brokkolicurry (AFN)"): the
// translation block then has one part more than there are anchored segments.
// Last-resort variant: every comma phrase of a course becomes its own course,
// and the allergen code stays with the phrase it follows in the source. Only
// read over a purely English translation block: a German word glued to it
// ("Melone, vegetable soup ... / ... / melon") makes the part count unreliable,
// and the comma then lists ingredients ("Salat mit Hühnerfleisch, Croutons").
function splitCommaCourses(merged, englishBlock, langModel) {
    if (merged.some(c => c.enInline)) return null;
    if (!splitTopLevel(englishBlock).every(p => classifySegment(p, langModel) !== 'de')) return null;
    const split = [];
    for (const course of merged) {
        const phrases = splitTopLevelBy(course.text, ',');
        phrases.forEach((text, i) => {
            // A code folded into the text by mergeAddenda() stays with its phrase.
            const folded = text.match(/\(([A-Z]{1,10}(?:,\s*[A-Z]{1,10})*)\)/);
            const isLast = i === phrases.length - 1;
            split.push({ text, code: isLast ? course.code : (folded ? folded[1] : ''), enInline: '' });
        });
    }
    return split.length > merged.length ? split : null;
}

// Reads the German-block/English-block menu shape. Returns null when the text
// is not that shape (slash format, single course, no readable structure) so the
// caller can fall back to the regular pipeline.
export function splitBlockFormat(normalizedText, langModel) {
    if (!normalizedText) return null;

    const segments = collectSegments(normalizedText);
    if (segments.length < 2) return null;

    const courses = [];
    let englishBlock = '';

    for (let i = 0; i < segments.length; i++) {
        const segment = segments[i];
        const text = segment.text.replace(/^\s*\/\s*/, '');

        const slashParts = splitTopLevelBy(text, '/');
        // A slash run DE / EN / DE is the classic slash format (German dish,
        // its translation, next German dish), even when shorter runs are
        // handled as mixed segments below. Leave such rows to the regular
        // pipeline instead of reading the trailing EN as a block translation.
        if (slashParts.length > 2) {
            const kinds = slashParts.map(p => classifySegment(p, langModel));
            const classicSlashRun = kinds.some((kind, j) =>
                kind === 'de' && kinds[j + 1] === 'en' && kinds[j + 2] === 'de');
            if (classicSlashRun) return null;
        }
        if (slashParts.length === 2) {
            const [left, right] = slashParts;
            const leftKind = classifySegment(left, langModel);
            const rightKind = classifySegment(right, langModel);
            if (leftKind === 'de' && rightKind === 'en') return null;
            if (leftKind === 'en' && rightKind === 'de' && courses.length) {
                attachInline(courses, left);
                // The right side can itself be mixed ("EN-tail DE-next"): its
                // English prefix translates the new German course, the rest
                // ("Kartoffel -Gemüsegulasch") opens that course.
                const boundary = resolveBoundary(right, langModel);
                if (boundary.deCut && boundary.enPart && boundary.enPart !== right) {
                    courses.push({ text: boundary.deCut, code: segment.code, enInline: stripTrailingPunctuation(boundary.enPart) });
                } else {
                    courses.push({ text: right, code: segment.code, enInline: '' });
                }
                continue;
            }
            // "DE1 / EN1 DE2 (code)": the left course's inline translation is
            // followed on the right side by the next German course — the whole
            // right half is not English, so this is not the classic slash format.
            if (leftKind !== 'en') {
                const boundary = resolveBoundary(right, langModel);
                if (boundary.deCut && boundary.enPart && boundary.enPart !== right) {
                    courses.push({ text: left, code: '', enInline: stripTrailingPunctuation(boundary.enPart) });
                    courses.push({ text: boundary.deCut, code: segment.code, enInline: '' });
                    continue;
                }
            }
            return null;
        }

        const phrases = splitTopLevelBy(text, ',');
        const kinds = phrases.map(p => classifySegment(p, langModel));
        const enIndexes = kinds.map((k, j) => (k === 'en' ? j : -1)).filter(j => j >= 0);
        // The last segment can only be the trailing translation block, never an
        // inline translation of the previous course.
        const isLastSegment = i === segments.length - 1;

        if (enIndexes.length === 1 && !isLastSegment) {
            const k = enIndexes[0];
            const before = phrases.slice(0, k).join(', ');
            const after = phrases.slice(k + 1).join(', ');
            const afterIsEnglish = after && classifySegment(after, langModel) === 'en';

            if (k === 0 && after && !afterIsEnglish && courses.length) {
                attachInline(courses, phrases[0]);
                courses.push({ text: after, code: segment.code, enInline: '' });
                continue;
            }
            if (k > 0 && before && !afterIsEnglish) {
                courses.push({ text: before, code: '', enInline: phrases[k] });
                if (after) courses.push({ text: after, code: segment.code, enInline: '' });
                continue;
            }
        }

        const kind = classifySegment(text, langModel);
        if (kind === 'en' && isLastSegment) {
            englishBlock = text;
            break;
        }
        if (kind === 'en' && courses.length) {
            // An English-looking segment before the trailing block is the
            // translation of the course whose allergen code it repeats (the
            // source repeats that code in the translation); otherwise it is a
            // German-side product name ("Balisto") and stays a German course.
            const matchIndex = courses.findIndex(c => c.code && c.code === segment.code);
            if (matchIndex >= 0) {
                attachInline(courses, text, matchIndex);
                continue;
            }
            const germanLater = segments.slice(i + 1).some(s => containsGerman(s, langModel));
            if (germanLater) {
                // A mixed segment carries an inline translation at its language
                // boundary; split it before falling back to the whole-segment
                // inline attach.
                const nextText = segments[i + 1] ? segments[i + 1].text : '';
                const boundary = resolveInlineBoundary(text, langModel, nextText);
                if (boundary && boundary.deCut && boundary.enPart) {
                    attachInline(courses, stripTrailingPunctuation(boundary.enPart));
                    courses.push({ text: boundary.deCut, code: segment.code, enInline: '' });
                    continue;
                }
                if (!segment.code) {
                    attachInline(courses, text);
                    continue;
                }
            }
        }

        courses.push({ text, code: segment.code, enInline: '' });
    }

    const merged = mergeAddenda(courses);
    const commaSplit = englishBlock ? splitCommaCourses(merged, englishBlock, langModel) : null;
    if (merged.length < 2 && !commaSplit) return null;

    if (!englishBlock) {
        if (!merged.some(c => c.enInline)) return null;
        const scored = merged.map(course => ({
            de: withCode(course.text, course.code),
            en: withCode(course.enInline || course.text, course.code),
            allergen: course.code,
            mono: !course.enInline,
            anchored: !!course.code
        }));
        return buildResult(scored, normalizedText, langModel);
    }

    // Merging addenda is usually right ("m. Schnittlauchdip"), but it must not
    // swallow a real course ("mit Tomatensauce, Beeren Nusskuchen"). The
    // translation block arbitrates: prefer the variant whose distribution
    // matches the English fragments structurally; a trivial distribution
    // (one target swallowing the whole block) only wins when no variant can
    // distribute the block properly.
    // A single merged course has no structure to distribute over; only the
    // comma variant can read it, otherwise the regular pipeline takes over.
    const variants = merged.length >= 2 ? [merged] : [];
    if (merged.length >= 2 && merged.length !== courses.length) variants.push(courses.map(c => ({ ...c })));
    if (commaSplit) variants.push(commaSplit);

    let chosen = null;
    for (const variant of variants) {
        const hasInline = variant.some(c => c.enInline);
        const targets = hasInline ? variant.filter(c => !c.enInline) : variant;
        if (targets.length === 0) continue;
        const portionIndex = variant.findIndex(c => SMALL_PORTION_DE_RE.test(c.text));
        const distributed = distributeEnglish(englishBlock, targets, portionIndex);
        if (!distributed) continue;
        if (!chosen || (chosen.trivial && !distributed.trivial)) {
            targets.forEach((course, i) => { course.en = distributed.parts[i]; });
            chosen = { variant, trivial: distributed.trivial };
        }
        if (!chosen.trivial) break;
    }
    if (chosen) {
        const scored = chosen.variant.map(course => {
            const english = course.en || course.enInline;
            return {
                de: withCode(course.text, course.code),
                en: withCode(english || course.text, course.code),
                allergen: course.code,
                mono: !english,
                anchored: !!course.code
            };
        });
        return buildResult(scored, normalizedText, langModel);
    }

    if (merged.length < 2) return null;

    // Graceful tier: German side stays per course, every English piece stays in order.
    const inlinePieces = dropDuplicates(
        merged.filter(c => c.enInline).map(c => withCode(c.enInline, c.code)),
        englishBlock
    );
    const pieces = [...inlinePieces, englishBlock.replace(/\s+/g, ' ').trim()];
    return unresolvedSplit({
        de: bulletList(merged.map(c => withCode(c.text, c.code))),
        en: bulletList(pieces),
        raw: '• ' + normalizedText,
    });
}
