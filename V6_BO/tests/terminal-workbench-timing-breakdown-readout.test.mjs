import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
// Resolve the V6_BO root from this file only; process.cwd() is never used.
const ROOT=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const require=createRequire(import.meta.url);
const {createRuntimeTrace}=require('../src/core/runtime-trace');
const {buildSystemReadiness}=require('../src/core/system-readiness');
const {diagnosticImplementationManifest}=require('../src/core/evolution-diagnostic-version');
const {install}=require('./helpers/fayo-traced-scheduler-fixture.js');
const workbenchSource=fs.readFileSync(path.join(ROOT,'public/nova/terminal-workbench.js'),'utf8');
const serverSource=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
const clientSource=fs.readFileSync(path.join(ROOT,'public/nova/client.js'),'utf8');
const appSource=fs.readFileSync(path.join(ROOT,'public/nova/app.js'),'utf8');
const readinessSource=fs.readFileSync(path.join(ROOT,'src/core/system-readiness.js'),'utf8');
const traceSource=fs.readFileSync(path.join(ROOT,'src/core/runtime-trace.js'),'utf8');
const api=import('../public/nova/terminal-workbench.js');

// DOM harness reused verbatim from tests/terminal-workbench-market-publication-readout.test.mjs:20-57
// (originally tests/v6-terminal-workbench.test.js), with the timing/issue locators added.
class El{
 constructor(tag){
  this.tag=tag;this.children=[];this.listeners={};this.value='';this.hidden=false;this.disabled=false;this.dataset={};this.className='';
  this.classList={
   add:(...tokens)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...tokens])].join(' ');},
   remove:(...tokens)=>{this.className=this.className.split(/\s+/).filter(token=>token&&!tokens.includes(token)).join(' ');},
   contains:token=>this.className.split(/\s+/).includes(token)
  };
 }
 append(...items){for(const item of items){item?.remove?.();if(item&&typeof item==='object')item.parentNode=this;this.children.push(item);}}
 remove(){if(this.parentNode){const p=this.parentNode;p.children=p.children.filter(item=>item!==this);this.parentNode=null;}}
 insertBefore(item,before){if(item===before)return;item.remove?.();const i=this.children.indexOf(before);this.children.splice(i<0?this.children.length:i,0,item);item.parentNode=this;}
 replaceChildren(...items){for(const item of this.children)if(item&&typeof item==='object')item.parentNode=null;this.children=[];this.append(...items);}
 addEventListener(name,handler){this.listeners[name]=handler;}
 dispatchEvent(event){this.listeners[event.type]?.(event);return true;}
 setAttribute(key,value){this[key]=value;}
 get childElementCount(){return this.children.filter(x=>x.tag!=='text').length;}
 get firstElementChild(){return this.children.find(x=>x.tag!=='text');}
 querySelectorAll(selector){
  const all=this.children.flatMap(child=>[child,...(child.querySelectorAll?.('*')||[])]);
  return selector==='*'?all:all.filter(child=>selector.startsWith('.')?child.classList?.contains(selector.slice(1)):selector==='details'?child.tag==='details':selector==='details[open]'&&child.tag==='details'&&child.open);
 }
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 contains(){return false;}
}
function dom(){
 globalThis.Node=El;
 globalThis.window=new EventTarget();
 globalThis.document=Object.assign(new EventTarget(),{createElement:tag=>new El(tag),createElementNS:(_ns,tag)=>new El(tag),
  createTextNode:content=>Object.assign(new El('text'),{textContent:content})});
}
const textOf=el=>[el?.textContent||'',...(el?.children||[]).map(textOf)].join(' ');
const locate=(el,predicate)=>predicate(el)?el:(el.children||[]).map(child=>locate(child,predicate)).find(Boolean);
const walk=(el,fn)=>{if(!el||typeof el!=='object')return;fn(el);(el.children||[]).forEach(child=>walk(child,fn));};
const tags=(el,tag)=>{const out=[];walk(el,node=>{if(node.tag===tag)out.push(node);});return out;};
const detailsOf=view=>locate(view,el=>el.tag==='details'&&el['data-system-readiness']==='');
const publicationList=el=>locate(el,node=>node['data-system-market-publication']==='');
const scheduleList=el=>locate(el,node=>node['data-system-schedule-trace']==='');
const timingList=el=>locate(el,node=>node['data-system-timing-breakdown']==='');
const issueList=el=>locate(el,node=>node['data-system-diagnostic-issues']==='');
const timingHeading=el=>locate(el,node=>node.tag==='h6'&&textOf(node).includes('原始链路计时拆分'));
const heads=el=>{const out=[];walk(el,node=>{if(node.tag==='h4')out.push(textOf(node).trim());});return out;};
const BASELINE_REQUESTS=['/api/research/evolution'];
const BASELINE_TIMERS=1;
const HEADS=['八组运行回执自检 · 待核验','实际运行链路','原调度回调回执 · not-configured'];
const NOTES=['不构成交易或通知依据','不等于端到端／真实重排延迟或外部行情变化认证、不构成交易或通知依据',
 '仅声明的原有调度回调回执，不等于业务成功或生产健康认证'];
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
// Frozen sha256 of the four name-list source files at HEAD (verified with git show HEAD:).
const LIST_HASHES={
 'src/core/factor-candidate-prereg.js':'841fcb6b2ed8521f5385b005ebc810330b8ae0b41e1a15312b73dc369c9a1b9e',
 'src/core/evolution-diagnostic-version.js':'f0fcbb6ad4c7f0678f4361e9dbab0380122cc6a73ebdff19ae78cae719e366b9',
 'src/core/research-workspace.js':'b1d1ee4f2adf73acd1fd84dbee71316fda13e8acdbe774669ac98999439036f8',
 'src/core/signal-rule-manifest.js':'f6810f0c1d064ad24f0b225dd3a38a80e8d61ae7eac92f47723b0a8dccf42c44'
};
const now=Date.parse('2026-11-25T10:00:00+08:00');
const clone=value=>structuredClone(value);
const readiness=ready=>({trading:false,dashboard:{indices:[]},review:null,sectors:[],systemReadiness:ready});

