'use strict';

// Counts describe committed observations on this instance, never the
// authenticity of a producer's trigger or exactly-once delivery.
function workload(result, before, after) {
  if (before?.inFlight || after?.inFlight || before?.last !== after?.last ||
      before?.halted || after?.halted || after?.last?.status === 'failed')
    throw Error('采集轮次变化或暂停，请重新读取');
  const {queue:q, researchFollowups:f} = result;
  if (!Number.isSafeInteger(q?.asOf) || q.asOf <= 0 || q.asOf > Date.now())
    throw Error('归档截止时点无效');
  function counts(source, keys) {
    if (source?.canTrade !== false || source.researchOnly !== true || source.canNotify !== false ||
        source.blocked || source.error || source.ok === false || !source.counts)
      throw Error('队列归档不可用');
    const c = source.counts;
    const ids = new Set();
    for (const key of keys) {
      if (!Array.isArray(source[key]) || source[key].length !== c[key]) throw Error('队列分项不符');
      for (const row of source[key]) {
        if (!row.id || ids.has(row.id) || row.status !== key || row.enqueuedAt > q.asOf || row.queuedAt > q.asOf)
          throw Error('队列记录不一致');
        ids.add(row.id);
      }
    }
    if (ids.size !== c.total || !Number.isSafeInteger(c.due) || c.due < 0 || c.due > c.pending ||
        c.due !== source.pending.filter(r => r.nextAttemptAt <= q.asOf).length)
      throw Error('队列分母不符');
    return c;
  }
  const c = counts(q, ['pending','completed','failed']);
  const d = counts(f, ['pending','completed','unknown']);
  return {ok:true, scope:'local-archive-counts', asOf:q.asOf, monitorRunning:after?.running === true,
    queued:c.pending, running:0, done:c.completed, failed:c.failed, total:c.total, due:c.due,
    followups:{pending:d.pending, completed:d.completed, unresolved:d.unknown, total:d.total, due:d.due},
    triggerCertified:false, exactlyOnce:false, researchOnly:true, canTrade:false, canNotify:false};
}
module.exports = {workload};
