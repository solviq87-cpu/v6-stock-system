import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const path=require('node:path');
const script=fs.readFileSync(path.join(import.meta.dirname,'../public/assets/complete-workbench.js'),'utf8');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const make=(n=110)=>({source:'simulated',asOf:'2026-11-05',stocks:['600001','000001'].map((symbol,j)=>({symbol,bars:Array.from({length:n},(_,i)=>{const close=10+j+i*.02;return {date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),open:close,high:close*1.01,low:close*.99,close,volume:100000};})}))});
// The report rendered here is the real workbench result over the same history.
const backend=runCompleteWorkbench({history:make(),includeMultiWindowValidation:true,
  multiWindowOptions:{windows:2,testDays:12}});
const sample=backend.multiWindowValidation;
const existing={
  selectionEvidence:backend.selectionEvidence,
  publicRuleForwardAudit:{status:'evaluated',configuration:{horizons:[1]},
   rules:[{id:'rule-x',label:'规则X',byHorizon:{1:{signals:1,modeled:1,averageNetReturnPct:null,winRatePct:null}}}]},
  eightPointFlow:{asOf:'2026-11-05',coverage:{codeConnected:8,externalAccepted:0},
   workstreams:[{id:'market',label:'行情双源',status:'unavailable',unresolved:[]}],dimensions:{}}
};
class Element{
 constructor(tag='div'){this.tag=tag;this.children=[];this.handlers={};this.textContent='';this.checked=false;this.value='';this.hidden=false;this.disabled=false;}
 append(...children){this.children.push(...children);}
 after(node){this.afterNode=node;}
 replaceChildren(...children){this.children=children;}
 remove(){this.removed=true;}
 addEventListener(type,callback){this.handlers[type]=callback;}
 trigger(type){return this.handlers[type]?.();}
}
function text(node){return typeof node==='string'?node:(node?.textContent||'');}
function flatten(node,out=[]){
 if(!(node instanceof Element))return out;
 out.push(node.textContent||'');
 for(const child of node.children||[])flatten(child,out);
 return out;
}
function harness(result,optIn=false){
 const ids=Object.fromEntries(['completeRun','paperAppend','paperRead','completeStatus','completeOutput',
  'completeSummary','payload','paperAccountId','token','publicRuleAuditEnabled'].map(id=>[id,new Element()]));
 const created=[],afterLog=[],calls=[];
 ids.payload.value=JSON.stringify(optIn?{history:make(),includeMultiWindowValidation:true,multiWindowOptions:{windows:2,testDays:12}}:{history:make()});
 ids.token.value='private-test-token';
 ids.completeSummary.after=node=>{afterLog.push(node.id);};
 const document={getElementById(id){return ids[id]||created.find(e=>e.id===id&&!e.removed)||null;},
  createElement(tag){const e=new Element(tag);created.push(e);return e;}};
 const fetch=async(url,options)=>{calls.push({url,options});return {json:async()=>({ok:true,result})};};
 vm.runInNewContext(script,{document,fetch});
 return {ids,created,afterLog,calls,document};
}
async function display(result){
 const h=harness(result);
 await h.ids.completeRun.trigger('click');
 const section=h.document.getElementById('multiWindowValidationSummary');
 assert.ok(section,'多窗口只读展示必须出现在原工作台页面');
 return {h,section,all:flatten(section).join(' | ')};
}
function tags(node,name){const out=[];(function go(n){if(!(n instanceof Element))return;if(n.tag===name)out.push(n);for(const c of n.children||[])go(c);})(node);return out;}

