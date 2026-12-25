// WB-95: the original research workbench frontend had no literal consumer of
// the read-only I05 reverseEvidenceContract verdict that WB-94 attached to the
// research HTTP reply. Fixtures are built from the real production adapter and
// the real sealed four-direction receipt; no files, network or worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import * as workbench from '../public/nova/evidence-workbench.mjs';
const {researchLayerDetails,createModelTools}=workbench;
// Namespace access keeps the HEAD (no new block) state a red assertion about
// the missing projection instead of an ESM link error.
const reverseEvidenceContractBlock=(...args)=>{
 assert.equal(typeof workbench.reverseEvidenceContractBlock,'function','WB-95 需要提供独立可测的严格合同门纯函数');
 return workbench.reverseEvidenceContractBlock(...args);
};
const require=createRequire(import.meta.url);
const Explanation=require('../src/core/research-explanation-contract');
const {reverseEvidenceContractFor,taskSchemaReceiptFor}=require('../src/server/research-interaction-http');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const T=Date.parse('2026-11-25T15:00:00+08:00'),DATE='2026-11-25',AS_OF=T+2000,SYMBOL='600000',PROVIDER='eastmoney';
const RUN_ID=hash('wb95-event'),run={id:RUN_ID,symbol:SYMBOL},asOf=AS_OF;
const FIXED=['I05 为离线合同','只给降级提示','不认证置信度','不做当前风险准入或交易放行','不生成通知或交易入口'];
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
const textOf=blocks=>blocks.map(b=>b.textContent).join('');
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
function downgradeCounterEvidence(){
 const ce=realCounterEvidence(),gate=ce.directions.find(d=>d.id==='riskGate'),examples=ce.directions.find(d=>d.id==='counterExamples');
 gate.found=1;examples.status='unknown';examples.checked=0;examples.found=0;examples.evidenceIds=[];
 ce.completeDirectionCount=ce.directions.filter(d=>d.status==='checked-within-scope').length;
 return ce;
}
const base=()=>({schemaVersion:1,runId:RUN_ID,symbol:SYMBOL,asOf:AS_OF,decisionAt:T,canTrade:false,canNotify:false});
const layers=()=>({...base(),protocol:'sealed-research-layers-v1',externalTruthCertified:false,facts:[],computations:[],inferences:[],unknowns:[],
 scope:{conditions:0,facts:0,computations:0,unknowns:0,truncated:false}});
function receipt(ce=realCounterEvidence(),contract=reverseEvidenceContractFor(ce)){
 return {researchLayers:layers(),counterEvidence:ce,reverseEvidenceContract:contract,taskSchemaReceipt:taskSchemaReceiptFor()};
}
const okContract=(ce=realCounterEvidence())=>reverseEvidenceContractFor(ce);
const unknownContract=(ce=null)=>reverseEvidenceContractFor(ce);
function blockText(contract,ce=realCounterEvidence(),ready=true){return reverseEvidenceContractBlock(contract,ce,ready).textContent;}

