'use strict';
// Separate the original quoted prices from a new isolated publication. The original signal cannot be restored from its hash.
const {strict:assert}=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2]),web=path.resolve(process.argv[3]);
const pin='aa526144453b477752f72deb06c00f3418e3e3d7';
const now=Date.parse('2026-12-27T05:00:00Z'),through='2026-12-25';
assert.equal(process.env.AUDIT_SHA,pin);assert.ok(Date.now()>=now);
const H=data=>crypto.createHash('sha256').update(data).digest('hex'),sources={};
const checked=name=>{const bytes=fs.readFileSync(path.join(root,name));sources[name]=H(bytes);return bytes};
const req=name=>require(path.resolve('src/core/'+name));
for(const name of [
 'src/core/public-stock-history.js','src/core/pick-producer-freeze.js','src/core/daily-pick-review.js',
 'src/core/research-calendar-source.js','src/core/recommendation-evidence-review.js','src/core/pick-review-diagnostics.js',
 'src/core/research-workspace-decision.js','src/core/strategy-health-monitor.js','src/core/research-job-metadata.js','src/core/pick-review-horizons.js','src/core/research-workspace-store.js','src/server/research-workspace-job.js',
 'config/research-calendar-2026.json','config/research-calendar-2027.json'
])assert.deepEqual(checked('V6_BO/'+name),fs.readFileSync(name));
const F=JSON.parse(checked('docs/validation/fayo-1149-frozen-stage-route.json')),J=JSON.parse(checked('docs/validation/fayo-1149-pick-journal.json'));
const s=F.selection,code='000837',day=F.day;
assert.equal(J.day,day);assert.equal(J.producers[F.freezeHash].producer,'candidate-pool');
assert.equal(J.producers[F.freezeHash].count,10);
assert.ok(F.views.every(v=>v.rows.some(x=>x.code===code&&x.stage==='published')));
assert.equal(s.price,11.61);assert.equal(s.quoteSource,'tencent');assert.ok(!s.canNotify&&!s.canTrade);
assert.ok(s.quoteAt<s.receivedAt&&s.receivedAt<s.evaluatedAt&&s.evaluatedAt<F.capturedAt&&F.capturedAt<F.recordedAt);
assert.equal(s.evaluatedAt-s.quoteAt,451415);
const daily=JSON.parse(fs.readFileSync(path.join(__dirname,'../raw/362a0802/daily.json')));
const refs=daily.anchors.filter(r=>r.symbol===code);assert.deepEqual(refs.map(r=>r.horizon),[1,3]);
assert.ok(refs.every(x=>x.id===s.signalId&&x.price===s.price));
const {fetchPublicStockHistory}=req('public-stock-history');
const {captureProducerPublication,freezeProducerPublication,matchesRegisteredProducerTask,producerTaskStatus}=req('pick-producer-freeze');
const {dailyReview,readPickReviewResearch}=req('daily-pick-review');
const {appendEvent,readEvents,digest}=req('research-workspace-store');
const {runWorkspaceJob}=require(path.resolve('src/server/research-workspace-job'));
const file=path.join(web,'daily-'+code+'.raw'),meta=JSON.parse(fs.readFileSync(file+'.json')),raw=fs.readFileSync(file),received=Date.parse(meta.receivedAt);
assert.equal(H(raw),meta.sha256);assert.equal(meta.status,200);assert.ok(received<now);
assert.equal(meta.sha256,daily.receipts.find(r=>r.symbol===code).sha256);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'producer-replay-'));
const authorize=()=>true,close=day=>Date.parse(day+'T15:10:00+08:00');
const output={sha:pin,node:process.version,sources,
 scope:'Independent test only. Reuse the published price, timing, provider and late Tencent source bytes. No original journal is manufactured. A distinct test version and incomplete list create a separate signal in a disposable archive. Earlier registration clocks are historical controls only. No timer, collector, replacement, account, live credit or promotion.',
 raw:{sha256:H(raw),provider:s.quoteSource,receivedAt:received,independentSignalPrefix:s.signalId.slice(0,8),independentFreezePrefix:F.freezeHash.slice(0,8),
  asOf:now,independentBatchCount:J.producers[F.freezeHash].count,originalPriceBasisRecorded:Object.hasOwn(s,'priceBasis'),quoteToEvaluationMs:s.evaluatedAt-s.quoteAt,orders:0,notifications:0},
 runs:[]};
