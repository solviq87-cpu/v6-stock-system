import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {diagnosticImplementationManifest,SEEDS}=require('../src/core/evolution-diagnostic-version');
const {buildSignalRuleSourceManifest}=require('../src/core/signal-rule-manifest');

// Every path is derived from this file; process.cwd() is never used.
const HERE=path.dirname(fileURLToPath(import.meta.url));
const ROOT=path.resolve(HERE,'..');
const REPO=path.resolve(ROOT,'..');
const RELATIVE='V6_BO/public/nova/risk-workbench-view.mjs';
const source=fs.readFileSync(path.join(ROOT,'public/nova/risk-workbench-view.mjs'),'utf8');
const head=execFileSync('git',['show','cad02af987bce62755257bd06e645814dcc48198:'+RELATIVE],{cwd:REPO,encoding:'utf8',maxBuffer:4*1024*1024});
const original=execFileSync('git',['show','63fc9678a1b61ff44177b085a9fec59ef272bc16:'+RELATIVE],{cwd:REPO,encoding:'utf8',maxBuffer:4*1024*1024});
const producer=fs.readFileSync(path.join(ROOT,'src/server/risk-workbench-runtime.js'),'utf8');
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
// Frozen sha256 of the four name-list source files at HEAD.
const LIST_HASHES={
 'src/core/factor-candidate-prereg.js':'841fcb6b2ed8521f5385b005ebc810330b8ae0b41e1a15312b73dc369c9a1b9e',
 'src/core/evolution-diagnostic-version.js':'f0fcbb6ad4c7f0678f4361e9dbab0380122cc6a73ebdff19ae78cae719e366b9',
 'src/core/research-workspace.js':'b1d1ee4f2adf73acd1fd84dbee71316fda13e8acdbe774669ac98999439036f8',
 'src/core/signal-rule-manifest.js':'f6810f0c1d064ad24f0b225dd3a38a80e8d61ae7eac92f47723b0a8dccf42c44'
};
const now=Date.parse('2026-12-15T10:00:00+08:00');
const PRE_ERROR='pre 派生风险观察未完成；保留原账户、原门禁和已预留通知记录';
const RUNTIME_KEYS=['lastObservedAt','lastAttemptAt','running','attemptSequence','completedSequence',
 'lastError','accountErrors','accountChecks','privateChannel','readOnly','plansObservedAt',
 'observationsReadAt','notificationSource','notificationDedupAudit'];
// Exact shape emitted at src/server/risk-workbench-runtime.js:130-133 / :258-260.
const runtime=()=>({lastObservedAt:now,lastAttemptAt:now-60000,running:false,attemptSequence:7,completedSequence:7,
 lastError:null,accountErrors:{pool:null,pre:PRE_ERROR},accountChecks:{pool:now-1000,pre:now-500},
 privateChannel:'configured',readOnly:true,plansObservedAt:now-2000,observationsReadAt:now-1500,
 notificationSource:'original-private-push-queue',notificationDedupAudit:null});
const health=()=>[{accountId:'pool',error:null,checkedAt:now-1000,summary:null},
 {accountId:'pre',error:PRE_ERROR,checkedAt:now-500,summary:null}];
const authority=()=>[{kind:'authority-unavailable',source:'original-paper-account-service',checkedAt:now-3000,
 success:true,recoveryConfirmed:false},{kind:'quote-reader-failed',source:'original-quote-reader',checkedAt:now-2000,success:false}];
const report=()=>({runtime:runtime(),system:{observationHealth:health(),authorityChecks:authority()}});
const clone=value=>structuredClone(value);

