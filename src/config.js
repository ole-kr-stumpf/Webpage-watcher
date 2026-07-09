import 'dotenv/config';

function bool(value, fallback = false) {
  if (value === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

export const config = {
  // What we watch
  url: process.env.WATCH_URL || 'https://www.fotballfesten.no/frognerstadion',
  // The anchor text that, while present, means tickets are NOT out yet.
  // When this text disappears or changes, we assume tickets were released.
  targetText: process.env.TARGET_TEXT || 'Billetter kommer snart',

  // How often to check. Default: every minute.
  cronSchedule: process.env.CRON_SCHEDULE || '* * * * *',

  // HTTP server
  port: Number(process.env.PORT || 3000),

  // Fetching
  requestTimeoutMs: Number(process.env.REQUEST_TIMEOUT_MS || 20000),
  userAgent:
    process.env.USER_AGENT ||
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',

  // Where we persist state so a restart doesn't re-alert / lose the baseline.
  stateFile: process.env.STATE_FILE || 'state.json',

  // After an alert fires, keep re-alerting every check until reset? Default no.
  // (Useful if you might miss the first ring. Off by default to avoid spam.)
  repeatAlert: bool(process.env.REPEAT_ALERT, false),

  // Notifier selection: ntfy | webhook | command | assistant-relay | log
  // Default is ntfy: install the free ntfy Android app, subscribe to the topic
  // below, and you get a loud push (sound + vibrate) with zero other setup.
  notifier: (process.env.NOTIFIER || 'ntfy').toLowerCase(),

  // The Google account whose Android device should ring (documentation/context).
  googleAccount: process.env.GOOGLE_ACCOUNT || 'ole.kr.stumpf@gmail.com',

  // --- Notifier backend settings ---

  // ntfy.sh (or self-hosted ntfy) push
  ntfy: {
    server: process.env.NTFY_SERVER || 'https://ntfy.sh',
    // Pre-generated private topic so it works out of the box. Subscribe to
    // exactly this topic in the ntfy app. Override with NTFY_TOPIC if you like.
    topic: process.env.NTFY_TOPIC || 'fotballfesten-otgxgslhrrq56ii',
    priority: process.env.NTFY_PRIORITY || 'max',
  },

  // Generic webhook (IFTTT / Home Assistant / Zapier / your own endpoint)
  webhook: {
    url: process.env.WEBHOOK_URL || '',
    method: (process.env.WEBHOOK_METHOD || 'POST').toUpperCase(),
  },

  // Shell command to run on alert (wire this to anything, e.g. a Find My Device script)
  command: process.env.ALERT_COMMAND || '',

  // Assistant Relay (https://github.com/greghesp/assistant-relay) — the closest
  // "Google feature": it sends a command to Google Assistant which then rings
  // your phone. Send it the "find my phone" command.
  assistantRelay: {
    url: process.env.ASSISTANT_RELAY_URL || 'http://localhost:3000',
    user: process.env.ASSISTANT_RELAY_USER || '',
    command: process.env.ASSISTANT_RELAY_COMMAND || 'find my phone',
  },
};

export default config;
