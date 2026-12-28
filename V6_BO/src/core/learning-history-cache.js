'use strict';

const path = require('node:path');
const {readBoundedJson} = require('./bounded-evidence-json');
const {dueForDeepReview, usableBars, usableSameDayBar} = require('./learning-outcome-integrity');

// Resolve target-day labels from the existing cache without warming the
// market cache, substituting file mtime for the source receipt or going online.
function resolveCachedLearningHistory(signals, {
  cacheRoot, limit, resolveSameDay, resolveNextDay, now = Date.now()
}) {
  const histories = new Map();
  let resolved = 0;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 60) throw Error('回验数量必须为1至60');
  for (const signal of signals) {
    if (!dueForDeepReview(signal, now)) continue;
    const {code} = signal;
    if (!histories.has(code)) {
      if (histories.size >= limit) continue;
      let history = null;
      try {
        history = readBoundedJson(path.join(cacheRoot, code + '.json'), {maxBytes: 2 * 1024 * 1024});
      } catch {
        // An absent, corrupt or changing file leaves the original fallback in charge.
      }
      histories.set(code, history?.code === code && history.frequency === '1d' ? history : null);
    }
    const history = histories.get(code);
    if (!history) continue;
    const sameDay = signal.type === 'auczt';
    const eligible = sameDay ? usableSameDayBar(signal, history, now) : usableBars(signal, history, now);
    if (eligible && (sameDay ? resolveSameDay(signal, history) : resolveNextDay(signal, history))) resolved++;
  }
  return {checkedCodes: histories.size, resolved};
}

module.exports = {resolveCachedLearningHistory};
