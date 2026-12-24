import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {projectMarketJudgment} from '../public/nova/market-judgment-view.mjs';

const require=createRequire(import.meta.url);
const here=path.dirname(fileURLToPath(import.meta.url));
const researchSource=fs.readFileSync(path.join(here,'../public/nova/research.js'),'utf8');
const viewSource=fs.readFileSync(path.join(here,'../public/nova/market-judgment-view.mjs'),'utf8');
const {researchLiveMarket}=require('../src/core/live-market-research');
const {createBreadthDailyTracker}=require('../src/core/market-breadth-daily');
const {projectSixPatternReadout}=await import('../public/nova/native-pattern-readout.mjs');
const {marketExpansionView}=await import('../public/nova/market-expansion-view.mjs');
const {turnoverCrowdingView}=await import('../public/nova/turnover-crowding-view.mjs');

// Reuse the original entry and tracker instead of inventing a receipt shape:
// same-capture phenomena, daily accumulation, noted gap, persistence and runs.
const DATES=['2026-12-08','2026-12-09','2026-12-10'];
const capture=(date,pcts)=>({date,source:'eastmoney-clist-unverified-live',universeSize:pcts.length,
 retrievedAt:date+'T02:05:00.000Z',startedAt:date+'T02:04:00.000Z',
 sourceCoverage:{monetaryUnit:'provider-CNY-unverified'},
 stocks:pcts.map((pctChange,i)=>({code:String(i+1).padStart(6,'0'),pctChange,amount:100*(i+1),
  mainNetInflow:10,mainNetInflowPct:5,vendorQuoteAt:Date.parse(date+'T02:04:59.000Z')}))});
async function receipts(){
 const tracker=createBreadthDailyTracker();let calls=0,out;
 for(const [i,date] of DATES.entries()){
  if(i===1){tracker.noteGap(date,'blocked-capture');continue;}
  out=await researchLiveMarket({now:Date.parse(date+'T02:05:02.000Z'),
   breadthDailyTracker:tracker,breadthExpectedDates:DATES,
   fetchSnapshot:async()=>{calls++;return capture(date,[1,-1,2]);}});
 }
 return {market:{phenomena:out.phenomena,breadthDaily:out.breadthDaily},calls};
}
const flat=projection=>JSON.stringify(projection);

// Isolated DOM harness over the real renderReport body of research.js.
function renderReport(result){
 const slice=researchSource.slice(researchSource.indexOf('const number=value'),researchSource.indexOf('const clock=value'))+
  researchSource.slice(researchSource.indexOf('function renderReport('),researchSource.indexOf('\nfunction workbench('));
 const boxes=[],metrics=[],facts=[],events=[];
 class Element{
  constructor(...values){this.values=values;this.text='';}
  append(...children){this.values.push(...children);}
  setAttribute(){}get classList(){return {add(){}};}
  get textContent(){return this.text+this.values.flat(Infinity).map(x=>x&&typeof x==='object'?x.textContent:String(x)).join(' ');}
  set textContent(value){this.text=String(value);this.values=[];}
 }
 const node=(...values)=>new Element(...values);
 const append=(parent,...children)=>{parent.append(...children.flat(Infinity).filter(x=>x!=null));return parent;};
 const dataTable=(columns,rows)=>({headers:columns.map(([l])=>l),cells:rows.map(r=>columns.map(([,g])=>g(r)))});
 const c=vm.createContext({Object,Array,Number,Set,Date,URL,Blob:()=>({}),setTimeout:()=>{},
  projectSixPatternReadout,projectMarketJudgment,append,dataTable,labels:{},
  arr:x=>Array.isArray(x)?x:[],clock:String,val:x=>x===null||x===undefined||x===''?'未知':String(x),finite:Number.isFinite,
  n:(tag,text,classes)=>Object.assign(node(tag),{textContent:text??'',classes}),
  box:(...x)=>{boxes.push(x);events.push({kind:'box',label:x[0]});return node(...x);},
  facts:x=>{facts.push(x);return node(x);},
  metrics:x=>{metrics.push(x);events.push({kind:'metrics'});return node(x);},
  toolbar:node,btn:node,download:()=>{},readingLayer:x=>x,detail:node,professionalDetail:node,
  evidenceTree:node,empty:node,marketExpansionView,turnoverCrowdingView,
  issuerNote:()=>node(),nativeSignalPages:()=>node(),strategyParameters:()=>node(),
  researchDisplayPhase:()=>node(),researchBreadthScope:()=>node(),renderStrategyComparison:()=>node()});
 vm.runInContext(slice,c);c.renderReport(result,{});return {boxes,metrics,facts,events};
}

