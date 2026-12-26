import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {projectReadinessDiagnostics} from '../public/nova/readiness-diagnostics.mjs';
// WB-99: dtlRerunRegistryReport().gaps must reach the original readiness
// panel row by row, with the same strict allowlist on both boundaries and
// without a second registry, a new request, a timer or an acceptance claim.
const require=createRequire(import.meta.url);
const R=require('../src/core/system-readiness');
const gap=require('../src/core/evidence-gap-ledger.js');
const view=await import('../public/nova/operations.js');
// WB-93: explicit V6_BO / repository roots derived from this file, never cwd().
const here=path.dirname(fileURLToPath(import.meta.url));
const v6=path.resolve(here,'..');
const repo=path.resolve(here,'..','..');
const sourceOf=f=>fs.readFileSync(path.join(v6,f),'utf8');
const headOf=f=>execFileSync('git',['show','9aaac7d9c96336b9d4ae50161722849fe65fa956:V6_BO/'+f],{cwd:repo,encoding:'utf8',maxBuffer:8*1024*1024});
// Reuse the frozen seven-field baseline and the fixture/raw/pick contracts of
// readiness-dtl-frontend-readout.test.mjs without importing (and re-running)
// that test module.
const sibling=fs.readFileSync(path.join(here,'readiness-dtl-frontend-readout.test.mjs'),'utf8');
const HEAD_BASELINE=JSON.parse(/const HEAD_BASELINE=JSON\.parse\(`([\s\S]*?)`\);/.exec(sibling)[1]);
const LEGACY=['components','dependencies','gaps','trace','resources','requirementMapping','localWorkflowReceipts'];
const pick=p=>Object.fromEntries(LEGACY.map(k=>[k,p[k]]));
const clone=v=>structuredClone(v);
const now=Date.now();
const raw=()=>R.buildSystemReadiness({now,version:'v1',dtlEvidence:{},dtlEvidenceStatus:'evidence-missing'});
const project=f=>projectReadinessDiagnostics(f,{now,expectedVersion:'v1'});
// Fixture shape of readiness-dtl-frontend-readout.test.mjs (2 components, full
// ledger, requirement mapping, local workflow receipts and dtl fields).
function fixture(){
 const asOf=9000,clock=10000;
 const components=[
  {id:'quotes',status:'missing-data',lastAttemptAt:100,lastSuccessAt:null},
  {id:'worker-budget',status:'normal',lastAttemptAt:null,lastSuccessAt:null,
   scope:'declared-worker-v8-old-generation-only',
   lanes:{background:{maxWorkers:2,maxOldGenerationSizeMb:768,active:1,declaredOldGenerationSizeMb:512},
    risk:{maxWorkers:1,maxOldGenerationSizeMb:128,active:0,declaredOldGenerationSizeMb:64}}}];
 const dependencies=[{id:'external',ready:false}];
 return {clock,raw:{protocol:'fayo-system-readiness-v1',schemaVersion:1,readOnly:true,canTrade:false,canNotify:false,writesAccount:false,
  version:'v1',instanceRole:'primary',asOf,components,dependencies,
  evidenceGapLedger:gap.buildEvidenceGapLedger({components,dependencies,asOf,instanceRole:'primary',replica:false}),
  runtimeTrace:{scope:'this-process-observed-stages',active:2,dropped:1,evicted:0,diagnosticIssues:{status:'observed'},timingBreakdown:{status:'not-observed'}},
  requirementMapping:R.buildSystemReadiness({now:asOf}).requirementMapping,
  localWorkflowReceipts:{schemaVersion:1,scope:'local-workflow-file-receipts-not-acceptance',observedAt:asOf,
   recordedGroups:20,matchingGroups:18,pendingGroups:2,pendingCandidateNumbers:[3,7],
   complete:false,currentTreeTested:false,productionCertified:false},
  dtlDataReceiptReadiness:R.buildSystemReadiness({now:asOf,dtlEvidence:{},dtlEvidenceStatus:'evidence-missing'}).dtlDataReceiptReadiness,
  dtlRerunConsumerRegistry:R.buildSystemReadiness({now:asOf}).dtlRerunConsumerRegistry,
  dtlEvidenceStatus:'evidence-missing'}};
}
// Fixture shape of fayo-readiness-diagnostics.test.mjs (no dtl fields at all).
function fayoFixture(){
 const components=[{id:'quotes',status:'missing-data',lastAttemptAt:100,lastSuccessAt:null}],dependencies=[{id:'external',ready:false}];
 const rows=[{scope:'component',componentId:'quotes',gapId:'component:quotes:DATA_GAP',kind:'evidence-needed',reasonCode:'DATA_GAP',nextActionCode:'MATCH_EXISTING_EVIDENCE',lastAttemptAt:100,lastSuccessAt:null,dispatchAllowed:false},{scope:'dependency',componentId:'external',gapId:'dependency:external:EXTERNAL_ACCEPTANCE_UNVERIFIED',kind:'external-acceptance',reasonCode:'EXTERNAL_ACCEPTANCE_UNVERIFIED',nextActionCode:'OBTAIN_EXTERNAL_ACCEPTANCE',lastAttemptAt:null,lastSuccessAt:null,dispatchAllowed:false}];
 return {protocol:'fayo-system-readiness-v1',schemaVersion:1,readOnly:true,canTrade:false,canNotify:false,writesAccount:false,version:'v1',instanceRole:'primary',asOf:9000,components,dependencies,evidenceGapLedger:{schemaVersion:1,scope:'existing-system-readiness-receipts',asOf:9000,instanceRole:'primary',actualDispatch:false,canTrade:false,canNotify:false,productionCertified:false,gapCount:2,componentCount:1,dependencyCount:1,observedNormal:0,externalReady:0,rows,counts:{'evidence-needed':1,'verification-needed':0,'recovery-needed':0,'configuration-required':0,'historical-only':0,conflict:0,'not-owner':0,'external-acceptance':1}}};
}
const GAP='no-original-consumer-in-repo';
const RESOLUTION='catalog owner registers consume/withdraw in code review';
const row=(patch={})=>Object.assign({key:'source-scope-receipt',conditionIds:['09.a'],owner:'DAT/C',kind:'receipt',missingActions:['consume','withdraw'],gap:GAP,resolution:RESOLUTION},patch);
const row2=()=>row({key:'fund-flow-receipt',conditionIds:['09.h','30.c'],owner:'DAT/C资金owner',missingActions:['withdraw']});
// Feed the frontend gate with a registry whose per-key rows are supplied here
// (the real in-repo registry currently has zero gaps), keeping all arithmetic
// and flags of the original report intact.
function withRows(rows){
 const f=raw(),r=f.dtlRerunConsumerRegistry;
 r.gaps=rows;r.gapCount=rows.length;r.fullyRegistered=r.totalKeys-rows.length;
 return f;
}
const REGISTRY_KEYS=['schemaVersion','scope','registryValid','totalKeys','registeredConsume','registeredWithdraw','fullyRegistered','gapCount','acceptanceClaimed','canTrade','researchOnly','gaps'];
const GAP_KEYS=['key','conditionIds','owner','kind','missingActions','gap','resolution'];
const schedulePath=require.resolve('../src/core/dtl-rerun-schedule');
const {dtlRerunRegistryReport}=require(schedulePath);
function withReport(fake,fn){
 const cached=require.cache[schedulePath],original=cached.exports.dtlRerunRegistryReport;
 cached.exports.dtlRerunRegistryReport=fake;
 try{return fn();}finally{cached.exports.dtlRerunRegistryReport=original;}
}

