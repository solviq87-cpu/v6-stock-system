'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {fixture}=require('./helpers/account-equity-fixture');
const {appendBatch}=require('../src/core/news-evidence-journal');
const {readResearchRiskCenter}=require('../src/core/research-risk-center');
const {createRiskWorkbenchRuntime}=require('../src/server/risk-workbench-runtime');
const {buildRiskWorkbench,filterRiskWorkbench}=require('../src/core/risk-workbench');
const {buildAccountEquityEvidence}=require('../src/core/account-equity-evidence');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {aShareCalendarDate}=require('../src/core/a-share-calendar');
const prefix='news/holding/';
const associated=r=>r.risks.filter(x=>x.rootCauseId.startsWith(prefix));
function harness(t,{holdings=['600000','600001']}={}){
 const f=fixture(t);for(const code of holdings)f.buy(code);
 const newsRoot=path.join(f.root,'news'),riskRoot=path.join(f.root,'risk'),sent=[];
 const pre=createPaperApplicationService({file:path.join(f.root,'pre-authority.json'),clock:()=>f.now,calendar:{isOpen:()=>true}});pre.initialize(200000);
 let primary=true,reads=0,researchOverride=null;
 const quotes=()=>Object.fromEntries(holdings.map(code=>[code,f.quote(code)]));
 const research=(holdingSymbols=[])=>readResearchRiskCenter({now:f.now,newsRoot,holdingSymbols});
 const runtime=createRiskWorkbenchRuntime({root:riskRoot,clock:()=>f.now,isPrimary:()=>primary,
  readBook:accountId=>{reads++;return accountId==='pool'?f.service.read():pre.read();},readQuotes:quotes,readResearch:(now,holdingSymbols)=>researchOverride||research(holdingSymbols),
  readPlans:async()=>({ok:true,state:{plans:[]}}),readObservations:()=>({day:aShareCalendarDate(f.now),records:[],alerts:[]}),
  readAutomaticPolicy:()=>null,readOriginalExitChecks:()=>({}),calendar:{isOpen:()=>true},
  session:()=>({continuous:true,day:aShareCalendarDate(f.now)}),privateReady:()=>true,readDeliveryIdentity:require('./helpers/risk-notice-identity'),planEnabled:()=>false,
  sendPrivate:(message,options)=>{sent.push({message,options});return true;}});
 function event({source='f493-fixture',eventId='common-policy',securities=['600000','600001','600002'],...extra}={}){
  return {schemaVersion:1,source,eventId,sourceRevisionId:'original',kind:'original',supersedes:null,
   url:'https://example.com/f493/'+eventId,title:'原来源政策消息，影响待核',body:'隔离合成原文，仅验证关联，不作为行情或收益依据。',securities,
   publishedAt:f.now-2000,receivedAt:f.now-1000,revisedAt:null,...extra};
 }
 const append=x=>appendBatch(newsRoot,[x],{now:f.now}).results[0];
 const equity=()=>buildAccountEquityEvidence({book:f.service.read(),accountId:'pool',quotes:quotes(),now:f.now});
 return {f,runtime,sent,newsRoot,append,event,research,equity,quotes,primary:v=>{primary=v;},get reads(){return reads;},
  override:v=>{researchOverride=v;}};
}
test('original research news projection retains source event/revision and actual local archive clock without granting notify permission',t=>{
 const h=harness(t),e=h.event(),saved=h.append(e),r=h.research(),row=r.news.rows[0];
 assert.equal(row.eventId,e.eventId);assert.equal(row.sourceRevisionId,e.sourceRevisionId);
 assert.equal(row.eventHash,saved.eventHash);assert.equal(row.recordedAt,h.f.now);
 assert.equal(r.canNotify,false);assert.equal(r.canTrade,false);assert.equal(r.news.independentlyVerified,false);
});
test('actual risk runtime merges one current event across two authoritative holdings and original risk cards consume its facts read-only',async t=>{
 const h=harness(t),saved=h.append(h.event()),before=fs.readFileSync(path.join(h.f.root,'authority.json'));
 const rowsBefore=fs.readdirSync(h.newsRoot).map(n=>[n,fs.readFileSync(path.join(h.newsRoot,n),'utf8')]);
 const r=await h.runtime.read({accountId:'pool'}),rows=associated(r);assert.equal(rows.length,1);
 const row=rows[0];assert.deepEqual(row.references.holdingSymbols,['600000','600001']);
 assert.equal(row.references.sourceEventId,'common-policy');assert.equal(row.references.eventHash,saved.eventHash);
 assert.match(row.facts[0],/2.*600000.*600001/);assert.doesNotMatch(row.facts[0],/600002/);
 assert.equal(row.status,'unknown');assert.equal(row.severity,'unknown');assert.equal(row.evidenceStatus,'partial');
 assert.equal(row.canTrade,false);assert.equal(row.canNotify,false);assert.equal(row.priceDependent,false);
 assert.deepEqual(fs.readFileSync(path.join(h.f.root,'authority.json')),before);
 assert.deepEqual(fs.readdirSync(h.newsRoot).map(n=>[n,fs.readFileSync(path.join(h.newsRoot,n),'utf8')]),rowsBefore);
 assert.equal(h.sent.length,0);
});
test('same source event identity deduplicates retransmission and never merges unrelated publishers or events',async t=>{
 const h=harness(t),e=h.event();h.append(e);h.append(e);
 h.append(h.event({source:'another-fixture'}));h.append(h.event({eventId:'another-policy'}));
 const rows=associated(await h.runtime.read({accountId:'pool'}));assert.equal(rows.length,3);
 assert.equal(new Set(rows.map(x=>x.rootCauseId)).size,3);assert.ok(rows.every(x=>x.references.holdingSymbols.length===2));
});
test('a current event revision replaces the former securities mapping while retaining one root and the original historical record',async t=>{
 const h=harness(t),e=h.event(),first=h.append(e),initial=associated(await h.runtime.read({accountId:'pool'}));assert.equal(initial.length,1);
 const original=fs.readFileSync(path.join(h.newsRoot,'000001.json'));
 h.f.setNow(h.f.now+1);
 const latest=h.append({...e,sourceRevisionId:'revision-1',kind:'revised',supersedes:first.eventHash,securities:['600001'],
  title:'原消息修订，600000关联已移除',receivedAt:h.f.now,revisedAt:h.f.now});
 const rows=associated(await h.runtime.read({accountId:'pool'}));assert.equal(rows.length,1);
 assert.equal(rows[0].rootCauseId,initial[0].rootCauseId);assert.deepEqual(rows[0].references.holdingSymbols,['600001']);
 assert.equal(rows[0].references.eventHash,latest.eventHash);assert.equal(rows[0].references.sourceRevisionId,'revision-1');
 assert.deepEqual(fs.readFileSync(path.join(h.newsRoot,'000001.json')),original);
});
test('a retracted related event is a current unknown observation and cannot clear an independent risk or acquire notification permission',async t=>{
 const h=harness(t),e=h.event(),first=h.append(e),baseline=await h.runtime.read({accountId:'pool'});
 h.f.setNow(h.f.now+1);h.append({...e,sourceRevisionId:'withdrawal-1',kind:'retracted',supersedes:first.eventHash,
  receivedAt:h.f.now,revisedAt:h.f.now});
 const r=await h.runtime.read({accountId:'pool'}),rows=associated(r);assert.equal(rows.length,1);
 assert.match(rows[0].facts.join(' '),/撤回/);assert.equal(rows[0].status,'unknown');assert.equal(rows[0].canNotify,false);
 const before=baseline.risks.filter(x=>!x.rootCauseId.startsWith('news/')).map(x=>[x.rootCauseId,x.status,x.severity]);
 const after=r.risks.filter(x=>!x.rootCauseId.startsWith('news/')).map(x=>[x.rootCauseId,x.status,x.severity]);
 assert.deepEqual(after,before);assert.ok(r.risks.some(x=>x.rootCauseId==='news/RETRACTED_NEWS/all'));await h.runtime.tick();assert.equal(h.sent.length,0);
});
test('selected-security risk filtering keeps a grouped event only for its actually held associated securities',async t=>{
 const h=harness(t);h.append(h.event());const r=await h.runtime.read({accountId:'pool'});
 assert.equal(associated(filterRiskWorkbench(r,'600000')).length,1);
 assert.equal(associated(filterRiskWorkbench(r,'600001')).length,1);
 assert.equal(associated(filterRiskWorkbench(r,'600002')).length,0);
});
test('manual declarations, empty/unavailable authority, and unrelated stocks cannot manufacture holding relevance',async t=>{
 const h=harness(t,{holdings:[]});h.append(h.event());
 const manual=h.research();manual.manualHoldings={status:'evaluated',positions:[{symbol:'600000',shares:100}]};
 const direct=buildRiskWorkbench({accountId:'pool',now:h.f.now,research:manual});assert.equal(associated(direct).length,0);
 h.override(manual);assert.equal(associated(await h.runtime.read({accountId:'pool'})).length,0);
 h.primary(false);const reads=h.reads;assert.equal(associated(await h.runtime.read({accountId:'pool'})).length,0);assert.equal(h.reads,reads);
 const unrelated=harness(t);unrelated.append(unrelated.event({securities:['600003']}));
 assert.equal(associated(await unrelated.runtime.read({accountId:'pool'})).length,0);
 const privatePool=harness(t);privatePool.append(privatePool.event());
 assert.equal(associated(await privatePool.runtime.read({accountId:'pool'})).length,1);
 assert.equal(associated(await privatePool.runtime.read({accountId:'pre'})).length,0,'the second account cannot inherit the first account holdings');
});
test('future/unavailable news, incomplete identities and conflicting current versions remain unassociated',async t=>{
 const h=harness(t);h.append(h.event());const original=h.research();
 for(const change of ['future','missing-identity','conflicting-current','source-unavailable','not-current-research']){
  const r=JSON.parse(JSON.stringify(original));
  if(change==='future')r.news.rows[0].recordedAt=h.f.now+1;
  else if(change==='missing-identity')r.news.rows[0].eventId=null;
  else if(change==='conflicting-current')r.news.rows.push({...r.news.rows[0],eventHash:'e'.repeat(64),sourceRevisionId:'conflict'});
  else if(change==='source-unavailable')r.news.status='unavailable';else r.generatedAt--;
  const report=buildRiskWorkbench({accountId:'pool',now:h.f.now,equity:h.equity(),research:r});assert.equal(associated(report).length,0,change);
 }
});
test('read and ignored/muted state do not promote an unverified event into private sending or risk clearance',async t=>{
 const h=harness(t);h.append(h.event());await h.runtime.tick();
 const report=await h.runtime.read({accountId:'pool'}),row=associated(report)[0];assert.ok(row);
 const group=report.alerts.groups.find(x=>x.rootCauseId===row.rootCauseId);assert.ok(group);
 await h.runtime.update({action:'mute',accountId:'pool',accountEpoch:report.accountEpoch,rootCauseId:row.rootCauseId,
  expectedRevision:report.alerts.revision,mutedUntil:h.f.now+60000},{actor:'fixture-editor',authorized:()=>true});
 const muted=await h.runtime.read({accountId:'pool'});assert.equal(associated(muted)[0].status,'unknown');
 assert.equal(muted.alerts.groups.find(x=>x.rootCauseId===row.rootCauseId).muted,true);
 await h.runtime.tick();assert.equal(h.sent.length,0);
 await assert.rejects(()=>h.runtime.update({action:'view',accountId:'pool'},{actor:'fixture-editor',authorized:()=>false}),/授权/);
});

