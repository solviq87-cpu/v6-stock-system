'use strict';
// Exercise the current workspace/export attachment with the unchanged review
// builder, producer and policy adapter from the separately owned dependency.
// All records below are isolated fixtures. No production sender is loaded.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const test=require('node:test'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const repo=path.resolve(process.env.FAYO_REPO_ROOT||path.join(__dirname,'../../../../..'));
const required=name=>{if(!process.env[name])throw Error(name+' must identify the authorized fixed checkout');return path.resolve(process.env[name]);};
const assistant=required('FAYO_ASSISTANT_ROOT'),rules=required('FAYO_RULES_ROOT');
const expected={assistant:'3eb96d9a3e055deaf7b224cd3afa825f64fb1aab',rules:'8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb'};
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const git=(root,...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024,env:{...process.env,GIT_OPTIONAL_LOCKS:'0'}});
for(const [key,root] of Object.entries({assistant,rules}))assert.equal(git(root,'rev-parse','HEAD').trim(),expected[key]);
const dependencyWrites=[],networkAttempts=[];
function protect(file){if(typeof file!=='string')return;const full=path.resolve(file);if([assistant,rules].some(root=>full===root||full.startsWith(root+path.sep))){dependencyWrites.push(full);throw Error('READ_ONLY_DEPENDENCY');}}
for(const method of ['writeFileSync','appendFileSync','rmSync','unlinkSync','renameSync','copyFileSync','chmodSync','symlinkSync']){
 const original=fs[method];fs[method]=function(...args){protect(args[0]);if(['renameSync','copyFileSync','symlinkSync'].includes(method))protect(args[1]);return original.apply(this,args);};
}
const noNetwork=name=>()=>{networkAttempts.push(name);throw Error('NO_NETWORK_IN_COMBINATION_TEST');};
globalThis.fetch=noNetwork('fetch');
for(const protocol of ['node:http','node:https'])for(const method of ['get','request'])require(protocol)[method]=noNetwork(protocol+'.'+method);
require('node:net').Socket.prototype.connect=noNetwork('socket.connect');
const W=require(path.join(repo,'V6_BO/src/core/research-workspace'));
const D=require(path.join(repo,'V6_BO/src/core/research-workspace-decision'));
const Store=require(path.join(repo,'V6_BO/src/core/research-workspace-store'));
const {composeDailyResearchReview}=require(path.join(repo,'V6_BO/src/core/research-daily-notice'));
const {createReviewProducerNotice}=require(path.join(assistant,'V6_BO/src/server/assistant-review-producer'));
const {createAssistantPolicyBridge}=require(path.join(assistant,'V6_BO/src/server/investment-assistant-policy'));
const Rules=require(path.join(rules,'V6_BO/src/core/push-rules'));
const {fixture,NOW}=require(path.join(rules,'V6_BO/tests/helpers/push-rule-fixture'));
const DAY='20261130',DATE='2026-11-30',cases=[];
const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-notice-combination-'));
fs.chmodSync(workspace,0o700);
function appendScreen({waiting=[],sequence=1}={}){
 const sourceAt=NOW-2000+sequence;
 const row={symbol:'600000',name:'隔离合成股票',signalId:'isolated-original-signal',horizon:5,expiresAt:NOW+60000,
  quality:{usable:true},blockedBySafety:false,tradable:true,strategy:{version:'isolated-v1',pass:true,riskFilter:{pass:true}},
  rationale:{symbol:'600000',asOf:sourceAt,rationaleVersion:'isolated-v1',strategyVersion:'isolated-v1',
   selection:{watchEligible:true,officialCandidate:false},reviewPriority:{lane:'observed-watch',order:0,missing:[],riskReasons:[],sourceStatus:'unique'},
   sector:{name:'隔离行业',status:'imported-unverified'},conditions:{satisfied:['原条件已保存'],waiting,invalidation:['原证据撤回或失效']},risks:[],
   evidenceReferences:['feed','market','sector'].map(kind=>({kind,source:'tencent',tradeDate:DATE,observedAt:sourceAt,knownAt:sourceAt,status:'observed-unverified'})),
   evidenceIndependence:{independenceCertified:false,independentConfirmations:null},limitations:['isolated fixture only']}};
 const data=D.screeningRecord({items:[row]},{asOf:sourceAt,provenance:'isolated-fixture-only'});
 return Store.appendEvent(workspace,'screen',data,{requestId:'notice_combination_'+sequence,now:NOW-1000+sequence});
}
appendScreen();
const attachment=(now=NOW)=>W.workspaceView(workspace,{}, {now}).dailyResearchNotice;
const serverFile=path.join(assistant,'V6_BO/server.js'),serverText=fs.readFileSync(serverFile,'utf8');
const start=serverText.indexOf('function buildReviewMessage(options) {'),end=serverText.indexOf('\nfunction pushReviewMessage(',start);
assert.ok(start>=0&&end>start,'the fixed dependency must expose its original review builder');
const builderText=serverText.slice(start,end);
const S={review:{date:DAY,time:'15:30:00',head:'隔离旧复盘正文\n',ztN:1,items:[{code:'600000',name:'隔离合成股票',prob:12,aboveMa5:true,themes:[]}]},
 candidatePool:[],trendPool:[],bigMoney:{items:[]},buzhang:[],learn:{samples:0,hits:0,scoreThreshold:50,split:null},ztPool:[],ztReasonHit:0};
