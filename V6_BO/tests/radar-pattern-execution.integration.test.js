'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const A=require('../analysis'),M=require('../myrules');
const {createOpportunityEvaluator}=require('../src/strategy/opportunity-observations');
const {createRuleChecks,createRadarRuleBatch,projectRuleBatch,RULES}=require('../src/core/radar-rule-execution');
const {PATTERNS}=require('../src/core/radar-pattern-execution');
const {projectNativeTechnicalPatterns}=require('../src/core/native-technical-pattern-evidence');
const now=Date.parse('2026-12-04T10:30:00+08:00'),code='600001';
const quote=()=>({code,name:'样本股份',quoteAt:now-500,receivedAt:now-200,quoteSource:'eastmoney',
 quoteMode:'public-live-unverified',canNotify:true,priceBasis:'unadjusted',price:15,pct:3,speed:1,amount:3e8,turnover:5,floatCap:60e8});
const bars=(closes,volumes=[])=>closes.map((close,i)=>({date:new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10),
 code,priceBasis:'unadjusted',open:close-.02,close,high:close+.05,low:close-.05,volume:volumes[i]??100,pct:0}));
const flat=(n=80)=>bars(Array(n).fill(10));
const snapshot=rows=>({code,priceBasis:'unadjusted',source:'tencent',receivedAt:now-1000,rows});
const evaluator=(q,history)=>createOpportunityEvaluator({quotes:[q],now,getHistory:()=>history});
const run=(rows,q=quote())=>{const checks=createRuleChecks(),e=evaluator(q,rows==null?null:snapshot(rows)),prepared=e.prepare(q);
 return {checks,matches:prepared.run(checks),prepared};};
const get=(r,id)=>r.checks.patternChecks.find(p=>p.id===id);
const clone=v=>JSON.parse(JSON.stringify(v));
const nBars=()=>bars([10,10.5,11,10.8,10.6,10.7,11.2],[100,100,100,100,100,100,120]);
const duckBars=()=>bars(Array.from({length:80},(_,i)=>i<60?10+i*.04:i<69?12.4+(i-60)*.16:i<75?13.68-(i-68)*.22:12.36+(i-74)*.22),
 Array.from({length:80},(_,i)=>i===79?120:i>=73?60:100));
