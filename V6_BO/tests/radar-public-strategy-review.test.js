'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {projectPublicStrategyReview}=require('../src/core/radar-public-strategy-review');
const now=Date.parse('2026-12-04T02:30:00Z'),day='2026-12-04',at=now-500;
const hit=(id='radar/x',extra={})=>({id,version:'v1',source:'tencent',quoteAt:at,firstSeenAt:now,...extra});
const part=(hits,extra={})=>({scope:'public',kind:'observed',rootSignalId:'a'.repeat(64),stateEvidenceId:'b'.repeat(64),revision:1,strategyVersion:'v1',strategyEvidence:hits,...extra});
const row=(hits,extra={})=>({code:'600001',publicMarketDiscovery:true,kind:'observed',currentValid:true,currentQuoteAt:at,currentQuoteSource:'tencent',currentPrice:10,sourceConclusions:[part(hits)],...extra});
const run=(r,extra={})=>projectPublicStrategyReview(r,{day,now,...extra});
test('two rule IDs on the same quote are not independent evidence or a combined score',()=>{const r=run(row([hit(),hit('radar/y')]));a.equal(r.priority,'confirmed-observation');a.equal(r.currentAlignedRuleCount,2);a.equal(r.quoteGroups.length,1);a.equal(r.quoteGroups[0].ruleCount,2);a.equal(r.independentEvidenceCount,null);a.equal(r.combinedScore,null);a.equal(r.probability,null);a.equal(r.canTrade,false);a.equal(r.rankingModified,false);});
test('identical rule identity is deduplicated, labels cannot inflate it',()=>{const r=run(row([hit(),hit('radar/x',{label:'alias'})]));a.equal(r.archivedRuleCount,1);a.equal(r.currentAlignedRuleCount,1);a.equal(r.quoteGroups[0].ruleCount,1);});
test('different versions of the same rule are an ambiguity, not extra votes',()=>{const r=run(row([hit(),hit('radar/x',{version:'v2'})]));a.ok(r.conflicts.includes('multiple-versions-for-rule'));a.equal(r.currentAlignedRuleCount,0);a.equal(r.priority,'evidence-review');a.ok(r.rules.every(x=>x.state==='conflict'));});
test('same rule version with ambiguous original quote identity is not confirmed',()=>{const r=run(row([hit(),hit('radar/x',{source:'sina'})]));a.ok(r.conflicts.includes('ambiguous-rule-quote-identity'));a.equal(r.rules[0].source,null);a.equal(r.quoteGroups.length,0);a.equal(r.currentAlignedRuleCount,0);});
test('a newer quote cannot refresh archived rule hits without matching original time and source',()=>{for(const patch of [{currentQuoteAt:at+1},{currentQuoteSource:'sina'},{currentValid:false}]){const r=run(row([hit()],patch));a.equal(r.priority,'archive-review');a.equal(r.currentAlignedRuleCount,0);a.equal(r.archivedOnlyRuleCount,1);}});
test('expired or historical same-day original quote cannot appear current',()=>{a.equal(run(row([hit()]),{now:now+16000}).currentAlignedRuleCount,0);a.equal(run(row([hit()]),{now:now+86400000}).currentAlignedRuleCount,0);});
test('invalid and waiting original states cannot be promoted by archived matches',()=>{const invalid=run(row([hit()],{kind:'invalid',currentValid:false,sourceConclusions:[part([hit()],{kind:'invalid'})]}));a.equal(invalid.priority,'risk-review');a.equal(invalid.currentAlignedRuleCount,0);const waiting=run(row([hit()],{kind:'waiting',currentValid:false,sourceConclusions:[part([hit()],{kind:'waiting'})]}));a.equal(waiting.priority,'waiting-observation');});
test('malformed, cross-day and future rule evidence is missing, not an invented match',()=>{const r=run(row([hit('x',{quoteAt:now+1}),hit('y',{firstSeenAt:now-86400000}),hit('z',{version:null})]));a.equal(r.archivedRuleCount,0);a.equal(r.missingEvidenceCount,3);a.equal(r.priority,'evidence-review');});
test('private strategy data is excluded and private-only rows produce no review',()=>{const r=run(row([hit()],{sourceConclusions:[part([hit()]),{scope:'private',strategyEvidence:[hit('private-secret')]}]}));a.equal(r.archivedRuleCount,1);a.equal(JSON.stringify(r).includes('private-secret'),false);a.equal(run({...row([hit()]),publicMarketDiscovery:false}),null);});
test('partial archive or missing committed identity preserves unknown counts',()=>{for(const r of [run(row([hit()]),{archiveAvailable:false}),run(row([hit()],{sourceConclusions:[part([hit()],{stateEvidenceId:null})]})),run(row([hit()],{sourceConclusions:[part([hit()]),part([hit()])]}))]){a.equal(r.available,false);a.equal(r.archivedRuleCount,null);a.equal(r.currentAlignedRuleCount,null);}});
test('original quote conflict blocks aligned review even if projection reports observed',()=>{const r=run(row([hit()]),{quoteConflict:true});a.equal(r.priority,'evidence-review');a.ok(r.conflicts.includes('original-quote-conflict'));a.equal(r.currentAlignedRuleCount,0);});
test('genuine empty public rule archive differs from unavailable input',()=>{const r=run(row([]));a.equal(r.available,true);a.equal(r.archivedRuleCount,0);a.equal(r.priority,'unknown');});

