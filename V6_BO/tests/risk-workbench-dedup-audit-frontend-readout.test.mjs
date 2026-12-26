import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {auditNotificationDedup}=require('../src/core/notification-dedup-audit');
const {digest}=require('../src/core/research-workspace-store');

const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'..','..');
const RELATIVE='V6_BO/public/nova/risk-workbench-view.mjs';
const source=fs.readFileSync(path.join(here,'..','public','nova','risk-workbench-view.mjs'),'utf8');
const head=execFileSync('git',['show','a51139856c4ca8c893fd3ebfdf4c867d05fdd48b:'+RELATIVE],{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024});
const original=execFileSync('git',['show','6837fe899666a96d909d9a6caa9f66341f05849c:'+RELATIVE],{cwd:root,encoding:'utf8',maxBuffer:4*1024*1024});
const now=Date.parse('2026-12-15T10:00:00+08:00');

// The receipt is produced by the original core consumer, never invented here:
// lifecycle rows carry the private-queue binding, the other two are the
// hypothetical comparison scenarios of notification-dedup-audit.
const lifecycleEvent=(i,bound=true)=>{
  const eventId=digest(['wb92-event',i]);
  return {eventId,kind:i===0?'first-seen':'escalated',eventRecordedAt:now-10000+i*1000,
    status:bound?'queued':'not-queued',deliveryId:bound?digest([eventId,'private-original-queue']):null,
    reservedAt:bound?now-9000+i*1000:null};
};
const hypotheticalEvent=(kind='ordinary')=>({date:'20261215',code:'600001',kind,episode:1});
const receipt=()=>auditNotificationDedup({events:[lifecycleEvent(0),lifecycleEvent(1),
  hypotheticalEvent(),hypotheticalEvent('risk')],now});
const unknownReceipt=(reason='NOTIFICATION_DEDUP_AUDIT_VIEW_UNAVAILABLE')=>({schemaVersion:1,
  kind:'notification-dedup-audit',status:'unknown',reason,diagnosticOnly:true,canNotify:false,
  canTrade:false,cooldownCoverage:'unknown',verdict:'unknown',summary:null,rows:null});

// Element/DOM harness pattern from advanced-risk-view-defense-readout.test.mjs:9-23.
class Element {
  constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.text='';this.listeners={};this.classList={remove(){},add(){}};}
  replaceChildren(...nodes){this.children=nodes;this.text='';}
  addEventListener(name,handler){this.listeners[name]=handler;}
  append(...nodes){this.children.push(...nodes);}
  setAttribute(key,value){this.attrs[key]=value;}
  get textContent(){return this.text+this.children.map(child=>child instanceof Element?child.textContent:String(child)).join(' ');}
  set textContent(value){this.text=String(value);this.children=[];}
}
function walk(node,visit){(function go(n){if(!(n instanceof Element))return;visit(n);for(const child of n.children||[])go(child);})(node);}
function tags(node,name){const out=[];walk(node,n=>{if(n.tagName===name)out.push(n);});return out;}
function installDom(t){
  const saved={document:globalThis.document,Node:globalThis.Node};
  globalThis.Node=Element;
  globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{textContent:text})};
  t.after(()=>{globalThis.document=saved.document;globalThis.Node=saved.Node;});
}
const view=await import('../public/nova/risk-workbench-view.mjs');
const panel=(t,runtime)=>{installDom(t);return view.dedupAuditPanel?.({runtime});};
const text=node=>node?.textContent||'';
const UNKNOWN_MARKERS=['输入事件','已产出行','无效输入','观察到原预留（仅研究）','未知行','假设性判定：'];

test('接线点：只在「提醒与查看闭环」的 notificationHistoryPanel 之后追加一段，其余源码与引入前版本 逐字一致',()=>{
  assert.match(source,/export function dedupAuditReadout\(runtime\)/);
  assert.match(source,/export function dedupAuditPanel\(report\)/);
  assert.match(source,/notificationHistoryPanel\(report\),\s*\n\s*dedupAuditPanel\(report\)\),/);
  const call=source.indexOf('notificationHistoryPanel(report),\n        dedupAuditPanel(report)),');
  assert.ok(call>source.indexOf("section('提醒与查看闭环'"),'新块须位于原提醒与查看闭环 section 内');
  assert.ok(call>source.indexOf("note('网关受理仍未证明接收端收到"),'须在原闭环文案之后');
  assert.ok(call<source.indexOf('manualHoldingsPanel(report,ctx),'),'不得越过原 section 边界');
  // Restore the two minimal edits and compare byte-for-byte with the original parent.
  const start=original.indexOf('\n// WB-92:');
  const end=original.indexOf('\nexport function renderRiskWorkbench(ctx){');
  assert.ok(start>0&&end>start,'新增段落须为单块纯插入');
  assert.ok(source.includes(original.slice(start,end).trim()),'当前候选保留原去重审计段');
  const restored=original.slice(0,start)+original.slice(end);
  assert.equal(restored.replace('        notificationHistoryPanel(report),\n        dedupAuditPanel(report)),',
    '        notificationHistoryPanel(report)),'),head,
    '除新增段落与一次参数追加外，全文须与引入前版本 逐字一致');
  for(const line of ['updateReadout(content,riskList,history,equityPanel(report),rulePanel(report),actionPanel(report),stressPanel(report),',
    "section('提醒与查看闭环',note('静音只影响通知，站内风险和原后端限制继续保留。')",
    "note('网关受理仍未证明接收端收到；本页不提供伪造接收确认的入口。')",
    'notificationHistoryPanel(report)']){
    assert.ok(head.includes(line)&&source.includes(line),'既有渲染顺序/文案不得改动：'+line);
  }
  assert.equal(source.match(/dedupAuditPanel\(report\)\)/g).length,1,'只允许一处调用');
});

