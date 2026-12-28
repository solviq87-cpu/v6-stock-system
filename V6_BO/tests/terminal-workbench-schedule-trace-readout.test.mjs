import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createScheduledTrace,projectScheduledTrace}=require('../src/core/runtime-trace');
const {buildSystemReadiness}=require('../src/core/system-readiness');
const {install}=require('./helpers/fayo-traced-scheduler-fixture.js');
const workbenchSource=fs.readFileSync(new URL('../public/nova/terminal-workbench.js',import.meta.url),'utf8');
const serverSource=fs.readFileSync(new URL('../server.js',import.meta.url),'utf8');
const api=import('../public/nova/terminal-workbench.js');

// DOM harness from tests/v6-terminal-workbench.test.js (same El/dom/locate pattern).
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
const scheduleList=el=>locate(el,node=>node['data-system-schedule-trace']==='');
const heads=el=>{const out=[];walk(el,node=>{if(node.tag==='h4')out.push(textOf(node).trim());});return out;};
// The only pre-existing request on this authenticated view (evolution priority).
const BASELINE_REQUESTS=['/api/research/evolution'];
// One pre-existing expiry repaint timer on this view; the readout adds none.
const BASELINE_TIMERS=1;

// Real scheduler receipt: injected clock + monotonic, frozen raw report, then the
// original fail-closed projector used by /api/system/readiness.
function scheduler(){
 let now=1760000000000,mono=0;
 const trace=createScheduledTrace({clock:()=>now,monotonic:()=>mono});
 assert.equal(trace.expect([{id:'market-tick',intervalMs:5000,maxRunMs:60000},
  {id:'allstocks',intervalMs:15000,maxRunMs:60000}]),true);
 return {trace,move:n=>{now+=n;mono+=n;},now:()=>now};
}
function receipt(){
 const f=scheduler(),a=f.trace.wrap('market-tick',()=>42,5000),b=f.trace.wrap('allstocks',()=>42,15000);
 f.move(15000);a();b();
 return {raw:f.trace.report(),at:f.now(),move:f.move};
}
const clone=value=>structuredClone(value);
const readiness=(ready)=>({trading:false,dashboard:{indices:[]},review:null,sectors:[],systemReadiness:ready});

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
  api:async(path,options)=>{calls.push({path,options});return {items:[],note:'当前服务未返回可用候选'};},
  readPool:(_key,loader)=>loader(),refresh:async()=>{},navigate:()=>{},selectStock:()=>{},notify:()=>{},
  onState:cb=>listeners.push(cb),controller};
 const {renderTerminalOverview}=await api;
 const view=renderTerminalOverview(ctx),panel=detailsOf(view);
 assert.ok(panel,'readiness panel must be rendered');
 return {ctx,view,panel,text:()=>textOf(panel),calls,timers:()=>timers};
}

const FIXED=['仅声明的原有调度回调回执，不等于业务成功或生产健康认证','外部监督未认证','不构成交易或通知依据'];
const LEGACY=['八组运行回执自检 · 待核验','只读汇总已有运行回执，不新增采集、发送或交易，也不认证生产健康。',
 '本项运行回执不等于数据授权、策略有效或交易许可。','实际运行链路',
 '仅当前进程及已收到关联回执的工作线程阶段；计时为阶段耗时或同批实际调用耗时之和，不是端到端延迟。未观察不等于正常，发送尝试不等于用户接收。',
 '运行中 未知；容量丢弃 未知；旧记录淘汰 未知'];