test('后端投影把原注册表 gaps 逐项按七键白名单放行，并保留算术与 flags',()=>{
 const source=dtlRerunRegistryReport();
 const p=withReport(()=>({...source,gaps:[row(),row2()],fullyRegistered:source.totalKeys-2,
  registeredConsume:source.totalKeys-1,registeredWithdraw:source.totalKeys-2}),()=>R.buildSystemReadiness({now:9000}).dtlRerunConsumerRegistry);
 assert.notEqual(p,null);
 assert.deepEqual(Object.keys(p),REGISTRY_KEYS);
 assert.deepEqual(p.gaps,[row(),row2()]);
 assert.deepEqual(Object.keys(p.gaps[0]),GAP_KEYS);
 assert.equal(p.gapCount,2);assert.equal(p.fullyRegistered+p.gaps.length,p.totalKeys);
 assert.equal(p.gapCount,p.gaps.length);
 assert.ok(p.registeredConsume<=p.totalKeys&&p.registeredWithdraw<=p.totalKeys);
 assert.equal(p.acceptanceClaimed,false);assert.equal(p.canTrade,false);assert.equal(p.researchOnly,true);
 assert.doesNotMatch(JSON.stringify(p),/[a-f0-9]{64}/);
 // Empty original gaps is a valid zero, not a fabricated row or acceptance.
 const empty=withReport(()=>({...source,gaps:[]}),()=>R.buildSystemReadiness({now:9000}).dtlRerunConsumerRegistry);
 assert.deepEqual(empty.gaps,[]);assert.equal(empty.gapCount,0);
});

