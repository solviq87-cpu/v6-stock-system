'use strict';
// No ledger, broker or delivery: this fixture throws a unique sentinel in
// place of the original callback, before any simulated purchase.
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,probe,now}=require('./helpers/c-entry-veto-fixture');
const {decisionPlanPayload,bindAuthoritativePlan,executeDecisionPlan,frozenFeedbackQuote}=require('../src/core/paper-decision-plan');
const {assertPlanEntryBinding}=require('../src/core/paper-plan-entry-binding');
const adverse=[{quality:{revoked:true}},{feed:{firstKnownAt:now+1}},{withdrawn:true},{validUntil:now-6000},
 {expiresAt:now-6000},{capturedAt:now+1},{firstKnownAt:now+1},{status:'unavailable'},{feed:{symbol:'600002'}},{partial:true}];

test('C37 SYS06 the candidate, frozen and current receipt cannot restore withheld authority',async()=>{
 const good=await fixture();
 assert.equal(probe(good).reached,true);
 assert.equal(frozenFeedbackQuote(good.plan,now),good.plan.decisionEvidence.quoteBasis);
 for(const slot of ['candidate','authority','basis','frozen','frozenBasis','quote'])for(const change of adverse){
  const x=await fixture();
  const layer={candidate:x.candidate,authority:x.authoritative,basis:x.authoritative.quoteBasis,
   frozen:x.plan.decisionEvidence,frozenBasis:x.plan.decisionEvidence.quoteBasis,quote:x.quote}[slot];
  Object.assign(layer,change);
  const before=structuredClone(x.plan);
  assert.equal(probe(x).reached,false,slot+JSON.stringify(change));
  if(slot.startsWith('frozen'))assert.equal(frozenFeedbackQuote(x.plan,now),null);
  assert.deepEqual(x.plan,before);
 }
});

test('FD155–157 freeze copies the original window and does not inherit mutable supplier fields',async()=>{
 const {authoritative:card,plan}=await fixture();
 const freeze=()=>bindAuthoritativePlan({id:plan.id,sampleSet:'real',frozenAt:new Date(now).toISOString(),...decisionPlanPayload(card)},card);
 card.quality={firstKnownAt:now,validUntil:now+300};
 card.quoteBasis.feed={knownAt:now,expiresAt:now+500};
 const original=freeze();
 assert.equal(original.decisionEvidence.validUntil,now+300);
 assert.equal(original.decisionEvidence.quoteAvailableAt,now);
 card.plan.buyLow=9.9;
 card.quoteBasis.feed.revoked=true;
 assert.equal(original.decisionEvidence.quoteBasis.feed.revoked,undefined);
 assert.equal(original.decisionEvidence.plan.buyLow,original.entryMin);
 assert.throws(freeze);
 assert.ok(frozenFeedbackQuote(original,now+50000));
 original.decisionEvidence.quoteBasis.feed.firstKnownAt=now+1;
 assert.equal(frozenFeedbackQuote(original,now+50000),null);
});

test('C37 a genuinely later quote may supersede an expired print but exact reuse cannot',async()=>{
 const x=await fixture(),frozen=x.plan.decisionEvidence;
 frozen.quoteBasis.validUntil=now-3000;
 assert.ok(frozenFeedbackQuote(x.plan,now));
 assert.equal(probe(x).reached,true);
 const q=frozen.quoteBasis;
 Object.assign(x.quote,{quoteAt:q.quoteAt,timestamp:q.quoteAt,receivedAt:q.receivedAt,price:q.price});
 x.authoritative.quoteBasis={...q};
 delete x.authoritative.quoteBasis.validUntil;
 assert.equal(probe(x).reached,false);
 q.validUntil=now;
 assert.equal(probe(x).reached,true);
 q.firstKnownAt=frozen.calculatedAt+1;
 assert.equal(probe(x).reached,false);
});

test('SYS06 the effective candidate and authority deadline still applies at the original account binding',async()=>{
 const x=await fixture(),book={...x.readBook(),revision:1,fingerprint:'f'.repeat(64)};
 x.candidate.expiresAt=now+200;
 x.authoritative.quoteBasis.feed={validUntil:now+300};
 const sentinel=Symbol('intercepted');
 let binding;
 assert.throws(()=>executeDecisionPlan({...x,requireEntryBinding:true,readBook:()=>book,
  buy:(row,reason,value)=>{binding=value;throw sentinel;}}),error=>error===sentinel);
 assert.equal(binding.validUntil,now+200);
 assert.equal(assertPlanEntryBinding(binding,{book,quote:x.quote,now:now+200}),binding);
 assert.throws(()=>assertPlanEntryBinding(binding,{book,quote:x.quote,now:now+201}));
});
