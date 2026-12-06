import {replaySqlite} from './postgres-replay.mjs';
try {
  console.log(JSON.stringify(await replaySqlite('historical')));
} catch {
  console.error('Import stopped. Reconcile and replay committed batches after investigation.');
  process.exitCode=1;
}
