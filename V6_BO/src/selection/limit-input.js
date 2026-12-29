'use strict';
// Raw bytes and their receipt chain: stock-observation-research.js 165,
// 206–222 and public-market-context.js 73–75, 96–105. No access to a
// supplier, public context fetcher, or ztPool_snapshot.json in this module.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const A=require('../../analysis');
const {readBoundedJsonEvidence}=require('../core/bounded-evidence-json');
const {readResearchEvidenceBundle}=require('../core/research-evidence-bundle');
const {projectResearchEvidence}=require('../core/recommendation-evidence-review');
const {auditLimitPoolRows,limitMapReceipt,mergeLimitReviewPools}=require('../core/limit-review-pool');
const {observed,presealPool}=require('../core/limit-pool-observation');
const {tradeDay,iso}=require('../core/settled-calendar');
const {isDeepStrictEqual}=require('node:util');
const {snapshotVersionOf}=require('../server/market-snapshot-runtime');
const {currentMarketRows,publishedBreadthCount}=require('../core/market-breadth');
const {chinaMarketWindowHint}=require('../core/market-snapshot-quote-time');
const {verifiedBoardCoverage}=require('./ranked-roster');
const {chinaDay,stamp,closeTime,usableBoardReceipt}=require('../core/limit-receipt-gates');
const {BASE_QUOTE_MAX_AGE_MS}=require('../core/quote-observation-view');
const {files:supplyFiles,attachReports}=require('./supply');
const files=Object.freeze([...supplyFiles,'breadth.json']);
const restrictions=Object.freeze({researchOnly:true,verifiedLive:false,providerAuthenticated:false,
  canNotify:false,canRecommend:false,canTrade:false,learningEligible:false});
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const options={localOnly:true,requireMode600:true,rejectPublic:true};
const providers=['eastmoney','tencent']; // Provider of the parent history, not that of the pool.
function poolUrl(day){
  const params=new URLSearchParams({ut:'7eea3edcaed734bea9cbfc24409ed989',dpt:'wz.ztzt',
    Pageindex:'0',pagesize:'10000',sort:'fbt:asc',date:day.replaceAll('-','')});
  return 'https://push2ex.eastmoney.com/getTopicZTPool?'+params;
}

// Bind the pool to the original caller's receipt. Never use mtime as the
// reception clock. Only a published revision of the existing private store
// is eligible. A later contradictory response cannot promote an older one.
function dailyCaptures(root,day,now){
  const dir=path.join(root,files[0]);
  if(fs.realpathSync(dir)!==dir||(fs.statSync(dir).mode&0o777)!==0o700)return null;
  const bundles=[];
  for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
    if(!/^\d{6}$/.test(ent.name))continue;
    if(!ent.isDirectory())return null;
    for(const provider of providers){
      const p=path.join(dir,ent.name,sha(JSON.stringify(provider)),'receipts');
      if(!fs.existsSync(p))continue;
      if(fs.realpathSync(p)!==p)return null;
      // Avoid replaying unrelated historical chains on each scheduler pass.
      // The hint never attests to an observation or supplies any date to it.
      const last=fs.readdirSync(p).filter(n=>/^\d{6}\.json$/.test(n)).sort().at(-1);
      if(!last)continue;
      const hint=readBoundedJsonEvidence(path.join(p,last),{...options,maxBytes:2048}).data;
      if(chinaDay(hint?.recordedAt)!==day)continue;
      const b=readResearchEvidenceBundle(dir,{symbol:ent.name,provider,asOf:now});
      if(!b||chinaDay(b.decisionAt)!==day||b.recordedAt>now)continue;
      bundles.push(b);
    }
  }
  return bundles;
}
function latestCapture(bundles){
  const candidates=[];
  for(const b of bundles){
    const refs=b.sourceRefs.filter(r=>r.source==='eastmoney:sealed');
    if(!refs.length)continue;
    if(refs.length!==1)return null;
    candidates.push({ref:refs[0],sourceRefs:b.sourceRefs,market:b.marketContext,decisionAt:b.decisionAt,hash:b.hash,
      archiveRecordedAt:b.recordedAt});
  }
  candidates.sort((a,b)=>b.ref.receivedAt-a.ref.receivedAt);
  const best=candidates[0];
  if(!best||candidates.some(r=>r.ref.receivedAt===best.ref.receivedAt&&r.ref.sha256!==best.ref.sha256))return null;
  return best;
}

