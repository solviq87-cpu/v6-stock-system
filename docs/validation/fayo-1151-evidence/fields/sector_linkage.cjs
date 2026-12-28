'use strict';
// #168 MD25. A same-day comparison still needs a usable index at the common
// cutoff. Isolated transport only, through original raw archive, disk read,
// limit-pool merge, sector linkage and the research page's own consumer.
// Run with Node 22: node docs/validation/fayo-1151-evidence/fields/sector_linkage.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const local=require('node:module').createRequire(path.resolve(__dirname,'../../../../V6_BO/server.js'));
const {pathToFileURL}=require('node:url');
const {fetchEastmoneyCurrentBoards}=local('./src/core/eastmoney-current-board-members');
const {readPublicSectorResearch,capturePublicSectorResearch}=local('./src/core/public-sector-research');
const {mergeLimitReviewPools}=local('./src/core/limit-review-pool');
const {sectorSessionLinkage}=local('./src/core/sector-session-linkage');
const day='2026-11-26',now=Date.parse(day+'T10:40:00+08:00'),hour=3600000;
const codes=['600011','600012','600013','600014'], boards=[
 {category:'industry',code:'BK1034'},{category:'concept',code:'BK1234'}
];
const response=data=>({raw:JSON.stringify({rc:0,data})}),page=diff=>response({total:diff.length,diff});
async function requestJson(target){
 const u=new URL(target),q=u.searchParams,kind=q.get('fs');
 if(u.pathname.includes('daykline'))return response({code:q.get('secid').slice(3),market:90,
  klines:[day+',0,1,2,3,-3,0,0,0,0,0,0,0,0,0']});
 if(kind.startsWith('b:'))return page((kind.includes('1034')?codes.slice(0,3):codes.slice(2)).map(f12=>({f12,f13:1})));
 const industry=kind.includes('t:2');
 return page([{f12:industry?'BK1034':'BK1234',f14:industry?'隔离行业':'隔离概念',f3:industry?1:-1,
  f6:7000,f62:100,f124:(now-2000)/1000}]);
}
async function book(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'md25-accept-'));
 try{
  const fetchBoards=(options,deps)=>fetchEastmoneyCurrentBoards(options,{...deps,requestJson});
  await capturePublicSectorResearch(root,{boards},{fetchBoards,now:now-600});
  return readPublicSectorResearch(root,{now});
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
function state(){
 const stocks=codes.map((code,i)=>({code,tradeDate:day,price:10+i,pct:[10,-3,2,-4][i],
  quoteSource:'eastmoney',priceBasis:'unadjusted',quoteAt:now-400,receivedAt:now-300}));
 const items=[['1.000001','上证',1],['0.399001','深成',0],['0.399006','创业板',-1],['1.000688','科创50',2]]
  .map(([code,name,pct])=>({code,name,pct,price:3000,tradeDate:day,quoteSource:'tencent-index',
   quoteMode:'index-observation',quoteAt:now-450,receivedAt:now-350}));
 const receivedAt=now-100,eastmoneyRows=[{code:codes[0],src:'em',name:'隔离样本',tradeDate:day,sourceTradeDate:day,receivedAt}];
 const {rows,meta}=mergeLimitReviewPools({eastmoneyRows,tradeDate:day,
  eastmoneyMeta:{receivedAt,totalCount:1,providerComplete:true},cls:null});
 return {stocks,stocksAt:now-200,stocksVersion:'b'.repeat(64),idxRt:{at:now-150,items},
  ztDay:'20261126',ztReviewPool:rows,ztReviewPoolMeta:meta,ztPoolFetchOk:true,ztPoolFetchedAt:receivedAt,
  ztPoolSourceStatus:{status:'ready',requestedTradeDate:day,sourceTradeDate:day,receivedAt}};
}
async function run(){
 const {sectorSessionSummary}=await import(pathToFileURL(local.resolve('./public/nova/research.js')));
 const original=await book(),errors=[];
 const response=(result,s)=>({result,sessionLinkage:sectorSessionLinkage(result,s,now)});
 const valid=response(original,state());
 const observed=(r,category)=>r?.boards?.some(b=>b.status==='observed'&&(!category||b.category===category));
 const sample=sectorSessionSummary(valid,now);
 assert.equal(sample.status,'observed');
 assert.deepEqual(sample.boards.map(b=>[b.category,b.memberCount,b.sectorAvgPct,b.limitUpCount]),
  [['concept',2,-1,0],['industry',3,3,1]]);
 assert.equal(sample.indices.length,4);
 const live=state();live.idxRt.items[0].expiresAt=now+500;live.stocks[0].validUntil=now+500;
 assert.equal(sectorSessionSummary(response(original,live),now).status,'observed');
 const changes=[
  ['withdrawn-ref',a=>a.rawRefs.find(r=>r.kind==='members'&&r.code==='BK1034').withdrawn=true,'industry'],
  ['withdrawn-membership',a=>a.current.boards[0].provenance.membership.withdrawn=true,'concept'],
  ['withdrawn-provenance',a=>a.current.boards[0].provenance.retracted=true,'concept'],
  ['sector-version',a=>a.current.sectorCurrent.classificationVersion='different'],
  ['sector-members',a=>a.current.sectorCurrent.sectors[0].members[0]='600090','concept'],
  ['index-old',(_,s)=>s.idxRt.items[0].quoteAt-=hour],
  ['index-expired',(_,s)=>s.idxRt.items[0].expiresAt=now-20],
  ['index-batch',(_,s)=>{s.idxRt.items[1].batchId='A';s.idxRt.items[0].batchId='B';}],
  ['index-group-old',(_,s)=>{s.idxRt.at-=hour;for(const x of s.idxRt.items){x.quoteAt-=hour;x.receivedAt-=hour;}}],
  ['member-expired',(_,s)=>s.stocks[0].validUntil=now-20,'industry'],
  ['limit-version',(_,s)=>{s.ztReviewPoolMeta.batchId='A';s.ztReviewPoolMeta.sources[0].batchId='B';}],
  ['limit-lost',(_,s)=>s.ztReviewPoolMeta.currentSourceConfirmed=false],
  ['limit-held',(_,s)=>s.ztReviewPool[0].heldSources=['eastmoney']],
  ['limit-record',(_,s)=>s.ztReviewPool[0].recordStatus='held-source-observation'],
  ['limit-fact',(_,s)=>s.ztReviewPool[0].factEvidence={
   kind:'provider-limit-up-pool-record',tradeDate:'2026-11-25',source:'em',observedAt:now-100}],
  ['limit-research',(_,s)=>s.ztReviewPool[0].researchEvidence={tradeDate:day,source:'em',receivedAt:now+1}]
 ];
 for(const [name,edit,category] of changes){
  const a=structuredClone(original),s=state();edit(a,s);
  const answer=response(a,s);
  if(observed(answer.sessionLinkage,category))errors.push('server/'+name);
  if(observed(sectorSessionSummary(answer,now),category))errors.push('read/'+name);
 }
 const viewChanges=[
  ['index-old',r=>r.sessionLinkage.indices[0].quoteAt-=hour],
  ['index-expired',r=>r.sessionLinkage.indices[0].expiresAt=now-20],
  ['membership-revoked',r=>r.result.current.boards[0].withdrawn=true,'concept'],
  ['archive-revoked',r=>r.result.current.withdrawn=true],
  ['archive-day',r=>r.result.current.requestedDate='2026-11-25']
 ];
 for(const [name,edit,category] of viewChanges){
  const answer=structuredClone(valid);edit(answer);
  if(observed(sectorSessionSummary(answer,now),category))errors.push('page/'+name);
 }
 console.log(JSON.stringify({controls:2,server:changes.length,page:viewChanges.length,errors}));
 assert.equal(errors.length,0);
}
run().catch(e=>{console.error(e);process.exitCode=1;});