test('WB95-01 真实 consistent 态：verdict、0 计数、固定标注与既有两段顺序',t=>{
 dom(t);const ce=realCounterEvidence(),contract=okContract(ce);
 assert.equal(ce.status,'original-four-direction-review');assert.equal(ce.completeDirectionCount,4);
 assert.equal(contract.status,'ok');assert.equal(contract.opportunityId,RUN_ID);assert.equal(contract.verdict,'consistent');
 assert.deepEqual(contract.risksFound,[]);assert.deepEqual(contract.unverified,[]);assert.ok(contract.note.length>0);
 const r=receipt(ce,contract),blocks=researchLayerDetails(r,{run,asOf});
 assert.deepEqual(summaries(blocks),['事实、计算与研究推断','四方向反证核验','I05 离线反证合同（只读投影）','I03 结构化任务模式（只读投影）']);
 const text=blocks[2].textContent;
 assert.match(text,/已取得 · ok/);assert.match(text,/离线合同结论编号consistent/);assert.match(text,/发现反向证据方向数0/);
 assert.match(text,/未核验方向数0/);assert.match(text,/一致（仅指离线合同所列四方向已核/);
 assert.match(text,new RegExp(RUN_ID));assert.match(text,/离线合同说明/);
 for(const s of FIXED)assert.ok(text.includes(s),s);
 assert.doesNotMatch(text,/无风险|已认证高置信/);
 assert.match(text,/离线一致结论不代表风险已排除或置信度已获认证/);
});
test('WB95-02 真实降级态：verdict 与逐项 risksFound/unverified 只读投影',t=>{
 dom(t);const ce=downgradeCounterEvidence(),contract=okContract(ce);
 assert.equal(contract.status,'ok');assert.equal(contract.verdict,'confidence-downgrade-required');
 assert.deepEqual(contract.risksFound,['riskGate']);assert.deepEqual(contract.unverified,['counterExamples']);
 const blocks=researchLayerDetails(receipt(ce,contract),{run,asOf}),text=blocks[2].textContent;
 assert.match(text,/离线合同结论编号confidence-downgrade-required/);assert.match(text,/高置信需降级（仅降级提示）/);
 assert.match(text,/发现反向证据方向数1/);assert.match(text,/未核验方向数1/);
 assert.match(text,/发现反向证据方向 1原硬风险条件 · riskGate/);
 assert.match(text,/未核验方向 1同条件失败样本 · counterExamples/);
 assert.match(text,/离线合同说明/);for(const s of FIXED)assert.ok(text.includes(s),s);
 assert.doesNotMatch(text,/confidence-downgrade-required.*无风险|已认证高置信/);
 assert.equal(reverseEvidenceContractBlock(contract,ce,true).textContent,text,'纯函数与真实消费链一致');
});
test('WB95-03 unknown 态只显示「未知 · <可核原因>」，不显示 verdict/计数、不补零',t=>{
 dom(t);const ce=realCounterEvidence();
 for(const [contract,reason] of [[unknownContract(),'counter-evidence-missing'],
  [unknownContract({...ce,confidence:'certified'}),'counter-evidence-contract-mismatch'],
  [unknownContract({...ce,directions:ce.directions.slice(0,3)}),'counter-evidence-directions-shape']]){
  const blocks=researchLayerDetails(receipt(ce,contract),{run,asOf}),text=blocks[2].textContent;
  assert.equal(blocks.length,4);assert.match(text,new RegExp('未知 · '+reason));
  assert.doesNotMatch(text,/已取得 · ok|离线合同结论编号|发现反向证据方向数|未核验方向数|离线合同说明/);
  assert.doesNotMatch(walk(blocks[2]).find(n=>n.tagName==='dl').textContent,/\d/,'未知块不得补零或显示任何计数');
  for(const s of FIXED)assert.ok(text.includes(s),s);
  assert.match(text,/只读合同/);
 }
});
test('WB95-04 伪造 status/verdict/枚举/键集合/算术/身份一律退回未知 + 可核原因',t=>{
 dom(t);const ce=realCounterEvidence(),down=downgradeCounterEvidence(),good=okContract(ce),downContract=okContract(down);
 const {note,...missingNote}=good;
 const cases=[
  [{...good,status:'OK'},'reverse-evidence-contract-status-invalid',ce],
  [{...good,status:'confirmed'},'reverse-evidence-contract-status-invalid',ce],
  [{status:'unknown',...missingNote},'reverse-evidence-contract-keys-invalid',ce],
  [{...good,extra:1},'reverse-evidence-contract-keys-invalid',ce],
  [missingNote,'reverse-evidence-contract-keys-invalid',ce],
  [{...good,verdict:'no-risk'},'reverse-evidence-verdict-invalid',ce],
  [{...good,verdict:'certified-high'},'reverse-evidence-verdict-invalid',ce],
  [{...good,risksFound:['fakeDirection']},'reverse-evidence-direction-list-invalid',ce],
  [{...good,unverified:['knownRisks','knownRisks']},'reverse-evidence-direction-list-invalid',ce],
  [{...good,risksFound:'riskGate'},'reverse-evidence-direction-list-invalid',ce],
  [{...good,note:''},'reverse-evidence-note-invalid',ce],
  [{status:'unknown',reason:'伪造原因（非合同编号）'},'reverse-evidence-contract-reason-invalid',ce],
  [{status:'unknown',reason:''},'reverse-evidence-contract-reason-invalid',ce],
  [{...good,opportunityId:hash('wb95-other')},'reverse-evidence-opportunity-id-mismatch',ce],
  [{...downContract,risksFound:['riskGate','sectorDecline']},'reverse-evidence-direction-arithmetic-mismatch',down],
  [{...downContract,unverified:[]},'reverse-evidence-direction-arithmetic-mismatch',down],
  [{...downContract,verdict:'consistent'},'reverse-evidence-verdict-inconsistent',down],
  [good,'reverse-evidence-direction-arithmetic-mismatch',down],
  [downContract,'reverse-evidence-direction-arithmetic-mismatch',ce]
 ];
 for(const [contract,reason,counter] of cases){
  const text=blockText(contract,counter,true);
  assert.match(text,new RegExp('未知 · '+reason),reason);
  assert.doesNotMatch(text,/离线合同结论编号|发现反向证据方向数|已取得 · ok|离线合同说明/,reason);
  assert.match(text,/I05 为离线合同/);
 }
 assert.equal(good.status,'ok','原始夹具未被投影改写');
 const tampered=structuredClone(down),tamperedDirection=tampered.directions.find(d=>d.id==='riskGate');
 tamperedDirection.found=2;
 assert.match(blockText(downContract,tampered,true),/未知 · reverse-evidence-counter-directions-invalid/);
 assert.match(blockText(good,ce,false),/未知 · counter-evidence-identity-unverified/);
 assert.match(blockText(null,ce,true),/未知 · reverse-evidence-contract-missing/);
 assert.match(blockText('ok',ce,true),/未知 · reverse-evidence-contract-missing/);
});
test('WB95-05 既有两段文案与顺序不受影响；旧回执无新字段时不新增块',t=>{
 dom(t);const r=receipt(),before=structuredClone(r);
 const withField=researchLayerDetails(r,{run,asOf});
 const {reverseEvidenceContract,taskSchemaReceipt,...old}=r;
 const baseline=researchLayerDetails(old,{run,asOf});
 assert.equal(baseline.length,2);assert.equal(withField.length,4);
 assert.deepEqual(withField.slice(0,2).map(n=>n.textContent),baseline.map(n=>n.textContent));
 assert.deepEqual(summaries(withField).slice(0,2),summaries(baseline));
 assert.equal(researchLayerDetails({},{run,asOf}).length,0,'旧客户端/旧记录不伪造新字段');
 assert.deepEqual(r,before,'只读投影不改动原回执');
 assert.match(textOf(withField),/不能解释为没有风险/);
});
test('WB95-06 无新增请求、定时器、控件或 innerHTML',async t=>{
 dom(t);const ce=realCounterEvidence(),contract=okContract(ce),r=receipt(ce,contract);
 const block=reverseEvidenceContractBlock(contract,ce,true),nodes=walk(block);
 assert.equal(nodes.filter(n=>['button','input','select','textarea','a','form','iframe','script','img'].includes(n.tagName)).length,0);
 assert.equal(nodes.filter(n=>Object.keys(n.attributes).some(k=>k.startsWith('on'))).length,0);
 assert.equal(nodes.filter(n=>Object.keys(n.listeners).length).length,0);
 assert.ok(!('innerHTML' in block));
 const source=fs.readFileSync(new URL('../public/nova/evidence-workbench.mjs',import.meta.url),'utf8');
 const added=source.slice(source.indexOf('const reverseNames='),source.indexOf('export function researchLayerDetails'));
 assert.ok(added.length>1000);
 assert.doesNotMatch(added,/innerHTML|fetch\(|XMLHttpRequest|setTimeout|setInterval|setImmediate|new Image|AbortController|Date\.now|location\./);
 let calls=0;
 const response={ok:true,result:{researchOnly:true,canTrade:false,canNotify:false,accountMutated:false,productionWeightsChanged:false,
  runId:RUN_ID,symbol:SYMBOL,asOf,question:'support',status:'completed',modelCalled:true,model:'isolated-local',answer:'原解释',
  citations:[{id:'R1',rule:'原条件',version:'v1',refs:[]}],counterEvidence:ce,reverseEvidenceContract:contract}};
 const tools=createModelTools({role:'edit',api:async()=>{calls++;return response;}},{run,asOf,question:()=> 'support'});
 const model=walk(tools.node).find(n=>n.tagName==='button'&&n.textContent==='明确调用已授权模型');
 assert.ok(model&&!model.disabled);model.listeners.click({preventDefault(){}});
 await tick();
 assert.equal(calls,1,'只保留既有的一次明确模型调用，没有新请求');
 assert.match(tools.node.textContent,/离线合同结论编号consistent/);
 assert.equal(walk(tools.node).filter(n=>n.tagName==='button').length,5,'控件数量与既有面板一致');
});
