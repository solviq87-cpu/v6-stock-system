'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {homeAccountReadout}=require('../src/core/home-account-readout');
const {createFixture}=require('./helpers/v6-studio-fixture');
const now=Date.parse('2026-11-30T10:00:00+08:00');
const readers=()=>({
  readManual:()=>({revision:2,positions:[{userConfirmed:true,quantity:100,lastFillAt:now-2000}]}),
  readAccount:id=>({mode:'authoritative-paper-readonly-projection',accountId:id,paperOnly:true,authoritative:true,
    events:[],eventCount:0,accounting:{droppedTradeCount:0}}),
  readHistory:()=>({scope:'assistant-scheduled-reports-v1',readOnly:true,receiverConfirmed:false,capturedTransitions:2,
    rows:[{status:'gateway-accepted',at:now-1000},{status:'sending',at:now-2000}]})
});
test('home reads keep confirmed positions, retained paper fills and gateway evidence separate',async()=>{
 const r=await homeAccountReadout(readers(),now);
 assert.deepEqual(r.positions,{state:'observed',open:1,revision:2,lastFillAt:now-2000});
 assert.equal(r.pool.state,'empty');assert.equal(r.pre.state,'empty');assert.equal(r.notice.acceptedAt,now-1000);
 assert.equal(r.notice.deviceReceivedAt,null);assert.equal(r.notice.readAt,null);
});
test('an unavailable private source cannot turn into zero or discard a different account result',async()=>{
 const r=readers();r.readManual=()=>{throw Error()};r.readHistory=()=>({});const base=r.readAccount;
 r.readAccount=id=>id==='pre'?{}:base(id);
 const result=await homeAccountReadout(r,now);
 for(const key of ['positions','pre','notice'])assert.deepEqual(result[key],{state:'unavailable'});
 assert.equal(result.pool.count,0);
});
test('normal private HTTP route returns separate projections and denies the read-only viewer',async t=>{
 const server=await createFixture({count:0});t.after(()=>server.close());
 const reply=await server.request('/api/decision-center/account-summary');
 assert.equal(reply.body.ok,true);assert.equal(reply.body.summary.positions.state,'empty');
 assert.equal(reply.body.summary.pre.state,'empty');
 const seen=await server.request('/api/decision-center/account-summary','GET',null,server.viewerToken);
 const body=seen.body;assert.equal(body.readOnly,true);assert.equal(body.locked,true);assert.notEqual(body.ok,true);assert.equal(body.summary,undefined);
});

test('news summary respects original receipt times and withdrawals across versions',async()=>{
 const {latestSourcedNews}=await import('../public/nova/market-evidence.js');
 const base={source:'公告源',url:'https://example.org/notice',eventId:'a1',title:'原文',publishedAt:now-3000};
 const read=items=>latestSourcedNews({goodNews:{items}},{now});
 assert.equal(read([base]).publishedAt,base.publishedAt);
 assert.equal(read([{...base,receivedAt:now+1}]),null);
 assert.equal(read([{...base,receivedAt:now-4000}]),null);
 assert.equal(read([base,{...base,publishedAt:now-1000,retracted:true}]),null);
 assert.equal(read([base,{...base,publishedAt:now+1,receivedAt:now+2,retracted:true}]).title,'原文');
});
