'use strict';
// Real original budget calculation + original renderer/UI primitives. All
// account/receipt values are deterministic fixtures, never execution permits.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {previewPlanBatch}=require('../src/core/advanced-portfolio-evidence');
const ui=fs.readFileSync(path.resolve(__dirname,'../public/nova/ui.js'),'utf8').replace(/^export /gm,'');
// Budget-only cases do not invoke reconciliation; retain the exact allowlist of
// presentation imports instead of replacing the new real account projection.
const view=fs.readFileSync(path.resolve(__dirname,'../public/nova/advanced-risk-view.js'),'utf8')
 .replace(/^import \{authorityReconciliationReadout\} from '\.\/account-readout\.mjs';\r?\n/m,'')
 .replace(/^import .*;\s*$/m,'').replace(/^export /gm,'');
class Element{
 constructor(tag,data=''){this.tagName=tag;this.data=data;this.children=[];this.dataset={};this.className='';this.classList={remove:()=>{},add:()=>{}};}
 append(...nodes){this.children.push(...nodes);}appendChild(node){this.append(node);return node;}
 setAttribute(name,value){this[name]=String(value);}addEventListener(){}
 set textContent(value){this.data=String(value);this.children=[];}
 get textContent(){return this.data+this.children.map(x=>x.textContent).join('');}
}
function render(batch,{viewer=false,budgetOnly=false}={}){
 const input={mode:'original-account-portfolio-evidence',canTrade:false,writesAccount:false,previews:[],batchPreview:batch};
 const sandbox={Node:Element,document:{createElement:tag=>new Element(tag),createTextNode:value=>new Element('#text',String(value))},input};
 const call=viewer?"renderAdvancedAccountRisk({role:'view',canEdit:false},{mode:'advanced-account-risk-readonly',canTrade:false,writesAccount:false,accounts:[{portfolioEvidence:input}]})":budgetOnly?"typeof batchBudgetView==='function'?batchBudgetView(input.batchPreview):portfolioView(input)":"portfolioView(input)";
 vm.runInNewContext(ui+'\n'+view+'\nglobalThis.output='+call+';',sandbox);
 return sandbox.output.textContent;
}
const snapshot={evidenceRef:'original-book',cash:10000,availableCash:7500,equity:20000,positions:[{symbol:'600000',marketValue:10000}]};
const policy={version:'original-policy',maxGrossExposurePct:90};
function plan(n,quantity=100,baseline=12000){
 return {planId:'plan-'+n,symbol:'60000'+n,quantity,price:10,estimatedFee:5,gateEvidenceRef:'gate-'+n,accountEvidenceRef:'original-book',accountRevision:3,
  status:'estimated-unverified',previewBlocked:false,originalGateStatus:'allowed',
  planAllocationBudgetAfter:{policyScope:'original-plan-effective-position-cap',estimatedConstraintsSatisfied:true,originalEquityBasis:20000,afterFeeEquity:19995,budgets:[{kind:'single',limitPct:50,exposureAfter:quantity*10}]},
  riskBudgetAfter:{policyScope:'original-account-readonly-preview',policyVersion:'original-policy',estimatedConstraintsSatisfied:true,canTrade:false,writesAccount:false,evidenceRef:'budget-'+n,
   originalEquityBasis:20000,afterFeeEquity:19995,budgets:[{kind:'gross',limitPct:90,exposureAfter:baseline+quantity*10}]}};
}
const calculate=(plans,extra={})=>previewPlanBatch({snapshot,plans,policy,accountRevision:3,...extra});
test('shared cash conflict from the original calculator reaches the original risk panel',()=>{
 const batch=calculate([plan(1,400),plan(2,400)]),before=JSON.stringify(batch);
 assert.equal(batch.availableCashAfter,-510);assert.ok(batch.reasonCodes.includes('SHARED_CASH_BUDGET_EXCEEDED'));
 const text=render(batch);assert.match(text,/共同资金与风险预算/);assert.match(text,/共同可用资金不足/);
 assert.match(text,/7,500\.00/);assert.match(text,/2,500\.00/);assert.match(text,/-510\.00/);
 assert.match(text,/尚未获得联合审批/);assert.equal(JSON.stringify(batch),before);
});
test('original gross and after-fee limits remain distinct from an individual preview',()=>{
 const batch=calculate([plan(1,300,14000),plan(2,300,14000)],{snapshot:{...snapshot,availableCash:10000}});
 assert.ok(batch.reasonCodes.includes('SHARED_GROSS_LIMIT_EXCEEDED'));
 assert.match(render(batch),/共同总敞口超出原限额/);assert.match(render(batch),/逐笔重新核验/);
});
test('bounded equal-notional reference is displayed as research, never executable shares',()=>{
 const batch=calculate([plan(1,100),plan(2,200)]);assert.equal(batch.equalNotionalReference.status,'descriptive-reference');
 const text=render(batch,{budgetOnly:true});assert.match(text,/等额研究参考/);assert.match(text,/未按可成交手数取整/);
 assert.match(text,/1,000\.00/);assert.match(text,/plan-1/);assert.match(text,/plan-2/);assert.match(text,/尚未获得联合审批/);
 assert.doesNotMatch(text,/可同时执行|已批准交易/);
});
test('an original incomplete candidate remains an unknown batch rather than being silently dropped',()=>{
 const blocked={...plan(2),previewBlocked:true},batch=calculate([plan(1),blocked]);
 assert.equal(batch.status,'unknown');const text=render(batch);
 assert.match(text,/共同预算证据不足/);assert.match(text,/单笔预演尚未齐备或已被阻断/);assert.doesNotMatch(text,/等额研究参考/);
});
test('duplicate original plans retain the original conflict in the presentation',()=>{
 const p=plan(1),batch=calculate([p,structuredClone(p)]);assert.equal(batch.reason,'BATCH_DUPLICATE_PLAN_OR_SYMBOL');
 assert.match(render(batch),/计划、证券或原回执存在重复/);
});
test('legacy missing batch data and missing numeric values remain unknown, while observed zero stays zero',()=>{
 assert.match(render(undefined),/尚未取得共同预算证据/);
 const batch=calculate([plan(1)],{snapshot:{...snapshot,availableCash:10000}});assert.equal(batch.existingReservedCash,0);
 assert.match(render(batch),/原冻结资金0\.00/);
 const unknown=calculate([]);assert.match(render(unknown),/共同预算证据不足/);assert.match(render(unknown),/原可用资金未知/);
});
test('a report claiming execution or joint approval cannot manufacture a budget pass in the view',()=>{
 const batch=calculate([plan(1),plan(2)]);for(const bad of [{...batch,canTrade:true},{...batch,jointlyApproved:true},{...batch,reservesCash:true},{...batch,jointlyApproved:'false'},{...batch,jointlyApproved:undefined}]){
  const text=render(bad);assert.match(text,/共同预算研究用途不符/);assert.doesNotMatch(text,/等额研究参考|条件预算范围内/);
 }
});
test('the original viewer restriction hides private shared budget evidence without requests or mutations',()=>{
 const batch=calculate([plan(1),plan(2)]),before=JSON.stringify(batch),text=render(batch,{viewer:true});
 assert.match(text,/需要原编辑身份/);assert.doesNotMatch(text,/共同资金与风险预算|7,500\.00/);assert.equal(JSON.stringify(batch),before);
});

