'use strict';
// Read-only cross-worktree verification. The only authoritative records below
// come from the upstream fixtureOnly test helper, never a live resolver.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const test=require('node:test'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const requiredRoot=name=>{
 const value=process.env[name];
 if(typeof value!=='string'||!value.trim())throw Error(name+' is required; provide the authorized dependency checkout explicitly.');
 return path.resolve(value);
};
const roots={intelligence:path.resolve(process.env.FAYO_REPO_ROOT||path.join(__dirname,'../../../..')),
 rules:requiredRoot('FAYO_RULES_ROOT'),assistant:requiredRoot('FAYO_ASSISTANT_ROOT')};
const cases=[],writeAttempts=[],networkAttempts=[];
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
const bo=which=>path.join(roots[which],'V6_BO');
const readonlyRoots=[roots.rules,roots.assistant].map(x=>path.resolve(x)+path.sep);
const protect=file=>{if(typeof file==='string'&&readonlyRoots.some(root=>path.resolve(file)===root.slice(0,-1)||path.resolve(file).startsWith(root))){writeAttempts.push(file);throw Error('DEPENDENCY_WORKTREE_READ_ONLY');}};
for(const name of ['writeFileSync','appendFileSync','mkdirSync','rmSync','unlinkSync','renameSync','copyFileSync','chmodSync','symlinkSync']){
 const original=fs[name];fs[name]=function(...args){protect(args[0]);if(['renameSync','copyFileSync','symlinkSync'].includes(name))protect(args[1]);return original.apply(this,args);};
}
const originalOpen=fs.openSync;fs.openSync=function(file,flags,...args){if(typeof flags==='string'&&/[wa+]/.test(flags)||typeof flags==='number'&&(flags&(fs.constants.O_WRONLY|fs.constants.O_RDWR)))protect(file);return originalOpen.call(this,file,flags,...args);};
const noNetwork=name=>()=>{networkAttempts.push(name);throw Error('NO_NETWORK_IN_INTEROP_CHECK');};
globalThis.fetch=noNetwork('fetch');
for(const protocol of ['node:http','node:https'])for(const method of ['request','get'])require(protocol)[method]=noNetwork(protocol+'.'+method);
require('node:net').Socket.prototype.connect=noNetwork('socket.connect');

const {buildDailyConclusion,renderDailyConclusion}=require(path.join(bo('intelligence'),'src/core/research-daily-conclusion'));
const Rules=require(path.join(bo('rules'),'src/core/push-rules'));
const {fixture,NOW}=require(path.join(bo('rules'),'tests/helpers/push-rule-fixture'));
const {createResearchProducerGuard}=require(path.join(bo('assistant'),'src/server/assistant-research-producer'));
const day='20261130',summary=buildDailyConclusion([],{asOf:NOW}),rendered=renderDailyConclusion(summary);
const initialModuleHashes=new Map(Object.keys(require.cache).filter(file=>Object.values(roots).some(root=>file.startsWith(root+path.sep)))
 .map(file=>[file,sha(fs.readFileSync(file))]));
