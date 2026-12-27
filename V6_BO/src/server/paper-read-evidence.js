'use strict';

const {aShareCalendarDate} = require('../core/a-share-calendar');
const {reconcileAccountSnapshot} = require('../core/account-safety-state');
const {projectPaperAccount} = require('../core/paper-unified-view');

// checkedAt is the first successful check of this daily cash snapshot.
// Revalidate on both GETs, never cache account data or use this for execution.
const checks = new Map();
function paperReadEvidence({key, snapshot, account, replica, book, revision, ledger, now, cashContext}) {
  const view = ledger ? projectPaperAccount(account, {
    accountId:key, initialCash:snapshot.initial, audit:snapshot.audit, replica, cashContext
  }) : snapshot;
  const accounting = view.accounting || {cash:snapshot.cash};
  const day = aShareCalendarDate(now);
  const unknown = reason => {
    checks.delete(key);
    // Invalidate the top-level projection and its flattened receipt as well.
    // Keep the pause token, which has its own independent write check.
    const unavailable={availableCash:null,reservedCash:null,
      cashEvidence:{accountId:key,status:'unknown',day,canTrade:false,reason}};
    const current={...accounting,...unavailable,status:'unknown'};
    for(const key of ['revision','fingerprint','checkedAt','source'])delete current[key];
    return {...view,accountId:key,...(ledger?{}:unavailable),accounting:current};
  };
  if (replica) return unknown('副本不能确认主账户冻结金额');
  if (!book || book.revision !== revision || book.account.cash !== snapshot.cash ||
      (cashContext && (cashContext.book?.fingerprint!==book.fingerprint || snapshot.cashEvidence?.status!=='reconciled' ||
        snapshot.cashEvidence.accountId!==key || snapshot.cashEvidence.day!==day || snapshot.cashEvidence.checkedAt>now ||
        snapshot.cashEvidence.fingerprint!==book.fingerprint || snapshot.cashEvidence.revision!==revision)) ||
      !/^[a-f0-9]{64}$/.test(book.fingerprint)) return unknown('权威账本版本或余额变化，请重新查询');
  if (!snapshot.audit?.ok || snapshot.audit.incomplete) return unknown('历史流水对账未通过');
  const report = reconcileAccountSnapshot(book, {tradeDate:day,checkedAt:now});
  const reservedCash = report.reservedCash;
  if (report.status !== 'consistent' || !Number.isFinite(reservedCash) ||
      reservedCash < 0 || reservedCash > snapshot.cash) return unknown('订单与账本未核平或冻结预算不完整');
  const identity = [day, revision, book.fingerprint, reservedCash].join(':');
  const last = checks.get(key);
  const checkedAt = last?.identity === identity && last.checkedAt <= now ? last.checkedAt : now;
  checks.set(key, {identity, checkedAt});
  const availableCash = (Math.round(snapshot.cash*100) - Math.round(reservedCash*100))/100;
  return {...view, accountId:key, equity:snapshot.equity, marketValue:snapshot.marketValue,
    trades:snapshot.trades, tradesTotal:snapshot.tradesTotal, tradesShown:snapshot.tradesShown,
    accounting:{...accounting, reservedCash, availableCash, cashEvidence:{
      accountId:key, status:'reconciled', day, checkedAt, revision,
      fingerprint:book.fingerprint, canTrade:false
    }}};
}

module.exports = {paperReadEvidence};
