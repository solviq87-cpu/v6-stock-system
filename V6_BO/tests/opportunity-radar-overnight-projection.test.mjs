import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const SOURCE='public/nova/opportunity-radar.js';
const src=fs.readFileSync(path.join(ROOT,SOURCE),'utf8');

// Minimal DOM sufficient for the real panel renderer (no jsdom / no network).
class El{
 constructor(tag){
  this.tag=tag;this.children=[];this.listeners={};this.value='';this.hidden=false;this.disabled=false;
  this.dataset={};this.className='';this.attributes={};this.textContent='';
  this.classList={add:(...t)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...t])].join(' ');},
   remove:(...t)=>{this.className=this.className.split(/\s+/).filter(x=>x&&!t.includes(x)).join(' ');},
   contains:t=>this.className.split(/\s+/).includes(t)};
 }
 append(...items){for(const i of items){if(i&&typeof i==='object')i.parentNode=this;this.children.push(i);}}
 remove(){if(this.parentNode){const p=this.parentNode;p.children=p.children.filter(x=>x!==this);this.parentNode=null;}}
 insertBefore(item,before){if(item===before)return;item.remove?.();const i=this.children.indexOf(before);this.children.splice(i<0?this.children.length:i,0,item);item.parentNode=this;}
 replaceChildren(...items){for(const c of this.children)if(c&&typeof c==='object')c.parentNode=null;this.children=[];this.append(...items);}
 addEventListener(name,fn){this.listeners[name]=fn;}
 dispatchEvent(event){this.listeners[event.type]?.(event);return true;}
 setAttribute(key,value){this[key]=value;this.attributes[key]=String(value);}
 getAttribute(key){return Object.hasOwn(this.attributes,key)?this.attributes[key]:null;}
 hasAttribute(key){return Object.hasOwn(this.attributes,key);}
 removeAttribute(key){delete this.attributes[key];delete this[key];}
 matches(){return false;}
 get childElementCount(){return this.children.filter(x=>x.tag!=='text').length;}
 get firstElementChild(){return this.children.find(x=>x.tag!=='text');}
 querySelectorAll(selector){
  const all=this.children.flatMap(c=>[c,...(c.querySelectorAll?.('*')||[])]);
  return selector==='*'?all:all.filter(c=>selector.startsWith('.')?c.classList?.contains(selector.slice(1)):c.tag===selector);
 }
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 contains(){return false;}
}
function dom(){
 global.Node=El;
 global.window=new EventTarget();
 const doc=new EventTarget();
 global.document=Object.assign(doc,{createElement:tag=>new El(tag),createElementNS:(_ns,tag)=>new El(tag),
  createTextNode:content=>Object.assign(new El('text'),{textContent:content})});
}
const textOf=el=>[el?.textContent||'',...(el?.children||[]).map(textOf)].join(' ');

function radar(validation){
 const now=Date.parse('2026-01-05T15:00:00+08:00');
 return {schemaVersion:1,scope:'original-journal-observed-candidates',status:'observed',
  day:'2026-01-05',asOf:now,categories:[],system:{unreadCount:1},
  receiver:{status:'available',revision:1,focus:[],preferences:{popup:false,sound:false,desktop:false,minimumPriority:3}},
  ...(validation===undefined?{}:{launchGapHoldoutValidation:validation}),
  items:[{rootSignalId:'a'.repeat(64),readVersion:'1',unread:false,focused:false,
   code:'600001',name:'历史样本',kind:'observed',currentValid:false,currentQuoteAt:null,
   support:[],opposition:[],unknown:[],conditions:[],signalIds:['a'.repeat(64)],history:[],
   sourceConclusions:[],peerCount:null,peerCodes:[],extremaReason:'待核验',
   invalidWhen:'待原规则核对',stage:'观察',strategies:['趋势'],categories:[],sector:'待核验',
   riskLevel:'待独立核验',currentPct:null,firstDiscoveredAt:now,firstPrice:null,
   currentPrice:null,currentQuoteSource:'',changeSinceDiscoveryPct:null,firstSource:'',
   firstQuoteAt:null,lastConfirmedAt:null,observedAt:now,strategyVersion:'',
   scoreReview:null,labEvidence:null,sinceRead:null,executionRestriction:null,
   currentQuoteRecordId:null,peerCodes:[],peerCount:null,signalIds:['a'.repeat(64)]}]};
}
function context(state){
 const controller=new AbortController();
 return {state,role:'edit',readOnlyPreview:true,signal:controller.signal,
  api:async()=>({items:[]}),readPool:(_k,loader)=>loader(),refresh:async()=>true,
  navigate:()=>{},selectStock:()=>{},notify:()=>{},onState:()=>{},controller};
}
async function render(validation){
 dom();
 const {opportunityRadarPanel}=await import('../public/nova/opportunity-radar.js');
 const ctx=context({opportunityRadar:radar(validation)});
 const view=opportunityRadarPanel(ctx,{preview:true});
 const t=textOf(view);
 ctx.controller.abort();
 return t;
}