test('严格门与面板均为独立可导入的纯函数，且不含请求、定时器或 innerHTML',()=>{
  assert.equal(typeof view.dedupAuditReadout,'function');
  assert.equal(typeof view.dedupAuditPanel,'function');
  const block=source.slice(source.indexOf('\n// WB-92:'),source.indexOf('\n// WB-113 C4:'));
  for(const forbidden of ['fetch(','XMLHttpRequest','setTimeout','setInterval','innerHTML','ctx.api','button('])
    assert.ok(!block.includes(forbidden),'新增段不得出现 '+forbidden);
  assert.match(block,/dedupAuditReadout\(report\?\.runtime\)|dedupAuditReadout\(report\.runtime\)/);
});

test('合法回执：门放行并原样保留 summary 与两种 rows 形状',()=>{
  const r=receipt(),got=view.dedupAuditReadout({notificationDedupAudit:r});
  assert.equal(got.status,'observed');assert.equal(got.reason,null);
  assert.deepEqual(got.summary,r.summary);assert.deepEqual(got.rows,r.rows);
  assert.equal(got.rows.length,4);
  assert.equal(got.rows.filter(row=>Object.keys(row).length===5).length,2,'两行假设性比较场景');
  assert.equal(got.rows.filter(row=>Object.keys(row).length===3).length,2,'两行原生命周期');
  assert.equal(got.summary.reservationObserved,2);
  assert.equal(view.dedupAuditReadout({notificationDedupAudit:{...r,status:'unknown'}}).status,'observed',
    '后端合同允许合法报告额外带 status=unknown');
});

test('合法回执：面板只读展示计数、逐行与假设性判定措辞，不新增控件',t=>{
  const r=receipt(),node=panel(t,{notificationDedupAudit:r}),out=text(node);
  assert.equal(node.tagName,'details');
  assert.equal(node.attrs['data-risk-dedup-status'],'observed');
  assert.equal(node.attrs.id,'risk-notification-dedup-audit');
  assert.match(out,/预留去重只读审计（描述性）/);
  assert.match(out,/diagnosticOnly=true/);assert.match(out,/冷却覆盖仍未知/);
  assert.match(out,/不构成通知、静音、冷却或交易依据/);
  for(const label of ['输入事件','已产出行','无效输入','预留键提供','预留键无效 / 重复','观察到原预留（仅研究）','未知行'])
    assert.match(out,new RegExp(label),'须展示 '+label);
  assert.match(out,/原提醒生命周期/);assert.match(out,/假设性比较场景/);
  assert.match(out,/假设性判定：可入选（未执行）/);
  assert.match(out,/观察到原预留（仅研究）/);
  assert.match(out,/不适用（非假设性行）/);
  assert.match(out,/假设性判定只是同一档案的比较场景/);
  assert.equal(tags(node,'button').length,0,'不得新增按钮或操作入口');
  assert.equal(tags(node,'table').length,1);
});

test('dedupUnknown 的 reason 原样显示，null 不渲染成 0、不展示任何计数',t=>{
  for(const reason of ['NOTIFICATION_DEDUP_AUDIT_VIEW_UNAVAILABLE','NOTIFICATION_DEDUP_AUDIT_CONTRACT_INVALID',
    'NOTIFICATION_DEDUP_AUDIT_SUMMARY_INVALID','NOTIFICATION_DEDUP_AUDIT_VERDICT_INVALID']){
    const got=view.dedupAuditReadout({notificationDedupAudit:unknownReceipt(reason)});
    assert.equal(got.status,'unknown');assert.equal(got.reason,reason);
    assert.equal(got.summary,null);assert.equal(got.rows,null);
    const node=panel(t,{notificationDedupAudit:unknownReceipt(reason)}),out=text(node);
    assert.equal(node.attrs['data-risk-dedup-status'],'unknown');
    assert.match(out,new RegExp('未知 · '+reason));
    assert.match(out,/不展示任何计数、不补零/);
    for(const marker of UNKNOWN_MARKERS)assert.ok(!out.includes(marker),'未知段不得展示 '+marker);
    assert.ok(!out.includes(' 0 '),'不得把 null 写成 0');
  }
});

