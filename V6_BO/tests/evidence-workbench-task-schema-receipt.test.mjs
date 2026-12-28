import versions from './versioned-source.cjs';
// WB-107: the same research HTTP reply carries reverseEvidenceContract (I05,
// wired into this frontend by WB-95 with a strict gate) and taskSchemaReceipt
// (I03, attached by WB-104) with zero literal consumers under public/. These
// tests drive the real production adapter, the real sealed four-direction
// receipt and the original createModelTools consumer; no network, worker,
// timer, cwd-relative root or new request.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import * as workbench from '../public/nova/evidence-workbench.mjs';
const {researchLayerDetails,createModelTools}=workbench;
// Namespace access keeps the HEAD (no new block) state a red assertion about
// the missing projection instead of an ESM link error.
const taskSchemaReceiptBlock=(...args)=>{
 assert.equal(typeof workbench.taskSchemaReceiptBlock,'function','WB-107 需要提供独立可测的严格回执门纯函数');
 return workbench.taskSchemaReceiptBlock(...args);
};
const require=createRequire(import.meta.url);
const ROOT=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const Explanation=require('../src/core/research-explanation-contract');
const {reverseEvidenceContractFor,taskSchemaReceiptFor}=require('../src/server/research-interaction-http');
const {createResearchTaskSchema}=require('../src/core/research-task-contract');
const {diagnosticImplementationManifest,SEEDS}=require('../src/core/evolution-diagnostic-version');
const WORK_SOURCE=fs.readFileSync(new URL('../public/nova/evidence-workbench.mjs',import.meta.url),'utf8');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const T=Date.parse('2026-11-25T15:00:00+08:00'),DATE='2026-11-25',AS_OF=T+2000,SYMBOL='600000',PROVIDER='eastmoney';
const RUN_ID=hash('wb95-event'),run={id:RUN_ID,symbol:SYMBOL},asOf=AS_OF;
const TITLE='I03 结构化任务模式（只读投影）';
const OLD_TITLES=['事实、计算与研究推断','四方向反证核验','I05 离线反证合同（只读投影）'];
const TITLES=[...OLD_TITLES,TITLE];
const FIXED_NOTE='仅为结构合法性的只读描述；不等于 I01 证据绑定或 I02 逐字段认证';
const FORBIDDEN=/结构合法＝研究结论已认证|已认证高置信|置信度已获认证|准入通过|无任何风险/;
class El{
 constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.listeners={};this.dataset={};this.value='';this.text='';this.disabled=false;}
 set textContent(value){this.text=value==null?'':String(value);this.children=[];}get textContent(){return this.text+this.children.map(c=>c.textContent).join('');}
 append(...children){this.children.push(...children.map(c=>c instanceof El?c:Object.assign(new El('#text'),{textContent:String(c)})));}
 replaceChildren(...children){this.text='';this.children=[];this.append(...children);}
 setAttribute(k,v){this.attributes[k]=String(v);}addEventListener(k,v){this.listeners[k]=v;}
}
function dom(t){const previous={document:globalThis.document,Node:globalThis.Node};globalThis.Node=El;
 globalThis.document={createElement:t=>new El(t),createElementNS:(_,t)=>new El(t),createTextNode:v=>Object.assign(new El('#text'),{textContent:String(v)})};
 t.after(()=>Object.assign(globalThis,previous));}
