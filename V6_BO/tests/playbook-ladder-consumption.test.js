'use strict';
const test=require('node:test'),assert=require('node:assert/strict');

test('两种战法入口缺证不重跑梯队，真实零和边界仍按原风险规则处理',t=>{
 const ladder=require('../src/strategy/research-v2-limit-ladder-engine');
 const calls=t.mock.method(ladder,'classifyLimitLadder');
 const legacy=require('../src/strategy/research-playbook-engine').evaluatePlaybooks;
 const research=require('../src/strategy/research-v2-research-playbook-engine').evaluatePlaybooks;
 const bars=Array.from({length:30},(_,i)=>{
  const price=i===29?11:10;
  return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:price,high:price,low:price,close:price,volume:100000};
 });
 const stock={code:'000001',market:'main',bars,sectorHeatScore:65};
 const field=(result,id)=>result.playbooks.find(p=>p.id===id);
 for(const evaluate of [legacy,research]){
  const count=calls.mock.callCount();
  for(const scores of [{},{sealQualityScore:'90',auctionQualityScore:Infinity}]){
   const result=evaluate({...stock,...scores});
   for(const id of ['first_board_quality','first_to_second','second_to_third'])
    assert.equal(field(result,id).status,'insufficient_data');
  }
  assert.equal(calls.mock.callCount(),count);
  assert.equal(field(evaluate({...stock,sealQualityScore:0}),'first_board_quality').status,'not_matched');
  assert.equal(field(evaluate({...stock,sealQualityScore:70}),'first_board_quality').status,'candidate');
  assert.equal(field(evaluate({...stock,auctionQualityScore:65}),'first_to_second').status,'candidate');
  assert.equal(calls.mock.callCount(),count+3);
 }
 const risk={...stock,riskScore:85,sealQualityScore:70};
 const blocked=research(risk);
 assert.equal(blocked.matched,0);
 assert.ok(blocked.playbooks.every(p=>p.riskBlocked&&p.status==='risk_blocked'&&p.autoTrade===false));
 assert.equal(field(blocked,'first_board_quality').riskLevel,'high');
 const original=field(legacy(risk),'first_board_quality');
 assert.equal(original.status,'candidate');
 assert.equal(Object.hasOwn(original,'riskBlocked'),false);
});
