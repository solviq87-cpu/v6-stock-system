'use strict';
/** Read-only preflight for paper-order intents. Never writes account state or submits orders. */
const crypto = require('node:crypto');
const { priceToTickCents } = require('./a-share-price-limit');
const SYSTEMS = new Set(['fourteen', 'bazi', 'gpt', 'python']);
const codeOK = v => typeof v==='string' && /^\d{6}$/.test(v);
const dateOK = v => typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v+'T00:00:00Z')) && new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const flags=['suspended','tradable','atUpperLimit','atLowerLimit','complete','stale','sourceConflict','conflict','synthetic','mock','fixture','simulated'];
// This is offline replay, so a dated historical price is not inherently bad.
// But an explicitly revoked, conflicting or wrong-session receipt cannot
// authorize even a hypothetical fill, including at the snapshot boundary.
const negative=['retracted','withdrawn','revoked','invalidated','superseded','expired','sourceConflict','quoteSourceConflict','conflict'];
const rejectedReceipt=value=>negative.some(k=>value?.[k]!=null&&value[k]!==false)||
 negative.some(k=>value?.[k+'At']!=null)||['quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'].some(k=>value?.[k]!=null)||
 ['status','quoteStatus','evidenceStatus','freshness'].some(k=>typeof value?.[k]==='string'&&/^(?:retracted|withdrawn|revoked|invalidated|superseded|expired|conflict(?:ing)?|stale|future)$/i.test(value[k].trim()));