test('reverse concentration displays percentage points and separates account versions and zero from unavailable',()=>{
 const ref='a'.repeat(64),checkedAt=1780000000000;
 const input={account:'pool',accountRevision:4,accountEvidenceRef:ref,checkedAt,mode:'original-account-portfolio-evidence',canTrade:false,writesAccount:false,
  defense:{version:'fayo-portfolio-defense-research-v1',account:'pool',accountRevision:4,accountEvidenceRef:ref,checkedAt,canTrade:false,writesAccount:false,canNotify:false,researchOnly:true,
    reverseStress:{singlePositionLimitPct:35,canTrade:false,writesAccount:false,heldOnly:[{symbol:'600000',currentPct:35,alreadyAboveLimit:false,touchReachable:true,lossToTouch:0}]}}};
 const run=()=>{
  const sandbox={Node:Element,document:{createElement:tag=>new Element(tag),createTextNode:value=>new Element('#text',String(value))},input};
  vm.runInNewContext(ui+'\n'+view+'\nglobalThis.output=portfolioView(input);',sandbox);return sandbox.output.textContent;
 };
 const page=run();assert.match(page,/600000/);assert.match(page,/35(?:\.00)?%/);assert.doesNotMatch(page,/3,?500(?:\.00)?%/);
 assert.match(page,/已触线，未超限/);assert.match(page,/未取得冻结买单全成证据/);
 for(const [key,value] of [['account','other'],['accountRevision',3],['accountEvidenceRef','b'.repeat(64)],['checkedAt',checkedAt+1]]){
  const original=input.defense[key];input.defense[key]=value;assert.doesNotMatch(run(),/600000/);input.defense[key]=original;
 }
});
