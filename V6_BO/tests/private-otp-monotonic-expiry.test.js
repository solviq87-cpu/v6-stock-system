'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createPrivateOtp}=require('../src/server/private-otp');
function fixture(){
 const state={wall:Date.UTC(2026,11,11),mono:0},guards=[],codes=[];
 const records=new Map(),hits=new Map();
 const otp=createPrivateOtp({records,hits,now:()=>state.wall,monotonicNow:()=>{
  if(state.mono==='throws')throw Error('synthetic clock failure');return state.mono;
 }});
 const scope={account:'synthetic',purpose:'reset-password',client:'isolated',ip:'127.0.0.1',binding:''};
 const issue=()=>otp.issue(scope,(code,_minutes,_report,_label,guard)=>{codes.push(code);guards.push(guard);return true;});
 return {state,otp,scope,issue,records,hits,guards,codes};
}
test('a frozen wall clock cannot keep challenges or queued codes valid beyond five elapsed minutes',()=>{
 const h=fixture(),issued=h.issue();assert.equal(issued.ok,true);
 h.state.mono=300000;
 assert.equal(h.otp.status(h.scope,issued.ticket).ok,false);
 assert.equal(h.guards[0].isCurrent(),false);
 assert.equal(h.otp.verify(h.scope,issued.ticket,h.codes[0]).ok,false);
});
test('a slowly advancing wall clock cannot extend an already exchanged one-time grant',()=>{
 const h=fixture(),issued=h.issue();h.state.mono=200000;h.state.wall+=50000;
 const grant=h.otp.verify(h.scope,issued.ticket,h.codes[0]);
 assert.equal(grant.ok,true);assert.equal(grant.expiresIn,100);
 h.state.mono=300000;h.state.wall+=25000;
 assert.equal(h.otp.grant(h.scope,grant.otpToken,false),false);
});
test('status uses the earlier remaining lifetime and accumulates fractional elapsed observations',()=>{
 const h=fixture(),issued=h.issue();
 for(let i=1;i<=2501;i++){h.state.mono=i*0.4;h.otp.status(h.scope,issued.ticket);}
 assert.equal(h.otp.status(h.scope,issued.ticket).expiresIn,299);
 h.state.wall+=200000;
 assert.equal(h.otp.status(h.scope,issued.ticket).expiresIn,100);
});
test('elapsed resend cooldown preserves the original deadline and failed attempt count',()=>{
 const h=fixture(),first=h.issue(),absolute=h.guards[0].expiresAt;
 h.otp.verify(h.scope,first.ticket,'invalid');h.otp.verify(h.scope,first.ticket,'invalid');
 h.state.mono=59999;const early=h.issue();assert.equal(early.resendAfter,1);assert.equal(h.codes.length,1);
 h.state.mono=60000;const resend=h.issue();
 assert.equal(resend.ticket===first.ticket,true);assert.equal(h.codes.length,2);
 assert.equal(h.guards[1].expiresAt,absolute);assert.equal(resend.expiresIn,240);
 assert.equal(h.guards[0].isCurrent(),false);
 assert.equal(h.otp.verify(h.scope,first.ticket,'invalid').ok,false);
 assert.equal(h.otp.verify(h.scope,first.ticket,h.codes[1]).ok,false);
});
test('resending a frozen-clock challenge does not extend its original elapsed deadline',()=>{
 const h=fixture(),first=h.issue();h.state.mono=60000;h.issue();
 h.state.mono=300000;
 assert.equal(h.otp.verify(h.scope,first.ticket,h.codes.at(-1)).ok,false);
 assert.equal(h.guards.at(-1).isCurrent(),false);
});
test('monotonic failures revoke challenges and grants without resetting rate budgets',()=>{
 for(const invalid of [NaN,Infinity,-1,'throws']){
  const h=fixture(),challenge=h.issue();
  const grant=h.otp.verify(h.scope,challenge.ticket,h.codes[0]);assert.equal(grant.ok,true);
  const second=h.issue();assert.equal(second.ok,true);
  assert.equal(h.otp.takeBudget('synthetic','one',1),true);
  h.state.mono=invalid;assert.equal(h.otp.status(h.scope,second.ticket).ok,false);
  assert.equal(h.guards.at(-1).isCurrent(),false);
  h.state.mono=1;
  assert.equal(h.otp.grant(h.scope,grant.otpToken,true),false);
  assert.equal(h.otp.takeBudget('synthetic','one',1),false);
 }
});
test('an observed monotonic reversal cannot revive authority after recovery',()=>{
 const h=fixture();h.state.mono=100;const issued=h.issue();
 h.state.mono=200;assert.equal(h.otp.status(h.scope,issued.ticket).ok,true);
 h.state.mono=199;assert.equal(h.guards[0].isCurrent(),false);
 h.state.mono=201;assert.equal(h.otp.status(h.scope,issued.ticket).ok,false);
});
test('a wall-clock forward jump followed by freezing does not extend a newly issued challenge',()=>{
 const h=fixture();h.issue();h.state.wall+=86400000;h.state.mono=10;
 const fresh=h.issue();assert.equal(fresh.ok,true);
 h.state.mono=300010;
 assert.equal(h.otp.status(h.scope,fresh.ticket).ok,false);
});
test('wall-clock expiration remains earlier than a valid monotonic deadline',()=>{
 const h=fixture(),issued=h.issue();h.state.wall+=300000;
 assert.equal(h.otp.status(h.scope,issued.ticket).ok,false);assert.equal(h.guards[0].isCurrent(),false);
});
test('expired scoped lookups retire both ticket indexes or the exchanged grant without clearing send limits',()=>{
 const h=fixture(),first=h.issue();
 h.state.mono=300000;
 assert.equal(h.otp.status(h.scope,first.ticket).ok,false);
 assert.equal(h.records.size,0);
 const next=h.issue(),grant=h.otp.verify(h.scope,next.ticket,h.codes.at(-1));
 assert.equal(grant.ok,true);
 assert.equal(h.otp.grant({...h.scope,client:'other'},grant.otpToken,true),false);
 assert.equal(h.records.size,1);
 h.state.wall+=300000;
 assert.equal(h.otp.grant(h.scope,grant.otpToken,false),false);
 assert.equal(h.records.size,0);
 assert.equal(h.hits.size,1);
});
test('at capacity an expired budget can be reused before the next sweep, but a renewed budget stays protected',()=>{
 const h=fixture(),take=i=>h.otp.takeBudget('synthetic',i,1);
 for(let i=0;i<5000;i++)assert.equal(take(i),true);
 h.state.wall+=599999;
 assert.equal(take(5000),false);
 h.state.wall++;
 assert.equal(take(0),true);
 assert.equal(take(5000),true);
 assert.equal(take(0),false);
 assert.equal(h.hits.size,5000);
});
