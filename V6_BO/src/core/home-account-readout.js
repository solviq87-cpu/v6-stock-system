'use strict';

// All inputs are read through the same private sources as the full workspaces.
// Return only facts shown on the homepage; do not serialize account snapshots.
function confirmedPositions(manual, now) {
  if (!Number.isSafeInteger(manual?.revision) || manual.revision < 0 || !Array.isArray(manual.positions)) throw Error('无法读取确认成交持仓');
  if (!manual.positions.every(p => p?.userConfirmed === true && Number.isSafeInteger(p.quantity) && p.quantity >= 0)) throw Error('持仓身份或数量缺失');
  const held = manual.positions.filter(p => p.quantity > 0);
  const times = manual.positions.map(p => p.lastFillAt).filter(t => Number.isSafeInteger(t) && t > 0 && t <= now);
  return {state:held.length ? 'observed' : 'empty', open:held.length, revision:manual.revision,
    lastFillAt:times.length ? times.reduce((a,b)=>Math.max(a,b),0) : null};
}
function ledgerAccount(account, id, now) {
  if (account?.accountId !== id || account.mode !== 'authoritative-paper-readonly-projection' ||
      account.paperOnly !== true || typeof account.authoritative !== 'boolean' ||
      !Number.isSafeInteger(account.accounting?.droppedTradeCount) || account.accounting.droppedTradeCount < 0 ||
      !Array.isArray(account.events) || account.events.length !== account.eventCount) throw Error('模拟流水无法核对');
  const {events} = account;
  const last = events.reduce((best, event) => {
    if (!event.tradeDate || event.tradeDate > new Date(now+28800000).toISOString().slice(0,10) || !['BUY','SELL'].includes(event.side) || !/^\d{6}$/.test(event.code) ||
        (event.t != null && (!Number.isSafeInteger(event.t) || event.t <= 0 || event.t > now))) throw Error('流水日期或身份无法核对');
    return !best || event.tradeDate > best.tradeDate || (event.tradeDate === best.tradeDate && event.t >= best.t) ? event : best;
  }, null);
  const ambiguous = last && events.some(e => e !== last && e.tradeDate === last.tradeDate && (e.t == null || last.t == null || e.t === last.t));
  return {state:last ? 'observed' : 'empty', count:events.length, authoritative:account.authoritative === true,
    dropped:account.accounting.droppedTradeCount, lastDay:last?.tradeDate ?? null,
    last:last && !ambiguous ? {code:last.code, side:last.side, at:last.t} : null};
}
function assistantDelivery(page, now) {
  if (page?.scope !== 'assistant-scheduled-reports-v1' || page.readOnly !== true || page.receiverConfirmed !== false ||
      !Array.isArray(page.rows) || !Number.isSafeInteger(page.capturedTransitions) ||
      page.rows.length !== Math.min(100,page.capturedTransitions)) throw Error('通知回执无法核对');
  const rows = page.rows;
  if (rows.some(r => !Number.isSafeInteger(r.at) || r.at <= 0 || r.at > now)) throw Error('通知回执时点无效');
  const last = status => rows.find(r => r.status === status)?.at ?? null;
  return {state:rows.length ? 'observed' : 'empty', window:rows.length, captured:page.capturedTransitions,
    sendingAt:last('sending'), acceptedAt:last('gateway-accepted'), unknownAt:last('unknown'), failedAt:last('failed'),
    deviceReceivedAt:null, readAt:null};
}
async function homeAccountReadout({readManual,readAccount,readHistory}, now=Date.now()) {
  async function section(read) {
    try { return await read(); } catch { return {state:'unavailable'}; }
  }
  const [positions,pool,pre,notice] = await Promise.all([
    section(async () => confirmedPositions(await readManual(), now)),
    section(() => ledgerAccount(readAccount('pool'),'pool',now)),
    section(() => ledgerAccount(readAccount('pre'),'pre',now)),
    section(() => assistantDelivery(readHistory(),now))
  ]);
  return {schemaVersion:1, asOf:now, positions, pool, pre, notice};
}
module.exports = {homeAccountReadout};
