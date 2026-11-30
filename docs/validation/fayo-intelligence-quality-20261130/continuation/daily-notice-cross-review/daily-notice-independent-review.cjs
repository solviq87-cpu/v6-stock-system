'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const repo=path.resolve(process.env.FAYO_REPO_ROOT||path.join(__dirname,'../../../../..'));
const root=path.join(repo,'V6_BO');
const crypto=require('node:crypto');
const sourceFiles=['V6_BO/src/core/research-daily-notice.js','V6_BO/src/core/research-workspace.js','V6_BO/tests/research-daily-notice.test.js'];
const sourceHashes=()=>Object.fromEntries(sourceFiles.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(repo,file))).digest('hex')]));
const beforeHashes=sourceHashes();
const S=require(path.join(root,'src/core/research-workspace-store'));
const D=require(path.join(root,'src/core/research-workspace-decision'));
const F=require(path.join(root,'tests/helpers/research-workspace-fixtures'));
const B=require(path.join(root,'src/core/research-daily-conclusion'));
const N=require(path.join(root,'src/core/research-daily-notice'));
const results=[],failures=[];let network=0;
globalThis.fetch=()=>{network++;throw Error('NETWORK_FORBIDDEN');};
for(const namespace of ['node:http','node:https'])for(const method of ['request','get'])require(namespace)[method]=()=>{network++;throw Error('NETWORK_FORBIDDEN');};
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-independent-daily-notice-'));
const now=F.at(70)+100;
function item(symbol='600001'){
 return {symbol,name:'独立合成来源检查',signalId:'independent-signal-'+symbol,horizon:5,expiresAt:F.at(71),
 quality:{usable:true},blockedBySafety:false,tradable:true,strategy:{version:'audit-v1',pass:true,riskFilter:{pass:true}},
 rationale:{symbol,asOf:F.at(70),rationaleVersion:'audit-rationale-v1',strategyVersion:'audit-v1',
 selection:{watchEligible:true,officialCandidate:false},reviewPriority:{lane:'observed-watch',order:0,missing:[],riskReasons:[],sourceStatus:'unique'},
 sector:{name:'设备',status:'imported-unverified'},conditions:{satisfied:[{id:'condition-1',status:'reported-match'}],waiting:[],invalidation:['原证据撤回则失效']},risks:[],
 evidenceReferences:['feed','market','sector'].map(kind=>({kind,source:'tencent',tradeDate:F.dates[70],observedAt:F.at(70)-1000,
 knownAt:F.at(70)-800,availableAt:F.at(70)-900,recordedAt:F.at(70)-700,status:'observed-unverified'})),
 evidenceIndependence:{independenceCertified:false,independentConfirmations:null}}};
}
let sequence=0;
function inputs(mutator){
 const one=item(),two=item('600002');two.rationale.conditions.waiting=['等待600003原公告核对'];mutator?.(one,two);
 const run=path.join(dir,'run-'+(++sequence));
 const data=D.screeningRecord({items:[one,two]},{asOf:F.at(70),provenance:'independent-synthetic-only'});
 S.appendEvent(run,'screen',data,{requestId:'independent_screen_source',now:F.at(70)+1});
 S.appendEvent(run,'analysis',D.buildWorkspaceDecision(F.fixture(),F.native()),{requestId:'independent_analysis_source',now:F.at(70)+2});
 const events=S.readEvents(run,{asOf:now}),screen=events.find(e=>e.kind==='screen'),analysis=events.find(e=>e.kind==='analysis');
 const summary=B.buildDailyConclusion(events,{asOf:now,screenEvent:screen,selectedEvent:analysis});
 const attachment=N.buildDailyResearchAttachment(summary,{now,screenEvent:screen,analysisEvent:analysis});
 return {screen,analysis,summary,attachment};
}
const original={text:'原收盘复盘正文',source:{review:{date:F.dates[70].replaceAll('-',''),items:[{code:'600888',name:'原复盘股票'}],originalEvidence:'preserve-original-value'}},contentCategories:['market','stock']};
function check(name,fn){try{const value=fn();results.push({name,status:'passed',...value});}catch(e){failures.push({name,status:'failed',error:e.message});}}
const control=inputs();
check('actual hash-chain source produces a frozen classified attachment',()=>{
 const a=control.attachment;assert.equal(a.status,'prepared');assert.equal(Object.isFrozen(a),true);
 assert.equal(a.delivery.messageId,null);assert.equal(a.delivery.sourceMessageId,null);assert.equal(a.canNotify,false);assert.equal(a.authorizesDelivery,false);
 for(const category of ['market','sector','stock','research'])assert.ok(a.contentCategories.includes(category));
 for(const code of ['600001','600002','600003'])assert.ok(a.codes.includes(code),code);
 assert.equal(network,0);return {codes:a.codes,categories:a.contentCategories};
});
check('same frozen input at a later same-day read keeps identity and body stable',()=>{
 const again=B.buildDailyConclusion([control.screen,control.analysis],{asOf:now+500,screenEvent:control.screen,selectedEvent:control.analysis});
 const a=N.buildDailyResearchAttachment(again,{now:now+500,screenEvent:control.screen,analysisEvent:control.analysis});
 assert.equal(a.fingerprint,control.attachment.fingerprint);assert.equal(a.text,control.attachment.text);
 return {fingerprint:a.fingerprint};
});
check('historical and explicit historical requests are unavailable',()=>{
 for(const options of [{now:F.at(71)},{now,historical:true}]){
 const a=N.buildDailyResearchAttachment(control.summary,{screenEvent:control.screen,analysisEvent:control.analysis,...options});assert.equal(a.status,'unavailable');}
});
check('future summary and future source receipt are unavailable',()=>{
 const s=structuredClone(control.summary);s.asOf=now+1;
 assert.equal(N.buildDailyResearchAttachment(s,{now,screenEvent:control.screen,analysisEvent:control.analysis}).status,'unavailable');
 const screen=structuredClone(control.screen);screen.recordedAt=now+1;
 assert.equal(N.buildDailyResearchAttachment(control.summary,{now,screenEvent:screen,analysisEvent:control.analysis}).status,'unavailable');
});
check('withdrawn and incomplete original evidence remains watch-only in attachment',()=>{
 const x=inputs(one=>{one.rationale.evidenceReferences[1].status='withdrawn';});
 assert.equal(x.summary.priority.length,0);assert.equal(x.attachment.status,'prepared');
 assert.equal(x.attachment.source.priority.length,0);assert.equal(x.attachment.source.watch.length,2);
 assert.equal(x.attachment.canNotify,false);assert.equal(x.attachment.source.watch[0].evidenceReferences[1].status,'withdrawn');
});
check('composition preserves original source and report while binding both complete texts',()=>{
 const initial=structuredClone(original),r=N.composeDailyResearchReview(original,control.attachment,{now});
 assert.equal(r.ok,true);assert.deepEqual(original,initial);assert.deepEqual(r.report.source.review,original.source.review);
 assert.equal(r.report.text,original.text+'\n\n'+control.attachment.text);
 assert.equal(r.report.source.dailyResearchNotice.composedTextDigest,r.textDigest);assert.equal(r.canNotify,false);assert.equal(r.authorizesDelivery,false);
 assert.equal(Object.hasOwn(r.report,'messageId'),false);assert.equal(r.delivery.messageId,null);
 assert.ok(r.reasonCodes.includes('ORIGINAL_RULE_ADMISSION_REQUIRED'));
 assert.deepEqual(N.composeDailyResearchReview(original,control.attachment,{now}),r);
});
check('altered attachment body and source are rejected without reusing old digests',()=>{
 for(const mutate of [a=>a.text+='新增消息',a=>a.source.screen.id='a'.repeat(64),a=>a.codes=[],a=>a.contentCategories=['research']]){
  const a=structuredClone(control.attachment);mutate(a);assert.equal(N.composeDailyResearchReview(original,a,{now}).ok,false);
 }
});
check('original message identity and admission flags cannot be borrowed for new body',()=>{
 for(const patch of [{messageId:'existing-message'},{sourceMessageId:'existing-source-message'},{approved:true},{pushPolicy:{decision:'allow'}},{canNotify:true},{authorizesDelivery:true}])
 assert.equal(N.composeDailyResearchReview({...original,...patch},control.attachment,{now}).ok,false);
 const first=N.composeDailyResearchReview(original,control.attachment,{now});
 assert.equal(N.composeDailyResearchReview(first.report,control.attachment,{now}).ok,false);
});
check('queued candidate expiry and next day composition are rejected',()=>{
 for(const later of [F.at(71),F.at(71)+1])assert.equal(N.composeDailyResearchReview(original,control.attachment,{now:later}).ok,false);
 const expiring=inputs(one=>{one.expiresAt=now+50;}),a=expiring.attachment;
 assert.equal(a.status,'prepared');assert.equal(N.composeDailyResearchReview(original,a,{now}).ok,true);
 assert.equal(N.composeDailyResearchReview(original,a,{now:now+50}).ok,false);
});
check('same original source cannot relabel a withdrawn observation as an eligible priority',()=>{
 const x=inputs(one=>{one.rationale.evidenceReferences[1].status='withdrawn';});
 const s=structuredClone(x.summary),row=s.watch.shift();row.eligible=true;row.reasons=[];row.waiting=[];
 s.priority.push(row);s.coverage.priority=1;s.coverage.eligible=1;s.coverage.watch=s.watch.length;
 const a=N.buildDailyResearchAttachment(s,{now,screenEvent:x.screen,analysisEvent:x.analysis});
 assert.equal(a.status,'unavailable');
});
check('supplied source event content must match its immutable hash',()=>{
 const e=structuredClone(control.screen);e.data.rows[0].name='篡改源内容';
 const a=N.buildDailyResearchAttachment(control.summary,{now,screenEvent:e,analysisEvent:control.analysis});
 assert.equal(a.status,'unavailable');
});
assert.deepEqual(sourceHashes(),beforeHashes,'source bytes must remain frozen during independent review');
const result={scope:'independent daily research content adapter review',sourceHashes:beforeHashes,sourceUnchanged:true,results,failures,checks:results.length+failures.length,
 passed:results.length,failed:failures.length,networkCalls:network,sourceCodeModified:false,realMessagesSent:0};
fs.writeFileSync(path.join(__dirname,'daily-notice-independent-review.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
fs.rmSync(dir,{recursive:true,force:true});if(failures.length)process.exitCode=1;