function readResponse(root,ref){
  try{
    if(!/^[a-f0-9]{64}$/.test(ref?.sha256))return null;
    const rawDir=path.join(root,files[1]);
    if(fs.realpathSync(rawDir)!==rawDir||(fs.statSync(rawDir).mode&0o777)!==0o700)return null;
    const file=path.join(rawDir,ref.sha256+'.json');
    const {data:json,raw}=readBoundedJsonEvidence(file,{...options,maxBytes:2*1024*1024});
    return raw.length===ref.byteLength&&sha(raw)===ref.sha256?json:null;
  }catch{return null;}
}
function response(root,capture,day,now){
  const {ref,market,decisionAt}=capture,at=ref.receivedAt;
  const sentiment=market?.sentiment,sealed=sentiment?.sealed;
  if(chinaDay(at)!==day||at>decisionAt||
    at<Date.parse(day+'T09:25:00+08:00')||
    at<closeTime(day)&&(now>=closeTime(day)||now-at>BASE_QUOTE_MAX_AGE_MS)||
    ref.url!==poolUrl(day)||market?.status!=='observed-unverified'||market.source!=='eastmoney'||
    market.tradeDate!==day||!stamp(market.retrievedAt)||market.retrievedAt<at||market.retrievedAt>decisionAt||
    sentiment?.tradeDate!==day||sentiment.complete!==true||sentiment.status!=='descriptive-unverified'||
    sealed?.tradeDate!==day||sealed.complete!==true||sealed.originalReceiptDeclared!==true||
    sealed.retrievedAt!==at||!Array.isArray(sealed.symbols)||
    ![market,sentiment,sealed].every(r=>usableBoardReceipt(r,decisionAt)))return null;
  const json=readResponse(root,ref);
  const body=json?.data,pool=body?.pool;
  if(json?.rc!==0||
    String(body?.qdate)!==day.replaceAll('-','')||!Array.isArray(pool)||pool.length<1||pool.length>10000||
    body.tc!==pool.length||sealed.totalCount!==body.tc||sealed.fetchedCount!==body.tc||
    sealed.symbols.length!==body.tc||!observed(json,day,at)||!observed(body,day,at)||
    pool.some((d,i)=>!d||typeof d.c!=='string'||d.c!==sealed.symbols[i]||
      typeof d.n!=='string'||!d.n.trim()||!observed(d,day,at,d.c)||
      d.fbt!=null&&d.fbt!==''&&!firstSeal(d.fbt)))return null;
  return body;
}

// Original f70ee237 em.js 1124–1154. Preserve nulls and distinguish lbc
// from zttj.days. Provider response time is not a quote event time.
function number(value){
  if(typeof value!=='number'&&!(typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value.trim())))return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>=0?n:null;
}
function count(value,min=0){
  const n=number(value);
  return Number.isSafeInteger(n)&&n>=min?n:null;
}
function firstSeal(value){
  const time=String(value).padStart(6,'0');
  return /^(?:09|1[0-4])[0-5]\d[0-5]\d$|^150000$/.test(time)?time:null;
}
function members(body,capture,day){
  const receivedAt=capture.ref.receivedAt,requestedDay=day.replaceAll('-','');
  const poolEvidence={source:'em',scope:'eastmoney-limit-up-pool',tradeDate:requestedDay,
    requestedDay,receivedAt,reportedCount:body.tc,returnedCount:body.pool.length,
    uniqueCount:new Set(body.pool.map(d=>d.c)).size,rawHash:capture.ref.sha256,
    evidenceHash:capture.hash,archiveRecordedAt:capture.archiveRecordedAt,...restrictions};
  return body.pool.map(d=>{
    const row={poolEvidence,code:d.c,name:d.n,price:number(d.p)>0?Number(d.p)/1000:null,pct:number(d.zdp),
      amount:number(d.amount),floatCap:number(d.ltsz),totalCap:number(d.tshare),turnover:number(d.hs),
      limitUpCount:count(d.lbc,1),sealAmount:number(d.fund),breakCount:count(d.zbc),
      sector:typeof d.hybk==='string'?d.hybk:'',streak:count(d.zttj?.days,1),firstSeal:firstSeal(d.fbt),
      src:'em',tradeDate:day,sourceTradeDate:day,sourceDateStatus:'matched',receivedAt,...restrictions};
    return {...row,researchEvidence:projectResearchEvidence(row,{tradeDate:day,source:'em',receivedAt},receivedAt),
      factEvidence:{kind:'provider-limit-up-pool-record',tradeDate:day,source:'em',observedAt:receivedAt}};
  });
}

