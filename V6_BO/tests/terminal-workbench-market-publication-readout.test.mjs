import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
// Resolve the V6_BO root from this file only; process.cwd() is never used.
const ROOT=fileURLToPath(new URL('..',import.meta.url));
const require=createRequire(import.meta.url);
const {createRuntimeTrace}=require('../src/core/runtime-trace');
const {buildSystemReadiness}=require('../src/core/system-readiness');
const {install}=require('./helpers/fayo-traced-scheduler-fixture.js');
const workbenchSource=fs.readFileSync(path.join(ROOT,'public/nova/terminal-workbench.js'),'utf8');
const serverSource=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
const api=import('../public/nova/terminal-workbench.js');

// DOM harness from tests/v6-terminal-workbench.test.js, as reused by
// tests/terminal-workbench-schedule-trace-readout.test.mjs:1-45.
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
const heads=el=>{const out=[];walk(el,node=>{if(node.tag==='h4')out.push(textOf(node).trim());});return out;};
const BASELINE_REQUESTS=['/api/research/evolution'];
const BASELINE_TIMERS=1;
const HEADS=['八组运行回执自检 · 待核验','实际运行链路','原调度回调回执 · not-configured'];
const NOTES=['不等于端到端／真实重排延迟或外部行情变化认证、不构成交易或通知依据',
 '仅本进程保留的原始池采集到候选发布同批跨度，不推断外部行情变化时刻或真实重排耗时'];
const now=Date.parse('2026-11-25T10:00:00+08:00');
const clone=value=>structuredClone(value);
const readiness=ready=>({trading:false,dashboard:{indices:[]},review:null,sectors:[],systemReadiness:ready});

// Original runtime-trace sibling spans: one complete task.pool parent with
// market.universe and candidate.publish, local monotonic clock (H05 fixture of
// tests/system-readiness.test.js:163-168).
function publicationTrace(){
 let at=now-1000;
 const t=createRuntimeTrace({clock:()=>at,monotonic:()=>at});
 t.sync('task.pool',()=>{t.sync('market.universe',()=>{at+=3;});at+=5;t.sync('candidate.publish',()=>{at+=7;});});
 return t.summary();
}
const readyOf=trace=>buildSystemReadiness({now,trace});
function observedReady(){
 const ready=readyOf(publicationTrace());
 assert.equal(ready.runtimeTrace.marketPublicationTiming.status,'observed');
 assert.equal(ready.runtimeTrace.marketPublicationTiming.pairedSamples,1);
 assert.equal(ready.runtimeTrace.marketPublicationTiming.p95Ms,12);
 assert.equal(ready.runtimeTrace.marketPublicationTiming.clockBasis,'local-monotonic');
 return ready;
}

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