test('字段缺失、权限标志、状态或枚举被伪造时一律退回可核原因的未知段',t=>{
  const forgeries=[
    ['缺回执',()=>undefined],
    ['回执非对象',()=>'forged'],
    ['schemaVersion',r=>{r.schemaVersion=2;return r;}],
    ['kind',r=>{r.kind='other-audit';return r;}],
    ['diagnosticOnly',r=>{r.diagnosticOnly=false;return r;}],
    ['canTrade',r=>{r.canTrade=true;return r;}],
    ['canNotify',r=>{r.canNotify=true;return r;}],
    ['cooldownCoverage',r=>{r.cooldownCoverage='verified';return r;}],
    ['status 非法',r=>{r.status='observed';return r;}],
    ['多出字段',r=>{r.extra=1;return r;}],
    ['summary 缺字段',r=>{delete r.summary.unknown;return r;}],
    ['summary 多字段',r=>{r.summary.extra=1;return r;}],
    ['rows 非数组',r=>{r.rows=null;return r;}],
    ['reservedKeys 形状',r=>{r.summary.reservedKeys={supplied:null,invalid:0};return r;}],
    ['reservedKeys.supplied 非 null',r=>{r.summary.reservedKeys.supplied=1;return r;}],
    ['reservedKeys.invalid 非 0',r=>{r.summary.reservedKeys.invalid=1;return r;}],
    ['reservedKeys.duplicate 非 0',r=>{r.summary.reservedKeys.duplicate=1;return r;}],
    ['inputEvents 算术',r=>{r.summary.inputEvents+=1;return r;}],
    ['events 算术',r=>{r.summary.events+=1;return r;}],
    ['invalid 算术',r=>{r.summary.invalid+=1;return r;}],
    ['unknown 算术',r=>{r.summary.unknown+=1;return r;}],
    ['reservationObserved 与行不符',r=>{r.summary.reservationObserved=1;return r;}],
    ['计数为负',r=>{r.summary.unknown=-1;return r;}],
    ['计数非整数',r=>{r.summary.inputEvents=1.5;return r;}],
    ['生命周期行多 key',r=>{r.rows[0].key='forged';return r;}],
    ['假设性行缺 key',r=>{delete r.rows[2].key;return r;}],
    ['假设性行 verdict 非 unknown',r=>{r.rows[2].verdict='reservation-observed';return r;}],
    ['假设性行枚举',r=>{r.rows[2].hypotheticalVerdict='deduped';return r;}],
    ['生命周期行枚举',r=>{r.rows[1].kind='ordinary';return r;}],
    ['verdict 枚举',r=>{r.rows[1].verdict='verified';return r;}],
    ['index 越界',r=>{r.rows[1].index=99;return r;}],
    ['index 重复',r=>{r.rows[1].index=r.rows[0].index;return r;}],
    ['index 非整数',r=>{r.rows[1].index=0.5;return r;}],
    ['unknown 形状缺 reason',()=>{const u=unknownReceipt();delete u.reason;return u;}],
    ['unknown 形状 verdict 被改',()=>({...unknownReceipt(),verdict:'reservation-observed'})],
    ['unknown 形状 summary 补零',()=>({...unknownReceipt(),summary:receipt().summary})]
  ];
  for(const [label,forge] of forgeries){
    const r=forge(receipt());
    const got=view.dedupAuditReadout({notificationDedupAudit:r});
    assert.equal(got.status,'unknown',label+' 必须退回未知');
    assert.equal(typeof got.reason,'string',label+' 须带可核原因');
    assert.ok(got.reason.length>0,label+' 原因不得为空');
    assert.equal(got.summary,null);assert.equal(got.rows,null);
    const node=panel(t,{notificationDedupAudit:r}),out=text(node);
    assert.equal(node.attrs['data-risk-dedup-status'],'unknown',label);
    assert.match(out,new RegExp('未知 · '+got.reason.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),label+' 须显示具体原因');
    for(const marker of UNKNOWN_MARKERS)assert.ok(!out.includes(marker),label+' 不得展示 '+marker);
  }
});

test('runtime 缺字段或 runtime 本身缺失时整段未知，不影响其它渲染',t=>{
  for(const runtime of [undefined,null,{}, {privateChannel:'configured'}]){
    const got=view.dedupAuditReadout(runtime);
    assert.equal(got.status,'unknown');
    assert.equal(got.reason,'DEDUP_AUDIT_RECEIPT_UNAVAILABLE');
    const out=text(panel(t,runtime));
    assert.match(out,/DEDUP_AUDIT_RECEIPT_UNAVAILABLE/);
    for(const marker of UNKNOWN_MARKERS)assert.ok(!out.includes(marker));
  }
});