function publish(label,registered,overrides={}){
 const journal=path.join(tmp,label,'review'),workspaceRoot=path.join(tmp,label,'bars');
 const {price,quoteAt,quoteSource,receivedAt,canTrade,canNotify}=s;
 const original={code,price,tradeDate:day,quoteAt,quoteSource,receivedAt,canTrade,canNotify};
 const publication=captureProducerPublication({producer:'candidate-pool',sourceDay:day,rows:[{...original,...overrides}],
  strategyVersion:'independent-isolated-probe-000837',ruleFingerprint:label==='no-rule'?null:digest('audit-distinct-rule'),completePublishedList:false},{capturedAt:F.capturedAt});
 const write=()=>freezeProducerPublication(journal,publication,{now:registered,authorize});
 const frozen=write(),repeat=write();
 assert.equal(repeat.hash,frozen.hash);assert.ok(repeat.reused);
 assert.equal(frozen.data.completePublishedList,false);assert.notEqual(frozen.hash,F.freezeHash);
 const stored=frozen.data.rows[0];assert.notEqual(stored.signalId,s.signalId);
 const journalView=()=>readEvents(path.join(journal,day),{asOf:now});
 assert.equal(journalView().length,1);
 const ids=stored.tasks.map(t=>t.id);assert.equal(new Set(ids).size,5);
 const base={root:journal,day,workspaceRoot,includeAccountReview:false};
 function read(at=now,method=dailyReview,save=false){
  const batch=method({...base,now:at,save,authorize});
  assert.equal(batch.status,'no-freeze');assert.equal(batch.counts,null);assert.equal(batch.rows.length,0);
  const result=batch.producerReview;assert.equal(result.taskCount,5);assert.equal(result.freezeCount,1);
  assert.equal(result.performanceCertified,false);assert.equal(result.centralCoverageCertified,false);
  assert.deepEqual(result.sourceHashes,[frozen.hash]);assert.equal(result.rows.length,1);
  const row=result.rows[0];assert.equal(row.signalId,stored.signalId);
  assert.deepEqual(row.tasks.map(t=>t.id),ids);
  for(const t of row.tasks){
   assert.equal(t.status,producerTaskStatus(row,t,at,result.historyStatus));
   assert.equal(t.netReturn,null);assert.equal(t.performanceCertified,false);
   if(t.status==='observed')assert.ok(matchesRegisteredProducerTask(row,t,at));
  }
  return {row,hash:result.reviewHash,needed:result.needed};
 }
 const compact={name:label,registered,distinctFromOriginal:true,firstRegistrationRetained:true,
  atSelection:stored.canObserve,originalTaskStatus:stored.tasks.map(t=>t.status),taskIdsDigest:digest(ids),
  firstOutcome:read().row.tasks.map(t=>t.status),reportedMissing:read().row.tasks[0].missingOriginal??[],firstReasons:stored.reasons};
 output.runs.push(compact);
 return {read,workspaceRoot,journalView,ids,stored,base,compact,publication};
}
const statuses=result=>result.row.tasks.map(t=>t.status);
function ingest(handle,bars,received,tag){
 const {workspaceRoot}=handle;
 const input={symbol:code,provider:'tencent',priceBasis:'unadjusted',currency:'CNY',asOf:received,observationHash:digest(bars),bars,
   provenance:{rawHash:meta.sha256,retrievedAt:Date.parse(meta.receivedAt),tag}};
 const write=()=>appendEvent(workspaceRoot,'analysis',input,{requestId:'independent-'+tag,now:received});
 const e=write();assert.equal(e.hash,write().hash);return e;
}
(async()=>{
 const fetched=await fetchPublicStockHistory({symbol:code,provider:s.quoteSource,historyDays:180},{now:received,requestJson:async url=>{
  const x=new URL(url),y=new URL(meta.url);
  assert.ok(x.origin+x.pathname===y.origin+y.pathname&&JSON.stringify([...x.searchParams])===JSON.stringify([...y.searchParams]));
  return {status:meta.status,raw};
 }});
 assert.equal(fetched.status,'observed-unverified');assert.equal(fetched.rawHash,meta.sha256);
 assert.equal(fetched.retrievedAt,received);assert.equal(fetched.priceBasis,'unadjusted');
 assert.equal(fetched.canTrade,false);assert.equal(fetched.canNotify,false);assert.equal(fetched.metadataAvailability.corporateActions,'unknown');
 const bars=fetched.stock.bars.filter(b=>b.date>day&&b.date<=through);
 assert.deepEqual(bars.map(r=>r.date),['2026-12-23','2026-12-24','2026-12-25']);
 assert.ok(bars.every(b=>b.knownAt===received&&b.corporateAction==null));output.raw.rawWindowDigest=digest(bars);
 const early=F.recordedAt,atOpen=Date.parse('2026-12-23T09:30:00+08:00'),basis={priceBasis:'unadjusted'};
 const late=publish('late-cutoff',now,basis),exact=publish('open-boundary',atOpen,basis),before=publish('open-minus-1ms',atOpen-1,basis);
 const missed=publish('undeclared-basis',early),sim=publish('declared-fixture',early,{...basis,fixture:true});
 const first=publish('raw-assume-unadjusted',early,basis);
 const end=['pending-close','calendar-unknown','calendar-unknown'],missing=['awaiting-original-evidence','awaiting-original-evidence',...end];
 const unknown=['corporate-action-unknown','corporate-action-unknown',...end];
 assert.deepEqual(statuses(late.read()),['late-observation','late-observation','late-observation','calendar-unknown','calendar-unknown']);
 assert.deepEqual(statuses(exact.read()),statuses(late.read()));
 assert.deepEqual(statuses(before.read()),missing);assert.deepEqual(statuses(first.read()),missing);
 assert.ok(missed.compact.reportedMissing.includes('ORIGINAL_PRICE_BASIS_UNVERIFIED'));
 assert.ok(!sim.compact.atSelection&&sim.compact.firstReasons.includes('SIMULATED_RESEARCH_EVIDENCE'));
 assert.equal(first.read(early).row.tasks[0].status,'pending-close');
 const originalID=first.stored.signalId;
 const rounds=[];
 function summarize(v){
  assert.equal(v.status,'no-freeze');assert.equal(v.counts,null);
  const independent=v.producerStrategyEvaluation,a=v.strategyEvaluation;
  assert.equal(a.summary.selected,0);assert.equal(independent.summary.selected,1);
  assert.equal(independent.totalGroups,5);assert.equal(independent.referenceCount,5);
  assert.ok(!independent.canTrade&&!independent.canNotify&&!independent.rankingCertified&&!independent.changesWeights&&!independent.canApprove);
  assert.ok(independent.groups.every(x=>x.expectedSamples===1&&x.netStrategyReturnPct===null&&x.verifiedEffective===false));
  const sum=k=>independent.groups.reduce((n,x)=>n+x[k],0);
  return {centralStatus:v.status,centralCounts:v.counts,centralNoFreezeDays:a.summary.noFreezeDays,independentNoFreezeDays:independent.summary.noFreezeDays,
   missingIdentity:independent.summary.missingIdentity,invalidOriginalRows:independent.invalidOriginalRows,versions:independent.summary.selected,
   windows:independent.referenceCount,observed:sum('observed'),pending:sum('pending'),unknown:sum('unknown'),
   measuredReturns:independent.groups.filter(g=>Number.isFinite(g.meanCompleteDayGrossPct)).length,
   ranking:independent.rankingCertified,orders:independent.canTrade,notifications:independent.canNotify};
 }
 const absentRule=publish('no-rule',early,basis);
 output.missingRule=summarize(readPickReviewResearch({...absentRule.base,now}));
 assert.equal(output.missingRule.invalidOriginalRows,1);assert.equal(output.missingRule.pending,0);
 async function update(expect){
  const reply=await runWorkspaceJob({...first.base,action:'daily-pick-update',through,now,guardWorkspaceWrite:true},{authorize});
  assert.ok(reply.ok,reply.error);assert.equal(reply.result.day,day);
  const out=reply.result.producerReview;assert.equal(out.taskCount,5);
  const last=first.journalView().at(-1);assert.equal(last.hash,out.hash);
  assert.equal(last.data.type,'daily-pick-producer-outcomes');assert.deepEqual(last.data.facts[0].tasks.map(x=>x.id),first.ids);
  const reread=first.read(now,readPickReviewResearch);
  assert.equal(reread.row.signalId,originalID);assert.deepEqual(statuses(reread),expect);
  assert.deepEqual(last.data.facts[0].tasks.map(t=>t.status),expect);
  assert.deepEqual(reply.result.needed,[{symbol:code,provider:s.quoteSource}]);
  const cold=await runWorkspaceJob({...first.base,action:'daily-pick-read',now});
  assert.equal(cold.ok,true,cold.error);assert.equal(cold.result.counts,null);
  assert.deepEqual(cold.result.producerReview.rows[0].tasks,reread.row.tasks);
  assert.equal(first.journalView().at(-1).hash,last.hash);
  rounds.push({states:expect,additionalDemand:reply.result.needed.length,journalRows:first.journalView().length,
   checkedAt:last.recordedAt,reviewDigest:last.hash,workerRereadMatches:true,summary:summarize(cold.result)});
 }
 await update(missing);
 const event=ingest(first,bars,received,'untouched');
 const checks=[];
 for(const [i,ref]of refs.entries()){
  const near=first.read(close(ref.target)).row.tasks[i],prior=first.read(received-1).row.tasks[i],present=first.read(received).row.tasks[i];
  assert.equal(near.status,'awaiting-original-evidence');assert.equal(prior.status,'awaiting-original-evidence');
  assert.equal(present.status,'corporate-action-unknown');assert.equal(present.receivedAt,received);
  assert.equal(present.archiveHash,event.hash);assert.equal(present.target,ref.target);assert.equal(present.days,ref.horizon);
  assert.equal(+present.rawChangePct.toFixed(6),ref.rawChangePct);assert.equal(present.changePct,null);
  checks.push({horizon:ref.horizon,target:ref.target,atTargetClose:near.status,beforeReceipt:prior.status,atReceipt:present.status,rawChangePct:ref.rawChangePct,
   unknownActionDays:present.corporateActionUnknownDates.length,netReturn:present.netReturn,attributable:present.changePct});
 }
 await update(unknown);await update(unknown);
 assert.notEqual(rounds[0].reviewDigest,rounds[1].reviewDigest);assert.equal(rounds[1].reviewDigest,rounds[2].reviewDigest);
 assert.equal(first.journalView().length,3);assert.equal(readEvents(first.workspaceRoot).length,1);
 output.replay={checks,rounds,taskIDsStable:true,duplicateReviewReused:true,originalSignalRestored:false,officialObservationCount:0};
 const conditions={
  'missing-middle':b=>[b[0],b[2]],
  'middle-no-volume':b=>{b[1].volume=0;return b},
  'middle-suspended':b=>{b[1].suspended=true;return b},
  'middle-action':b=>{for(const r of b){r.corporateAction=r.date===b[1].date;r.corporateActionKnownAt=received}return b},
  'action-known-after':b=>b.map(r=>({...r,corporateAction:false,corporateActionKnownAt:received+1})),
  'declared-no-action':b=>b.map(r=>({...r,corporateAction:false,corporateActionKnownAt:received})),
  'changed-identity':b=>{b[1].symbol='600519';return b}
 };
 const controlled={};
 for(const [label,edit]of Object.entries(conditions)){
  const h=publish('controlled-'+label,early,basis);ingest(h,edit(structuredClone(bars)),received,label);
  const v=h.read(now,dailyReview,true),second=h.read(now,dailyReview,true);
  assert.equal(v.hash,second.hash);assert.equal(h.journalView().length,2);
  controlled[label]={first:statuses(v)[0],third:statuses(v)[1],demand:v.needed.length,receiptReused:true};
 }
 const corrections=publish('alternating-declarations',early,basis);
 const transition=[];
 for(const [k,edit]of [['original',x=>x],['declared-no-action',conditions['declared-no-action']],['middle-action',conditions['middle-action']]]){
  const stamp=received+transition.length,altered=edit(structuredClone(bars));
  ingest(corrections,altered,stamp,'alternative-'+k);
  const check=corrections.read(now,dailyReview,true);
  const next=corrections.read(now,dailyReview,true);assert.equal(next.hash,check.hash);
  transition.push({control:k,first:statuses(check)[0],third:statuses(check)[1],entries:corrections.journalView().length,summary:summarize(readPickReviewResearch({...corrections.base,now}))});
 }
 assert.deepEqual(transition.map(x=>x.entries),[2,3,4]);
 output.controlledLifecycle=transition;
 output.alteredInputsOnly=controlled;
 console.log(JSON.stringify(output,null,2));
})().catch(e=>{console.error(e.message,e.stack.split('\n').find(x=>/chain.cjs/.test(x)));process.exitCode=1})
.finally(()=>fs.rmSync(tmp,{force:true,recursive:true}));
