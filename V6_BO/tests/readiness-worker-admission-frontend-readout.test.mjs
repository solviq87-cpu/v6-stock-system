import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {projectReadinessDiagnostics} from '../public/nova/readiness-diagnostics.mjs';
// WB-100 C2: the eight worker-admission receipts already shaped on the
// private readiness response must reach the original readiness projection and
// panel read-only. One strict allowlist gate, fail-closed as a whole block.
const require=createRequire(import.meta.url);
const R=require('../src/core/system-readiness');
const gap=require('../src/core/evidence-gap-ledger.js');
const view=await import('../public/nova/operations.js');
// WB-93: explicit V6_BO / repository roots from this file, never process.cwd().
const here=path.dirname(fileURLToPath(import.meta.url));
const v6=path.resolve(here,'..');
const repo=path.resolve(here,'..','..');
const sourceOf=f=>fs.readFileSync(path.join(v6,f),'utf8');
const headOf=f=>execFileSync('git',['show','22b02dac2a478164d12748daca7c6f07b27396ba:V6_BO/'+f],{cwd:repo,encoding:'utf8',maxBuffer:8*1024*1024});
const sibling=fs.readFileSync(path.join(here,'readiness-dtl-frontend-readout.test.mjs'),'utf8');
const HEAD_BASELINE=JSON.parse(/const HEAD_BASELINE=JSON\.parse\(`([\s\S]*?)`\);/.exec(sibling)[1]);
const LEGACY=['components','dependencies','gaps','trace','resources','requirementMapping','localWorkflowReceipts'];
const pick=p=>Object.fromEntries(LEGACY.map(k=>[k,p[k]]));
const clone=v=>structuredClone(v);
const now=10000;
const WA_KINDS=['research','adaptive-research','research-workspace','public-factor','linked-intelligence','learning-runtime'];
// Fixture shape of system-readiness.test.js:150-190 (H09/H11) plus the real
// stats() supply shapes of worker-admission-budget.js:204/208/216-219.
const legalWorker=()=>({scope:'declared-worker-v8-old-generation-only',available:true,
 background:{maxWorkers:2,maxOldGenerationSizeMb:768,active:1,declaredOldGenerationSizeMb:192},
 risk:{maxWorkers:1,maxOldGenerationSizeMb:128,active:0,declaredOldGenerationSizeMb:0},
 optionalAdmission:{status:'paused',pausedKinds:['research'],scope:'process-start-optional-research-admission-only',
  existingLeasesCancelled:false,riskReservationChanged:false,restartRequiredToChange:true},
 runtimeOptionalAdmission:{scope:'live-process-optional-research-admission-only',status:'paused',
  pausedKinds:['learning-runtime'],existingLeasesCancelled:false,riskReservationChanged:false},
 adaptiveAdmission:{enabled:true,mode:'limited',maxNewBackgroundWorkers:1,riskReservationChanged:false,
  hostCapacityCertified:false,
  localObservation:{mode:'limited',status:'observed',sample:{logicalCpus:4,availableBytes:400*1024*1024},cooldownMs:60000}}});
const raw=()=>R.buildSystemReadiness({now,version:'v1',worker:legalWorker()});
const project=f=>projectReadinessDiagnostics(f,{now,expectedVersion:'v1'});
const component=f=>f.components.find(r=>r.id==='worker-budget');
const receipt=f=>project(f).resources?.workerAdmission;
const HEAD_REQUESTS=['/api/lock/status','/api/lock/phone','/api/diag','/api/settings/feishu'];

