'use strict';
/**
 * DTL 80.d/e/i/j/p 台账只读校验器。
 * acceptance-80.json 此前零代码引用，42/80、356/452 与 remaining96 全靠
 * 人工维护。本校验器重算计数、校验 wholeItemAccepted 与条件一致性、
 * 与 remaining96 求差，输出差异清单；只读，永不自动改 accepted。
 */
function validateAcceptanceLedger(ledger, remaining = null) {
  const errors = [], warnings = [];
  const items = Array.isArray(ledger?.items) ? ledger.items : [];
  if (items.length !== 80) errors.push(`items-count:${items.length}!=80`);
  const numbers = items.map(i => i.originalNumber);
  if (new Set(numbers).size !== numbers.length) errors.push('duplicate-originalNumber');
  let conditions = 0, accepted = 0;
  const conditionIds = new Set(), unaccepted = [];
  for (const item of items) {
    const conds = Array.isArray(item.acceptanceConditions) ? item.acceptanceConditions : [];
    if (!conds.length) errors.push(`item-${item.originalNumber}-no-conditions`);
    let itemAccepted = 0;
    for (const c of conds) {
      conditions++;
      if (conditionIds.has(c.id)) errors.push(`duplicate-condition:${c.id}`);
      conditionIds.add(c.id);
      if (!String(c.id).startsWith(item.originalNumber + '.')) warnings.push(`condition-id-prefix:${c.id}`);
      if (c.verification === '已验收') { accepted++; itemAccepted++; }
      else unaccepted.push(c.id);
    }
    const whole = item.wholeItemAccepted === true;
    if (whole && itemAccepted !== conds.length) errors.push(`wholeItemAccepted-but-conditions-open:${item.originalNumber}`);
    if (!whole && conds.length && itemAccepted === conds.length) warnings.push(`all-conditions-accepted-but-whole-not-signed:${item.originalNumber}`);
  }
  if (conditions !== 452) errors.push(`conditions-count:${conditions}!=452`);
  const wholeAccepted = items.filter(i => i.wholeItemAccepted === true).length;
  let remainingDiff = null;
  if (remaining) {
    const rows = Array.isArray(remaining.rows) ? remaining.rows.map(r => r.id) : [];
    const unacceptedSet = new Set(unaccepted), rowSet = new Set(rows);
    remainingDiff = {
      remainingRows: rows.length,
      missingFromRemaining: unaccepted.filter(id => !rowSet.has(id)),
      extraInRemaining: rows.filter(id => !unacceptedSet.has(id)),
    };
    if (remainingDiff.missingFromRemaining.length || remainingDiff.extraInRemaining.length)
      errors.push('remaining96-diff-mismatch');
  }
  return {
    schemaVersion: 1,
    kind: 'dtl-acceptance-ledger-validation',
    originalConditions: ['80.d', '80.e', '80.i', '80.j', '80.p'],
    items: items.length, wholeAccepted,
    conditions, acceptedConditions: accepted,
    unacceptedConditions: unaccepted.length,
    remainingDiff, errors, warnings,
    valid: errors.length === 0,
    autoModified: false, canTrade: false,
  };
}
module.exports = { validateAcceptanceLedger };