// H05 (tests/runtime-trace.test.js:130-160) and H11 (tests/system-readiness.test.js:137-149):
// separate elapsed spans from sums of synchronous calls, plus the H05 market-to-
// publication sibling spans used by tests/terminal-workbench-market-publication-readout.test.mjs:70-75.
function baseTrace({issues=false}={}){
 let at=now-1000;
 const t=createRuntimeTrace({clock:()=>at,monotonic:()=>at});
 t.sync('task.pool',()=>{t.sync('market.universe',()=>{at+=3;});at+=5;t.sync('candidate.publish',()=>{at+=7;});});
 t.sync('factor.evaluate',()=>{at+=2;});
 const b=t.batch('factor.evaluate');b.run(()=>{at+=4;});b.run(()=>{at+=6;});b.end();
 if(issues)t.sync('task.tick',span=>span.mark('skipped','ALREADY_RUNNING'));
 return t.summary();
}
const readyOf=(trace=baseTrace())=>buildSystemReadiness({now,trace});
function observedReady(){return readyOf(baseTrace({issues:true}));}

async function render(t,ready){
 const saved={Node:globalThis.Node,document:globalThis.document,window:globalThis.window,
  setTimeout:globalThis.setTimeout,setInterval:globalThis.setInterval};
 let timers=0;
 globalThis.setTimeout=(...args)=>{timers++;return saved.setTimeout(...args);};
 globalThis.setInterval=(...args)=>{timers++;return saved.setInterval(...args);};
 t.after(()=>Object.assign(globalThis,saved));
 dom();
 const controller=new AbortController(),calls=[],listeners=[];
 const ctx={canEdit:true,state:readiness(ready),role:'edit',signal:controller.signal,calls,listeners,
  api:async(p,options)=>{calls.push({path:p,options});return {items:[],note:'当前服务未返回可用候选'};},
  readPool:(_key,loader)=>loader(),refresh:async()=>{},navigate:()=>{},selectStock:()=>{},notify:()=>{},
  onState:cb=>listeners.push(cb),controller};
 const {renderTerminalOverview}=await api;
 const view=renderTerminalOverview(ctx),panel=detailsOf(view);
 assert.ok(panel,'readiness panel must be rendered');
 return {ctx,view,panel,text:()=>textOf(panel),calls,timers:()=>timers};
}

