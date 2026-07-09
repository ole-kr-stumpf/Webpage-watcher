// One-off check from the command line: `npm run check`
import { loadState, runCheck } from './checker.js';
import notify from './notifier.js';

const state = await loadState();
const result = await runCheck(state, notify);
console.log(JSON.stringify(result, (k, v) => (k === 'state' ? undefined : v), 2));
if (result.baseline) console.log('Baseline established.');
else if (result.changed) console.log('CHANGE DETECTED.');
else if (!result.ok) console.log('Fetch failed:', result.error);
else console.log('No change.');
