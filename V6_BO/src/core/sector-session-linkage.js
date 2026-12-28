'use strict';
// Read-only join for the existing editor sector archive. No lookup, new
// observation, membership backfill, cross-concept sum or score is produced.
const {createHash}=require('node:crypto');
const {aShareCalendarDate}=require('./a-share-calendar');
const {matchesIndexLabel}=require('./public-market');
const {chinaMarketWindowHint}=require('./market-snapshot-quote-time');
const {quoteSourceIsLiveObservation,QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-observation-view');
const {auditLimitPoolRows}=require('./limit-review-pool');
const {validResearchContext,sameResearchBatch,invalidResearchDeclaration}=require('./market-research-context');
const id=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const code=value=>typeof value==='string'&&/^\d{6}$/.test(value);
const pct=value=>Number.isFinite(value)&&Math.abs(value)<=100;
const hash=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const dayAt=(at,day,cutoff)=>Number.isSafeInteger(at)&&at>0&&at<=cutoff&&aShareCalendarDate(at)===day;
const flags={researchOnly:true,canTrade:false,canNotify:false,canTrain:false,verifiedLive:false,
  weightsChanged:false,rankingModified:false,fullMarketCertified:false};
const INDEX={ '1.000001':'sh000001','0.399001':'sz399001','0.399006':'sz399006','1.000688':'sh000688' };
function effective(value,day,knownBy,asOf){
 return !!value&&validResearchContext(value,day,knownBy)&&
   [value,value.quality,value.feed].every(v=>!v||!invalidResearchDeclaration(v,asOf));
}
function validArchive(archive,day,asOf){
 const c=archive?.current;
 if(!c||archive.provider!=='eastmoney-current-board-members'||c.provider!==archive.provider||c.source!=='eastmoney'||
    c.collectionMode!=='current-provider-snapshot'||c.historicalMembershipVerified!==false||
    c.tradeDate!==day||c.requestedDate!==day||c.dailyHistoryEligible!==true||c.dailyHistoryAdmission?.eligible!==true||
    !dayAt(c.startedAt,day,c.retrievedAt)||!dayAt(c.retrievedAt,day,c.recordedAt)||!dayAt(c.recordedAt,day,asOf)||
    !validResearchContext(c,day,asOf)||!validResearchContext(archive,day,asOf)||
    Object.entries(flags).some(([k,v])=>k!=='fullMarketCertified'&&(archive[k]!==v||c[k]!==v))||!id(c.snapshotHash)||!Array.isArray(c.boards)||!c.boards.length||
    c.boards.length>6||archive.selection?.length!==c.boards.length||!Array.isArray(archive.rawRefs))return false;
 const classification=c.boards.map(b=>({category:b.category,code:b.code,name:b.name,members:b.members}));
 if(c.classificationVersion!=='eastmoney-current-members-v1:'+hash(classification))return false;
 // The derived classification is a projection of these exact board
 // records, including the original CNY fields. A matching label is not
 // sufficient to reattach a later membership or funding observation.
 const view=c.sectorCurrent;
 if(!effective(view,day,c.retrievedAt,asOf)||view.source!==c.provider||view.observedAt!==c.retrievedAt||
    view.classificationVersion!==c.classificationVersion||!Array.isArray(view.sectors)||view.sectors.length!==c.boards.length||
    !sameResearchBatch(c,view)||!archive.rawRefs.every(r=>!['members','catalogue'].includes(r?.kind)||effective(r,day,c.retrievedAt,asOf)))return false;
 const raw=(kind,key,digest,until)=>id(digest)&&archive.rawRefs.some(r=>r.kind===kind&&
   r.source==='eastmoney'&&r.code===key&&r.rawHash===digest&&
   dayAt(r.observedAt,day,until)&&r.observedAt>=c.startedAt);
 const ids=new Set(),industry=new Set();
 for(const [i,b] of c.boards.entries()){
  const selected=archive.selection[i],p=b.provenance,m=p?.membership,projected=view.sectors[i];
  if(![p,m,projected,b].every(v=>effective(v,day,c.retrievedAt,asOf))||
     !sameResearchBatch(b,p,m,projected,c)||
     ['code','name','category','quoteDate','quoteAt','changePct','membersObservedAt','mainNetInflow','amountCny']
       .some(k=>projected[k]!==b[k])||!Array.isArray(projected.members)||hash(projected.members)!==b.membershipFingerprint)return false;
  if(!['industry','concept'].includes(b.category)||!/^BK\d{4}$/.test(b.code)||ids.has(b.code)||
     !b.name?.trim()||b.category!==selected?.category||b.code!==selected.code||
     b.quoteDate!==day||!pct(b.changePct)||
     !dayAt(b.quoteAt,day,p?.quoteObservedAt)||!dayAt(p?.quoteObservedAt,day,c.retrievedAt)||
     !dayAt(b.membersObservedAt,day,c.retrievedAt)||b.membersObservedAt<c.startedAt||
     b.membershipComplete!==true||!Array.isArray(b.members)||!b.members.length||
     b.members.length!==m?.declaredTotal||b.members.length!==m.fetchedCount||
     b.membershipFingerprint!==hash(b.members)||!Array.isArray(m.rawHashes)||!m.rawHashes.length||
     m.pages!==m.rawHashes.length||!m.rawHashes.every(h=>raw('members',b.code,h,b.membersObservedAt))||
     !Array.isArray(p.catalogueRawHashes)||!p.catalogueRawHashes.length||
     !p.catalogueRawHashes.every(h=>raw('catalogue',b.category,h,c.retrievedAt)))return false;
  ids.add(b.code);
  for(const [j,symbol] of b.members.entries()){
   if(!code(symbol)||j&&symbol<=b.members[j-1])return false;
   // Multiple concepts may overlap. Two primary industries cannot both
   // claim the same member in this one classification.
   if(b.category==='industry'){
    if(industry.has(symbol))return false;
    industry.add(symbol);
   }
  }
 }
 return true;
}
function sameDayTick(row,day,at,asOf){
 return dayAt(row?.quoteAt,day,row?.receivedAt)&&dayAt(row?.receivedAt,day,at)&&
   Number.isFinite(row.price)&&row.price>0&&pct(row.pct)&&effective(row,day,at,asOf)&&
   quoteSourceIsLiveObservation(row)&&row.suspended!==true&&row.halt!==true;
}
function indexRows(snapshot,day,asOf){
 if(!dayAt(snapshot?.at,day,asOf)||!validResearchContext(snapshot,day,asOf)||
    !Array.isArray(snapshot.items)||snapshot.items.length!==Object.keys(INDEX).length)return null;
 if(!sameResearchBatch(snapshot,...snapshot.items))return null;
 // Match the existing index feed's 15 s window during continuous trading.
 // During a break or after close, compare original quotes to each other,
 // never the time at which a historical page happens to be opened.
 const cutoff=chinaMarketWindowHint(asOf).continuousTradingWindowHint?asOf:Math.max(...snapshot.items.map(r=>r?.quoteAt));
 const indices=new Map();
 for(const row of snapshot.items){
  if(!sameDayTick(row,day,snapshot.at,asOf)||cutoff-row.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS||
     !Object.hasOwn(INDEX,row.code)||indices.has(row.code)||!matchesIndexLabel(INDEX[row.code],row.name)||
     !['sina-index','tencent-index'].includes(row.quoteSource)||row.quoteMode!=='index-observation')return null;
  const {code,name,pct,quoteAt,receivedAt,quoteSource}=row;
  indices.set(code,{code,name,pct,quoteAt,receivedAt,quoteSource,
    ...(row.validUntil!=null?{validUntil:row.validUntil}:{}),...(row.expiresAt!=null?{expiresAt:row.expiresAt}:{})});
 }
 return Object.keys(INDEX).map(k=>indices.get(k));
}
function originalLimitPool(state,day,asOf){
 const {ztReviewPoolMeta:meta,ztReviewPool:rows,ztPoolSourceStatus:receipt}=state;
 // The review union may include CLS or reconstructed close records. Only
 // the complete same-day Eastmoney response can support this specific rate.
 if(state.ztDay!=null&&String(state.ztDay).replaceAll('-','')!==day.replaceAll('-','')||
    state.ztPoolFetchOk!==true||receipt?.status!=='ready'||receipt.requestedTradeDate!==day||
    receipt.sourceTradeDate!==day||receipt.receivedAt!==state.ztPoolFetchedAt||!dayAt(receipt.receivedAt,day,asOf)||
    !validResearchContext(receipt,day,asOf)||meta?.tradeDate!==day||meta.status!=='ready'||
    !Array.isArray(rows)||meta.rowCount!==rows.length||!Array.isArray(meta.sources))return null;
 // A missing companion feed can make the union partial. It cannot erase
 // either a complete EM-only receipt or an explicit union-level withdrawal.
 const {partial,...header}=meta;
 if(!validResearchContext(header,day,asOf)||[header,receipt].some(v=>v.currentSourceConfirmed===false||
    v.heldRecord||v.heldSources?.includes('eastmoney')||v.retainedSources?.includes('eastmoney')))return null;
 const providers=meta.sources.filter(r=>r?.source==='eastmoney');
 const p=providers[0];
 if(providers.length!==1||p.status!=='available'||p.providerComplete!==true||p.tradeDate!==day||
    p.receivedAt!==receipt.receivedAt||!validResearchContext(p,day,asOf)||!sameResearchBatch(p,receipt,meta)||p.currentSourceConfirmed===false||p.retainedRecordCount>0)return null;
 const originals=rows.filter(r=>r?.src==='em');
 const audit=auditLimitPoolRows(originals,p);
 if(!audit.providerComplete||!originals.length||p.totalCount!==originals.length||
    p.fetchedCount!==originals.length||p.uniqueCount!==originals.length||p.duplicateCount!==0||p.invalidCount!==0)return null;
 const set=new Set();
 if(!sameResearchBatch(header,p,receipt,...originals))return null;
 for(const row of originals){
  const fact=row.factEvidence,research=row.researchEvidence;
  if(row.heldSources?.includes('eastmoney')||row.recordStatus!=null&&row.recordStatus!=='observed-provider-record'||
     fact!=null&&(fact.kind!=='provider-limit-up-pool-record'||fact.observedAt!==row.receivedAt)||
     research!=null&&research.receivedAt!==row.receivedAt||
     [fact,research].some(v=>v!=null&&(!effective(v,day,row.receivedAt,asOf)||v.source!==row.src||
       v.tradeDate!==day||v.code!=null&&v.code!==row.code))||!sameResearchBatch(row,fact,research,header,p,receipt))return null;
  if(row.tradeDate!==day||row.sourceTradeDate!==day||row.receivedAt!==p.receivedAt||
     row.currentSourceConfirmed!==true||row.heldRecord===true||row.sourceStatuses?.eastmoney!=='available'||
     !validResearchContext(row,day,asOf)||!sameResearchBatch(row,p,receipt))return null;
  set.add(row.code);
 }
 return {set,receivedAt:p.receivedAt};
}
// The catalogue quote has its own CNY estimate. A daily money-flow
// history may report a different value and cannot replace this raw row.
function catalogueFunds(board,indexAt){
 const p=board.provenance;
 if(p.units!=='vendor-CNY-unverified'||p.fundsMethod!=='vendor-order-size-estimate'||
    !Number.isFinite(board.mainNetInflow)||Math.abs(board.quoteAt-indexAt)>QUOTE_NOTIFY_MAX_AGE_MS)return null;
 return {mainNetInflow:board.mainNetInflow,units:p.units,fundsMethod:p.fundsMethod,
   quoteAt:board.quoteAt,receivedAt:p.quoteObservedAt,rawHashes:[...p.catalogueRawHashes]};
}
function sectorSessionLinkage(archive,state,asOf=Date.now()){
 const day=aShareCalendarDate(asOf),base={...flags,day,asOf,status:'unknown',boards:[],indices:[]};
 const missing=reason=>({...base,reason});
 try{
  if(!validArchive(archive,day,asOf))return missing('缺少同日完整成员原件，或板块归属发生冲突');
  if(!Array.isArray(state?.stocks)||!dayAt(state.stocksAt,day,asOf)||!id(state.stocksVersion))
    return missing('缺少同日行情批次或版本');
  const indices=indexRows(state.idxRt,day,asOf);
  if(!indices)return missing('四个指数的同日身份或原始时点不完整');
  const limit=originalLimitPool(state,day,asOf);
  if(!limit)return missing('东财涨停池同日来源、股数或原始接收时点未对齐');
  const current=archive.current,stocks=new Map(),wanted=new Set(current.boards.flatMap(b=>b.members));
  for(const row of state.stocks){
   const symbol=row?.code;
   if(!wanted.has(symbol))continue;
   if(stocks.has(symbol)||!sameDayTick(row,day,state.stocksAt,asOf)||
     !['eastmoney','tencent','sina'].includes(row.quoteSource)||
     !sameResearchBatch(row,{stocksVersion:state.stocksVersion}))stocks.set(symbol,null);
   else stocks.set(symbol,row);
  }
  const indexAt=Math.max(...indices.map(r=>r.quoteAt));
  const memberAt=Math.max(...[...stocks.values()].filter(Boolean).map(r=>r.quoteAt));
  if(memberAt-indexAt>QUOTE_NOTIFY_MAX_AGE_MS)return missing('指数早于本次成分行情，暂停同刻比较');
  const boards=current.boards.map(b=>{
   const members=b.members.map(s=>stocks.get(s)).filter(Boolean),total=b.members.length;
   if(!sameResearchBatch(...members))members.length=0;
   const summary={code:b.code,category:b.category,name:b.name,memberSetHash:b.membershipFingerprint,
    membersObservedAt:b.membersObservedAt,boardQuoteAt:b.quoteAt,reportedPct:b.changePct,memberCount:total,quotedCount:members.length};
   if(members.length!==total)return {...summary,status:'unknown',reason:'同日成分行情缺失、重复或存在冲突'};
   const mean=members.reduce((sum,r)=>sum+r.pct,0)/total;
   const hits=members.filter(r=>limit.set.has(r.code)).length,up=members.filter(r=>r.pct>0).length;
   return {...summary,status:'observed',catalogueFunds:catalogueFunds(b,indexAt),sectorAvgPct:mean,upCount:up,breadthPct:100*up/total,
     limitUpCount:hits,limitUpRatePct:100*hits/total,firstQuoteAt:Math.min(...members.map(r=>r.quoteAt)),
     lastQuoteAt:Math.max(...members.map(r=>r.quoteAt)),lastReceiptAt:Math.max(...members.map(r=>r.receivedAt)),
     comparisons:indices.map(r=>({code:r.code,direction:mean===0||r.pct===0?'flat':
       Math.sign(mean)===Math.sign(r.pct)?'same':'opposite'}))};
  });
  const observed=boards.filter(b=>b.status==='observed').length;
  return {...base,status:observed===boards.length?'observed':observed?'partial':'unknown',boards,indices,
    sectorSnapshotHash:current.snapshotHash,classificationVersion:current.classificationVersion,
    stockSnapshotVersion:state.stocksVersion,stockSnapshotAt:state.stocksAt,indexSnapshotAt:state.idxRt.at,
    limitReceiptAt:limit.receivedAt,limitPoolCount:limit.set.size,
    ...(observed?{}:{reason:'同日成分行情不足，无法核对所选板块'})};
 }catch{return missing('同日联动证据结构异常');}
}
module.exports={sectorSessionLinkage};
