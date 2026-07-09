import express from 'express';
import cron from 'node-cron';
import config from './config.js';
import { loadState, runCheck, saveState } from './checker.js';
import notify from './notifier.js';

const app = express();

// Shared, in-memory state (also persisted to disk by the checker).
let state = await loadState();
let running = false; // guard against overlapping checks

async function check(trigger = 'cron') {
  if (running) {
    console.log(`[${new Date().toISOString()}] skip (${trigger}): previous check still running`);
    return { skipped: true };
  }
  running = true;
  try {
    const result = await runCheck(state, notify);
    state = result.state;
    const ts = new Date().toISOString();
    if (!result.ok) {
      console.log(`[${ts}] check (${trigger}) FAILED: ${result.error}`);
    } else if (result.baseline) {
      console.log(`[${ts}] baseline established: target present = ${result.present}`);
    } else if (result.changed) {
      console.log(`[${ts}] CHANGE DETECTED — alerted=${result.alerted}`);
    } else {
      console.log(`[${ts}] no change (target present = ${result.present})`);
    }
    return result;
  } finally {
    running = false;
  }
}

// --- HTTP endpoints -------------------------------------------------------

app.get('/', (_req, res) => {
  res.json({
    service: 'fotballfesten-ticket-watcher',
    watching: config.url,
    targetText: config.targetText,
    schedule: config.cronSchedule,
    notifier: config.notifier,
    googleAccount: config.googleAccount,
    state,
  });
});

app.get('/health', (_req, res) => {
  const healthy = state.consecutiveErrors < 5;
  res.status(healthy ? 200 : 503).json({
    healthy,
    consecutiveErrors: state.consecutiveErrors,
    lastOkAt: state.lastOkAt,
    lastError: state.lastError,
  });
});

// Force an immediate check.
app.post('/check', async (_req, res) => {
  const result = await check('manual');
  res.json(result);
});
app.get('/check', async (_req, res) => {
  const result = await check('manual');
  res.json(result);
});

// Fire a test alert without waiting for a real change.
app.all('/test-alert', async (_req, res) => {
  try {
    await notify({
      url: config.url,
      targetText: config.targetText,
      reason: 'manual-test',
      detectedAt: new Date().toISOString(),
    });
    res.json({ ok: true, notifier: config.notifier });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Reset the alert latch / baseline so it can trigger again.
app.all('/reset', async (_req, res) => {
  state.alerted = false;
  state.alertedAt = null;
  state.initialized = false; // re-establish baseline on next check
  await saveState(state);
  res.json({ ok: true, state });
});

// --- Boot -----------------------------------------------------------------

app.listen(config.port, () => {
  console.log(`Ticket watcher listening on http://localhost:${config.port}`);
  console.log(`Watching: ${config.url}`);
  console.log(`Target text: "${config.targetText}"`);
  console.log(`Schedule: ${config.cronSchedule}`);
  console.log(`Notifier: ${config.notifier} (Google account: ${config.googleAccount})`);
});

if (!cron.validate(config.cronSchedule)) {
  console.error(`Invalid CRON_SCHEDULE "${config.cronSchedule}" — falling back to every minute.`);
}
const schedule = cron.validate(config.cronSchedule) ? config.cronSchedule : '* * * * *';
cron.schedule(schedule, () => {
  check('cron').catch((err) => console.error('check error:', err));
});

// Run one check immediately on startup so we don't wait a full minute.
check('startup').catch((err) => console.error('startup check error:', err));