test('a busy general news page cannot evict the current held-issuer revision or alter global rows',async t=>{
 const h=harness(t),initial=h.event(),first=h.append(initial);
 h.f.setNow(h.f.now+1000);
 const revision=h.append({...initial,kind:'revised',sourceRevisionId:'revision-2',supersedes:first.eventHash,
  securities:['600001'],receivedAt:h.f.now,revisedAt:h.f.now});
 appendBatch(h.newsRoot,Array.from({length:55},(_,i)=>h.event({eventId:'market-'+i,securities:['000001']})),{now:h.f.now});
 const general=h.research().news,scoped=h.research(['600000','600001']).news;
 assert.equal(general.rows.length,50);
 assert.deepEqual(scoped.rows,general.rows);
 assert.deepEqual(scoped.summary,general.summary);
 assert.equal(general.holdingWindow,undefined);
 assert.equal(scoped.holdingWindow.total,1);
 const before=h.reads,report=await h.runtime.read({accountId:'pool',actor:'editor'}),rows=associated(report);
 assert.equal(h.reads,before+1);
 assert.equal(rows.length,1);
 assert.deepEqual(rows[0].references.holdingSymbols,['600001']);
 assert.equal(rows[0].references.eventHash,revision.eventHash);
 assert.equal(rows[0].references.recordedAt,h.f.now);
 assert.equal(rows[0].riskContract.firstKnowableAt,h.f.now);
 assert.equal(rows[0].canNotify,false);
 assert.equal(associated(filterRiskWorkbench(report,'600000')).length,0);
 assert.equal(associated(await h.runtime.read({accountId:'pre'})).length,0);
 assert.equal(h.sent.length,0);
});