test('后端伪造 gaps 形状、枚举、固定串或算术一律整块 fail-closed 为 null',()=>{
 const source=dtlRerunRegistryReport();
 const legal=()=>({...source,gaps:[row()],fullyRegistered:source.totalKeys-1});
 const forged=[
  ()=>({...legal(),gaps:'none'}),()=>({...legal(),gaps:[null]}),
  ()=>({...legal(),gaps:[{...row(),extra:'private'}]}),
  ()=>({...legal(),gaps:[{...row(),key:7}]}),
  ()=>({...legal(),gaps:[{...row(),key:'a'.repeat(201)}]}),
  ()=>({...legal(),gaps:[{...row(),key:'a'.repeat(64)}]}),
  ()=>({...legal(),gaps:[{...row(),conditionIds:[]}]}),
  ()=>({...legal(),gaps:[{...row(),conditionIds:[7]}]}),
  ()=>({...legal(),gaps:[{...row(),conditionIds:['09.a','09.a']}]}),
  ()=>({...legal(),gaps:[{...row(),owner:''}]}),
  ()=>({...legal(),gaps:[{...row(),kind:9}]}),
  ()=>({...legal(),gaps:[{...row(),missingActions:[]}]}),
  ()=>({...legal(),gaps:[{...row(),missingActions:['trade']}]}),
  ()=>({...legal(),gaps:[{...row(),missingActions:['consume','consume']}]}),
  ()=>({...legal(),gaps:[{...row(),missingActions:['consume','withdraw','consume']}]}),
  ()=>({...legal(),gaps:[{...row(),gap:'registered'}]}),
  ()=>({...legal(),gaps:[{...row(),resolution:'register now'}]}),
  ()=>({...legal(),gaps:[row(),row()]}),
  ()=>({...legal(),fullyRegistered:source.totalKeys}),
  ()=>({...legal(),gaps:Array.from({length:129},()=>row())}),
  ()=>({...legal(),acceptanceClaimed:true}),
  ()=>({...legal(),canTrade:true}),()=>({...legal(),researchOnly:false})
 ];
 for(let i=0;i<forged.length;i++)assert.equal(withReport(forged[i],()=>R.buildSystemReadiness({now:9000}).dtlRerunConsumerRegistry),null,'后端伪造 '+i);
});

test('前端投影逐项放行合法 gaps，且既有七类投影与 HEAD 基线逐字不变',()=>{
 const f=withRows([row(),row2()]),p=project(f);
 assert.equal(p.status,'observed');
 assert.deepEqual(Object.keys(p.dtlRerunConsumerRegistry),REGISTRY_KEYS);
 assert.deepEqual(p.dtlRerunConsumerRegistry.gaps,[row(),row2()]);
 assert.deepEqual(Object.keys(p.dtlRerunConsumerRegistry.gaps[0]),GAP_KEYS);
 assert.equal(p.dtlRerunConsumerRegistry.gapCount,2);
 assert.equal(p.dtlRerunConsumerRegistry.acceptanceClaimed,false);
 assert.equal(p.dtlRerunConsumerRegistry.canTrade,false);
 assert.equal(p.dtlRerunConsumerRegistry.researchOnly,true);
 assert.deepEqual(p.dtlRerunConsumerRegistry.gaps,project(f).dtlRerunConsumerRegistry.gaps,'纯投影可重复');
 assert.equal(JSON.stringify(f),JSON.stringify(withRows([row(),row2()])),'不修改原回执');
 const b=fixture(),q=projectReadinessDiagnostics(b.raw,{now:b.clock,expectedVersion:'v1'});
 assert.equal(q.status,'observed');assert.equal(q.ageMs,1000);
 assert.deepEqual(pick(q),HEAD_BASELINE);
 assert.equal(Object.keys(q).length,15,'顶层仅原有十五项');
 assert.ok(q.dtlRerunConsumerRegistry);assert.ok(q.dtlDataReceiptReadiness);
 assert.equal(q.dtlEvidenceStatus,'evidence-missing');
 // The original seven projections of the dtl-free fixture remain intact.
 const ff=fayoFixture(),r=projectReadinessDiagnostics(ff,{now:10000,expectedVersion:'v1'});
 assert.equal(r.status,'observed');assert.equal(r.gaps.rows.length,2);
 assert.equal(r.dtlRerunConsumerRegistry,null);assert.equal(r.dtlDataReceiptReadiness,null);
 ff.dtlRerunConsumerRegistry=row();
 assert.equal(Object.keys(projectReadinessDiagnostics(ff,{now:10000})).length,15);
});

