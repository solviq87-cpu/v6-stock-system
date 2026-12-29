import {sha256Hex} from './muse-p3bc21-authority.mjs';
import {isRejectedOk,readableSection} from './muse-wiring-state.mjs';
import {alignedQuantScope,liveMatchPageIssue} from './close-scan-panel.mjs';
export function poolArchiveDate(value){
 if(typeof value!=='string'||!/^(?:\d{8}|\d{4}-\d{2}-\d{2})$/.test(value))return null;
 const day=value.replace(/^(\d{4})(\d{2})(\d{2})$/,"$1-$2-$3"),at=Date.parse(day+'T00:00:00Z');
 return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===day?day:null;
}
export function closedPoolArchiveState(data={},target) {
 const day=poolArchiveDate(data.snapshotDay),closedDay=poolArchiveDate(target);
 if(target!=null&&target!==''&&!closedDay||data.snapshotDay!=null&&data.snapshotDay!==''&&!day)return {state:'date-conflict',day};
 if(!closedDay)return {state:data.isSnapshot||data.snapshotRetained?'undated':'live',day};
 if(data.freezeUnavailable===true)return {state:'unavailable',day};
 if(!day)return {state:'undated',day};
 return {state:day===closedDay?'same-session':day<closedDay?'historical':'date-conflict',day};
}
// Retention proves that a response was stored, not that every candidate was evaluated.
// Inspect the raw array before rowsFrom discards malformed securities.
export function verifiedEmptyPool(data,key,archive,now=Date.now()){
 if(publicationVeto(data,key))return false;
 const matches=key==='matches';
 if(!data||['day','tradeDate'].some(k=>data[k]!=null&&poolArchiveDate(data[k])!==archive?.day))return false;
 if(key==='shortline'){
  if(!archive?.day||!['live','same-session'].includes(archive.state)||poolArchiveDate(data.snapshotDay)!==archive.day||
     data.zeroHitsVerified!==true||data.completeForScope!==true||data.scope!=='shortline-published-candidates'||
     data.ran!==true||data.judged!==true||data.count!==0||data.totalScanned!==data.screening?.submitted||
     data.scanCoverage!=null||['undecided','undetermined','unjudged','withoutInputs','unresolved','missingInputs',
       'reportedHits','totalStocks','totalSignals'].some(k=>k in data&&data[k]!==0)||
     !Array.isArray(data.candidates)||data.candidates.length||data.screening?.unjudged!==0||
     !Array.isArray(data.screening.heightExclusions)||!data.screening.heightExclusions.length)return false;
  try{return !!shortlineExpiry(data,now);}catch{return false;}
 }
 if(key==='quant'&&data.offset!=null&&data.offset!==0)return false;
 if(matches&&(liveMatchPageIssue(data)||data.totalStocks!==0||data.totalSignals!==0))return false;
 if(!archive?.day||!['live','same-session'].includes(archive.state)||
    poolArchiveDate(data?.snapshotDay)!==archive.day||data.completeForScope!==true||
    data.freezeUnavailable||data.boardFallback||data.completeForBoard===false||
    isRejectedOk(data)||data.error||data.status&&data.status!=='ok'||
    ((!matches||data.count!=null)&&data.count!==0)||!Array.isArray(data.items)||data.items.length!==0||data.hasMore)return false;
 if(key==='auction'){
  const a=data.auctionEvidence,s=data.screening;
  if(!a||a.eligibleForAuctionEvidence!==true||a.stale!==false||withdrawnReceipt(a)||
     poolArchiveDate(a.auctionDay)!==archive.day||poolArchiveDate(a.stockSnapshotDay)!==archive.day||
     data.zeroHitsVerified!==true||data.candidateCount!==0||s?.unjudged!==0||
     !countOK(s.policy)||!countOK(s.outside)||s.policy+s.outside!==data.totalScanned||data.totalScanned<=0)return false;
 }
 // A generic completion flag cannot override the pool's own unresolved inputs.
 const momentum=data.momentumScope,wash=data.washCoverage;
 if(momentum&&(momentum.zeroHitsVerified!==true||momentum.undetermined!==0||
    momentum.qualified!==0||momentum.missingInputs!==0||poolArchiveDate(momentum.day)!==archive.day))return false;
 if(wash&&(wash.undatedFunds||wash.receivedRows!=null&&!alignedWashCount(data,archive.day)||wash.unjudged!==0||wash.matched!==0||!Number.isSafeInteger(wash.judged)||wash.judged<=0))return false;
 const coverage=data.scanCoverage;
 // Explicit negatives override a retained complete flag, including
 // contradictory results supplied by a previous board or page.
 for(const v of [data,coverage]){
  if(v===undefined)continue;
  if(!v||typeof v!=='object'||Array.isArray(v)||
     ['ran','judged','completeForScope','zeroHitsVerified'].some(k=>k in v&&v[k]!==true)||
     ['undecided','undetermined','unjudged','withoutInputs','unresolved','missingInputs','reportedHits','totalStocks','totalSignals']
       .some(k=>k in v&&v[k]!==0)||
     v.retracted||v.revoked||v.sourceConflict||v.simulated||v.pending||v.stale||v.conflict||v.withdrawn||v.locked||v.partial||v.nextCursor||v.hasMore||
     v.error||isRejectedOk(v)||v.status&&v.status!=='ok'||v.boardFallback||v.completeForBoard===false||
     ['evaluated','scanned','totalScanned'].some(k=>k in v&&(!Number.isSafeInteger(v[k])||v[k]<=0))||
     ['items','rows','candidates'].some(k=>k in v&&(!Array.isArray(v[k])||v[k].length)))return false;
 }
 if(key!=='quant'&&!matches)return data.ran===true&&data.judged===true;
 return (matches||data.board==='all')&&coverage?.zeroHitsVerified===true&&coverage.completeForScope===true&&
  alignedQuantScope(data)&&
  coverage.listedWithoutSource===0&&coverage.outsideListing===0&&coverage.outsideBoard===0&&
  coverage.expectedListed===coverage.receivedRows&&coverage.excludedOutsideListing===0&&
  /^[a-f0-9]{64}$/.test(coverage.rosterHash)&&
  Number.isSafeInteger(coverage.stockSnapshotAt)&&coverage.stockSnapshotAt>0&&
  coverage.stockSnapshotAt<=data.asOf&&Number.isSafeInteger(data.asOf)&&data.asOf<8e15&&
  [coverage.stockSnapshotAt,data.asOf].every(at=>new Date(at+28800000).toISOString().slice(0,10)===archive.day);
}
// Recompute the two original quote identities with the publisher's
// quoteRecordId field order. A valid-looking 64-character string alone
// cannot bind a supplemental field to a security, price or receipt clock.
const countOK=n=>Number.isSafeInteger(n)&&n>=0;
export function receiptLayers(row){
 return [row,row?.quality,row?.feed,row?.feed?.quality,row?.sourceReceipt,row?.sourceReceipt?.quality];
}
const rejectedEvidence=v=>v&&(
 ['retracted','withdrawn','revoked','invalidated','superseded','expired','partial','stale','delayed','conflict',
  'sourceConflict','quoteSourceConflict','quoteConflict','simulated','mock','fixture','synthetic','testSample']
   .some(k=>v[k]!=null&&v[k]!==false)||
 ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt'].some(k=>v[k]!=null)||
 ['status','state','evidenceStatus','quoteStatus'].some(k=>typeof v[k]==='string'&&
  /^(?:invalid|unavailable|missing|partial|derived|unknown|withdrawn|retracted|revoked|conflict|delayed|expired|stale)$/i.test(v[k].trim())));
