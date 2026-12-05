'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {freezeSignals,evaluateForwardOutcomes,appendOutcomeReceipts}=require('../src/strategy/signal-outcome-journal');
const day='2026-02-04',target='2026-02-05',next='2026-02-06',at=d=>Date.parse(d+'T15:15:00+08:00');
const label='v6-research-only',digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const rule=id=>({id,side:'bullish',status:'matched'});
const bar=(date,close=10.5)=>({date,open:10.2,high:10.9,low:10.1,close,volume:1000000});
function fixture(){
 return {stock:{symbol:'600001',priceBasis:'unadjusted',feed:{source:'imported',timestamp:at(day)},bars:[bar('2026-02-03'),bar(day)]},
 item:{symbol:'600001',patternDate:day,quality:{usable:true,fresh:true,simulated:false,timestamp:at(day),source:'imported',barDate:day},
 patterns:{usable:true,matched:[rule('r')]},strategy:{version:'pack-a',configHash:'a'.repeat(64)}}};
}
const freeze=(x,journal=[],extra={})=>freezeSignals({items:[x.item],stocks:[x.stock],now:at(day),tradeDates:[day,target,next,'2026-02-09'],journal,...extra});
const nextStock=()=>{const x=fixture().stock;x.feed.timestamp=at(target);x.bars.push(bar(target,10.6));return x;};
const forward=(journal,stock=nextStock(),now=at(target))=>evaluateForwardOutcomes({journal,stocks:[stock],now});
const negative=change=>{const x=fixture();change(x);const before=structuredClone(x);assert.equal(freeze(x).added.length,0);assert.deepEqual(x,before);};
const blocked=(journal,x=nextStock())=>{const r=forward(journal,x);assert.equal(r.coverage[1].blocked,1);assert.equal(r.metrics[1].evaluated,0);assert.equal(r.attempts[0].outcome,null);assert.equal(r.canTrade,false);assert.equal(r.canTrain,false);return r;};
test('01 original producer version and configuration identity are bound to the frozen signal',()=>{
 const x=fixture(),r=freeze(x).added[0];assert.equal(r.strategyVersion,x.item.strategy.version);assert.deepEqual(r.strategyEvidence,x.item.strategy);
 assert.equal(r.strategyEvidenceStatus,'producer-config-bound');assert.equal(r.strategyLabel,label);const {signalFingerprint,...body}=r;assert.equal(signalFingerprint,digest(body));
});
test('02 exact same producer replay and changed later price cannot rewrite the original',()=>{
 const x=fixture(),first=freeze(x);x.stock.bars.at(-1).close=10.6;
 const repeat=freeze(x,first.journal);assert.equal(repeat.added.length,0);assert.deepEqual(repeat.journal,first.journal);assert.equal(repeat.journal[0].price,10.5);
});
test('03 changed configuration hash is a distinct producer, not the old signal',()=>{
 const x=fixture(),first=freeze(x);x.item.strategy.configHash='b'.repeat(64);const next=freeze(x,first.journal);
 assert.equal(next.added.length,1);assert.notEqual(next.added[0].id,first.added[0].id);assert.equal(next.journal.length,2);assert.deepEqual(next.journal[0],first.journal[0]);
});
test('04 changed version with the same hash remains distinguishable',()=>{
 const x=fixture(),first=freeze(x);x.item.strategy.version='pack-b';const next=freeze(x,first.journal);
 assert.equal(next.added.length,1);assert.notEqual(next.added[0].id,first.added[0].id);
});
test('05 unbound old direct caller retains exact legacy event ID without claiming producer evidence',()=>{
 const x=fixture();delete x.item.strategy;const s=freeze(x).added[0];assert.equal(s.id,digest({code:x.item.symbol,date:day,strategyVersion:label,names:['r']}).slice(0,32));
 assert.equal(s.strategyEvidence,null);assert.equal(s.strategyEvidenceStatus,'legacy-unbound');
});
test('06 actual legacy row can be replayed without duplicate or retroactive pack attribution',()=>{
 const x=fixture(),legacy=fixture();delete legacy.item.strategy;
 const {strategyLabel,strategyEvidence,strategyEvidenceStatus,signalFingerprint,...old}=freeze(legacy).added[0];
 const result=freeze(x,[old]);assert.equal(result.added.length,0);assert.deepEqual(result.journal,[old]);
});
test('07 loss of producer metadata cannot generate a second unbound event',()=>{
 const x=fixture(),first=freeze(x);delete x.item.strategy;assert.equal(freeze(x,first.journal).added.length,0);
});
test('08 malformed explicit version or config hash fails closed',()=>{
 for(const s of [{version:''},{version:9},{version:'a',configHash:'z'.repeat(64)},{version:'a',configHash:'a'.repeat(63)},[],false])negative(x=>x.item.strategy=s);
});
test('09 partial declared producer version remains explicitly version-only',()=>{
 const x=fixture();delete x.item.strategy.configHash;const s=freeze(x).added[0];
 assert.equal(s.strategyEvidenceStatus,'producer-version-only');assert.deepEqual(s.strategyEvidence,{version:'pack-a',configHash:null});
});
test('10 lifecycle cannot silently disagree with actual producer version or fingerprint',()=>{
 for(const evidence of [{version:'other',configHash:'a'.repeat(64)},{version:'pack-a',configHash:'b'.repeat(64)},null])negative(x=>x.item.lifecycle={symbol:x.item.symbol,lastSeen:day,dataStatus:'observed-research-only',strategyEvidence:evidence});
 const x=fixture();x.item.lifecycle={symbol:x.item.symbol,lastSeen:day,dataStatus:'observed-research-only',strategyEvidence:x.item.strategy};
 assert.equal(freeze(x).added.length,1);
});
test('11 lifecycle unavailable, cross-security or stale date cannot create an archive entry',()=>{
 for(const patch of [{dataStatus:'unavailable'},{symbol:'600002'},{lastSeen:'2026-02-03'}])negative(x=>x.item.lifecycle={symbol:x.item.symbol,lastSeen:day,dataStatus:'observed-research-only',strategyEvidence:x.item.strategy,...patch});
});
test('12 malformed or duplicate positive rule identities never become a second sample',()=>{
 for(const matched of [{},null,[rule('')],[rule(1)],[rule('r'),rule('r')],[rule('a'.repeat(71))]])negative(x=>x.item.patterns.matched=matched);
 const x=fixture();x.item.patterns.matched=[rule('z'),rule('a')];assert.deepEqual(freeze(x).added[0].names,['a','z']);
});
test('13 source identity must agree with the actual stock feed',()=>negative(x=>x.stock.feed.source='eastmoney'));
test('14 original feed timestamp must equal the producer quality receipt',()=>negative(x=>x.stock.feed.timestamp=at(day)-1));
test('15 pattern or bar quality date cannot contradict the original signal date',()=>{
 negative(x=>x.item.patternDate='2026-02-03');negative(x=>x.item.quality.barDate='2026-02-03');
});
test('16 explicit stale quality and invalid usable type cannot be frozen',()=>{
 for(const fresh of [false,null,0,'true'])negative(x=>x.item.quality.fresh=fresh);
 negative(x=>x.item.quality.usable='true');
});
test('17 synthetic, withdrawn and expired evidence at every layer stays ineligible',()=>{
 for(const choose of [x=>x.item,x=>x.item.quality,x=>x.item.patterns,x=>x.stock,x=>x.stock.feed,x=>x.stock.bars[0],x=>x.stock.bars.at(-1)])for(const patch of [{simulated:true},{retracted:true},{stale:true},{synthetic:'false'},{mode:'fixture'},{withdrawn:null}])negative(x=>Object.assign(choose(x),patch));
});
test('18 every declared stock, feed and historical bar exchange must agree',()=>{
 for(const choose of [x=>x.stock,x=>x.stock.feed,x=>x.stock.bars[0],x=>x.stock.bars.at(-1)])negative(x=>choose(x).exchange='SZSE');
});
test('19 mixed historical price basis cannot be sealed as one raw price',()=>{
 negative(x=>x.stock.bars[0].priceBasis='qfq');negative(x=>x.stock.bars.at(-1).priceBasis='qfq');
 const x=fixture();for(const b of x.stock.bars)b.priceBasis='unadjusted';assert.equal(freeze(x).added.length,1);
});
test('20 explicit incomplete final bar or invalid original clock never freezes',()=>{
 negative(x=>x.stock.bars.at(-1).complete=false);
 for(const k of ['sourceTimestamp','firstKnownAt','retrievedAt'])negative(x=>x.stock.bars.at(-1)[k]=at(day)+1);
});
test('21 fixed future outcome rejects incomplete, synthetic, withdrawn or wrong-exchange bars',()=>{
 const journal=freeze(fixture()).journal;
 for(const patch of [{complete:false},{synthetic:true},{withdrawn:true},{exchange:'SZSE'},{quality:{mock:true}}]){const x=nextStock();Object.assign(x.bars.at(-1),patch);blocked(journal,x);}
});
test('22 every new original target receipt alias is checked at the frozen evaluation cut',()=>{
 const journal=freeze(fixture()).journal;
 for(const k of ['sourceTimestamp','firstKnownAt','retrievedAt'])for(const v of [at(target)+1,'2026-02-05T24:00:00+08:00']){const x=nextStock();x.bars.at(-1)[k]=v;blocked(journal,x);}
});
test('23 original source receipt order cannot contradict observation and availability',()=>{
 const journal=freeze(fixture()).journal,x=nextStock();Object.assign(x.bars.at(-1),{sourceTimestamp:at(target)-1000,observedAt:at(target)-2000});
 blocked(journal,x);
});
test('24 fixed horizon rejects raw versus adjusted price-basis conflict at baseline or target',()=>{
 const journal=freeze(fixture()).journal;
 for(const index of [-1,-2]){const x=nextStock();x.bars.at(index).priceBasis='qfq';assert.equal(blocked(journal,x).attempts[0].reason,'original-source-or-price-basis-conflict');}
});
test('25 original seal mutation fails closed instead of accepting rewritten evidence',()=>{
 const j=freeze(fixture()).journal;
 for(const patch of [{strategyVersion:'other'},{strategyEvidence:{version:'pack-a',configHash:'b'.repeat(64)}},{names:['other']},{price:10.4},{signalFingerprint:'0'.repeat(64)}]){
  const changed=[{...j[0],...patch}];blocked(changed);assert.throws(()=>freeze(fixture(),changed),/原冻结信号/);
 }
});
test('26 legitimate legacy and sealed forward evaluation keep normal outcome and missing calendar window',()=>{
 const x=fixture();delete x.item.strategy;const {strategyLabel,strategyEvidence,strategyEvidenceStatus,signalFingerprint,...old}=freeze(x).added[0];
 for(const journal of [[old],freeze(fixture()).journal]){const r=forward(journal);assert.equal(r.coverage[1].observed,1);assert.equal(r.metrics[1].evaluated,1);assert.equal(r.coverage[5].unknown,1);
 const missing=nextStock();missing.bars.pop();assert.equal(forward(journal,missing).attempts[0].reason,'missing-fixed-session-bar');}
});
test('27 replay and revised outcome preserve the original observation receipt and flag conflict',()=>{
 const journal=freeze(fixture()).journal,r=forward(journal),recorded=at(target)+1000,first=appendOutcomeReceipts([],r.attempts,{asOf:at(target),recordedAt:recorded});
 const repeat=appendOutcomeReceipts(first.records,r.attempts,{asOf:at(target),recordedAt:recorded});assert.deepEqual(repeat.records,first.records);
 const x=nextStock();x.bars.at(-1).close=10.7;const revised=appendOutcomeReceipts(first.records,forward(journal,x).attempts,{asOf:at(target),recordedAt:recorded+1});
 assert.equal(revised.summary.revisedObserved,1);assert.equal(revised.summary.currentStableObserved,0);assert.deepEqual(revised.records.slice(0,first.records.length),first.records);assert.equal(revised.summary.canTrain,false);
});
