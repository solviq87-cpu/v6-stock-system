'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createContentDedupRegistry}=require('../src/core/research-content-dedup');
const {validateResearchOutput}=require('../src/core/research-output-contract');
const {summarizeRejectionPage}=require('../src/core/rejection-audit');
const {validCondition}=require('../src/core/fast-stock-watch');
const {watchConditionAlert}=require('../src/core/watch-condition-alert');
const {auditSourceCommercialEvidence:audit}=require('../src/core/source-commercial-evidence');
const NOW=Date.parse('2026-12-03T10:30:00+08:00');
const meta={source:'s',fetchedAt:NOW,scope:'private',purpose:'research'};
test('knowledge references preserve the original identity and never execute a metadata getter',()=>{
 const r=createContentDedupRegistry(),bytes=Buffer.from('same bytes');
 const put=r.put('original',bytes,{...meta,refId:'other'});assert.equal(put.status,'ok');
 assert.equal(r.refsOf(put.contentId).refs[0].refId,'original');
 let reads=0;const hostile={...meta};Object.defineProperty(hostile,'source',{enumerable:true,get(){reads++;return 's';}});
 assert.equal(r.put('getter',bytes,hostile).status,'unknown');assert.equal(reads,0);
 assert.equal(r.read('original').meta.scope,'private');assert.equal(r.stats().refs,1);
});
test('zero reference budget does not allocate orphan content; malformed budgets fail closed',()=>{
 const r=createContentDedupRegistry({maxRefsPerContent:0});assert.equal(r.put('x',Buffer.from('x'),meta).reason,'ref-budget');
 assert.deepEqual(r.stats(),{contents:0,refs:0});
 assert.throws(()=>createContentDedupRegistry({maxContents:NaN}));assert.throws(()=>createContentDedupRegistry({maxRefsPerContent:1.2}));
});
test('research claims cannot turn sparse or empty evidence into valid explanations',()=>{
 const v=x=>validateResearchOutput(x,{asOf:NOW});
 assert.equal(v({computations:[{statement:'x',method:'v1',inputEvidenceIds:Array(1)}]}).status,'refused');
 assert.equal(v({inferences:[{statement:'x',assumptions:['a'],basedOnEvidenceIds:[]}]}).status,'refused');
 assert.equal(v({inferences:[{statement:'x',assumptions:Array(1),basedOnEvidenceIds:['ev:1']}]}).status,'refused');
 assert.equal(v({inferences:[{statement:'x',assumptions:[' '],basedOnEvidenceIds:['ev:1']}]}).status,'refused');
 assert.equal(v({facts:[{statement:' ',evidenceId:'ev:1',knownAt:NOW}]}).status,'refused');
 assert.equal(v({facts:[{statement:'x',evidenceId:'ev:1',knownAt:NOW}],inferences:[{statement:'x',assumptions:['a'],basedOnEvidenceIds:['ev:1']}]}).status,'ok');
 assert.equal(v({unknowns:['资料不足']}).status,'ok');
});
const event=(sequence,more={})=>({sequence,fingerprint:(sequence===1?'a':'b').repeat(64),inputFingerprint:(sequence===1?'c':'d').repeat(64),action:'preview',policyVersion:'v1',accountRevision:2,reasonCodes:['RISK'],...more});
const page=events=>({verified:true,total:events.length,events});
test('rejection review rejects sparse or duplicate journal identities without fabricating repeated evidence',()=>{
 assert.equal(summarizeRejectionPage(page(Array(1))).status,'unknown');
 assert.equal(summarizeRejectionPage(page([event(1),event(2,{fingerprint:'a'.repeat(64)})])).status,'unknown');
 assert.equal(summarizeRejectionPage(page([event(1),event(2)])).groups[0].repeatedForResearch,true);
});
test('malformed rejection reasons and missing action stay unknown rather than a learning result',()=>{
 const mixed=summarizeRejectionPage(page([event(1,{reasonCodes:['RISK',null]})]));assert.equal(mixed.unknownReasonEvents,1);assert.equal(mixed.groups.length,0);
 const noAction=summarizeRejectionPage(page([event(1,{action:null}),event(2,{action:null})]));
 assert.equal(noAction.groups[0].repeatedForResearch,false);assert.equal(noAction.confirmedErrorCount,null);assert.equal(noAction.canPromote,false);
});
const condition={direction:'above',price:10.1,approachDistance:.1,expiresAt:NOW+60000};
const quote={code:'600001',name:'测试股',price:10.1,quoteAt:NOW-500,receivedAt:NOW,quoteSource:'tencent',quoteMode:'public-live-unverified',pct:0,canNotify:true,canTrade:true,volume:100};
test('watch condition state is program-owned and accessor input is rejected',()=>{
 assert.equal(validCondition(condition),true);assert.equal(validCondition({...condition,key:'fake',state:'confirmed'}),false);
 let reads=0;const hostile={...condition};Object.defineProperty(hostile,'price',{enumerable:true,get(){reads++;return 10.1;}});
 assert.equal(validCondition(hostile),false);assert.equal(reads,0);
 assert.equal(watchConditionAlert({code:quote.code,condition:{...condition,state:'confirmed'}},quote,{now:NOW}),null);
});
test('a different condition cannot emit withdrawal; same condition retains state deduplication',()=>{
 const item={code:quote.code,condition},first=watchConditionAlert(item,quote,{now:NOW});assert.equal(first.watchCondition.state,'confirmed');
 assert.equal(watchConditionAlert(item,quote,{now:NOW,previous:first.watchCondition}),null);
 const below={...quote,price:9.5},changed={...item,condition:{...condition,price:11}};
 assert.equal(watchConditionAlert(changed,below,{now:NOW,previous:first.watchCondition}),null);
 assert.equal(watchConditionAlert(item,below,{now:NOW,previous:first.watchCondition}).watchCondition.state,'waiting');
});
const ledger=records=>({schemaVersion:1,mode:'operator-declared-source-commercial-evidence',records});
const license={status:'declared-permitted',scope:'personal-research',observedAt:NOW-2000,effectiveAt:NOW-2000,expiresAt:NOW+1000,documentSha256:'a'.repeat(64)};
const record={routeId:'eastmoney',licenses:[license],costs:[]};
const review=(records,routes=[{id:'eastmoney'}])=>audit({asOf:NOW,ledger:ledger(records),registeredRoutes:routes});
test('commercial ledger refuses inherited, accessor and malformed route identities without granting permission',()=>{
 const result=review([record]);assert.equal(result.actualAuthorizationVerifiedCount,0);assert.equal(result.actualCostVerifiedCount,0);
 assert.equal(result.routes[0].actualAuthorizationVerified,false);
 let reads=0;const hostile={...license};Object.defineProperty(hostile,'scope',{enumerable:true,get(){reads++;return 'personal-research';}});
 assert.throws(()=>review([{...record,licenses:[hostile]}]));assert.equal(reads,0);
 assert.throws(()=>review([{...record,licenses:[Object.create(license)]}]));
 assert.throws(()=>review([],[{id:' '}]));
 assert.throws(()=>review([],[{}]));
 const arr=[record];Object.defineProperty(arr,'0',{enumerable:true,get(){reads++;return record;}});
 assert.throws(()=>review(arr));assert.equal(reads,0);
});