// DOM harness: plain Element with the minimal updateReadout/sync surface. Pattern
// from tests/risk-workbench-dedup-audit-frontend-readout.test.mjs:36-52.
class El{
 constructor(tag,text){
  this.tagName=tag;this.nodeName=String(tag).toUpperCase();this.nodeType=tag==='#text'?3:1;
  this.data=tag==='#text'?String(text??''):undefined;
  this.children=[];this.attrs={};this.dataset={};this.listeners={};this.className='';this.hidden=false;
  this.disabled=false;this.parentNode=null;
 }
 get childNodes(){return this.children;}
 get firstChild(){return this.children[0]??null;}
 get lastChild(){return this.children[this.children.length-1]??null;}
 get firstElementChild(){return this.children.find(child=>child instanceof El&&child.nodeType===1)??null;}
 get textContent(){return this.nodeType===3?this.data:this.children.map(child=>child instanceof El?child.textContent:String(child)).join('');}
 set textContent(value){if(this.nodeType===3)this.data=String(value);else{this.replaceChildren();this.append(String(value));}}
 get attributes(){return Object.entries(this.attrs).map(([name,value])=>({name,value}));}
 append(...nodes){for(const node of nodes){if(node===null||node===undefined||node===false)continue;
  const child=node instanceof El?node:new El('#text',String(node));
  if(child.parentNode)child.remove();child.parentNode=this;this.children.push(child);}}
 replaceChildren(...nodes){for(const child of this.children)child.parentNode=null;this.children=[];this.append(...nodes);}
 insertBefore(node,before){if(node===before)return;if(node.parentNode)node.remove();
  const at=this.children.indexOf(before);this.children.splice(at<0?this.children.length:at,0,node);node.parentNode=this;}
 remove(){if(!this.parentNode)return;const p=this.parentNode;p.children=p.children.filter(child=>child!==this);this.parentNode=null;}
 setAttribute(key,value){this.attrs[key]=String(value);if(key==='id')this.id=String(value);}
 getAttribute(key){return Object.hasOwn(this.attrs,key)?this.attrs[key]:null;}
 hasAttribute(key){return Object.hasOwn(this.attrs,key);}
 removeAttribute(key){delete this.attrs[key];}
 addEventListener(name,handler){this.listeners[name]=handler;}
 removeEventListener(name){delete this.listeners[name];}
 matches(selector){return selector==='input,textarea,select'?['input','textarea','select'].includes(this.tagName):this.tagName===selector;}
 querySelectorAll(selector){
  const all=[];const go=node=>{for(const child of node.children||[]){all.push(child);go(child);}};go(this);
  if(selector==='*')return all;
  if(selector==='details[id]')return all.filter(node=>node.tagName==='details'&&node.id);
  if(selector==='details[open][id]')return all.filter(node=>node.tagName==='details'&&node.open&&node.id);
  if(selector.startsWith('.'))return all.filter(node=>String(node.className).split(/\s+/).includes(selector.slice(1)));
  return all.filter(node=>node.tagName===selector);
 }
}
function installDom(t){
 const saved={document:globalThis.document,Node:globalThis.Node};
 globalThis.Node=El;
 globalThis.document={createElement:tag=>new El(tag),createElementNS:(_ns,tag)=>new El(tag),
  createTextNode:text=>new El('#text',text),addEventListener(){},removeEventListener(){},visibilityState:'visible'};
 t.after(()=>{globalThis.document=saved.document;globalThis.Node=saved.Node;});
}
const view=await import('../public/nova/risk-workbench-view.mjs');
const panel=(t,value)=>{installDom(t);return view.riskRuntimePanel(value);};
const text=node=>node?.textContent||'';
const tags=(node,name)=>{const out=[];(function go(n){if(!(n instanceof El))return;if(n.tagName===name)out.push(n);for(const child of n.children||[])go(child);})(node);return out;};
const UNKNOWN_MARKERS=['最近观察时点','最近尝试时点','尝试序号','已完成序号','最近错误','账户错误','检查时点',
 '计划观察读取时点','观察档读取时点','私密通道','通知来源','以下逐项','核验类别','原运行时最近错误（summary）'];