// A partial result may describe the rows actually reviewed. An explicitly
// revoked input cannot certify a published count, even on a retained page.
const withdrawnReceipt=source=>receiptLayers(source).some(v=>v&&typeof v==='object'&&(
 ['withdrawn','retracted','revoked','invalidated','superseded','expired','sourceConflict','quoteSourceConflict','conflict']
  .some(k=>v[k]!=null&&v[k]!==false)||
 ['withdrawnAt','retractedAt','revokedAt','invalidatedAt','supersededAt','expiredAt'].some(k=>v[k]!=null)||
 ['status','state','evidenceStatus','quoteStatus','feedStatus'].some(k=>typeof v[k]==='string'&&
   /^(?:withdrawn|retracted|revoked|invalidated|superseded|expired|conflict(?:ing)?)$/i.test(v[k].trim()))));
export function publicationVeto(data,key){
 if(key==='auction')return withdrawnReceipt(data);
 if(!['quant','matches','intraday','wash'].includes(key))return false;
 const scope=key==='intraday'?data?.momentumScope:key==='wash'?data?.washCoverage:data?.scanCoverage;
 return withdrawnReceipt(data)||withdrawnReceipt(scope)||
   key==='wash'&&Array.isArray(data?.items)&&data.items.some(row=>
     withdrawnReceipt(row?.washInputs)||withdrawnReceipt(row?.repairSignal));
}
export function originalMomentumSpeed(row,publishedAt=Date.now()){
 const p=row?.speedObservation;
 if(!p||!countOK(publishedAt)||!countOK(row.quoteAt)||!row.quoteAt||row.quoteAt>=8e15||
    !countOK(row.receivedAt)||row.receivedAt<row.quoteAt||row.receivedAt>publishedAt||
    !countOK(p.receivedAt)||p.receivedAt<row.quoteAt||p.receivedAt>publishedAt||
    ![true,false].includes(p.supplemented)||p.windowMs!=null||p.kind!=='native'||p.field!=='f22'||p.unit!=='percent'||
    p.source!=='eastmoney'||p.quoteAt!==row.quoteAt||p.code!==row.code||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||
    !Number.isFinite(row.price)||row.price<=0||p.price!==row.price||p.priceBasis!=='unadjusted'||row.priceBasis!==p.priceBasis||
    !Number.isFinite(p.value)||p.value<0||+p.value.toFixed(2)!==row.speed||row.fieldIssues?.f22||p.fieldIssues?.f22||
    !['eastmoney','tencent'].includes(row.quoteSource)||!p.supplemented&&
     (row.quoteSource!==p.source||p.receivedAt!==row.receivedAt))return false;
 const day=new Date(row.quoteAt+28800000).toISOString().slice(0,10);
 if([row,p,row.quality,row.feed,p.quality,p.feed].some(v=>v&&(rejectedEvidence(v)||
    v.symbol!=null&&v.symbol!==row.code||v.tradeDate!=null&&poolArchiveDate(v.tradeDate)!==day||
    ['knownAt','firstKnownAt','availableAt','capturedAt','revisedAt','recordedAt'].some(k=>v[k]!=null&&
      (!countOK(v[k])||v[k]<row.quoteAt||v[k]>publishedAt)))))return false;
 const id=(source,receivedAt)=>sha256Hex(JSON.stringify([row.code,row.quoteAt,receivedAt,source,row.priceBasis,row.price]));
 return p.priceRecordId===id(row.quoteSource,row.receivedAt)&&p.recordId===id(p.source,p.receivedAt);
}
function alignedMomentumCount(data,day){
 const c=data.momentumScope,at=data.stockSnapshotAt;
 if(!c)return data.snapshotRetained===true; // Unmodified historical reports remain descriptive.
 if(poolArchiveDate(c.day)!==day||!countOK(at)||at<1||at>=8e15||!countOK(data.asOf)||data.asOf<at||
    new Date(at+28800000).toISOString().slice(0,10)!==day||
    ![c.receivedRows,c.invalidQuote,c.eligibleQuotes,c.policyExcluded,c.outsideBoard,c.inScope,c.missingInputs,
      c.ruleExcluded,c.undetermined,c.qualified,c.missingSpeed].every(countOK)||
    c.invalidQuote!==data.invalidQuote||c.receivedRows!==c.invalidQuote+(c.outsideRows??0)+c.eligibleQuotes||
    c.outsideRows!=null&&!countOK(c.outsideRows)||c.eligibleQuotes!==c.policyExcluded+c.outsideBoard+c.inScope||
    c.inScope!==c.ruleExcluded+c.undetermined+c.qualified||c.qualified!==data.total||data.count>c.qualified||
    c.missingSpeed>c.undetermined||c.undetermined>c.missingInputs||c.missingInputs>c.inScope)return false;
 const roster=[c.expectedListed,c.listedWithoutSource,c.outsideListing,c.outsideRows];
 if(c.rosterHash!=null||roster.some(v=>v!=null)){
  if(!/^[a-f0-9]{64}$/.test(c.rosterHash)||!roster.every(countOK)||!c.expectedListed||
     c.outsideListing>c.outsideRows||c.expectedListed-c.listedWithoutSource<c.eligibleQuotes||
     c.expectedListed-c.listedWithoutSource>c.receivedRows-c.outsideRows)return false;
 }
 if(c.validUntil!=null&&(!countOK(c.validUntil)||c.validUntil<data.asOf||c.validUntil>at+600000))return false;
 const gates=['pct','speed','turnover','amount','floatCap'];
 if(!gates.every(k=>countOK(c.excludedBy?.[k]))||gates.reduce((n,k)=>n+c.excludedBy[k],0)!==c.ruleExcluded)return false;
 if(c.pendingInputs!=null){
  const rows=c.pendingInputs;
  if(!Array.isArray(rows)||rows.length!==c.undetermined||new Set(rows.map(r=>r?.code)).size!==rows.length||
     rows.some(r=>!r||typeof r.code!=='string'||!/^\d{6}$/.test(r.code)||data.items.some(q=>q.code===r.code)||
       rejectedEvidence(r)||!countOK(r.quoteAt)||r.quoteAt===0||!countOK(r.receivedAt)||r.quoteAt>r.receivedAt||
       r.receivedAt>at||r.quoteAt+600000<(c.validUntil??data.asOf)||new Date(r.quoteAt+28800000).toISOString().slice(0,10)!==day||
       !Array.isArray(r.missing)||!r.missing.length||r.missing.some(k=>!gates.includes(k))||
       new Set(r.missing).size!==r.missing.length)||
     rows.filter(r=>r.missing.includes('speed')).length!==c.missingSpeed)return false;
 }
 return data.items.every(r=>originalMomentumSpeed(r,at)&&
   new Date(r.quoteAt+28800000).toISOString().slice(0,10)===day);
}
// A wash publication keeps three distinct counts: all matches, retained
// top rows and the page sent to this reader. Tracking an earlier repair is
// allowed outside today's screen, so deep may be larger than eligible.
function alignedWashCount(data,day){
 const c=data.washCoverage;
 if(!c||c.receivedRows==null)return data.snapshotRetained===true;
 const at=c.stockSnapshotAt,end=c.publishedAt;
 const sameDay=t=>countOK(t)&&t>0&&t<8e15&&new Date(t+28800000).toISOString().slice(0,10)===day;
 if(c.undatedFunds||!sameDay(at)||!sameDay(data.asOf)||!sameDay(end)||at>data.asOf||end<data.asOf||
    at!==data.stockSnapshotAt||c.stockSnapshotVersion!==data.stockSnapshotVersion||
    !/^[a-f0-9]{64}$/.test(c.stockSnapshotVersion)||poolArchiveDate(data.day)!==day||
    ![c.receivedRows,c.invalidIdentifiers,c.duplicateRows,c.ambiguousSymbols,c.uniqueSymbols,c.boardSymbols,
      c.eligible,c.excluded,c.belowCap,c.matched,c.retained,c.deep,c.judged,c.unjudged,
      data.nWash,data.nAcc,data.nBreak,data.keptFlow,data.total].every(countOK)||
    c.receivedRows!==c.invalidIdentifiers+c.duplicateRows+c.uniqueSymbols||c.ambiguousSymbols>c.duplicateRows||
    c.ambiguousSymbols>c.uniqueSymbols||c.boardSymbols>c.uniqueSymbols||c.belowCap>c.excluded||
    c.boardSymbols!==c.matched+c.excluded+c.unjudged||c.eligible>c.boardSymbols||data.total>c.eligible||
    c.matched>c.eligible||c.matched!==data.nWash+data.nAcc||c.matched<data.nBreak||
    c.matched<data.count||c.retained!==data.count||c.judged!==data.scanned||c.judged>c.deep||
    c.judged<data.keptFlow||data.keptFlow<c.matched)return false;
 const total=(obj,fields)=>fields.every(k=>countOK(obj?.[k]))?fields.reduce((n,k)=>n+obj[k],0):null;
 if(total(c.reasons,['quote','sector','history','funds','deferred','error'])!==c.unjudged||
    total(c.sectorGaps,['membership','heat','market'])!==c.reasons.sector||
    c.unjudged>0&&(data.completeForScope!==false||data.status!=='partial'))return false;
 return data.items.every(row=>{
  const v=row.washInputs,p=row.repairSignal;
  if(!v||!p||[row,v,p].some(rejectedEvidence)||v.code!==row.code||p.code!==row.code||
     !['吸筹','洗盘'].includes(row.signal)||v.price!==row.price||v.pct!==row.pct||v.amount!==row.amount||
     ![v.price,v.pct,v.amount,v.turnover,v.floatCap].every(Number.isFinite)||v.price<=0||v.floatCap<4e9||
     !sameDay(row.quoteAt)||!sameDay(row.receivedAt)||row.receivedAt>at||row.quoteAt>row.receivedAt||
     p.lifecycle!=='active'||p.signalId!==v.signalId||typeof p.signalId!=='string'||!p.signalId||
     !countOK(v.bars)||v.bars<15||!poolArchiveDate(v.firstDay)||!poolArchiveDate(v.lastDay)||
     v.firstDay>=v.lastDay||v.lastDay>day||!countOK(v.historyReceivedAt)||!v.historyReceivedAt||
     !sameDay(v.checkedAt)||v.historyReceivedAt>v.checkedAt||v.checkedAt>end||v.checkedAt<data.asOf)return false;
  return !row.researchOnly&&sameDay(v.flowAt)&&sameDay(v.flowReceivedAt)&&
    v.flowAt<=v.flowReceivedAt&&v.flowReceivedAt<=v.checkedAt&&v.checkedAt-v.flowAt<=15000;
 });
}
// The publisher may retain a longer top list than the one sent to this
// reader. Its count describes that list, never the entire screened universe.
export function poolReportedCount(data,key,archive){
 if(!data||publicationVeto(data,key))return null;
 const {items}=data;
 if(Array.isArray(items)&&['quant','matches','intraday','wash'].includes(key)&&items.some(withdrawnReceipt))return null;
 const count=key==='matches'?data.totalStocks:data.count;
 if(key==='matches'&&liveMatchPageIssue(data))return null;
 if(key==='quant'){
  // Keep a retained legacy publisher's positive report descriptive. No
  // such report can prove zero, completeness or the size of a board subset.
  const legacy=data.scanCoverage==null&&data.snapshotRetained===true&&count>0&&
    data.completeForScope!==true&&data.completeForBoard!==false&&data.totalScanned==null;
  if(!legacy&&!alignedQuantScope(data)||!Array.isArray(items)||data.offset!=null&&data.offset!==0||
    data.hasMore!=null&&data.hasMore!==(items.length<count)||
    data.limit!=null&&(!Number.isSafeInteger(data.limit)||data.limit<1||items.length!==Math.min(count,data.limit))||
    [data.snapshotDay,data.tradeDate,data.day].some(d=>d!=null&&poolArchiveDate(d)!==archive?.day))return null;
  const at=data.scanCoverage?.stockSnapshotAt;
  if(items.some(r=>r?.receivedAt!=null&&(!Number.isSafeInteger(r.receivedAt)||r.receivedAt<=0||at!=null&&r.receivedAt>at)||
     r?.quoteAt!=null&&(!Number.isSafeInteger(r.quoteAt)||r.quoteAt<=0||r.quoteAt>=8e15||r.quoteAt>(r.receivedAt??at)||
      new Date(r.quoteAt+28800000).toISOString().slice(0,10)!==archive?.day)))return null;
 }
 if(!archive?.day||archive.state==='date-conflict'||data.freezeUnavailable||isRejectedOk(data)||data.error||
    data.locked||data.stale||data.conflict||data.withdrawn||!Number.isSafeInteger(count)||count<0||
    !Array.isArray(items)||count<items.length||count>0&&!items.length)return null;
 if(!count)return verifiedEmptyPool(data,key,archive)?0:null;
 if(new Set(items.map(r=>r?.code)).size!==items.length||items.some(r=>typeof r?.code!=='string'||!/^\d{6}$/.test(r.code)||
    r.conflict||r.quoteSourceConflict||r.sourceConflict||r.withdrawn||r.retracted||r.revoked||r.invalidated||
    [r.tradeDate,r.poolDay,r.sourceTradeDate].some(d=>d!=null&&poolArchiveDate(d)!==archive.day)))return null;
 if(key==='intraday'&&!alignedMomentumCount(data,archive.day)||key==='wash'&&!alignedWashCount(data,archive.day))return null;
 const matched=key==='wash'?data.washCoverage?.matched:data.momentumScope?.qualified;
 if(matched!=null&&(!Number.isSafeInteger(matched)||matched<count))return null;
 return count;
}
// Daily models are research only. Keep the producer's original availability
// clock and any shorter supplier deadline. Closed snapshots retain their
// original observation time and cannot grant live quote permissions.
const dailyInstant=v=>{
 if(typeof v==='string'&&/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(v)&&poolArchiveDate(v.slice(0,10)))v=Date.parse(v);
 return Number.isSafeInteger(v)&&v>=Date.UTC(1990,0,1)&&v<Date.UTC(2100,0,1)?v:null;
};
const dailyNegative=/^(?:withdrawn|retracted|invalidated|superseded|revoked|expired|conflict(?:ing)?|invalid|unavailable|failed|incomplete|partial|missing)$/i;
export function dailyPublicationWindow(state,key,now=Date.now()){
 const basis=state[key+'Basis'],pub=basis?.publication,at=pub?.scannedAt??now;
 const historical=state.marketFrozen||state.isSnapshot||state.dashboard?.isSnapshot;
 const invalid={invalid:true,message:'日线扫描原件已失效，请重新读取。'};
 if(state.dailyPoolRuns?.[key]==='unavailable'||!Number.isSafeInteger(at)||at<=0||at>now)return invalid;
 let deadline=Infinity;
 function valid(source,code,day){
  for(const v of receiptLayers(source)){
   if(!v||typeof v!=='object')continue;
   if(Array.isArray(v)||v.complete===false||v.valid===false||v.currentSourceConfirmed===false||
      ['code','symbol'].some(k=>v[k]!=null&&v[k]!==code)||
      ['tradeDate','sourceTradeDate'].some(k=>v[k]!=null&&poolArchiveDate(v[k])!==day)||
      ['retracted','withdrawn','revoked','invalidated','superseded','expired','partial','conflict',
       'sourceConflict','quoteSourceConflict','quoteConflict','simulated','mock','fixture','synthetic','testSample']
       .some(k=>v[k]===true||v[k]===1||v[k]==='true')||
      ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt'].some(k=>v[k]!=null)||
      ['status','state','feedStatus','evidenceStatus','quoteStatus'].some(k=>dailyNegative.test(String(v[k]??'').trim()))||
      ['knownAt','firstKnownAt','availableAt','recordedAt','publishedAt','capturedAt','revisedAt','firstObservedAt',
       'receivedAt','retrievedAt','observedAt','asOf','quoteAt','vendorQuoteAt','quoteTimestamp','quoteAvailableAt']
       .some(k=>v[k]!=null&&(!dailyInstant(v[k])||dailyInstant(v[k])>at)))return false;
   for(const k of ['expiresAt','validUntil'])if(v[k]!=null){
    const t=dailyInstant(v[k]);
    if(t==null||t<=(historical?at:now))return false;
    deadline=Math.min(deadline,t);
   }
  }
  return true;
 }
 if(!valid(basis,null,poolArchiveDate(pub?.tradeDate))||!valid(pub,null,poolArchiveDate(pub?.tradeDate)))return invalid;
 if(Array.isArray(state[key]))for(const r of state[key]){
  const e=r?.researchEvidence,code=r?.code??r?.symbol??e?.code,day=poolArchiveDate(e?.tradeDate??r?.tradeDate);
  if(!r||!valid(r,code,day)||!valid(e,code,day))return invalid;
 }
 return !historical&&Number.isFinite(deadline)?{deadline,message:invalid.message}:{};
}
// screened is the number selected before truncation, not the input count.
// Steady-up uses the model only to order hits, never to reject a symbol.
export function dailyEmptyReceipt(state,key,now=Date.now()){
 const run=state.dailyPoolRuns?.[key],basis=state[key+'Basis'];
 if(!Array.isArray(state[key])||state[key].length||dailyPublicationWindow(state,key,now).invalid)return null;
 if(run==='not-run'&&!basis)return {ran:false,status:'not-run',processScope:true};
 if(run==='computing')return {status:'computing'};
 const p=basis?.publication,day=poolArchiveDate(basis?.day);
 if(run!=='empty'||!day||basis.stale!==false||poolArchiveDate(basis.expect)!==day||
    !Number.isSafeInteger(p?.scannedAt)||p.scannedAt<=0||p.scannedAt>now||
    !Number.isSafeInteger(p.scanned)||p.scanned<=0||basis.freshN!==p.scanned||basis.totalN!==p.scanned||
    p.unjudged!==0||p.excluded!==p.scanned||p.screened!==0||!Array.isArray(p.codes)||p.codes.length||
    !Array.isArray(p.reasons)||!p.skipped||p.reasons.length!==Object.keys(p.skipped).length||
    !p.reasons.every(r=>r?.label&&Number.isSafeInteger(r.count)&&r.count>0&&p.skipped[r.key]===r.count)||
    new Set(p.reasons.map(r=>r.key)).size!==p.reasons.length||
    p.reasons.reduce((n,r)=>n+r.count,0)!==p.scanned)return null;
 if(key!=='steadyUp'&&!(Number.isSafeInteger(p.n)&&p.n>0&&Number.isSafeInteger(p.ver)&&p.ver>0&&/^[a-f0-9]{64}$/.test(p.model)))return null;
 return {ran:true,judged:true,count:0,completeForScope:true,snapshotDay:day,totalScanned:p.scanned,asOf:p.scannedAt};
}
const boardDay=at=>countOK(at)&&at>0&&at<8e15?new Date(at+28800000).toISOString().slice(0,10):null;
const stockCode=code=>typeof code==='string'&&/^\d{6}$/.test(code);
// The retained event list includes out-of-pool sentinels. Neither its
// length nor a display filter is the denominator of the discovery rate.
export function presealExpiry(data,now=Date.now()){
 if(!data||data.marketFrozen||data.freezeUnavailable)return null;
 const c=data.presealScope,rows=data.items,day=poolArchiveDate(data.day);
 if(c==null&&!rows?.some?.(r=>r?.inPool!=null))return null;
 const invalid=()=>{throw Error('封板前哨的原池、提前发现数或留档时间无法核对。');};
 const clock=t=>countOK(t)&&t>0&&t<8e15&&t<=data.generatedAt&&
   new Date(t+28800000).toISOString().slice(0,10)===day;
 if(!c||!day||c.day!==day||data.snapshotDay!==day||!clock(data.generatedAt)||!clock(data.asOf)||
    data.generatedAt>now||data.canTrade!==false||data.canNotify!==false||!Array.isArray(rows)||
    ![c.providerRows,c.supplemented,c.eventStocks,c.poolEventStocks,c.priorStocks,data.sealedN,data.preN].every(countOK)||
    !data.sealedN||c.providerRows+c.supplemented!==data.sealedN||c.eventStocks!==rows.length||
    data.preN!==c.priorStocks||c.priorStocks>c.poolEventStocks||c.poolEventStocks>data.sealedN||
    data.preRate!==+(data.preN/data.sealedN*100).toFixed(1))invalid();
 let deadline=Date.parse(day+'T00:00:00+08:00')+86400000;
 const seen=new Set();
 let members=0,prior=0;
 for(const item of [data,c,...rows]){
  for(const r of receiptLayers(item)){
   if(r==null)continue;
   if(rejectedEvidence(r)||r.valid===false||r.currentSourceConfirmed===false||r.canTrade===true||r.canNotify===true||
      r.symbol!=null&&r.symbol!==item.code||r.code!=null&&r.code!==item.code||
      ['day','tradeDate','sourceTradeDate'].some(k=>r[k]!=null&&poolArchiveDate(r[k])!==day)||
      ['knownAt','firstKnownAt','publishedAt','asOf','receivedAt'].some(k=>r[k]!=null&&!clock(r[k])))invalid();
   for(const key of ['expiresAt','validUntil'])if(r[key]!=null){
    if(!countOK(r[key]))invalid();
    deadline=Math.min(deadline,r[key]+1);
   }
  }
 }
 for(const r of rows){
  if(typeof r?.code!=='string'||!/^\d{6}$/.test(r.code)||seen.has(r.code)||
     typeof r.inPool!=='boolean'||r.inPool&&r.result!=='封板'||r.firstSealAt!=null&&!clock(r.firstSealAt))invalid();
  seen.add(r.code);
  if(r.inPool)members++;
  if(r.priorAt!=null){
   if(!r.inPool||!clock(r.priorAt)||!(r.priorAt<r.firstSealAt)||!['竞价','起涨','冲板'].includes(r.priorVia))invalid();
   prior++;
  }else if(r.priorVia!=null)invalid();
 }
 if(members!==c.poolEventStocks||prior!==data.preN)invalid();
 const message='封板前哨的原批次已过期，请读取最新回执。';
 if(now>=deadline)throw Error(message);
 return {deadline,message};
}
export function shortlineScope(data){
 const s=data?.screening;
 if(s?.bound!==true||!Array.isArray(data.candidates)||
    ![s.submitted,s.qualified,s.excluded,s.unjudged,s.truncated].every(n=>Number.isSafeInteger(n)&&n>=0)||
    !s.submitted||s.submitted!==s.qualified+s.excluded+s.unjudged||
    data.candidates.length!==Math.min(10,s.qualified)||s.qualified!==data.candidates.length+s.truncated)return null;
 const reasons=s.reasons,labels={identity:'同股缺失或重复',quote:'原报价不符',security:'资格或风险限制',
  candidate:'入选依据冲突',board:'高度或周期待核',height:'亢奋期高位排除'};
 if(reasons!=null&&(typeof reasons!=='object'||Array.isArray(reasons)||
    !Object.entries(reasons).every(([k,n])=>Object.hasOwn(labels,k)&&countOK(n))||
    (reasons.height??0)!==s.excluded||Object.values(reasons).reduce((n,value)=>n+value,0)!==s.excluded+s.unjudged))return null;
 const detail=Object.entries(reasons??{}).map(([key,n])=>labels[key]+' '+n+' 条').join('，');
 return '原池送评 '+s.submitted+' 条 · 符合 '+s.qualified+' 条 · 排除 '+s.excluded+' 条 · 未判定 '+s.unjudged+' 条'+
  (s.truncated?' · 仅列前 10 条，另有 '+s.truncated+' 条未展示':'')+(detail?'。'+detail:'');
}
export function baseWindowClose(at){
 if(!Number.isSafeInteger(at)||at<=0||at>8e15)return null;
 const china=new Date(at+28800000),minute=china.getUTCHours()*60+china.getUTCMinutes();
 if(china.getUTCDay()===0||china.getUTCDay()===6)return null;
 const close=minute>=570&&minute<690?690:minute>=780&&minute<897?897:null;
 return close===null?null:Math.floor((at+28800000)/86400000)*86400000-28800000+close*60000;
}
function shortlineWindow(source,day,cutoff){
 let deadline=Infinity;
 for(const r of receiptLayers(source)){
  if(r==null)continue;
  if(rejectedEvidence(r)||r.currentSourceConfirmed===false||r.valid===false||r.complete===false||
     ['status','state','evidenceStatus','quoteStatus','feedStatus'].some(k=>typeof r[k]==='string'&&
      /^(?:incomplete|pending|failed|withdrawn|retracted|revoked|invalidated|superseded|expired|stale|invalid|unavailable|partial|missing|unknown)$/i.test(r[k].trim()))||
     r.pending||r.blocked||r.error||!readableSection(r)||r.canNotify===true||r.canTrade===true||
     r.isDelayed||r.readOnlyBackup||r.imported||r.excluded===true||r.baseAnalysisAllowed===false||
     ['quoteMode','mode','quoteSource','quoteProvider','feedStatus'].some(k=>typeof r[k]==='string'&&
      /(?:^|[-_:/.\s])(?:delay|delayed|demo|paper|backtest|replay(?:ed)?|cached?|cache-only|imported|synthetic|mock)(?:$|[-_:/.\s])/i.test(r[k]))||
     ['day','tradeDate','snapshotDay','sourceTradeDate'].some(k=>r[k]!=null&&poolArchiveDate(r[k])!==day)||
     ['knownAt','firstKnownAt','asOf','availableAt','observedAt','sourceObservedAt','revisedAt','capturedAt','publishedAt',
      'receivedAt','retrievedAt','recordedAt','quoteAvailableAt'].some(k=>r[k]!=null&&
       (!countOK(r[k])||!r[k]||r[k]>cutoff||new Date(r[k]+28800000).toISOString().slice(0,10)!==day)))
    throw Error('短线候选已失效或来源不一致。');
  for(const k of ['validUntil','expiresAt'])if(r[k]!=null){
   if(!countOK(r[k]))throw Error('短线候选截止时点无法核验。');
   deadline=Math.min(deadline,r[k]+1);
  }
 }
 return deadline;
}
function shortlineQuoteWindow(row,day){
 for(const record of receiptLayers(row)){
  if(record==null)continue;
  if(record.code!=null&&record.code!==row.code||record.symbol!=null&&record.symbol!==row.code||
     record.tradable===false||record.quoteScreeningVeto||record.isST||record.suspended||record.halt||
     record.riskBlocked||record.canOpen===false||['suspended','halted'].includes(record.tradeStatus)||
     ['quoteAt','vendorQuoteAt','quoteTimestamp'].some(k=>record[k]!=null&&record[k]!==row.quoteAt)||
     record.quoteSource!=null&&record.quoteSource!==row.quoteSource)
    throw Error('短线候选已失效或来源不一致。');
 }
 return Math.min(row.quoteAt+600001,shortlineWindow(row,day,row.evidenceAt));
}
// The only normal shortline exclusion is a reviewed high board during
// the euphoric phase. Check the original denominator and every skipped
// quote before calling the *submitted list* empty, never the full market.
function heightExclusionDeadline(data,day,close){
 const s=data.screening,e=data.evidence;
 const invalid=()=>{throw Error('短线高位排除的原始周期或逐股依据无法核对。');};
 if(data.cycle?.stage!=='亢奋期'||e?.day!==day||e.source!=='同花顺涨停聚焦'||e.scope!=='同花顺沪深主板、创业板和科创板池'||
    poolArchiveDate(e.priorDay)!==e.priorDay||!e.priorDay||e.priorDay>=day||
    !countOK(e.priorKnownAt)||e.priorKnownAt<Date.parse(e.priorDay+'T15:10:00+08:00')||e.priorKnownAt>data.generatedAt||
    !countOK(e.receivedAt)||boardDay(e.receivedAt)!==day||e.receivedAt>data.generatedAt||
    !countOK(e.priorCount)||!e.priorCount||!countOK(e.currentCount)||!e.currentCount||
    !Array.isArray(e.continued)||!e.continued.every(stockCode)||e.continued.length>Math.min(e.priorCount,e.currentCount)||
    new Set(e.continued).size!==e.continued.length||data.strongPositiveRate!==e.continued.length/e.priorCount||
    data.strongPositiveRate<0.25||typeof e.archiveHash!=='string'||!/^[a-f0-9]{64}$/.test(e.archiveHash)||
    data.sourceErrors?.some(r=>['archive','ths'].includes(r?.source)))invalid();
 let deadline=Math.min(e.receivedAt+600001,shortlineWindow(e,day,data.generatedAt),shortlineWindow(data.cycle,day,data.generatedAt));
 if(s.validUntil>=deadline)invalid();
 const rows=s.heightExclusions;
 if(rows==null&&data.zeroHitsVerified!==true)return deadline;
 if(s.excluded!==s.submitted||!Array.isArray(rows)||rows.length!==s.excluded||!rows.length||
    new Set(rows.map(r=>r?.code)).size!==rows.length)invalid();
 for(const [index,row] of rows.entries()){
  if(!stockCode(row?.code)||row.originalRank!==index+1||!countOK(row.boards)||row.boards<3||
     row.tradeDate!==day||row.evidenceAt!==s.finishedAt||baseWindowClose(row.quoteAt)!==close||
     !countOK(row.receivedAt)||row.receivedAt<row.quoteAt||row.receivedAt>s.stockSnapshotAt||
     typeof row.quoteSource!=='string'||!row.quoteSource.trim()||
     !countOK(row.validUntil)||row.validUntil<s.validUntil||row.validUntil>row.quoteAt+600000)invalid();
  deadline=Math.min(deadline,shortlineQuoteWindow(row,day));
 }
 return deadline;
}
export function shortlineExpiry(data,now=Date.now()){
 const s=data?.screening;
 if(data?.marketFrozen||data?.freezeUnavailable||!s?.bound&&!data?.candidates?.length)return null;
 const at=s?.stockSnapshotAt,close=baseWindowClose(now);
 const day=close&&new Date(close+28800000).toISOString().slice(0,10);
 const structured=s&&(s.reasons!=null||s.validUntil!=null||s.finishedAt!=null);
 if(!close||baseWindowClose(at)!==close||baseWindowClose(data.generatedAt)!==close||
    data.generatedAt<at||data.generatedAt>now||data.snapshotDay!==day.replaceAll('-','')||
    !shortlineScope(data)||typeof s.snapshotVersion!=='string'||!/^[a-f0-9]{64}$/.test(s.snapshotVersion)||
    data.canNotify!==false||data.canTrade!==false||data.liveCertified!==false||
    ['items','rows','stocks','pool','hits','list','top','picks','strong'].some(k=>data[k]!=null)||
    data.isSnapshot||data.snapshotRetained||data.boardFallback||data.nextCursor||data.hasMore||
    data.locked||data.hidden||data.status&&data.status!=='ok'||isRejectedOk(data)||
    [data.count,data.reportedCount,data.total].some(n=>n!=null&&n!==s.qualified)||
    data.zeroHitsVerified===true&&(s.qualified!==0||s.excluded!==s.submitted||!structured)||
    structured&&(!['candidatePool','preselect'].includes(s.source)||!s.reasons||
     !countOK(s.finishedAt)||s.finishedAt<at||s.finishedAt>data.generatedAt||
     !countOK(s.validUntil)||s.validUntil<at||s.validUntil>at+600000||s.validUntil>=close))
  throw Error('短线原池批次无法核验，入选数量待核。');
 let deadline=Math.min(close,at+600001,shortlineWindow(data,day,data.generatedAt),
   shortlineWindow(s,day,s.finishedAt??data.generatedAt)),lastRank=0;
 if(structured&&(s.excluded||s.heightExclusions!=null))
  deadline=Math.min(deadline,heightExclusionDeadline(data,day,close));
 const seen=new Set();
 for(const row of data.candidates){
  if(!row||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||seen.has(row.code)||
     row.tradeDate!==day||baseWindowClose(row.quoteAt)!==close||
     !Number.isSafeInteger(row.receivedAt)||!Number.isSafeInteger(row.evidenceAt)||
     row.quoteAt>row.receivedAt||row.receivedAt>at||at>row.evidenceAt||row.evidenceAt>data.generatedAt||
     row.canTrade!==false||row.canNotify!==false||structured&&
      (row.evidenceAt!==s.finishedAt||row.shortlineSource!==s.source||!countOK(row.originalRank)||
       row.originalRank<=lastRank||row.originalRank>s.submitted||!countOK(row.validUntil)||
       row.validUntil<s.validUntil||row.validUntil>row.quoteAt+600000||
       !Number.isFinite(row.price)||row.price<=0||!row.quoteSource||
       row.boards!=null&&!countOK(row.boards)||
       (data.cycle?.stage==null||data.cycle.stage==='亢奋期')&&(row.boards==null||row.boards>=3)))
    throw Error('短线入选依据与批次不一致，请重新读取。');
  seen.add(row.code);
  lastRank=row.originalRank;
  deadline=Math.min(deadline,shortlineQuoteWindow(row,day));
 }
 if(structured&&(s.truncated>0||s.omittedRanks!=null)){
  const bad=()=>{throw Error('短线入选顺序与未展示数量无法核对。');};
  if(!Array.isArray(s.omittedRanks)||s.omittedRanks.length!==s.truncated)bad();
  for(const rank of s.omittedRanks){
   if(!countOK(rank)||rank<=lastRank||rank>s.submitted)bad();
   lastRank=rank;
  }
 }
 const message='本批短线初筛已过期，请读取最新结果。';
 if(now>=deadline)throw Error(message);
 return {deadline,message};
}
export function boardLinkMatches(row,now=Date.now()){
 const link=row?.boardLink;
 if(!link||!stockCode(row.code)||row.code!==link.code||!row.sector||row.sector!==link.sector||
    !link.boardCode||typeof link.boardCode!=='string'||!link.tradeDate||
    link.researchOnly!==true||link.historicalMembershipVerified!==false||link.canNotify!==false||link.canTrade!==false||
    receiptLayers(link).some(rejectedEvidence)||
    row.quoteAt!==link.quoteAt||link.observedAt>now||row.receivedAt>link.observedAt||
    row.quoteAt>row.receivedAt||[row.quoteAt,row.receivedAt,link.observedAt].some(t=>boardDay(t)!==link.tradeDate)||
    [link.memberAt,link.receivedAt,link.leaderMemberAt,link.limitAt].some(t=>t!=null&&
      (boardDay(t)!==link.tradeDate||t>link.observedAt))||link.receivedAt!=null&&
      (link.memberAt>link.receivedAt||link.leaderMemberAt>link.receivedAt)||
    link.leaderCode!=null&&(!stockCode(link.leaderCode)||link.leaderCode===row.code))return false;
 if(link.status==='unverified')return true;
 return link.status==='observed'&&link.membershipSource==='eastmoney'&&link.memberAt!=null&&link.receivedAt!=null&&
   (row.secZT>0?link.leaderCode!=null&&link.leaderMemberAt!=null&&link.limitAt!=null:
    row.secZT===0&&link.leaderCode==null&&link.leaderMemberAt==null&&link.limitAt==null);
}
const exclusions={sealed:'已封板',returnRange:'涨幅范围外',namePolicy:'名称规则',securityPolicy:'证券资格',
 floatCapException:'流通市值及例外条件未满足',rankLimit:'分组名次',displayLimit:'展示上限',repeat:'跨组重复'};
