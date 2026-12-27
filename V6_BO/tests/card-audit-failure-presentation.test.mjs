import test from 'node:test';
import assert from 'node:assert/strict';
import {readCardEvidence,cardRouteStatus,cardDataSummary} from '../public/nova/card-audit.mjs';

const path='/api/opportunity-radar/receiver';
async function read(reply){
 let calls=0;
 const report=await readCardEvidence({
  code:'600000',role:'edit',onlyPaths:[path],signal:new AbortController().signal,
  api:async url=>{
   if(url==='/api/state')return {sessionRole:'edit',authenticated:true,snapshotSchemaVersion:1,
    snapshotDay:'2026-12-18',dashboard:{},marketClock:{day:'2026-12-20',openDay:false,trading:false}};
   assert.equal(url.split('?')[0],path);
   calls++;return reply();
  }
 });
 assert.equal(calls,1);
 assert.doesNotMatch(JSON.stringify(report),/PRIVATE/);
 assert.equal(cardDataSummary(report.cards).normal,0);
 const route=report.cards.flatMap(c=>c.routes).find(r=>r.path===path);
 assert.ok(route);
 return route;
}

test('a rejected local receipt keeps technical evidence and both Phoenix displays use the safe data status',async()=>{
 const route=await read(()=>({ok:true,result:{error:'PRIVATE'}}));
 assert.equal(route.failure,'local-evidence-rejected');
 assert.equal(route.reason,'回包未通过 · 已收到响应，未通过本地证据核验');
 assert.equal(cardRouteStatus(route),'数据异常 · 已收到响应，内容与预期不符');
 assert.equal(cardRouteStatus({...route,reason:'PRIVATE'}),cardRouteStatus(route));
});

test('transport errors, HTTP denials and business refusals retain distinct status without exposing raw details',async()=>{
 for(const [status,expected] of [[0,'请求失败或超时'],[403,'HTTP 403'],[200,'业务条件未满足']]){
  const route=await read(()=>{throw Object.assign(Error('PRIVATE'),{status,body:{ok:false,error:'PRIVATE'}});});
  assert.equal(route.reason,expected);
  assert.equal(cardRouteStatus(route),expected);
  assert.equal(route.failure,undefined);
 }
});
