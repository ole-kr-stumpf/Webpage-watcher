import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as cheerio from 'cheerio';
import config from './config.js';

/** Collapse whitespace and trim so text matching is robust to formatting. */
function normalize(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

/**
 * Fetch the page HTML. Uses global fetch (Node >=18) with a browser-like
 * User-Agent and an abort timeout. Throws on non-2xx so callers can treat a
 * failed fetch differently from a real content change (we never alert on a
 * fetch error — only on a confirmed change).
 */
export async function fetchHtml() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  try {
    const res = await fetch(config.url, {
      headers: {
        'User-Agent': config.userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'nb-NO,nb;q=0.9,en;q=0.8',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Inspect HTML for the target anchor text.
 * Returns { present, matchHtml, matchCount }.
 * We look at <a> first (the task specifies an anchor tag) and fall back to
 * buttons, in case the "coming soon" label is a button.
 */
export function inspectHtml(html) {
  const $ = cheerio.load(html);
  const wanted = normalize(config.targetText).toLowerCase();

  const matches = [];
  $('a, button').each((_, el) => {
    const text = normalize($(el).text()).toLowerCase();
    if (text === wanted || text.includes(wanted)) {
      matches.push($.html(el));
    }
  });

  return {
    present: matches.length > 0,
    matchCount: matches.length,
    matchHtml: matches[0] || null,
  };
}

/** Hash of the first match (or 'absent') to detect subtle changes. */
function snapshotHash(inspection) {
  const basis = inspection.present ? normalize(inspection.matchHtml) : 'absent';
  return createHash('sha256').update(basis).digest('hex').slice(0, 16);
}

const DEFAULT_STATE = {
  initialized: false,
  targetPresent: null,
  lastHash: null,
  alerted: false,
  alertedAt: null,
  lastCheckAt: null,
  lastOkAt: null,
  lastError: null,
  consecutiveErrors: 0,
  checks: 0,
};

export async function loadState() {
  try {
    const raw = await readFile(config.stateFile, 'utf8');
    return { ...DEFAULT_STATE, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export async function saveState(state) {
  await writeFile(config.stateFile, JSON.stringify(state, null, 2));
}

/**
 * Run one check. Mutates and persists state. If a change is detected and we
 * have not already alerted (or repeatAlert is on), calls onAlert(detail).
 * Returns a result summary for logging / HTTP status.
 */
export async function runCheck(state, onAlert) {
  const now = new Date().toISOString();
  state.checks += 1;
  state.lastCheckAt = now;

  let html;
  try {
    html = await fetchHtml();
  } catch (err) {
    state.lastError = err.message;
    state.consecutiveErrors += 1;
    await saveState(state);
    return { ok: false, error: err.message, changed: false, state };
  }

  state.lastError = null;
  state.consecutiveErrors = 0;
  state.lastOkAt = now;

  const inspection = inspectHtml(html);
  const hash = snapshotHash(inspection);

  // First successful run establishes the baseline.
  if (!state.initialized) {
    state.initialized = true;
    state.targetPresent = inspection.present;
    state.lastHash = hash;
    await saveState(state);
    return {
      ok: true,
      changed: false,
      baseline: true,
      present: inspection.present,
      state,
    };
  }

  // Change = the "coming soon" marker was present before and is now gone,
  // OR its content changed (hash differs while it flips presence).
  const disappeared = state.targetPresent === true && inspection.present === false;
  const contentChanged = inspection.present && hash !== state.lastHash;
  const changed = disappeared || contentChanged;

  const shouldAlert = changed && (!state.alerted || config.repeatAlert);

  // Keep baseline current.
  const previouslyPresent = state.targetPresent;
  state.targetPresent = inspection.present;
  state.lastHash = hash;

  if (shouldAlert) {
    const detail = {
      url: config.url,
      targetText: config.targetText,
      previouslyPresent,
      nowPresent: inspection.present,
      reason: disappeared ? 'target-removed' : 'target-content-changed',
      matchHtml: inspection.matchHtml,
      detectedAt: now,
    };
    try {
      await onAlert(detail);
      state.alerted = true;
      state.alertedAt = now;
    } catch (err) {
      // Don't mark as alerted if notification failed — retry next check.
      state.lastError = `alert failed: ${err.message}`;
    }
    await saveState(state);
    return { ok: true, changed: true, alerted: state.alerted, detail, state };
  }

  await saveState(state);
  return { ok: true, changed, alerted: false, present: inspection.present, state };
}
