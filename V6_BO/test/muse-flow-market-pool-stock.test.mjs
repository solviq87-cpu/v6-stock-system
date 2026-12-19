import test from 'node:test';import assert from 'node:assert/strict';
import {createFlowArchive,runMarketPoolStockFlow} from '../public/nova/muse-flow-market-pool-stock.mjs';
const DAY='2026-12-18',CODE='600000';
const bars70=()=>{const out=[];let t=Date.parse(DAY+'T00:00:00Z');
 for(let i=69;i>=0;i--){const d=new Date(t-i*864e5).toISOString().slice(0,10);
  const c=10+(69-i)*0.02;out.push({date:d,open:c,high:c*1.01,low:c*0.99,close:c,volume:1000000});}return out;};
const fourteenOk=()=>({code:CODE,fourteenReview:{code:CODE,tradeDate:DAY,status:'available',
 items:Array.from({length:14},(_,i)=>({i:i+1,name:'条件'+(i+1),val:2,threshold:1,op:'>=',ok:true,at:DAY+'T10:00:00+08:00'}))}});
const rules36Ok=()=>({catalog:{strategies:Array.from({length:36},(_,i)=>({id:'S'+(i+1),name:'规则'+(i+1)}))},
 result:{code:CODE,tradeDate:DAY,evaluations:Array.from({length:36},(_,i)=>({id:'S'+(i+1),name:'规则'+(i+1),
  status:i<3?'research_candidate':i<30?'not_matched':i<34?'insufficient_data':'disabled',checks:[]}))}});
const fullInput=()=>({market:{dashboard:{indices:[{name:'上证指数',price:3400}]}},
 poolPayload:{'/api/state':{snapshotDay:DAY,marketClock:{day:DAY}},
  '/api/quant-picks':{snapshotDay:DAY,candidates:[{code:CODE,pattern:'箱体突破'}]}},
 role:'view',code:CODE,day:DAY,klineRows:bars70(),klineCode:CODE,
 analyzePayload:fourteenOk(),analyzeCode:CODE,
 strategy36Payload:rules36Ok(),strategy36Code:CODE,strategy36Date:DAY});
const step=(r,n)=>r.steps.find(s=>s.step===n);
test('UI05 flow archive same stock day stale does not overwrite',()=>{
 const a=createFlowArchive();assert.equal(a.put({code:CODE,day:DAY,at:200,judgement:'new'}).accepted,true);
 assert.equal(a.put({code:CODE,day:DAY,at:100,judgement:'old'}).accepted,false);
 assert.equal(a.get(CODE,DAY).judgement,'new');});
test('UI05 missing data undecided, wrong kline code undecided',()=>{
 const r=runMarketPoolStockFlow({code:CODE,day:DAY,klineRows:[{date:DAY,open:10,high:10,low:10,close:10,volume:1}],klineCode:'000001'});
 assert.equal(r.state,'undecided');assert.equal(r.judgement,'未判定');
 assert.equal(step(r,'kline-basis').state,'undecided');});
test('UI05 全链真实运行:22池+六形态+十四+36齐备才ready',()=>{
 const r=runMarketPoolStockFlow(fullInput());
 assert.equal(step(r,'pools').total,22);assert.equal(step(r,'pools').detail.length,22);
 assert.equal(step(r,'pools').ready,1); // 路由池回包被真正消费,非仅state
 assert.equal(step(r,'select').hits[0].pool,'量化发现');
 assert.equal(step(r,'patterns').status,'ok');assert.equal(step(r,'patterns').metricsReady,6);
 assert.equal(step(r,'patterns').judged,0); // 无阈值不判形态命中
 assert.match(step(r,'patterns').judgement,/未判定/);
 assert.equal(step(r,'fourteen').hit,14);assert.equal(step(r,'fourteen').state,'ready');
 assert.equal(step(r,'rules36').counts.total,36);
 assert.equal(step(r,'rules36').counts.researchCandidate,3);
 assert.equal(step(r,'kline-basis').state,'ready');
 assert.equal(r.state,'ready');assert.equal(r.acceptance,'not-formally-accepted');
 assert.match(r.summary.rules36,/3研究候选/);});
test('UI05 反例:缺36/十四partial/周线/串股任一即未判定',()=>{
 let inp=fullInput();inp.strategy36Payload=null;
 let r=runMarketPoolStockFlow(inp);
 assert.equal(step(r,'rules36').state,'undecided');assert.equal(r.state,'undecided');
 inp=fullInput();inp.analyzePayload.fourteenReview.items[0].val=null;
 r=runMarketPoolStockFlow(inp);
 assert.equal(step(r,'fourteen').state,'undecided');assert.equal(r.state,'undecided');
 inp=fullInput();inp.klinePeriod='week';
 r=runMarketPoolStockFlow(inp);
 assert.equal(step(r,'patterns').state,'undecided');assert.match(step(r,'patterns').reason,/非日线/);
 inp=fullInput();inp.klineRows=inp.klineRows.map(b=>({...b,code:'000001'}));
 r=runMarketPoolStockFlow(inp);
 assert.equal(step(r,'patterns').status,'invalid');assert.equal(r.state,'undecided');
 inp=fullInput();inp.strategy36Payload.result.evaluations=inp.strategy36Payload.result.evaluations.slice(0,10);
 r=runMarketPoolStockFlow(inp);
 assert.equal(step(r,'rules36').state,'undecided');assert.match(step(r,'rules36').reason,/10\/36/);});
test('H7 UI05交易日缺失/跨日旧K线新鲜度门:形态十四36均未判定',()=>{
 // 交易日缺失：此前形态无期望日判ok、十四/36可ready，现整组未判定
 let inp=fullInput();inp.day=null;inp.strategy36Date=null;
 let r=runMarketPoolStockFlow(inp);
 assert.equal(step(r,'patterns').state,'undecided');
 assert.match(step(r,'patterns').reason,/新鲜度未验证/);
 assert.equal(step(r,'fourteen').state,'undecided');
 assert.equal(step(r,'rules36').state,'undecided');
 assert.equal(step(r,'kline-basis').state,'undecided');
 assert.equal(r.state,'undecided');assert.equal(r.day,null);
 // 跨日旧K线：末根为DAY前一日、期望日DAY，形态stale未判定
 inp=fullInput();
 inp.klineRows=inp.klineRows.slice(0,-1);
 r=runMarketPoolStockFlow(inp);
 assert.equal(step(r,'patterns').status,'stale');
 assert.equal(step(r,'patterns').state,'undecided');
 assert.equal(step(r,'kline-basis').state,'undecided');
 assert.equal(r.state,'undecided');});
