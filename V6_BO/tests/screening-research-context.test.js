'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const D=require('../src/core/research-workspace-decision'),W=require('../src/core/research-workspace'),S=require('../src/core/research-workspace-store');
const asOf=Date.parse('2026-11-03T16:30:00+08:00'),expiresAt=Date.parse('2026-11-04T09:30:00+08:00');
function item(symbol='600001'){
 return {symbol,name:'原研究候选',score:0,quality:{usable:true},blockedBySafety:false,tradable:true,
  signalId:'original-signal-'+symbol,strategy:{pass:true,version:'original-v3',topDrivers:[{strategy:'原策略',score:60,hits:['原条件']}]},
  expiresAt,horizon:{sessions:1},rationale:{symbol,asOf,rationaleVersion:'research-v2',strategyVersion:'original-v3',
   selection:{status:'official-candidate',officialCandidate:true,watchEligible:true,ruleCount:1,independentFamilyCount:1,
    rules:[{id:'original:one',name:'原条件',family:'original',status:'matched',evidence:['已观察到条件']}]},
   market:{status:'unknown',breadthScore:null,source:null},sector:{status:'unknown',name:null,relativeStrength:null,source:null},
   price:{status:'source-reported-unverified',date:'2026-11-03',close:10,previousClose:10,changePct:0,source:'eastmoney',observedAt:asOf-1000},
   evidenceReferences:[{kind:'feed',source:'eastmoney',tradeDate:'2026-11-03',observedAt:asOf-1000,knownAt:asOf-1000,availableAt:asOf-900,recordedAt:asOf-800,status:'source-reported-unverified'}],
   conditions:{satisfied:[{id:'original:one',name:'原条件',status:'reported-match'}],waiting:['等待独立证据'],invalidation:['原条件不再满足']},
   risks:['成交风险'],limitations:['缺少独立行业基准'],reviewPriority:{lane:'evidence-review',missing:['市场证据不足']},
   evidenceIndependence:{independenceCertified:false,independentConfirmations:null,matchedFamilyCount:1,sharedEvidenceGroups:['price']},
   ruleCoverage:{providedMatchedRules:1,displayedMatchedRules:1,omittedRuleIds:[],upstreamScope:'reported-rules-only'},canTrade:true,canNotify:true}};
}
function root(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-screen-context-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'workspace');}
test('screen freezes original rationale identity, evidence clocks, unknowns, zero and explicit expiry without changing ranking',()=>{
 const original=item(),before=structuredClone(original),record=D.screeningRecord({items:[original]},{asOf}),row=record.rows[0],context=row.researchContext;
 assert.ok(context);assert.equal(context.status,'recorded');assert.equal(context.sourceAsOf,asOf);assert.equal(context.signalId,original.signalId);
 assert.equal(context.rationaleVersion,'research-v2');assert.equal(context.strategyVersion,'original-v3');assert.equal(context.expiresAt,expiresAt);
 assert.deepEqual(context.horizon,{sessions:1});assert.equal(context.validUntil,null);assert.equal(context.holdingPeriod,null);
 assert.deepEqual(context.conditions,before.rationale.conditions);assert.deepEqual(context.evidenceReferences,before.rationale.evidenceReferences);
 assert.equal(context.market.breadthScore,null);assert.equal(context.price.changePct,0);assert.deepEqual(context.risks,['成交风险']);
 assert.equal(context.evidenceIndependence.independenceCertified,false);assert.equal(context.canTrade,false);assert.equal(context.canNotify,false);
 assert.equal(row.score,0);assert.equal(row.rank,1);assert.equal(row.status,'selected');assert.deepEqual(row.conditions,before.strategy.topDrivers);
 original.rationale.conditions.waiting.push('后来信息');original.rationale.evidenceReferences[0].observedAt=asOf+1;
 assert.deepEqual(context.conditions,before.rationale.conditions);assert.deepEqual(context.evidenceReferences,before.rationale.evidenceReferences);
});
test('future, mismatched and absent rationale do not become historical screening knowledge',()=>{
 const future=item(),mismatch=item('600002'),missing=item('600003');future.rationale.asOf=asOf+1;future.rationale.expiresAt=expiresAt;delete future.expiresAt;
 mismatch.rationale.symbol='600009';delete missing.rationale;delete missing.signalId;delete missing.strategy.version;delete missing.expiresAt;delete missing.horizon;
 const rows=D.screeningRecord({items:[future,mismatch,missing]},{asOf}).rows;
 for(const row of rows){assert.equal(row.researchContext.status,'unknown');assert.equal(row.researchContext.conditions,null);assert.equal(row.researchContext.evidenceReferences,null);}
 assert.equal(rows[0].researchContext.reason,'RATIONALE_AFTER_SCREEN');assert.equal(rows[1].researchContext.reason,'RATIONALE_IDENTITY_MISMATCH');
 assert.equal(rows[0].researchContext.expiresAt,null);
 assert.equal(rows[2].researchContext.signalId,null);assert.equal(rows[2].researchContext.strategyVersion,null);assert.equal(rows[2].researchContext.sourceAsOf,null);assert.equal(rows[2].researchContext.expiresAt,null);
});
test('a later source receipt is retained as a limitation, never promoted to evidence known at the signal',()=>{
 const original=item();original.rationale.evidenceReferences[0].recordedAt=asOf+10;
 const c=D.screeningRecord({items:[original]},{asOf:asOf+1000}).rows[0].researchContext;
 assert.equal(c.status,'partial');assert.equal(c.reason,'EVIDENCE_CLOCK_AFTER_SIGNAL');assert.equal(c.evidenceReferences[0].recordedAt,asOf+10);
 assert.equal(c.evidenceReferences[0].status,'not-known-at-signal');assert.equal(c.evidenceReferences[0].reportedStatus,'source-reported-unverified');
});
test('withdrawal, conflict, simulation and invalidity declarations survive freezing and block actual daily priority',()=>{
 const {buildDailyConclusion}=require('../src/core/research-daily-conclusion');
 for(const patch of [{retracted:true},{withdrawn:true},{sourceConflict:true},{conflict:true},{simulated:true},{synthetic:true},{invalidated:true},{expired:true},
  {evidenceStatus:'retracted'},{status:'withdrawn'},{quality:{usable:false}},{mode:'simulation'},{closed:false},{source:'mock'},
  {receivedAt:asOf+1},{sourceTimestamp:asOf+1},{firstKnownAt:asOf+1},{retractedAt:asOf-1}]){
  const input=item();input.strategy.riskFilter={pass:true};input.rationale.risks=[];input.rationale.conditions.waiting=[];
  input.rationale.reviewPriority={lane:'observed-watch',missing:[],riskReasons:[],sourceStatus:'unique'};
  input.rationale.evidenceReferences=['feed','market','sector'].map(kind=>({...input.rationale.evidenceReferences[0],kind}));
  Object.assign(input.rationale.evidenceReferences[1],patch);
  const data=D.screeningRecord({items:[input]},{asOf}),context=data.rows[0].researchContext;
  assert.equal(context.status,'partial',JSON.stringify(patch));
  for(const [key,value]of Object.entries(patch))assert.deepEqual(context.evidenceReferences[1][key],value);
  const screen={kind:'screen',hash:S.digest(data),recordedAt:asOf,sequence:1,data};
  assert.equal(buildDailyConclusion([screen],{asOf}).priority.length,0,JSON.stringify(patch));
 }
});
test('expiry uses the existing strict research clock and cannot bypass context capacity with a long fraction',()=>{
 const input=item();input.expiresAt='2026-11-04T09:30:00.'+'0'.repeat(12000)+'+08:00';input.validUntil='2026-02-30T09:30:00+08:00';
 const context=D.screeningRecord({items:[input]},{asOf}).rows[0].researchContext;
 assert.equal(context.expiresAt,null);assert.equal(context.validUntil,null);assert.equal(context.status,'partial');assert.ok(context.truncation.fields.includes('expiresAt'));
 assert.ok(Buffer.byteLength(JSON.stringify(context))<=6*1024);
 input.rationale.evidenceReferences[0].source=123;assert.equal(D.screeningRecord({items:[input]},{asOf}).rows[0].researchContext.status,'partial');
});
test('the existing screen archive and workspace/export consume the frozen context after restart',t=>{
 const dir=root(t);t.mock.method(Date,'now',()=>asOf+1000);
 const saved=W.saveScreen(dir,{items:[item()]},'same-input-fixture');assert.equal(saved.status,'saved');
 const events=S.readEvents(dir),screen=events.find(e=>e.kind==='screen');assert.ok(screen);assert.equal(screen.hash,saved.runId);
 const view=W.workspaceView(dir,{screenId:saved.runId});assert.equal(view.screening.rows[0].researchContext.signalId,'original-signal-600001');
 assert.deepEqual(view.screening.rows[0].researchContext,screen.data.rows[0].researchContext);
 assert.equal(S.readEvents(dir,{asOf}).filter(e=>e.kind==='screen').length,0);
 const exported=W.exportResearch(view);assert.equal(exported.canTrade,false);assert.ok(JSON.stringify(exported).includes('original-signal-600001'));
});
test('bounded context retains all 2000 original rows and reports omitted evidence without breaking the 2 MiB archive',t=>{
 const dir=root(t);t.mock.method(Date,'now',()=>asOf+1000);const long='证据说明'.repeat(3000);
 const items=Array.from({length:2000},(_,i)=>{const v=item(String(600000+i));v.rationale.risks=Array(40).fill(long);v.rationale.conditions.waiting=Array(40).fill(long);return v;});
 const record=D.screeningRecord({items},{asOf});assert.equal(record.rows.length,2000);assert.equal(record.rows.at(-1).rank,2000);assert.equal(record.rows.at(-1).symbol,'601999');
 assert.ok(Buffer.byteLength(JSON.stringify(record))<2*1024*1024-8192);assert.ok(record.researchContextCoverage.omitted>0);
 assert.ok(record.rows.some(row=>row.researchContext?.status==='omitted-capacity'));assert.ok(record.rows[0].researchContext.truncation.fields.length);
 assert.equal(record.rows.at(-1).researchContext.signalId,'original-signal-601999');assert.equal(record.researchContextCoverage.identityOmitted,0);
 const saved=W.saveScreen(dir,{items},'bounded-fixture');assert.equal(saved.status,'saved');assert.equal(S.readEvents(dir).find(e=>e.kind==='screen').data.rows.length,2000);
});
