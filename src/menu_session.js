// @ts-check
/**
 * menu_session.js — owns "state changed ⇒ UI updated".
 *
 * Before this module, a dozen call sites hand-sequenced
 * "mutate state → write cache → renderVisibleWeeks → updateNextWeekBadge →
 * updateAlarmBell". Each operation below encapsulates one such sequence so the
 * callers no longer know the order.
 *
 * The render/notify functions and the toast/refresh helpers are INJECTED at
 * boot (see index.js) rather than imported: importing ui_helpers.js or
 * actions.js here would close a cycle (actions → menu_session → ui_helpers →
 * actions) and that is exactly the class of bug that once broke the webpack
 * bundle. menu_session.js therefore imports only leaves: state.js and
 * constants.js.
 */

import {
    allWeeks, setAllWeeks, setCurrentWeekNumber, setCurrentYear,
    setHighlightTags, userFlags, highlightTags,
} from './state.js';
import { LS } from './constants.js';

/**
 * @typedef {Object} MenuSessionDeps
 * @property {Function} render  redraw the visible weeks
 * @property {Function} badge   refresh the next-week badge
 * @property {Function} bell    refresh the alarm bell
 * @property {Function} toast   show a toast
 * @property {Function} refreshFlags  re-check flagged items
 * @property {Function} t       translate a key
 */

/** @type {MenuSessionDeps} */
let deps = {
    render() {},
    badge() {},
    bell() {},
    toast() {},
    refreshFlags() {},
    t: (k) => k,
};

/**
 * Wire the UI/notify side effects. Called once from index.js at boot.
 * @param {Partial<MenuSessionDeps>} d
 */
export function initMenuSession(d) {
    deps = { ...deps, ...d };
}

/**
 * The re-render tail: redraw the visible weeks, then optionally the next-week
 * badge and the alarm bell. Every state change goes through here.
 * @param {Object} [opts]
 * @param {boolean} [opts.badge]
 * @param {boolean} [opts.bell]
 */
export function publish({ badge = false, bell = false } = {}) {
    deps.render();
    if (badge) deps.badge();
    if (bell) deps.bell();
}

/** Refresh only the alarm bell (no re-render). */
export function refreshBell() { deps.bell(); }

/** Refresh only the next-week badge (no re-render). */
export function refreshBadge() { deps.badge(); }

/** Persist the menu cache (allWeeks) to localStorage. */
export function saveMenuCache() {
    try {
        localStorage.setItem(LS.MENU_CACHE, JSON.stringify(allWeeks));
        localStorage.setItem(LS.MENU_CACHE_TS, new Date().toISOString());
    } catch (e) {
        console.warn('Failed to cache menu data:', e);
    }
}

/** Persist the user's flagged item ids. */
export function saveFlags() {
    localStorage.setItem(LS.FLAGS, JSON.stringify([...userFlags]));
}

/** Persist the highlight tags and refresh (re-render + badge). */
export function saveHighlightTags() {
    localStorage.setItem(LS.HIGHLIGHT_TAGS, JSON.stringify(highlightTags));
    publish({ badge: true });
}

/**
 * Apply freshly loaded menu state, optionally cache it, then refresh.
 * `after` runs between the state write and the re-render (e.g. updateAuthUI,
 * updateLastUpdatedTime) so the existing order is preserved exactly.
 * @param {Object} opts
 * @param {any[]} opts.allWeeks
 * @param {number} [opts.week]
 * @param {number} [opts.year]
 * @param {boolean} [opts.cache]
 * @param {boolean} [opts.badge]
 * @param {boolean} [opts.bell]
 * @param {() => void} [opts.after]
 */
export function loadMenu({ allWeeks: weeks, week, year, cache = false, badge = true, bell = true, after }) {
    setAllWeeks(weeks);
    if (cache) saveMenuCache();
    if (week != null) setCurrentWeekNumber(week);
    if (year != null) setCurrentYear(year);
    if (typeof after === 'function') after();
    publish({ badge, bell });
}

/**
 * Toggle a flagged item: persist the flag, then either refresh the flagged
 * items (added) or just re-render + alarm bell (removed).
 * @param {string} date
 * @param {number} articleId
 * @param {string} name
 * @param {string} [cutoff]
 */
export function setFlag(date, articleId, name, cutoff) {
    const id = `${date}_${articleId}`;
    let flagAdded = false;
    if (userFlags.has(id)) {
        userFlags.delete(id);
        deps.toast(`${deps.t('flagRemoved')} ${name}`, 'success');
    } else {
        userFlags.add(id);
        flagAdded = true;
        deps.toast(`${deps.t('flagActivated')} ${name}`, 'success');
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
            Notification.requestPermission();
        }
    }
    saveFlags();

    if (flagAdded) {
        deps.refreshFlags();
    } else {
        // Order preserved from the original toggleFlag: bell, then re-render.
        deps.bell();
        deps.render();
    }
}

/**
 * Add a highlight tag. Validates the tag, persists and refreshes on success.
 * @param {string} tag
 * @returns {boolean} whether the tag was added
 */
export function addTag(tag) {
    if (!tag) return false;
    tag = tag.trim();
    if (tag.length < 2) {
        deps.toast('Tag muss mindestens 2 Zeichen lang sein.', 'error');
        return false;
    }
    if (tag.length > 20) {
        deps.toast('Tag darf maximal 20 Zeichen lang sein.', 'error');
        return false;
    }
    if (!/^[a-zA-Z0-9äöüÄÖÜß\s\-\.]+$/.test(tag)) {
        deps.toast('Ungültige Zeichen im Tag.', 'error');
        return false;
    }
    if (highlightTags.includes(tag)) return false;
    setHighlightTags([...highlightTags, tag]);
    saveHighlightTags();
    return true;
}

/**
 * Remove a highlight tag, persist and refresh.
 * @param {string} tag
 */
export function removeTag(tag) {
    setHighlightTags(highlightTags.filter((x) => x !== tag));
    saveHighlightTags();
}