export function boardCoverageLines(data){
 const c=data.quoteCoverage;
 if(!c)return [];
 const groups=Object.entries(c.excluded??{}).map(([k,codes])=>exclusions[k]+' '+codes.length);
 const observed=data.items.filter(r=>r.boardLink?.status==='observed').length;
 return ['按各板块返回的成分行统计，同一股票可能出现在多个板块。',
  '收到 '+c.members+' 行 · 匹配报价 '+c.matched+' 行 · 缺报价 '+c.missing+' 行 · 无法核验的板块 '+c.unavailableBoards+' 个',
  '匹配后未判定 '+c.unjudged+' 行 · 展示 '+c.selected+' 只，其中 '+observed+' 只有同日成分记录。',
  ...(groups.length?['排除及去重 · '+groups.join(' · ')]:[])];
}
export function boardPoolHeld(state,key,now=Date.now()){
 if(key!=='pre'&&key!=='buzhang')return false;
 const pool=state?.[key],c=pool?.quoteCoverage;
 if(state?.staleState?.[key]?.kind==='held'||pool?.boardHeld===true)return true;
 // Leave legacy archives intact. Never infer current membership from them.
 if(c?.selected===undefined&&pool?.baseResearchUntil===undefined&&
    !(Array.isArray(pool?.items)&&pool.items.some(r=>r?.boardLink)))return false;
 const at=pool.stockSnapshotAt,end=pool.baseResearchUntil,pub=pool.publishedAt,day=boardDay(at);
 const retained=state.marketFrozen||state.isSnapshot||state.dashboard?.isSnapshot;
 const revision=state.dashboard?.snapshotVersion??state.stocksVersion;
 if(!c||!Array.isArray(pool.items)||rejectedEvidence(pool)||!day||boardDay(pub)!==day||pub<at||pub>now||
    state.snapshotFieldDays?.[key]!=null&&poolArchiveDate(state.snapshotFieldDays[key])!==day||
    !/^[a-f0-9]{64}$/.test(pool.stockSnapshotVersion)||
    !retained&&(revision!=null&&revision!==pool.stockSnapshotVersion||state.stocksAt!=null&&state.stocksAt!==at)||
    (end!=null&&(!countOK(end)||end<pub||!retained&&end<now))||
    ![c.selected,c.members,c.matched,c.missing,c.unjudged,c.unavailableBoards].every(countOK)||
    c.members!==c.matched+c.missing||c.selected!==pool.items.length||c.selected>12||
    c.excluded!=null&&(typeof c.excluded!=='object'||Array.isArray(c.excluded)))return true;
 let excluded=0;
 for(const [k,codes] of Object.entries(c.excluded??{})){
  if(!Object.hasOwn(exclusions,k)||!Array.isArray(codes)||!codes.every(stockCode))return true;
  excluded+=codes.length;
 }
 if(c.matched!==excluded+c.selected+c.unjudged)return true;
 const seen=new Set();
 for(const row of pool.items){
  if(!boardLinkMatches(row,pub)||seen.has(row.code)||row.boardLink.tradeDate!==day||row.boardLink.observedAt<at||
     !Number.isFinite(row.price)||row.price<=0||row.receivedAt>at||row.quoteScreeningVeto===true||row.baseAnalysisAllowed===false||
     !countOK(end)||end>row.quoteAt+600000||
     receiptLayers(row).some(r=>r&&(rejectedEvidence(r)||r.symbol!=null&&r.symbol!==row.code||
       r.tradeDate!=null&&poolArchiveDate(r.tradeDate)!==day||
       ['firstKnownAt','knownAt','availableAt','recordedAt','capturedAt','revisedAt','quoteAvailableAt','asOf','observedAt','receivedAt'].some(k=>
        r[k]!=null&&(!countOK(r[k])||r[k]>at))||
       ['validUntil','expiresAt'].some(k=>r[k]!=null&&(!countOK(r[k])||r[k]<end)))))return true;
  seen.add(row.code);
 }
 return false;
}
export function emptyPoolOutcome(data,key,archive,now=Date.now()){
 if(data?.boardHeld)return {state:'unjudged',label:'未判定 · 板块或行情证据未就绪，暂不展示上轮候选'};
 if(verifiedEmptyPool(data,key,archive,now))return {state:'zero-hit',label:key==='shortline'?'原池送评范围内零命中':'本次已完成范围内零命中'};
 const unknown=label=>({state:'unjudged',label:'未判定 · '+label});
 if(archive?.state==='date-conflict')return unknown('归档日期冲突');
 if(data?.expired===true||data?.status==='expired'||data?.status==='stale'||data?.stale===true)
  return {...unknown('行情或扫描结果已过期'),reason:'expired'};
 if(archive?.state==='historical')return unknown('仅有旧交易日归档');
 if(data?.freezeUnavailable||archive?.state==='unavailable')return unknown('尚无该日策略归档');
 if(!data||data.error||isRejectedOk(data)||data.locked||data.stale||data.conflict||data.withdrawn||
    !Array.isArray(data.items)||data.items.length||data.rows?.length||data.count>0)return unknown('回执不完整或记录冲突');
 if(data.status==='computing'||data.pending)return unknown('本批次仍在计算');
 if((data.ran===false||data.status==='not-run')&&[undefined,'not-run','ok'].includes(data.status)&&
    (data.ran===undefined||data.ran===false)&&(data.judged===undefined||data.judged===false)&&
    !data.zeroHitsVerified&&!data.totalStocks&&!data.totalSignals&&!data.reportedHits&&
    !data.momentumScope&&!data.washCoverage&&!data.undetermined&&!data.unjudged&&!data.retracted&&!data.revoked&&
    !data.totalScanned&&!data.scanned&&!data.evaluated&&!data.completeForScope&&!data.scanCoverage&&!data.hasMore&&!data.nextCursor)
  return {state:'not-run',label:data.processScope?'本批次未运行（本次服务启动后）':'本批次未运行'};
 if(data.status==='not-ready')return unknown('本批次尚未发布');
 if(key==='auction'&&data.screening?.unjudged>0)return unknown('已扫描，仍缺判断输入');
 if(key==='auction'&&data.auctionEvidence?.stale)return unknown('竞价时点或当日覆盖待核实');
 return unknown(data.ran===true||data.totalScanned>0?'已运行，判定范围或输入不完整':'未取得完整扫描回执');
}

