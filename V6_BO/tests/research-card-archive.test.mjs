import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyArchiveView,readCardArchive,projectCardArchive} from '../public/nova/research-card-archive.mjs';

const view={schemaVersion:1,mode:'research-workspace',asOf:1300,researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false};
test('research cards share one scoped archive GET and retain the original report identity',async()=>{
 const calls=[];
 const selectedRun={symbol:'600000',id:'a'.repeat(64),provider:'tencent',tradeDate:'2026-11-30',asOf:1234,recordedAt:1250,systems:[],bars:[]};
 const ctx={signal:new AbortController().signal,api:async(url,options)=>{
  calls.push([url,options]);return {ok:true,result:{...view,selectedRun}};
 }};
 const [a,b]=await Promise.all([readCardArchive(ctx,'600000'),readCardArchive(ctx,{code:'600000'})]);
 assert.deepEqual(calls,[['/api/research/workspace?limit=1&symbol=600000',{signal:ctx.signal}]]);
 assert.equal(a,b);
 assert.equal(projectCardArchive(a,'systems').result.archiveHash,selectedRun.id);
 assert.equal(projectCardArchive(a,'rules36').archiveMissing,true);
 assert.equal(projectCardArchive({selectedRun:null},'history').archiveMissing,true);
 await assert.rejects(readCardArchive(ctx,'000001'),/归档证券不一致/);
});

test('a denied read clears the pending cache, and a new account never shares the prior response',async()=>{
 let available=false,calls=0;
 const ctx={signal:new AbortController().signal,api:async()=>{calls++;return {ok:available,result:{...view,selectedRun:null}};}};
 await assert.rejects(readCardArchive(ctx,''),/无法读取/);available=true;
 await readCardArchive(ctx,'');assert.equal(calls,2);
 const separate={...ctx,signal:new AbortController().signal};
 await readCardArchive(separate,'');assert.equal(calls,3);
});

test('a screen-only archive requires a proven denominator and matching original receipt',()=>{
 const dailyConclusion={sourceScreenId:'screen-a',priority:[],watch:[]};
 const display=screening=>projectCardArchive({dailyConclusion,screening},'decision');
 assert.equal(display({runId:'screen-a',inputTotal:null}).archiveMissing,true);
 assert.equal(display({runId:'screen-b',inputTotal:0}).archiveMissing,true);
 assert.equal(display({runId:'screen-a',inputTotal:0}).result.archiveHash,'screen-a');
});

test('archive selection cannot substitute another edition, scope or time for the requested original',()=>{
 const run={id:'d'.repeat(64),symbol:'600519',recordedAt:1299};
 const query=new URLSearchParams({symbol:run.symbol,runId:run.id,asOf:'1300'});
 for(const selectedRun of [null,{...run,id:'c'.repeat(64)},{...run,recordedAt:1301},{...run,symbol:'002077'}])
  assert.throws(()=>verifyArchiveView({...view,selectedRun},query));
 assert.throws(()=>verifyArchiveView({...view,asOf:1301,selectedRun:run},query));
 assert.equal(verifyArchiveView({...view,selectedRun:run},query).selectedRun,run);
});
