'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {filterCandidate}=require('../src/core/risk-filter');
const opts={minTurnover:1e7};

// 反例：伪造/缺失的成交额与风险分不得被当作中性 0 而通过统一风险否决。
test('unknown turnover and risk score cannot be coerced into a passing candidate',()=>{
 for(const value of [NaN,Infinity,'1e9','unknown',{},null,undefined,[]]){
  const bad=filterCandidate({code:'000001',avgTurnover:value,riskScore:25},opts);
  assert.equal(bad.pass,false,'unknown turnover: '+String(value));
  const badScore=filterCandidate({code:'000001',avgTurnover:1e8,riskScore:value},opts);
  assert.equal(badScore.pass,false,'unknown risk score: '+String(value));
 }
 assert.equal(filterCandidate({code:'000001',avgTurnover:'1e8',riskScore:'NaN'},opts).pass,false);
});

test('forged option thresholds cannot disable the risk veto',()=>{
 for(const minTurnover of [NaN,Infinity,-1,'1e7'])
  assert.equal(filterCandidate({code:'000001',avgTurnover:0,riskScore:0},{minTurnover}).pass,false,'minTurnover '+String(minTurnover));
 for(const maxRiskScore of [NaN,Infinity,-1,101,'75'])
  assert.equal(filterCandidate({code:'000001',avgTurnover:1e8,riskScore:99},{maxRiskScore}).pass,false,'maxRiskScore '+String(maxRiskScore));
});

// 干净正例：合法真实字段不被误杀，原有硬风险理由逐项保留。
test('valid candidate and original hard-risk reasons are preserved',()=>{
 const clean=filterCandidate({code:'000001',avgTurnover:1e8,riskScore:25},opts);
 assert.equal(clean.pass,true);assert.equal(clean.code,'000001');assert.deepEqual(clean.reasons,[]);
 assert.equal(filterCandidate({code:'000002',avgTurnover:1e8,riskScore:25,limitUpLocked:true},opts).pass,false);
 assert.match(filterCandidate({code:'000003',avgTurnover:1e8,riskScore:25,limitUpLocked:true},opts).reasons.join(),/涨停/);
 assert.match(filterCandidate({code:'000004',avgTurnover:1e8,riskScore:25,isST:true},opts).reasons.join(),/ST/);
 assert.match(filterCandidate({code:'000005',avgTurnover:1e8,riskScore:25,suspended:true},opts).reasons.join(),/停牌/);
 assert.match(filterCandidate({code:'000006',avgTurnover:1,riskScore:25},opts).reasons.join(),/流动性不足/);
 assert.match(filterCandidate({code:'000007',avgTurnover:1e8,riskScore:80},opts).reasons.join(),/综合风险过高/);
 assert.equal(filterCandidate({code:'000008',avgTurnover:1e8,riskScore:25,limitUpLocked:true},{...opts,allowLimitUpLocked:true}).pass,true);
});