// Keep the server count distinct from the returned page and rendered cards.
export function poolReceiptLines(data,key,archive){
 const flag=v=>v===true?'是':v===false?'否':'未知';
 const count=poolReportedCount(data,key,archive);
 const gaps=key==='wash'&&data.washCoverage?.sectorGaps;
 const showGaps=gaps&&[gaps.membership,gaps.heat,gaps.market].every(n=>Number.isSafeInteger(n)&&n>=0)&&
   data.washCoverage.reasons?.sector>0&&gaps.membership+gaps.heat+gaps.market===data.washCoverage.reasons.sector;
 const scope=['all','main','gem'].includes(data.board)?({all:'全部市场',main:'主板',gem:'创业板'})[data.board]:'未核实';
 return [
  scope+' · '+(archive.state==='date-conflict'?'归档日期冲突':archive.day||'交易日待核验'),
  '接口报告数量 '+(count==null?'待核验':count+' 只')+' · 返回 '+(Array.isArray(data.items)?data.items.length+' 行':'未知')+' · 范围回退 '+flag(data.boardFallback),
  '收盘冻结 '+flag(data.marketFrozen)+' · 归档缺失 '+flag(data.freezeUnavailable)+' · 保留快照 '+flag(data.snapshotRetained),
  typeof data.note==='string'&&data.note.trim()?data.note:'未附策略说明',
  ...(key==='wash'&&count>0&&data.washCoverage?.receivedRows!=null?
     ['洗盘与吸筹共命中 '+data.washCoverage.matched+' 只 · 留存 '+count+' 只 · 未判定 '+data.washCoverage.unjudged+' 只']:[]),
  ...(showGaps?['板块未判定中，缺归属 '+gaps.membership+'、缺热度 '+gaps.heat+'、市场均幅不完整 '+gaps.market+'。']:[])
 ];
}