test('legal same-capture receipt projects observations, runs, noted gaps and persistence with one fingerprint',async()=>{
 const {market,calls}=await receipts(),before=calls;
 assert.equal(market.phenomena.status,'descriptive-unverified');
 assert.equal(market.breadthDaily.recoverySequence.status,'descriptive-sequence');
 const v=projectMarketJudgment(market),all=flat(v);
 assert.equal(v.status,'descriptive-unverified');
 assert.ok(v.metrics.length>0&&Array.isArray(v.sections)&&v.sections.length>0);
 assert.equal(v.metrics.find(x=>x[0]==='同源采样指纹')[1],market.phenomena.captureFingerprint);
 for(const row of market.phenomena.observations)assert.equal(row.captureFingerprint,market.phenomena.captureFingerprint);
 for(const type of market.phenomena.observations.map(x=>x.type==='cross-section-divergence'?'横截面分布背离':x.type==='provider-flow-price-disagreement'?'供应商估算与价格变化不一致':x.type))
  assert.ok(all.includes(type),type);
 assert.ok(v.sections.find(s=>s.title.includes('连续观察段')).rows.length>=2);
 assert.ok(all.includes('2026-12-08')&&all.includes('2026-12-10'));
 assert.ok(all.includes('blocked-capture')&&all.includes('memory-only')&&all.includes('not-configured'));
 assert.ok(all.includes('gapBreaksRun=true')&&all.includes('interpolated=false')&&all.includes('forwardFilled=false'));
 assert.equal(calls,before,'projection must not add a fetch');
});

test('unknown[] reasons, missing days and gap-breaking sequence stay unknown instead of zero',async()=>{
 const {market}=await receipts(),v=projectMarketJudgment(market),all=flat(v);
 const reasons=v.sections.find(s=>s.title==='缺项与未知原因');
 assert.ok(reasons.rows.length>market.phenomena.unknown.length);
 for(const row of market.phenomena.unknown)assert.ok(all.includes(row.type)&&all.includes(row.reason),row.type);
 assert.ok(all.includes('no-current-compatible-pair')&&all.includes('2026-12-09'));
 assert.ok(all.includes('未知 · blocked-capture')&&all.includes('缺口断开序列'));
 assert.ok(all.includes('不补零、不跨缺口插值'));
 assert.equal(v.metrics.find(x=>x[0]==='日广度已观察 / 未知日')[1],'2 / 1');
 assert.ok(!all.includes('恢复因果已确认')&&!all.includes('可买入'));
});

test('hypotheses show only unregistered hypotheses, never a probability',async()=>{
 const {market}=await receipts(),v=projectMarketJudgment(market);
 const section=v.sections.find(s=>s.title==='未注册假设');
 assert.equal(section.rows.length,market.phenomena.hypotheses.length);
 assert.ok(section.rows.every(([label])=>label.startsWith('未注册假设')));
 assert.ok(flat(section).includes('替代解释')&&flat(section).includes('待补'));
 assert.ok(!/\d+(\.\d+)?%/.test(flat(section)),'no probability or percentage may be rendered');
 assert.ok(!flat(section).includes('probability'));
});

