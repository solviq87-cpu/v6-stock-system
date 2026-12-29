'use strict';
// f70ee237 server.js 18084–18154. Compare dated original events only.
function presealAggregate(S,now) {
  const day = S.day.replaceAll('-','');
  const iso=day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6);
  const {presealPool}=require('../core/limit-pool-observation');
  const pool=presealPool(S,iso,now);
  if(!pool)return {day,snapshotDay:iso,sealedN:null,preN:null,preRate:null,items:[],
    sourceRecheckPending:true,completeForScope:false,canTrade:false,canNotify:false,note:'当日涨停池尚未确认'};
  const {members:zt,seals:firstSeal,asOf,sources,supplemented}=pool;
  const {auctionReviewScope}=require('../core/auction-review-read');
  const fmt=ts=>new Date(ts+28800000).toISOString().slice(11,19);
  const events=(S.ztSentLog||[]).filter(e=>retainedSentinelEvent(e,day,now)&&
    (!zt.has(e.code)||!e.name||e.name===zt.get(e.code).name)).sort((a,b)=>a.at-b.at);
  const seen=new Map(),prior=new Map();
  for(const e of events)if(e.type==='seal')
    firstSeal.set(e.code,Math.min(firstSeal.get(e.code)??Infinity,e.at));
  function discovered(code,at,via){
    if(zt.has(code)&&at<firstSeal.get(code)&&at<(prior.get(code)?.at??Infinity))prior.set(code,{at,via});
  }
  for(const r of S.auctionLog||[]){
    if(String(r.date||'').replace(/-/g,'')!==day||!zt.has(r.code)||r.tier==='sub')continue;
    const scope=auctionReviewScope(r,now);
    if(scope==='unknown'||r.name&&r.name!==zt.get(r.code).name)continue;
    const {recordedAt:at,quoteAt,receivedAt,source:quoteSource,price}=r.auctionSignalEvidence;
    discovered(r.code,at,'竞价');
    seen.set(r.code,{code:r.code,name:r.name||zt.get(r.code).name||'',via:'竞价',at:fmt(at),reviewScope:scope,
      selectedAt:at,quoteAt,receivedAt,quoteSource,price:scope==='opening'?price:null,
      auctionPct:r.auctionPct??null,result:'封板',sealed:true});
  }
  // ② 哨兵事件（S.ztSentLog 内存流水）
  for (const e of events) {
    const inZt = zt.get(e.code);
    const entry={code:e.code,name:e.name||inZt?.name||'',selectedAt:e.at};
    if (e.type === 'surge') {
      if (!seen.has(e.code)) seen.set(e.code, { ...entry, via: '起涨', at: fmt(e.at), result: inZt ? '封板' : '未封' });
    } else if (e.type === 'rush') {
      const it = seen.get(e.code);
      if (it) { if (it.via.indexOf('冲板') < 0) it.via += '+冲板'; }
      else seen.set(e.code, { ...entry, via: '冲板', at: fmt(e.at), result: inZt ? '封板' : '未封' });
    } else if (e.type === 'seal') {
      const it = seen.get(e.code) || entry;
      it.sealedAt = fmt(e.at); it.result = '封板'; it.sealed = true;
      if (!it.via) it.via = '封板';
      seen.set(e.code, it);
    }
  }
  for(const e of events)if(e.type==='rush'||e.type==='surge')
    discovered(e.code,e.at,e.type==='rush'?'冲板':'起涨');
  const items=[...seen.values()].map(row=>{
    const firstSealAt=firstSeal.get(row.code)??null,earlier=prior.get(row.code);
    return {...row,inPool:zt.has(row.code),firstSealAt,priorAt:earlier?.at??null,priorVia:earlier?.via??null,
      reasons:[row.via+'记录 '+fmt(row.selectedAt),firstSealAt?'当日首封 '+fmt(firstSealAt):'首封时间未核实'],
      risk:[earlier?'首封前有记录，封板后仍可能打开':'未证实在首封前发现',
       ...(row.reviewScope==='indicative'?['竞价指示价不代表成交价']:[])],
      canTrade:false,canNotify:false,canRecommend:false,learningEligible:false};
  });
  const preN=prior.size;
  return {day,snapshotDay:iso,asOf,sources,sourceRecheckPending:pool.pending,generatedAt:now,
    presealScope:{day:iso,providerRows:zt.size-supplemented,supplemented,eventStocks:items.length,
      ...(Number.isFinite(pool.until)?{validUntil:pool.until}:{}),
      poolEventStocks:items.filter(r=>r.inPool).length,priorStocks:preN},
    completeForScope:false,canTrade:false,canNotify:false,
    sealedN:zt.size,preN,preRate:+(preN/zt.size*100).toFixed(1),items};
}
function retainedSentinelEvent(e,day,now) {
  if(typeof e?.code!=='string'||!/^\d{6}$/.test(e.code)||e.symbol!=null&&e.symbol!==e.code||
     !Number.isSafeInteger(e.at)||e.at<=0||e.at>now)return false;
  const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
  return new Date(e.at+28800000).toISOString().slice(0,10).replace(/-/g,'')===day&&
    (e.tradeDate==null||e.tradeDate===day||e.tradeDate===day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6))&&
    !marketEvidenceAdverse(e)&&!marketEvidenceAdverse(e.quality)&&
    !marketEvidenceAdverse({evidenceStatus:e.status})&&
    require('../core/limit-pool-observation').observed(e,new Date(e.at+28800000).toISOString().slice(0,10),e.at,e.code);
}

function preseal(state,now){
 if(!Array.isArray(state.auctionLog)&&!Array.isArray(state.ztSentLog))
  return {status:'unavailable',items:[],missing:['竞价日志、哨兵事件、同日首次封板时钟']};
 const r=presealAggregate(state,now);
 return {status:r.sourceRecheckPending?'insufficient':'partial',items:r.items,
  count:null,validUntil:r.presealScope?.validUntil,
  missing:[r.note||'仅覆盖已记录事件，未核对全市场覆盖',
   ...(!Array.isArray(state.auctionLog)?['缺同日竞价记录']:[]),
   ...(!Array.isArray(state.ztSentLog)?['缺同日哨兵事件']:[])]};
}
module.exports={preseal};