test('真实消费链与合法 observed 正例：逐行计时拆分及问题分组只读展示，不认证、不新增 IO',async t=>{
 // /api/system/readiness -> client/app -> ctx.state.systemReadiness -> paintReadiness.
 assert.match(serverSource,/if \(p === '\/api\/system\/readiness'\)/);
 assert.match(serverSource,/const report=systemReadinessFor\(\)/);
 assert.match(clientSource,/systemReadiness/);
 assert.match(appSource,/systemReadiness/);
 assert.match(readinessSource,/const timingBreakdown=projectTimingBreakdown\(trace,hooks\)/);
 assert.match(readinessSource,/diagnosticIssues:projectRuntimeIssues\(trace,now,hooks\)/);
 assert.match(traceSource,/const timingBreakdown=\[\.\.\.byHook\]/);
 assert.match(workbenchSource,/const result=ctx\.state\?\.systemReadiness;/);
 // Production tracedInterval registration keeps the same readiness receipt's
 // WB-97 schedule chain on the panel (tests/helpers/fayo-traced-scheduler-fixture.js).
 let wrapped;
 const host=vm.createContext({setInterval:fn=>{wrapped=fn;return {unref(){}};}});
 const verify=install(host,serverSource,'market-tick',5000);
 vm.runInContext("tracedInterval('market-tick',()=>42,5000)",host);
 assert.equal(typeof wrapped,'function','production tracedInterval must register the wrapper');
 wrapped();verify();
 const sched=host._scheduleTrace.report(),trace=baseTrace({issues:true});
 const ready=buildSystemReadiness({now:sched.observedAt,trace,schedules:sched});
 const rt=ready.runtimeTrace,tb=rt.timingBreakdown,di=rt.diagnosticIssues;
 assert.equal(tb.status,'observed');assert.equal(tb.hooks.length,rt.hooks.length);
 assert.equal(tb.endToEndCertified,false);assert.equal(tb.receiverDeliveryCertified,false);
 assert.deepEqual(tb.hooks.find(x=>x.stage==='factor.evaluate').elapsedSpan,{samples:1,timedSamples:1,p50Ms:2,p95Ms:2});
 assert.deepEqual(tb.hooks.find(x=>x.stage==='factor.evaluate').sumOfActualCalls,{samples:1,timedSamples:1,p50Ms:10,p95Ms:10});
 assert.equal(rt.hooks.reduce((n,h)=>n+h.samples,0),trace.observedSpanCount);
 assert.equal(di.status,'observed');assert.equal(di.groups.length,1);
 assert.equal(di.groups[0].reasonCode,'ALREADY_RUNNING');
 const {panel,text,calls,timers}=await render(t,ready);
 const heading=timingHeading(panel),list=timingList(panel),groups=issueList(panel);
 assert.ok(heading,'新只读段必须出现在原终端就绪面板');
 assert.match(textOf(heading),/原始链路计时拆分 · observed/);
 assert.ok(list,'合法回执必须逐行展示计时人群');
 assert.equal(tags(list,'li').length,5,'只展示有观察的五个阶段，不补零行');
 assert.ok(groups,'合法回执必须只读展示问题分组');
 assert.equal(tags(groups,'li').length,1);
 assert.match(textOf(list),/阶段跨度/);
 assert.match(textOf(list),/样本 1；计时样本 1；P50 2 ms；P95 2 ms/);
 assert.match(textOf(list),/同批实际调用合计 样本 1；计时样本 1；P50 10 ms；P95 10 ms/);
 assert.match(textOf(groups),/盘中巡检 · skipped · ALREADY_RUNNING/);
 assert.match(textOf(groups),/观察 1；时点未知 0；严重度 info/);
 assert.match(textOf(groups),/原并发保护已触发；核对运行任务，不强制重启/);
 for(const note of NOTES)assert.match(text(),new RegExp(note));
 assert.match(text(),/仅本进程有界的原始链路计时人群/);
 assert.match(text(),/问题分组只按同阶段、同结果、同原因码/);
 assert.match(text(),/原行情到候选发布回执 · observed/);
 assert.match(text(),/原调度回调回执 · callbacks-observed/);
 assert.doesNotMatch(text(),/已认证|可交易|可通知|端到端延迟已认证|根因已查明/);
 assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS,'no new request for the timing readout');
 assert.equal(timers(),BASELINE_TIMERS,'no new timer for the timing readout');
 assert.deepEqual(tags(panel,'button'),[]);
 assert.equal(tags(panel,'input').length,0);
 assert.equal(tags(panel,'form').length,0);
 let listeners=0;walk(panel,node=>{listeners+=Object.keys(node.listeners||{}).length;});
 assert.equal(listeners,0,'timing nodes are inert');
 assert.equal(tags(panel,'h6').length,1);
});

