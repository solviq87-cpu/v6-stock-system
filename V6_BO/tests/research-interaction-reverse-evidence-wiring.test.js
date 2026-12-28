'use strict';
// WB-94: the I05 checkReverseEvidence contract had no production consumer.
// The original research HTTP reply already carries an isomorphic four-direction
// receipt (Explanation.buildCounterEvidence). These tests build that receipt in
// memory and drive the real handle() with a stubbed job, so the adapter is
// checked against the original receipt shape without files, network or workers.
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const Explanation=require('../src/core/research-explanation-contract');
const {handle,reverseEvidenceContractFor}=require('../src/server/research-interaction-http');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const T=Date.parse('2026-11-25T15:00:00+08:00'),DATE='2026-11-25',AS_OF=T+2000,SYMBOL='600000',PROVIDER='eastmoney';
const DIRECTION_IDS=['knownRisks','riskGate','sectorDecline','counterExamples'];
function realCounterEvidence(){
 const runId=hash('wb94-event'),observationHash=hash('wb94-observation'),end=T,start=T-5*86400000;
 const linkage={provider:PROVIDER,symbol:SYMBOL,tradeDate:DATE,knownAt:end,window:{start,end},returnBasis:'price',
  benchmark:{provider:PROVIDER,code:'000001',name:'基准',methodologyVersion:null,return:0.01,startValue:3000,knownAt:end},
  classification:{provider:PROVIDER,version:'v1',knownAt:start,effectiveAt:start-86400000},
  methodology:{weightsKnownAt:null,weightsEffectiveAt:null,noCorporateActions:null,completeConstituents:null},
  boards:[{code:'BK01',name:'板块',category:'industry',members:[SYMBOL],membersKnownAt:start,membersEffectiveAt:start-86400000,return:0.02,knownAt:end}],stocks:[]};
 const conditions=[{id:'gpt:3:risk',system:'gpt',version:'v1',status:'pass',field:'riskScore',op:'<=',threshold:45,value:20},
  {id:'fourteen:11',system:'fourteen',version:'v1',status:'pass',field:'11',op:'<',threshold:4,value:2}];
 const event={hash:runId,recordedAt:T+1000,data:{asOf:T,symbol:SYMBOL,provider:PROVIDER,regime:'r1',tradeDate:DATE,
  observationHash,bars:[{date:DATE,knownAt:end,statusKnownAt:end,isST:false,suspended:false,tradable:true}],
  systems:[{id:'sys',version:'v1',verdict:'pass'}],conditions,context:{marketLinkageEvidence:linkage}}};
 const row=id=>({conditionId:id,version:'v1',status:'support',refs:[{id:hash('wb94-ref:'+id),knownAt:end}]});
 const review={runId,rows:[row('gpt:3:risk'),row('fourteen:11')]};
 const layers={runId,asOf:AS_OF,decisionAt:T,symbol:SYMBOL,computations:conditions.map(c=>({conditionId:c.id,ruleVersion:'v1',
  knownAt:end,applicable:true,consistentWithArchivedStatus:true}))};
 const sample={system:'sys',horizon:5,status:'paper-estimate',netReturnPct:1.5,runId:hash('wb94-sample'),
  entryOutcomeRunId:hash('wb94-entry'),exitOutcomeRunId:hash('wb94-exit'),signalRecordedAt:T-5000,
  entryOutcomeRecordedAt:T-4000,exitOutcomeRecordedAt:T-4000};
 const similar={runId,symbol:SYMBOL,asOf:AS_OF,groups:[{cohortBasis:'same-version-condition-regime',provider:PROVIDER,
  regime:'r1',system:'sys',version:'v1',horizon:5,conditionSignature:hash('wb94-signature'),modeled:1,samples:[sample]}]};
 return Explanation.buildCounterEvidence({event,review,asOf:AS_OF,similar,layers});
}
// Variants are derived from the same real receipt; only the displayed four-
// direction state is changed, and the completeness counters follow it exactly.
function variant(ce,id,status){
 const copy=structuredClone(ce),d=copy.directions.find(x=>x.id===id);
 d.status=status;d.checked=status==='unknown'?0:status==='partial'?Math.max(1,d.expected-1):d.expected;
 d.found=0;d.evidenceIds=status==='unknown'?[]:d.evidenceIds.slice(0,1);
 copy.completeDirectionCount=copy.directions.filter(x=>x.status==='checked-within-scope').length;
 return copy;
}
function call({job,method='GET',query='',body='',authorize=()=>true,primary=()=>true,sameOrigin=()=>true,roots={root:'in-memory'}}={}){
 let status,response;
 return handle({method},{writeHead:s=>status=s,end:x=>response=JSON.parse(x)},
  new URL('http://localhost/api/research/evidence-workbench'+query),body,
  {authorize,primary,sameOrigin,roots,job}).then(()=>({status,response}));
}
const jobWith=result=>async()=>({ok:true,result});
// The HTTP reply is JSON; undefined array slots become null on the wire.
const wire=x=>JSON.parse(JSON.stringify(x));
test('WB94-01 真实四方向回执：四方向已核验、无发现且有原证据时只读合同为 consistent，回复其余字段不变',async()=>{
 const counterEvidence=realCounterEvidence();
 assert.equal(counterEvidence.status,'original-four-direction-review');
 assert.equal(counterEvidence.completeDirectionCount,4);
 assert.equal(counterEvidence.confidence,'not-certified','原回执从不认证外部真值');
 const detail={counterEvidence,selected:{runId:counterEvidence.runId},canTrade:false,priorityMeaning:'原优先级不变'};
 const before=structuredClone(detail);
 const {status,response}=await call({job:jobWith(detail)});
 assert.equal(status,200);
 const contract=response.result.reverseEvidenceContract;
 assert.equal(contract.status,'ok');
 assert.equal(contract.verdict,'consistent');
 assert.deepEqual(contract.risksFound,[]);assert.deepEqual(contract.unverified,[]);
 assert.equal(contract.opportunityId,counterEvidence.runId);
 const {reverseEvidenceContract,taskSchemaReceipt,...rest}=response.result;
 assert.deepEqual(rest,wire(before),'只新增两个只读字段，不改动其它字段');
 assert.deepEqual(detail,before,'不写回上游 job 的结果对象');
 assert.equal(response.ok,true);assert.equal(response.httpStatus,undefined);
});
test('WB94-02 任一方向 unknown/partial → 高置信降级，且逐方向列出未核验项',async()=>{
 const ce=realCounterEvidence();
 for(const id of DIRECTION_IDS)for(const status of ['unknown','partial']){
  if(status==='partial'&&ce.directions.find(x=>x.id===id).expected===1)continue;// 单观测方向不存在 partial
  const changed=variant(ce,id,status);
  const direct=reverseEvidenceContractFor(changed);
  assert.equal(direct.status,'ok',id+'/'+status);
  assert.equal(direct.verdict,'confidence-downgrade-required',id+'/'+status);
  assert.deepEqual(direct.unverified,[id],id+'/'+status+' 不得补造已核验');
  const {status:code,response}=await call({job:jobWith({counterEvidence:changed})});
  assert.equal(code,200);
  assert.equal(response.result.reverseEvidenceContract.verdict,'confidence-downgrade-required',id+'/'+status);
  assert.equal(response.result.counterEvidence.directions.find(x=>x.id===id).status,status);
 }
 const allUnknown=structuredClone(ce);
 for(const d of allUnknown.directions){d.status='unknown';d.checked=0;d.found=0;d.evidenceIds=[];}
 allUnknown.completeDirectionCount=0;
 assert.equal(reverseEvidenceContractFor(allUnknown).verdict,'confidence-downgrade-required');
 assert.deepEqual(reverseEvidenceContractFor(allUnknown).unverified,DIRECTION_IDS);
});
test('WB94-03 已核验方向发现反向事件或零正向证据一律降级，不伪造平衡',async()=>{
 const ce=realCounterEvidence();
 const found=structuredClone(ce),d=found.directions.find(x=>x.id==='riskGate');
 d.found=1;assert.equal(reverseEvidenceContractFor(found).status,'ok');
 const out=reverseEvidenceContractFor(found);
 assert.equal(out.verdict,'confidence-downgrade-required');assert.deepEqual(out.risksFound,['riskGate']);
 const {response}=await call({job:jobWith({counterEvidence:found})});
 assert.deepEqual(response.result.reverseEvidenceContract.risksFound,['riskGate']);
 const empty=structuredClone(ce);for(const x of empty.directions)x.evidenceIds=[];
 assert.equal(reverseEvidenceContractFor(empty).verdict,'confidence-downgrade-required','零正向证据不得高置信');
});
test('WB94-04 counterEvidence 缺失或形状不符 → unknown 带可核原因，httpStatus 与其它字段不受影响',async()=>{
 const cases=[
  [{ok:false,httpStatus:418,error:'原错误保留',result:{selected:'kept'}},418,'counter-evidence-missing'],
  [{ok:true,result:{}},200,'counter-evidence-missing'],
  [{ok:true,result:{counterEvidence:null}},200,'counter-evidence-missing'],
  [{ok:true,result:{counterEvidence:{}}},200,'counter-evidence-contract-mismatch'],
  [{ok:true,result:{counterEvidence:'四方向已核验'}},200,'counter-evidence-missing'],
  [{ok:true,result:{counterEvidence:{...realCounterEvidence(),confidence:'certified'}}},200,'counter-evidence-contract-mismatch'],
  [{ok:true,result:{counterEvidence:{...realCounterEvidence(),runId:'伪造身份#'}}},200,'counter-evidence-opportunity-id-unavailable'],
  [{ok:true,result:{counterEvidence:{...realCounterEvidence(),directions:realCounterEvidence().directions.slice(0,3)}}},200,'counter-evidence-directions-shape'],
  [{ok:true,result:{counterEvidence:{...realCounterEvidence(),completeDirectionCount:3}}},200,'counter-evidence-completeness-mismatch']
 ];
 for(const [jobResult,expectedStatus,reason] of cases){
  const before=structuredClone(jobResult);
  const {status,response}=await call({job:async()=>jobResult});
  assert.equal(status,expectedStatus,'httpStatus 判定不变');
  const contract=response.result.reverseEvidenceContract;
  assert.equal(contract.status,'unknown');
  assert.equal(contract.reason,reason);
  assert.equal(response.result.reverseEvidenceContract.verdict,undefined,'不得伪造 verdict');
  const {httpStatus,...expected}=before;
  const {reverseEvidenceContract,taskSchemaReceipt,...rest}=response.result;
  assert.deepEqual(rest,wire(expected.result));
  assert.equal(response.ok,before.ok);
  assert.equal(response.error,before.error);
 }
 const forged=structuredClone(realCounterEvidence());
 forged.directions.find(x=>x.id==='sectorDecline').status='checked-within-scope';
 forged.directions.find(x=>x.id==='sectorDecline').checked=0;
 assert.equal(reverseEvidenceContractFor(forged).reason,'counter-evidence-direction-inconsistent:sectorDecline');
});
test('WB94-05 POST 与权限复核门保持原行为，合同只在最终回复前追加',async()=>{
 const ce=realCounterEvidence();
 const {status,response}=await call({method:'POST',body:JSON.stringify({action:'explain',question:'why'}),
  job:jobWith({counterEvidence:ce,modelCalled:false})});
 assert.equal(status,200);
 assert.equal(response.result.reverseEvidenceContract.status,'ok');
 assert.equal(response.result.modelCalled,false);
 let allowed=true;
 const guards={authorize:()=>allowed,primary:()=>true,sameOrigin:()=>true};
 assert.equal((await call({...guards,authorize:()=>false,job:jobWith({counterEvidence:ce})})).status,403);
 const revoked=await call({job:async()=>{allowed=false;return {ok:true,result:{counterEvidence:ce}};},authorize:()=>allowed});
 assert.equal(revoked.status,403);
 assert.equal(revoked.response.ok,false);
 assert.equal(revoked.response.result,undefined);
});
test('WB94-06 适配器为纯函数：同输入同输出、不改入参、不新增端点或状态',()=>{
 const ce=realCounterEvidence(),before=JSON.stringify(ce);
 const a=reverseEvidenceContractFor(ce),b=reverseEvidenceContractFor(ce);
 assert.deepEqual(a,b);assert.equal(JSON.stringify(ce),before);
 assert.deepEqual(Object.keys(a).sort(),['note','opportunityId','risksFound','status','unverified','verdict']);
 assert.equal(ce.reverseEvidenceContract,undefined);
 assert.equal(ce.canTrade,false);assert.equal(ce.canNotify,false);assert.equal(ce.allRisksRuledOut,false);
});