const n = v => (typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v)) ? Number(v) : null;
// The same frozen price band must be checked again at the modeled fill.
// Compare bounds directly so an exact 3% boundary is not lost to subtraction.
function priceWithinReference(price, referencePrice) {
  const p = n(price), ref = n(referencePrice);
  return p !== null && ref !== null && p > 0 && ref > 0 && p >= ref * 0.97 && p <= ref * 1.03;
}
// Keep the existing conservative buy-side rule even if the provider omits
// a flag. Only compare published boundaries, never infer a regime from a code.
function buyLimitBlock(row, value) {
  const up = row.upperLimit ?? row.limitUpPrice;
  const down = row.lowerLimit ?? row.limitDownPrice;
  if (up == null && down == null) return '';
  const upper = up == null ? Infinity : priceToTickCents(n(up));
  const lower = down == null ? 0 : priceToTickCents(n(down));
  if ((row.limitUpPrice != null && upper !== priceToTickCents(n(row.limitUpPrice))) ||
      (row.limitDownPrice != null && lower !== priceToTickCents(n(row.limitDownPrice))))
    return '涨跌停价格声明冲突';
  const price = priceToTickCents(n(value));
  if (!price || upper == null || lower == null || lower >= upper) return '涨跌停区间或报价无效';
  if (price >= upper) return '触及或超过涨停，无法确认排队买入';
  if (price <= lower) return '触及或低于跌停，需人工复核';
  return '';
}
function preflightPaperExecution(plan, snapshot, account = {}, executionBlock) {
  if (!plan || plan.mode !== 'paper-order-intent-plan' || plan.canTrade !== false || plan.executed !== false || !/^[a-f0-9]{64}$/i.test(String(plan.datasetFingerprint || ''))) throw new Error('委托计划无效');
  if (!snapshot || !/^[a-f0-9]{64}$/i.test(String(snapshot.datasetFingerprint || '')) || snapshot.datasetFingerprint !== plan.datasetFingerprint) throw new Error('行情快照与策略计划数据指纹不一致');
  if (!dateOK(snapshot.asOf) || !Array.isArray(snapshot.symbols)) throw new Error('行情快照日期或股票列表无效');
  if (!Array.isArray(plan.intents) || Array.from(plan.intents).some(i=>!i||typeof i!=='object'||Array.isArray(i))) throw new Error('委托计划列表无效');
  const cash = n(account.cash), positions = account.positions && typeof account.positions === 'object' ? account.positions : {};
  if (cash === null || cash < 0) throw new Error('模拟盘可用现金无效');
  const bySymbol = new Map();
  for (const row of snapshot.symbols) {
    if (!codeOK(row?.symbol) || row.code!=null&&row.code!==row.symbol || bySymbol.has(row.symbol)) throw new Error('行情快照包含无效或重复股票');
    bySymbol.set(row.symbol, row);
  }
  const decisions = []; let reserved = 0;
  for (const intent of plan.intents || []) {
    const base = { system: intent.system, symbol: intent.symbol, executionDate: intent.executionDate, quantity: intent.quantity };
    let reason = '';
    const row = bySymbol.get(intent.symbol);
    if (!codeOK(intent.symbol)||intent.code!=null&&intent.code!==intent.symbol) reason = '委托证券身份无效';
    else if (!SYSTEMS.has(intent.system)) reason = '未知策略来源';
    else if (intent.side !== 'buy' || intent.status !== 'proposal-only') reason = '委托方向或状态无效';
    else if (intent.executionDate !== snapshot.asOf) reason = '委托日期与行情快照日期不一致';
    else if (!row) reason = '缺少当日行情';
    else if (rejectedReceipt(snapshot)||rejectedReceipt(row)||['tradeDate','date'].some(k=>row[k]!=null&&row[k]!==snapshot.asOf)) reason = '行情证据失效或原交易日期冲突';
    else if (flags.some(k=>Object.hasOwn(row,k)&&typeof row[k]!=='boolean') ||
      ['sourceConflict','conflict','synthetic','mock','fixture','simulated'].some(k=>row[k]===true)) reason = '行情来源或状态标记冲突';
    else if (row.suspended === true) reason = '停牌';
    else if (row.tradable === false) reason = '当日不可交易';
    else if (row.atUpperLimit === true) reason = '涨停不可买入';
    else if (row.atLowerLimit === true) reason = '跌停状态需人工复核';
    else if (row.complete !== true || row.stale === true) reason = '行情不完整或过期';
    else if (!priceWithinReference(row.price, intent.referencePrice)) reason = '最新参考价缺失或偏离计划价格超过3%';
    else if (!Number.isSafeInteger(intent.quantity) || intent.quantity < 100 || intent.quantity % 100 !== 0) reason = '委托数量不符合A股整手规则';
    else if (positions[intent.symbol]?.sellable!=null && (n(positions[intent.symbol].sellable)===null || n(positions[intent.symbol].sellable)<0)) reason = '持仓可卖数量无效';
    if (!reason) reason = buyLimitBlock(row,row.price) || (row.open == null ? '' : buyLimitBlock(row,row.open));
    // An optional offline matcher may reject additional rows before cash is reserved.
    if (!reason && executionBlock) reason = executionBlock(row, intent);
    if(!reason&&!Number.isSafeInteger(Math.round(intent.quantity*n(row.price)*100)))reason='委托估算金额超出安全精度';
    const gross = reason ? 0 : Math.round(intent.quantity * n(row.price) * 100) / 100;
    const fee = reason ? 0 : Math.max(5, gross * 0.0003);
    if (!reason && reserved + gross + fee > cash) reason = '可用现金不足（含估算佣金）';
    if (!reason) reserved += gross + fee;
    decisions.push({ ...base, status: reason ? 'blocked' : 'preflight-pass', reason: reason || null, estimatedPrice: reason ? null : n(row.price), estimatedGross: gross, estimatedFee: fee, tPlusOne: '买入当日不可卖出；实际卖出前须按持仓日期复核' });
  }
  const id = crypto.createHash('sha256').update(JSON.stringify({ fingerprint: plan.datasetFingerprint, asOf: snapshot.asOf, decisions })).digest('hex');
  return { schemaVersion: 1, mode: 'paper-execution-preflight', canTrade: false, executed: false, accountMutated: false, datasetFingerprint: plan.datasetFingerprint, asOf: snapshot.asOf, preflightId: id, cash, reservedEstimate: Math.round(reserved * 100) / 100, passCount: decisions.filter(x => x.status === 'preflight-pass').length, blockedCount: decisions.filter(x => x.status === 'blocked').length, decisions, limitations: ['只读预检，不提交委托、不写账户、不连接券商', '涨跌停和停牌状态必须由可信交易所/行情源提供；本模块不自行推断', '佣金为估算值，实际模拟撮合必须使用账户配置的完整费率、印花税、过户费和滑点', 'T+1约束需在卖出撮合时再次按持仓批次执行'] };
}
module.exports = { preflightPaperExecution, priceWithinReference, buyLimitBlock };
