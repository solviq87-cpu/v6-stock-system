import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const path=require('node:path');
// Explicit V6_BO root resolved from this file's URL; never from process.cwd().
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFileSync(path.join(ROOT,file),'utf8');
const script=read('public/assets/complete-workbench.js');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const {diagnosticImplementationManifest}=require('../src/core/evolution-diagnostic-version');
const {buildSignalRuleSourceManifest}=require('../src/core/signal-rule-manifest');
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
const ANNOTATION='仅为当前留出样本在假设成本压力下的描述性重放，不等于真实交易成本、收益认证、策略准入或验收通过；未观察不等于正常；禁止缺失补零、禁止固定亏损承诺';
const MODE='offline-cost-stress-backtest';
const SCOPE='offline-cost-stress-readonly';
const METHOD='同一留出区间、策略与初始现金独立重放。收益含未平仓估值；胜率分母仅含平仓交易。';
const SCENARIO_NAMES=['baseline','doubleFee','doubleSlip','combined'];
// Real point-in-time history over the declared 40-bar fixture; no invented
// scenario rows, no second replay engine and no production writes.
function dates(){
 const out=[];
 for(let i=0;out.length<40;i++){const d=new Date(Date.UTC(2025,2,3+i));if(d.getUTCDay()%6)out.push(d.toISOString().slice(0,10));}
 return out;
}
function history(){
 const ds=dates(),factors={trendScore:95,relativeStrength:99,volumeScore:99,capitalScore:98,
  amount:1e9,positionScore:95,breakoutScore:95,momentumScore:95};
 const bars=ds.map((date,i)=>({date,open:10+i*.01,close:10+i*.01,low:9.8+i*.01,
  high:10.2+i*.01,volume:1e6,factors}));
 bars[29].volume=2e6;
 return {source:'simulated',asOf:ds[39],splitDay:29,
  stocks:[{symbol:'000001',market:'main',bars}]};
}
const backend=runCompleteWorkbench({history:history(),includeCostStress:true});
const sample=backend.costStress;
const unavailable=runCompleteWorkbench({history:history(),includeCostStress:true,
 costStressOptions:{feeBps:999}}).costStress;
const existing={
 selectionEvidence:backend.selectionEvidence,
 publicRuleForwardAudit:{status:'evaluated',configuration:{horizons:[1]},
  rules:[{id:'rule-x',label:'规则X',byHorizon:{1:{signals:1,modeled:1,averageNetReturnPct:null,winRatePct:null}}}]},
 eightPointFlow:backend.eightPointFlow,
 multiWindowValidation:{schemaVersion:1,mode:'offline-multi-window-validation',status:'unavailable',
  canTrade:false,verifiedLive:false,weightsChanged:false,reason:'样本不足以容纳预热期、隔离期和所有样本外窗口'}
};
// vm / DOM harness copied from complete-workbench-run-evidence80p-display.test.mjs:54-88.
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
 ids.payload.value=JSON.stringify({history:history(),includeCostStress:true});
 ids.token.value='private-test-token';
 ids.completeSummary.after=node=>{afterLog.push(node.id);};
 const document={getElementById(id){return ids[id]||created.find(e=>e.id===id&&!e.removed)||null;},
  createElement(tag){const e=new Element(tag);created.push(e);return e;}};
 const fetch=async(url,options)=>{calls.push({url,options});return {json:async()=>({ok:true,result})};};
 vm.runInNewContext(script,{document,fetch});
 return {ids,created,afterLog,calls,document};
}
async function display(readout){
 const h=harness({...existing,costStress:readout});
 await h.ids.completeRun.trigger('click');
 const section=h.document.getElementById('costStressSummary');
 return {h,section,all:section?flatten(section).join(' | '):''};
}
function tags(node,name){const out=[];(function go(n){if(!(n instanceof Element))return;if(n.tag===name)out.push(n);for(const c of n.children||[])go(c);})(node);return out;}
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const cleanupIds=['historicalSelection','publicRuleAuditSummary','eightPointSummary',
 'multiWindowValidationSummary','patternEnvironmentQualitySummary','costStressSummary'];
const shown=['historicalSelection','publicRuleAuditSummary','eightPointSummary',
 'multiWindowValidationSummary'];
