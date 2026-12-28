import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {rankCandidates}=require('../src/strategy/strategy-service.js');
const {strategyDashboardReadout}=await import('../public/nova/research-extensions.js');
const source=fs.readFileSync(new URL('../public/nova/research-extensions.js',import.meta.url),'utf8');
// Element/DOM harness pattern from advanced-risk-view-defense-readout.test.mjs:1-25.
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
function readout(root){
 const found=[];walk(root,n=>{if(n.tagName==='section'&&n.textContent.startsWith('逐策略判据（只读）'))found.push(n);});
 assert.equal(found.length,1,'策略引擎分解详情只能有一处逐策略判据只读展示');return found[0];
}
const sections=root=>tags(root,'section');
// The fixture comes from the original rankCandidates consumer, then uses the
// exact field-by-field projection of server.js /api/strategy/dashboard.
const pack={version:'fixture-pack-v1',strategies:[
 {id:'s1',name:'趋势跟随',family:'trend',strategyWeight:1.2,minScore:10,rules:[
  {id:'r1',field:'trendScore',op:'>',value:60,weight:8,label:'趋势强度'},
  {id:'r2',field:'volumeScore',op:'<',value:20,weight:3,label:'量能偏低'},
  {id:'r3',field:'missingField',op:'>',value:1,weight:1,label:'缺少输入'},
  {id:'r4',field:'trendScore',op:'>',value:10,weight:-2,label:'负权条件'}]},
 {id:'s2',name:'质量优选',family:'quality',strategyWeight:0.8,minScore:5,
  rules:[{id:'q1',field:'liquidityScore',op:'>=',value:50,weight:6,label:'流动性'}]},
 {id:'s3',name:'重复策略',family:'momentum',strategyWeight:1,minScore:1,
  rules:[{id:'d1',field:'momentumScore',op:'>',value:1,weight:1,label:'测试'}]},
 {id:'s3',name:'重复策略',family:'momentum',strategyWeight:1,minScore:1,
  rules:[{id:'d1',field:'momentumScore',op:'>',value:1,weight:1,label:'测试'}]}
]};
const stocks=[{code:'600001',name:'样例甲',pctChange:3.2,volumeRatio:1.5,amount:2e8,trendScore:75,riskScore:30}];
const market={breadthScore:60,indexTrendScore:60,marketVolumeScore:60,sentimentScore:60,volatilityScore:40,riskScore:30};
function rankItem(){
 const x=rankCandidates({stocks,market,strategies:pack})[0];
 const map=s=>({id:s.strategyId,name:s.name,pass:s.pass,score:s.score,minScore:s.minScore,
  weight:s.strategyWeight,multiplier:s.multiplier,adjusted:s.adjusted,
  valid:s.configurationValid!==false,hits:s.hits,counterEvidence:s.counterEvidence});
 return {rank:1,code:x.snapshot.code||x.snapshot.symbol||'',name:x.snapshot.name||x.snapshot.code||'未知',
  finalScore:x.finalScore,strategyVersion:x.strategyVersion,strategyConfigHash:x.strategyConfigHash,
  riskPenalty:x.riskPenalty,aggregationStatus:x.aggregationStatus,rulesByStrategy:x.strategies.map(map),
  pass:x.pass,blocked:x.blocked,regime:x.regime.observedRegime,regimeEvidence:x.regime,
  contributions:x.contributions||{},reasons:x.reasons||[],risk:x.riskFilter||{}};
}
function dashboard(item,overrides={}){
 return {ok:true,updatedAt:1700000000000,market,regime:'trend',items:item?[item]:[],
  evidence:{missing:[],sourceAt:null,candidateRows:1,sourceRows:1},...overrides};
}
function render(t,data){
 const saved={document:globalThis.document,Node:globalThis.Node};
 globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{textContent:text})};
 t.after(()=>{globalThis.document=saved.document;globalThis.Node=saved.Node;});
 return strategyDashboardReadout(data);
}
const BASELINE_SECTION='样例甲 / 600001 各分量来自本次服务端评分。 趋势 未知 动量 未知 突破 未知 质量 未知 反转 未知 策略版本 fixture-pack-v1 配置摘要 20d4a0d20ec029e645cc1f5f246ac23a33019e7b05b18fd369947ddb7d0af89f 硬过滤 未触发 策略状态 trend 命中原因 尚无已提供原因 风险条件 pass：true reasons hardBlock：false liquidity status：sufficient reportedAmount：200000000 amountYuan：未知 unitBasis：legacy-unspecified minAmountYuan：5000000 basis：candidate-reported-amount-not-source-time-certified canTrade：false strict：false blocked：false eligibleForStrictCandidate：false';
const BASELINE_DECK='股票 服务端总分 条件 硬过滤 样例甲 600001 69.40 通过 未触发';
const FIXED_NOTE='服务端评分分量仅作只读展示，未校准分值不代表胜率，不改变通过/拦截判定、不生成交易或通知入口。';

