'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {evaluateRelay}=require('../src/selection/relay');
const {classifySectorRoles}=require('../src/selection/relay-theme');
const {fixture,day,compact,stamp,now,receivedAt,codes}=require('./fixtures/personal-relay.cjs');
const {createFusion}=require('../src/selection/relay-fusion');
test('original seal, CCI, role, theme and ranking evidence survive independent projection',()=>{
 const state=fixture(),before=structuredClone(state);
 const {limits,'relay-first':first,'relay-next':next,'relay-second':second}=evaluateRelay(state,now);
 assert.deepEqual(state,before);
 assert.equal(limits.receipt.wholeMarketCertified,false);
 assert.equal(limits.items.length,8);
 assert.deepEqual(first.items.map(x=>x.code),[codes[0],codes[3],codes[4]]);
 assert.deepEqual(next.items.map(x=>x.code),[codes[1],codes[2],codes[5],codes[7]]);
 assert.equal(second.items.length,3);
 assert.ok(second.items.every(r=>next.items.includes(r)&&r.level===2&&r.targetLevel===3));
 const third=next.items.find(r=>r.level===3);
 assert.equal(third.targetLevel,4);
 assert.equal(third.maxLb,7);
 assert.equal(third.role,'deputy');
 assert.equal(third.sectorStrength.score,74);
 assert.match(first.items[0].why,/硬板无开板.*CCI466.7.*主流/);
 for(const pool of [first,second,next]){
  assert.equal(pool.status,'partial');
  assert.match(pool.missing.join(''),/资金/);
  for(const r of pool.items){
   assert.equal(r.score,92);
   assert.equal(r.sealStrength,19.23);
   const rule=r.conditionEvidence.find(c=>c.id.endsWith(':ranking-floor'));
   assert.deepEqual([rule.threshold,rule.updatedAt,rule.value],[55,now,92]);
   assert.equal(r.researchEvidence.receivedAt,receivedAt);
   assert.equal(r.sectorStrength.inflowSum,null);
   assert.equal(r.calibrationCertified||r.learningEligible||r.canNotify||r.canTrade||r.canRecommend,false);
  }
 }
});
test('shared six-slot ranking never grows a second independent two-board universe',()=>{
 const out=evaluateRelay(fixture([2,3,2,3,2,3,2,3]),now);
 assert.equal(out['relay-next'].items.length,6);
 assert.equal(out['relay-second'].items.length,3);
 assert.deepEqual(out['relay-first'],{status:'complete',items:[],missing:[],riskBlocked:[]});
});
test('29, 200 and 500 亿 total caps do not affect original float-cap adjustment',()=>{
 for(const total of [29,200,500]){
  const state=fixture();
  Object.assign(state.ztPool[0],{totalCap:total*1e8,mktCap:total*1e8});
  const r=evaluateRelay(state,now)['relay-first'].items.find(x=>x.code===codes[0]);
  assert.equal(r.score,92);
  assert.match(r.why,/小盘\(<50亿\)/);
  assert.equal(r.floatCap,26e8);
 }
});
test('missing source, retained startup, mismatched dates, unresolved batch and retractions do not mean zero',()=>{
 for(const change of [s=>s.ztDayProbed=false,s=>s.ztPoolSourceStatus.status='retained',
  s=>s.ztDay='20261224',s=>s.ztPoolSourceStatus.sourceTradeDate=compact,
  s=>s.ztPool[0].withdrawn=true,s=>s.ztPool[1].poolEvidence.reportedCount=7,
  s=>s.ztPool[0].factEvidence.observedAt++,s=>s.ztPool[0].researchEvidence.batchId=2]){
  const s=fixture();change(s);
  for(const group of Object.values(evaluateRelay(s,now)))assert.equal(group.status,'unavailable');
 }
 assert.equal(evaluateRelay(fixture(),stamp('14:56')).limits.status,'unavailable');
 assert.equal(evaluateRelay(fixture(),now+86400000)['relay-first'].status,'unavailable');
});
test('incomplete settlement, imports, future receipts and missing condition inputs are not evaluated',()=>{
 for(const change of [k=>k.rows.pop(),k=>k.rows.shift(),k=>k.imported=true,k=>k.sourceAt=now+1,
  k=>k.receivedAt=stamp('14:59'),k=>k.priceBasis='adjusted',k=>k.code=codes[1],
  k=>k.rows.at(-1).close=10.95,(k,z)=>z.turnover=null,(k,z)=>z.sealAmount=null,(k,z)=>z.firstSeal=null]){
  const s=fixture();
  for(const z of s.ztPool.filter(r=>r.limitUpCount===1))change(s.klines.get(z.code),z);
  const first=evaluateRelay(s,now)['relay-first'];
  assert.equal(first.items.length,0);
  assert.ok(first.missing.length);
  assert.notEqual(first.status,'complete');
 }
});
test('risk blocks and ambiguous roles cannot become leaders by input ordering',()=>{
 for(const flag of [{suspended:true},{isST:true},{riskScore:85},{tradable:false}]){
  const s=fixture();Object.assign(s.ztPool[0],flag);
  const out=evaluateRelay(s,now)['relay-first'];
  assert.deepEqual(out.riskBlocked,[codes[0]]);
  assert.ok(out.items.every(r=>r.code!==codes[0]));
 }
 const tied=fixture([1,1]);tied.ztPool[0].amount=tied.ztPool[1].amount;
 for(const order of [tied.ztPool,tied.ztPool.slice().reverse()]){
  assert.equal(classifySectorRoles(order).leader,null);
  assert.equal(evaluateRelay({...tied,ztPool:order},now)['relay-first'].status,'insufficient');
 }
});
test('future learning evidence cannot retrospectively alter a research ranking',()=>{
 const s=fixture(),code=codes[0],{rows,name}=s.klines.get(code);
 s.model={n:500,updatedAt:now+1};
 s.learn={signals:Array.from({length:40},()=>({date:day,type:'yier',prob:60,ts:now+1,nd:{hit:true,limitUp:true}}))};
 const fuse=createFusion(s,now);
 assert.equal(fuse.laProb(code,name,rows,'up3'),null);
 for(const historical of [true,false]){
  const result=fuse(code,name,rows,'yier',60,undefined,historical);
  assert.deepEqual([result.prob,result.empN,result.la],[60,0,null]);
 }
});
