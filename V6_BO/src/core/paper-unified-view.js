'use strict';
/** A read-only projection of the authoritative legacy paper account.
 * Historical fills are not retroactively represented as placed/cancelled orders.
 * This module never writes accounts or submits orders.
 */
const crypto = require('node:crypto');
const {aShareCalendarDate,SAME_DAY_DAILY_BAR_CUTOFF_MINUTES,isAShareCalendarDate}=require('./a-share-calendar');
const {validateFillEvidence,executionTimeOf}=require('./paper-fill-evidence');
const cents = n => Math.round(n * 100);
const finite = n => typeof n === 'number' && Number.isFinite(n);
const amount = value => finite(value)&&value>=0&&Number.isSafeInteger(cents(value))&&cents(value)/100===value;
const roundTrips = units => Number.isSafeInteger(units)&&cents(units/100)===units;
// Avoid binary rounding in exact half-basis-point cases such as -1.005%.
function percentage(delta,cost) {
  if (cost<=0||!roundTrips(delta)) return null;
  const denominator=BigInt(cost);
  const points=(BigInt(Math.abs(delta))*10000n+denominator/2n)/denominator;
  if (points>BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return (delta<0 ? -Number(points) : Number(points))/100 || 0;
}
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 24);
// Use the same remaining book cost (including fees and cost adjustments)
// for both values. buyPrice may be a gross fill or a rounded average.
function paperPositionPnl(position, price) {
  const missing = { pnl: null, pnlPct: null };
  const { shares, basis } = position || {};
  if (!Number.isSafeInteger(shares) || shares <= 0 || !finite(basis) || basis < 0 ||
      !amount(price) || price <= 0) return missing;
  const cost = cents(basis), value = cents(price) * shares;
  if (!Number.isSafeInteger(cost) || cost / 100 !== basis ||
      !Number.isSafeInteger(value) || value <= 0) return missing;
  const delta = value - cost;
  if (!roundTrips(value)||!roundTrips(delta)) return missing;
  return { pnl: delta / 100, pnlPct: percentage(delta,cost) };
}
// Calculate display values separately from paperEquity, which is also used
// for position sizing. A carried mark stays visible but never supplies P&L.
function paperSnapshotValuation(snapshot,book) {
  const latest = new Map(), days = new Set();
  for (const event of book?.account?.events || []) {
    const at = executionTimeOf(event) || Date.parse(event.tradeDate+'T00:00:00+08:00');
    latest.set(event.symbol, Math.max(latest.get(event.symbol)||0,at));
  }
  for (const event of book?.corporateEvents || []) {
    const at = Date.parse(event.effectiveDate+'T00:00:00+08:00');
    latest.set(event.symbol, Math.max(latest.get(event.symbol)||0,at));
  }
  let priced = 0, marketCents = 0, dated = false;
  const positions = snapshot.positions.map(p => {
    const q = p.valuationQuote, mark = p.lastPrice;
    const unknown = valuationIssue => ({...p,pnl:null,pnlPct:null,valuationIssue,
      valuationQuote:q?{...q,note:valuationIssue}:q});
    if (!amount(mark)||!mark||!Number.isSafeInteger(p.shares)||p.shares<=0||
        !Number.isSafeInteger(cents(mark)*p.shares)) return unknown('估值价或数量待核');
    if (!amount(p.basis)) return unknown('账面成本待核');
    if (book) {
      const holding = book.account?.positions?.[p.code],lots = holding?.lots;
      if (holding?.quantity!==p.shares||!Array.isArray(lots)||!lots.length||
          lots.some(l=>!amount(l.cost))||lots.reduce((sum,l)=>sum+cents(l.cost),0)!==cents(p.basis))
        return unknown('持仓数量或成本与原账本未核平');
    }
    // Explicit legacy marks have no authenticated clock. Preserve their
    // isolated arithmetic, but do not certify a portfolio total from them.
    if (q?.valuationKind==='unattributed-mark')
      return {...p,...paperPositionPnl(p,mark),valuationIssue:'仅按指定价测算，时点未核'};
    if (q?.valuationKind!=='observed-price'||!q.quoteSource||q.priceBasis!=='unadjusted'||
        !['recent-unverified','stale'].includes(q.quoteStatus)||!Number.isSafeInteger(q.quoteAt)||
        !Number.isSafeInteger(q.receivedAt)||q.receivedAt<q.quoteAt||
        !isAShareCalendarDate(q.tradeDate)||aShareCalendarDate(q.quoteAt)!==q.tradeDate)
      return unknown('原始报价或口径待核');
    const afterClose = q.quoteStatus==='stale';
    if (afterClose && (q.missingReason!=='stale-original-time'||
        q.quoteAt<Date.parse(q.tradeDate+'T00:00:00+08:00')+60000*SAME_DAY_DAILY_BAR_CUTOFF_MINUTES))
      return unknown('原报价已过期');
    const bought = p.buyTs || (p.buyDate?Date.parse(p.buyDate+'T00:00:00+08:00'):0);
    const from = Math.max(bought,latest.get(p.code)??0);
    if (!Number.isFinite(from)||q.quoteAt<from) return unknown('报价早于已入账的持仓变动');
    days.add(q.tradeDate);
    dated ||= afterClose;
    marketCents += cents(mark)*p.shares;
    priced++;
    const note=q.tradeDate+(afterClose?' · 盘后估值':' · 近时点估值')+' · 未认证';
    return {...p,...paperPositionPnl(p,mark),valuationQuote:{...q,note}};
  });
  const cash = snapshot.cash, initial = snapshot.initial, sum = marketCents+cents(cash);
  const [day] = days;
  const complete = amount(cash)&&roundTrips(sum)&&roundTrips(marketCents)&&priced===positions.length&&days.size<=1&&
    (!day||!book?.lastTradeDate||day>=book.lastTradeDate)&&
    (!book||book.account?.cash===cash&&Object.values(book.account.positions).filter(p=>p.quantity>0).length===positions.length);
  const delta = complete&&amount(initial)&&initial>0&&roundTrips(sum-cents(initial)) ? sum-cents(initial) : null;
  return {...snapshot,positions,valuationDay:complete&&dated?day:null,
    valuationCoverage:{priced,positions:positions.length,complete},
    equity:complete?sum/100:null,marketValue:complete?marketCents/100:null,
    totalPnl:delta===null?null:delta/100,totalPct:delta===null?null:percentage(delta,cents(initial))};
}
// Only the original order book knows active reservations and the commissions
// already charged on partial fills. Never infer either from legacy trades.
function paperCashEvidence(account,key,{book,accountId,revision,checkedAt,replica=false}={}){
  const missing=reason=>({availableCash:null,reservedCash:null,cashEvidence:{status:'unknown',reason}});
  if(replica)return missing('副本缺少主实例的完整委托账本');
  if(!['pool','pre'].includes(key)||key!==accountId||!book||book.paperOnly!==true||book.brokerConnected!==false||
     !Number.isSafeInteger(revision)||revision<1||revision!==book.revision||
     !Number.isSafeInteger(checkedAt)||checkedAt<=0||checkedAt>=8e15||
     !amount(account?.cash)||account.cash!==book.account?.cash||account.cash!==book.legacy?.cash||
     !Number.isSafeInteger(cents(account.cash))||!/^[a-f0-9]{64}$/.test(book.fingerprint))
    return missing('权威账本版本或现金未对应');
  const day=aShareCalendarDate(checkedAt);
  const {reconcileAccountSnapshot,cashReadout}=require('./account-safety-state');
  const check=reconcileAccountSnapshot(book,{tradeDate:day,checkedAt});
  const {availableCash}=cashReadout(book,check);
  if(availableCash===null)return missing('账务或待买冻结额核对不足');
  return {availableCash,reservedCash:check.reservedCash,
    cashEvidence:{status:'reconciled',accountId,day,checkedAt,revision,fingerprint:book.fingerprint,
      source:check.mode,canTrade:false,writesAccount:false}};
}
function projectPaperAccount(account, { accountId, initialCash, audit, replica = false, cashContext } = {}) {
  if (!account || !Array.isArray(account.trades) || !account.positions || !amount(account.cash) || !amount(initialCash)) throw new Error('模拟盘权威账户数据无效');
  if (!['pool','pre'].includes(accountId)) throw new Error('模拟盘账户标识无效');
  const events = account.trades.map((t, index) => {
    const side = t.side === '买入' ? 'BUY' : t.side === '卖出' ? 'SELL' : null;
    const hasTime=Number.isSafeInteger(t.t)&&t.t>0;
    const validDate=typeof t.tradeDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(t.tradeDate)&&Number.isFinite(Date.parse(t.tradeDate))&&new Date(t.tradeDate).toISOString().slice(0,10)===t.tradeDate;
    if (!side || !/^\d{6}$/.test(String(t.code)) || !Number.isSafeInteger(t.shares) || t.shares <= 0 || !finite(t.price) || t.price <= 0 || !finite(t.amount) || t.amount < 0 || !finite(t.fee) || t.fee < 0 ||
        (!hasTime&&!(t.t===null&&validDate&&t.timeQuality==='date-only')) ||
        (hasTime&&validDate&&aShareCalendarDate(t.t)!==t.tradeDate) ||
        (t.orderId!=null&&!(typeof t.orderId==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(t.orderId)))) throw new Error(`模拟盘历史成交记录不完整（索引${index}）`);
    const tradeDate=validDate?t.tradeDate:hasTime?aShareCalendarDate(t.t):null;
    const evidence = { t: hasTime?t.t:null, side, code: t.code, shares: t.shares, price: t.price, amount: t.amount, fee: t.fee, pnl: t.pnl ?? null };
    const fillEvidence=t.fillEvidence==null?null:JSON.parse(JSON.stringify(validateFillEvidence(t.fillEvidence,{symbol:t.code,tradeDate,price:t.price,executionAt:t.t})));
    // A date-only legacy trade has no timestamp to distinguish equal fills across sessions.
    const identity = hasTime ? evidence : { ...evidence, tradeDate };
    return { eventId: t.eventId || `legacy-${hash({accountId, evidence: identity})}`, type: 'FILL_RECORDED', source: t.orderId?'paper-order-account':'legacy-paper', orderId: t.orderId||null, ...evidence,
      tradeDate,timeQuality:hasTime?'known':'date-only',mode:fillEvidence?.mode||'unknown',provider:fillEvidence?.provider||null,quoteAt:fillEvidence?.quoteAt??null,receivedAt:fillEvidence?.receivedAt??null,fillEvidence };
  });
  const positions = Object.values(account.positions).map(p => {
    if (!/^\d{6}$/.test(String(p.code)) || !Number.isSafeInteger(p.shares) || p.shares <= 0 || !amount(p.basis)) throw new Error('模拟盘持仓数据不完整');
    return { code: p.code, shares: p.shares, basis: p.basis };
  }).sort((a,b)=>a.code.localeCompare(b.code));
  const funding=cashContext?paperCashEvidence(account,accountId,{...cashContext,replica}):null;
  // Project the very same cash receipt for C10/C27. Do not derive a
  // reconciliation status from an account ID or a legacy audit alone.
  const auditStatus = audit?.ok === true ? 'passed' : audit?.incomplete ? 'incomplete' : audit?.replica || replica ? 'replica' : 'unverified';
  return {
    schemaVersion: 1, mode: 'authoritative-paper-readonly-projection', accountId,
    paperOnly: true, brokerConnected: false, canSubmitOrders: false, canCancelOrders: false,
    authoritative: !replica, historicalOrdersAvailable: false,
    accounting: { initialCash, cash: account.cash, realizedPnl: finite(account.realized) ? account.realized : null,
      ...funding,...funding?.cashEvidence,
      positions, tradeCount: account.trades.length, droppedTradeCount: account.tradesDropped || 0,
      auditStatus, audit: audit || null },
    events, eventCount: events.length, linkedFillCount:events.filter(e=>e.orderId!==null).length,
    warning: '新成交保留已知订单关联与报价证据；迁入前只有流水的历史不反推委托、撤单或冻结资金，缺失时刻保持未知。新订单与自动成交共用权威快照。'
  };
}
module.exports = { projectPaperAccount, paperCashEvidence, paperPositionPnl, paperSnapshotValuation };
