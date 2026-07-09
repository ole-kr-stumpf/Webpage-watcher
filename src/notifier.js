import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import config from './config.js';

const execAsync = promisify(exec);

const TITLE = 'Fotballfesten: tickets may be out!';

function messageFrom(detail) {
  return (
    `The "${detail?.targetText || config.targetText}" marker changed on ` +
    `${detail?.url || config.url} (${detail?.reason || 'change detected'}). ` +
    `Tickets for Frognerstadion may be on sale — check now!`
  );
}

// --- Backends -------------------------------------------------------------

async function notifyLog(detail) {
  console.log('\n==================== ALERT ====================');
  console.log(TITLE);
  console.log(messageFrom(detail));
  console.log('Detail:', JSON.stringify(detail, null, 2));
  if (config.notifier === 'log') {
    console.log('NOTIFIER=log only prints — it does not reach your phone.');
    console.log('Set NOTIFIER=ntfy (default) to get a push on Android.');
  }
  console.log('===============================================\n');
}

async function notifyNtfy(detail) {
  if (!config.ntfy.topic) throw new Error('NTFY_TOPIC is not set');
  const res = await fetch(`${config.ntfy.server}/${config.ntfy.topic}`, {
    method: 'POST',
    headers: {
      Title: TITLE,
      Priority: config.ntfy.priority, // "max" => loud/vibrate on Android
      Tags: 'soccer,bell',
    },
    body: messageFrom(detail),
  });
  if (!res.ok) throw new Error(`ntfy HTTP ${res.status}`);
}

async function notifyWebhook(detail) {
  if (!config.webhook.url) throw new Error('WEBHOOK_URL is not set');
  const res = await fetch(config.webhook.url, {
    method: config.webhook.method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: TITLE, message: messageFrom(detail), detail }),
  });
  if (!res.ok) throw new Error(`webhook HTTP ${res.status}`);
}

async function notifyCommand(detail) {
  if (!config.command) throw new Error('ALERT_COMMAND is not set');
  const env = {
    ...process.env,
    ALERT_TITLE: TITLE,
    ALERT_MESSAGE: messageFrom(detail),
    ALERT_URL: detail?.url || config.url,
    ALERT_REASON: detail?.reason || '',
  };
  const { stdout, stderr } = await execAsync(config.command, { env, timeout: 30000 });
  if (stdout?.trim()) console.log('[command stdout]', stdout.trim());
  if (stderr?.trim()) console.log('[command stderr]', stderr.trim());
}

// The closest true "Google feature": hand a command to Google Assistant via
// a self-hosted Assistant Relay, which rings the phone ("find my phone").
async function notifyAssistantRelay(detail) {
  if (!config.assistantRelay.user) throw new Error('ASSISTANT_RELAY_USER is not set');
  const res = await fetch(`${config.assistantRelay.url}/assistant`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      command: config.assistantRelay.command,
      user: config.assistantRelay.user,
      broadcast: false,
      converse: false,
    }),
  });
  if (!res.ok) throw new Error(`assistant-relay HTTP ${res.status}`);
  // Also log so it's visible in server output.
  console.log(`[assistant-relay] sent "${config.assistantRelay.command}" as ${config.assistantRelay.user}`);
}

const BACKENDS = {
  log: notifyLog,
  ntfy: notifyNtfy,
  webhook: notifyWebhook,
  command: notifyCommand,
  'assistant-relay': notifyAssistantRelay,
};

/**
 * Fire the configured notification. Always logs, then runs the selected
 * backend (unless it *is* log). Throws if the backend fails so the checker
 * can retry on the next cycle.
 */
export async function notify(detail) {
  const backend = BACKENDS[config.notifier];
  if (!backend) {
    throw new Error(
      `Unknown NOTIFIER "${config.notifier}". Use one of: ${Object.keys(BACKENDS).join(', ')}`,
    );
  }
  if (config.notifier !== 'log') {
    await notifyLog(detail); // always leave a paper trail
  }
  await backend(detail);
}

export default notify;