test('三态逐态回显：not-observed / invalid-evidence 不补造 hooks 行，observed 才逐行展示',async t=>{
 const positive=observedReady();
 const missing=clone(positive);delete missing.runtimeTrace.timingBreakdown;
 const invalid=clone(positive);
 invalid.runtimeTrace.timingBreakdown={scope:'bounded-original-trace-timing',status:'invalid-evidence',
  hooks:[],endToEndCertified:false,receiverDeliveryCertified:false};
 invalid.runtimeTrace.diagnosticIssues.status='not-observed';
 invalid.runtimeTrace.diagnosticIssues.groups=[];
 const notObserved=clone(positive);
 notObserved.runtimeTrace.timingBreakdown={scope:'bounded-original-trace-timing',status:'not-observed',
  hooks:[],endToEndCertified:false,receiverDeliveryCertified:false};
 notObserved.runtimeTrace.diagnosticIssues.status='not-observed';
 notObserved.runtimeTrace.diagnosticIssues.groups=[];
 const cases=[['positive',positive,'observed'],['backend not-observed',missing,'未知'],
  ['shaped not-observed',notObserved,'not-observed'],['shaped invalid-evidence',invalid,'invalid-evidence']];
 for(const [label,ready,expected] of cases){
  const {panel,text,calls,timers}=await render(t,ready);
  assert.ok(timingHeading(panel),label);
  if(expected==='observed'){
   assert.match(textOf(timingHeading(panel)),/· observed/,label);
   assert.ok(timingList(panel),label);
  }else if(expected==='未知'){
   assert.match(textOf(timingHeading(panel)),/原始链路计时拆分与问题分组/,label);
   assert.match(text(),/未知 · 可核原因：/,label);
  }else{
   assert.match(textOf(timingHeading(panel)),new RegExp('· '+expected),label);
   assert.equal(timingList(panel),undefined,label+' 不得补造逐阶段行');
   assert.equal(issueList(panel),undefined,label+' 不得补造问题分组行');
   assert.doesNotMatch(textOf(panel),/同批实际调用合计|盘中巡检 · skipped/,label);
  }
  assert.doesNotMatch(text(),/已认证|可交易|可通知/,label);
  for(const note of NOTES)assert.match(text(),new RegExp(note),label);
  assert.deepEqual(heads(panel),HEADS,label+' 既有 h4 顺序不变');
  assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS,label);
  assert.equal(timers(),BASELINE_TIMERS,label);
 }
});