test('源码门：既有 details 链两条逐字保留，只读投影仅追加其后一行',()=>{
 const lines=src.split('\n');
 const a=lines.findIndex(l=>l.includes("'独立强度、历史有效样本、完整价格路径与校准概率待原研究回执'"));
 const b=lines.findIndex(l=>l.includes("'完整路径最大涨跌 '"));
 assert.ok(a>0&&b===a+1,'既有两条相邻且顺序不变');
 assert.equal(lines[a],"    h('p',{},'独立强度、历史有效样本、完整价格路径与校准概率待原研究回执'),");
 assert.equal(lines[b],"    h('p',{},'完整路径最大涨跌 '+(row.extremaReason||'待核验')+' · 概率暂不输出'),");
 const projection=lines.findIndex(l=>l.includes('data-radar-overnight-projection'));
 assert.equal(projection,b+1,'投影恰好追加在两条之后');
 assert.equal((src.match(/data-radar-overnight-projection/g)||[]).length,1);
 assert.match(lines[projection],/h\('p',\{'data-radar-overnight-projection':'readonly'\}/);
 assert.match(lines[projection],/隔夜、连续下跌及冻结买单压力/);
 assert.match(lines[projection],/launchGapHoldoutValidation\?\.g1/);
 assert.match(lines[projection],/launchGapHoldoutValidation\?\.g2/);
 // 既有渲染顺序：反转、history、提醒记录三段仍在投影之后
 assert.ok(lines.findIndex(l=>l.includes('...(reversal?['))>projection);
 assert.ok(lines.findIndex(l=>l.includes('...row.history.map('))>projection);
 assert.ok(lines.findIndex(l=>l.includes("'提醒记录 '"))>projection);
});

test('retired and missing roles cannot read cached radar rows or register refresh callbacks',async()=>{
 dom();
 const {opportunityRadarPanel}=await import('../public/nova/opportunity-radar.js');
 for(const role of ['view',null]){
  const ctx=context({opportunityRadar:radar(null)});
  ctx.role=role;ctx.canEdit=true;
  ctx.onState=()=>assert.fail('unauthorized subscription');
  ctx.api=()=>assert.fail('unauthorized read');
  const view=opportunityRadarPanel(ctx,{preview:true});
  assert.match(textOf(view),/请先验证本人身份/);
  assert.doesNotMatch(textOf(view),/当日涨跌幅|隔夜、连续下跌及冻结买单压力|雷达关注代码/);
  ctx.controller.abort();
 }
});

test('G3 三态：未验证/已验证/证据不足均从传入数据读取，缺数据写证据不足',async()=>{
 for(const [state,label] of [['unverified','未验证'],['verified','已验证'],['insufficient-evidence','证据不足']]){
  const t=await render({g1:state,g2:state});
  assert.match(t,/隔夜风险（只读投影）/);
  assert.ok(t.includes('G1 编排入口 '+label),state);
  assert.ok(t.includes('G2 六类指标样本外验证 '+label),state);
  assert.match(t,/隔夜、连续下跌及冻结买单压力/);
  assert.match(t,/不补零、不输出上涨概率或收益/);
 }
 const missing=await render(undefined);
 assert.ok(missing.includes('G1 编排入口 证据不足'));
 assert.ok(missing.includes('G2 六类指标样本外验证 证据不足'));
 const partial=await render({g1:'verified'});
 assert.ok(partial.includes('G1 编排入口 已验证'));
 assert.ok(partial.includes('G2 六类指标样本外验证 证据不足'));
});

test('G3 既有渲染顺序未变且不产生收益/上涨概率文本',async()=>{
 const t=await render({g1:'verified',g2:'verified'});
 const a=t.indexOf('独立强度、历史有效样本');
 const b=t.indexOf('完整路径最大涨跌');
 const c=t.indexOf('隔夜风险（只读投影）');
 const d=t.indexOf('提醒记录');
 assert.ok(a>=0&&b>a&&c>b&&d>c,'details 链既有顺序保持');
 assert.match(t,/概率暂不输出/);
 assert.doesNotMatch(t,/上涨概率为|预期收益|收益率承诺/);
});
