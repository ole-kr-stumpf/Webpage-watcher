// Fire a test alert from the command line: `npm run test-alert`
import config from './config.js';
import notify from './notifier.js';

try {
  await notify({
    url: config.url,
    targetText: config.targetText,
    reason: 'manual-test',
    detectedAt: new Date().toISOString(),
  });
  console.log(`Test alert sent via notifier "${config.notifier}".`);
} catch (err) {
  console.error(`Test alert FAILED via notifier "${config.notifier}":`, err.message);
  process.exit(1);
}