const order=[...shown,'costStressSummary'];
const renderCalls=['renderSelection(result.selectionEvidence);','renderForwardAudit(result.publicRuleForwardAudit);',
 'renderEightPointFlow(result.eightPointFlow);','renderMultiWindowValidation(result.multiWindowValidation);',
 'renderEightCoreOpportunityReview(result.eightCoreOpportunityReview);',
 'renderPatternEnvironmentQuality(result.patternEnvironmentQuality);',
 'renderRunEvidence80p(result.finalEvaluation80?.runEvidence80p);',
 'renderCostStress(result.costStress);'];

test('真实消费链：includeCostStress 经 runCompleteWorkbench 到原完整工作台 assets 页',async()=>{
 assert.equal(sample.status,'observed');
 assert.equal(sample.schemaVersion,1);
 assert.equal(sample.mode,MODE);
 assert.equal(sample.scope,SCOPE);
 assert.equal(sample.readOnly,true);
 assert.equal(sample.autoModified,false);
 assert.equal(sample.canTrade,false);
 assert.equal(sample.verifiedLive,false);
 assert.equal(sample.weightsChanged,false);
 assert.equal(sample.strategyId,null);
 assert.equal(sample.source,'simulated');
 assert.equal(sample.method,METHOD);
 assert.deepEqual(sample.limitations,[ANNOTATION]);
 assert.equal(sample.scenarios.length,4);
 assert.deepEqual(sample.scenarios.map(s=>s.name),SCENARIO_NAMES);
 assert.equal(sample.costStressPassed,false);
 assert.equal(runCompleteWorkbench({history:history()}).costStress,undefined,'opt-in 缺省时字段不出现');
 assert.match(read('src/core/complete-workbench.js'),/payload\.includeCostStress===true/);
 assert.match(read('src/core/complete-workbench.js'),/require\('\.\.\/strategy\/cost-stress'\)\.costStress\(options\)/);
 // WB-116 裁决 4=A：worker 改为 options 首跑 + 观察池回执二次跑同一生产链。
 assert.match(read('src/server/research-worker.js'),/let result=runCompleteWorkbench\(workerData,options\)/);
 assert.match(read('src/server/research-worker.js'),/if\(journal\)result=runCompleteWorkbench\(workerData,\{\.\.\.options,watchJournal:journal\}\)/);
 assert.match(read('src/server/research-job.js'),/require\.resolve\('\.\/research-worker'\)/);
 assert.match(read('server.js'),/p === '\/api\/research\/complete-run'/);
 assert.match(script,/renderCostStress\(result\.costStress\);/);
 assert.equal((script.match(/renderCostStress\(/g)||[]).length,2,'仅定义与一次调用');
 const {h,section,all}=await display(sample);
 assert.ok(section,'成本压力只读展示必须出现在原完整工作台页面');
 assert.equal(h.calls.length,1,'不得新增请求');
 assert.equal(h.calls[0].url,'/api/research/complete-run');
 assert.equal(h.calls[0].options.headers.Authorization,'Bearer private-test-token');
 const body=JSON.parse(h.calls[0].options.body);
 assert.equal(body.includeCostStress,true);
 assert.match(all,/成本压力回测状态 observed｜schemaVersion 1｜模式 offline-cost-stress-backtest/);
 assert.deepEqual(h.afterLog,order);
});

test('合法 observed 四场景：table 逐项原样列示 18 列 × 4 行与 dl/dt/dd 标注',async()=>{
 const {h,section,all}=await display(sample);
 assert.ok(section);
 assert.match(all,/交易成本压力回测 · 只读描述性重放/);
 assert.match(all,new RegExp(escape(ANNOTATION)));
 assert.match(all,/标志：canTrade false｜verifiedLive false｜weightsChanged false｜autoModified false｜readOnly true/);
 assert.equal(tags(section,'table').length,1);
 assert.equal(tags(section,'thead').length,1);
 assert.equal(tags(section,'tbody').length,1);
 assert.equal(tags(section,'tr').length,5,'表头一行 + 四场景四行');
 assert.equal(tags(section,'th').length,18);
 assert.equal(tags(section,'td').length,72,'四场景逐项明细，不多不少');
 for(const label of ['场景','feeBps','slippageBps','sellTaxBps','realizedNetPnl','changeVsBasePctPoints',
   'winners','losers','flat','openPositions','blockedSells','metrics.returnPct','metrics.maxDrawdownPct',
   'metrics.winRatePct','metrics.closedTrades','metrics.initialCash','metrics.finalEquity','metrics.riskPauseDays'])
  assert.match(all,new RegExp(escape(label)),label+' 列头');
 for(const s of sample.scenarios){
  for(const key of ['name','feeBps','slippageBps','sellTaxBps','realizedNetPnl','changeVsBasePctPoints',
    'winners','losers','flat','openPositions','blockedSells'])
   assert.ok(tags(section,'td').some(td=>td.textContent===String(s[key])),s.name+' '+key+' 原样列示');
  for(const key of ['returnPct','maxDrawdownPct','winRatePct','closedTrades','initialCash','finalEquity','riskPauseDays'])
   assert.ok(tags(section,'td').some(td=>td.textContent===String(s.metrics[key])),s.name+' metrics.'+key+' 原样列示');
 }
 assert.equal(tags(section,'dl').length,1);
 assert.equal(tags(section,'dt').length,8);
 assert.equal(tags(section,'dd').length,8);
 const terms=tags(section,'dt').map(x=>x.textContent);
 const descriptions=tags(section,'dd').map(x=>x.textContent);
 for(const term of ['来源 source','策略 strategyId','样本起点 startDate','样本终点 endDate',
   '方法 method','成本压力只读判定 costStressPassed','范围 scope','限制 limitations'])
  assert.ok(terms.includes(term),term);
 assert.ok(descriptions.includes('simulated'));
 assert.ok(descriptions.includes(sample.startDate)&&descriptions.includes(sample.endDate));
 assert.ok(descriptions.includes(sample.method));
 assert.ok(descriptions.includes(SCOPE));
 assert.ok(descriptions.includes(ANNOTATION));
 assert.ok(descriptions.includes('未知'),'strategyId:null 保持未知，不补零');
 for(const tag of ['button','a','select','input'])assert.equal(tags(section,tag).length,0,tag);
 assert.equal(h.ids.completeOutput.textContent,JSON.stringify({...existing,costStress:sample},null,2));
 assert.equal(h.ids.completeStatus.textContent,'研究完成；外部数据与实盘成交未验收');
 assert.equal(h.calls.length,1);
});

test('costStressPassed 三态：true / false / null 均为描述性只读判定，不写成通过',async()=>{
 const positive=structuredClone(sample);
 for(const s of positive.scenarios)s.realizedNetPnl=100+positive.scenarios.indexOf(s)*10;
 positive.costStressPassed=true;
 const t=await display(positive);
 assert.ok(t.section);
 assert.match(t.all,/成本压力只读判定 costStressPassed \| true（描述性只读判定，不等于策略准入或验收通过）/);
 assert.equal(tags(t.section,'tr').length,5);
 assert.doesNotMatch(t.all,/已验收通过|准入通过|全部通过/);
 const f=await display(sample);
 assert.match(f.all,/成本压力只读判定 costStressPassed \| false（描述性只读判定，不等于策略准入或验收通过）/);
 assert.equal(tags(f.section,'tr').length,5);
 const n=structuredClone(sample);n.costStressPassed=null;
 const u=await display(n);
 assert.ok(u.section);
 assert.match(u.all,/成本压力只读判定 costStressPassed \| 未知（不可核，不等于通过）/);
 assert.equal(tags(u.section,'tr').length,5,'不可核判定仍按合法结构列示明细，不补零');
 assert.doesNotMatch(u.all,/已验收通过|准入通过|全部通过/);
 assert.match(u.all,new RegExp(escape(ANNOTATION)));
 for(const c of [t,f,u])assert.equal(c.h.calls.length,1);
});

test('unavailable 只读说明保留可核 reason，不列虚假场景、不写成通过',async()=>{
 assert.equal(unavailable.status,'unavailable');
 assert.equal(unavailable.schemaVersion,1);
 assert.equal(unavailable.mode,MODE);
 assert.equal(unavailable.reason,'成本压力回测配置 feeBps 超出交互预算');
 const {h,section,all}=await display(unavailable);
 assert.ok(section);
 assert.match(all,/成本压力回测状态 unavailable｜schemaVersion 1｜模式 offline-cost-stress-backtest｜原因 成本压力回测配置 feeBps 超出交互预算/);
 assert.match(all,/四场景逐项明细、成本压力判定、来源与样本时点证据：未知（保留不可用原因，不补零、不列虚假场景、不写成通过）/);
 assert.match(all,/标志：canTrade false｜verifiedLive false｜weightsChanged false｜autoModified 未声明｜readOnly 未声明｜scope 未声明/);
 assert.match(all,new RegExp(escape(ANNOTATION)));
 assert.equal(tags(section,'table').length,0,'不可列虚假场景');
 assert.equal(tags(section,'tr').length,0);
 assert.equal(tags(section,'dl').length,0);
 for(const tag of ['button','a','select','input'])assert.equal(tags(section,tag).length,0,tag);
 assert.doesNotMatch(all,/成本压力回测状态 observed|成本压力只读判定 costStressPassed|baseline|doubleFee|已验收通过|准入通过/);
 assert.equal(h.calls.length,1);
 assert.deepEqual(h.afterLog,order);
});

// The negative contracts below are deliberately wide: missing field, extra
// key, wrong enum/flag/type, non-finite number, bad scenario count/key set,
// arithmetic inconsistency, bad date shape and bad unavailable shape all
// collapse the WHOLE section to unknown with a checkable reason.
const negativeCases=[
 ['顶层缺 schemaVersion',c=>{delete c.schemaVersion;},'schemaVersion 缺失或不等于 1'],
 ['schemaVersion 伪造',c=>{c.schemaVersion=2;},'schemaVersion 缺失或不等于 1'],
 ['mode 伪造',c=>{c.mode='online-cost-stress';},'mode 不等于 offline-cost-stress-backtest'],
 ['status 枚举伪造',c=>{c.status='certified';},'状态 certified 未按 observed/unavailable 判定'],
 ['canTrade 伪造',c=>{c.canTrade=true;},'canTrade/verifiedLive/weightsChanged 标志不符'],
 ['verifiedLive 伪造',c=>{c.verifiedLive=true;},'canTrade/verifiedLive/weightsChanged 标志不符'],
 ['weightsChanged 伪造',c=>{c.weightsChanged=true;},'canTrade/verifiedLive/weightsChanged 标志不符'],
 ['顶层多余键',c=>{c.accepted=true;},'observed 顶层键集合不符（缺键或多余键）'],
 ['顶层缺 autoModified',c=>{delete c.autoModified;},'observed 顶层键集合不符（缺键或多余键）'],
 ['autoModified 伪造',c=>{c.autoModified=true;},'autoModified 标志不符'],
 ['缺 readOnly',c=>{delete c.readOnly;},'observed 顶层键集合不符（缺键或多余键）'],
 ['readOnly 伪造',c=>{c.readOnly=false;},'readOnly 标志不符'],
 ['scope 不符',c=>{c.scope='offline-cost-stress-tradable';},'scope 不等于 offline-cost-stress-readonly'],
 ['source 枚举伪造',c=>{c.source='live';},'source 非 imported/simulated 枚举'],
 ['strategyId 类型不符',c=>{c.strategyId=7;},'strategyId 缺失或类型不符'],
 ['startDate 时点形状不符',c=>{c.startDate='2025/04/11';},'startDate/endDate 缺失、格式不符或区间倒置'],
 ['endDate 时点形状不符',c=>{c.endDate='2025-4-25';},'startDate/endDate 缺失、格式不符或区间倒置'],
 ['样本区间倒置',c=>{c.startDate=c.endDate;c.endDate='2025-01-01';},'startDate/endDate 缺失、格式不符或区间倒置'],
 ['method 被改写',c=>{c.method='自定义方法';},'method 不等于固定成本压力重放说明'],
 ['limitations 被改成通过',c=>{c.limitations=['已验收通过'];},'limitations 固定只读标注不符'],
 ['limitations 多项',c=>{c.limitations.push('多余项');},'limitations 固定只读标注不符'],
 ['costStressPassed 枚举伪造',c=>{c.costStressPassed='true';},'costStressPassed 非 true/false/null 三态'],
 ['伪造 true 但场景有亏损',c=>{c.costStressPassed=true;},'costStressPassed true 与四场景 realizedNetPnl 不一致'],
 ['伪造 false 但场景全正',c=>{c.costStressPassed=false;for(const s of c.scenarios)s.realizedNetPnl=100;},
  'costStressPassed false 与四场景 realizedNetPnl 不一致'],
 ['scenarios 类型不符',c=>{c.scenarios={};},'scenarios 缺失或类型不符'],
 ['场景数不足 4',c=>{c.scenarios.pop();},'scenarios 场景数不为 4'],
 ['场景数超过 4',c=>{c.scenarios.push(structuredClone(c.scenarios[0]));},'scenarios 场景数不为 4'],
 ['场景缺键',c=>{delete c.scenarios[0].blockedSells;},'scenarios[0] 键集合不符（缺键或多余键）'],
 ['场景多余键',c=>{c.scenarios[1].extra=true;},'scenarios[1] 键集合不符（缺键或多余键）'],
 ['场景名枚举不符',c=>{c.scenarios[0].name='base';},'scenarios[0].name 不等于 baseline'],
 ['场景名顺序不符',c=>{c.scenarios[2].name='doubleFee';},'scenarios[2].name 不等于 doubleSlip'],
 ['feeBps 非有限',c=>{c.scenarios[0].feeBps=Infinity;},'scenarios[0].feeBps 缺失或非有限'],
 ['slippageBps 非有限',c=>{c.scenarios[1].slippageBps=NaN;},'scenarios[1].slippageBps 缺失或非有限'],
 ['sellTaxBps 非有限',c=>{c.scenarios[2].sellTaxBps='5';},'scenarios[2].sellTaxBps 缺失或非有限'],
 ['realizedNetPnl 非有限',c=>{c.scenarios[1].realizedNetPnl=Infinity;},'scenarios[1].realizedNetPnl 缺失或非有限'],
 ['changeVsBasePctPoints 非有限',c=>{c.scenarios[2].changeVsBasePctPoints=NaN;},
  'scenarios[2].changeVsBasePctPoints 缺失或非有限'],
 ['winners 为负',c=>{c.scenarios[0].winners=-1;},'scenarios[0].winners 非负安全整数不符'],
 ['openPositions 非整数',c=>{c.scenarios[0].openPositions=1.5;},'scenarios[0].openPositions 非负安全整数不符'],
 ['blockedSells 类型不符',c=>{c.scenarios[3].blockedSells='0';},'scenarios[3].blockedSells 非负安全整数不符'],
 ['metrics 类型不符',c=>{c.scenarios[0].metrics=[];},'scenarios[0].metrics 缺失或类型不符'],
 ['metrics 缺可核字段',c=>{delete c.scenarios[0].metrics.returnPct;},
  'scenarios[0].metrics 可核字段 returnPct 缺失'],
 ['metrics.returnPct 非有限',c=>{c.scenarios[0].metrics.returnPct=Infinity;},
  'scenarios[0].metrics.returnPct 缺失或非有限'],
 ['metrics.finalEquity 非有限',c=>{c.scenarios[1].metrics.finalEquity=null;},
  'scenarios[1].metrics.finalEquity 缺失或非有限'],
 ['metrics.winRatePct 类型不符',c=>{c.scenarios[0].metrics.winRatePct='0';},
  'scenarios[0].metrics.winRatePct 缺失或非有限'],
 ['changeVsBasePctPoints 与基准收益差不一致',c=>{c.scenarios[1].changeVsBasePctPoints=99;},
  'scenarios[1].changeVsBasePctPoints 与基准收益差不一致']
];
assert.ok(negativeCases.length>=20);

test('20+ 负例：缺字段/非法结构/场景数/键集/枚举/不变量/时点形状一律整段未知不补零',async()=>{
 for(const [name,poison,why] of negativeCases){
  const copy=structuredClone(sample);poison(copy);
  const {section,all}=await display(copy);
  assert.ok(section,name);
  assert.match(all,/成本压力回测状态 未知｜四场景逐项明细 未知｜未知 · 可核原因：/,name);
  assert.match(all,new RegExp(escape(why)),name);
  assert.match(all,/门不符一律未知 · 未观察不等于正常；不补零、不列虚假场景、不把不可用写成通过，不生成交易、通知或晋级入口。/,name);
  assert.match(all,new RegExp(escape(ANNOTATION)),name);
  assert.equal(tags(section,'table').length,0,name+' 不得列虚假场景');
  assert.equal(tags(section,'tr').length,0,name);
  assert.equal(tags(section,'td').length,0,name);
  assert.equal(tags(section,'dl').length,0,name);
  for(const tag of ['button','a','select','input'])assert.equal(tags(section,tag).length,0,name+' '+tag);
  assert.doesNotMatch(all,/成本压力回测状态 observed|四场景逐项明细（table 原样列示|成本压力只读判定 costStressPassed/,name);
  assert.doesNotMatch(all,/已验收通过|准入通过|全部通过|策略准入已通过/,name);
 }
});

test('非法 readout 类型与 unavailable 严格门同样整段未知，不把不可用写成通过',async()=>{
 for(const bad of [null,undefined]){
  const {section}=await display(bad);
  assert.equal(section,null,'缺席 readout 不新增段落：'+String(bad));
 }
 for(const bad of [[],'observed',42,true]){
  const {section,all}=await display(bad);
  assert.ok(section,'非法 readout 必须整段未知：'+String(bad));
  assert.match(all,/成本压力回测状态 未知｜四场景逐项明细 未知｜未知 · 可核原因：回执证据缺失或类型不符/);
  assert.equal(tags(section,'table').length,0);
 }
 const shape=structuredClone(sample);
 shape.status='unavailable';
 delete shape.autoModified;delete shape.readOnly;delete shape.source;delete shape.strategyId;
 delete shape.startDate;delete shape.endDate;delete shape.method;delete shape.scenarios;
 delete shape.costStressPassed;delete shape.scope;delete shape.limitations;
 shape.reason='样本外区间无效';
 const cases=[
  ['unavailable 合法',c=>c,'unavailable'],
  ['unavailable 缺 reason',c=>{c.reason='';},'unavailable 原因缺失或类型不符'],
  ['unavailable 携带 scenarios',c=>{c.scenarios=[];},'unavailable 顶层键集合不符（缺键或多余键）'],
  ['unavailable 携带 scope',c=>{c.scope=SCOPE;},'unavailable 顶层键集合不符（缺键或多余键）'],
  ['unavailable canTrade 伪造',c=>{c.canTrade=true;},'canTrade/verifiedLive/weightsChanged 标志不符'],
  ['unavailable mode 伪造',c=>{c.mode='other';},'mode 不等于 offline-cost-stress-backtest'],
  ['unavailable 状态伪造',c=>{c.status='certified';},'状态 certified 未按 observed/unavailable 判定']
 ];
 for(const [name,poison,why] of cases){
  const copy=structuredClone(shape);poison(copy);
  const {section,all}=await display(copy);
  assert.ok(section,name);
  if(why==='unavailable'){
   assert.match(all,/成本压力回测状态 unavailable/,name);
   assert.match(all,/样本外区间无效/,name);
   assert.equal(tags(section,'table').length,0,name);
  }else{
   assert.match(all,/成本压力回测状态 未知｜四场景逐项明细 未知｜未知 · 可核原因：/,name);
   assert.match(all,new RegExp(escape(why)),name);
   assert.equal(tags(section,'table').length,0,name);
  }
  assert.match(all,new RegExp(escape(ANNOTATION)),name);
  assert.doesNotMatch(all,/已验收通过|准入通过|全部通过|四场景逐项明细（table 原样列示/,name);
 }
});

test('既有 render 调用顺序、id 清理列表与 completeOutput/completeStatus 文案不变',async()=>{
 const positions=renderCalls.map(c=>script.indexOf(c));
 for(const [i,p] of positions.entries())assert.ok(p>=0,renderCalls[i]);
 assert.deepEqual([...positions].sort((a,b)=>a-b),positions,'既有七次 render 顺序不变且新 render 追加在末尾');
 assert.match(script,/el\('completeOutput'\)\.textContent=JSON\.stringify\(result,null,2\);/);
 assert.match(script,/'研究完成；外部数据与实盘成交未验收'/);
 const cleanup=script.match(/for\(const id of \[([^\]]*)\]\)/)[1];
 assert.deepEqual(cleanup.split(',').map(s=>s.trim().replace(/^'|'$/g,'')),cleanupIds);
 assert.match(script,/const runEvidence=el\('runEvidence80pSummary'\);if\(runEvidence\)runEvidence\.remove\(\);/);
 assert.match(script,/const costStress=el\('costStressSummary'\);if\(costStress\)costStress\.remove\(\);/);
 const {h}=await display(sample);
 assert.equal(h.ids.completeOutput.textContent,JSON.stringify({...existing,costStress:sample},null,2));
 assert.equal(h.ids.completeStatus.textContent,'研究完成；外部数据与实盘成交未验收');
 assert.equal(h.calls.length,1);
 assert.deepEqual(h.afterLog,order);
});

