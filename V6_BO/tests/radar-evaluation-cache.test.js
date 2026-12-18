'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const A=require('../analysis');
const {createOpportunityEvaluator}=require('../src/strategy/opportunity-observations');
const {createRuleChecks}=require('../src/core/radar-rule-execution');
const now=Date.parse('2026-12-04T10:30:00+08:00'),code='600001';
const quote=()=>({code,name:'样本股份',quoteAt:now-500,receivedAt:now-200,quoteSource:'eastmoney',quoteMode:'public-live-unverified',canNotify:true,canTrade:true,priceBasis:'unadjusted',price:15,pct:3,speed:1,amount:3e8,turnover:5,floatCap:60e8});
const history=()=>({rows:Array.from({length:30},(_,i)=>{const close=10+i*.01;return {date:new Date(Date.UTC(2026,10,4+i)).toISOString().slice(0,10),open:close,close,high:close+.01,low:close-.01,volume:1000-i,pct:1};})});
const fund=()=>[{date:'2026-12-01',main:1},{date:'2026-12-02',main:2},{date:'2026-12-03',main:3}].map(r=>({...r,source:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',retrievedAt:now-1500}));
const clone=x=>JSON.parse(JSON.stringify(x));
const setup=(q=quote(),extra={})=>createOpportunityEvaluator({quotes:[q],now,...extra});
const ids=matches=>matches.map(x=>x.id);
test('same effective inputs yield stable cache identity and unchanged native branch results',()=>{const q=quote(),h=history(),f=fund(),e=setup(q,{getHistory:()=>h,getFundDays:()=>f});const p=e.prepare(q),checks=createRuleChecks(),direct=createRuleChecks();a.ok(typeof p.key==='string'&&p.key.length===64);a.equal(p.key,setup({...q},{getHistory:()=>clone(h),getFundDays:()=>clone(f)}).prepare({...q}).key);a.deepEqual(p.run(checks),e(q,direct));a.deepEqual(checks,direct);a.ok(ids(p.run()).includes('radar/prior-high'));});
test('same-object historical high revision invalidates key and original breakout predicate',()=>{const q=quote(),h=history(),e=setup(q,{getHistory:()=>h}),p=e.prepare(q);a.ok(ids(p.run()).includes('radar/prior-high'));h.rows.at(-1).high=20;const later=e.prepare(q);a.notEqual(later.key,p.key);a.ok(!ids(later.run()).includes('radar/prior-high'));a.ok(ids(p.run()).includes('radar/prior-high'));});
test('same-object fund correction invalidates original flow hit',()=>{const q=quote(),h=history(),f=fund(),e=setup(q,{getHistory:()=>h,getFundDays:()=>f}),p=e.prepare(q);a.ok(ids(p.run()).includes('radar/flow-trend'));f[0].main=-1;const later=e.prepare(q);a.notEqual(later.key,p.key);a.ok(!ids(later.run()).includes('radar/flow-trend'));});
test('explicit historical metadata correction changes effective settled input',()=>{const q=quote(),h=history(),e=setup(q,{getHistory:()=>h}),p=e.prepare(q);h.rows[10].period='1m';const later=e.prepare(q),checks=createRuleChecks();a.notEqual(later.key,p.key);later.run(checks);a.equal(checks['radar/prior-high'],'not-checked');});
test('same original print cannot reuse hits after junk name or suspension restriction changes',()=>{const q=quote(),e=setup(q),p=e.prepare(q);for(const patch of [{name:'ST样本'},{suspended:true},{tradable:false}]){const later=e.prepare({...q,...patch});a.notEqual(later.key,p.key);const checks=createRuleChecks();a.deepEqual(later.run(checks),[]);a.ok(Object.values(checks).every(x=>x==='not-checked'));}});
test('original board no-limit determination participates in cache identity',()=>{const q={...quote(),pct:10},e=setup(q);A.setNoLimitFn(()=>false);try{const p=e.prepare(q);a.ok(ids(p.run()).includes('radar/limit-observation'));A.setNoLimitFn(c=>c===code);const later=e.prepare(q);a.notEqual(later.key,p.key);a.ok(!ids(later.run()).includes('radar/limit-observation'));}finally{A.setNoLimitFn(null);}});
test('batch admission changes cache identity despite identical quote',()=>{const q=quote(),p=setup(q).prepare(q),other=createOpportunityEvaluator({quotes:[q,{...q}],now}).prepare(q);a.notEqual(other.key,p.key);a.ok(ids(p.run()).includes('radar/market-discovery'));a.ok(!ids(other.run()).includes('radar/market-discovery'));});
test('candidate cannot borrow a different provider, price or timestamp from current quote',()=>{const q=quote(),c={...q,strategy:'原候选',strategyVersion:'v1'},e=setup(q,{candidateRows:[c]});a.ok(ids(e.prepare(q).run()).includes('radar/original-原候选'));for(const patch of [{quoteSource:'sina'},{price:14},{quoteAt:q.quoteAt-1},{price:undefined},{revoked:true},{status:'withdrawn'}]){const x=setup(q,{candidateRows:[{...c,...patch}]}).prepare(q);a.ok(!ids(x.run()).includes('radar/original-原候选'));}});
test('candidate expiry and version revisions change effective cache context',()=>{const q=quote(),c={...q,strategy:'原候选',strategyVersion:'v1'},e=setup(q,{candidateRows:[c]}),p=e.prepare(q);c.strategyVersion='v2';a.notEqual(e.prepare(q).key,p.key);const later=createOpportunityEvaluator({quotes:[q],now:q.quoteAt+15001,candidateRows:[c]}).prepare(q);a.notEqual(later.key,p.key);a.ok(!ids(later.run()).includes('radar/original-原候选'));});
test('native observations must match original quote and their rule evidence changes cache identity',()=>{const q={...quote(),pct:0,amount:1},s={code,type:'趋势票',originalQuote:{...q},conditionEvidence:[{id:'x',operator:'>',threshold:1}],logic:'原规则'};const e=setup(q,{nativeSignals:[s]}),p=e.prepare(q);a.ok(ids(p.run()).includes('native/趋势票'));s.conditionEvidence[0].threshold=2;const later=e.prepare(q);a.notEqual(later.key,p.key);a.deepEqual(p.run().find(x=>x.id==='native/趋势票').conditionShape,[['x','>',1]]);s.originalQuote.price=14;a.deepEqual(e.prepare(q).run(),[]);});
test('non-scalar history input disables cache reuse and cannot equal a valid identity',()=>{const q=quote(),h=history(),e=setup(q,{getHistory:()=>h});a.ok(e.prepare(q).key);h.rows.at(-1).pct={bad:true};a.equal(e.prepare(q).key,null);});
test('missing history still records original branch execution without fabricating a miss',()=>{const q={...quote(),pct:1},p=setup(q).prepare(q),checks=createRuleChecks();p.run(checks);a.equal(checks['radar/prior-high'],'not-checked');a.equal(checks['radar/flow-trend'],'not-checked');a.equal(checks['radar/limit-observation'],'checked-no-hit');});

test('explicit incompatible original price basis or contradictory provider cannot borrow a current print',()=>{const q=quote(),c={...q,strategy:'原候选'};for(const patch of [{priceBasis:'qfq'},{adjustment:'hfq'},{source:'sina'},{quoteProvider:'sina'}]){const candidate=setup(q,{candidateRows:[{...c,...patch}]}).prepare(q);a.ok(!ids(candidate.run()).includes('radar/original-原候选'));const native=setup(q,{nativeSignals:[{code,type:'趋势票',originalQuote:{...q,...patch},conditionEvidence:[]}]}).prepare(q);a.ok(!ids(native.run()).includes('native/趋势票'));}});
test('native actual condition value and observation clock changes invalidate the cache without changing the original threshold',()=>{const q=quote(),s={code,type:'趋势票',originalQuote:{...q},conditionEvidence:[{id:'x',operator:'>',threshold:1,value:2,source:'tencent',updatedAt:q.quoteAt}]};const e=setup(q,{nativeSignals:[s]}),first=e.prepare(q);s.conditionEvidence[0].value=3;const second=e.prepare(q);a.notEqual(first.key,second.key);s.conditionEvidence[0].updatedAt=q.quoteAt+1;a.notEqual(second.key,e.prepare(q).key);const expired=createOpportunityEvaluator({quotes:[q],now:q.quoteAt+15001,nativeSignals:[s]}).prepare(q);a.ok(!ids(expired.run()).includes('native/趋势票'));});

for(const [label,change] of [
 ['invalid row',h=>h.rows[2]=null],
 ['out of order today',h=>h.rows[1].date='2026-12-04'],
 ['snapshot after quote',h=>h.receivedAt=now-499],
 ['revision after quote',h=>h.rows.at(-1).firstKnownAt=now-499],
 ['snapshot adjusted basis',h=>h.priceBasis='qfq'],
 ['row adjusted basis',h=>h.rows.at(-1).priceBasis='hfq'],
 ['nested adjusted basis',h=>h.priceAdjustment={mode:'qfq'}],
 ['snapshot foreign security',h=>h.code='600002'],
 ['row foreign security',h=>h.rows.at(-1).symbol='600002'],
 ['snapshot retraction',h=>h.retracted=true],
 ['row retraction',h=>h.rows.at(-1).retracted=true],
 ['snapshot invalidation',h=>h.invalidated=true],
 ['row source conflict',h=>h.rows.at(-1).sourceConflict=true],
 ['snapshot withdrawn status',h=>h.status='withdrawn'],
 ['snapshot withdrawn flag',h=>h.withdrawn=true],
 ['row conflict flag',h=>h.rows.at(-1).conflict=true],
 ['row superseded flag',h=>h.rows.at(-1).superseded=true],
 ['row suspension',h=>h.rows.at(-1).suspended=true],
 ['row nontradable declaration',h=>h.rows.at(-1).tradable=false],
 ['inverted historical high and low',h=>Object.assign(h.rows.at(-1),{high:9,low:11})],
 ['negative historical low',h=>h.rows.at(-1).low=-1],
 ['declared open outside historical high',h=>h.rows.at(-1).open=20]
])test('historical '+label+' removes original price comparisons and cannot reuse earlier hits',()=>{
 const q=quote(),h=history(),e=setup(q,{getHistory:()=>h,getFundDays:fund}),before=e.prepare(q);
 a.ok(ids(before.run()).includes('radar/prior-high'));change(h);
 const after=e.prepare(q),checks=createRuleChecks(),matches=after.run(checks);
 for(const id of ['radar/prior-high','radar/small-up','radar/flow-trend'])a.equal(checks[id],'not-checked',id);
 a.ok(ids(matches).includes('radar/market-discovery'));a.equal(checks['radar/limit-observation'],'checked-no-hit');
 a.ok(after.key===null||after.key!==before.key);a.ok(ids(before.run()).includes('radar/prior-high'));
});
test('accepted original historical metadata revisions change cache identity without changing native predicates',()=>{
 const q=quote(),h=history(),e=setup(q,{getHistory:()=>h}),before=e.prepare(q),original=before.run();
 Object.assign(h,{code,priceBasis:'unadjusted',source:'tencent',receivedAt:now-1000});
 const declared=e.prepare(q);a.notEqual(declared.key,before.key);a.deepEqual(declared.run(),original);
 h.rows.at(-1).retracted=false;const affirmed=e.prepare(q);a.notEqual(affirmed.key,declared.key);a.deepEqual(affirmed.run(),original);
});
test('unusable history cannot suppress an independent original limit observation',()=>{
 const q={...quote(),pct:10},h={...history(),retracted:true},checks=createRuleChecks();
 const matches=setup(q,{getHistory:()=>h})(q,checks);
 a.ok(ids(matches).includes('radar/limit-observation'));a.equal(checks['radar/prior-high'],'not-checked');
});
test('early admission uses the actual radar conditions without constructing history or decision evidence',()=>{
 for(const patch of [{},{pct:-1},{pct:0},{pct:2},{pct:8},{pct:10},{turnover:null},{amount:1},{suspended:true},{name:'ST样本'}]){
  const q={...quote(),...patch};let accessed=0;
  const e=setup(q,{getHistory:()=>{accessed++;return null;},getFundDays:()=>{accessed++;return null;}});
  const first=e.requiresHistory(q);a.equal(accessed,0);
  a.equal(first,e.prepare(q).eligible);
 }
});

test('future-only suffix cannot change the already settled radar window',()=>{
 const q=quote(),h=history(),e=setup(q,{getHistory:()=>h}),before=e.prepare(q);
 h.rows.push({...h.rows.at(-1),date:'2026-12-05',close:900});
 const after=e.prepare(q);
 a.equal(after.key,before.key);a.deepEqual(after.run(),before.run());
});
test('flow trend cannot consume another stock, a late revision or missing daily funds',()=>{
 const q=quote(),h=history();
 const rows=()=>fund().map(r=>({...r,source:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',retrievedAt:q.quoteAt-1000}));
 for(const patch of [{code:'600002'},{knownAt:q.quoteAt+1},{receivedAt:q.quoteAt+1},{firstObservedAt:q.quoteAt+1},{retrievedAt:q.quoteAt+1},{withdrawn:true},
  {sourceConflict:true},{date:'2026-11-29'},{fundsUnit:'shares'},{main:null},{fundsMethod:null}]){
  const f=rows(),e=setup(q,{getHistory:()=>h,getFundDays:()=>f}),initial=e.prepare(q);
  a.ok(ids(initial.run()).includes('radar/flow-trend'));
  Object.assign(f[0],patch);
  const next=e.prepare(q),checks=createRuleChecks(),hits=ids(next.run(checks));
  a.ok(!hits.includes('radar/flow-trend'),JSON.stringify(patch));
  a.equal(checks['radar/flow-trend'],'not-checked');
  a.ok(hits.includes('radar/prior-high'));a.notEqual(next.key,initial.key);
 }
 const corrected=rows(),e=setup(q,{getHistory:()=>h,getFundDays:()=>corrected}),first=e.prepare(q);
 corrected[1].retrievedAt++;
 const second=e.prepare(q);
 a.notEqual(second.key,first.key);
 a.match(second.run().find(r=>r.id==='radar/flow-trend').reason,/2026-12-01 1、2026-12-02 2、2026-12-03 3，来源 eastmoney/);
 const zero=rows();zero[2].main=0;
 const checks=createRuleChecks();
 setup(q,{getHistory:()=>h,getFundDays:()=>zero}).prepare(q).run(checks);
 a.equal(checks['radar/flow-trend'],'checked-no-hit');
});