test('same-source-time-price confluence counts exact original rules, not independent facts',()=>{const r=run(row([hit('radar/x',{price:10}),hit('radar/y',{price:10})]));a.equal(r.confluence.status,'multiple-same-quote');a.equal(r.confluence.ruleCount,2);a.equal(r.confluence.price,10);a.equal(r.confluence.independentEvidenceCount,null);a.equal(r.confluence.canTrade,false);});
test('legacy rule without price cannot create same-price confluence',()=>{const r=run(row([hit('radar/x',{price:10}),hit('radar/y')]));a.equal(r.currentAlignedRuleCount,2);a.equal(r.confluence.status,'price-evidence-incomplete');a.equal(r.confluence.ruleCount,1);a.equal(r.confluence.missingPriceCount,1);});
test('same source and time but contradictory original price prevents confirmation',()=>{const r=run(row([hit('radar/x',{price:10}),hit('radar/y',{price:11})]));a.ok(r.conflicts.includes('original-rule-price-conflict'));a.equal(r.currentAlignedRuleCount,0);a.equal(r.confluence.status,'blocked');a.equal(r.confluence.ruleCount,0);});
test('duplicate same rule with conflicting prices is ambiguous and cannot inflate confluence',()=>{const r=run(row([hit('radar/x',{price:10}),hit('radar/x',{price:11})]));a.ok(r.conflicts.includes('ambiguous-rule-price'));a.equal(r.rules[0].state,'conflict');a.equal(r.confluence.status,'blocked');});
test('same-price archive expires and a missing evidence record blocks current confluence',()=>{const hits=[hit('radar/x',{price:10}),hit('radar/y',{price:10})];a.equal(run(row(hits),{now:now+16000}).confluence.status,'no-current-confirmation');a.equal(run(row([...hits,hit('bad',{version:null})])).confluence.status,'blocked');});

test('retained unversioned legacy provenance cannot be certified as current confluence',()=>{const hits=[hit('radar/x',{version:null,price:10}),hit('radar/y',{version:null,price:10})];const r=run(row(hits,{sourceConclusions:[part(hits,{strategyVersion:null})]}));a.equal(r.missingEvidenceCount,2);a.equal(r.archivedRuleCount,0);a.equal(r.confluence.status,'blocked');a.equal(r.confluence.ruleCount,0);a.equal(r.independentEvidenceCount,null);});

