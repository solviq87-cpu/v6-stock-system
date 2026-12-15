'use strict';

// A price-only view for amount-sensitive rules. Never edit shared/cached bars.
// Match the reported legacy EM/THS contract in repair-pattern-runtime.
function reportedAmountRows(rows, snapshot, periods) {
  const source = snapshot?.source || snapshot?.src;
  const reported = !['tx','tencent'].includes(source) && snapshot?.src !== 'tx' &&
    (snapshot?.amountUnit == null || snapshot.amountUnit === 'CNY') &&
    (snapshot?.amountMethod === 'reported' ||
      snapshot?.amountMethod == null && ['em','ths','eastmoney','tonghuashun'].includes(source));
  const window = rows.slice(-periods);
  if (reported && window.length === periods && window.every(row =>
    (row.amountUnit == null || row.amountUnit === 'CNY') &&
    (row.amountMethod == null || row.amountMethod === 'reported') &&
    Number.isFinite(row.amount) && row.amount >= 0)) return rows;
  // With only one member available, JS comparison to a null previous
  // amount would coerce the missing denominator to zero. Mask the pair.
  return rows.map(row => ({...row, amount:null}));
}
module.exports = { reportedAmountRows };
