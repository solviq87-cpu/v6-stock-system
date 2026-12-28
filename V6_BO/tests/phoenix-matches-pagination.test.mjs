import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createV6MatchesSnapshotStore} from '../src/core/v6-matches-snapshot.js';
import {quantUniverse} from '../src/core/candidate-scan-coverage.js';
import * as nativeMarket from '../public/nova/market.js';
import * as marketEvidence from '../public/nova/market-evidence.js';
import {quantResearchClock} from '../public/nova/close-scan-panel.mjs';

const html=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
function section(from,to){
 const start=html.indexOf(from),end=html.indexOf(to,start+1);
 assert.ok(start>0&&end>start);
 return html.slice(start,end);
}
const day='2026-12-22',at=Date.parse(day+'T10:30:00+08:00');
const state={authenticated:true,sessionRole:'edit',marketClock:{day,trading:true}};
function batch(n){
 const store=createV6MatchesSnapshotStore();
 const {counts}=quantUniverse([],at);
 Object.assign(counts,{receivedRows:1000,evaluated:1000,stockSnapshotAt:at,stockSnapshotVersion:'f'.repeat(64)});
 const items=Array.from({length:n},(_,i)=>({
  code:String(600001+i),name:'测试'+i,sector:['甲','乙','丙'][i%3],price:10,pct:0,
  quoteAt:at-2,receivedAt:at-1,quoteSource:'isolated',
  hit:[{id:'1',text:'同文条件'},{id:'3',text:'同文条件'}]
 }));
 assert.equal(store.publish({items,asOf:at,totalScanned:1000,board:'all',
  evidence:{hotSectorsReady:true,scanCoverage:counts}}).ok,true);
 return store;
}
function reader(store){
 const calls=[];
 let failure;
 const api=runInNewContext(
  section('var LIVE_STOCKS=', 'function liveStockArrays(){')+
  section('function poolItems(d){','function fmtNum(v,digits){')+
  '({'+section('opportunities: function(poolId,','stock: async function(code,')+'})',{
   CFG:{mode:'live',endpoints:{matches:'/api/v6/matches'}},nativeMarket,marketEvidence,quantResearchClock,
   liveStockArrays:()=>({}),envelope:(data,status,error)=>({data,status,error}),
   liveGet:async path=>{
    calls.push(path);
    if(failure){const value=failure;failure=null;return value;}
    const query=new URL(path,'http://localhost').searchParams;
    return {data:store.page({limit:Number(query.get('limit')),cursor:query.get('cursor')||''})};
   }
  });
 return {calls,read:(receipt,s=state)=>api.opportunities('matches',s,receipt?.nextCursor,()=>true,receipt),
  fail:value=>{failure=value;}};
}

test('C03 keeps every numbered condition and reconciles all pages against the same six-rule snapshot',async()=>{
 const ui=reader(batch(213));
 const codes=new Set();
 let receipt;
 do{
  const result=await ui.read(receipt);
  assert.equal(result.status,'ok',result.error?.message);
  const pool=result.data.pool;
  receipt=pool.receipt;
  for(const i of pool.idx){
   const item=pool.evidence[i];
   assert.deepEqual([...item.rules],['条件 1 · 同文条件','条件 3 · 同文条件']);
   assert.ok(!codes.has(item.code));codes.add(item.code);
  }
  assert.equal(receipt.items.length,codes.size);
  assert.equal(pool.loadedSignals,2*codes.size);
  assert.ok(ui.calls.length<=5);
 }while(receipt.nextCursor);
 assert.equal(receipt.totalSignals,426);
 assert.equal(codes.size,213);
 assert.equal(ui.calls.length,5);
 assert.ok(ui.calls.every(path=>/^\/api\/v6\/matches\?limit=50(?:&cursor=[A-Za-z0-9_-]+)?$/.test(path)));
});

test('C03 never appends an interrupted, inconsistent or unauthorized page',async()=>{
 const store=batch(51),ui=reader(store);
 const first=(await ui.read()).data.pool.receipt;
 ui.fail({status:'error',error:{code:'TIMEOUT'}});
 assert.equal((await ui.read(first)).error.code,'TIMEOUT');
 const next=store.page({cursor:first.nextCursor});
 for(const patch of [{snapshotId:'0'.repeat(24)},{totalSignals:103},{items:[first.items[0]]},{items:[{...next.items[0],hit:[]}]}]){
  ui.fail({data:{...next,...patch}});
  assert.equal((await ui.read(first)).error.code,'SNAPSHOT');
 }
 assert.equal(first.items.length,50);
 const calls=ui.calls.length;
 assert.equal((await ui.read(first,{sessionRole:'view'})).error.code,'READ_ONLY');
 assert.equal(ui.calls.length,calls);
 assert.equal((await ui.read(first)).data.pool.receipt.items.length,51);
});

test('C03 a zero-row page without a verified roster stays unjudged',async()=>{
 const ui=reader(batch(0));
 const pool=(await ui.read()).data.pool;
 assert.equal(pool.outcome.state,'unjudged');
 assert.equal(pool.verifiedEmpty,false);
 assert.equal(pool.count,null);
});