test('forged fingerprint or canTrade:true collapses the whole readout to unknown without metrics',async()=>{
 const {market}=await receipts(),fp=market.phenomena.captureFingerprint;
 const cases=[
  {phenomena:{...market.phenomena,captureFingerprint:'b'.repeat(64)}},
  {phenomena:{...market.phenomena,captureFingerprint:'z'.repeat(64)}},
  {phenomena:{...market.phenomena,canTrade:true}},
  {phenomena:{...market.phenomena,status:'unknown'}},
  {phenomena:{...market.phenomena,statisticalAnomalyCertified:true}},
  {phenomena:{...market.phenomena,exchangeCalendarVerified:true}},
  {breadthDaily:{...market.breadthDaily,canTrade:true}},
  {breadthDaily:{...market.breadthDaily,forwardFilled:true}},
  {breadthDaily:{...market.breadthDaily,recoverySequence:{...market.breadthDaily.recoverySequence,gapBreaksRun:false}}},
  {breadthDaily:{...market.breadthDaily,status:'unknown',reason:'breadth-daily-tracker-error:x'}}
 ];
 for(const override of cases){
  const v=projectMarketJudgment({...market,...override});
  assert.equal(v.status,'unknown',JSON.stringify(Object.keys(override)));
  assert.deepEqual(v.metrics,[],'no indicators on invalid flags');
  assert.deepEqual(v.sections,[]);
  assert.ok(v.reason&&v.description.includes(v.reason));
 }
 assert.equal(projectMarketJudgment(null).status,'unknown');
 const excluded=projectMarketJudgment({...market,phenomena:{...market.phenomena,
  observations:market.phenomena.observations.map((r,i)=>i?{...r,captureFingerprint:fp.replace(/^./,'c')}:r)}});
 assert.equal(excluded.status,'descriptive-unverified');
 assert.ok(!excluded.sections[0].rows.some(([,value])=>value.includes('供应商估算与价格变化不一致')));
 assert.ok(excluded.sections[1].rows.some(([label])=>label.includes('同源指纹或权限不符')));
});

test('original research page consumes phenomena and breadthDaily from top level and r.market',async()=>{
 const {market,calls}=await receipts(),before=calls;
 const top=renderReport({result:{phenomena:market.phenomena,breadthDaily:market.breadthDaily}});
 const nested=renderReport({result:{market}});
 for(const page of [top,nested]){
  assert.ok(page.boxes.some(x=>x[0]==='同源采样现象与日广度积累观察'));
  assert.ok(page.boxes.some(x=>x[0]==='缺项与未知原因'));
  assert.ok(page.boxes.some(x=>x[0]==='日广度连续观察段（描述性）'));
  assert.ok(page.metrics.some(rows=>rows.some(([label,value])=>label==='同源采样指纹'&&value===market.phenomena.captureFingerprint)));
  assert.ok(page.facts.some(rows=>rows.some(([label])=>label==='blocked-capture'||String(label).includes('2026-12-09'))));
 }
 assert.equal(calls,before,'page rendering must not add a fetch');
 assert.ok(!/fetch\(|XMLHttpRequest|WebSocket/.test(viewSource));
 const added=researchSource.slice(researchSource.indexOf('const crowding=turnoverCrowdingView'),researchSource.indexOf('const density=r.opportunityDensity'));
 assert.ok(!/fetch\(|axios|XMLHttpRequest/.test(added));
});

test('existing expansion, crowding and density boxes remain in the original order',()=>{
 const expansion={mode:'adjacent-same-sample-expansion-v1',status:'observed-unverified',upShareDeltaPctPoints:1,
  upShareDeltaPctPointsPerMinute:1,previousUpShare:.4,currentUpShare:.41,sampleElapsedMs:60000,observed:2,universeSize:2};
 const result={marketExpansion:expansion,turnoverCrowding:{mode:'same-slot-turnover-hhi-v1',status:'insufficient-history',canTrade:false,canNotify:false},
  opportunityDensity:{mode:'original-candidate-opportunity-density-v1',status:'descriptive-unverified',uniqueSymbols:2,recentResearchEvidence:1,blocked:0,unknownRisk:1}};
 const page=renderReport({result});
 const labels=page.events.filter(x=>x.kind==='box').map(x=>x.label);
 assert.ok(labels.includes('同样本市场扩散速度')&&labels.includes('成交集中度与历史拥挤研究')&&labels.includes('候选池证据覆盖'));
 assert.ok(labels.indexOf('同样本市场扩散速度')<labels.indexOf('成交集中度与历史拥挤研究'));
 assert.ok(!labels.includes('同源采样现象与日广度积累观察'),'absent receipts must not invent a readout');
});