test('八项准入门控回执逐值投影到原就绪前端，既有十五项与七项基线不变',()=>{
 const f=raw(),w=component(f),p=project(f);
 assert.equal(p.status,'observed');
 assert.equal(Object.keys(p).length,15,'顶层仍为原有十五项');
 assert.ok(p.resources?.background&&p.resources?.risk);
 assert.deepEqual({background:p.resources.background,risk:p.resources.risk},
  {background:{active:1,max:2,declaredMb:192,maxMb:768},risk:{active:0,max:1,declaredMb:0,maxMb:128}});
 const a=receipt(f);
 assert.ok(a,'准入门控回执投影不得缺失');
 assert.equal(a.scope,'declared-worker-v8-old-generation-only');
 for(const key of ['declaredAdmissionPressure','admissionPressure','admissionPressureBasis','adaptiveAdmission','optionalAdmission','runtimeOptionalAdmission'])
  assert.deepEqual(a[key],w[key],'字段 '+key+' 逐值一致');
 assert.deepEqual(a.adaptiveAdmission.localObservation,w.adaptiveAdmission.localObservation);
 assert.deepEqual(a.optionalAdmission.pausedKinds,w.optionalAdmission.pausedKinds);
 assert.deepEqual(a.runtimeOptionalAdmission.pausedKinds,w.runtimeOptionalAdmission.pausedKinds);
 assert.equal(Object.keys(a).length,7);
 assert.deepEqual(receipt(f),a,'纯投影可重复');
 assert.equal(JSON.stringify(f),JSON.stringify(raw()),'不修改原回执');
 assert.equal(JSON.stringify(a).includes('must-not-escape'),false);
 // The frozen seven-field baseline of readiness-dtl-frontend-readout.test.mjs
 // stays byte-identical for its own dtl-shaped fixture.
 const asOf=9000,clock=10000;
 const components=[
  {id:'quotes',status:'missing-data',lastAttemptAt:100,lastSuccessAt:null},
  {id:'worker-budget',status:'normal',lastAttemptAt:null,lastSuccessAt:null,
   scope:'declared-worker-v8-old-generation-only',
   lanes:{background:{maxWorkers:2,maxOldGenerationSizeMb:768,active:1,declaredOldGenerationSizeMb:512},
    risk:{maxWorkers:1,maxOldGenerationSizeMb:128,active:0,declaredOldGenerationSizeMb:64}}}];
 const dependencies=[{id:'external',ready:false}];
 const fixture={protocol:'fayo-system-readiness-v1',schemaVersion:1,readOnly:true,canTrade:false,
  canNotify:false,writesAccount:false,version:'v1',instanceRole:'primary',asOf,components,dependencies,
  evidenceGapLedger:gap.buildEvidenceGapLedger({components,dependencies,asOf,instanceRole:'primary',replica:false}),
  runtimeTrace:{scope:'this-process-observed-stages',active:2,dropped:1,evicted:0,diagnosticIssues:{status:'observed'},timingBreakdown:{status:'not-observed'}},
  requirementMapping:R.buildSystemReadiness({now:asOf}).requirementMapping,
  localWorkflowReceipts:{schemaVersion:1,scope:'local-workflow-file-receipts-not-acceptance',observedAt:asOf,
   recordedGroups:20,matchingGroups:18,pendingGroups:2,pendingCandidateNumbers:[3,7],
   complete:false,currentTreeTested:false,productionCertified:false},
  dtlDataReceiptReadiness:R.buildSystemReadiness({now:asOf,dtlEvidence:{},dtlEvidenceStatus:'evidence-missing'}).dtlDataReceiptReadiness,
  dtlRerunConsumerRegistry:R.buildSystemReadiness({now:asOf}).dtlRerunConsumerRegistry,
  dtlEvidenceStatus:'evidence-missing'};
 const q=projectReadinessDiagnostics(fixture,{now:clock,expectedVersion:'v1'});
 assert.deepEqual(pick(q),HEAD_BASELINE);
 assert.equal(q.resources.workerAdmission,undefined,'无完整回执时不追加字段');
});