test('same original public evaluation captures the six original targets without adding any observation signal',()=>{
 const r=run(duckBars());
 assert.deepEqual(r.checks.patternChecks.map(p=>p.id),PATTERNS.map(p=>p.id));
 assert.equal(r.checks.patternChecks.length,6);assert.deepEqual(Object.keys(r.checks),RULES);
 assert.ok(r.matches.every(m=>RULES.includes(m.id)));
 assert.equal(get(r,'research/old-duck-head').status,'pass');
 assert.ok(!r.matches.some(m=>m.id.includes('duck')||m.id.includes('research/')));
});
test('N reversal retains the existing experimental definition instead of relabeling native N-limit',()=>{
 const r=run(nBars()),direct=projectNativeTechnicalPatterns({stock:quote(),rows:nBars()});
 assert.equal(get(r,'research/n-reversal').status,'pass');
 assert.equal(get(r,'research/n-reversal').status,direct.researchPatterns.candidates.find(p=>p.id==='research/n-reversal').status);
 assert.equal(get(r,'research/n-reversal').version,'research-bar-patterns-v1');
 assert.equal(get(r,'research/n-reversal').kind,'research');
 assert.ok(!r.checks.patternChecks.some(p=>p.id==='analysis/n-limit-window'));
});
test('left peak uses the original 61-bar inclusive volume and strict high conditions',()=>{
 const rows=flat(61);Object.assign(rows[60],{open:10.9,close:11,high:11.05,low:10.85,volume:180});
 const yes=run(rows);assert.equal(get(yes,'fourteen/volume-left-peak').status,'pass');
 assert.equal(get(yes,'fourteen/volume-left-peak').status,M.evaluateOne({stock:quote(),rows},{},{includePatternEvidence:true}).patternEvidence.patterns.find(p=>p.id==='fourteen/volume-left-peak').status);
 Object.assign(rows[60],{open:10,close:10.05,high:10.1,low:9.95});
 assert.equal(get(run(rows),'fourteen/volume-left-peak').status,'fail');
});
test('MA glue is the independent original subbranch, not the overall passing rule',()=>{
 const rising=bars(Array.from({length:80},(_,i)=>10+i));
 const native=M.evaluateOne({stock:quote(),rows:rising},{},{includePatternEvidence:true});
 assert.equal(native.items.find(p=>p.i===3).ok,true);
 assert.equal(get(run(rising),'fourteen/ma-glue-break').status,'fail');
 const glue=flat();Object.assign(glue[79],{open:10,close:10.1,high:10.15,low:9.95});
 assert.equal(get(run(glue),'fourteen/ma-glue-break').status,'pass');
});
test('box and strong trend retain their own original identities and formulas',()=>{
 const box=bars([...Array(15).fill(10),11]);assert.equal(get(run(box),'research/web-box-break-close').status,'pass');
 const strong=bars(Array.from({length:80},(_,i)=>10+i*.1));strong[65].pct=10;
 assert.equal(get(run(strong),'analysis/strong-trend-shape').status,'pass');
 assert.equal(get(run(strong),'analysis/strong-trend-shape').kind,'native');
});
test('old duck needs the full original 80 bars, not the five-branch 61-bar tail',()=>{
 const all=duckBars(),r=run(all);assert.equal(get(r,'research/old-duck-head').status,'pass');
 const short=run(all.slice(-61));assert.equal(get(short,'research/old-duck-head').status,'unknown');
 assert.equal(get(short,'research/old-duck-head').reason,'history-window-insufficient');
 assert.deepEqual(r.matches,short.matches);
 assert.deepEqual(RULES.map(k=>r.checks[k]),RULES.map(k=>short.checks[k]));
});
test('current or future bars and a different live price cannot replace the closed history used by the six targets',()=>{
 const q=quote(),h=snapshot(duckBars()),e=evaluator(q,h),before=e.prepare(q),initial=createRuleChecks();before.run(initial);
 h.rows.push({...h.rows.at(-1),date:'2026-12-04',open:99,high:100,low:98,close:99,volume:99999,finalized:false});
 h.rows.push({...h.rows.at(-1),date:'2026-12-07',finalized:true});
 const after=e.prepare(q),next=createRuleChecks();after.run(next);
 assert.equal(after.key,before.key);assert.deepEqual(next.patternChecks,initial.patternChecks);
 assert.deepEqual(run(duckBars(),{...q,price:900}).checks.patternChecks,initial.patternChecks);
});
test('missing history, eligibility and explicitly incompatible inputs remain unexamined, not negative',()=>{
 assert.ok(run(null).checks.patternChecks.every(p=>p.status==='unknown'&&p.reason==='history-missing'));
 assert.ok(run(duckBars(),{...quote(),suspended:true}).checks.patternChecks.every(p=>p.status==='unknown'&&p.reason==='evaluator-not-eligible'));
 const q=quote(),h={...snapshot(duckBars()),priceBasis:'qfq'},checks=createRuleChecks();
 evaluator(q,h)(q,checks);assert.ok(checks.patternChecks.every(p=>p.status==='unknown'));
 assert.ok(checks.patternChecks.every(p=>p.reason==='history-incompatible'));
});
test('invalid historical OHLC cannot pass either original fourteen pattern',()=>{
 const rows=flat();Object.assign(rows[79],{close:11,open:20,high:11.1,low:10,volume:200});
 const r=run(rows);
 for(const id of ['fourteen/volume-left-peak','fourteen/ma-glue-break']){
  assert.equal(get(r,id).status,'unknown');assert.equal(get(r,id).reason,'history-input-invalid');
 }
});
test('the 80-bar history snapshot and every consumed scalar participate in cache identity',()=>{
 const q=quote(),h=snapshot(duckBars()),e=evaluator(q,h),initial=e.prepare(q),checks=createRuleChecks();initial.run(checks);
 const first=checks.patternChecks.map(p=>({...p}));h.rows[0].close+=.001;h.rows[0].high+=.001;
 assert.notEqual(e.prepare(q).key,initial.key);
 for(const patch of [{open:12},{volume:125},{complete:false},{retracted:true},{priceBasis:'qfq'}]){
  const original=snapshot(duckBars()),previous=evaluator(q,original).prepare(q);Object.assign(original.rows[79],patch);
  const next=evaluator(q,original).prepare(q);assert.ok(next.key===null||next.key!==previous.key);
 }
 initial.run(checks);assert.deepEqual(checks.patternChecks,first);
});
test('an invalid additional 80-bar prefix cannot alter the original 61-bar branch results',()=>{
 const q=quote(),h=snapshot(duckBars()),e=evaluator(q,h),before=e.prepare(q),checks=createRuleChecks(),old=before.run(checks);
 h.rows[0].retracted=true;const after=e.prepare(q),next=createRuleChecks();
 assert.deepEqual(after.run(next),old);assert.deepEqual(RULES.map(k=>next[k]),RULES.map(k=>checks[k]));
 assert.equal(after.key,null);assert.ok(next.patternChecks.every(p=>p.status==='unknown'&&p.reason==='history-incompatible'));
});
test('the original fourteen default thresholds and no-limit identity invalidate shape cache',()=>{
 const q=quote(),h=snapshot(duckBars()),e=evaluator(q,h),first=e.prepare(q),old=M.DEFAULTS.glueSpread;
 try{M.DEFAULTS.glueSpread=old+.1;assert.notEqual(e.prepare(q).key,first.key);}finally{M.DEFAULTS.glueSpread=old;}
 A.setNoLimitFn(()=>false);
 try{const before=e.prepare(q);A.setNoLimitFn(c=>c===code);const after=e.prepare(q),checks=createRuleChecks();
  assert.notEqual(after.key,before.key);after.run(checks);
  assert.equal(checks.patternChecks.find(p=>p.id==='analysis/strong-trend-shape').status,'unknown');
 }finally{A.setNoLimitFn(null);}
});
test('the original public batch keeps actual computations, cache reuse and old unknown cache separate',()=>{
 const r=run(duckBars()),missing=run(null),batch=createRadarRuleBatch(5);
 batch.record('600001','evaluated',r.checks);batch.record('600002','reused',r.checks);
 batch.record('600003','evaluated',missing.checks);batch.record('600004','reused');batch.record('600005','quote-blocked');
 const value=projectRuleBatch(batch.finish(),{received:5,qualified:4}).patternExecution;
 assert.equal(value.evaluated,2);assert.equal(value.reused,2);assert.equal(value.canTrade,false);assert.equal(value.canNotify,false);
 const duck=value.patterns.find(p=>p.id==='research/old-duck-head');
 assert.deepEqual([duck.matched,duck.checkedNoHit,duck.notChecked,duck.reusedMatched,duck.reusedUnknown],[1,0,1,1,1]);
 assert.deepEqual(duck.missingReasons,[{reason:'history-missing',evaluated:1,reused:0}]);
});
test('malformed six-pattern summaries are withheld without erasing valid original five-rule evidence',()=>{
 const r=run(duckBars()),b=createRadarRuleBatch(1);b.record(code,'evaluated',r.checks);
 for(const mutate of [v=>v.canTrade=true,v=>v.patterns[0].matched++,v=>v.patterns[1].id=v.patterns[0].id,
  v=>v.patterns[0].version='other',v=>v.patterns[0].kind='native',v=>v.evaluated=2,
  v=>v.patterns[0].missingReasons.push({reason:'history-missing',evaluated:1,reused:0})]){
  const raw=clone(b.finish());mutate(raw.patternExecution);const read=projectRuleBatch(raw,{received:1,qualified:1});
  assert.equal(read.rules.length,5);assert.equal(read.patternExecution,null);
 }
 const legacy=clone(b.finish());delete legacy.patternExecution;
 assert.equal(projectRuleBatch(legacy,{received:1,qualified:1}).patternExecution,null);
});

