'use strict';
// A cold taskbook read scans archives and replays the full learning history.
// Share the normal research admission budget. No request, token or role ever
// crosses the worker boundary.
const {isMainThread, Worker, workerData, parentPort} = require('node:worker_threads');
const budget = require('./worker-admission-budget');

if (!isMainThread && require.main === module) {
  const {buildClosure} = require('../core/total-taskbook-closure-runtime.cjs');
  parentPort.postMessage(buildClosure(workerData.root,{today:workerData.today}));
}

const pending = new Map();
function readTaskbook(key, root, today) {
  if (pending.has(key)) return pending.get(key);
  const lease = budget.tryAcquire('research-workspace');
  if (!lease) return Promise.reject(new Error('research capacity unavailable'));
  const job = new Promise((resolve,reject) => {
    let finished = false;
    const finish = async (result, reason) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      await lease.stop(reason);
      if (result) resolve(result);
      else reject(new Error('taskbook unavailable'));
    };
    const timer = setTimeout(()=>finish(null,'timeout'),60000);
    try {
      const child = lease.watch(new Worker(__filename,lease.options({root,today})));
      child.once('message', result=>finish(result));
      child.once('error', ()=>finish(null,'worker-failed'));
      child.once('exit', ()=>finish(null,'worker-failed'));
    } catch { finish(null,'start-failed'); }
  }).finally(()=>pending.delete(key));
  pending.set(key,job);
  return job;
}
module.exports={readTaskbook};
