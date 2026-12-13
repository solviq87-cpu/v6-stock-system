'use strict';
/**
 * DTL 80 台账增量校验（收缩版）。
 * 原验收校验器是 V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py
 * （80/452 分母、签认链、投影一致性均由它负责，本模块不重复实现）。
 * 本模块只保留原校验器确实缺失的增量：acceptance-80 未验收集合与
 * MUSE_REMAINING_96 清单的差集核对。只读，永不自动改 accepted，
 * 不把阶段性进度写成固定条件。
 *
 * Fail-closed: an empty/malformed ledger or remaining list is NEVER
 * "consistent". Two empty inputs agreeing with each other proves nothing;
 * structural defects (missing arrays, empty items/conditions, missing or
 * duplicate ids, missing verification) are reported in `issues` and force
 * consistent=false. A legitimately empty remaining list is only consistent
 * against a non-empty ledger whose conditions are all accepted.
 */
const isRecord = x => x && typeof x === 'object' && !Array.isArray(x);
const validId = x => typeof x === 'string' && x.trim().length > 0;

function remainingLedgerDiff(ledger, remaining) {
  const issues = [];
  const unaccepted = [];
  const seenConditionIds = new Set();
  let totalConditions = 0;
  if (!isRecord(ledger) || !Array.isArray(ledger.items) || ledger.items.length === 0) {
    issues.push('ledger-items-missing-or-empty');
  } else {
    ledger.items.forEach((item, itemIndex) => {
      if (!isRecord(item) || !Array.isArray(item.acceptanceConditions) ||
          item.acceptanceConditions.length === 0) {
        issues.push(`ledger-item-${itemIndex}-conditions-missing-or-empty`);
        return;
      }
      for (const c of item.acceptanceConditions) {
        totalConditions++;
        if (!isRecord(c) || !validId(c.id) ||
            typeof c.verification !== 'string' || !c.verification.trim()) {
          issues.push(`ledger-condition-malformed:${validId(c?.id) ? c.id : itemIndex}`);
          continue;
        }
        if (seenConditionIds.has(c.id)) {
          issues.push(`ledger-condition-duplicate-id:${c.id}`);
          continue;
        }
        seenConditionIds.add(c.id);
        if (c.verification !== '已验收') unaccepted.push(c.id);
      }
    });
    if (totalConditions === 0) issues.push('ledger-conditions-empty');
  }
  const rows = [];
  const seenRowIds = new Set();
  if (!isRecord(remaining) || !Array.isArray(remaining.rows)) {
    issues.push('remaining-rows-missing');
  } else {
    for (const row of remaining.rows) {
      if (!isRecord(row) || !validId(row.id)) {
        issues.push('remaining-row-malformed');
        continue;
      }
      if (seenRowIds.has(row.id)) {
        issues.push(`remaining-row-duplicate-id:${row.id}`);
        continue;
      }
      seenRowIds.add(row.id);
      rows.push(row.id);
    }
  }
  const rowSet = new Set(rows), unacceptedSet = new Set(unaccepted);
  const missingFromRemaining = unaccepted.filter(id => !rowSet.has(id));
  const extraInRemaining = rows.filter(id => !unacceptedSet.has(id));
  return {
    schemaVersion: 1,
    kind: 'dtl-remaining-ledger-diff',
    canonicalValidator: 'V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py',
    totalConditions,
    unacceptedConditions: unaccepted.length,
    remainingRows: rows.length,
    missingFromRemaining, extraInRemaining,
    issues,
    consistent: issues.length === 0 &&
      missingFromRemaining.length === 0 && extraInRemaining.length === 0,
    autoModified: false, canTrade: false,
  };
}
module.exports = { remainingLedgerDiff };