const LABEL='仅为原运行时诊断回执的只读描述，不等于账户授权、风险解除、通知送达或交易依据。';
const WIRED='\n      riskRuntimePanel(report));';
const BLOCK_START='// WB-113 C4:';
const restore=()=>{
 const start=original.indexOf(BLOCK_START),end=original.indexOf('export function renderRiskWorkbench(ctx){');
 assert.ok(start>0&&end>start,'新增段落须为单块纯插入');
 assert.ok(source.includes(original.slice(start,end).trim()),'候选保留原诊断面板');
 return (original.slice(0,start)+original.slice(end)).replace(
  "'quiet')):null,\n      riskRuntimePanel(report));","'quiet')):null);");
};

test('接线点：纯追加一段 details 只读段，既有调用、渲染顺序与文案与 HEAD 逐字一致',()=>{
 assert.equal(restore(),head,'除单块插入与一次参数追加外全文须与 HEAD 逐字一致');
 assert.equal(source.split(WIRED).length-1,1,'只允许一处调用');
 assert.ok(source.indexOf(WIRED)>source.indexOf('updateReadout(content,'),'须位于原 updateReadout 渲染链内');
 assert.ok(!head.includes('riskRuntimePanel('),'HEAD 不得已有本段');
 assert.ok(source.indexOf('manualHoldingsPanel(report,ctx),')>0&&source.indexOf(WIRED)>source.indexOf('manualHoldingsPanel(report,ctx),'),'须在原渲染链末尾纯追加');
 for(const line of ['updateReadout(content,riskList,history,equityPanel(report),rulePanel(report),actionPanel(report),stressPanel(report),',
  "section('提醒与查看闭环',note('静音只影响通知，站内风险和原后端限制继续保留。')",
  "note('网关受理仍未证明接收端收到；本页不提供伪造接收确认的入口。')",
  'notificationHistoryPanel(report),','        dedupAuditPanel(report)),',
  'export function dedupAuditPanel(report){','export function renderRiskWorkbench(ctx){'])
  assert.ok(head.includes(line)&&source.includes(line),'既有渲染顺序/文案不得改动：'+line);
 assert.equal(source.indexOf('// 申报持仓展开：')-
  source.indexOf('export function dedupAuditPanel(report){')>0,true);
});

test('严格门与面板均为独立可导入的命名导出纯投影，且新段无请求、定时器、控件或新参数',()=>{
 assert.equal(typeof view.riskRuntimeReadout,'function');
 assert.equal(typeof view.riskRuntimePanel,'function');
 const block=source.slice(source.indexOf(BLOCK_START),source.indexOf('// 申报持仓展开：'));
 const code=block.slice(block.indexOf('const RISK_RUNTIME_FIELDS'));
 for(const forbidden of ['fetch(','XMLHttpRequest','setTimeout','setInterval','innerHTML','ctx.api','button(','mutationGate',
  'new Date(','Date.now','queueMicrotask','onState','navigate(','replaceChildren','write'])
  assert.ok(!code.includes(forbidden),'新增段不得出现 '+forbidden);
 assert.match(block,/export function riskRuntimeReadout\(report\)/);
 assert.match(block,/export function riskRuntimePanel\(report\)/);
 assert.match(block,/riskRuntimeReadout\(report\)/);
 assert.match(block,/const runtime=report\?\.runtime;/);
 assert.ok(!/riskRuntimePanel\([^)]*,[^)]*\)/.test(block),'面板不得引入第二个参数');
 assert.match(block,new RegExp(LABEL.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 for(const key of RUNTIME_KEYS)assert.ok(producer.includes(key)&&block.includes("'"+key+"'"),'键须逐项复刻生产者：'+key);
 assert.match(block,/const RISK_RUNTIME_CHANNELS=new Set\(\['configured','unconfigured'\]\)/);
 assert.match(block,/runtime\.notificationSource!=='original-private-push-queue'/);
});

