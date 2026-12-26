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
// history()/payload fixture copied from tests/eight-core-opportunity-workbench.test.js:4-6.
const day='2026-11-27',asOf=Date.parse(day+'T15:20:00+08:00');
function history(source='imported'){
 return {source,asOf:day,provider:'declared-source',stocks:[{symbol:'600001',market:'main',priceBasis:'unadjusted',
  bars:Array.from({length:70},(_,i)=>{
   const d=new Date(Date.parse(day+'T00:00:00Z')-(69-i)*86400000).toISOString().slice(0,10),
    c=i>=65?10.22+(i-65)*.002:10+(i%3)*.03;
   return {date:d,open:c-.01,close:c,high:i>=65?c+.015:10.3,low:i>=65?c-.02:9.9,
    volume:i>=65?600000:1000000,priceBasis:'unadjusted',closed:true,isST:false,suspended:false,tradable:true,
    knownAt:Date.parse(d+'T15:05:00+08:00'),factorsPublishedAt:d+'T15:10:00+08:00',
    factors:{trendScore:72,riskScore:20}};})}]};
}
// Both states are the real workbench receipts over the declared fixture.
const backend=runCompleteWorkbench({history:history(),
 eightCoreOpportunityResearch:{asOf,compareDynamic:true,replayEarly:true}});
const sample=backend.eightCoreOpportunityReview;
const unavailable=runCompleteWorkbench({history:history('fixture'),
 eightCoreOpportunityResearch:{asOf}}).eightCoreOpportunityReview;
const existing={
 selectionEvidence:backend.selectionEvidence,
 publicRuleForwardAudit:{status:'evaluated',configuration:{horizons:[1]},
  rules:[{id:'rule-x',label:'规则X',byHorizon:{1:{signals:1,modeled:1,averageNetReturnPct:null,winRatePct:null}}}]},
 eightPointFlow:backend.eightPointFlow,
 multiWindowValidation:{schemaVersion:1,mode:'offline-multi-window-validation',status:'unavailable',
  canTrade:false,verifiedLive:false,weightsChanged:false,reason:'样本不足以容纳预热期、隔离期和所有样本外窗口'},
 patternEnvironmentQuality:projectPatternEnvironmentQuality({})
};
// vm / DOM harness copied from complete-workbench-multi-window-display.test.mjs:22-50.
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
function harness(result){
 const ids=Object.fromEntries(['completeRun','paperAppend','paperRead','completeStatus','completeOutput',
  'completeSummary','payload','paperAccountId','token','publicRuleAuditEnabled'].map(id=>[id,new Element()]));
 const created=[],afterLog=[],calls=[];
 ids.payload.value=JSON.stringify({history:history(),
  eightCoreOpportunityResearch:{asOf,compareDynamic:true,replayEarly:true}});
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
 const section=h.document.getElementById('eightCoreOpportunityReviewSummary');
 return {h,section,all:section?flatten(section).join(' | '):''};
}
function tags(node,name){const out=[];(function go(n){if(!(n instanceof Element))return;if(n.tag===name)out.push(n);for(const c of n.children||[])go(c);})(node);return out;}
const five=['historicalSelection','publicRuleAuditSummary','eightPointSummary',
 'multiWindowValidationSummary','patternEnvironmentQualitySummary'];
// WB-114: the original cleanup list gained exactly one appended id.
const cleanupIds=[...five,'costStressSummary'];
const order=['historicalSelection','publicRuleAuditSummary','eightPointSummary',
 'multiWindowValidationSummary','eightCoreOpportunityReviewSummary','patternEnvironmentQualitySummary'];
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