test('真实 runtimeTrace 回执经原投影接进终端就绪面板的只读展示',async t=>{
 // Production tracedInterval registration, via the shared scheduler fixture,
 // keeps the adjacent WB-97 receipt on the same panel.
 let wrapped;
 const host=vm.createContext({setInterval:fn=>{wrapped=fn;return {unref(){}};}});
 const verify=install(host,serverSource,'market-tick',5000);
 vm.runInContext("tracedInterval('market-tick',()=>42,5000)",host);
 assert.equal(typeof wrapped,'function','production tracedInterval must register the wrapper');
 wrapped();verify();
 const sched=host._scheduleTrace.report();
 const ready=buildSystemReadiness({now:sched.observedAt,trace:publicationTrace(),schedules:sched});
 assert.equal(ready.runtimeTrace.marketPublicationTiming.status,'observed');
 assert.equal(ready.scheduleTrace.status,'callbacks-observed');
 const {panel,text,calls,timers}=await render(t,ready);
 assert.match(text(),/原行情到候选发布回执 · observed/);
 assert.match(text(),/股票范围跨度 1；候选发布跨度 1；同批配对 1；未配对候选发布 0/);
 assert.match(text(),/P50 12 ms；P95 12 ms/);
 const list=publicationList(panel);
 assert.ok(list,'legal receipt must expose a read-only publication list');
 assert.equal(tags(list,'button').length,0);
 for(const note of NOTES)assert.match(text(),new RegExp(note));
 assert.match(text(),/原调度回调回执 · callbacks-observed/);
 assert.doesNotMatch(text(),/已认证|可交易|可通知/);
 assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS,'no new request for the publication readout');
 assert.equal(timers(),BASELINE_TIMERS,'no new timer for the publication readout');
 assert.deepEqual(tags(panel,'button'),[]);
 assert.equal(tags(panel,'input').length,0);
 let listeners=0;walk(panel,node=>{listeners+=Object.keys(node.listeners||{}).length;});
 assert.equal(listeners,0,'publication nodes are inert');
 assert.doesNotMatch(workbenchSource,/innerHTML\s*=|\bfetch\s*\(|new EventSource|setInterval\s*\(/);
});

test('stamp 去重键纳入新回执并保留 WB-97 schedule 键',async t=>{
 assert.match(workbenchSource,/trace\?\.active,trace\?\.dropped,trace\?\.evicted,schedule\]/);
 assert.match(workbenchSource,/schedule\]\)\+JSON\.stringify\(publication\)/);
 assert.match(workbenchSource,/const schedule=result\?\.scheduleTrace,publication=result\?\.runtimeTrace\?\.marketPublicationTiming;/);
 const ready=observedReady();
 const {ctx,panel,text,calls,timers}=await render(t,ready);
 const before=text(),children=panel.children.length;
 for(const cb of ctx.listeners)cb();
 assert.equal(text(),before,'unchanged dedupe stamp must not repaint');
 assert.equal(panel.children.length,children);
 const next=clone(ready);
 next.runtimeTrace.marketPublicationTiming.p50Ms=13;
 ctx.state.systemReadiness=next;
 for(const cb of ctx.listeners)cb();
 assert.match(text(),/未知 · 可核原因：/);
 assert.equal(publicationList(panel),undefined);
 const notObserved=clone(ready);
 notObserved.runtimeTrace.marketPublicationTiming={scope:'retained-original-pool-acquisition-publication-spans-only',
  status:'not-observed',marketSpans:null,candidateSpans:null,pairedSamples:null,unpairedCandidateSpans:null,
  p50Ms:null,p95Ms:null,externalMarketChangeAt:null,realRerankLatencyMs:null,endToEndCertified:false,rankingChangeCertified:false};
 ctx.state.systemReadiness=notObserved;
 for(const cb of ctx.listeners)cb();
 assert.match(text(),/原行情到候选发布回执 · not-observed/);
 assert.equal(publicationList(panel),undefined);
 assert.doesNotMatch(text(),/P50 12 ms；P95 12 ms/);
 assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS);
 assert.equal(timers(),BASELINE_TIMERS);
 ctx.controller.abort();
});

test('四态形状夹具（源自 system-readiness.test.js:163-168）逐态只读回显，不补零不认证',async t=>{
 const cases=[
  ['伪造 pairedSamples=5',s=>{s.marketPublicationTiming.pairedSamples=5;},'invalid-evidence'],
  ['删除 marketPublicationTiming',s=>{delete s.marketPublicationTiming;},'not-observed'],
  ['legacy scope',s=>{s.marketPublicationTiming.scope='retained-original-sibling-spans-only';},'not-observed'],
  ['错 clockBasis',s=>{s.marketPublicationTiming.clockBasis='local-wall-receipt-times';},'invalid-evidence']
 ];
 for(const [label,mutate,status] of cases){
  const trace=publicationTrace();mutate(trace);
  const ready=readyOf(trace);
  assert.equal(ready.runtimeTrace.marketPublicationTiming.status,status,label);
  const {panel,text,calls,timers}=await render(t,ready);
  assert.match(text(),new RegExp('原行情到候选发布回执 · '+status),label);
  assert.equal(publicationList(panel),undefined,label+' 不得补零行');
  assert.doesNotMatch(text(),/股票范围跨度 \d+|同批配对 \d+|P50 12 ms；P95 12 ms/,label);
  assert.doesNotMatch(text(),/端到端已认证|真实重排延迟已认证|可交易|可通知/,label);
  for(const note of NOTES)assert.match(text(),new RegExp(note),label);
  assert.deepEqual(heads(panel),HEADS,label+' 既有 h4 顺序不变');
  assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS,label+' 不新增请求');
  assert.equal(timers(),BASELINE_TIMERS,label+' 不新增定时器');
 }
});