const walk=node=>[node,...node.children.flatMap(walk)];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const summaries=blocks=>blocks.map(b=>b.children[0]?.textContent);
const blockText=receipt=>taskSchemaReceiptBlock(receipt).textContent;
// Same sealed four-direction fixture as
// tests/evidence-workbench-reverse-evidence-contract.test.mjs:39-61.
function realCounterEvidence(){
 const runId=RUN_ID,observationHash=hash('wb95-observation'),end=T,start=T-5*86400000;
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
 const row=id=>({conditionId:id,version:'v1',status:'support',refs:[{id:hash('wb95-ref:'+id),knownAt:end}]});
 const review={runId,rows:[row('gpt:3:risk'),row('fourteen:11')]};
 const layers={runId,asOf:AS_OF,decisionAt:T,symbol:SYMBOL,computations:conditions.map(c=>({conditionId:c.id,ruleVersion:'v1',
  knownAt:end,applicable:true,consistentWithArchivedStatus:true}))};
 const sample={system:'sys',horizon:5,status:'paper-estimate',netReturnPct:1.5,runId:hash('wb95-sample'),
  entryOutcomeRunId:hash('wb95-entry'),exitOutcomeRunId:hash('wb95-exit'),signalRecordedAt:T-5000,
  entryOutcomeRecordedAt:T-4000,exitOutcomeRecordedAt:T-4000};
 const similar={runId,symbol:SYMBOL,asOf:AS_OF,groups:[{cohortBasis:'same-version-condition-regime',provider:PROVIDER,
  regime:'r1',system:'sys',version:'v1',horizon:5,conditionSignature:hash('wb95-signature'),modeled:1,samples:[sample]}]};
 return Explanation.buildCounterEvidence({event,review,asOf:AS_OF,similar,layers});
}
const base=()=>({schemaVersion:1,runId:RUN_ID,symbol:SYMBOL,asOf:AS_OF,decisionAt:T,canTrade:false,canNotify:false});
const layerSet=()=>({...base(),protocol:'sealed-research-layers-v1',externalTruthCertified:false,facts:[],computations:[],inferences:[],unknowns:[],
 scope:{conditions:0,facts:0,computations:0,unknowns:0,truncated:false}});
function receipt(schema=taskSchemaReceiptFor(),ce=realCounterEvidence(),contract=reverseEvidenceContractFor(ce)){
 return {researchLayers:layerSet(),counterEvidence:ce,reverseEvidenceContract:contract,taskSchemaReceipt:schema};
}
// TASK_SCHEMA_CONFIG / six rejection fixtures from
// tests/research-interaction-task-schema-wiring.test.js:18-27,80-88.
const NOW=Date.parse('2026-12-03T10:00:00+08:00');
const CONFIG={allowedFields:['action','strategyId','mode','budgetMs','asOf'],
 enums:{action:['save-template','delete-template','explain','save-feedback'],mode:['replay','shadow']},
 maxBudgetMs:30000,registeredStrategies:['fourteen-rules','eight-char']};
const reference=createResearchTaskSchema(CONFIG);
const NOTE='通过校验仅代表结构合法；研究结论仍须证据绑定（I01）与逐字段认证（I02）';
const REASONS=['task-not-object','unknown-fields','enum-violation','unregistered-strategy','budget-exceeded','invalid-time'];
const BASE_KEYS=['schemaVersion','kind','maxBudgetMs','allowedFields','registeredStrategies','enums','diagnosticOnly','canTrade','canNotify','status'];
const ALL_KEYS=[...BASE_KEYS,'reason','unknownFields','field','budgetMs','note'];
const ACCEPTED={action:'explain',strategyId:'fourteen-rules',mode:'replay',budgetMs:5000,asOf:NOW};
const REJECT_CASES=[
 ['task-not-object','run everything',undefined],
 ['unknown-fields',{action:'explain',hack:'rm -rf'},['hack']],
 ['enum-violation',{action:'explain',mode:'live-trade'},'mode'],
 ['unregistered-strategy',{action:'explain',strategyId:'my-own-strategy'},undefined],
 ['budget-exceeded',{action:'explain',budgetMs:999999},undefined],
 ['invalid-time',{action:'explain',asOf:-5},undefined]
];