test('合法缺观察 / 未观察 / 禁用各态均通过门，且压力覆盖与依据随共享限额切换',()=>{
 const base=legalWorker();
 const variants=[
  w=>{w.adaptiveAdmission={enabled:false,mode:'disabled-or-unavailable',maxNewBackgroundWorkers:2,localObservation:null,riskReservationChanged:false,hostCapacityCertified:false};},
  w=>{w.adaptiveAdmission.localObservation={mode:'limited',status:'clock-unverified',sample:null,cooldownMs:60000};},
  w=>{w.adaptiveAdmission.localObservation=null;},
  w=>{w.adaptiveAdmission.mode='normal';w.adaptiveAdmission.maxNewBackgroundWorkers=2;
   w.adaptiveAdmission.localObservation={mode:'normal',status:'observed',sample:{logicalCpus:4,availableBytes:1024*1024*1024},cooldownMs:60000};},
  w=>{w.background={...w.background,active:2,declaredOldGenerationSizeMb:384};},
  w=>{w.risk={...w.risk,active:1,declaredOldGenerationSizeMb:128};}
 ];
 for(const [i,mutate] of variants.entries()){
  const worker=clone(base);mutate(worker);
  const f=R.buildSystemReadiness({now,version:'v1',worker}),a=receipt(f);
  assert.ok(a,'合法变体 '+i+' 不得整块关闭');
  assert.equal(a.adaptiveAdmission.scope,'declared-shared-worker-admission-only');
  assert.equal(a.optionalAdmission.scope,'process-start-optional-research-admission-only');
  assert.equal(a.runtimeOptionalAdmission.scope,'live-process-optional-research-admission-only');
  assert.equal(a.admissionPressureBasis==='observed-shared-admission-limit'||a.admissionPressureBasis==='fixed-declared-lanes-or-unverified',true);
  assert.deepEqual(a.adaptiveAdmission,component(f).adaptiveAdmission);
  assert.deepEqual(a.admissionPressure,component(f).admissionPressure);
  assert.deepEqual(a.declaredAdmissionPressure,component(f).declaredAdmissionPressure);
 }
});

test('未提供 worker 时合法 null 不被补零，也不生成准入门控块',()=>{
 const f=R.buildSystemReadiness({now,version:'v1'}),p=project(f);
 assert.equal(p.status,'observed');
 assert.deepEqual(p.resources,{background:null,risk:null});
 assert.equal(p.resources.workerAdmission,undefined);
 assert.equal(component(f).admissionPressure,null);
 assert.equal(component(f).declaredAdmissionPressure,null);
 assert.equal(component(f).adaptiveAdmission.localObservation,null);
 assert.equal(component(f).optionalAdmission.status,'not-observed');
 assert.equal(component(f).runtimeOptionalAdmission.status,'not-observed');
 assert.equal(component(f).admissionPressureBasis,'fixed-declared-lanes-or-unverified');
 assert.doesNotMatch(JSON.stringify(p),/workerAdmission|"full"|"slots-available"/,'不以零或枚举补造准入声明');
});

