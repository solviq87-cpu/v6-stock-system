'use strict';
// Read-only 49.d/g timing replay. No knowledge writes, forecasts or new source polls.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js')),S=req('./src/core/research-workspace-store'),K=req('./src/core/research-knowledge-index'),C=req('./src/core/research-calendar-source');
const repo=path.resolve(process.argv[2]),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=f=>fs.readFileSync(path.resolve(repo,f)),stamp=(d,t)=>Date.parse(d+'T'+t+'+08:00');
const asOf=Date.parse('2026-12-27T05:40:00Z');assert(asOf<=Date.now());
const report={pin:require('./label.json').pin,runAt:new Date().toISOString(),asOf:new Date(asOf).toISOString(),code:{},knowledge:{},news:{},genuinePredictionPairs:0};
for(const f of ['src/core/research-workspace-store.js','src/core/research-knowledge-index.js','src/core/research-calendar-source.js','config/research-calendar-2026.json','config/research-calendar-2027.json']){
 const h=sha(fs.readFileSync(f));assert.equal(h,sha(read('V6_BO/'+f)));report.code[f]=h;
}
const root=fs.mkdtempSync(path.resolve(os.tmpdir(),'fayo-knowledge-'));fs.chmodSync(root,0o700);
const origin=['docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz',...['2','3'].map(i=>'V6_BO/docs/validation/digital-twin-20261211/knowledge-archive-baseline-00000'+i+'.json.gz')];
const kb=report.knowledge;
try{
 kb.inputs=origin.map((f,i)=>{const b=read(f),data=z.gunzipSync(b),file='00000'+(i+1)+'.json';fs.writeFileSync(path.join(root,file),data,{flag:'wx',mode:0o600});return {path:f,compressedSha:sha(b),file,rawSha:sha(data),rawBytes:data.length}});
 const r=S.readEventReceipt(root,{asOf});assert.equal(r.availability,'verified');assert.equal(r.rows.length,3);
 const [s,k,w]=r.rows;assert.equal(k.data.sourceId,s.hash);assert.equal(w.data.targetId,k.hash);assert.equal(w.data.operation,'withdraw');
 const reg=k.recordedAt,end=k.data.validUntil,wd=w.recordedAt;assert.equal(end-reg,3000);assert.equal(wd-end,34);
 const b=K.readKnowledgeIndex(root,{asOf:reg}).rows[0];assert.equal(b.recordId,k.hash);assert.equal(b.summary.assessment,'insufficient-evidence');assert(b.summary.systems.every(x=>x.verdict==='unknown'));
 kb.anchor={symbol:b.summary.symbol,provider:b.summary.provider,priceBasis:b.priceBasis,originalTradeDate:b.summary.tradeDate,sourceRecordedAt:s.recordedAt,registered:reg,expires:end,withdrawn:wd,recordId:k.hash,originalHash:s.hash,snapshotHash:b.sourceFingerprint,withdrawalHash:w.hash,version:b.version,sourceAssessment:b.summary.assessment,unknownSystems:b.summary.systems.map(x=>x.id),researchOnly:b.researchOnly,canTrain:b.canTrain,canTrade:b.canTrade};
 assert.equal(b.canTrain,false);assert.equal(b.canTrade,false);
 const q={symbol:'600000',provider:'tencent',priceBasis:'unadjusted'},at=(d,a=d,extra={})=>K.readKnowledgeForDecision(root,{...q,...extra,decisionAt:d,asOf:a});
 kb.timeChecks=[];
 for(const [id,d,a,expected,extra] of [
  ['close11',stamp('2026-12-11','15:10:00'),null,0],['postClose11',stamp('2026-12-11','16:00:00'),null,0],
  ['prior',reg-1,null,0],['start',reg,null,1],['lastMs',end-1,null,1],['expired',end,null,0],['preWithdrawal',wd-1,null,0],['withdrawal',wd,null,0],
  ['lateRegistration',reg-1,reg,0],['expiredSince',reg,end,0],['withdrawnSince',reg,wd,0],['reviewToday',reg,asOf,0],
  ['close14',stamp('2026-12-14','15:10:00'),null,0],['wrongSymbol',reg,null,0,{symbol:'600001'}],['wrongProvider',reg,null,0,{provider:'sina'}],['wrongAdjustment',reg,null,0,{priceBasis:'qfq'}]]){
  const v=at(d,a??d,extra),state=K.readKnowledgeIndex(root,{asOf:a??d}).rows[0]?.status??null;
  assert.equal(v.available,expected,id);if(id==='reviewToday')assert.equal(v.invalidatedSinceDecision,1);
  kb.timeChecks.push({id,decisionAt:d,asOf:a??d,state,available:v.available,invalidated:v.invalidatedSinceDecision,excludedLate:v.excludedAfterDecision,fingerprint:v.fingerprint});
 }
 const cal=C.readResearchCalendar({asOf,symbol:q.symbol});assert.equal(cal.status,'available');
 const sessions=cal.tradeDates.filter(d=>d>=b.summary.tradeDate&&d<='2026-12-25'),search=['15:10:00','16:00:00'].flatMap(t=>sessions.map(d=>stamp(d,t)));
 kb.diagnostics={from:sessions.at(0),to:sessions.at(-1),sessions:sessions.length,queries:search.length,observedAtDecision:search.reduce((n,d)=>n+at(d).available,0),stillAvailableAtReview:search.reduce((n,d)=>n+at(d,asOf).available,0)};
 assert.equal(kb.diagnostics.observedAtDecision,0);assert.equal(kb.diagnostics.stillAvailableAtReview,0);
 assert.deepEqual(fs.readdirSync(root).sort(),kb.inputs.map(i=>i.file));for(const f of kb.inputs)assert.equal(sha(fs.readFileSync(path.join(root,f.file))),f.rawSha);
 kb.bytesUnchanged=true;
}finally{fs.rmSync(root,{recursive:true,force:true})}
const file='docs/validation/fayo-1151-browser/review-82203c67/ev15.json',ev=JSON.parse(read(file)),news=report.news;
news.path=file;news.sha256=sha(read(file));news.isVersionMetadataOnly=true;
const seen=new Map(),rels=[],latest=new Map(),targets=new Map();
for(const [seq,v] of Object.entries(ev.news)){
 assert.equal(v.source,'eastmoney-fast-news');assert.equal(v.bodyScope,'provider-summary');assert.match(v.bodyHash,/^[a-f0-9]{64}$/);assert.equal(v.revisedAt,null);
 assert(v.publishedAt<=v.receivedAt&&v.receivedAt<=v.recordedAt&&v.recordedAt<=asOf);
 assert.equal(new Date(v.recordedAt+28800000).toISOString().slice(0,10),ev.day);
 let added=[],removed=[];
 if(v.kind==='revised'){
  const prev=seen.get(v.supersedes);assert.equal(prev.eventId,v.eventId);assert(prev.recordedAt<=v.recordedAt);
  added=v.securities.filter(x=>!prev.securities.includes(x));removed=prev.securities.filter(x=>!v.securities.includes(x));assert.equal(latest.get(v.eventId).eventHash,v.supersedes);
 }else assert.equal(v.kind,'original');
 seen.set(v.eventHash,v);latest.set(v.eventId,v);
 for(const symbol of v.securities){
  const cal=C.readResearchCalendar({symbol,asOf:v.recordedAt});assert.equal(cal.status,'available');assert(cal.tradeDates.includes(ev.day));
  const target=cal.tradeDates[cal.tradeDates.indexOf(ev.day)+1];assert.equal(target,'2026-12-28');assert(stamp(target,'15:10:00')>asOf);
  targets.set(symbol,target);
 }
 rels.push({seq:+seq,kind:v.kind,hash:v.eventHash,recordedAt:v.recordedAt,receivedAt:v.receivedAt,publicationLeadMs:v.recordedAt-v.publishedAt,symbols:v.securities,added,removed});
}
news.versions=rels;news.summary={versionCount:seen.size,uniqueIds:latest.size,reportedRevisions:rels.filter(v=>v.kind==='revised').length,links:rels.reduce((n,v)=>n+v.symbols.length,0),latestLinks:[...latest.values()].reduce((n,v)=>n+v.securities.length,0),uniqueSymbols:targets.size,deletedLinks:rels.reduce((n,v)=>n+v.removed.length,0),addedLinks:rels.reduce((n,v)=>n+v.added.length,0),firstTarget:[...new Set(targets.values())],observedTargetCount:0,explicitSourceRevisionClocks:0};
assert.equal(news.summary.versionCount,12);assert.equal(news.summary.uniqueIds,7);
report.bounds=['One original 3-entry journal only. Registration lasted 3000 ms. Native retrieval during its validity is not a prediction. Fixed close times are coverage probes, not newly imposed decision times.','Seven news IDs are provider summaries with 12 version hashes. Source revision instants, complete bodies, frozen score pairs and later outcomes are absent. No forecast was generated, and no next-session activity was initiated.'];
fs.writeFileSync(path.join(__dirname,'source-window.json'),JSON.stringify(report,null,2)+'\n');console.log(kb.diagnostics,news.summary);