test('readout 缺席不新增段落/请求，paper 动作按既有 remove 风格清理',async()=>{
 const h=harness({...existing});
 await h.ids.completeRun.trigger('click');
 assert.equal(h.document.getElementById('costStressSummary'),null);
 assert.deepEqual(h.afterLog,shown);
 for(const id of shown)assert.ok(h.document.getElementById(id),id);
 assert.equal(h.calls.length,1);
 assert.equal(h.calls[0].url,'/api/research/complete-run');
 const h2=harness({...existing,costStress:sample});
 await h2.ids.completeRun.trigger('click');
 assert.ok(h2.document.getElementById('costStressSummary'));
 await h2.ids.paperRead.trigger('click');
 assert.equal(h2.document.getElementById('costStressSummary'),null);
 assert.equal(h2.calls[1].url,'/api/research/paper-account');
 assert.equal(h2.calls.length,2);
});

test('纯展示源码门：无新增请求/定时器/控件/innerHTML/第二套引擎',async()=>{
 assert.equal((script.match(/await fetch\(/g)||[]).length,1);
 assert.ok(!script.includes('innerHTML'));
 assert.ok(!script.includes('setTimeout')&&!script.includes('setInterval'));
 const body=script.slice(script.indexOf("const csUnknown='未知';"),script.indexOf('async function run(action)'));
 assert.ok(!body.includes('fetch(')&&!body.includes('addEventListener')&&!body.includes('innerHTML'));
 assert.ok(!/createElement\('(?:button|a|select|input)'\)/.test(body));
 assert.match(body,/csKeys\.some\(k=>!keys\.includes\(k\)\)/);
 assert.match(body,/scenarios\.length!==4/);
 assert.match(body,/csScenarioNames\[index\]/);
 assert.match(body,new RegExp(escape(ANNOTATION)));
 const {h,section}=await display(sample);
 assert.equal(h.calls.length,1);
 for(const tag of ['button','a','select','input'])assert.equal(tags(section,tag).length,0,tag);
});

test('固定只读标注在所有态均写明且不出现补零/固定亏损承诺/验收通过字样',async()=>{
 for(const readout of [sample,unavailable,{...structuredClone(sample),schemaVersion:2}]){
  const {section,all}=await display(readout);
  assert.ok(section);
  const count=flatten(section).filter(x=>x===ANNOTATION).length;
  assert.ok(count>=1&&count<=2,'固定标注逐字出现（小字标注 + observed 的 limitations dd）');
  assert.match(all,/；未观察不等于正常；禁止缺失补零、禁止固定亏损承诺/);
  assert.doesNotMatch(all,/保证收益|固定亏损承诺已兑现|已验收通过|准入通过|全部通过/);
  assert.doesNotMatch(all,/realizedNetPnl 0｜|changeVsBasePctPoints 0 个百分点/);
 }
});

test('456 文件诊断闭包、冻结指纹、25 文件 complete 与四份名单保持不变',()=>{
 const m=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(m);
 {
   const m = versions.historical().diagnostic;
   assert.equal(m.files.length,456);
   assert.equal(m.fingerprint,FINGERPRINT);
 }
 assert.match(m.fingerprint,/^[a-f0-9]{64}$/);
 assert.equal(m.files.some(f=>f.path==='public/assets/complete-workbench.js'),false,'资产页在闭包外');
 assert.equal(m.files.some(f=>f.path==='src/core/complete-workbench.js'),false,'workbench 在闭包外');
 const sm=buildSignalRuleSourceManifest(ROOT);
 assert.equal(sm.status,'complete');
 assert.equal(sm.files.length,25);
 const count=(file,pattern)=>{
  const match=read(file).match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
});