test('伪造枚举、范围、模式或依据一律整块 fail-closed，不影响其它投影',()=>{
 const base=raw();
 for(const mutate of [
  w=>{w.scope='other-scope';},w=>{w.adaptiveAdmission.scope='other';},
  w=>{w.optionalAdmission.scope='other';},w=>{w.runtimeOptionalAdmission.scope='other';},
  w=>{w.adaptiveAdmission.status='made-up';},w=>{w.adaptiveAdmission.status='observed-shared-limit';w.adaptiveAdmission.mode='disabled-or-unavailable';},
  w=>{w.adaptiveAdmission.mode='other';},w=>{w.adaptiveAdmission.backgroundState='made-up';},
  w=>{w.adaptiveAdmission.backgroundState=undefined;},
  w=>{w.adaptiveAdmission.backgroundLimit=3;},w=>{w.adaptiveAdmission.backgroundLimit=1;w.adaptiveAdmission.mode='normal';},
  w=>{w.adaptiveAdmission.enabled=null;},w=>{w.adaptiveAdmission.enabled=false;},
  w=>{w.admissionPressureBasis='other';},w=>{w.admissionPressureBasis=null;},
  w=>{w.optionalAdmission.status='made-up';},w=>{w.runtimeOptionalAdmission.status='invalid-configuration';},
  w=>{w.optionalAdmission.pausedKinds=['unknown-kind'];},
  w=>{w.optionalAdmission.pausedKinds=['research','research'];},
  w=>{w.optionalAdmission.pausedKinds=[...WA_KINDS,'research'];},
  w=>{w.optionalAdmission.status='invalid-configuration';w.optionalAdmission.pausedKinds=['research'];},
  w=>{w.optionalAdmission.status='default';w.optionalAdmission.pausedKinds=['research'];},
  w=>{w.runtimeOptionalAdmission.pausedKinds=[];w.runtimeOptionalAdmission.status='paused';},
  w=>{w.runtimeOptionalAdmission.pausedKinds=['research'];w.runtimeOptionalAdmission.status='default';},
  w=>{w.adaptiveAdmission.localObservation.status='made-up';},
  w=>{w.adaptiveAdmission.localObservation.cooldownMs=1;},
  w=>{w.adaptiveAdmission.localObservation.sampleBasis='current-host-load';},
  w=>{w.adaptiveAdmission.localObservation.status='not-observed';},
  w=>{w.adaptiveAdmission.localObservation.logicalCpus=1;w.adaptiveAdmission.mode='normal';
   w.adaptiveAdmission.backgroundLimit=2;w.adaptiveAdmission.localObservation={mode:'normal',status:'observed',sample:{logicalCpus:1,availableBytes:1024*1024*1024},cooldownMs:60000};},
  w=>{w.status='normal';w.adaptiveAdmission.status='invalid-evidence';}
 ]){
  const f=clone(base);mutate(component(f));
  const p=project(f);
  assert.equal(p.status,'observed');
  assert.equal(p.resources?.workerAdmission,undefined,'伪造不得生成准入块');
  assert.ok(p.dtlDataReceiptReadiness!==undefined&&p.dtlRerunConsumerRegistry!==undefined);
  assert.equal(p.dtlEvidenceStatus,null);
  if(p.resources)assert.deepEqual(p.resources.background,{active:1,max:2,declaredMb:192,maxMb:768});
 }
});

test('lane 算术、压力覆盖与 admissionPressure 关系被逐项复核',()=>{
 const base=raw();
 for(const mutate of [
  w=>{w.lanes.risk.declaredOldGenerationSizeMb=1;},
  w=>{w.lanes.background.declaredOldGenerationSizeMb=500;},
  w=>{w.lanes.background.active=0;},
  w=>{w.lanes.background.active=3;},
  w=>{w.lanes.background.declaredOldGenerationSizeMb=95;},
  w=>{w.lanes.background.active=null;},
  w=>{w.lanes.background.declaredOldGenerationSizeMb=null;},
  w=>{w.lanes.risk.declaredOldGenerationSizeMb=null;},
  w=>{w.lanes.background.maxWorkers=3;},
  w=>{w.lanes.risk.maxOldGenerationSizeMb=256;},
  w=>{w.declaredAdmissionPressure.background='full';},
  w=>{w.declaredAdmissionPressure.risk='full';},
  w=>{w.admissionPressure.background='slots-available';},
  w=>{w.admissionPressure.risk='full';},
  w=>{w.adaptiveAdmission.backgroundState='slots-available';},
  w=>{w.adaptiveAdmission.status='invalid-evidence';w.adaptiveAdmission.enabled=null;w.adaptiveAdmission.mode=null;
   w.adaptiveAdmission.backgroundLimit=null;w.adaptiveAdmission.backgroundState=null;w.adaptiveAdmission.localObservation=null;
   w.admissionPressure=null;w.admissionPressureBasis='fixed-declared-lanes-or-unverified';}
 ]){
  const f=clone(base);mutate(component(f));
  assert.equal(project(f).resources.workerAdmission,undefined,'算术/压力不符一律整块 null');
 }
 // A legal switching of backgroundState also has to move admissionPressure
 // and admissionPressureBasis together, not one field at a time.
 const worker=legalWorker();worker.background.active=2;worker.background.declaredOldGenerationSizeMb=384;
 const f=R.buildSystemReadiness({now,version:'v1',worker}),a=receipt(f);
 assert.equal(a.adaptiveAdmission.backgroundState,'draining');
 assert.equal(a.admissionPressure.background,'full');
 assert.equal(a.declaredAdmissionPressure.background,'full');
 assert.equal(a.admissionPressureBasis,'observed-shared-admission-limit');
});