test('真实消费链：原 renderRiskWorkbench 的 updateReadout 以同一 report 追加本段',async t=>{
 installDom(t);
 const r=report(),r0={protocol:'fayo-risk-workbench-v1',generatedAt:now,account:{id:'pool',label:'A·跟单盘'},
  risks:[],summary:{actionable:0,unknown:0,status:'incomplete-evidence'},...r};
 const ctx={role:'edit',signal:new AbortController().signal,api:async()=>({ok:true,result:r0}),
  onState:()=>{},notify:()=>{},navigate:()=>{}};
 const host=view.renderRiskWorkbench(ctx);
 await new Promise(resolve=>setTimeout(resolve,0));
 const content=host.children.find(child=>child instanceof El&&child.attrs['data-risk-workbench']!==undefined)||
  host.children.find(child=>child instanceof El&&child.children?.some(inner=>inner.attrs?.['data-risk-workbench']));
 const tree=host.textContent;
 assert.match(tree,/原运行时诊断回执（只读明细）/);
 assert.match(tree,new RegExp(LABEL.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(tree,/最近观察时点/);
 assert.match(tree,/original-private-push-queue/);
 const detail=tags(host,'details').find(node=>node.attrs.id==='risk-runtime-diagnostics');
 assert.ok(detail,'真实渲染树中须含单个本段 details');
 assert.equal(detail.attrs['data-risk-runtime-status'],'observed');
 assert.equal(tags(detail,'button').length,0,'不得新增控件');
 assert.equal(tags(detail,'table').length,2);
 host.dispose();
});

test('合法逐项明细：门放行并原样保留键、值、错误与来源，null 不补零',t=>{
 const r=report(),got=view.riskRuntimeReadout(r);
 assert.equal(got.status,'observed');assert.equal(got.reason,null);
 assert.deepEqual(Object.keys(got.runtime).sort(),[...RUNTIME_KEYS].sort());
 assert.deepEqual(got.runtime,r.runtime);
 assert.equal(got.runtime.accountErrors.pre,PRE_ERROR);
 assert.equal(got.runtime.lastError,null);
 assert.equal(got.runtime.readOnly,true);
 assert.equal(got.runtime.completedSequence,7);
 assert.deepEqual(got.observationHealth,health());
 assert.deepEqual(got.authorityChecks,authority());
 const node=panel(t,r),out=text(node);
 assert.equal(node.tagName,'details');assert.equal(node.attrs.id,'risk-runtime-diagnostics');
 assert.equal(node.attrs['data-risk-runtime-status'],'observed');
 assert.match(out,new RegExp(LABEL.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 for(const label of ['最近观察时点','最近尝试时点','运行中','尝试序号','已完成序号','最近错误','账户错误 · pool',
  '账户错误 · pre','检查时点 · pool','检查时点 · pre','计划观察读取时点','观察档读取时点','私密通道','只读','通知来源'])
  assert.match(out,new RegExp(label),'须展示 '+label);
 assert.match(out,/configured/);assert.match(out,/original-private-push-queue/);
 assert.match(out,/未知（原回执为 null）/);assert.match(out,/true/);assert.match(out,/false/);
 assert.equal(tags(node,'button').length,0);assert.equal(tags(node,'table').length,2);
 assert.ok(!/授权通过|风险已解除|已送达|可交易/.test(out),'不得产出结论性措辞');
});

test('合法 observationHealth / authorityChecks 逐行明细与 accountChecks、accountErrors 一致',t=>{
 const r=report(),got=view.riskRuntimeReadout(r),node=panel(t,r),out=text(node);
 assert.equal(got.observationHealth.length,2);assert.equal(got.authorityChecks.length,2);
 assert.match(out,/原运行时最近错误（summary）/);assert.match(out,/核验类别/);
 assert.match(out,/authority-unavailable/);assert.match(out,/quote-reader-failed/);
 assert.match(out,/original-paper-account-service/);assert.match(out,/original-quote-reader/);
 assert.match(out,/pre 派生风险观察未完成/);
 assert.equal(tags(node,'table')[0].textContent.includes('pool'),true);
 assert.equal(tags(node,'table')[1].textContent.includes('true'),true);
 // The producer derives each health row from the exact same status values.
 assert.match(producer,/\['pool','pre'\]\.filter\(id=>status\.accountChecks\[id\]!==null\)\.map\(id=>\(\{accountId:id/);
 assert.match(producer,/error:status\.accountErrors\[id\],checkedAt:status\.accountChecks\[id\],summary:status\.lastError/);
});

test('负例：缺字段、非法枚举、时点形状、标志位取反、数组形状一律整段未知且可核',t=>{
 const forgeries=[
  ['runtime 缺失',r=>{delete r.runtime;}],
  ['runtime 非对象',r=>{r.runtime='forged';}],
  ['顶层多出键',r=>{r.runtime.extra=1;}],
  ['缺 lastObservedAt',r=>{delete r.runtime.lastObservedAt;}],
  ['缺 notificationDedupAudit',r=>{delete r.runtime.notificationDedupAudit;}],
  ['lastObservedAt 负数',r=>{r.runtime.lastObservedAt=-1;}],
  ['lastAttemptAt 浮点',r=>{r.runtime.lastAttemptAt=1.5;}],
  ['attemptSequence 字符串',r=>{r.runtime.attemptSequence='7';}],
  ['completedSequence 布尔',r=>{r.runtime.completedSequence=true;}],
  ['plansObservedAt 字符串',r=>{r.runtime.plansObservedAt='now';}],
  ['observationsReadAt 负数',r=>{r.runtime.observationsReadAt=-5;}],
  ['running 取反为字符串',r=>{r.runtime.running='false';}],
  ['readOnly 取反',r=>{r.runtime.readOnly=false;}],
  ['readOnly 非布尔',r=>{r.runtime.readOnly=1;}],
  ['lastError 数字',r=>{r.runtime.lastError=0;}],
  ['lastError 空串',r=>{r.runtime.lastError='';}],
  ['privateChannel 非法枚举',r=>{r.runtime.privateChannel='ready';}],
  ['notificationSource 非法枚举',r=>{r.runtime.notificationSource='other-queue';}],
  ['accountErrors 多账户',r=>{r.runtime.accountErrors.third=null;}],
  ['accountChecks 缺 pre',r=>{delete r.runtime.accountChecks.pre;}],
  ['accountErrors.pool 整数代入',r=>{r.runtime.accountErrors.pool=5;}],
  ['accountChecks.pool 字符串时点',r=>{r.runtime.accountChecks.pool='timestamp';}],
  ['accountChecks.pre 负时点',r=>{r.runtime.accountChecks.pre=-1;}],
  ['accountErrors.pre 空串',r=>{r.runtime.accountErrors.pre='';}],
  ['system 非对象',r=>{r.system='forged';}],
  ['observationHealth 非数组',r=>{r.system.observationHealth={};}],
  ['observationHealth 行多字段',r=>{r.system.observationHealth[0].extra=1;}],
  ['observationHealth 行缺 summary',r=>{delete r.system.observationHealth[0].summary;}],
  ['observationHealth accountId 非法',r=>{r.system.observationHealth[0].accountId='third';}],
  ['observationHealth checkedAt 不一致',r=>{r.system.observationHealth[0].checkedAt=now-999;}],
  ['observationHealth error 不一致',r=>{r.system.observationHealth[0].error='forged';}],
  ['observationHealth summary 不一致',r=>{r.system.observationHealth[0].summary='forged';}],
  ['observationHealth 少一行',r=>{r.system.observationHealth.pop();}],
  ['observationHealth 重复行',r=>{r.system.observationHealth[1]=clone(r.system.observationHealth[0]);}],
  ['authorityChecks 非数组',r=>{r.system.authorityChecks={};}],
  ['authorityChecks 行缺 success',r=>{delete r.system.authorityChecks[0].success;}],
  ['authorityChecks kind 非法枚举',r=>{r.system.authorityChecks[0].kind='forged';}],
  ['authorityChecks kind/source 配对错',r=>{r.system.authorityChecks[0].source='original-quote-reader';}],
  ['authorityChecks checkedAt 非整数',r=>{r.system.authorityChecks[0].checkedAt=-3;}],
  ['authorityChecks success 字符串',r=>{r.system.authorityChecks[0].success='true';}],
  ['authorityChecks 多未知键',r=>{r.system.authorityChecks[0].canTrade=true;}],
  ['authorityChecks dataAt 非法',r=>{r.system.authorityChecks[0].dataAt='now';}],
  ['authorityChecks recoveryConfirmed 非布尔',r=>{r.system.authorityChecks[0].recoveryConfirmed=1;}]
 ];
 assert.ok(forgeries.length>=20);
 for(const [label,forge] of forgeries){
  const r=clone(report());forge(r);
  const got=view.riskRuntimeReadout(r);
  assert.equal(got.status,'unknown',label+' 必须整段未知');
  assert.equal(typeof got.reason,'string',label+' 须带可核原因');
  assert.ok(got.reason.startsWith('RISK_RUNTIME_'),label+' 原因须可核');
  assert.equal(got.runtime,null);assert.equal(got.observationHealth,null);assert.equal(got.authorityChecks,null);
  const node=panel(t,r),out=text(node);
  assert.equal(node.attrs['data-risk-runtime-status'],'unknown',label);
  assert.match(out,new RegExp('未知 · '+got.reason),label+' 须显示具体原因');
  assert.match(out,/不展示任何逐项明细、不补零、不拿其他字段代入/,label);
  for(const marker of UNKNOWN_MARKERS)assert.ok(!out.includes(marker),label+' 不得展示 '+marker);
  assert.ok(!out.includes(' 0 '),label+' 不得补零');
  assert.equal(tags(node,'table').length,0,label+' 不得列虚假明细表');
 }
});

test('可选 system 明细缺失时保留空段但不补零、不代入其它字段',t=>{
 const bare={runtime:runtime()},got=view.riskRuntimeReadout(bare);
 assert.equal(got.status,'observed');assert.equal(got.observationHealth,null);assert.equal(got.authorityChecks,null);
 const node=panel(t,bare),out=text(node);
 assert.match(out,/本次回执未返回逐账户观察健康行；不补零/);
 assert.match(out,/本次回执未返回权威核验逐行明细；不补零/);
 assert.equal(tags(node,'table').length,0);
 for(const value of [undefined,null,{},'forged',[],{runtime:null},{runtime:{...runtime(),running:true}}]){
  const r=view.riskRuntimeReadout({runtime:value});
  if(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===14)continue;
  assert.equal(r.status,'unknown',String(value));
 }
 const empty=view.riskRuntimeReadout({runtime:{...runtime(),accountChecks:{pool:null,pre:null}},
  system:{observationHealth:[],authorityChecks:[]}});
 assert.equal(empty.status,'observed','两账户检查时点均 null 时合法空数组不补造行');
 assert.equal(tags(panel(t,{runtime:{...runtime(),accountChecks:{pool:null,pre:null},accountErrors:{pool:null,pre:null}},
  system:{observationHealth:[],authorityChecks:[]}}),'table').length,2,'合法空数组只画空表，不造行');
});

test('闭包 456 文件与四份名单冻结，落点在 IN 闭包之外（显式 ROOT）',()=>{
 const manifest=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,FINGERPRINT);
 }
 assert.match(manifest.fingerprint,/^[a-f0-9]{64}$/);
 assert.equal(manifest.files.some(file=>file.path==='public/nova/risk-workbench-view.mjs'),false,
  '落点不得在 456 文件闭包内');
 assert.equal(SEEDS.length,26);assert.equal(SEEDS.includes('public/nova/risk-workbench-view.mjs'),false);
 const signal=buildSignalRuleSourceManifest(ROOT);
 assert.equal(signal.status,'complete');assert.equal(signal.files.length,25);
 assert.equal(signal.files.some(file=>file.path==='public/nova/risk-workbench-view.mjs'),false);
 const count=(file,pattern)=>{
  const body=fs.readFileSync(path.join(ROOT,file),'utf8');
  const match=body.match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(item=>item.trim()).length;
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