test('真实 tracedInterval 注册的回调回执经原投影接进就绪面板逐任务回显',async t=>{
 let wrapped;
 const ctx=vm.createContext({setInterval:fn=>{wrapped=fn;return {unref(){}};}});
 const verify=install(ctx,serverSource,'market-tick',5000);
 vm.runInContext("tracedInterval('market-tick',()=>42,5000)",ctx);
 assert.equal(typeof wrapped,'function','production tracedInterval must register the wrapper');
 wrapped();verify();
 const raw=ctx._scheduleTrace.report(),now=Date.now();
 const {panel,text,calls,timers}=await render(t,buildSystemReadiness({now,schedules:raw}));
 assert.match(text(),/原调度回调回执 · callbacks-observed/);
 const list=scheduleList(panel);
 assert.ok(list,'legal receipt must expose a read-only task list');
 assert.match(textOf(list),/market-tick · callback-returned/);
 assert.match(textOf(list),/间隔 5000 ms；回调 1；运行中 0；容量丢弃 0/);
 assert.match(textOf(list),/期望 .*；注册 .*；最后回调 .*；最后结算 .*；最后返回 .*；最后拒绝 日期未知/);
 for(const note of FIXED)assert.match(text(),new RegExp(note));
 assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS,'no new request for the schedule readout');
 assert.equal(timers(),BASELINE_TIMERS,'no new timer for the schedule readout');
 assert.deepEqual(tags(panel,'button'),[]);
 assert.equal(tags(panel,'input').length,0);
});

test('合法 callbacks-observed 逐任务回显观察时点与固定标注，既有三族文案和顺序不变',async t=>{
 const r=receipt(),ready=buildSystemReadiness({now:r.at,version:'v1',schedules:r.raw});
 assert.equal(ready.scheduleTrace.status,'callbacks-observed');
 assert.equal(projectScheduledTrace(r.raw,r.at).status,'callbacks-observed');
 const {panel,text}=await render(t,ready);
 assert.match(text(),/原调度回调回执 · callbacks-observed/);
 assert.match(text(),/观察时点 /);
 assert.match(text(),/market-tick · callback-returned/);
 assert.match(text(),/allstocks · callback-returned/);
 assert.match(text(),/间隔 5000 ms；回调 1；运行中 0；容量丢弃 0/);
 assert.match(text(),/间隔 15000 ms；回调 1；运行中 0；容量丢弃 0/);
 for(const note of FIXED)assert.match(text(),new RegExp(note));
 assert.doesNotMatch(text(),/业务成功已认证|生产健康已认证|可交易|可通知/);
 const order=heads(panel);
 assert.deepEqual(order,[LEGACY[0],LEGACY[3],'原调度回调回执 · callbacks-observed']);
 for(const legacy of LEGACY)assert.ok(text().includes(legacy),'原有文案保持：'+legacy);
 assert.equal(tags(panel,'button').length,0);
});

test('合法 unverified + SCHEDULE_RECEIPT_STALE 显示过期原因且不列零行',async t=>{
 const r=receipt(),later=r.at+15001;
 const ready=buildSystemReadiness({now:later,version:'v1',schedules:r.raw});
 assert.equal(ready.scheduleTrace.status,'unverified');
 assert.equal(ready.scheduleTrace.reason,'SCHEDULE_RECEIPT_STALE');
 assert.deepEqual(ready.scheduleTrace.tasks,[]);
 const {panel,text}=await render(t,ready);
 assert.match(text(),/原调度回调回执 · unverified/);
 assert.match(text(),/过期原因 SCHEDULE_RECEIPT_STALE/);
 assert.match(text(),/观察时点 /);
 assert.equal(scheduleList(panel),undefined,'unavailable tasks must not become zero rows');
 assert.doesNotMatch(text(),/间隔 \d+ ms/);
 for(const note of FIXED)assert.match(text(),new RegExp(note));
 assert.doesNotMatch(text(),/未知 · 可核原因/);
});