test('原完整工作台展示真实八大核心机会研究回执的 rows、dynamicComparison、replay 与 flags',async()=>{
 assert.equal(sample.status,'research-only');
 assert.equal(sample.rows.length,1);
 const {h,section,all}=await display({...existing,eightCoreOpportunityReview:sample});
 assert.ok(section,'八大核心机会研究只读回执必须出现在原完整工作台页面');
 assert.match(all,/八大核心机会研究 · 只读描述性回执/);
 assert.match(all,/不认证效果或独立样本，不生成交易、通知或晋级入口/);
 assert.match(all,/回执状态 research-only｜schemaVersion 1｜交易日 2026-11-27/);
 assert.match(all,/决策时点\(epoch ms\) 1795764000000｜来源 imported｜提供方 declared-source/);
 assert.match(all,/标志：researchOnly true｜verifiedLive false｜effectVerified false｜canTrade false｜canNotify false｜canTrain false｜weightsChanged false｜autoPromotion false/);
 assert.match(all,/覆盖：输入 1｜合格输入 1｜早期机会已评 1｜板块轮动已评 0｜动态比较已评 0/);
 assert.match(all,/逐行研究证据 1 行/);
 assert.match(all,/逐行 1 · 600001｜原始分 29\.52｜原可交易资格 false｜输入状态 declared-unverified/);
 assert.match(all,/策略研究 unknown｜早期机会 observed-unverified｜板块轮动 unknown/);
 assert.match(all,/早期观察指标：距压力 0\.7039%｜当日收益 0\.0196%｜5日收益 1\.9741%｜回撤 3\.8835%/);
 assert.match(all,/解释模式 research-only｜命中研究规则 4 项｜playbook:trend_pullback、playbook:momentum_acceleration、pattern:early_pre_breakout、pattern:early_macd_near_zero/);
 assert.match(all,/观察生命周期：阶段 observe｜最近出现 2026-11-27｜连续命中 1｜漏观察 0｜确认 false｜评估时点\(epoch ms\) 1795764000000/);
 assert.match(all,/动态策略比较 unavailable｜原因 缺少明确交易日历或历史时点股票池｜逐单、逐笔与收益证据 未知（不补零、不认证增益）/);
 assert.match(all,/早期机会回放 unavailable｜原因 explicit-exchange-calendar-required｜回放股票与期限证据 未知（不补零）/);
 assert.match(all,/不认证独立样本外优势/);
 assert.equal(tags(section,'button').length,0);
 assert.equal(tags(section,'a').length,0);
 assert.equal(tags(section,'select').length,0);
 assert.equal(tags(section,'input').length,0);
 assert.equal(tags(section,'details').length,1);
 assert.doesNotMatch(all,/已认证效果|胜率 [0-9]|probability|提交订单|立即交易|发送通知|可晋级/);
 // The five original renders keep their own sections, order and wording.
 assert.deepEqual(h.afterLog,order);
 for(const id of five)assert.ok(h.document.getElementById(id),id);
 assert.match(flatten(h.document.getElementById('publicRuleAuditSummary')).join(' | '),/规则X/);
 assert.match(flatten(h.document.getElementById('multiWindowValidationSummary')).join(' | '),/离线多窗口样本外评估 · 只读研究/);
 assert.match(flatten(h.document.getElementById('patternEnvironmentQualitySummary')).join(' | '),/投影状态 invalid/);
 assert.equal(h.calls.length,1,'不得新增请求');
 assert.equal(h.calls[0].url,'/api/research/complete-run');
 assert.equal((script.match(/await fetch\(/g)||[]).length,1);
 assert.ok(!script.includes('innerHTML'));
 assert.ok(!script.includes('setTimeout')&&!script.includes('setInterval'));
});

test('渲染列表包含 eightCoreOpportunityReview 只读 renderer 调用且不改取值与既有顺序',()=>{
 assert.match(script,/renderEightCoreOpportunityReview\(result\.eightCoreOpportunityReview\);/);
 assert.match(script,/const result=data\.result\|\|data/);
 const calls=['renderSelection(result.selectionEvidence);','renderForwardAudit(result.publicRuleForwardAudit);',
  'renderEightPointFlow(result.eightPointFlow);','renderMultiWindowValidation(result.multiWindowValidation);',
  'renderEightCoreOpportunityReview(result.eightCoreOpportunityReview);',
  'renderPatternEnvironmentQuality(result.patternEnvironmentQuality);',
  'renderCostStress(result.costStress);'];
 const positions=calls.map(c=>script.indexOf(c));
 for(const p of positions)assert.ok(p>=0);
 assert.deepEqual([...positions].sort((a,b)=>a-b),positions);
});

test('unavailable 回执保留 reason 且全部证据未知，不补零或写成确定结论',async()=>{
 assert.equal(unavailable.status,'unavailable');
 const {h,section,all}=await display({...existing,eightCoreOpportunityReview:unavailable});
 assert.ok(section);
 assert.match(all,/回执状态 unavailable｜schemaVersion 未声明｜原因 explicit-imported-research-required/);
 assert.match(all,/逐行研究、覆盖、动态比较、早期回放与生命周期证据：未知（保留不可用原因，不补零、不生成确定结论）/);
 assert.match(all,/研究专用（researchOnly）：不可交易、不可通知、不可训练、不改正式权重、不自动晋级/);
 assert.match(all,/标志：researchOnly true｜verifiedLive false/);
 assert.doesNotMatch(all,/回执状态 research-only｜schemaVersion|逐行 1 ·|覆盖：输入 1|动态策略比较 unavailable｜原因 缺少/);
 assert.doesNotMatch(all,/覆盖：输入 0|逐行研究证据 0 行|schemaVersion 0｜/);
 assert.equal(tags(section,'details').length,0);
 assert.equal(tags(section,'button').length,0);
 assert.equal(tags(section,'a').length,0);
 assert.deepEqual(h.afterLog,order);
 assert.equal(h.calls.length,1);
});

test('缺字段、类型/枚举/伪造 flags、逐行非有限值或晚于时点一律整段未知并给出可核原因',async()=>{
 const cases=[
  ['schemaVersion 伪造',c=>{c.schemaVersion=2;},'schemaVersion 缺失或不等于 1'],
  ['状态枚举伪造',c=>{c.status='certified';},'状态 certified 未按 research-only/unavailable 判定'],
  ['canTrade 伪造',c=>{c.canTrade=true;},'weightsChanged/autoPromotion 标志不符'],
  ['缺 autoPromotion',c=>{delete c.autoPromotion;},'weightsChanged/autoPromotion 标志不符'],
  ['缺 tradeDate',c=>{delete c.tradeDate;},'tradeDate 缺失或格式不符'],
  ['asOf 非有限',c=>{c.asOf=Infinity;},'asOf 缺失或非有限'],
  ['时点晚于同日收盘',c=>{c.asOf=Date.parse('2026-11-28T09:00:00+08:00');},'asOf 不属于 tradeDate 同日收盘决策时点'],
  ['rows 类型不符',c=>{c.rows={};},'rows 缺失或类型不符'],
  ['rows[0].originalScore 非有限',c=>{c.rows[0].originalScore=NaN;},'rows[0].originalScore 缺失或非有限'],
  ['rows[0].earlyResearch 指标非有限',c=>{c.rows[0].earlyResearch.metrics.dayReturnPct=Infinity;},
   'rows[0].earlyResearch.metrics.dayReturnPct 缺失或非有限'],
  ['rows[0].lifecycle 时点晚于 asOf',c=>{c.rows[0].lifecycle.evaluatedAt=c.asOf+1;},
   'rows[0].lifecycle.evaluatedAt 缺失、非有限或晚于回执 asOf'],
  ['coverage 非有限',c=>{c.coverage.qualified='x';},'coverage.qualified 缺失或非有限'],
  ['replay 状态伪造',c=>{c.replay.status='certified';},'replay 状态 certified 未按 descriptive-replay/unavailable 判定'],
  ['dynamicComparison 原因缺失',c=>{delete c.dynamicComparison.reason;},
   'dynamicComparison.unavailable 原因缺失或类型不符']
 ];
 for(const [name,poison,why] of cases){
  const copy=structuredClone(sample);poison(copy);
  const {section,all}=await display({...existing,eightCoreOpportunityReview:copy});
  assert.ok(section,name);
  assert.match(all,/回执状态 未知｜逐行研究、覆盖、动态比较、早期回放与生命周期证据 未知｜未知\/未评估；原因 /,name);
  assert.match(all,new RegExp(escape(why)),name);
  assert.doesNotMatch(all,/回执状态 research-only｜schemaVersion|逐行 1 ·|覆盖：输入 1|动态策略比较 unavailable/,name);
  assert.equal(tags(section,'details').length,0,name);
  assert.equal(tags(section,'button').length,0,name);
 }
});

test('readout 缺席时既有五段 render 与清理列表不受影响且不新增请求',async()=>{
 const h=harness({...existing});
 await h.ids.completeRun.trigger('click');
 assert.equal(h.document.getElementById('eightCoreOpportunityReviewSummary'),null);
 assert.deepEqual(h.afterLog,five);
 for(const id of five)assert.ok(h.document.getElementById(id),id);
 assert.equal(h.calls.length,1);
 assert.equal(h.calls[0].url,'/api/research/complete-run');
 const cleanup=script.match(/for\(const id of \[([^\]]*)\]\)/)[1];
 assert.deepEqual(cleanup.split(',').map(s=>s.trim().replace(/^'|'$/g,'')),cleanupIds);
});

test('opt-in 载荷仍经原 /api/research/complete-run 发出且不新增请求',async()=>{
 const h=harness({...existing,eightCoreOpportunityReview:sample});
 await h.ids.completeRun.trigger('click');
 const body=JSON.parse(h.calls[0].options.body);
 assert.equal(body.eightCoreOpportunityResearch.asOf,asOf);
 assert.equal(body.eightCoreOpportunityResearch.compareDynamic,true);
 assert.equal(h.calls[0].options.headers.Authorization,'Bearer private-test-token');
 assert.ok(h.document.getElementById('eightCoreOpportunityReviewSummary'));
 assert.equal(h.calls.length,1);
});
