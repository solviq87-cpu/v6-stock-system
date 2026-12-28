// Observe only the genuine service's published counters. No monkey-patching,
// signal generation, network hooks, credentials or changes to the source tree.
'use strict';
if (require('node:worker_threads').isMainThread && process.env.LOCAL_QUEUE_LOG) {
  const fs = require('node:fs'), path = require('node:path');
  const target = process.env.LOCAL_QUEUE_LOG;
  const workspace = path.resolve('src/server/research-workspace-job.js');
  const budget = path.resolve('src/server/worker-admission-budget.js');
  let previous, last = 0;
  setInterval(() => {
    const jobs = require.cache[workspace]?.exports;
    const admission = require.cache[budget]?.exports;
    if (!jobs?.waitingReads || !admission?.stats) return;
    const status = admission.stats();
    const row = {
      waitingReads: jobs.waitingReads(),
      workspace: status.jobs.find(item => item.type === 'research-workspace')?.active,
      background: status.background.active,
      risk: status.risk.active
    };
    const state = JSON.stringify(row);
    const at = Date.now();
    if (previous === state && at - last < 30000) return;
    fs.appendFileSync(target, JSON.stringify({at, ...row}) + '\n', {mode:0o600});
    previous = state;
    last = at;
  }, 50).unref();
}