test('回执缺失与逐项伪造一律「未知 · 可核原因」，不补零、不把标签当证据',async t=>{
 const r=receipt(),base=buildSystemReadiness({now:r.at,version:'v1',schedules:r.raw});
 const cases=[
  ['回执缺失',ready=>delete ready.scheduleTrace],
  ['回执为 null',ready=>{ready.scheduleTrace=null;}],
  ['顶层额外字段',ready=>{ready.scheduleTrace.token='private-value-never-copy';}],
  ['schemaVersion',ready=>{ready.scheduleTrace.schemaVersion=2;}],
  ['scope',ready=>{ready.scheduleTrace.scope='other-scope';}],
  ['状态枚举',ready=>{ready.scheduleTrace.status='production-healthy';}],
  ['伪造汇总状态',ready=>{ready.scheduleTrace.status='callbacks-observed';ready.scheduleTrace.tasks[0].status='callback-rejected';}],
  ['汇总状态与任务不符',ready=>{ready.scheduleTrace.status='warming';}],
  ['canTrade',ready=>{ready.scheduleTrace.canTrade=true;}],
  ['canNotify',ready=>{ready.scheduleTrace.canNotify=true;}],
  ['externalSupervisorCertified',ready=>{ready.scheduleTrace.externalSupervisorCertified=true;}],
  ['businessSuccessCertified',ready=>{ready.scheduleTrace.businessSuccessCertified=true;}],
  ['逐任务 businessSuccessCertified',ready=>{ready.scheduleTrace.tasks[0].businessSuccessCertified=true;}],
  ['id 正则',ready=>{ready.scheduleTrace.tasks[0].id='Not_Valid';}],
  ['id 重复',ready=>{ready.scheduleTrace.tasks[1].id='market-tick';}],
  ['多余任务键',ready=>{ready.scheduleTrace.tasks[0].extra=1;}],
  ['缺失任务键',ready=>{delete ready.scheduleTrace.tasks[0].maxRunMs;}],
  ['intervalMs 越界',ready=>{ready.scheduleTrace.tasks[0].intervalMs=999;}],
  ['maxRunMs 越界',ready=>{ready.scheduleTrace.tasks[0].maxRunMs=3600001;}],
  ['任务状态枚举',ready=>{ready.scheduleTrace.tasks[0].status='callback-success-certified';}],
  ['calls 清零',ready=>{ready.scheduleTrace.tasks[0].calls=0;}],
  ['active 伪造',ready=>{ready.scheduleTrace.tasks[0].active=1;}],
  ['dropped 伪造',ready=>{ready.scheduleTrace.tasks[0].dropped=1;}],
  ['expectedAt 时点缺失',ready=>{ready.scheduleTrace.tasks[0].expectedAt=null;}],
  ['未来时点',ready=>{ready.scheduleTrace.tasks[0].lastCallbackAt=r.at+1;}],
  ['时点顺序',ready=>{ready.scheduleTrace.tasks[0].lastCallbackAt=ready.scheduleTrace.tasks[0].expectedAt-1;}],
  ['结算自洽',ready=>{ready.scheduleTrace.tasks[0].lastSettledAt=null;}],
  ['过期回执',ready=>{ready.scheduleTrace.observedAt=r.at-15001;ready.scheduleTrace.tasks.forEach(task=>{
    for(const key of ['expectedAt','registeredAt','lastCallbackAt','lastSettledAt','lastReturnedAt'])if(task[key]!==null)task[key]-=15001;});}],
  ['伪造过期原因',ready=>{ready.scheduleTrace.reason='SCHEDULE_RECEIPT_STALE';}],
  ['asOf 不可核验',ready=>{ready.asOf=NaN;}]
 ];
 for(const [label,mutate] of cases){
  const ready=clone(base);mutate(ready);
  const {panel,text,calls,timers}=await render(t,ready);
  assert.match(text(),/未知 · 可核原因：/,label);
  assert.doesNotMatch(text(),/原调度回调回执 · callbacks-observed/,label);
  assert.equal(scheduleList(panel),undefined,label+' 不得补零行');
  assert.doesNotMatch(text(),/间隔 \d+ ms|回调 0；运行中 0；容量丢弃 0/,label+' 不得伪造零值');
  assert.doesNotMatch(text(),/private-value-never-copy/,label);
  for(const note of FIXED)assert.match(text(),new RegExp(note),label);
  assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS,label+' 不新增请求');
  assert.equal(timers(),BASELINE_TIMERS,label+' 不新增定时器');
 }
});