test('前端伪造 key/枚举/去重/固定串/算术/flags 一律整块 null',()=>{
 for(const mutate of [
  r=>delete r.gaps,r=>{r.gaps='none';},r=>{r.gaps=[null];},
  r=>{r.gaps=[{...row(),extra:'private'}];},r=>{r.gaps=[{...row(),key:7}];},
  r=>{r.gaps=[{...row(),key:''}];},r=>{r.gaps=[{...row(),key:'a'.repeat(64)}];},
  r=>{r.gaps=[{...row(),conditionIds:[]}];},r=>{r.gaps=[{...row(),conditionIds:[7]}];},
  r=>{r.gaps=[{...row(),conditionIds:['09.a','09.a']}];},
  r=>{r.gaps=[{...row(),owner:9}];},r=>{r.gaps=[{...row(),kind:''}];},
  r=>{r.gaps=[{...row(),missingActions:[]}];},r=>{r.gaps=[{...row(),missingActions:['trade']}];},
  r=>{r.gaps=[{...row(),missingActions:['consume','consume']}];},
  r=>{r.gaps=[{...row(),gap:'registered'}];},r=>{r.gaps=[{...row(),resolution:'register now'}];},
  r=>{r.gaps=[row(),row()];},r=>{r.gaps=Array.from({length:129},()=>row());},
  r=>{r.gapCount=9;},r=>{r.fullyRegistered=r.totalKeys;},r=>{r.totalKeys=99;},
  r=>{r.registeredConsume=99;},r=>{r.registeredWithdraw=99;},
  r=>{r.acceptanceClaimed=true;},r=>{r.canTrade=true;},r=>{r.researchOnly=false;},
  r=>{r.registryValid=false;},r=>{r.schemaVersion=2;},r=>{r.scope='other';},
  r=>{r.token='private-value-never-copy';}]){
  const f=withRows([row()]);mutate(f.dtlRerunConsumerRegistry);
  const p=project(f);
  assert.equal(p.status,'observed');
  assert.equal(p.dtlRerunConsumerRegistry,null);
  assert.ok(p.dtlDataReceiptReadiness,'其它 dtl 门不受影响');
  assert.equal(p.dtlEvidenceStatus,'evidence-missing');
 }
 const absent=clone(raw());delete absent.dtlRerunConsumerRegistry;
 assert.equal(project(absent).dtlRerunConsumerRegistry,null);
 const hidden=withRows([row()]);hidden.dtlRerunConsumerRegistry.gaps[0].secret='private-value-never-copy';
 hidden.dtlRerunConsumerRegistry.gaps[0].key='source-scope-receipt';
 assert.equal(project(hidden).dtlRerunConsumerRegistry,null);
 assert.doesNotMatch(JSON.stringify(project(hidden)),/private-value-never-copy/);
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
const HEAD_REQUESTS=['/api/lock/status','/api/lock/phone','/api/diag','/api/settings/feishu'];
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
 return {root,calls,timers,urls:calls.map(c=>c.url),
  details:tags(root,'details').filter(n=>n.dataset.readinessDetail==='dtl-receipts')};
}

test('面板 dtl-receipts 段逐行回显 gaps 七列并带固定标注，无新增 IO 或控件',async t=>{
 const {root,urls,timers,details}=await render(t,withRows([row(),row2()]));
 assert.equal(details.length,1,'仍只有一处只读展示');
 assert.deepEqual(urls,HEAD_REQUESTS,'不新增请求');
 assert.equal(timers,0,'不新增定时器');
 const block=details[0],text=block.textContent;
 assert.match(text,/仅为原注册表缺口对照，不等于验收声明或生产注册完成/);
 assert.match(text,/不补造消费者、不生成交易或通知入口/);
 // WB-109: the dtl-receipts block now also carries the read-only
 // dtlDataReceiptReadiness.rows table; keep the WB-99 seven-column/three-row
 // gate scoped to the original gaps table and add exact totals (no loosening).
 const tables=tags(block,'table').filter(n=>n.tagName==='table');
 assert.equal(tables.length,2,'WB-99 七列 gaps 表 + WB-109 rows 只读表');
 assert.equal(tags(tables[0],'th').length,7,'WB-99 七列门逐字不变');
 assert.equal(tags(tables[0],'tr').length,3,'表头一行 + 两条缺口逐行');
 assert.equal(tags(block,'tr').length,3+18,'WB-109 追加表头一行 + 17 条逐行回执');
 for(const s of ['原注册键','原条件编号','原 owner','类别','缺失动作','缺口','处理约定',
  'source-scope-receipt','fund-flow-receipt','09.a','09.h、30.c','DAT/C','DAT/C资金owner',
  'receipt','consume、withdraw',GAP,RESOLUTION])assert.ok(text.includes(s),'缺少逐行回显 '+s);
 assert.equal(tags(block,'dl').length,1);assert.ok(tags(block,'dt').length>=9);
 assert.equal(tags(block,'th').length,7+7);
 for(const name of ['button','input','form','select','a'])assert.equal(tags(block,name).length,0,'不得新增可操作控件');
 let listeners=0;walk(block,n=>{listeners+=Object.keys(n.listeners).length;});assert.equal(listeners,0);
 assert.equal(root.textContent.includes('后端原始运行回执'),true);
 assert.doesNotMatch(text,/验收声明 true|验收已完成/);
});

test('空 gaps（gapCount=0）不补零、注册表缺失或伪造字段时显示待核验',async t=>{
 const zero=await render(t,withRows([]));
 assert.equal(zero.details.length,1);
 assert.match(zero.details[0].textContent,/原注册表缺口逐行回执为空（缺口 0）；不补造缺口行/);
 assert.equal(tags(zero.details[0],'table').length,1,'空缺口不得补造行或表；仅 WB-109 rows 只读表');
 assert.doesNotMatch(zero.details[0].textContent,/原注册键|处理约定/,'空缺口仍无七列 gaps 表');
 assert.equal(project(withRows([])).dtlRerunConsumerRegistry.gapCount,0);
 assert.deepEqual(project(withRows([])).dtlRerunConsumerRegistry.gaps,[]);
 for(const mutate of [r=>{delete r.dtlRerunConsumerRegistry;},r=>{r.dtlRerunConsumerRegistry.gaps=[{...row(),gap:'registered'}];},
  r=>{r.dtlRerunConsumerRegistry.gaps=[{...row(),missingActions:['trade']}];},r=>{r.dtlRerunConsumerRegistry.gapCount=9;},
  r=>{r.dtlRerunConsumerRegistry.acceptanceClaimed=true;}]){
  const f=withRows([]);mutate(f);
  const {urls,timers,details}=await render(t,f);
  assert.equal(details.length,1);
  const text=details[0].textContent;
  assert.match(text,/原注册表缺口逐行回执未取得或校验失败，逐项字段待核验/);
  assert.match(text,/待核验/);
  assert.equal(tags(details[0],'table').length,1,'仅 WB-109 rows 只读表；伪造注册表不得补造 gaps 表');
  assert.doesNotMatch(text,/原注册键|处理约定/);
  assert.deepEqual(urls,HEAD_REQUESTS);assert.equal(timers,0);
 }
});

// Check the original change against its parent and retain the live panel assertions.
const introduced=f=>execFileSync('git',['show','a3af265207b241b4c900327a635f339c1d64d6e2:V6_BO/'+f],{cwd:repo,encoding:'utf8',maxBuffer:8*1024*1024});
test('三处生产改动剥离后与引入前版本 逐字一致，新增段落不含请求/定时器/innerHTML',()=>{
 const core=introduced('src/core/system-readiness.js'),coreHead=headOf('src/core/system-readiness.js');
 const cm='// DTL rerun consumer-registration completeness rides on the same in-repo';
 const cn='const PROTOCOL=';
 const inserted=core.slice(core.indexOf('\n// WB-99:'),core.indexOf(cm));
 assert.match(inserted,/projectDtlRerunGapRows/);
 assert.equal(core.slice(0,core.indexOf('// WB-99:')),coreHead.slice(0,coreHead.indexOf(cm)),'核心文件前缀逐字一致');
 assert.equal(core.slice(core.indexOf(cn)),coreHead.slice(coreHead.indexOf(cn)),'核心文件后缀逐字一致');
 const HEAD_COND=`   fullyRegistered>registeredConsume||fullyRegistered>registeredWithdraw||
   !gaps.every(g=>g&&typeof g==='object'&&!Array.isArray(g)&&
    typeof g.key==='string'&&Array.isArray(g.missingActions)&&
    g.missingActions.length>0&&
    g.missingActions.every(action=>action==='consume'||action==='withdraw')))`;
 const block=core.slice(core.indexOf(cm),core.indexOf(cn))
  .replace(' const gapRows=Array.isArray(gaps)?projectDtlRerunGapRows(gaps):null;\n','')
  .replace('   fullyRegistered>registeredConsume||fullyRegistered>registeredWithdraw||!gapRows)',HEAD_COND)
  .replace('  researchOnly:true,gaps:gapRows};','  researchOnly:true};');
 assert.equal(block,coreHead.slice(coreHead.indexOf(cm),coreHead.indexOf(cn)),'核心函数仅三处精确改动');

 const diag=introduced('public/nova/readiness-diagnostics.mjs'),diagHead=headOf('public/nova/readiness-diagnostics.mjs');
 const dm=' // DTL read-only receipts:',dn=' const dtl=raw.dtlDataReceiptReadiness;';
 const diagBlock=diag.slice(diag.indexOf(dm),diag.indexOf(dn)),headDiagBlock=diagHead.slice(diagHead.indexOf(dm),diagHead.indexOf(dn));
 assert.match(diagBlock,/regGapRows/);assert.doesNotMatch(headDiagBlock,/regGapRows/);
 assert.equal(diag.slice(0,diag.indexOf(dm))+headDiagBlock+diag.slice(diag.indexOf(dn)),diagHead,'前端投影仅替换注册表块');

 const ops=introduced('public/nova/operations.js'),opsHead=headOf('public/nova/operations.js');
 const om=`    notice('仅为原注册表缺口对照`,on=`   notice('原运行链路：`;
 const added=ops.slice(ops.indexOf(om),ops.indexOf(on));
 assert.match(added,/table\(\[\['原注册键'/);assert.match(added,/不补造消费者、不生成交易或通知入口/);
 assert.ok(sourceOf('public/nova/operations.js').includes(added.trim().replace("不能显示为零。')),","不能显示为零。'),")),'原只读段仍在候选面板');
 for(const forbidden of ['innerHTML','setTimeout','setInterval','ctx.api','fetch(','XMLHttpRequest','<button','button('])
  assert.ok(!added.includes(forbidden),'新增段不得出现 '+forbidden);
 const restored=(ops.slice(0,ops.indexOf(om))+ops.slice(ops.indexOf(on)))
  .replace("'DTL 消费者注册表未取得或校验失败，注册缺口不显示为零。'),\n",
   "'DTL 消费者注册表未取得或校验失败，注册缺口不显示为零。')),\n");
 assert.equal(restored,opsHead,'面板除新增段与一处括号还原外全文逐字一致');
 for(const line of ["el('details',{class:'fy-details','data-readiness-detail':'gaps'}",
  "el('details',{class:'fy-details','data-readiness-detail':'v3-requirements'}",
  "el('details',{class:'fy-details','data-readiness-detail':'dtl-receipts'}"])
  assert.ok(opsHead.includes(line)&&ops.includes(line),'既有段落文案与顺序不变：'+line);
});
