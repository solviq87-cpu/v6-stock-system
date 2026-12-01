import test from 'node:test';
import assert from 'node:assert/strict';
import {readCardArchive,projectCardArchive} from '../public/nova/research-card-archive.mjs';

test('research cards share one scoped archive GET and retain the original report identity',async()=>{
 const calls=[];
 const selectedRun={symbol:'600000',id:'a'.repeat(64),provider:'tencent',tradeDate:'2026-11-30',asOf:1234,systems:[],bars:[]};
 const ctx={signal:new AbortController().signal,api:async(url,options)=>{
  calls.push([url,options]);return {ok:true,result:{selectedRun}};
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
 const ctx={signal:new AbortController().signal,api:async()=>{calls++;return {ok:available,result:{selectedRun:null}};}};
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
