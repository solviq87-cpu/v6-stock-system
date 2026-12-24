import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeView} from '../public/nova/muse-wiring-boards.mjs';
import {fourteenEvidenceView} from '../public/nova/muse-wiring-module04.mjs';
import {validateEnvelope} from '../public/nova/muse-wiring-envelope.mjs';

const code='600000',date='2025-12-19',at=Date.parse('2025-12-20T12:09:00+08:00');
const expect={code,date:'2025-12-21'};
function input(){
 const items=Array.from({length:14},(_,idx)=>({i:idx+1,name:'条件'+(idx+1),unknown:true,ok:false,branches:[],at:null}));
 items[1]={i:2,name:'股价',ok:true,at,source:'tencent',branches:[[{field:'股价',op:'<',threshold:40,val:10,unit:'元'}]]};
 return {code,ok:true,price:10,asOf:date,brief:{date:'20251219'},algo:{t:[{date:'20251128'}]},
  fourteenReview:{items,code,comparisonVersion:1,evaluatorVersion:'v6-fourteen-native-2',tradeDate:date,
   quoteAt:Date.parse(date+'T15:05:00+08:00'),quoteRecordId:'a'.repeat(64),delayedReceipt:true,
   retrospective:true,canTrade:false,canTrain:false,canNotify:false,status:'available',verdict:'unknown',
   receivedAt:at-2000,historyReceivedAt:at,availableAt:at,evaluatedAt:at+2000}};
}
test('analyze validates compact summary dates and exact original millisecond receipts in their designated fields',()=>{
 const a=input();
 assert.equal(analyzeView(a,expect).state,'ok');
 assert.equal(analyzeView(a,expect).price,10);
 const rows=fourteenEvidenceView(a,{code});
 assert.equal(rows.judged,1);assert.equal(rows.rows[1].observed,10);
 assert.equal(validateEnvelope(a,{structuralOnly:true}).ok,false);
});
test('analyze still rejects unsupported locations, cross-day summary, impossible dates, bad clocks and rejection signals',()=>{
 for(const mutate of [
   a=>a.brief.date='20251218',a=>a.algo.t[0].date='20250230',a=>a.algo.t[0].date='20251222',
   a=>a.other={date:'20251219'},a=>a.at=at,a=>a.fourteenReview.items[1].at++,
   a=>a.fourteenReview.items[1].at=at/1000,a=>a.fourteenReview.code='000001',
   a=>a.fourteenReview.receivedAt=at+1,a=>a.fourteenReview.quoteAt=Number.MAX_SAFE_INTEGER,
   a=>a.fourteenReview.items[1].denied=true,a=>a.ok=false
 ]){
  const a=input();mutate(a);assert.equal(analyzeView(a,expect).price,null,String(mutate));
 }
});