// f70ee237 server.js 1756–1765, 1789–1797, 1804–1813. A restored
// breadth.json entry has no acquisition receipt. Replay its exact quote
// generation against the actual board membership and compare the original
// denominators. Never fabricate a capture session to obtain decision flags.
function measureBreadth(S,now,saved){
  const {stocks,stocksAt,stocksVersion,roster,marketAcquisition,day}=S;
  if(chinaDay(stocksAt)!==day||stocksAt>now||!Array.isArray(stocks)||stocks.length<200||
    roster?.day!==day||roster.receivedAt>stocksAt||roster.identity?.verifiedMembership!==true||
    roster.changes?.status==='differences-pending'||!(roster.boards instanceof Map)||
    !chinaMarketWindowHint(stocksAt).continuousTradingWindowHint||
    snapshotVersionOf({at:stocksAt,rows:stocks})!==stocksVersion)return null;
  const scope={roster,acquisition:marketAcquisition,snapshotVersion:stocksVersion,stockSnapshotAt:stocksAt};
  const {rows,quality:q}=currentMarketRows(stocks,marketAcquisition?now:stocksAt,scope);
  if(rows.length!==stocks.length||rows.some(r=>r.tradeDate!==day||r.priceBasis!=='unadjusted'||
    !roster.codes.has(r.code)||r.receivedAt<roster.receivedAt||r.receivedAt>stocksAt||
    r.pctChange!=null&&r.pctChange!==r.pct))return null;
  const prices=rows.map(r=>r.pct).sort((a,b)=>a-b);
  const avg=+(prices.reduce((x,y)=>x+y,0)/prices.length).toFixed(2);
  const med=+prices[Math.floor(prices.length/2)].toFixed(2);
  const {up,down,flat}=q.byDirection,upRatio=+((up/(up+down||1))*100).toFixed(0);
  const summary={n:rows.length,avg,med,up,down,upRatio,at:q.oldestQuoteAt};
  const basis='up/(up+down); excludes flat';
  const quality=marketAcquisition?q:saved?.breadthQuality;
  if(quality?.scope!=='roster-bound-A-share-publication'||quality.decisionEligible!==true||
    quality.fullMarketCertified!==false||quality.status!=='observed-unverified'||
    quality.decisionMissingReason!==null||quality.universeSize!==roster.codes.size||
    quality.matchedRosterSymbols!==rows.length||quality.outsideUniverseRows!==0||
    quality.missingUniverseSymbols!==roster.codes.size-rows.length||
    quality.minCoverage!==q.minCoverage||quality.coverage<q.minCoverage||
    !usableBoardReceipt(quality,now)||
    publishedBreadthCount({upN:up,downN:down,flatN:flat,snapAt:q.oldestQuoteAt,breadthQuality:quality},
      stocksAt,stocksVersion)!==rows.length)return null;
  if(!marketAcquisition){
    if(!usableBoardReceipt(saved,now)||iso(saved.day)!==day||saved.upRatioBasis!==basis||
      Object.entries(summary).some(([k,v])=>saved[k]!==v)||
      ['snapshotVersion','stockSnapshotAt','quoteWindowMs','oldestQuoteAt','newestQuoteAt','uniqueSymbols',
       'inputRows','observed','excludedSymbols','invalidIdentityRows','capitalObserved','capitalMissing']
       .some(k=>quality[k]!==q[k])||!isDeepStrictEqual(quality.byDirection,q.byDirection)||
      !isDeepStrictEqual(quality.excluded,q.excluded)||!Number.isFinite(quality.coverage)||
      quality.rosterSha256!=null&&quality.rosterSha256!==roster.sha256)return null;
    const boards=new Map();
    for(const row of rows){
      const key=roster.boards.get(row.code);
      boards.set(key,(boards.get(key)||0)+1);
    }
    if(boards.size!==Object.keys(roster.counts).length||
      boards.size!==Object.keys(quality.boardCoverage||{}).length)return null;
    for(const [board,expected] of Object.entries(roster.counts)){
      const observed=boards.get(board),record=quality.boardCoverage[board];
      if(!observed||record?.eligible!==true||record.observed!==observed||record.expected!==expected||
        record.coverage!==+(observed/expected).toFixed(4)||record.coverage<q.minCoverage)return null;
    }
  }
  // todayBeta uses the dated mean after close. It must not become a live
  // sentiment input in a subsequent market session.
  const decisionEligible=now-q.oldestQuoteAt<=q.quoteWindowMs;
  if(!decisionEligible&&now<closeTime(day))return null;
  return {...summary,day,basisDay:day.replaceAll('-',''),isToday:true,upRatioBasis:basis,
    decisionEligible,breadthQuality:quality,recovered:!marketAcquisition,...restrictions};
}