test('严格门逐项复刻 projectTimingBreakdown / projectRuntimeIssues 口径：任一不符整段未知',async t=>{
 const base=observedReady();
 const tb=r=>r.runtimeTrace.timingBreakdown,di=r=>r.runtimeTrace.diagnosticIssues,
  hook=(r,stage)=>r.runtimeTrace.hooks.find(x=>x.stage===stage),
  row=(r,stage)=>tb(r).hooks.find(x=>x.stage===stage);
 const cases=[
  ['计时回执缺失',r=>{delete r.runtimeTrace.timingBreakdown;}],
  ['计时回执为 null',r=>{r.runtimeTrace.timingBreakdown=null;}],
  ['计时回执为数组',r=>{r.runtimeTrace.timingBreakdown=[];}],
  ['计时 scope 伪造',r=>{tb(r).scope='bounded-end-to-end-latency';}],
  ['计时状态枚举伪造',r=>{tb(r).status='end-to-end-certified';}],
  ['计时顶层多余键',r=>{tb(r).token='private-value-never-copy';}],
  ['计时顶层缺键',r=>{delete tb(r).receiverDeliveryCertified;}],
  ['endToEndCertified',r=>{tb(r).endToEndCertified=true;}],
  ['receiverDeliveryCertified',r=>{tb(r).receiverDeliveryCertified=true;}],
  ['计时 hooks 非数组',r=>{tb(r).hooks={};}],
  ['计时 hooks 越界',r=>{tb(r).hooks=Array.from({length:1025},()=>structuredClone(row(r,'task.tick')));}],
  ['计时 hooks 少一行',r=>{tb(r).hooks.pop();}],
  ['计时 hooks 多一行',r=>{tb(r).hooks.push(clone(row(r,'task.tick')));}],
  ['计时行多余键',r=>{row(r,'task.tick').extra=1;}],
  ['计时行缺键',r=>{delete row(r,'task.tick').sumOfActualCalls;}],
  ['计时行 stage 非字符串',r=>{row(r,'task.tick').stage=7;}],
  ['计时行 stage 不在链路',r=>{row(r,'task.tick').stage='unknown.stage';}],
  ['计时行重复 stage',r=>{row(r,'candidate.publish').stage='task.tick';}],
  ['elapsedSpan 多余键',r=>{row(r,'factor.evaluate').elapsedSpan.extra=1;}],
  ['elapsedSpan 缺键',r=>{delete row(r,'factor.evaluate').elapsedSpan.p95Ms;}],
  ['elapsedSpan.samples 矛盾',r=>{row(r,'factor.evaluate').elapsedSpan.samples=2;}],
  ['sumOfActualCalls.samples 矛盾',r=>{row(r,'task.pool').sumOfActualCalls.samples=1;}],
  ['timedSamples 之和矛盾',r=>{row(r,'factor.evaluate').sumOfActualCalls.timedSamples=0;
   row(r,'factor.evaluate').sumOfActualCalls.p50Ms=null;row(r,'factor.evaluate').sumOfActualCalls.p95Ms=null;}],
  ['timedSamples>samples',r=>{row(r,'task.pool').elapsedSpan.timedSamples=2;}],
  ['samples 非整数',r=>{row(r,'task.pool').elapsedSpan.samples=1.5;}],
  ['samples 越界',r=>{row(r,'task.pool').elapsedSpan.samples=1025;}],
  ['p50>p95',r=>{row(r,'task.pool').elapsedSpan.p50Ms=16;}],
  ['p50 为负',r=>{row(r,'task.pool').elapsedSpan.p50Ms=-1;}],
  ['p50 为 Infinity',r=>{row(r,'task.pool').elapsedSpan.p50Ms=Infinity;}],
  ['p50 为 null 但有计时样本',r=>{row(r,'task.pool').elapsedSpan.p50Ms=null;}],
  ['p95 为 null 但有计时样本',r=>{row(r,'task.pool').elapsedSpan.p95Ms=null;}],
  ['零计时样本夹带百分位',r=>{row(r,'task.pool').sumOfActualCalls.timedSamples=1;
   row(r,'task.pool').sumOfActualCalls.p50Ms=0;row(r,'task.pool').sumOfActualCalls.p95Ms=0;}],
  ['零计时样本却写 0',r=>{row(r,'task.pool').sumOfActualCalls.p50Ms=0;}],
  ['trace.scope 伪造',r=>{r.runtimeTrace.scope='global-end-to-end';}],
  ['trace.hooks 缺一阶段',r=>{r.runtimeTrace.hooks=r.runtimeTrace.hooks.filter(x=>x.stage!=='task.tick');}],
  ['trace.hooks 阶段伪造',r=>{hook(r,'task.tick').stage='bogus.stage';}],
  ['hook 算术矛盾',r=>{hook(r,'factor.evaluate').completed=3;}],
  ['hook 计数非整数',r=>{hook(r,'task.tick').skipped=1.5;}],
  ['hook 状态伪造',r=>{hook(r,'task.tick').status='unverified';}],
  ['hook timedSamples 越界',r=>{hook(r,'task.tick').timedSamples=2;}],
  ['observedSpanCount 对账不符',r=>{r.runtimeTrace.observedSpanCount=9;}],
  ['observedSpanCount 补零',r=>{r.runtimeTrace.observedSpanCount=0;}],
  ['不可用状态夹带补零行',r=>{tb(r).status='not-observed';}],
  ['不可用状态写 invalid-evidence 且带行',r=>{tb(r).status='invalid-evidence';}],
  ['问题回执缺失',r=>{delete r.runtimeTrace.diagnosticIssues;}],
  ['问题回执为数组',r=>{r.runtimeTrace.diagnosticIssues=[];}],
  ['问题 scope 伪造',r=>{di(r).scope='root-cause-correlation';}],
  ['问题 grouping 伪造',r=>{di(r).grouping='cross-stage-correlation';}],
  ['问题顶层多余键',r=>{di(r).token='private-value-never-copy';}],
  ['问题顶层缺键',r=>{delete di(r).grouping;}],
  ['问题状态枚举伪造',r=>{di(r).status='root-cause-certified';}],
  ['rootCauseCertified',r=>{di(r).rootCauseCertified=true;}],
  ['currentFaultCertified',r=>{di(r).currentFaultCertified=true;}],
  ['recoveryAuthorized',r=>{di(r).recoveryAuthorized=true;}],
  ['deliveryCertified',r=>{di(r).deliveryCertified=true;}],
  ['canTrade',r=>{di(r).canTrade=true;}],
  ['canNotify',r=>{di(r).canNotify=true;}],
  ['问题 groups 非数组',r=>{di(r).groups={};}],
  ['问题 groups 越界',r=>{di(r).groups=Array.from({length:1025},()=>clone(di(r).groups[0]));}],
  ['问题行多余键',r=>{di(r).groups[0].extra=1;}],
  ['问题行缺键',r=>{delete di(r).groups[0].rootCauseStatus;}],
  ['问题原因码未注册',r=>{di(r).groups[0].reasonCode='PRIVATE_TOKEN';}],
  ['问题结果枚举伪造',r=>{di(r).groups[0].outcome='delivered';}],
  ['问题阶段不在链路',r=>{di(r).groups[0].stage='unknown.stage';di(r).groups[0].affectedStage='unknown.stage';}],
  ['问题观察数写 0',r=>{di(r).groups[0].observations=0;}],
  ['问题观察数越界',r=>{di(r).groups[0].observations=2;}],
  ['问题观察数非整数',r=>{di(r).groups[0].observations=1.5;}],
  ['unknownTimeCount 越界',r=>{di(r).groups[0].unknownTimeCount=2;}],
  ['时点未知非零却无时点',r=>{di(r).groups[0].unknownTimeCount=1;}],
  ['firstObservedAt 为 null',r=>{di(r).groups[0].firstObservedAt=null;}],
  ['first>last',r=>{di(r).groups[0].firstObservedAt=di(r).groups[0].lastObservedAt+1;}],
  ['last 超前 asOf',r=>{di(r).groups[0].lastObservedAt=r.asOf+1;}],
  ['severity 伪造',r=>{di(r).groups[0].severity='critical';}],
  ['nextAction 伪造',r=>{di(r).groups[0].nextAction='自动恢复并重试';}],
  ['affectedStage 不符',r=>{di(r).groups[0].affectedStage='factor.evaluate';}],
  ['rootCauseStatus 伪造',r=>{di(r).groups[0].rootCauseStatus='verified';}],
  ['问题分组重复',r=>{di(r).groups.push(clone(di(r).groups[0]));}],
  ['问题汇总状态与分组不符',r=>{di(r).status='not-observed';}],
  ['asOf 时点不可核验',r=>{r.asOf=0;}]
 ];
 for(const [label,mutate] of cases){
  const ready=clone(base);mutate(ready);
  const {panel,text,calls,timers}=await render(t,ready);
  assert.match(textOf(timingHeading(panel)||{}),/原始链路计时拆分与问题分组/,label);
  assert.match(text(),/未知 · 可核原因：/,label);
  assert.doesNotMatch(text(),/原始链路计时拆分 · observed/,label);
  assert.equal(timingList(panel),undefined,label+' 不得补造逐阶段行');
  assert.equal(issueList(panel),undefined,label+' 不得补造问题分组行');
  assert.doesNotMatch(text(),/同批实际调用合计|盘中巡检 · skipped · ALREADY_RUNNING/,label);
  assert.doesNotMatch(text(),/private-value-never-copy|PRIVATE_TOKEN|已认证|可交易|可通知|端到端耗时认证|送达证明/,label);
  for(const note of NOTES)assert.match(text(),new RegExp(note),label);
  // Faking runtimeTrace.scope also empties the pre-existing hooks whitelist
  // (HEAD behaviour), so the legacy h4 headings are checked as a subset there.
  if(label==='trace.scope 伪造')assert.deepEqual(heads(panel),[HEADS[0],HEADS[2]],label);
  else assert.deepEqual(heads(panel),HEADS,label+' 既有 h4 顺序不变');
  assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS,label+' 不新增请求');
  assert.equal(timers(),BASELINE_TIMERS,label+' 不新增定时器');
  assert.equal(tags(panel,'button').length,0,label);
 }
 assert.equal(cases.length,79);
});