function metadata(){
 return Object.fromEntries(Object.entries(roots).map(([name,root])=>{
  const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',env:{...process.env,GIT_OPTIONAL_LOCKS:'0'},stdio:['ignore','pipe','pipe']});
  const head=git(['rev-parse','HEAD']).trim();
  const loadedFiles=[...initialModuleHashes].filter(([file])=>file.startsWith(root+path.sep)).map(([file,sha256])=>{
   const relative=path.relative(root,file);let headSha256=null;
   try{headSha256=sha(git(['show',head+':'+relative]));}catch{}
   return {path:relative,sha256,headSha256,workingTreeMatchesHead:headSha256===sha256,unchangedDuringVerification:sha(fs.readFileSync(file))===sha256};
  });
  return [name,{rootSource:name==='intelligence'?(process.env.FAYO_REPO_ROOT?'FAYO_REPO_ROOT':'repository-relative-default'):
   name==='rules'?'FAYO_RULES_ROOT':'FAYO_ASSISTANT_ROOT',head,loadedFiles,
   uncommittedLoadedFiles:loadedFiles.filter(x=>!x.workingTreeMatchesHead).map(x=>x.path)}];
 }));
}
function state(rule='B01.01',purpose='report'){
 const value=fixture(rule,purpose);value.input.message.text=rendered;value.input.message.force=true;value.input.message.score=100;
 value.input.force=true;value.input.context.priority='P0';value.seal();
 const resolve=id=>{const record=value.records[id];if(record)assert.equal(record.fixtureOnly,true,'only isolated test records may resolve');return record;};
 value.options.resolveEvidence=resolve;return value;
}
function guardHarness(patch={}){
 let configuration={configured:true,preferences:{enabled:true,mode:'ai-research'}},current=day,primary=true,privateReady=true,open=true;
 let source={fixtureOnly:true,origin:'isolated-rendered-research-summary',summary:structuredClone(summary),revision:1},onRead=null;
 const guard=createResearchProducerGuard({purpose:'learning-daily',text:rendered,day,source,
  readSource:()=>{if(onRead)onRead();return source;},readConfiguration:()=>configuration,currentDay:()=>current,
  isPrimary:()=>primary,privateReady:()=>privateReady,isOpenDay:()=>open,...patch});
 return {guard,setPreferences:value=>{configuration={configured:true,preferences:value};},removeSavedSettings:()=>{configuration={configured:false};},
  setDay:value=>{current=value;},changeSource:()=>{source.revision++;},setSource:value=>{source=value;},
  setPrimary:value=>{primary=value;},setPrivate:value=>{privateReady=value;},setOpen:value=>{open=value;},onRead:fn=>{onRead=fn;}};
}
const codes=policy=>policy.reasons.map(x=>x.code);
function combine(s,h){const producer=h.guard?.beforeSend()??{ok:false,reason:'unregistered-research-purpose'},policy=Rules.evaluatePushRules(s.input,s.options);
 return {fixtureEligible:producer.ok===true&&policy.decision==='allow',producer,policy,productionSendAllowed:false,transportInvoked:false};}
function check(name,run){test(name,()=>{const details=run();cases.push({name,status:'passed',...details});});}

check('renderer exports report-only content and no production message identity or send authority',()=>{
 assert.ok(rendered.includes('研究结论'));assert.equal(summary.delivery.status,'report-only');assert.equal(summary.delivery.messageId,null);
 assert.equal(summary.canNotify,false);assert.equal(summary.canTrade,false);
 for(const purpose of ['learning-daily','missed-seals-review','pushed-close-outcomes']){
  const h=guardHarness({purpose});assert.deepEqual(Object.keys(h.guard),['beforeSend']);assert.equal(h.guard.beforeSend().ok,true);
 }
 assert.equal(guardHarness({purpose:'fayo-daily-research-conclusion'}).guard,null);
 return {summaryHash:sha(JSON.stringify(summary)),textHash:sha(rendered),messageId:null,guardGrantsCatalogAdmission:false,newPurposeRegistered:false};
});
check('complete isolated B report remains B/P3 even with force, high score and requested P0',()=>{
 const result=combine(state(),guardHarness());assert.equal(result.fixtureEligible,true,JSON.stringify(result));
 assert.equal(result.policy.scopeCategory,'B');assert.equal(result.policy.priority,'P3');assert.equal(result.policy.canExecute,false);
 assert.equal(result.policy.deliveryVerified,false);assert.ok(result.policy.requiredActions.every(x=>x.status==='pending-integration'));
 return {isolatedPositiveControl:true,scope:result.policy.scopeCategory,priority:result.policy.priority,sendAuthority:false};
});
check('unreviewed new rendered text cannot borrow the approval of an old report body',()=>{
 const s=fixture('B01.01','report');s.input.message.text=rendered;s.input.force=true;s.input.message.score=100;
 const result=combine(s,guardHarness());assert.equal(result.producer.ok,true);assert.equal(result.fixtureEligible,false);assert.ok(codes(result.policy).includes('SOURCE_REVIEW_REQUIRED'));
 return {producer:result.producer.ok,decision:result.policy.decision,reasons:codes(result.policy)};
});
check('missing catalog admission cannot be supplied by source guard, force or high score',()=>{
 const s=state();s.input.reviews={};const result=combine(s,guardHarness());
 assert.equal(result.fixtureEligible,false);assert.ok(codes(result.policy).includes('SOURCE_REVIEW_REQUIRED'));
 return {decision:result.policy.decision,reasons:codes(result.policy)};
});
check('missing trigger facts stay insufficient despite complete isolated review receipts',()=>{
 const s=state();delete s.records[s.input.factEvidence['B01.01'][0]];s.seal();const result=combine(s,guardHarness());
 assert.equal(result.fixtureEligible,false);assert.ok(codes(result.policy).includes('TRIGGER_EVIDENCE_REQUIRED'));
 return {decision:result.policy.decision,reasons:codes(result.policy)};
});
check('A opportunity requires all original nine facts; score and force do not fill one missing fact',()=>{
 const s=state('A04.01','execution_hint');const control=combine(s,guardHarness());assert.equal(control.policy.decision,'allow',JSON.stringify(control.policy.reasons));
 assert.equal(control.policy.scopeCategory,'A');assert.equal(control.policy.priority,'P1');
 delete s.records[s.input.factEvidence['A04.09'][0]];s.seal();const result=combine(s,guardHarness());
 assert.equal(result.fixtureEligible,false);assert.ok(codes(result.policy).includes('OPPORTUNITY_CONDITIONS_INCOMPLETE'));
 return {isolatedControlScope:'A',isolatedControlPriority:'P1',decision:result.policy.decision,reasons:codes(result.policy)};
});
check('an explicit C prohibition blocks the rendered summary globally',()=>{
 const s=state();s.addFact('C02.04',{assertions:{'C02.04':true}});s.seal();const result=combine(s,guardHarness());
 assert.equal(result.fixtureEligible,false);assert.equal(result.policy.decision,'deny');assert.equal(result.policy.scopeCategory,'C');
 assert.ok(codes(result.policy).includes('PROHIBITED_RULE_MATCH'));return {decision:result.policy.decision,scope:result.policy.scopeCategory,reasons:codes(result.policy)};
});
for(const [name,preferences]of [['assistant-disabled',{enabled:false}],['research-category-disabled',{enabled:true,categories:{research:false}}],
 ['holdings-only-subscription',{enabled:true,mode:'holdings-only'}],['market-only-subscription',{enabled:true,mode:'market-summary'}]])
 check(name+' blocks a catalog-allowed report',()=>{
  const h=guardHarness();h.setPreferences(preferences);const result=combine(state(),h);assert.equal(result.policy.decision,'allow');assert.equal(result.fixtureEligible,false);
  return {policy:result.policy.decision,producerReason:result.producer.reason};
 });