function readBreadth(S,root,now){
  if(!verifiedBoardCoverage(S.roster,S.stocksAt))return null;
  try{
    const b=S.marketAcquisition?null:readBoundedJsonEvidence(path.join(root,'breadth.json'),
      {...options,maxBytes:64*1024*1024}).data?.[S.day];
    return measureBreadth(S,now,b);
  }catch{return null;}
}

// f70ee237 server.js 22293–22320, 22339–22345, 22455–22469. Only the
// supplier qdate and audited tc are used here. No fallback dates or grant.
function attachLimits(S,root,now=Date.now()){
  try{
    const day=S?.day;
    if(!tradeDay(day)||chinaDay(now)!==day||!path.isAbsolute(root))return S;
    const breadth=readBreadth(S,root,now);
    if(breadth)S={...S,breadth};
    const bundles=dailyCaptures(root,day,now);
    if(!bundles?.length)return S;
    S=attachReports(S,root,now,bundles,readResponse);
    S=require('./fund-input').attachFunds(S,root,now,bundles,readResponse);
    const capture=latestCapture(bundles);
    if(!capture||S.ztPoolFetchedAt>=capture.ref.receivedAt)return S;
    const body=response(root,capture,day,now);
    if(!body)return S;
    const rows=members(body,capture,day),receivedAt=capture.ref.receivedAt;
    const meta=auditLimitPoolRows(rows,{totalCount:body.tc,tradeDate:day,receivedAt});
    if(!meta.providerComplete||rows.some(r=>!(r.price>0)))return S;
    const review=mergeLimitReviewPools({eastmoneyRows:rows,eastmoneyMeta:meta,tradeDate:day,
      isStrategyExcluded:r=>!A.countsInZtTally(r.name),isRecommendationExcluded:r=>A.isJunkName(r.name)});
    const ztPool=A.ztTallyOf(rows),removed=A.ztDroppedOf(rows),ztDay=day.replaceAll('-','');
    const next={...S,ztPool,ztDay,ztDayProbed:true,ztPoolFetchOk:true,ztPoolFetchedAt:receivedAt,
      brokenPool:require('./market-risk-boards').brokenPool(root,capture,day,now,readResponse),
      ztPoolSourceStatus:{status:'ready',sourceTradeDate:day,requestedTradeDate:day,receivedAt,
        rawHash:capture.ref.sha256,evidenceHash:capture.hash,...restrictions},
      ztReviewPool:review.rows,ztReviewPoolMeta:review.meta,ztCodes:new Set(ztPool.map(r=>r.code)),
      ztObservationOnly:true,ztExcluded:{day:ztDay,count:removed.length,items:removed},
      ztBySector:null,ztGroupingSource:null,mainline:null};
    const source=presealPool(next,day,now);
    return source&&!source.pending&&limitMapReceipt(next,now)?next:S;
  }catch{return S;}
}
module.exports={attachLimits,files,measureBreadth};