test('严格门逐项复刻 projectMarketPublication 口径：任何不符整块「未知 · 可核原因」',async t=>{
 const base=observedReady();
 const cases=[
  ['回执缺失',r=>{delete r.runtimeTrace.marketPublicationTiming;}],
  ['回执为 null',r=>{r.runtimeTrace.marketPublicationTiming=null;}],
  ['回执为数组',r=>{r.runtimeTrace.marketPublicationTiming=[];}],
  ['顶层额外字段',r=>{r.runtimeTrace.marketPublicationTiming.token='private-value-never-copy';}],
  ['缺失顶层键',r=>{delete r.runtimeTrace.marketPublicationTiming.rankingChangeCertified;}],
  ['scope',r=>{r.runtimeTrace.marketPublicationTiming.scope='retained-original-sibling-spans-only';}],
  ['状态枚举',r=>{r.runtimeTrace.marketPublicationTiming.status='end-to-end-certified';}],
  ['observed 但配对为 0',r=>{r.runtimeTrace.marketPublicationTiming.pairedSamples=0;}],
  ['非 observed 夹带 clockBasis',r=>{r.runtimeTrace.marketPublicationTiming.status='not-observed';r.runtimeTrace.marketPublicationTiming.clockBasis='local-monotonic';}],
  ['clockBasis 错',r=>{r.runtimeTrace.marketPublicationTiming.clockBasis='local-wall-receipt-times';}],
  ['endToEndCertified',r=>{r.runtimeTrace.marketPublicationTiming.endToEndCertified=true;}],
  ['rankingChangeCertified',r=>{r.runtimeTrace.marketPublicationTiming.rankingChangeCertified=true;}],
  ['externalMarketChangeAt',r=>{r.runtimeTrace.marketPublicationTiming.externalMarketChangeAt=now;}],
  ['realRerankLatencyMs',r=>{r.runtimeTrace.marketPublicationTiming.realRerankLatencyMs=12;}],
  ['marketSpans 越界',r=>{r.runtimeTrace.marketPublicationTiming.marketSpans=1025;}],
  ['marketSpans 非整数',r=>{r.runtimeTrace.marketPublicationTiming.marketSpans=1.5;}],
  ['marketSpans 与 market.universe 不符',r=>{r.runtimeTrace.hooks.find(x=>x.stage==='market.universe').samples=4;}],
  ['candidateSpans 与 candidate.publish 不符',r=>{r.runtimeTrace.hooks.find(x=>x.stage==='candidate.publish').samples=4;}],
  ['算术不符',r=>{r.runtimeTrace.marketPublicationTiming.unpairedCandidateSpans=1;}],
  ['pairedSamples 超过 market 完成数',r=>{r.runtimeTrace.hooks.find(x=>x.stage==='market.universe').completed=0;}],
  ['pairedSamples 超过 publish 完成数',r=>{r.runtimeTrace.hooks.find(x=>x.stage==='candidate.publish').completed=0;}],
  ['hook 样本越界',r=>{r.runtimeTrace.hooks.find(x=>x.stage==='candidate.publish').samples=9999;}],
  ['缺少 market.universe hook',r=>{r.runtimeTrace.hooks=r.runtimeTrace.hooks.filter(x=>x.stage!=='market.universe');}],
  ['缺少 candidate.publish hook',r=>{r.runtimeTrace.hooks=r.runtimeTrace.hooks.filter(x=>x.stage!=='candidate.publish');}],
  ['p50Ms 为 null',r=>{r.runtimeTrace.marketPublicationTiming.p50Ms=null;}],
  ['p50Ms 为负',r=>{r.runtimeTrace.marketPublicationTiming.p50Ms=-1;}],
  ['p50Ms 越界',r=>{r.runtimeTrace.marketPublicationTiming.p50Ms=8e15+1;}],
  ['p50Ms 非数字',r=>{r.runtimeTrace.marketPublicationTiming.p50Ms='12';}],
  ['p50>p95',r=>{r.runtimeTrace.marketPublicationTiming.p50Ms=13;}],
  ['p95Ms 为 null',r=>{r.runtimeTrace.marketPublicationTiming.p95Ms=null;}],
  ['p95Ms 越界',r=>{r.runtimeTrace.marketPublicationTiming.p95Ms=Infinity;}],
  ['not-observed 夹带计数',r=>{r.runtimeTrace.marketPublicationTiming.status='not-observed';delete r.runtimeTrace.marketPublicationTiming.clockBasis;
   r.runtimeTrace.marketPublicationTiming.marketSpans=1;}],
  ['invalid-evidence 写 0',r=>{r.runtimeTrace.marketPublicationTiming.status='invalid-evidence';delete r.runtimeTrace.marketPublicationTiming.clockBasis;
   r.runtimeTrace.marketPublicationTiming.pairedSamples=0;r.runtimeTrace.marketPublicationTiming.p50Ms=0;}]
 ];
 for(const [label,mutate] of cases){
  const ready=clone(base);mutate(ready);
  const {panel,text,calls,timers}=await render(t,ready);
  assert.match(text(),/未知 · 可核原因：/,label);
  assert.doesNotMatch(text(),/原行情到候选发布回执 · observed/,label);
  assert.equal(publicationList(panel),undefined,label+' 不得补零行');
  assert.doesNotMatch(text(),/股票范围跨度 \d+|同批配对 \d+|P50 12 ms；P95 12 ms/,label);
  assert.doesNotMatch(text(),/private-value-never-copy|端到端已认证|真实重排延迟已认证|可交易|可通知/,label);
  for(const note of NOTES)assert.match(text(),new RegExp(note),label);
  assert.deepEqual(heads(panel),HEADS,label+' 既有 h4 顺序不变');
  assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS,label+' 不新增请求');
  assert.equal(timers(),BASELINE_TIMERS,label+' 不新增定时器');
  assert.equal(tags(panel,'button').length,0,label);
 }
});

