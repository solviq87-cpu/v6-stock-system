'use strict';
/**
 * DTL 80 台账增量校验（收缩版）。
 * 原验收校验器是 V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py
 * （80/452 分母、签认链、投影一致性均由它负责，本模块不重复实现）。
 * 本模块只保留原校验器确实缺失的增量：acceptance-80 未验收集合与
 * MUSE_REMAINING_96 清单的差集核对。只读，永不自动改 accepted，
 * 不把阶段性进度写成固定条件。
 */
function remainingLedgerDiff(ledger, remaining) {
  const unaccepted = [];
  for (const item of Array.isArray(ledger?.items) ? ledger.items : [])
    for (const c of Array.isArray(item.acceptanceConditions) ? item.acceptanceConditions : [])
      if (c.verification !== '已验收') unaccepted.push(c.id);
  const rows = Array.isArray(remaining?.rows) ? remaining.rows.map(r => r.id) : [];
  const rowSet = new Set(rows), unacceptedSet = new Set(unaccepted);
  const missingFromRemaining = unaccepted.filter(id => !rowSet.has(id));
  const extraInRemaining = rows.filter(id => !unacceptedSet.has(id));
  return {
    schemaVersion: 1,
    kind: 'dtl-remaining-ledger-diff',
    canonicalValidator: 'V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py',
    unacceptedConditions: unaccepted.length,
    remainingRows: rows.length,
    missingFromRemaining, extraInRemaining,
    consistent: missingFromRemaining.length === 0 && extraInRemaining.length === 0,
    autoModified: false, canTrade: false,
  };
}
module.exports = { remainingLedgerDiff };