test('flags、cooldown、去重与 fixed 串一律不得放宽或补零',()=>{
 const base=raw();
 for(const mutate of [
  w=>{w.processRssCertified=true;},w=>{w.productionLoadCertified=true;},
  w=>{w.adaptiveAdmission.hostCapacityCertified=true;},
  w=>{w.adaptiveAdmission.riskReservationChanged=true;},
  w=>{w.adaptiveAdmission.currentResourceSampleCertified=true;},
  w=>{w.optionalAdmission.riskReservationChanged=true;},
  w=>{w.optionalAdmission.restartRequiredToChange=false;},
  w=>{w.runtimeOptionalAdmission.existingLeasesCancelled=true;},
  w=>{w.runtimeOptionalAdmission.riskReservationChanged=true;},
  w=>{w.adaptiveAdmission.localObservation.availableBytes=-1;},
  w=>{w.adaptiveAdmission.localObservation.status='not-observed';},
  w=>{w.adaptiveAdmission.localObservation.logicalCpus=NaN;},
  w=>{w.adaptiveAdmission.localObservation.availableBytes=Infinity;},
  w=>{w.optionalAdmission.pausedKinds=Array.from({length:7},()=>'research');w.optionalAdmission.status='paused';},
  w=>{w.status='unverified';}
 ])assert.equal(project((()=>{const f=clone(base);mutate(component(f));return f;})()).resources.workerAdmission,undefined);
});

test('顶层键白名单与多余键一律拒绝；缺键或补造空对象也不放行',()=>{
 const base=raw();
 for(const mutate of [
  w=>{w.token='private-value-never-copy';},
  w=>{delete w.admissionPressureBasis;},
  w=>{delete w.processRssCertified;},
  w=>{delete w.lanes.risk.declaredOldGenerationSizeMb;},
  w=>{w.adaptiveAdmission.extra='private-value-never-copy';},
  w=>{delete w.adaptiveAdmission.currentResourceSampleCertified;},
  w=>{w.optionalAdmission.extra=true;},
  w=>{delete w.optionalAdmission.restartRequiredToChange;},
  w=>{w.runtimeOptionalAdmission.extra=true;},
  w=>{w.adaptiveAdmission.localObservation.extra=true;},
  w=>{delete w.adaptiveAdmission.localObservation.sampleBasis;},
  w=>{w.declaredAdmissionPressure.extra=true;},
  w=>{w.admissionPressure={};},
  w=>{w.declaredAdmissionPressure=null;},
  w=>{w.admissionPressure=null;},
  w=>{w.adaptiveAdmission.localObservation={};},
  w=>{w.lanes.background.active=0;w.lanes.background.declaredOldGenerationSizeMb=0;
   w.declaredAdmissionPressure.background='full';w.admissionPressure.background='full';}
 ]){
  const f=clone(base);mutate(component(f));
  const p=project(f);
  assert.equal(p.resources.workerAdmission,undefined);
  assert.doesNotMatch(JSON.stringify(p),/private-value-never-copy/);
 }
 const absent=clone(base);absent.components=absent.components.filter(c=>c.id!=='worker-budget');
 assert.equal(project(absent).resources,null);
});