test('只读段位于 hooks 之后、scheduleBlock 之前；既有文案、顺序与 canEdit 门不变',async t=>{
 assert.match(workbenchSource,/if\(ctx\.canEdit===true\)\{/);
 assert.match(workbenchSource,/\.\.\.publicationBlock,\.\.\.scheduleBlock\)/);
 assert.match(workbenchSource,/'data-system-market-publication':true/);
 assert.match(workbenchSource,/不等于端到端／真实重排延迟或外部行情变化认证、不构成交易或通知依据/);
 const ready=observedReady();
 const {panel,view,text}=await render(t,ready);
 assert.match(textOf(view),/系统运行就绪度/);
 assert.match(text(),/八组运行回执自检 · 待核验/);
 assert.match(text(),/实际运行链路/);
 assert.match(text(),/本项运行回执不等于数据授权、策略有效或交易许可。/);
 assert.match(text(),/仅当前进程及已收到关联回执的工作线程阶段/);
 assert.match(text(),/仅声明的原有调度回调回执，不等于业务成功或生产健康认证/);
 assert.match(text(),/仅本进程保留的原始池采集到候选发布同批跨度/);
 assert.match(text(),/仅声明的原有调度回调回执/);
 assert.deepEqual(heads(panel),HEADS);
 assert.equal(tags(panel,'form').length,0);
 const order=[];
 walk(panel,node=>{if(node.tag==='h4'||node.tag==='h5')order.push(node.tag+':'+textOf(node).trim());});
 assert.deepEqual(order,['h4:八组运行回执自检 · 待核验','h4:实际运行链路',
  'h5:原行情到候选发布回执 · observed','h4:原调度回调回执 · not-configured']);
});