test('WB107-01 合法 accepted：4 块标题与顺序、预算/字段/固定 note 与固定标注只读展示',t=>{
 dom(t);
 assert.ok(reference);
 const good=taskSchemaReceiptFor(ACCEPTED);
 assert.equal(good.status,'accepted');assert.equal(good.budgetMs,5000);
 assert.equal(good.note,NOTE);assert.equal(good.kind,'i03-research-task-schema-readout');
 assert.deepEqual(Object.keys(good).sort(),[...BASE_KEYS,'budgetMs','note'].sort());
 assert.deepEqual(Object.keys(good).every(k=>ALL_KEYS.includes(k)),true);
 const r=receipt(good),before=structuredClone(r),blocks=researchLayerDetails(r,{run,asOf});
 assert.equal(blocks.length,4);assert.deepEqual(summaries(blocks),TITLES);
 const text=blocks[3].textContent;
 assert.match(text,/已取得 · accepted/);assert.match(text,/本次预算（毫秒）5000/);
 assert.match(text,/预算上限（毫秒）30000/);assert.match(text,/结构版本1/);
 assert.ok(text.includes(NOTE));assert.ok(text.includes(FIXED_NOTE));
 assert.match(text,/允许字段action、strategyId、mode、budgetMs、asOf/);
 assert.match(text,/已注册策略fourteen-rules、eight-char/);assert.match(text,/枚举维度action、mode/);
 assert.match(text,/原说明/);assert.match(text,/只读回执/);
 assert.doesNotMatch(text,FORBIDDEN);
 assert.equal(taskSchemaReceiptBlock(good).textContent,text,'纯函数与真实消费链一致');
 assert.deepEqual(r,before,'只读投影不改动原回执');
});
test('WB107-02 GET unknown 只显示「未知 · 可核原因」，不补零、不写 accepted 结论',t=>{
 dom(t);const get=taskSchemaReceiptFor();
 assert.equal(get.status,'unknown');assert.equal(get.reason,'read-only-get-no-task-input');
 assert.equal(get.budgetMs,undefined);assert.equal(get.note,undefined);
 assert.deepEqual(Object.keys(get).sort(),[...BASE_KEYS,'reason'].sort());
 const blocks=researchLayerDetails(receipt(get),{run,asOf}),text=blocks[3].textContent;
 assert.deepEqual(summaries(blocks),TITLES);
 assert.match(text,new RegExp('未知 · '+get.reason));
 assert.doesNotMatch(text,/已取得|本次预算|原说明|原拒绝原因编号|未登记字段|越界字段/);
 assert.doesNotMatch(walk(blocks[3]).find(n=>n.tagName==='dl').textContent,/\d/,'未知块不得补零或显示任何计数');
 assert.ok(text.includes(FIXED_NOTE));assert.doesNotMatch(text,FORBIDDEN);
});
test('WB107-03 I03 六类拒绝逐项只读展示，且不改变原审定/准入判定',t=>{
 dom(t);
 for(const [reason,task,detail] of REJECT_CASES){
  const expected=reference.validate(task);
  assert.equal(expected.status,'rejected',reason);assert.equal(expected.reason,reason);
  const direct=taskSchemaReceiptFor(task);
  assert.equal(direct.status,'rejected',reason);assert.equal(direct.reason,reason);
  assert.equal(direct.budgetMs,undefined,reason);assert.equal(direct.note,undefined,reason);
  const text=blockText(direct);
  assert.match(text,/已取得 · rejected/,reason);
  assert.match(text,new RegExp('原拒绝原因编号'+reason),reason);
  assert.ok(text.includes(FIXED_NOTE),reason);
  assert.doesNotMatch(text,/已取得 · accepted|本次预算|原说明/,reason);
  assert.doesNotMatch(text,FORBIDDEN,reason);
  if(reason==='unknown-fields'){
   assert.deepEqual(direct.unknownFields,expected.unknownFields);assert.deepEqual(direct.unknownFields,detail);
   assert.match(text,/未登记字段hack/);assert.doesNotMatch(text,/越界字段/);
  }else assert.doesNotMatch(text,/未登记字段/,reason);
  if(reason==='enum-violation'){
   assert.equal(direct.field,detail);assert.equal(direct.field,expected.field);
   assert.match(text,/越界字段mode/);assert.match(text,/原允许枚举replay、shadow/);
  }else assert.doesNotMatch(text,/越界字段/,reason);
  const blocks=researchLayerDetails(receipt(direct),{run,asOf});
  assert.equal(blocks.length,4,reason);assert.deepEqual(summaries(blocks),TITLES,reason);
  assert.equal(blocks[3].textContent,text,reason);
 }
 assert.equal(REJECT_CASES.length,6);
});
test('WB107-04 严格门：多余键/白名单/枚举/算术/固定 note 串伪造一律整段未知',t=>{
 dom(t);
 const good=taskSchemaReceiptFor(ACCEPTED),get=taskSchemaReceiptFor();
 assert.match(blockText(good),/已取得 · accepted/);
 const cases=[
  [{...good,extra:1},'task-schema-receipt-keys-invalid'],
  [{...good,confidence:'high'},'task-schema-receipt-keys-invalid'],
  [{...good,verdict:'certified'},'task-schema-receipt-keys-invalid'],
  [{...good,schemaVersion:2},'task-schema-receipt-identity-invalid'],
  [{...good,kind:'other'},'task-schema-receipt-identity-invalid'],
  [{...good,status:'ok'},'task-schema-receipt-status-invalid'],
  [{...good,status:'confirmed'},'task-schema-receipt-status-invalid'],
  [{...good,reason:'fake-reason'},'task-schema-receipt-keys-invalid'],
  [{...get,note:NOTE},'task-schema-receipt-keys-invalid'],
  [{...get,budgetMs:0},'task-schema-receipt-keys-invalid'],
  [{...get,unknownFields:[]},'task-schema-receipt-keys-invalid'],
  [{...get,field:'mode'},'task-schema-receipt-keys-invalid'],
  [{...good,budgetMs:30001},'task-schema-budget-invalid'],
  [{...good,budgetMs:1.5},'task-schema-budget-invalid'],
  [{...good,budgetMs:-1},'task-schema-budget-invalid'],
  [{...good,budgetMs:2000,maxBudgetMs:1000},'task-schema-budget-invalid'],
  [{...good,note:'结构合法＝研究结论已认证'},'task-schema-note-invalid'],
  [{...good,note:NOTE+'。'},'task-schema-note-invalid'],
  [{...good,note:''},'task-schema-note-invalid'],
  [{...good,maxBudgetMs:999},'task-schema-budget-cap-invalid'],
  [{...good,maxBudgetMs:1.5},'task-schema-budget-cap-invalid'],
  [{...good,diagnosticOnly:false},'task-schema-certification-invalid'],
  [{...good,canTrade:true},'task-schema-certification-invalid'],
  [{...good,canNotify:true},'task-schema-certification-invalid'],
  [{...good,allowedFields:['__proto__']},'task-schema-fields-invalid'],
  [{...good,allowedFields:['constructor']},'task-schema-fields-invalid'],
  [{...good,allowedFields:['prototype']},'task-schema-fields-invalid'],
  [{...good,allowedFields:[]},'task-schema-fields-invalid'],
  [{...good,allowedFields:['bad field']},'task-schema-fields-invalid'],
  [{...good,registeredStrategies:['constructor']},'task-schema-strategies-invalid'],
  [{...good,registeredStrategies:[]},'task-schema-strategies-invalid'],
  [{...good,enums:{...good.enums,rogue:['x']}},'task-schema-enums-invalid'],
  [{...good,enums:{...good.enums,mode:[]}},'task-schema-enums-invalid'],
  [{...good,enums:{...good.enums,mode:[1]}},'task-schema-enums-invalid'],
  [{...good,enums:null},'task-schema-enums-invalid'],
  [{...taskSchemaReceiptFor({action:'explain',hack:'x'}),unknownFields:[1]},'task-schema-unknown-fields-invalid'],
  [{...taskSchemaReceiptFor({action:'explain',mode:'live-trade'}),field:'asOf'},'task-schema-enum-field-invalid'],
  [{status:'rejected',reason:'伪造原因'},'task-schema-receipt-identity-invalid'],
  [{...get,status:'rejected',reason:'伪造原因'},'task-schema-reason-invalid'],
  [{...get,status:'unknown',reason:''},'task-schema-receipt-reason-invalid'],
  [{...get,status:'unknown',reason:'x'.repeat(129)},'task-schema-receipt-reason-invalid'],
  [null,'task-schema-receipt-missing'],
  [undefined,'task-schema-receipt-missing'],
  ['accepted','task-schema-receipt-missing'],
  [[],'task-schema-receipt-missing']
 ];
 for(const [bad,reason] of cases){
  const text=blockText(bad),node=taskSchemaReceiptBlock(bad);
  assert.match(text,new RegExp('未知 · '+reason),reason);
  assert.equal(walk(node).find(n=>n.tagName==='summary').textContent,TITLE,reason);
  assert.doesNotMatch(text,/已取得 · |本次预算|原说明|原拒绝原因编号/,reason);
  assert.doesNotMatch(text,FORBIDDEN,reason);
  assert.ok(text.includes(FIXED_NOTE),reason);
  assert.doesNotMatch(walk(node).find(n=>n.tagName==='dl').textContent,/\d/,reason);
 }
 assert.equal(cases.length,45);
 assert.equal(good.status,'accepted','原始夹具未被投影改写');
 assert.equal(receiptGateShape(good).status,'accepted');
});
// Independent restatement of the shape contract, used only as a fixture sanity
// check: the projection must not mutate or re-admit the real producer receipt.
function receiptGateShape(r){
 assert.equal(r.schemaVersion,1);assert.equal(r.kind,'i03-research-task-schema-readout');
 assert.ok(Number.isSafeInteger(r.maxBudgetMs)&&r.maxBudgetMs>=1000);
 assert.equal(r.diagnosticOnly,true);assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);
 assert.deepEqual(Object.keys(r).sort(),[...BASE_KEYS,'budgetMs','note'].sort());
 return {status:r.status};
}
test('WB107-05 条件 push：旧回执/旧客户端不新增块，字段存在时恰好追加第 4 块',t=>{
 dom(t);const good=taskSchemaReceiptFor(ACCEPTED),r=receipt(good),before=structuredClone(r);
 const withField=researchLayerDetails(r,{run,asOf});
 const {taskSchemaReceipt,...old}=r;
 const baseline=researchLayerDetails(old,{run,asOf});
 assert.equal(withField.length,4);assert.equal(baseline.length,3);
 assert.deepEqual(summaries(baseline),OLD_TITLES);
 assert.deepEqual(withField.slice(0,3).map(n=>n.textContent),baseline.map(n=>n.textContent));
 assert.deepEqual(summaries(withField).slice(0,3),summaries(baseline));
 assert.equal(researchLayerDetails({},{run,asOf}).length,0,'旧客户端/旧记录不伪造新字段');
 assert.equal(researchLayerDetails(null,{run,asOf}).length,0);
 assert.deepEqual(r,before,'只读投影不改动原回执');
 const withNull=researchLayerDetails({...r,taskSchemaReceipt:null},{run,asOf});
 assert.equal(withNull.length,4);assert.match(withNull[3].textContent,/未知 · task-schema-receipt-missing/);
 assert.match(withNull[3].textContent,new RegExp(TITLE));
 assert.equal(withNull.slice(0,3).map(n=>n.textContent).join(''),baseline.map(n=>n.textContent).join(''));
});
test('WB107-06 纯函数与源码门：无请求/定时器/控件/innerHTML，既有接线逐字未动',t=>{
 dom(t);const good=taskSchemaReceiptFor(ACCEPTED);
 const a=taskSchemaReceiptBlock(good),b=taskSchemaReceiptBlock(good);
 assert.equal(a.textContent,b.textContent,'同输入同输出');
 assert.deepEqual(good,taskSchemaReceiptFor(ACCEPTED),'不改入参');
 const nodes=walk(a);
 assert.equal(nodes.filter(n=>['button','input','select','textarea','a','form','iframe','script','img'].includes(n.tagName)).length,0);
 assert.equal(nodes.filter(n=>Object.keys(n.attributes).some(k=>k.startsWith('on'))).length,0);
 assert.equal(nodes.filter(n=>Object.keys(n.listeners).length).length,0);
 assert.ok(!('innerHTML' in a));
 const start=WORK_SOURCE.indexOf('const taskSchemaKind='),end=WORK_SOURCE.indexOf('export function researchLayerDetails');
 assert.ok(start>0&&end>start);
 const added=WORK_SOURCE.slice(start,end);
 assert.ok(added.length>1000);
 assert.match(added,/export function taskSchemaReceiptBlock\(receipt\)/);
 assert.doesNotMatch(added,/innerHTML|fetch\(|XMLHttpRequest|setTimeout|setInterval|setImmediate|new Image|AbortController|Date\.now|location\.|button\(|import /);
 assert.match(WORK_SOURCE,/if\(result&&Object\.hasOwn\(result,'taskSchemaReceipt'\)\)\n  blocks\.push\(taskSchemaReceiptBlock\(result\.taskSchemaReceipt\)\);/);
 assert.match(WORK_SOURCE,/if\(result&&Object\.hasOwn\(result,'reverseEvidenceContract'\)\)\n  blocks\.push\(reverseEvidenceContractBlock\(result\.reverseEvidenceContract,counter,same\(counter\)\)\);/);
 assert.match(WORK_SOURCE,/blocks\.push\(\.\.\.researchLayerDetails\(r,\{run,asOf\}\)\);/);
 assert.deepEqual(Object.keys(workbench).sort(),[
  'GAP_LABELS','createDisciplineWorkbench','createEvidenceGapPanel','createModelTools','createResearchReplay',
  'plotReplay','projectReadinessGaps','renderComparableSamples','replayTime','researchLayerDetails',
  'researchReadFailure','reverseEvidenceContractBlock','similarEvidence','taskSchemaReceiptBlock'].sort());
});
test('WB107-07 真实消费链 createModelTools：仍只有一次明确模型调用、控件数 5',async t=>{
 dom(t);const ce=realCounterEvidence(),contract=reverseEvidenceContractFor(ce),good=taskSchemaReceiptFor(ACCEPTED);
 let calls=0;
 const response={ok:true,result:{researchOnly:true,canTrade:false,canNotify:false,accountMutated:false,productionWeightsChanged:false,
  runId:RUN_ID,symbol:SYMBOL,asOf,question:'support',status:'completed',modelCalled:true,model:'isolated-local',answer:'原解释',
  citations:[{id:'R1',rule:'原条件',version:'v1',refs:[]}],counterEvidence:ce,reverseEvidenceContract:contract,taskSchemaReceipt:good}};
 const tools=createModelTools({role:'edit',api:async()=>{calls++;return response;}},{run,asOf,question:()=> 'support'});
 const model=walk(tools.node).find(n=>n.tagName==='button'&&n.textContent==='明确调用已授权模型');
 assert.ok(model&&!model.disabled);model.listeners.click({preventDefault(){}});
 await tick();
 assert.equal(calls,1,'只保留既有的一次明确模型调用，没有新请求');
 assert.match(tools.node.textContent,/离线合同结论编号consistent/);
 assert.match(tools.node.textContent,/已取得 · accepted/);
 assert.ok(tools.node.textContent.includes(FIXED_NOTE));
 assert.equal(walk(tools.node).filter(n=>n.tagName==='button').length,5,'控件数量与既有面板一致');
});
test('WB107-08 既有 3 块标题、顺序与文案逐字不变',t=>{
 dom(t);const good=taskSchemaReceiptFor(ACCEPTED),r=receipt(good);
 const blocks=researchLayerDetails(r,{run,asOf}),{taskSchemaReceipt,...old}=r,baseline=researchLayerDetails(old,{run,asOf});
 assert.deepEqual(summaries(blocks).slice(0,3),OLD_TITLES);
 assert.deepEqual(summaries(baseline),OLD_TITLES);
 assert.deepEqual(blocks.slice(0,3).map(n=>n.textContent),baseline.map(n=>n.textContent));
 assert.match(blocks[0].textContent,/以下是同一封存判断的原程序证据/);
 assert.match(blocks[1].textContent,/不能解释为没有风险/);
 assert.match(blocks[2].textContent,/I05 为离线合同/);
 assert.match(blocks[2].textContent,/离线合同结论编号consistent/);
 assert.equal(researchLayerDetails(receipt(taskSchemaReceiptFor(undefined)),{run,asOf}).length,4);
});
test('WB107-09 指纹与四名单冻结（显式 V6_BO 根，不使用 cwd）',()=>{
 const manifest=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,'76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
 }
 assert.equal(SEEDS.length,26);
 const count=(file,pattern)=>{
  const source=fs.readFileSync(path.join(ROOT,file),'utf8');
  const match=source.match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(WORK_SOURCE.includes('taskSchemaReceipt'),true);
});
