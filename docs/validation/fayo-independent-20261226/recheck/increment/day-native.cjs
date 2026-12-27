'use strict';
// Private local inputs: the exact Eastmoney pool bytes and independent exchange measurements.
// No network. An adapter supplies retained responses and explicitly named, one-field mutations.
const fs=require('fs'),A=require('assert/strict'),path=require('path'),C=require('crypto'),os=require('os');
A(Object.keys(os.networkInterfaces()).every(i=>i==='lo'));
const root=path.resolve(process.argv[2],'V6_BO/src');
const files=['core/public-market-context.js','core/market-sector-stock-linkage.js','strategy/sector-relations.js'];
const [{fetchPublicContext},{normalizeMarketLinkageEvidence:normalize,buildMarketSectorStockLinkage:build},{analyzeSectorRelations}]=files.map(f=>require(path.join(root,f)));
const hash=b=>C.createHash('sha256').update(b).digest('hex');
const input=JSON.parse(fs.readFileSync(process.argv[3])),original=fs.readFileSync(process.argv[4]),brief=JSON.parse(fs.readFileSync(process.argv[5]));
A.equal(hash(original),brief.rawResultHash);
const context=JSON.parse(original);
const byURL=new Map(context.rawEvidence.map(r=>[r.url,r]));
async function pool(tag){
 let clock=context.startedAt;
 const now=()=>clock;
 const requestJson=async url=>{
  const e=byURL.get(url);
  A(e);
  clock=Math.max(clock,e.receivedAt);
  const body=Buffer.from(e.data,'base64');
  A.equal(hash(body),e.sha256);
  if(e.source.endsWith('Flow'))throw Error('original flow unavailable');
  if(tag==='original'||e.source.endsWith('sealed')&&tag!=='bothWrongDay')return {raw:body};
  const d=JSON.parse(body);
  if(['bothWrongDay','brokenWrongDay'].includes(tag))d.data.qdate=20261224;
  if(tag==='brokenMissingDay')delete d.data.qdate;
  if(tag==='brokenMissingLast')d.data.pool.pop();
  if(tag==='brokenDuplicates')d.data.pool[1]=d.data.pool[0];
  if(tag==='crossPoolConflict')d.data.pool[0].c=context.limitPools.sealed.records[0].symbol;
  if(tag==='rc205')d.rc=205;
  if(tag==='wrongTotal')d.data.tc++;
  return {raw:Buffer.from(JSON.stringify(d))};
 };
 const r=await fetchPublicContext(brief.options,{now,requestJson});
 A(!r.canNotify&&!r.canTrade&&!r.verifiedLive);
 const p=r.limitPools;
 if(tag==='original'){
  for(const q of ['broken','sealed']){
   A.deepEqual(p[q].records,context.limitPools[q].records);
   A.equal(p[q].rawHash,context.limitPools[q].rawHash);
  }
  A.equal(p.sealRate,24/39);A.equal(p.breakRate,15/39);
 }else{A(!p.complete);A.equal(p.sealRate,null);A.equal(p.breakRate,null)}
 return {day:p.tradeDate,complete:p.complete,overlap:p.overlapDetected,sealedRows:p.sealed.records.length,brokenRows:p.broken.records.length,sealRate:p.sealRate,breakRate:p.breakRate,brokenPartial:p.broken.partial,brokenDateMatched:p.broken.dateMatched??null};
}
function daily(){
 const ix=input.priceRows,asOf=Math.max(...ix.map(r=>r.observedAt));
 const dates=ix.map(r=>r.tradeDate);
 const t=analyzeSectorRelations({history:ix,tradeDates:dates,asOf});
 A.equal(t.edges.length,15);
 A(t.edges.every(e=>e.membershipOverlap.jaccard===null&&e.sameDayCorrelation.coefficient===null&&e.sameDayCorrelation.knownMatchedCount===84));
 const metrics={datedPrices:dates.length,latestMembersReceiptAfterSession:true,pairs:t.edges.length,admittedOverlap:t.edges.filter(e=>e.membershipOverlap?.jaccard!=null).length,admittedCorrelation:t.edges.filter(e=>e.sameDayCorrelation.coefficient!=null).length,reason:t.edges[0].sameDayCorrelation.reason};
 const date='2026-12-25';
 // Opening to close is a daily bar convention. This is not a tick comparison.
 const opens=Date.parse(date+'T09:25:00+08:00'),ends=Date.parse(date+'T15:00:00+08:00');
 const k=input.availableAt,known=input.fixedAt;
 A(known<opens&&input.subsequentObserved>ends&&k>ends);
 // The internal arithmetic is isolated for all 24 cases. This does not change
 // or bypass the byte cap in the native path tested separately below.
 const sandbox={module:{exports:{}}};
 require('vm').runInNewContext(fs.readFileSync(path.join(root,files[1]),'utf8')+'\nmodule.exports.internalRank=boardView;',sandbox);
 const byGroup={},checks=[],pure=[];

 const provider='SZSE', common={provider,tradeDate:date,asOf:k};
 for(const group of input.stockGroups.filter(r=>r.members)){
  const hits=input.stockGroups.filter(r=>r.code&&r.key===group.key);
  const base={provider,tradeDate:date,knownAt:k,window:{start:opens,end:ends},returnBasis:'price-return',
   benchmark:{provider,code:'399106',name:input.market.name,return:input.market.openToClose,knownAt:k},
   classification:{provider,version:'2026-12-12-A',knownAt:known,effectiveAt:known},methodology:{},
   boards:[{code:group.key,name:group.key,category:'industry',members:group.members,membersKnownAt:known,membersEffectiveAt:known,return:group.mean,knownAt:k}],
   stocks:group.stockData.map(s=>({...s,knownAt:k}))};
  const stocks=new Map(base.stocks.map(s=>[s.symbol,s]));
  for(const h of hits){
   const o=sandbox.module.exports.internalRank(base.boards[0],stocks,base.benchmark.return,h.code).stock;
   A.equal(o.rank,h.independentRank);A.equal(o.sampleSize,h.available);
   pure.push({code:h.code,group:h.key,rank:o.rank,sampleSize:o.sampleSize});
  }
  const first={...base,symbol:hits[0].code};
  const params={...common,symbol:first.symbol};
  const totalBytes=Buffer.byteLength(JSON.stringify(first));
  const tooLarge=totalBytes>100000;
  if(tooLarge){
   A.throws(()=>normalize(first,params));
   const thin={...first,stocks:first.stocks.filter(s=>hits.some(x=>x.code===s.symbol))};
   const event={kind:'analysis',recordedAt:k,sequence:1,data:{...params,context:{marketLinkageEvidence:thin}}};
   const r=build([event],{selectedEvent:event,asOf:k});
   A.equal(r.boards[0].stock.rank,null);
   // Even with every numeric return reduced to a single character, a
   // normal JSON body cannot carry the minimum 80% coverage at this date.
   const rowsNeeded=Math.ceil(group.members.length*.8);
   const shortestStock=JSON.stringify({symbol:'000001',return:0,knownAt:ends});
   const minBytes=(Buffer.byteLength(shortestStock)+1)*rowsNeeded+group.members.length*9;
   A(rowsNeeded===1632&&minBytes===108120);
   A(minBytes>100000);
   byGroup[group.key]={bytes:totalBytes,selected:hits.length,retainedMembers:group.members.length,stockRows:first.stocks.length,admitted:false,rowsNeeded,minBytesForMembersAndStocks: minBytes,reason:'original-100000-byte-bound',onlySelectedRank:r.boards[0].stock.rank,onlySelectedCoverage:r.boards[0].breadth.coverage};
   continue;
  }
  const timeErrors=[];
  for(const [name,op]of [
   ['lateDirectory',v=>{v.boards[0].membersKnownAt=input.subsequentObserved}],
   ['lateClassification',v=>{v.classification.knownAt=input.subsequentObserved}],
   ['lateIndex',v=>{v.benchmark.knownAt=k+1}],
   ['stockBeforeWindowEnd',v=>{v.stocks[0].knownAt=ends-1}],
   ['wrongSession',v=>{v.tradeDate='2026-12-24'}],
   ['otherProvider',v=>{v.benchmark.provider='other'}],
   ['partialIdentity',v=>{v.boards[0].members.push(v.boards[0].members[0])}],
  ]){
   const v=structuredClone(first);op(v);A.throws(()=>normalize(v,params));timeErrors.push(name);
  }
  for(const h of hits){
   const v={...base,symbol:h.code};
   const event={kind:'analysis',recordedAt:k,sequence:1,data:{...common,symbol:h.code,context:{marketLinkageEvidence:v}}};
   const r=build([event],{selectedEvent:event,asOf:k}),o=r.boards[0].stock;
   A.equal(o.rank,h.independentRank);A.equal(o.sampleSize,h.available);
   A.equal(r.attribution.status,'unknown');A.equal(o.leadFollow,'unknown');
   checks.push({code:h.code,rank:o.rank,group:h.key,sampleSize:o.sampleSize});
  }
  byGroup[group.key]={bytes:totalBytes,selected:hits.length,retainedMembers:group.members.length,stockRows:first.stocks.length,admitted:true,negativeRejections:timeErrors};
 }
 A.equal(checks.length,6);A.equal(pure.length,24);
 return {indexOverlapAtActualReceipt:metrics,fixedGroups:byGroup,nativeRanks:checks,isolatedArithmeticOnly:pure};
}
(async()=>{
 const result={node:process.version,sha:Object.fromEntries(files.map(f=>[f,hash(fs.readFileSync(path.join(root,f)))])),poolCases:{}};
 for(const tag of ['original','bothWrongDay','brokenWrongDay','brokenMissingDay','brokenMissingLast','brokenDuplicates','crossPoolConflict','wrongTotal','rc205'])result.poolCases[tag]=await pool(tag);
 result.research=daily();
 result.scope='Public pool bytes only on the original path. All other pool replies are mutations. Membership frozen analytically at the older receipt, not official group index methodology. 84-day official index return pairs tested as detached inputs, no historical membership backfill. A real historical timestamp is not inferred from the daily bar.';
 console.log(JSON.stringify(result,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