function providerSeries(src='tx'){
 return {src,adjust:'qfq',frequency:'1d',receivedAt:now-1500,volumeUnit:'lots',sharesPerLot:100,
  rows:duckBars().map(({priceBasis,...r})=>r)};
}
test('original provider daily windows can support the six closed-bar targets without lending adjusted prices to live rules',()=>{
 for(const src of ['tx','em','ths']){
  const q=quote(),h=providerSeries(src),e=evaluator(q,h),p=e.prepare(q),checks=createRuleChecks();
  const noHistory=run(null,q);
  assert.deepEqual(p.run(checks),noHistory.matches);
  assert.deepEqual(Object.keys(checks).map(k=>checks[k]),Object.keys(noHistory.checks).map(k=>noHistory.checks[k]));
  assert.ok(p.key);
  const direct=run(duckBars()).checks.patternChecks;
  assert.deepEqual(checks.patternChecks.map(r=>[r.id,r.version,r.status]),direct.map(r=>[r.id,r.version,r.status]));
  assert.equal(checks.patternChecks.find(r=>r.id==='research/old-duck-head').status,'pass');
  assert.ok(checks.patternChecks.every(r=>r.historyBasis==='qfq'&&r.historyThrough===h.rows.at(-1).date));
  const b=createRadarRuleBatch(2);
  b.record(code,'evaluated',checks);b.record('600002','reused',checks);
  const raw=b.finish(),read=projectRuleBatch(raw,{received:2,qualified:2}).patternExecution;
  assert.deepEqual(read.adjustedHistory,{priceBasis:'qfq',evaluated:1,reused:1,earliestEnd:h.rows.at(-1).date,latestEnd:h.rows.at(-1).date});
  assert.equal(read.canNotify,false);assert.equal(read.canTrade,false);
  raw.patternExecution.adjustedHistory.evaluated++;
  assert.equal(projectRuleBatch(raw,{received:2,qualified:2}).patternExecution,null);
  h.rows.push({...h.rows.at(-1),date:'2026-12-04',close:900,finalized:false});
  const next=createRuleChecks();e.prepare({...q,price:800}).run(next);
  assert.deepEqual(next.patternChecks,checks.patternChecks);
  const previous=e.prepare(q).key;
  h.rows[0].volume=1000;assert.notEqual(e.prepare(q).key,previous);
 }
});
test('adjusted history never bypasses receipt, instrument, source, unit, basis, or withdrawal conflicts',()=>{
 for(const mutate of [h=>h.src='demo',h=>h.receivedAt=now+20,h=>delete h.receivedAt,h=>h.frequency='1m',
   h=>h.code='600002',h=>h.rows[2].symbol='600008',h=>h.rows.at(-1).priceBasis='unadjusted',
   h=>h.rows.at(-1).retracted=true,h=>h.sourceConflict=true,h=>h.rows.at(-1).fixture=true,
   h=>h.volumeUnit='shares',h=>h.adjust='hfq',h=>h.sharesPerLot=200,h=>h.source='sina']){
  const q=quote(),h=providerSeries();mutate(h);
  const e=evaluator(q,h),checks=createRuleChecks(),p=e.prepare(q);
  assert.deepEqual(p.run(checks),run(null,q).matches);
  assert.equal(p.key,null);
  assert.ok(checks.patternChecks.every(r=>r.status==='unknown'&&!r.historyBasis));
 }
});
