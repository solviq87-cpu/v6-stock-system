'use strict';
// #168 SYS42 / REVIEW10. Node 22 in V6_BO. Exercise the original producer
// calls and two real readers; no network, account, chart or notification.
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const file=path.resolve('tests/pick-producer-freeze.test.js');
const src=fs.readFileSync(file,'utf8'),req=require('node:module').createRequire(file);
const {setup,day,at,rows,write,publication,store,dailyReview}=
 Function('require',src.slice(0,src.indexOf('\ntest('))+'\nreturn {setup,day,at,rows,write,publication,store,dailyReview}')(req);
const {readStrategyMatches}=req('../src/core/strategy-match-history');
const callbacks=[],isolated=()=>setup({after:f=>callbacks.push(f)}).root;
let control;
const codes=['600000','600001','600002'];
function record(root,list,stamp,now,producer='yier',complete=true){
 const sample=list.map(i=>rows(1,+codes[i])[0]);
 return write(root,publication(producer,sample,at+stamp,{completePublishedList:complete,...(control&&stamp===30?{sourceContext:{batch:2}}:{})}),at+now);
}
function views(root,t){
 const now=at+t;
 const review=dailyReview({day,root,now,includeAccountReview:false}).producerReview;
 const matches=readStrategyMatches({dailyRoot:root,tradeDate:day,now,limit:100});
 const signals=matches.items.flatMap(s=>s.signals.filter(v=>v.kind==='pool').map(r=>({...r,code:s.code})));
 return {review,signals,matches};
}
try{

 const tested=[];
 for(control of [true,false])for(const producer of ['yier','lianban']){
  const root=isolated();
  const a=record(root,[0,2],20,20,producer);
  const b=record(root,[1,2],15,21,producer);
  const side=record(root,[0,2],22,22,producer==='yier'?'lianban':'yier');
  const retry=record(root,[1,2],15,23,producer);
  assert.equal(a.data.completePublishedList,true);
  assert.equal(b.data.outOfOrder,true);
  assert.equal(b.data.completePublishedList,false);
  assert.deepEqual(b.data.withdrawn,[]);
  assert.equal(retry.hash,b.hash);
  const before=views(root,24);
  const state=(v,i,p=producer)=>v.review.rows.find(r=>r.producer===p&&r.code===codes[i]);
  assert.equal(state(before,0).currentStatus,'selected');
  assert.equal(state(before,1).currentStatus,'late-publication');
  assert.equal(state(before,2).currentStatus,'selected');
  assert.equal(before.matches.totalStocks,3);
  assert.equal(before.matches.totalSignals,6);
  const c=record(root,[1,2],30,30,producer);
  const retryCurrent=record(root,[1,2],30,31,producer);
  const after=views(root,32);
  const expired=v=>v.signals.filter(r=>r.strategyId===producer&&r.state==='已被后续名单撤回');
  assert.equal(retryCurrent.hash,c.hash);
  assert.equal(state(after,0,side.data.producer).currentStatus,'selected');
  assert.equal(state(after,1).firstFreezeHash,b.hash);
  assert.deepEqual(state(after,1).tasks.map(t=>t.id),b.data.rows[0].tasks.map(t=>t.id));
  const stats=after.review.producerCounts[producer];
  const reentered=record(root,[0,2],40,40,producer);
  const last=views(root,41);
  const checks={
   laterDistinct:c.hash!==b.hash&&!c.reused&&c.data.completePublishedList===true&&!c.data.outOfOrder,
   currentWithdrawal:c.data.withdrawn.length===1&&c.data.withdrawn[0].code===codes[0]&&c.data.withdrawn[0].from===a.hash,
   currentState:state(after,0).currentStatus==='withdrawn'&&state(after,1).currentStatus==='selected',
   currentCounts:stats.selected===3&&stats.currentSelected===2&&stats.withdrawn===1&&stats.publications===3,
   currentReferences:expired(after).length===1&&expired(after)[0].reference===a.hash,
   noZero:after.matches.totalStocks===3&&after.matches.totalSignals===8,
   restored:state(last,0).currentStatus==='selected'&&state(last,1).currentStatus==='withdrawn',
   nextWithdrawal:reentered.data.withdrawn.length===1&&reentered.data.withdrawn[0].from===c.hash,
   readReferences:expired(last).length===2&&expired(last).map(r=>r.reference).includes(c.hash),
   replayCount:last.matches.totalSignals===10&&last.review.producerCounts[producer].currentSelected===2};
  assert.equal(last.review.taskCount,25);
  assert.equal(last.review.performanceCertified,false);
  assert.equal(last.review.centralCoverageCertified,false);
  const stored=store.readEvents(path.join(root,day));
  const old=views(root,24);
  assert.equal(old.matches.snapshotId,before.matches.snapshotId);
  assert.equal(old.matches.totalSignals,6);
  assert.equal(state(old,0).currentStatus,'selected');
  assert.deepEqual(store.readEvents(path.join(root,day)),stored);
  tested.push({producer,control,checks:Object.keys(checks).length,failed:Object.keys(checks).filter(k=>!checks[k])});
 }
 console.log(JSON.stringify({controlled:true,dispatch:false,groups:tested}));
 if(tested.some(g=>g.failed.length))process.exitCode=1;
}finally{for(const f of callbacks.reverse())f()}
