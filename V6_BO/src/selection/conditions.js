'use strict';
// f70ee237 server.js 14048–14110 and 14330–14420. The original four-pool
// union excludes repair-only additions. All inputs belong to this batch.
const A=require('../../analysis'),MYRULES=require('../../myrules');
const {capTooSmall,reviewSnapshotFields,sectorOfStock}=require('./auction-common');
const {boardHeight}=require('./relay-theme');
const {tradeDay:measureSession}=require('../core/learning-outcome-integrity');
const inputGate=require('../core/fourteen-inputs');
function nextPlanUniverse(S,now) {
  const seen = new Set(); const out = [];

  const {quoteRecordId,retainableQuote,baseMainFlowAtTick,mainFlowAtTick,fundsObservationView}=require('../core/quote-observation-view');
  const {aShareCalendarDate}=require('../core/a-share-calendar');
  const {normalizeDay}=require('../core/limit-reason-evidence');
  const targetDay=normalizeDay(S.ztDay)||S.day;
  const rejectedFunds=['conflicting-funds-evidence','invalidated-funds-evidence'];
  const originalQuotes=new Map();
  for(const row of S.stocks||[]){
    originalQuotes.set(row.code,originalQuotes.has(row.code)?null:row);
  }
  const fundsQuote=(row,recordId)=>{
    if(!recordId||quoteRecordId(row)!==recordId||row.stale===true||!retainableQuote(row))return null;
    const day=aShareCalendarDate(row.quoteAt);
    if(targetDay&&day!==targetDay)return null;
    const received=Math.max(row.receivedAt,row.fundsRetrievedAt);
    // The next-day plan may reuse a dated closing observation after it settles.
    // The original price and funds receipts must still have been timely at the close.
    const close=targetDay&&row.quoteAt===Date.parse(day+'T15:00:00+08:00');
    if(!baseMainFlowAtTick(row,now)&&!(close&&received<=now&&mainFlowAtTick(row,received)))return null;
    return {recordId,day,amount:row.mainInflow,percent:row.mainPct??null};
  };
  const add = (s, from) => {
    if (!s || !s.code || seen.has(s.code)) return;
    if (s.repairResearchOnly||s.imported||s.readOnlyBackup||s.riskWarning||s.invalid===true||
        s.symbol!=null&&s.symbol!==s.code||s.receivedAt>now||s.quoteAt>now||
        s.quoteAt!=null&&aShareCalendarDate(s.quoteAt)!==S.day||
        [s.tradeDate,s.sourceTradeDate,s.day,s.researchEvidence?.tradeDate].some(d=>d!=null&&normalizeDay(d)!==S.day)||
        require('../core/market-evidence-quality').marketEvidenceAdverse(s)||A.isJunkName(s.name))return;
    if (capTooSmall(s)) return;   // lj：全模块<40亿不选
    seen.add(s.code);
    // ⚠️ 这些字段别漏：nextplan 只用前几个，但「十四条」要用 floatCap(①流通市值)、
    //    amount+sealAmount(⑧封成比)、breakCount(⑨是否硬板)、limitUpCount(⑪连板上限)。
    //    漏一个，对应那条就变成"缺数据"——看起来像系统不会算，实际是自己没传。
    const recordId=quoteRecordId(s);
    const own=fundsQuote(s,recordId);
    const matching=fundsQuote(originalQuotes.get(s.code),recordId);
    const conflict=matching&&(
      rejectedFunds.includes(fundsObservationView(s,now).analysisMissingReason)||
      own&&(own.amount!==matching.amount||own.percent!=null&&matching.percent!=null&&own.percent!==matching.percent));
    const planFunds=conflict?null:own||matching;
    out.push({
      ...reviewSnapshotFields(s,S,now),
      // The repair gate checks the original quote; do not drop explicit
      // identity or price-basis contradictions in this projection.
      ...(s.symbol!=null?{symbol:s.symbol}:{}),...(s.priceBasis!=null?{priceBasis:s.priceBasis}:{}),
      code: s.code, name: s.name, price: s.price, pct: s.pct, turnover: s.turnover,
      planFunds,
      from,
      reason: s.reason || '',   // ⛔ 供主线归并识别当日真实驱动（themeKeyOf 优先看 reason）
      limitUpCount: boardHeight(s), sealAmount: Number.isFinite(s.sealAmount)&&s.sealAmount>=0?s.sealAmount:null,
      // totalCap (vendor tshare / 总市值) stays distinct from floatCap (ltsz / 流通市值).
      floatCap: s.floatCap ?? null, totalCap: s.totalCap ?? null, amount: s.amount ?? null, breakCount: s.breakCount,
      // Retain the uncoerced original input for fourteen-rule research only.
      fourteenRaw: { ...s },
    });
  };
  (S.ztPool || []).forEach(s => add(s, '涨停'));
  // ⛔ 走唯一入口 buzhangItems()：写入端恒写对象形态，这里按数组读会 TypeError
  //    → nextPlanUniverse 整体抛错 → 次日作战计划一个字都出不来（不报错，只是"没计划"）。
  (S.buzhang?.items||[]).forEach(s => add(s, '补涨'));
  ((S.bigMoney && S.bigMoney.items) || []).forEach(s => add(s, '大单'));
  (S.trendPool || []).forEach(s => add(s, '趋势'));
  return out;
}