test('stamp 去重键未改；既有文案、渲染顺序、publicationGate 与 scheduleGate 不变',async t=>{
 assert.match(workbenchSource,/trace\?\.active,trace\?\.dropped,trace\?\.evicted,schedule\]/);
 assert.match(workbenchSource,/schedule\]\)\+JSON\.stringify\(publication\)/);
 assert.match(workbenchSource,/const schedule=result\?\.scheduleTrace,publication=result\?\.runtimeTrace\?\.marketPublicationTiming;/);
 assert.match(workbenchSource,/if\(ctx\.canEdit===true\)\{/);
 assert.match(workbenchSource,/\.\.\.timingDetailBlock,\.\.\.publicationBlock,\.\.\.scheduleBlock\)/);
 assert.match(workbenchSource,/\.\.\.publicationBlock,\.\.\.scheduleBlock\)/);
 assert.match(workbenchSource,/\.\.\.scheduleBlock\)/);
 assert.match(workbenchSource,/const publicationGate=\(raw,shownHooks\)=>\{/);
 assert.match(workbenchSource,/const scheduleGate=\(raw,now\)=>\{/);
 assert.match(workbenchSource,/'data-system-market-publication':true/);
 assert.match(workbenchSource,/'data-system-schedule-trace':true/);
 const ready=observedReady();
 const {ctx,panel,view,text,calls,timers}=await render(t,ready);
 assert.match(textOf(view),/系统运行就绪度/);
 assert.match(text(),/八组运行回执自检 · 待核验/);
 assert.match(text(),/实际运行链路/);
 assert.match(text(),/本项运行回执不等于数据授权、策略有效或交易许可。/);
 assert.match(text(),/仅当前进程及已收到关联回执的工作线程阶段/);
 assert.match(text(),/仅本进程保留的原始池采集到候选发布同批跨度/);
 assert.match(text(),/仅声明的原有调度回调回执/);
 assert.deepEqual(heads(panel),HEADS);
 const order=[];
 walk(panel,node=>{if(node.tag==='h4'||node.tag==='h5')order.push(node.tag+':'+textOf(node).trim());});
 assert.deepEqual(order,['h4:八组运行回执自检 · 待核验','h4:实际运行链路',
  'h5:原行情到候选发布回执 · observed','h4:原调度回调回执 · not-configured']);
 assert.ok(publicationList(panel),'WB-100 publicationGate 仍放行同一回执');
 assert.equal(scheduleList(panel),undefined,'WB-97 scheduleGate 仍按 not-configured 不列行');
 const before=text(),children=panel.children.length;
 for(const cb of ctx.listeners)cb();
 assert.equal(text(),before,'unchanged dedupe stamp must not repaint');
 assert.equal(panel.children.length,children);
 const next=clone(ready);next.runtimeTrace.marketPublicationTiming.p50Ms=13;
 ctx.state.systemReadiness=next;
 for(const cb of ctx.listeners)cb();
 assert.match(text(),/未知 · 可核原因：/);
 assert.equal(publicationList(panel),undefined);
 assert.ok(timingList(panel),'同一回执的计时明细仍随 stamp 刷新正常回显');
 assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS);
 assert.equal(timers(),BASELINE_TIMERS);
 ctx.controller.abort();
});