test('天枢策略引擎分解详情接回逐策略判据、风险扣分、聚合状态与环境证据',t=>{
 const root=render(t,dashboard(rankItem())),panel=readout(root),text=panel.textContent;
 assert.match(text,/逐策略判据（只读）/);
 assert.match(text,/风险扣分/);assert.match(text,/聚合状态/);
 assert.match(text,/环境证据/);
 assert.match(text,/反面或待核验条件/);
 assert.match(text,/负权命中/);assert.match(text,/未满足/);assert.match(text,/缺少输入/);
 assert.match(text,/配置无效/);
 assert.match(text,/服务端总分 69\.40 风险扣分 6\.60 聚合状态 duplicate-strategy-identity-excluded/);
 // 逐策略 score/门槛/权重/环境倍数/调整分，均为服务端有限值的只读 format。
 assert.match(text,/质量优选 通过 有效 6\.00 5\.00 0\.80 1\.15 100\.00/);
 assert.match(text,/趋势跟随 未通过 有效 6\.00 10\.00 1\.20 1\.00 60\.00/);
 // hits / counterEvidence 逐项投影，不改判据、不推导环境。
 assert.match(text,/命中 · 趋势强度 · r1 · 权重 8\.00/);
 assert.match(text,/命中 · 负权条件 · r4 · 权重 -2\.00/);
 assert.match(text,/反面或待核验条件 · 负权命中 · 负权条件 · 字段 trendScore · 观测 75\.00/);
 assert.match(text,/反面或待核验条件 · 未满足 · 量能偏低 · 字段 volumeScore · 观测 60\.00/);
 assert.match(text,/反面或待核验条件 · 缺少输入 · 缺少输入 · 字段 missingField · 观测 未知/);
 assert.match(text,/环境证据 · regime trend/);
 assert.ok(text.includes(FIXED_NOTE));
 // 既有原段落整树文本与 deck 表格文本逐字不变。
 assert.equal(sections(root)[0].textContent,BASELINE_SECTION);
 assert.equal(tags(root,'table')[0].textContent,BASELINE_DECK);
 // 纯只读：无按钮/链接/表单/额外请求。
 assert.equal(tags(panel,'button').length,0);
 assert.equal(tags(panel,'a').length,0);
 assert.equal(tags(panel,'form').length,0);
 assert.equal(tags(panel,'input').length,0);
 assert.doesNotMatch(source.slice(source.indexOf('function strategyRulesReadout'),source.indexOf('export function strategyDashboardReadout')),/fetch\(|innerHTML|XMLHttpRequest|ctx\.api/);
 assert.doesNotMatch(text,/胜率保证|承诺胜率|胜率为|可成交|立即买入|发送通知/);
});

test('MARKET_INPUTS_INCOMPLETE 与 evidence.missing 分支不展示逐策略评分且保留既有文案',t=>{
 const cases=[
  {ok:false,code:'MARKET_INPUTS_INCOMPLETE',error:'市场输入不全，评分未知',items:[],
   evidence:{missing:['breadthScore'],sourceAt:null,candidateRows:0,sourceRows:0}},
  {ok:true,items:[],evidence:{missing:['sentimentScore'],sourceAt:null,candidateRows:0,sourceRows:0}}
 ];
 for(const branch of cases){
  const root=render(t,{ok:true,updatedAt:1700000000000,market,regime:null,items:[],
   evidence:{missing:[],sourceAt:null,candidateRows:0,sourceRows:0},...branch}),text=root.textContent;
  assert.match(text,/市场输入不全，评分未知/);
  assert.doesNotMatch(text,/逐策略判据|风险扣分|聚合状态|负权命中/);
  assert.doesNotMatch(text,/69\.40|6\.60|100\.00/);
  assert.equal(tags(root,'table').length,0);
 }
 assert.throws(()=>strategyDashboardReadout(dashboard(rankItem(),{evidence:{missing:['breadthScore']}})),/策略样本或市场输入状态冲突/);
});

test('缺项、非有限值、valid===false 与非法反面状态一律保持未知且不补零',t=>{
 const absent=structuredClone(rankItem());
 delete absent.rulesByStrategy;absent.riskPenalty=NaN;absent.finalScore=Infinity;
 absent.aggregationStatus=null;absent.regimeEvidence=42;
 const noRules=readout(render(t,dashboard(absent))).textContent;
 assert.match(noRules,/服务端总分 未知 风险扣分 未知 聚合状态 未知/);
 assert.match(noRules,/环境证据：未知（格式不符，不推导环境判定）/);
 assert.match(noRules,/缺逐策略判据：逐项保持未知，不补零、不推导评分/);
 assert.match(noRules,/服务端总分非有限或缺失，保持未知/);
 assert.match(noRules,/风险扣分非有限或缺失，保持未知/);
 assert.doesNotMatch(noRules,/6\.60|69\.40|\bNaN\b|0\.00/);
 const broken=structuredClone(rankItem());
 broken.riskPenalty='bad';broken.finalScore=null;broken.aggregationStatus={};
 broken.regimeEvidence='trend';
 broken.rulesByStrategy=[{name:'反例策略',pass:'maybe',valid:false,score:NaN,minScore:null,
  weight:'heavy',multiplier:undefined,adjusted:Infinity,hits:[{label:'命中A',id:'h1',weight:NaN}],
  counterEvidence:[{status:'unexpected-status',label:'反面A',field:'fieldA',observedValue:NaN}]}];
 const text=readout(render(t,dashboard(broken))).textContent;
 assert.match(text,/服务端总分 未知 风险扣分 未知 聚合状态 未知/);
 assert.match(text,/环境证据 trend/);
 assert.match(text,/反例策略 未知 配置无效 未知 未知 未知 未知 未知/);
 assert.match(text,/命中 · 命中A · h1 · 权重 未知/);
 assert.match(text,/反面或待核验条件 · 待核对 · 反面A · 字段 fieldA · 观测 未知/);
 assert.match(text,/反面条件状态未识别，保持未知，不补零、不推导/);
 assert.match(text,/配置无效：存在 valid===false 的策略/);
 assert.match(text,/存在非有限或缺失的逐策略评分分量，一律保持未知，不补零/);
 assert.doesNotMatch(text,/\bNaN\b|\bInfinity\b|0\.00|100\.00/);
 // 非对象条目同样不抛错、不补零。
 const mixed=structuredClone(rankItem());mixed.rulesByStrategy=[null,'invalid'];
 const mixedText=readout(render(t,dashboard(mixed))).textContent;
 assert.match(mixedText,/存在非对象的逐策略条目，该条目分量保持未知/);
 assert.match(mixedText,/未知 配置无效|未知 未知/);
 // 既有段落与 deck 仍逐字不变。
 const root=render(t,dashboard(broken));
 assert.equal(sections(root)[0].textContent,BASELINE_SECTION);
 assert.equal(tags(root,'table')[0].textContent,BASELINE_DECK.replace('69.40','—'));
});

test('只读展示不新增请求、不注入 HTML、不改动既有形状门与默认选中',t=>{
 const helper=source.slice(source.indexOf('const readoutText='),source.indexOf('export function strategyDashboardReadout'));
 assert.doesNotMatch(helper,/innerHTML|outerHTML|insertAdjacentHTML|fetch\(|XMLHttpRequest|ctx\.api|URL\.createObjectURL/);
 assert.match(source,/const details=h\('div',\{class:'fy-stack'\}\),items=arr\(data\.items\),choose=row=>\{/);
 assert.match(source,/if\(items\.length\)choose\(items\[0\]\);/);
 assert.match(source,/const deck=table\(/);
 assert.match(source,/\.\.\.scanScoreLines\(data\.closeReview,data\.closeReview\?\.day\)\.map\(line=>note\(line\)\)/);
 assert.match(source,/throw Error\('策略样本或市场输入状态冲突，未展示评分'\)/);
 // 默认选中的首项即展示逐策略只读段落。
 const root=render(t,dashboard(rankItem()));
 assert.equal(sections(root).length,6);
 assert.equal(tags(root,'table').length,2);
 assert.equal(tags(root,'table')[0].textContent,BASELINE_DECK);
});