function conditions(S,now,candidates=nextPlanUniverse(S,now)){
 const cands=candidates.filter(c=>!c.repairResearchOnly).slice(0,120);
 const targetDate=S.day,poolDay=S.ztDay,liveGroups=S.ztBySector,auctionSnapshot=S.auction;
 const lhbMap=S.lhbMap||new Map();
 const recovered=!S.ztDayProbed&&!Object.keys(liveGroups||{}).length?
   inputGate.retainedSectors(S.ztPool,poolDay,targetDate,now):null;
 const built=cands.map(c=>{
    const bar=S.klines?.get(c.code),rows=bar?.rows?.slice(-60);
    const meta={snapshot:bar,targetDate,cacheLayer:'disk'};
    const gap=inputGate.historyGap(c.code,rows,meta,targetDate,now,measureSession);
    if(gap)return {gap};
    const secName = (c.sector && c.sector !== '未知') ? c.sector : sectorOfStock({ code: c.code, name: c.name },S,now);
    const sector = inputGate.projectSector(secName, S.sectors, recovered?.groups||liveGroups, poolDay,
      S.ztReviewPoolMeta, targetDate, now, MYRULES.DEFAULTS.secZtMin);
    let pr = null;
    try { pr = A.calcProfitRatio(rows); } catch {}
    const au = inputGate.projectAuction(auctionSnapshot, c.code, targetDate, now);
    const ticks=S.auctionTicks?.[c.code]?.data;
    const stock=inputGate.projectStock(c,targetDate,now);
    const raw=stock.price!=null?c.fourteenRaw:null,lhb=inputGate.seatEvidence(lhbMap,c.code,targetDate,now);
    const fromPool=raw?.src==='em'&&raw.factEvidence?.kind==='provider-limit-up-pool-record';
    return {
      stock,
      receipt:{tradeDate:targetDate,historyThrough:rows.at(-1).date,historyReceivedAt:bar.receivedAt,
        seatSource:lhb?.source??null,seatDate:lhb?.sourceTradeDate??null,seatReceivedAt:lhb?.receivedAt??null,
        historySource:bar.src||bar.source||null,historyPriceBasis:bar.priceBasis||bar.adjustment||bar.adjust||null,
        inputSource:fromPool?raw.src:raw?.quoteSource||null,receivedAt:raw?.receivedAt??null,
        quoteAt:fromPool?null:raw?.quoteAt??null,canTrade:false,canNotify:false},
      rows, sector,
      auction: au,
      profitRatio: pr,
      lhb,
      aucTicks: inputGate.projectTicks(ticks, c.code, targetDate, now),
    };
 });
 const list=built.filter(x=>x?.stock),byCode=new Map(list.map(x=>[x.stock.code,x.receipt]));
 if(!list.length)return {status:'unavailable',items:[],missing:[cands.length?'至少 60 根同股同日日线和原始凭证':'涨停、补涨、大单和趋势原池']};
 const result=MYRULES.scan(list,{});
 const all=result.all.map(r=>({...r,...byCode.get(r.code),evaluatedAt:now,minHits:MYRULES.DEFAULTS.minHits}));
 const incomplete=cands.length!==all.length||all.some(x=>x.verdict==='unknown')||S.fourPoolsComplete!==true;
 return {status:incomplete?'partial':'complete',items:all.filter(x=>x.pass).slice(0,12),
  total:result.count,evaluated:all.length,undecided:all.filter(x=>x.verdict==='unknown').length,
  missing:incomplete?['候选范围、板块、竞价、龙虎榜或排除条件未核齐']:[]};
}
module.exports={conditions,nextPlanUniverse};