test('holding scope caps at 50 with an explicit omission count and never passes positions to external readers',async t=>{
 const h=harness(t);
 appendBatch(h.newsRoot,Array.from({length:53},(_,i)=>h.event({eventId:'held-'+i})),{now:h.f.now});
 const r=await h.runtime.read({accountId:'pool',actor:'editor'});
 assert.equal(associated(r).length,50);
 assert.match(r.risks.find(row=>row.rootCauseId==='stock/news-evidence').facts.join(' '),/53 条.*另有 3 条/);
 let query;
 readResearchRiskCenter({now:h.f.now,holdingSymbols:['600001'],readNews:(_,args)=>{query=args;throw Error('unavailable');}});
 assert.deepEqual(query,{symbol:null,now:h.f.now,limit:50});
 assert.equal(h.sent.length,0);
});

test('an archived PDF with a catalogue date remains a clue without inventing a publication instant',async t=>{
 const h=harness(t);
 h.append(h.event({source:'cninfo-operator-pdf',bodyScope:'pdf-text-layer',publishedAt:null,
  attachment:{catalogueSha256:'c'.repeat(64),permissionRef:'test-only',pages:2,publicationDate:'2026-11-22'}}));
 h.append(h.event({eventId:'undated',publishedAt:null}));
 const rows=associated(await h.runtime.read({accountId:'pool'}));
 assert.equal(rows.length,1);
 assert.match(rows[0].facts.join(' '),/2026-11-22.*发布时间未核实/);
 assert.equal(rows[0].references.publishedAt,null);
 assert.equal(rows[0].references.publicationDate,'2026-11-22');
 assert.equal(rows[0].references.recordedAt,h.f.now);
 assert.equal(rows[0].status,'unknown');
 assert.equal(rows[0].canNotify,false);
 assert.equal(rows[0].canTrade,false);
});

test('holding receipt labels are scoped to the account, security and observation time',async()=>{
 const {holdingNewsReceipt}=await import('../public/nova/news-risk-receipt.mjs');
 const report={accountEpoch:'pool-v1',selectedCode:'603228',generatedAt:1700000000000};
 const ref={eventHash:'a'.repeat(64),holdingSymbols:['603228'],accountEpoch:'pool-v1',
  receivedAt:report.generatedAt-1000,recordedAt:report.generatedAt-500};
 const row={rootCauseId:'news/holding/1',references:ref,sourceAt:ref.recordedAt,canNotify:false,canTrade:false};
 assert.match(holdingNewsReceipt(row,report),/原文凭证 a{12} · 归档可知/);
 for(const patch of [{accountEpoch:'old'},{eventHash:'a'.repeat(12)},{holdingSymbols:['600276']},
  {receivedAt:report.generatedAt},{recordedAt:report.generatedAt+1}])
  assert.equal(holdingNewsReceipt({...row,references:{...ref,...patch}},report),null);
 for(const patch of [{canTrade:true},{canNotify:true},{rootCauseId:'other'}])
  assert.equal(holdingNewsReceipt({...row,...patch},report),null);
});