test('原工作台展示后端真实多窗口报告的配置、摘要、逐窗口与限制文案',async()=>{
 assert.ok(sample&&sample.folds?.length===2);
 const {h,section,all}=await display({...existing,multiWindowValidation:sample});
 assert.match(all,/离线多窗口样本外评估 · 只读研究/);
 assert.match(all,/不认证增益，不生成交易信号、晋级或通知入口/);
 assert.match(all,/否（canTrade:false）/);
 assert.match(all,/样本外窗口数 2｜摘要窗口数 2/);
 assert.match(all,new RegExp('数据指纹 '+sample.dataset.sha256));
 assert.match(all,/配置：windows 2｜testDays 12｜gapDays 1/);
 assert.match(all,/压力倍数（佣金 2／滑点 2／卖出税 1／过户费 1）/);
 assert.match(all,/平均收益 /);assert.match(all,/压力平均收益 /);
 assert.match(all,/最差收益 /);assert.match(all,/最差回撤 /);
 assert.match(all,/正收益窗口 /);assert.match(all,/已平仓笔数 /);
 assert.match(all,/压力正收益窗口 /);
 for(const fold of sample.folds){
  assert.match(all,new RegExp(fold.startDate+' → '+fold.endDate));
  assert.match(all,new RegExp('隔离日 '+fold.embargoDays));
 }
 assert.match(all,/基准收益 /);assert.match(all,/压力收益 /);assert.match(all,/收益差 /);
 assert.match(all,/阻断订单 /);assert.match(all,/警告：/);
 assert.match(all,/时点成分与原报告限制/);
 for(const limit of sample.limitations)assert.match(all,new RegExp(limit.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.equal(tags(section,'button').length,0);
 assert.equal(tags(section,'a').length,0);
 assert.doesNotMatch(all,/已认证增益|认证收益优势|提交订单|立即交易|发送通知/);
 // The three original render calls keep their own sections and order.
 assert.ok(h.document.getElementById('historicalSelection'));
 assert.ok(h.document.getElementById('publicRuleAuditSummary'));
 assert.ok(h.document.getElementById('eightPointSummary'));
 assert.deepEqual(h.afterLog,['historicalSelection','publicRuleAuditSummary','eightPointSummary','multiWindowValidationSummary']);
 assert.match(flatten(h.document.getElementById('publicRuleAuditSummary')).join(' | '),/规则X/);
 assert.match(flatten(h.document.getElementById('eightPointSummary')).join(' | '),/行情双源/);
 assert.equal(h.calls[0].url,'/api/research/complete-run');
});

test('交互工作台 opt-in 载荷经原 /api/research/complete-run 发出',async()=>{
 const h=harness({...existing,multiWindowValidation:sample},true);
 await h.ids.completeRun.trigger('click');
 const body=JSON.parse(h.calls[0].options.body);
 assert.equal(body.includeMultiWindowValidation,true);
 assert.deepEqual(body.multiWindowOptions,{windows:2,testDays:12});
 assert.equal(h.calls[0].options.headers.Authorization,'Bearer private-test-token');
 assert.ok(h.document.getElementById('multiWindowValidationSummary'));
});

test('unavailable 报告保留 reason 且全部数值保持未知，不填零',async()=>{
 const {section,all}=await display({...existing,multiWindowValidation:{schemaVersion:1,
  mode:'offline-multi-window-validation',status:'unavailable',canTrade:false,
  verifiedLive:false,weightsChanged:false,reason:'样本不足以容纳预热期、隔离期和所有样本外窗口'}});
 assert.match(all,/评估状态 unavailable/);
 assert.match(all,/样本不足以容纳预热期、隔离期和所有样本外窗口/);
 assert.match(all,/窗口数、配置、摘要与逐窗口收益\/回撤\/胜率证据：未知/);
 assert.match(all,/样本外窗口数 未知｜摘要窗口数 未知｜数据指纹 未知/);
 assert.match(all,/配置：windows 未知｜testDays 未知｜gapDays 未知/);
 assert.match(all,/平均收益 未知｜压力平均收益 未知｜最差收益 未知｜最差回撤 未知/);
 assert.match(all,/正收益窗口 未知｜已平仓笔数 未知｜压力正收益窗口 未知/);
 assert.match(all,/否（canTrade:false）/);
 assert.equal(tags(section,'button').length,0);
 assert.equal(tags(section,'details').length,0);
 assert.doesNotMatch(all,new RegExp(sample.dataset.sha256));
 assert.doesNotMatch(all,/摘要：平均收益 0%|已平仓笔数 0｜/);
});

test('缺项或非有限值逐字段保持未知，不伪造零或压力倍数',async()=>{
 // Copy the original report, then remove / poison declared fields only.
 const copy=structuredClone(sample);
 delete copy.configuration.windows;copy.configuration.testDays=NaN;
 copy.configuration.stress.commissionMultiplier=Infinity;
 copy.summary.averageReturnPct='bad';delete copy.summary.closedTrades;
 copy.dataset.sha256=null;copy.limitations=[];
 copy.folds[0].baseline.returnPct=Infinity;copy.folds[0].stress.returnPct=null;
 copy.folds[0].stressReturnDeltaPctPoints=NaN;copy.folds[0].embargoDays=undefined;
 copy.folds[0].blockedOrders='x';copy.folds[0].warnings=null;
 copy.folds[0].startDate=null;
 const {section,all}=await display({...existing,multiWindowValidation:copy});
 const firstFold=flatten(tags(section,'details')[0]).join(' | ');
 assert.doesNotMatch(firstFold,/基准收益 0%|隔离日 0｜|阻断订单 0｜|收益差 0 个百分点/);
 assert.match(all,/配置：windows 未知｜testDays 未知/);
 assert.match(all,/压力倍数（佣金 未知／滑点 2/);
 assert.match(all,/数据指纹 未知/);
 assert.match(all,/平均收益 未知｜压力平均收益 /);
 assert.match(all,/已平仓笔数 未知/);
 assert.match(all,/未知 → /);
 assert.match(all,/隔离日 未知/);
 assert.match(all,/基准收益 未知｜压力收益 未知｜收益差 未知 个百分点/);
 assert.match(all,/阻断订单 未知｜警告：未知/);
 assert.doesNotMatch(all,/摘要：平均收益 0%|已平仓笔数 0｜/);
 assert.match(all,/时点成分与原报告限制/);
});

test(' readout 缺席时既有三个 render 仍执行且无新增展示',async()=>{
 const h=harness({...existing});
 await h.ids.completeRun.trigger('click');
 assert.equal(h.document.getElementById('multiWindowValidationSummary'),null);
 assert.ok(h.document.getElementById('historicalSelection'));
 assert.ok(h.document.getElementById('publicRuleAuditSummary'));
 assert.ok(h.document.getElementById('eightPointSummary'));
 assert.deepEqual(h.afterLog,['historicalSelection','publicRuleAuditSummary','eightPointSummary']);
});

test('paper 动作不残留多窗口展示且不新增交易入口',async()=>{
 const h=harness({...existing,multiWindowValidation:sample});
 await h.ids.completeRun.trigger('click');
 assert.ok(h.document.getElementById('multiWindowValidationSummary'));
 await h.ids.paperRead.trigger('click');
 assert.equal(h.document.getElementById('multiWindowValidationSummary'),null);
 assert.equal(h.calls[1].url,'/api/research/paper-account');
});
