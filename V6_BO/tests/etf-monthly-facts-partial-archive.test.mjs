import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {monthlyFacts} from '../public/nova/etf-monthly-facts.mjs';
const require=createRequire(import.meta.url);
const {capitalPolicyReadout}=require('../src/core/capital-policy-readout');
const now=1701000000000;
const flags={researchOnly:true,canTrade:false,canNotify:false};

// Same shape as the status:'partial' fixture in capital-policy-workspaces.test.js,
// but with two adjacent months that both carry a verified-latest-receipt row.
function source(){
 return {mode:'fayo-deep-research',replica:false,generatedAt:now,...flags,privateAccount:'private-fixture',research:{modules:{
  67:{policyStudy:{asOf:now,...flags,stages:[{policyId:'declared-example',declaredAt:now-200,stage:'announced',
    status:'current-declaration',evidence:{source:'archive-source',securities:['600000'],secret:'private-fixture'}}]}},
  69:{assetTransmission:{mode:'existing-private-asset-transmission-v1',...flags,reports:{F172:{status:'observed-research',rows:[
    {source:'sample-source',startAt:now-300000,endAt:now,broadFunds:2,industryFunds:1,broadAmountCny:0,industryAmountCny:25,
      shares:[{fund:'ETF-example',shareChange:0,account:'private-fixture'}],privateAccount:'private-fixture'}]}}}}
 }}};
}
const row=(month,documentId,archiveHash,availableAt,turnoverWan)=>({
 provider:'szse-fund',status:'verified-latest-receipt',sourcePublishedAt:null,sourceRevisedAt:null,
 archiveHash,availableAt,scope:{month,documentId},
 records:[{symbol:'159901',name:'测试基金',trackingIndex:'399330',monthlyTurnoverWanCny:turnoverWan}]});
function background(status='partial'){
 return {mode:'official-background-archive-overview',canTrade:false,pointInTimeBacktestReady:false,asOf:now,status,
  rows:[row('2023-09','W'+'1'.repeat(21)+'.html','a'.repeat(64),now-2,100),
        row('2023-10','W'+'2'.repeat(21)+'.html','b'.repeat(64),now-1,110)]};
}
const readout=(status='partial')=>capitalPolicyReadout(source(),background(status),now);

test('partial 档案仍带相邻月合法已核验回执，环比事实不得整块丢弃',()=>{
 const got=readout('partial');
 assert.equal(got.archiveStatus,'partial');
 assert.equal(got.monthly.length,2);
 const facts=monthlyFacts(got,now);
 assert.ok(facts.length>0);
 assert.equal(facts.length,1);
 assert.equal(facts[0],'159901 · 2023-09 成交 100 万元 · 2023-10 成交 110 万元 · 环比 10.00%');
 assert.match(facts[0],/环比 10\.00%/);
});

test('available 档案的既有环比结果保持不变',()=>{
 const got=readout('available');
 assert.equal(got.archiveStatus,'available');
 assert.match(monthlyFacts(got,now)[0],/环比 10\.00%/);
});

test('既有相邻月、逐行字段与指数身份反例仍返回 []',()=>{
 const monthly=['2025-03','2025-04'].map((month,i)=>({month,availableAt:10+i,
  documentId:'W'+String(i).repeat(21)+'.html',archiveHash:String(i).repeat(64),
  records:[{symbol:'159915',index:'399006',turnoverWan:10+i}]}));
 const r={mode:'capital-policy-readout-v1',archiveStatus:'available',researchOnly:true,canTrade:false,canNotify:false,asOf:12,monthly};
 assert.match(monthlyFacts(r)[0],/10\.00%/);
 for(const change of [{month:'2025-06'},{availableAt:13},{archiveHash:monthly[0].archiveHash}])
  assert.deepEqual(monthlyFacts({...r,monthly:[monthly[0],{...monthly[1],...change}]}),[]);
 monthly[1].records[0].index='000300';
 assert.deepEqual(monthlyFacts(r),[]);
});

test('unconfigured/missing-archive/empty/unavailable 等不合法状态一律不放行',()=>{
 for(const status of ['unconfigured','missing-archive','empty','unavailable','forged-status']){
  const got=readout(status);
  assert.equal(got.archiveStatus,status);
  assert.equal(got.monthly.length,2);
  assert.deepEqual(monthlyFacts(got,now),[]);
 }
});

test('partial 下逐行校验被破坏（伪造 archiveHash 等）仍不产指标',()=>{
 const tamper=[
  g=>{g.monthly[1].archiveHash='z'.repeat(64);},
  g=>{g.monthly[1].documentId='forged.html';},
  g=>{g.monthly[1].month='2023-13';},
  g=>{g.monthly[1].availableAt=now+1;},
  g=>{g.monthly[1].records[0].index='000300';},
  g=>{g.monthly[1].records[0].turnoverWan=null;},
 ];
 for(const breakRow of tamper){
  const got=readout('partial');
  assert.equal(got.archiveStatus,'partial');
  breakRow(got);
  assert.deepEqual(monthlyFacts(got,now),[]);
 }
});

test('partial 下模式与研究/交易/通知标志被破坏仍不产指标',()=>{
 for(const change of [{mode:'other'},{canTrade:true},{canNotify:true},{researchOnly:false}]){
  const got={...readout('partial'),...change};
  assert.equal(got.archiveStatus,'partial');
  assert.deepEqual(monthlyFacts(got,now),[]);
 }
});