// Minimal DOM harness (same pattern as readiness-dtl-frontend-readout.test.mjs).
class Element{
 constructor(tag='div'){this.tagName=tag;this.children=[];this.attrs={};this.dataset={};this.listeners={};this.text='';this.disabled=false;this.value='';}
 get childNodes(){return this.children;}
 get textContent(){return this.text+this.children.map(c=>c instanceof Element?c.textContent:String(c)).join('');}
 set textContent(v){this.text=v==null?'':String(v);this.children=[];}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.text='';this.children=[];this.append(...nodes);}
 setAttribute(k,v){this.attrs[k]=String(v);if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(v);}
 addEventListener(k,fn){this.listeners[k]=fn;}
 querySelector(sel){return this.querySelectorAll(sel)[0]??null;}
 querySelectorAll(sel){const out=[];const walk=n=>{for(const c of n.children)if(c instanceof Element){if(match(c,sel))out.push(c);walk(c);}};walk(this);return out;}
 isEqualNode(){return false;}
}
function match(node,sel){
 if(sel.startsWith('.'))return (node.attrs.class||'').split(' ').includes(sel.slice(1));
 const m=/^([a-z]+)((?:\[[^\]]+\])*)$/.exec(sel);if(!m||node.tagName!==m[1])return false;
 return [...m[2].matchAll(/\[([^\]=]+)(?:=([^\]]+))?\]/g)].every(([,key,value])=>
  value!==undefined?Object.hasOwn(node.attrs,key)&&node.attrs[key]===value:Object.hasOwn(node.attrs,key));
}
const walk=(node,fn)=>{if(!(node instanceof Element))return;fn(node);for(const c of node.children)walk(c,fn);};
const tags=(node,name)=>{const out=[];walk(node,n=>{if(n.tagName===name)out.push(n);});return out;};
const detailsOf=(node,id)=>tags(node,'details').filter(n=>n.dataset.readinessDetail===id);
async function render(t,state){
 const saved={Node:globalThis.Node,document:globalThis.document,setTimeout:globalThis.setTimeout,setInterval:globalThis.setInterval};
 let timers=0;
 globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:v=>{const n=new Element('#text');n.textContent=v;return n;},activeElement:null};
 globalThis.setTimeout=(...a)=>{timers++;return saved.setTimeout(...a);};
 globalThis.setInterval=(...a)=>{timers++;return saved.setInterval(...a);};
 t.after(()=>Object.assign(globalThis,saved));
 const calls=[],ctx={role:'edit',auth:{appVer:'v1'},state:{systemReadiness:state},
  api:async(url,options)=>{calls.push({url,options});return null;},onState(){},navigate(){}};
 const root=view.renderOperations({view:'settings',sub:'diagnostics'},ctx);
 await new Promise(resolve=>setImmediate(resolve));
 return {root,calls,timers,urls:calls.map(c=>c.url),details:detailsOf(root,'worker-admission'),
  dtl:detailsOf(root,'dtl-receipts')};
}

test('面板只读回显八项回执，沿用既有请求集合、无新定时器或控件',async t=>{
 const {root,urls,timers,details,dtl}=await render(t,raw());
 assert.equal(details.length,1,'只读展示只出现一次');
 assert.equal(dtl.length,1,'WB-99 七列 gaps 段落保持不变');
 assert.deepEqual(urls,HEAD_REQUESTS,'不新增请求');
 assert.equal(timers,0,'不新增定时器');
 const block=details[0],text=block.textContent;
 for(const name of ['declaredAdmissionPressure','admissionPressure','admissionPressureBasis','adaptiveAdmission',
  'localObservation','optionalAdmission','runtimeOptionalAdmission','pausedKinds'])assert.match(text,new RegExp(name));
 for(const value of ['declared-worker-v8-old-generation-only','declared-shared-worker-admission-only',
  'process-start-optional-research-admission-only','live-process-optional-research-admission-only',
  'observed-shared-admission-limit','last-admission-observation-not-current-host-load','observed-shared-limit',
  'limited','research','learning-runtime','60000','419430400','slots-available','full'])
  assert.ok(text.includes(value),'缺少逐项回显 '+value);
 assert.match(text,/整块待核验，不补零/);
 assert.doesNotMatch(text,/已限流|已满|可派发|生产负载已认证|验收已完成/);
 assert.equal(tags(block,'table').length,1,'仅追加一张只读表');
 assert.equal(tags(block,'tr').length,9,'表头一行 + 八项回执');
 assert.equal(tags(block,'th').length,3);
 assert.equal(tags(block,'dl').length,1);
 assert.ok(tags(block,'dt').length>=4);
 for(const name of ['button','input','form','select','a'])assert.equal(tags(block,name).length,0,'不得新增可操作控件');
 let listeners=0;walk(block,n=>{listeners+=Object.keys(n.listeners).length;});assert.equal(listeners,0);
 assert.match(root.textContent,/后端原始运行回执/);
 assert.match(root.textContent,/V3 需求与原治理编号/);
 assert.match(dtl[0].textContent,/仅为原注册表缺口对照，不等于验收声明或生产注册完成/);
});