test('上游原投影对伪造回执 fail-closed，前端仍不补零也不认证业务成功',async t=>{
 const r=receipt(),forged=clone(r.raw);forged.status='callbacks-observed';forged.tasks[0].status='callback-rejected';
 assert.equal(projectScheduledTrace(forged,r.at).status,'invalid-evidence');
 const ready=buildSystemReadiness({now:r.at,version:'v1',schedules:forged});
 assert.equal(ready.scheduleTrace.status,'invalid-evidence');
 assert.equal(ready.scheduleTrace.observedAt,null);
 assert.deepEqual(ready.scheduleTrace.tasks,[]);
 const {panel,text}=await render(t,ready);
 assert.match(text(),/原调度回调回执 · invalid-evidence/);
 assert.match(text(),/观察时点 未取得/);
 assert.equal(scheduleList(panel),undefined);
 assert.doesNotMatch(text(),/间隔 \d+ ms|callbacks-observed|业务成功已认证/);
 for(const note of FIXED)assert.match(text(),new RegExp(note));
});

test('stamp 去重键纳入新回执：同一回执不重绘，新回执刷新且无新请求/控件',async t=>{
 const r=receipt(),ready=buildSystemReadiness({now:r.at,version:'v1',schedules:r.raw});
 assert.match(workbenchSource,/trace\?\.active,trace\?\.dropped,trace\?\.evicted,schedule\]/);
 const {ctx,panel,text,calls}=await render(t,ready);
 const before=text(),children=panel.children.length;
 for(const cb of ctx.listeners)cb();
 assert.equal(text(),before,'unchanged dedupe stamp must not repaint');
 assert.equal(panel.children.length,children);
 const stale=clone(ready);
 stale.scheduleTrace={schemaVersion:1,scope:'declared-original-scheduler-callbacks',status:'unverified',
  observedAt:r.at,tasks:[],businessSuccessCertified:false,externalSupervisorCertified:false,
  canTrade:false,canNotify:false,reason:'SCHEDULE_RECEIPT_STALE'};
 stale.asOf=r.at+15001;
 ctx.state.systemReadiness=stale;
 for(const cb of ctx.listeners)cb();
 assert.match(text(),/原调度回调回执 · unverified/);
 assert.match(text(),/过期原因 SCHEDULE_RECEIPT_STALE/);
 assert.doesNotMatch(text(),/间隔 5000 ms/);
 assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS);
 assert.equal(tags(panel,'button').length,0);
 const classic=clone(ready);delete classic.scheduleTrace;
 ctx.state.systemReadiness=classic;
 for(const cb of ctx.listeners)cb();
 assert.match(text(),/未知 · 可核原因/);
 assert.deepEqual(calls.map(c=>c.path),BASELINE_REQUESTS);
 ctx.controller.abort();
});

test('只读段追加在既有三族之后，原面板结构与 canEdit 门保持不变',async t=>{
 const r=receipt(),ready=buildSystemReadiness({now:r.at,version:'v1',schedules:r.raw});
 assert.match(workbenchSource,/if\(ctx\.canEdit===true\)\{/);
 assert.match(workbenchSource,/updateReadout\(readinessBody/);
 assert.match(workbenchSource,/\.\.\.scheduleBlock\)/);
 const {panel,view,text}=await render(t,ready);
 assert.match(text(),/八组运行回执自检 · 待核验/);
 assert.match(text(),/实际运行链路/);
 assert.match(textOf(view),/系统运行就绪度/);
 assert.deepEqual(heads(panel).slice(0,2),[LEGACY[0],LEGACY[3]]);
 assert.equal(heads(panel)[2],'原调度回调回执 · callbacks-observed');
 assert.equal(tags(panel,'form').length,0);
 let listeners=0;walk(panel,node=>{listeners+=Object.keys(node.listeners||{}).length;});
 assert.equal(listeners,0,'readout nodes are inert');
});
