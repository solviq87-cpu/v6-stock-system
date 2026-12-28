'use strict';
/** Read-only preflight for paper-order intents. Never writes account state or submits orders. */
const crypto = require('node:crypto');
const { priceToTickCents } = require('./a-share-price-limit');
const { quoteMeasureFields } = require('./quote-observation-view');
const { assertUnadjustedExecutionPriceBasis } = require('./historical-execution-price-basis');
const { researchInstant } = require('./observed-market-timing');
const { paperBuyLotSize } = require('./trading-fees');
const { marketEvidenceAdverse } = require('./market-evidence-quality');
const SYSTEMS = new Set(['fourteen', 'bazi', 'gpt', 'python']);
const codeOK = v => typeof v==='string' && /^\d{6}$/.test(v);
const dateOK = v => typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v+'T00:00:00Z')) && new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const flags=['suspended','tradable','atUpperLimit','atLowerLimit','complete','stale','sourceConflict','conflict','synthetic','mock','fixture','simulated'];
// This is offline replay, so a dated historical price is not inherently bad.
// But an explicitly revoked, conflicting or wrong-session receipt cannot
// authorize even a hypothetical fill, including at the snapshot boundary.
const rejectedReceipt=value=>marketEvidenceAdverse(value,{historical:true})||
 ['sourceConflictAt','quoteSourceConflictAt','conflictAt'].some(k=>value?.[k]!=null)||
 ['status','quoteStatus','evidenceStatus','freshness'].some(k=>typeof value?.[k]==='string'&&/^(?:retracted|withdrawn|revoked|invalidated|superseded|expired|conflict(?:ing)?|stale|future)$/i.test(value[k].trim()));
const n = v => (typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v)) ? Number(v) : null;
const layers=v=>[v,v?.quality,v?.feed,v?.feed?.quality,v?.sourceReceipt,v?.sourceReceipt?.quality].filter(x=>x!=null);
// Old offline plans express bare volume in shares. Never use the live
// engine's implicit 100-share lot for these legacy intent snapshots.
function participationShares(row) {
  const volume=n(row.volume);
  if (row.volumeUnitConflict!=null&&row.volumeUnitConflict!==false||
      row.volumeConflict!=null&&row.volumeConflict!==false||row.volumeStatus!=null&&row.volumeStatus!=='reported') return null;
  if (!Object.hasOwn(row,'volumeUnit')&&row.volumeShares==null&&row.sharesPerLot==null)
    return Number.isSafeInteger(volume)?volume:null;
  return quoteMeasureFields({...row,volume}).volumeShares;
}
function mismatchedRow(row,part) {
  if (['code','symbol'].some(k=>part[k]!=null&&part[k]!==row.symbol)||
      ['price','open','preClose'].some(k=>part[k]!=null&&(n(part[k])===null||n(part[k])!==n(row[k])))) return true;
  if (part.volume==null&&part.volumeShares==null&&part.volumeUnit==null&&part.sharesPerLot==null) return false;
  const shares=participationShares(row);
  if (shares===null||part.volumeShares!=null&&part.volumeShares!==shares) return true;
  if (part.volume==null&&part.volumeUnit==null&&part.sharesPerLot==null) return false;
  return participationShares({volume:part.volume??row.volume,volumeUnit:part.volumeUnit??row.volumeUnit??'shares',
    sharesPerLot:part.sharesPerLot})!==shares;
}
// A day label is not a real-time clock. Intersect the snapshot and row
// windows with the Shanghai date. An exact executionAt narrows that window
// to one instant, including when it is declared only on the source row.
const quoteClocks=['quoteAt','vendorQuoteAt','quoteTimestamp','currentQuoteAt','timestamp','sourceAt'];
const receiptClocks=[...quoteClocks,'executionAt','sourceObservedAt','observedAt','receivedAt','firstKnownAt','knownAt',
  'publishedAt','recordedAt','availableAt','revisedAt','capturedAt','validUntil','expiresAt','retrievedAt',
  'firstObservedAt','priceKnownAt','volumeKnownAt','statusKnownAt','limitKnownAt','corporateActionKnownAt'];