// Empty auxiliary pools keep the fixture independent of unrelated formatting;
// the original review builder and original selected-stock body execute intact.
const buildReviewMessage=new Function('S','buzhangItems','poolReasonSection','whySelected','whyTrend','whyBigMoney','whyBuzhang','todayHead','fusedEvoLine','probDef',
 builderText+'\nreturn buildReviewMessage;')(S,()=>[],()=>'',()=>'',()=>'',()=>'',()=>'',()=>'',()=>'',()=>'原事件定义');
const baseReport=()=>buildReviewMessage({withSource:true});
const combined=()=>{const result=composeDailyResearchReview(baseReport(),attachment(),{now:NOW});assert.equal(result.ok,true,JSON.stringify(result.reasonCodes));return result.report;};
function producer(){
 let preferences={enabled:true,mode:'custom'},configurationPresent=true,authorized=true;
 const report=combined();
 const notice=createReviewProducerNotice({report,clock:()=>NOW,readConfiguration:()=>configurationPresent?{configured:true,preferences}:{configured:false},
  readCurrentReport:combined,readState:()=>({today:DAY,dataDay:DAY,held:false,automaticWindow:true,confirmedEmpty:false}),isAuthorized:()=>authorized});
 return {notice,report,setPreferences:v=>{preferences=v;},removePreferences:()=>{configurationPresent=false;},revoke:()=>{authorized=false;}};
}
const check=(name,fn)=>test(name,()=>{const details=fn()||{};cases.push({name,status:'passed',...details});});
check('existing workspace and export actually produce an immutable, repeatable research attachment',()=>{
 const view=W.workspaceView(workspace,{}, {now:NOW}),a=view.dailyResearchNotice,b=attachment(NOW+1);
 assert.ok(a);assert.deepEqual(W.exportResearch(view).dailyResearchNotice,a);
 assert.equal(a.canNotify,false);assert.equal(a.canTrade,false);assert.ok(Object.isFrozen(a));
 assert.deepEqual(a,b,'a later same-day view must not create a different content identity');
 return {source:'existing workspaceView/exportResearch',externalMessages:0};
});
check('actual original review builder is preserved while its structured report gains bound research content',()=>{
 const original=baseReport(),result=composeDailyResearchReview(original,attachment(),{now:NOW});
 assert.equal(result.ok,true,JSON.stringify(result.reasonCodes));assert.equal(original.text,buildReviewMessage());
 assert.ok(result.report.text.startsWith(original.text));assert.match(result.report.text,/研究结论/);
 assert.deepEqual(result.report.source.review,original.source.review);
 assert.ok(result.report.source.dailyResearchNotice);assert.ok(result.report.contentCategories.includes('research'));
 assert.ok(result.report.contentCategories.includes('stock'));assert.equal(result.canNotify,false);
 assert.equal(Object.hasOwn(result.report,'messageId'),false);assert.equal(Object.hasOwn(result.report,'sourcePolicy'),false);
 return {originalBuilderSha256:hash(builderText),existingContentRetained:true};
});
check('original review producer accepts the content envelope without granting catalog or transport authority',()=>{
 const h=producer();assert.equal(h.notice.beforeSend().ok,true);assert.equal(h.notice.text,h.report.text);
 return {producerOnly:true,catalogApproval:false,transportInvoked:false};
});
check('original category subscription rejects a research or stock section that the user excluded',()=>{
 const reasons=[];for(const preferences of [{enabled:true,mode:'market-summary'},{enabled:true,mode:'custom',categories:{research:false}},{enabled:true,mode:'custom',categories:{stock:false}}]){
  const h=producer();h.setPreferences(preferences);const r=h.notice.beforeSend();assert.equal(r.ok,false);reasons.push(r.reason);
 }return {reasons};
});
check('original producer rejects saved settings removal and authority loss immediately before sending',()=>{
 const h=producer();assert.equal(h.notice.beforeSend().ok,true);h.removePreferences();assert.equal(h.notice.beforeSend().ok,false);
 const r=producer();r.revoke();assert.equal(r.notice.beforeSend().ok,false);
});
check('actual policy bridge refuses the new body when the authoritative evidence adapter is not supplied',()=>{
 const report=combined(),eventId=hash('isolated-composed-event');
 const bridge=createAssistantPolicyBridge({loadRules:()=>({catalog:Rules,fingerprint:hash('isolated-loaded-rule-catalog'),ruleVersion:'sha256:'+hash('isolated-loaded-rule-catalog'),sourceKind:'repository-rule-catalog'}),
  deliveryReview:text=>({ok:true,text})});
 assert.equal(bridge.status().evidenceAdapterReady,false);
 const result=bridge.review({eventId,judgedAt:NOW-100,expiresAt:NOW+60000,center:'research'},{eventId,now:NOW,text:report.text});
 assert.equal(result.decision,'unknown');assert.ok(result.reasonCodes.includes('RULE_EVENT_EVIDENCE_ADAPTER_MISSING'),JSON.stringify(result));
 assert.equal(result.gatewayAccepted,false);assert.equal(result.receiverConfirmed,false);
 return {reasonCodes:result.reasonCodes,productionApproval:false};
});
check('old report approval cannot cover the newly appended research body',()=>{
 const fixtureState=fixture('B01.01','report');fixtureState.input.message.text=baseReport().text;fixtureState.seal();
 fixtureState.input.message.text=combined().text;
 const result=Rules.evaluatePushRules(fixtureState.input,fixtureState.options);
 assert.notEqual(result.decision,'allow');assert.ok(result.reasons.some(r=>r.code==='SOURCE_REVIEW_REQUIRED'));
 return {decision:result.decision,reasonCodes:result.reasons.map(r=>r.code)};
});
check('correction content without the real original message association remains ineligible',()=>{
 const f=fixture('A06.01','risk_alert');f.input.message.text=combined().text;delete f.input.message.originalMessageId;f.input.context.previousDeliveries=[];f.seal();
 const r=Rules.evaluatePushRules(f.input,f.options);assert.notEqual(r.decision,'allow');assert.ok(r.reasons.some(x=>x.code==='ORIGINAL_MESSAGE_LINK_REQUIRED'));
 return {reasonCodes:r.reasons.map(r=>r.code),originalProductionMessageId:null};
});
check('a new frozen research judgment changes the original producer signature and invalidates its queued body',()=>{
 const h=producer();assert.equal(h.notice.beforeSend().ok,true);appendScreen({waiting:['等待撤回公告核对'],sequence:2});
 const r=h.notice.beforeSend();assert.equal(r.ok,false);assert.equal(r.reason,'original-review-body-or-inputs-changed');
 return {producerReason:r.reason};
});
test.after(()=>{
 const roots={assistant,rules,intelligence:repo},loaded=new Set([...Object.keys(require.cache),serverFile]);
 const dependencies={};
 for(const [kind,root]of Object.entries(roots)){
  const files=[...loaded].filter(f=>f.startsWith(root+path.sep)).sort().map(file=>{
   const relative=path.relative(root,file),data=fs.readFileSync(file),sha256=hash(data);
   const match=kind==='intelligence'?null:hash(execFileSync('git',['show',expected[kind]+':'+relative],{cwd:root,maxBuffer:8*1024*1024}))===sha256;
   if(kind!=='intelligence')assert.equal(match,true,'dependency differs from fixed commit: '+relative);
   return {path:relative,sha256,bytes:data.length,matchesFixedCommit:match};
  });
  dependencies[kind]={commit:expected[kind]||git(root,'rev-parse','HEAD').trim(),files};
 }
 assert.deepEqual(networkAttempts,[]);assert.deepEqual(dependencyWrites,[]);
 const result={schemaVersion:1,mode:'existing-workspace-and-original-review-consumers-isolated-combination',caseCount:cases.length,cases,dependencies,
  isolation:{fixtureOnly:true,networkAttempts:0,dependencyWrites:0,productionApprovalsCreated:false,productionMessageIdsCreated:false,transportInvoked:false},
  integrationStatus:'workspace-export-wired; original-producer-combination-verified; shared-production-caller-and-authoritative-catalog-adapter-pending',
  limitations:['Original source and policy consumers run against fixed commits in an isolated process.',
   'The original server review function is extracted without starting its scheduler or transports.',
   'No approved production evidence resolver, original message receipt, queue, gateway or device is claimed.']};
 process.stdout.write('FAYO_DAILY_NOTICE_INTEROP_RESULT '+JSON.stringify(result)+'\n');
 fs.rmSync(workspace,{recursive:true,force:true});
});