check('original B category opt-out cannot be overridden by report priority claims',()=>{
 const s=state();s.input.context.enabledModules.B01=false;const result=combine(s,guardHarness());
 assert.equal(result.fixtureEligible,false);assert.ok(codes(result.policy).includes('USER_CATEGORY_DISABLED'));return {decision:result.policy.decision,reasons:codes(result.policy)};
});
check('source fingerprint drift invalidates the original producer guard permanently',()=>{
 const h=guardHarness();assert.equal(h.guard.beforeSend().ok,true);h.changeSource();const result=combine(state(),h);
 assert.equal(result.fixtureEligible,false);assert.equal(result.producer.reason,'original-research-source-changed');
 h.setSource({fixtureOnly:true,origin:'isolated-rendered-research-summary',summary:structuredClone(summary),revision:1});assert.equal(h.guard.beforeSend().ok,false);
 return {producerReason:result.producer.reason,stickyRejection:true};
});
check('subscription removal or disablement while waiting remains blocked before send',()=>{
 const reasons=[];for(const mutate of [h=>h.removeSavedSettings(),h=>h.setPreferences({enabled:false})]){
  const h=guardHarness();assert.equal(h.guard.beforeSend().ok,true);mutate(h);const result=combine(state(),h);assert.equal(result.fixtureEligible,false);reasons.push(result.producer.reason);
 }return {producerReasons:reasons};
});
check('source reader callback cannot change subscriptions after the first check',()=>{
 const h=guardHarness();h.onRead(()=>h.setPreferences({enabled:false}));const result=combine(state(),h);
 assert.equal(result.fixtureEligible,false);assert.equal(result.producer.reason,'assistant-disabled');return {producerReason:result.producer.reason};
});
check('cross-day queued summary is blocked by the original report day',()=>{
 const h=guardHarness();h.setDay('20261201');const result=combine(state(),h);assert.equal(result.fixtureEligible,false);
 assert.equal(result.producer.reason,'original-report-day-changed');return {producerReason:result.producer.reason};
});
check('explicit message expiry survives force and high score',()=>{
 const s=state();s.input.message.expiresAt=NOW+500;s.seal();s.options.now=NOW+500;const result=combine(s,guardHarness());
 assert.equal(result.fixtureEligible,false);assert.ok(codes(result.policy).includes('MESSAGE_EXPIRED'));return {decision:result.policy.decision,reasons:codes(result.policy)};
});
check('expired original source and expired report schedule are independently blocked',()=>{
 const old=state();old.options.now=NOW+60001;const oldResult=combine(old,guardHarness());assert.equal(oldResult.fixtureEligible,false);assert.ok(codes(oldResult.policy).includes('SOURCE_EVENT_EXPIRED'));
 const ended=state();ended.input.context.schedule.windowEnd=NOW;const endedResult=combine(ended,guardHarness());assert.equal(endedResult.fixtureEligible,false);assert.ok(codes(endedResult.policy).includes('SCHEDULE_WINDOW_EXPIRED'));
 return {sourceReasons:codes(oldResult.policy),scheduleReasons:codes(endedResult.policy)};
});
check('private-route or primary-role loss blocks the original producer guard',()=>{
 const reasons=[];for(const mutate of [h=>h.setPrimary(false),h=>h.setPrivate(false)]){const h=guardHarness();mutate(h);const result=combine(state(),h);assert.equal(result.fixtureEligible,false);reasons.push(result.producer.reason);}
 const s=state();s.input.context.channel.visibility='public';const result=combine(s,guardHarness());assert.equal(result.fixtureEligible,false);assert.ok(codes(result.policy).includes('PRIVATE_CONTENT_PUBLIC_ROUTE'));
 return {producerReasons:reasons,policyReasons:codes(result.policy)};
});
check('a correction without the existing original-message link remains insufficient',()=>{
 const s=state('A06.01','risk_alert');delete s.input.message.originalMessageId;s.input.context.previousDeliveries=[];s.seal();
 const result=combine(s,guardHarness());assert.equal(result.fixtureEligible,false);assert.ok(codes(result.policy).includes('ORIGINAL_MESSAGE_LINK_REQUIRED'));
 return {decision:result.policy.decision,reasons:codes(result.policy),realOriginalMessageId:null};
});
test.after(()=>{
 const dependencies=metadata();assert.deepEqual(writeAttempts,[]);assert.deepEqual(networkAttempts,[]);
 assert.ok(Object.values(dependencies).every(dep=>dep.loadedFiles.every(file=>file.unchangedDuringVerification)),'loaded modules changed during verification; rerun against a stable snapshot');
 const report={schemaVersion:1,scriptVersion:'portable-env-roots-v1',mode:'readonly-cross-worktree-isolated-fixture-verification',verifiedAt:new Date().toISOString(),
  dependencies,cases,caseCount:cases.length,ruleSetVersion:Rules.RULE_SET_VERSION,
  renderedSummary:{sha256:sha(rendered),bytes:Buffer.byteLength(rendered),productionMessageId:summary.delivery.messageId,deliveryStatus:summary.delivery.status},
  isolation:{fixtureOnlyResolver:true,productionEvidenceResolverUsed:false,productionApprovalsCreated:false,productionMessageIdsCreated:false,
   dependencyWriteAttempts:writeAttempts.length,networkAttempts:networkAttempts.length,transportInvoked:false,externalDeliveryVerified:false},
  integrationStatus:'not-wired-to-dev-production-notification-call-sites; parent must merge and validate dependency commits',
  limitations:['Positive controls use only upstream fixtureOnly review records and identities; none are production approvals.',
   'Producer beforeSend narrows existing authority and does not issue catalog approval.',
   'Pure rules leave D10 final recheck and D11 original transport receipt pending.',
   'No production sender, queue, live resolver, account or device was invoked.']};
 // Emit the report for the caller to archive. The script itself writes no
 // files, including when all three supplied roots are the merged checkout.
 process.stdout.write('FAYO_PUSH_INTEROP_RESULT '+JSON.stringify(report)+'\n');
 process.stdout.write(JSON.stringify({caseCount:report.caseCount,ruleSetVersion:report.ruleSetVersion,dependencyHeads:Object.fromEntries(Object.entries(dependencies).map(([k,v])=>[k,v.head])),isolation:report.isolation})+'\n');
});