test('same-version same-quote family grouping separates labels without changing rank',()=>{
 const limit=hit('radar/limit-observation',{price:10});
 const second=(id,patch={})=>run(row([limit,hit(id,{price:10,...patch})]));
 const relay=second('native/涨停');
 a.deepEqual(relay.familyReview,{scope:'current-source-time-aligned',distinctFamilies:1,ruleCount:2,rankingModified:false});
 a.equal(second('radar/flow-trend').familyReview.distinctFamilies,2);
 a.equal(second('radar/flow-trend').independentEvidenceCount,null);
 for(const other of [second('native/其他'),second('radar/flow-trend',{version:'v2'}),
  second('radar/flow-trend',{price:9}),second('radar/flow-trend',{source:'eastmoney'}),
  second('radar/flow-trend',{quoteAt:at-1})])a.equal(other.familyReview,null);
});

test('R16 mismatched security IDs cannot reinforce a same-time quote',()=>{
 const r=run(row([hit('radar/limit-observation',{price:10}),hit('radar/flow-trend',{price:10,code:'600009'})]));
 a.equal(r.confluence.status,'blocked');a.equal(r.currentAlignedRuleCount,0);a.equal(r.familyReview,null);
});

test('R16 recomputes family count from original rule IDs even when a cached count is plausible',async()=>{
 const {strategyReadout}=await import('../public/nova/radar-receipt-view.mjs');
 const {originalRuleFamily,RULES}=require('../src/core/radar-rule-execution');
 const names=['竞价','涨停','连板','反包','龙头','资金','大单','流入','回踩','修复','弱转强','趋势','突破','板块','轮动','公告','事件','业绩'];
 for(const first of RULES)for(const name of names){
  const second='native/'+name;
  const x=row([hit(first,{price:10}),hit(second,{price:10})]);
  const review=x.publicStrategyReview=run(x);
  const n=new Set([first,second].map(originalRuleFamily)).size;
  a.equal(review.familyReview.distinctFamilies,n);
  a.ok(strategyReadout(x,day,now).join(' ').includes(n+' 类策略'),name);
  review.familyReview.distinctFamilies=3-n;
  a.deepEqual(strategyReadout(x,day,now),['公开策略证据待核验']);
 }
});
test('R16 a late or withdrawn hit invalidates current confirmation before and after readback',async()=>{
 const {publicReadoutClocks,radarSourceRules,strategyReadout}=await import('../public/nova/radar-receipt-view.mjs');
 for(const layer of ['','quality','feed','sourceReceipt','feed.quality','sourceReceipt.quality']){
  for(const patch of [{withdrawn:true},{revoked:true},{status:'retracted'},{firstKnownAt:now+1},{publishedAt:now+1},
   {receivedAt:now+1},{availableAt:now+1},{invalidatedAt:now},{complete:false}]){
   const x=row([hit('radar/limit-observation',{price:10}),hit('radar/flow-trend',{price:10})]);
   const p=x.sourceConclusions[0];p.observedAt=now;
   let part=p.strategyEvidence[1];
   for(const key of layer.split('.').filter(Boolean))part=part[key]??={};
   part.firstKnownAt=now;
   const good=x.publicStrategyReview=run(x);
   a.equal(good.currentAlignedRuleCount,2);
   Object.assign(part,patch);
   const saved=structuredClone(x);
   const readAt=now+2;
   const next=run(x,{now:readAt});
   a.equal(next.currentAlignedRuleCount,0);
   a.equal(next.confluence.status,'blocked');
   a.equal(next.familyReview,null);
   a.deepEqual(strategyReadout(x,day,readAt),['公开策略证据待核验']);
   a.deepEqual(publicReadoutClocks({items:[x],day,asOf:readAt},readAt),[]);
   a.deepEqual(radarSourceRules(p,day,readAt).map(r=>r.id),['radar/limit-observation']);
   a.deepEqual(x,saved);
  }
 }
});