test('回执缺失或伪造时面板只显示待核验，不补零也不新增请求',async t=>{
 for(const mutate of [f=>{delete f.components.find(c=>c.id==='worker-budget').admissionPressureBasis;},
  f=>{f.components.find(c=>c.id==='worker-budget').optionalAdmission.status='made-up';},
  f=>{f.components.find(c=>c.id==='worker-budget').lanes.background.active=null;}]){
  const f=raw();mutate(f);
  const {urls,timers,details}=await render(t,f);
  assert.equal(details.length,1);
  const text=details[0].textContent;
  assert.match(text,/准入门控回执未取得或校验失败，逐项字段待核验，不能显示为零/);
  assert.doesNotMatch(text,/observed-shared-admission-limit|419430400|declared-shared-worker-admission-only/);
  assert.equal(tags(details[0],'table').length,0,'不得补造表或零行');
  assert.deepEqual(urls,HEAD_REQUESTS);assert.equal(timers,0);
 }
 const {details,urls,timers}=await render(t,R.buildSystemReadiness({now,version:'v1'}));
 assert.equal(details.length,1);
 assert.match(details[0].textContent,/准入门控回执未取得或校验失败，逐项字段待核验，不能显示为零/);
 assert.equal(tags(details[0],'table').length,0);
 assert.deepEqual(urls,HEAD_REQUESTS);assert.equal(timers,0);
});

// Check the original change against its parent and retain the live panel assertions.
const introduced=f=>execFileSync('git',['show','d763c823ec25e7cae113c70f4ec5f344372f0424:V6_BO/'+f],{cwd:repo,encoding:'utf8',maxBuffer:8*1024*1024});
test('两处生产改动剥离后与引入前版本 逐字一致，新增段不含请求/定时器/innerHTML',()=>{
 const diag=introduced('public/nova/readiness-diagnostics.mjs'),diagHead=headOf('public/nova/readiness-diagnostics.mjs');
 const dm=' // WB-100 C2: the eight worker-admission receipts',dn=' const dtl=raw.dtlDataReceiptReadiness;';
 assert.ok(diag.indexOf(dm)>0&&diag.indexOf(dn)>diag.indexOf(dm));
 assert.match(diag.slice(diag.indexOf(dm),diag.indexOf(dn)),/workerAdmission/);
 assert.equal(diag.slice(0,diag.indexOf(dm))+diag.slice(diag.indexOf(dn)),diagHead,'前端投影仅追加门控块');
 const ops=introduced('public/nova/operations.js'),opsHead=headOf('public/nova/operations.js');
 const om="   (()=>{const wa=d.resources?.workerAdmission;",on="   notice('原运行链路：在途 '";
 assert.ok(ops.indexOf(om)>0&&ops.indexOf(on)>ops.indexOf(om));
 const added=ops.slice(ops.indexOf(om),ops.indexOf(on));
 assert.match(added,/workerAdmission/);assert.match(added,/slice\(0,128\)/);
 assert.ok(sourceOf('public/nova/operations.js').includes(added.trim()),'原只读段仍在候选面板');
 for(const forbidden of ['innerHTML','setTimeout','setInterval','ctx.api','fetch(','XMLHttpRequest','<button','button('])
  assert.ok(!added.includes(forbidden),'新增段不得出现 '+forbidden);
 assert.equal(ops.slice(0,ops.indexOf(om))+ops.slice(ops.indexOf(on)),opsHead,'面板仅追加只读段');
 for(const line of ["el('details',{class:'fy-details','data-readiness-detail':'gaps'}",
  "el('details',{class:'fy-details','data-readiness-detail':'v3-requirements'}",
  "el('details',{class:'fy-details','data-readiness-detail':'dtl-receipts'}"])
  assert.ok(opsHead.includes(line)&&ops.includes(line),'既有段落文案与顺序不变：'+line);
});