function receiptIssue(value,day,window,row=null) {
  let quoteAt=null,provider=null,observed=0,received=Infinity,firstKnown=0,known=Infinity;
  for (const p of layers(value)) {
    if (!p||typeof p!=='object'||Array.isArray(p)||rejectedReceipt(p)||
        ['tradeDate','date'].some(k=>p[k]!=null&&p[k]!==day)||
        p.sourceTradeDate!=null&&p.sourceTradeDate!==day&&p.sourceTradeDate!==day.replaceAll('-','')) return '行情证据失效或原交易日期冲突';
    if (['suspended','halt','halted','isSuspended'].some(k=>p[k]!==undefined&&p[k]!==false)||
        ['tradeStatus','tradingStatus','status','state'].some(k=>typeof p[k]==='string'&&/^(?:停牌|halt|halted|suspended)$/i.test(p[k].trim()))) return '停牌';
    if (p.tradable!==undefined&&p.tradable!==true) return '当日不可交易';
    if (p.atUpperLimit!==undefined&&p.atUpperLimit!==false) return '涨停不可买入';
    if (p.atLowerLimit!==undefined&&p.atLowerLimit!==false) return '跌停状态需人工复核';
    if (['partial','pending','stale','failed','rejected','quoteConflict','qualityConflict',
      'volumeConflict','volumeUnitConflict'].some(k=>p[k]!==undefined&&p[k]!==false)||
        ['valid','ok'].some(k=>p[k]!==undefined&&p[k]!==true)||
        p.volumeStatus!=null&&p.volumeStatus!=='reported'||
        ['status','state','feedStatus','evidenceStatus','quoteStatus'].some(k=>typeof p[k]==='string'&&
          /^(?:rejected|blocked|pending|partial|incomplete|unavailable|invalid|failed|revoked|withdrawn|conflict|stale)$/i.test(p[k].trim())))
      return '行情不完整、来源或成交量声明冲突';
    try {
      assertUnadjustedExecutionPriceBasis({source:p.source,provider:p.provider,priceBasis:p.priceBasis,adjust:p.adjust,
        adjustment:p.adjustment,priceAdjustment:p.priceAdjustment==='unadjusted'?{mode:'unadjusted'}:p.priceAdjustment});
    } catch { return '历史模拟成交必须使用未复权价格'; }
    if(row)for(const alias of [p.provider,p.quoteSource]){
      if(alias==null)continue;
      if(typeof alias!=='string'||!alias.trim()||provider!=null&&alias!==provider)return '原行情来源不一致';
      provider=alias;
    }
    // A dated, completed daily bar can supply a historical opening price.
    // Its total quantity does not describe how much traded at the open.
    if ([p.frequency,p.interval].some(x=>typeof x==='string'&&/^(?:1d|d|day|daily|日线)$/i.test(x.trim()))||
        p.frequency==null&&p.interval==null&&p.time==null&&p.date===day&&p.closed===true&&
        p.volume!=null&&p.close!=null&&p.high!=null&&p.low!=null) window.dailyVolume=true;
    for (const k of receiptClocks) {
      if (p[k]==null) continue;
      const t=researchInstant(p[k]);
      if (t===null) return '行情原时点无效';
      if(quoteClocks.includes(k)){
        if (t<window.start||quoteAt!=null&&quoteAt!==t) return '行情原时点或交易日冲突';
        quoteAt=t;
      }
      if(k==='sourceObservedAt'||k==='observedAt'){
        if(t<window.start)return '行情原时点或交易日冲突';
        observed=Math.max(observed,t);
      }
      if(k==='receivedAt')received=Math.min(received,t);
      if(k==='volumeKnownAt')window.volumeAvailable=Math.max(window.volumeAvailable,t);
      if(k==='firstKnownAt')firstKnown=Math.max(firstKnown,t);
      if(k==='knownAt')known=Math.min(known,t);
      if(k==='executionAt'||k==='validUntil'||k==='expiresAt')window.until=Math.min(window.until,t);
      if(k!=='validUntil'&&k!=='expiresAt')window.available=Math.max(window.available,t);
    }
    if (window.available>window.until||firstKnown>known||observed>received||quoteAt!=null&&quoteAt>received)
      return '行情尚不可知或原时点已失效';
    if (row&&p!==row&&mismatchedRow(row,p)) return '原行情证券、价格或成交量声明冲突';
  }
  return '';
}
// The same frozen price band must be checked again at the modeled fill.
// Compare bounds directly so an exact 3% boundary is not lost to subtraction.
function priceWithinReference(price, referencePrice) {
  const p = n(price), ref = n(referencePrice);
  return p !== null && ref !== null && p > 0 && ref > 0 && p >= ref * 0.97 && p <= ref * 1.03;
}
// Keep the existing conservative buy-side rule even if the provider omits
// a flag. Only compare published boundaries, never infer a regime from a code.
function buyLimitBlock(row, value) {
  let upper=Infinity,lower=0;
  for(const part of layers(row)){
    for(const v of [part.upperLimit,part.limitUpPrice])if(v!=null){
      const ticks=priceToTickCents(n(v));
      if(!ticks||upper!==Infinity&&ticks!==upper)return '涨跌停价格声明冲突';
      upper=ticks;
    }
    for(const v of [part.lowerLimit,part.limitDownPrice])if(v!=null){
      const ticks=priceToTickCents(n(v));
      if(!ticks||lower!==0&&ticks!==lower)return '涨跌停价格声明冲突';
      lower=ticks;
    }
  }
  if (upper===Infinity&&lower===0) return '';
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
  const start=Date.parse(snapshot.asOf+'T00:00:00+08:00');
  const window={start,available:start,until:start+86400000-1,volumeAvailable:0,dailyVolume:false};
  const snapshotIssue=receiptIssue(snapshot,snapshot.asOf,window);
  for (const intent of plan.intents || []) {
    const base = { system: intent.system, symbol: intent.symbol, executionDate: intent.executionDate, quantity: intent.quantity };
    let reason = '';
    const row = bySymbol.get(intent.symbol);
    if (!codeOK(intent.symbol)||intent.code!=null&&intent.code!==intent.symbol) reason = '委托证券身份无效';
    else if (!SYSTEMS.has(intent.system)) reason = '未知策略来源';
    else if (intent.side !== 'buy' || intent.status !== 'proposal-only') reason = '委托方向或状态无效';
    else if (intent.executionDate !== snapshot.asOf) reason = '委托日期与行情快照日期不一致';
    else if (!row) reason = '缺少当日行情';
    else if (snapshotIssue) reason=snapshotIssue;
    else if (flags.some(k=>Object.hasOwn(row,k)&&typeof row[k]!=='boolean') ||
      ['sourceConflict','conflict','synthetic','mock','fixture','simulated'].some(k=>row[k]===true)) reason = '行情来源或状态标记冲突';
    else if (row.suspended === true) reason = '停牌';
    else if (row.tradable === false) reason = '当日不可交易';
    else if (row.atUpperLimit === true) reason = '涨停不可买入';
    else if (row.atLowerLimit === true) reason = '跌停状态需人工复核';
    else if (row.complete !== true || row.stale === true) reason = '行情不完整或过期';
    else if (!priceWithinReference(row.price, intent.referencePrice)) reason = '最新参考价缺失或偏离计划价格超过3%';
    else if (!Number.isSafeInteger(intent.quantity) || intent.quantity < paperBuyLotSize(intent.symbol) || intent.quantity % 100 !== 0) reason = '委托数量不符合A股整手规则';
    else if (positions[intent.symbol]?.sellable!=null && (n(positions[intent.symbol].sellable)===null || n(positions[intent.symbol].sellable)<0)) reason = '持仓可卖数量无效';
    const rowWindow={...window};
    if (!reason) reason = receiptIssue(row,snapshot.asOf,rowWindow,row)||
      buyLimitBlock(row,row.price) || (row.open == null ? '' : buyLimitBlock(row,row.open));
    if(!reason&&!Number.isSafeInteger(Math.round(intent.quantity*n(row.price)*100)))reason='委托估算金额超出安全精度';
    let gross = reason ? 0 : Math.round(intent.quantity * n(row.price) * 100) / 100;
    let fee = reason ? 0 : Math.max(5, gross * 0.0003);
    // Share the original estimate with the offline matcher before consuming
    // either budget. A rejected match leaves the next intent's budget intact.
    const affordable=reserved+gross+fee<=cash;
    if (!reason && executionBlock) {
      reason=executionBlock(row,intent,affordable,rowWindow);
      if(reason){gross=0;fee=0;}
    }
    if (!reason && !affordable) reason = '可用现金不足（含估算佣金）';
    if (!reason) reserved += gross + fee;
    decisions.push({ ...base, status: reason ? 'blocked' : 'preflight-pass', reason: reason || null, estimatedPrice: reason ? null : n(row.price), estimatedGross: gross, estimatedFee: fee, tPlusOne: '买入当日不可卖出；实际卖出前须按持仓日期复核' });
  }
  const id = crypto.createHash('sha256').update(JSON.stringify({ fingerprint: plan.datasetFingerprint, asOf: snapshot.asOf, decisions })).digest('hex');
  return { schemaVersion: 1, mode: 'paper-execution-preflight', canTrade: false, executed: false, accountMutated: false, datasetFingerprint: plan.datasetFingerprint, asOf: snapshot.asOf, preflightId: id, cash, reservedEstimate: Math.round(reserved * 100) / 100, passCount: decisions.filter(x => x.status === 'preflight-pass').length, blockedCount: decisions.filter(x => x.status === 'blocked').length, decisions, limitations: ['只读预检，不提交委托、不写账户、不连接券商', '涨跌停和停牌状态必须由可信交易所/行情源提供；本模块不自行推断', '佣金为估算值，实际模拟撮合必须使用账户配置的完整费率、印花税、过户费和滑点', 'T+1约束需在卖出撮合时再次按持仓批次执行'] };
}
module.exports = { preflightPaperExecution, priceWithinReference, buyLimitBlock, participationShares };
