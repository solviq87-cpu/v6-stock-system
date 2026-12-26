import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const path=require('node:path');
const script=fs.readFileSync(path.join(import.meta.dirname,'../public/assets/complete-workbench.js'),'utf8');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const {projectPatternEnvironmentQuality}=require('../src/core/research-pattern-candidates');
// vm / DOM harness copied from complete-workbench-multi-window-display.test.mjs:8-50.
const make=(n=110)=>({source:'simulated',asOf:'2026-11-05',stocks:['600001','000001'].map((symbol,j)=>({symbol,bars:Array.from({length:n},(_,i)=>{const close=10+j+i*.02;return {date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),open:close,high:close*1.01,low:close*.99,close,volume:100000};})}))});
// archives() fixture copied from dtl-pattern-environment-quality.test.js:7-25.
function archives(){
 const dates=Array.from({length:25},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
 const labels=i=>[1,3,5,10,20].map(h=>i+h<25
  ?{horizon:h,state:'available-price-change',priceChangePct:h}
  :{horizon:h,state:'immature-at-archive-cutoff',priceChangePct:null});
 const pub={rows:dates.map((date,i)=>({date,labels:labels(i),candidates:[
  {id:'research/n-reversal',status:'fail'},
  {id:'research/web-box-break-close',status:i>=21?'pass':'fail'},
  {id:'research/old-duck-head',status:'unknown'}]}))};
 const nat={rows:dates.map((date,i)=>({date,labels:labels(i),patterns:[
  {id:'fourteen/volume-left-peak',status:'unknown'},
  {id:'fourteen/ma-glue-break',status:i>=21?'pass':'fail'}]}))};
 const pairs=dates.slice(1).map(date=>({date,
  shanghai:{priceChangePct:1,sign:'up'},shenzhen:{priceChangePct:1,sign:'up'}}));
 return {nativeArchive:nat,publicArchive:pub,indexArchive:{computed:{derivedPairs:pairs}}};
}
// The real 80-series workbench receipt, with the caller-supplied archives.
const backend=runCompleteWorkbench({history:make(),patternEnvironmentArchives:archives()});
const sample=backend.patternEnvironmentQuality;
const existing={
 selectionEvidence:backend.selectionEvidence,
 publicRuleForwardAudit:{status:'evaluated',configuration:{horizons:[1]},
  rules:[{id:'rule-x',label:'规则X',byHorizon:{1:{signals:1,modeled:1,averageNetReturnPct:null,winRatePct:null}}}]},
 eightPointFlow:backend.eightPointFlow,
 multiWindowValidation:{schemaVersion:1,mode:'offline-multi-window-validation',status:'unavailable',
  canTrade:false,verifiedLive:false,weightsChanged:false,reason:'样本不足以容纳预热期、隔离期和所有样本外窗口'}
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
 ids.payload.value=JSON.stringify(optIn?{history:make(),patternEnvironmentArchives:archives()}:{history:make()});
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
 const section=h.document.getElementById('patternEnvironmentQualitySummary');
 assert.ok(section,'形态环境只读展示必须出现在原完整工作台页面');
 return {h,section,all:flatten(section).join(' | ')};
}
function tags(node,name){const out=[];(function go(n){if(!(n instanceof Element))return;if(n.tag===name)out.push(n);for(const c of n.children||[])go(c);})(node);return out;}
const order=['historicalSelection','publicRuleAuditSummary','eightPointSummary','multiWindowValidationSummary','patternEnvironmentQualitySummary'];
// WB-114: the original cleanup list gained exactly one appended id.
const cleanupIds=[...order,'costStressSummary'];

test('原完整工作台展示真实 80 段回执的形态、逐日环境与单元格描述',async()=>{
 assert.ok(backend.finalEvaluation80,'真实工作台 80 段回执');
 assert.equal(sample.status,'observed');
 assert.equal(sample.patterns.length,5);
 assert.equal(sample.cells.main.length,150);
 assert.equal(sample.cells.sensitivity.length,150);
 const {h,section,all}=await display({...existing,patternEnvironmentQuality:sample});
 assert.match(all,/形态命中质量按预先声明市场环境分层 · 只读描述性投影/);
 assert.match(all,/不认证统计优势，不生成交易结论、晋级或通知入口/);
 assert.match(all,/投影状态 observed｜模式 pattern-environment-quality｜定义版本 dtl32h-pattern-environment-v1/);
 assert.match(all,/交易资格 否（canTrade:false）｜实盘核验 否（verifiedLive:false）｜统计优势认证 否（statisticalAdvantageVerified:false）/);
 assert.match(all,/主口径定义：sign of compounded/);
 assert.match(all,/敏感性定义：same-day pair/);
 assert.match(all,/观察期限 1、3、5、10、20 日/);
 assert.match(all,/形态形成行 25｜指数派生对 24｜样本 2026-01-01 → 2026-01-25｜形态数 5｜逐日环境数 25｜重叠窗口 true｜独立样本量 未知/);
 for(const p of sample.patterns)assert.match(all,new RegExp('形态 '+p.id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'｜状态计数：'));
 assert.match(all,/逐日环境投影（主口径 \/ 累计涨跌 \/ 敏感性，仅只读描述）/);
 assert.match(all,/2026-01-01｜主口径 unknown｜累计涨跌 未知｜使用派生对 0｜敏感性 unknown/);
 assert.match(all,/2026-01-21｜主口径 up/);assert.match(all,/敏感性 both-up/);
 assert.match(all,/主口径单元格 150 格/);assert.match(all,/敏感性口径单元格 150 格/);
 assert.match(all,/有形态行 /);assert.match(all,/可用标签 /);assert.match(all,/未成熟 /);
 assert.match(all,/形态 fourteen\/ma-glue-break｜状态 pass｜环境 up｜期限 1 日/);
 assert.match(all,/均值 未知｜中位数 未知/);
 assert.match(all,/单元格为重叠窗口下的描述性计数与均值\/中位数投影，独立样本量为未知/);
 assert.equal(tags(section,'button').length,0);
 assert.equal(tags(section,'a').length,0);
 assert.equal(tags(section,'select').length,0);
 assert.equal(tags(section,'input').length,0);
 assert.equal(tags(section,'details').length,2);
 assert.doesNotMatch(all,/已认证统计优势|统计优势已验证|提交订单|立即交易|发送通知|可交易结论|晋级入口/);
 // The four original renders keep their own sections, order and wording.
 assert.deepEqual(h.afterLog,order);
 for(const id of order.slice(0,4))assert.ok(h.document.getElementById(id),id);
 assert.match(flatten(h.document.getElementById('publicRuleAuditSummary')).join(' | '),/规则X/);
 assert.match(flatten(h.document.getElementById('multiWindowValidationSummary')).join(' | '),/离线多窗口样本外评估 · 只读研究/);
 assert.equal(h.calls.length,1,'不得新增请求');
 assert.equal(h.calls[0].url,'/api/research/complete-run');
 assert.equal((script.match(/await fetch\(/g)||[]).length,1);
 assert.ok(!script.includes('innerHTML'));
 assert.ok(!script.includes('setTimeout')&&!script.includes('setInterval'));
});

test('opt-in 载荷仍经原 /api/research/complete-run 发出',async()=>{
 const h=harness({...existing,patternEnvironmentQuality:sample},true);
 await h.ids.completeRun.trigger('click');
 const body=JSON.parse(h.calls[0].options.body);
 assert.ok(body.patternEnvironmentArchives.nativeArchive.rows.length===25);
 assert.equal(h.calls[0].options.headers.Authorization,'Bearer private-test-token');
 assert.ok(h.document.getElementById('patternEnvironmentQualitySummary'));
});

test('projectPatternEnvironmentQuality({}) invalid 分支保留 reason 且 cells 空不补零',async()=>{
 const invalid=projectPatternEnvironmentQuality({});
 assert.equal(invalid.status,'invalid');
 assert.equal(invalid.reason,'archive-rows-missing');
 assert.deepEqual(invalid.cells.main,[]);
 assert.deepEqual(invalid.cells.sensitivity,[]);
 const {section,all}=await display({...existing,patternEnvironmentQuality:invalid});
 assert.match(all,/投影状态 invalid/);
 assert.match(all,/原因 archive-rows-missing/);
 assert.match(all,/保留不可用原因，不补零/);
 assert.match(all,/主口径\/敏感性单元格为空数组，不补零、不生成单元格描述/);
 assert.equal(tags(section,'details').length,0);
 assert.equal(tags(section,'button').length,0);
 assert.doesNotMatch(all,/形态形成行 25｜指数派生对 24|主口径定义：|口径单元格 150 格/);
 assert.doesNotMatch(all,/均值 0%|中位数 0%|形态行 0｜可用标签 0｜未成熟 0/);
});

test('伪造 flags、枚举或非有限值一律整段未知并给出可核原因',async()=>{
 const cases=[
  ['canTrade 伪造',c=>{c.canTrade=true;},'canTrade/verifiedLive/statisticalAdvantageVerified 标志不符'],
  ['统计优势标志伪造',c=>{c.statisticalAdvantageVerified=true;},'canTrade/verifiedLive/statisticalAdvantageVerified 标志不符'],
  ['verifiedLive 伪造',c=>{c.verifiedLive=true;},'canTrade/verifiedLive/statisticalAdvantageVerified 标志不符'],
  ['状态枚举伪造',c=>{c.status='certified';},'状态 certified 未按 observed/invalid 判定'],
  ['formationRows 非有限',c=>{c.formationRows=NaN;},'formationRows/indexPairs 缺失或非有限'],
  ['独立样本量伪造',c=>{c.independentSamples=25;},'independentSamples 必须为 null（不生成独立样本量）'],
  ['形态计数非有限',c=>{c.patterns[0].counts.pass='x';},'patterns[0].counts.pass 缺失或非有限'],
  ['逐日环境累计非有限',c=>{c.environmentByDate[20].mainCumulativePct=Infinity;},'environmentByDate[20].mainCumulativePct 缺失或非有限'],
  ['单元格均值非有限',c=>{c.cells.main[0].meanPct=Infinity;},'cells.main[0].meanPct 缺失或非有限'],
  ['cells 类型不符',c=>{c.cells.sensitivity=null;},'patterns/environmentByDate/cells.main/cells.sensitivity 缺失或类型不符']
 ];
 for(const [name,poison,why] of cases){
  const copy=structuredClone(sample);poison(copy);
  const {section,all}=await display({...existing,patternEnvironmentQuality:copy});
  assert.match(all,/投影状态 未知｜形态、逐日环境与单元格证据 未知｜未知\/未评估；原因 /,name);
  assert.match(all,new RegExp(why.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),name);
  assert.doesNotMatch(all,/形态形成行 25｜指数派生对 24|主口径定义：|口径单元格 150 格/,name);
  assert.equal(tags(section,'details').length,0,name);
  assert.equal(tags(section,'button').length,0,name);
 }
});

test('readout 缺席时既有四个 render 与清理列表不受影响且不新增请求',async()=>{
 const h=harness({...existing});
 await h.ids.completeRun.trigger('click');
 assert.equal(h.document.getElementById('patternEnvironmentQualitySummary'),null);
 assert.deepEqual(h.afterLog,order.slice(0,4));
 for(const id of order.slice(0,4))assert.ok(h.document.getElementById(id),id);
 assert.equal(h.calls.length,1);
 assert.equal(h.calls[0].url,'/api/research/complete-run');
 const cleanup=script.match(/for\(const id of \[([^\]]*)\]\)/)[1];
 assert.deepEqual(cleanup.split(',').map(s=>s.trim().replace(/^'|'$/g,'')),cleanupIds);
});

test('paper 动作不残留形态环境展示且不新增请求、定时器或 innerHTML',async()=>{
 const h=harness({...existing,patternEnvironmentQuality:sample});
 await h.ids.completeRun.trigger('click');
 assert.ok(h.document.getElementById('patternEnvironmentQualitySummary'));
 await h.ids.paperRead.trigger('click');
 assert.equal(h.document.getElementById('patternEnvironmentQualitySummary'),null);
 assert.equal(h.calls[1].url,'/api/research/paper-account');
 assert.equal(h.calls.length,2);
 assert.ok(!script.includes('innerHTML'));
 assert.ok(!script.includes('setTimeout')&&!script.includes('setInterval'));
});
