# Fotballfesten ticket watcher

A small Node web server that watches
[fotballfesten.no/frognerstadion](https://www.fotballfesten.no/frognerstadion)
and, **every minute**, checks whether the anchor labelled **"Billetter kommer
snart"** ("Tickets coming soon") has been **removed or changed**. When it
changes — i.e. tickets are likely on sale — it fires an alert that can **ring
your Android phone via Google**.

## How it works

1. A cron job (`* * * * *`) fetches the page HTML each minute.
2. It parses the HTML and looks for an `<a>`/`<button>` whose text is
   `Billetter kommer snart`.
3. The first successful run records a **baseline** (the marker is present).
4. When a later check finds the marker **gone or changed**, it fires the
   configured **notifier** exactly once (a latch prevents repeat spam; set
   `REPEAT_ALERT=true` to keep ringing until you hit `/reset`).
5. Fetch errors are never treated as a change — only a confirmed, successfully
   parsed page can trigger the alert.

State (baseline + alert latch) is persisted to `state.json`, so a restart won't
re-alert or lose its baseline.

## Quick start

```bash
npm install
cp .env.example .env      # already set up for the ntfy Android alert
npm start                 # starts the web server + minute cron
```

Then get the alert on your phone (default, ~1 minute of setup):

1. Install the free **ntfy** app from the Play Store.
2. Tap **+** and subscribe to the topic **`fotballfesten-otgxgslhrrq56ii`**
   (must match `NTFY_TOPIC`).
3. That's it. Run `npm run test-alert` — your phone should buzz. When the
   "Billetter kommer snart" link changes, you'll get a loud push.

> The topic name is your only "password" on the public ntfy.sh server — keep it
> to yourself, or change `NTFY_TOPIC` to your own and self-host ntfy if you want
> it fully private.

Server endpoints:

| Method + path        | What it does                                         |
| -------------------- | ---------------------------------------------------- |
| `GET /`              | Status + current state JSON                          |
| `GET /health`        | `200` healthy / `503` if 5+ consecutive fetch errors |
| `GET|POST /check`    | Force an immediate check now                         |
| `ALL /test-alert`    | Fire a test alert through the configured notifier    |
| `ALL /reset`         | Clear the alert latch and re-establish the baseline  |

CLI helpers (no server needed):

```bash
npm run check         # run one check
npm run test-alert    # fire a test alert
```

## Ringing your Android phone (the "Google feature")

Google's *Find My Device → Play Sound* has **no official public API**, so the
default alert uses **ntfy** — a free app that gives you a loud, sound +
vibrate push on Android with zero Google/OAuth setup. That's all most people
need. If you specifically want Google Assistant to *ring* the phone, use the
`assistant-relay` backend below. Switch backends with `NOTIFIER=`.

### `ntfy` — the default; loud push on Android (recommended)

Install the **ntfy** Android app, subscribe to the pre-set private topic, done:

```env
NOTIFIER=ntfy
NTFY_TOPIC=fotballfesten-otgxgslhrrq56ii   # or your own private topic
NTFY_PRIORITY=max                          # loud + vibrate
```

### `assistant-relay` — closest to the real Google "ring my phone" feature

[Assistant Relay](https://github.com/greghesp/assistant-relay) is a small
self-hosted server you authorize with your Google account
(`ole.kr.stumpf@gmail.com`). This watcher then tells Google Assistant to run
**"find my phone"**, and Google rings the phone — exactly the built-in Google
behaviour.

```env
NOTIFIER=assistant-relay
ASSISTANT_RELAY_URL=http://localhost:3001
ASSISTANT_RELAY_USER=ole
ASSISTANT_RELAY_COMMAND=find my phone
```

> Assistant Relay defaults to port 3000 — if you run both on one machine, give
> the watcher a different `PORT` (e.g. `PORT=3005`).

### `ntfy` — simplest thing that actually reaches your phone

Install the free **ntfy** Android app, subscribe to a private topic, and set:

```env
NOTIFIER=ntfy
NTFY_TOPIC=your-secret-topic-name
NTFY_PRIORITY=max      # loud + vibrate
```

### `webhook` — plug into Home Assistant / IFTTT / Zapier

```env
NOTIFIER=webhook
WEBHOOK_URL=https://your-endpoint.example/hook
```

Sends `POST {title, message, detail}`. Point it at a Home Assistant webhook
that calls `notify.mobile_app_*` with a critical/alarm sound, or an IFTTT
applet.

### `command` — run any shell command

```env
NOTIFIER=command
ALERT_COMMAND=./ring-phone.sh
```

The command receives `ALERT_TITLE`, `ALERT_MESSAGE`, `ALERT_URL`,
`ALERT_REASON` in its environment. Wire it to any Find My Device script,
Termux command, `curl`, etc.

### `log` — prints only (no phone alert)

Good for testing the watch logic without sending anything.

## Configuration

All settings are env vars (see `.env.example`). Key ones:

| Var             | Default                                            | Meaning                          |
| --------------- | -------------------------------------------------- | -------------------------------- |
| `WATCH_URL`     | `https://www.fotballfesten.no/frognerstadion`      | Page to watch                    |
| `TARGET_TEXT`   | `Billetter kommer snart`                           | Text whose removal = tickets out |
| `CRON_SCHEDULE` | `* * * * *`                                        | How often to check               |
| `PORT`          | `3000`                                             | HTTP port                        |
| `NOTIFIER`      | `ntfy`                                             | Alert backend                    |
| `REPEAT_ALERT`  | `false`                                            | Keep ringing until `/reset`      |

## Notes

- The page may be behind bot protection or rendered client-side. This watcher
  fetches raw HTML with a browser-like User-Agent. If the "Billetter kommer
  snart" text only appears after JavaScript runs, render it with a headless
  browser (e.g. Playwright) and adapt `fetchHtml()` in `src/checker.js`.
- To run it 24/7, use a process manager (`pm2`, `systemd`) or a small
  always-on host so it keeps checking every minute.
```
