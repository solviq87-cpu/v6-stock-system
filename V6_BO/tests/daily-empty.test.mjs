import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyEmptyReceipt,emptyPoolOutcome,closedPoolArchiveState} from '../public/nova/pool-receipt.mjs';
const day='2026-12-21';
const pub={screened:0,scanned:2,scannedAt:100,excluded:2,unjudged:0,codes:[],skipped:{suRun:2},
 reasons:[{key:'suRun',count:2,label:'连续收涨不足 3 天'}]};
const basis={publication:pub,stale:false,day,expect:day,freshN:2,totalN:2};
function outcome(run,b=basis,target=day,key='steadyUp'){
 const state={dailyPoolRuns:{[key]:run},[key]:[],[key+'Basis']:b};
 const data={items:[],snapshotDay:b?.day,...dailyEmptyReceipt(state,key,101)};
 return emptyPoolOutcome(data,'steady',closedPoolArchiveState(data,target)).state;
}
test('daily pool current run takes precedence over retained empty boards',()=>{
 assert.equal(outcome('not-run',null),'not-run');
 assert.equal(outcome('empty'),'zero-hit');
 for(const v of ['unconfirmed','computing','not-run',undefined])assert.equal(outcome(v),'unjudged');
 assert.equal(outcome('empty',basis,'2026-12-22'),'unjudged');
 for(const patch of [{stale:true},{freshN:1},{expect:'2026-12-22'},{totalN:3}])
  assert.equal(outcome('empty',{...basis,...patch}),'unjudged');
});
test('partial or contradictory exclusions and missing required models cannot certify empty',()=>{
 for(const patch of [{scannedAt:102},{unjudged:1},{codes:['600884']},{screened:1},{excluded:1},
   {skipped:{}},{reasons:[]},{scanned:0}])
  assert.equal(outcome('empty',{...basis,publication:{...pub,...patch}}),'unjudged');
 for(const key of ['ztPre','trendScan']){
  assert.equal(outcome('empty',basis,day,key),'unjudged');
  assert.equal(outcome('empty',{...basis,publication:{...pub,n:1,ver:3,model:'a'.repeat(64)}},day,key),'zero-hit');
 }
});