test('纯投影源码门：新增段无请求、定时器、控件、副作用，且严格形状常量齐备',()=>{
 const start=workbenchSource.indexOf("    const timingScope='bounded-original-trace-timing'");
 const end=workbenchSource.indexOf('    updateReadout(readinessBody',start);
 assert.ok(start>0&&end>start);
 const added=workbenchSource.slice(start,end);
 assert.ok(added.length>5000);
 assert.doesNotMatch(added,/fetch\(|XMLHttpRequest|WebSocket|EventSource|setTimeout|setInterval|innerHTML|button\(|new Request|import\s|require\(|Date\.now|ctx\.api|ctx\.navigate|ctx\.notify/);
 assert.doesNotMatch(added,/已认证|可交易|可通知|端到端延迟已认证/);
 assert.doesNotMatch(workbenchSource,/innerHTML\s*=|\bfetch\s*\(|new EventSource|setInterval\s*\(/);
 assert.match(added,/const timingDetailGate=\(raw,shownHooks,shownTrace\)=>\{/);
 assert.match(added,/const issueGroupsGate=\(issues,source,samples,asOf\)=>\{/);
 assert.match(added,/const timingDetailBlock=issueView\.reason\?/);
 assert.match(added,/'data-system-timing-breakdown':true/);
 assert.match(added,/'data-system-diagnostic-issues':true/);
 assert.match(added,/'bounded-original-trace-timing'/);
 assert.match(added,/'bounded-original-trace-observations'/);
 assert.match(added,/'same-stage-outcome-and-code-only'/);
 assert.match(added,/timingRowKeys=\['stage','elapsedSpan','sumOfActualCalls'\]/);
 assert.match(added,/timingOutcomes=\['completed','failed','blocked','unknown','skipped'\]/);
 assert.match(added,/row\.elapsedSpan\.samples\+row\.sumOfActualCalls\.samples!==hook\.samples/);
 assert.match(added,/row\.elapsedSpan\.timedSamples\+row\.sumOfActualCalls\.timedSamples!==hook\.timedSamples/);
 assert.match(added,/Object\.hasOwn\(shownTrace,'observedSpanCount'\)&&shownTrace\.observedSpanCount!==samples/);
 assert.match(added,/issueFlags\.some\(k=>issues\[k\]!==false\)/);
 assert.match(added,/未知 · 可核原因：/);
 assert.match(added,/不构成交易或通知依据/);
});

test('诊断实现指纹 456 文件与四份名单冻结',()=>{
 const manifest=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,FINGERPRINT);
 }
 assert.match(manifest.fingerprint,/^[a-f0-9]{64}$/);
 assert.equal(manifest.files.some(f=>f.path==='public/nova/terminal-workbench.js'),false,'前端工作台不在闭包 IN 名单');
 const count=(file,pattern)=>{
  const source=fs.readFileSync(path.join(ROOT,file),'utf8');
  const match=source.match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 const originalRoot=versions.historical().root;
 const candidateHashes={...LIST_HASHES,
  'src/core/research-workspace.js':'ea985f85607fe5a108816202f95dfcdbcf02a11568244aedbe47be94efc8e6e5'};
 for(const [file,hash] of Object.entries(LIST_HASHES))
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(originalRoot,file))).digest('hex'),hash,file+' 名单原档不变');
 for(const [file,hash] of Object.entries(candidateHashes))
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,file))).digest('hex'),hash,file+' 候选整档与已核版本一致');
});
