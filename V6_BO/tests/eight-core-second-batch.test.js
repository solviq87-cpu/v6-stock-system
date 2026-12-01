'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {comparePortfolioScenarios}=require('../src/core/advanced-portfolio-evidence');
const {readAssistantPreferences,validateAssistantPreferences,assistantResearchFocus}=require('../src/core/investment-assistant-preferences');
const {summarizeOpportunityReplay}=require('../src/strategy/early-opportunity-research');
const {evaluateQualifiedVolumeResearch}=require('../src/strategy/qualified-volume-research');
const asOf=Date.parse('2026-11-27T15:30:00+08:00');
test('missing volume provenance remains unknown instead of manufacturing chip or flow evidence',()=>{const r=evaluateQualifiedVolumeResearch({history:{source:'imported'},stock:{symbol:'600001',bars:[]},asOf});assert.equal(r.status,'unknown');assert.equal(r.actualHoldings,false);assert.equal(r.actualMoneyFlow,false);});
test('preferences persist through original validator without changing default settings',()=>{const old=readAssistantPreferences(),p=validateAssistantPreferences({researchFocus:{riskStyle:'conservative',maxCandidates:1}});assert.equal(Object.hasOwn(old,'researchFocus'),false);assert.deepEqual(readAssistantPreferences(p).researchFocus,p.researchFocus);const q=validateAssistantPreferences({researchFocus:{entryStyle:'pullback'}},{current:p});assert.equal(q.researchFocus.maxCandidates,1);assert.equal(q.researchFocus.entryStyle,'pullback');assert.throws(()=>validateAssistantPreferences({researchFocus:{maxCandidates:100}}));});
test('research focus narrows only original reviewed views and unknown entry contracts abstain',()=>{const views=[{identity:{code:'600001'},opportunity:{level:2},risk:{independentReviewRecorded:true}},{identity:{code:'600002'},opportunity:{level:1},risk:{independentReviewRecorded:false}},{identity:{code:'600003'},opportunity:{level:1},risk:{independentReviewRecorded:true}},{identity:{code:'600004'},opportunity:{level:1},risk:{independentReviewRecorded:true}}];const p=validateAssistantPreferences({researchFocus:{riskStyle:'conservative',maxCandidates:1}});const r=assistantResearchFocus(p,views);assert.deepEqual(r.selected.map(x=>x.identity.code),['600003']);assert.equal(r.riskRelaxed,false);const q=validateAssistantPreferences({researchFocus:{entryStyle:'pullback'}},{current:p});assert.equal(assistantResearchFocus(q,views).selected.length,0);});
test('replay review keeps veto, missing and unsuccessful samples separate',()=>{const samples=[{failureClass:'data-unavailable',signalIds:[],outcome:'unknown',stage:'unknown',selected:false},{failureClass:'independent-risk-veto',signalIds:['a'],outcome:'event',stage:'risk-review',selected:false},{failureClass:'false-discovery',signalIds:['a'],outcome:'no-event',stage:'observe',selected:true}];const r=summarizeOpportunityReplay(samples,5);assert.equal(r.failureClasses['independent-risk-veto'],1);assert.equal(r.failureClasses['false-discovery'],1);assert.equal(r.rules[0].precision,0);assert.equal(r.automaticLearning,false);assert.equal(r.status,'insufficient-independent-windows');});
function portfolio(){
 const dates=Array.from({length:65},(_,i)=>new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10));
 const observations=dates.slice(1).map((date,i)=>({date,previousDate:dates[i],availableAt:Date.parse(date+'T15:10:00+08:00'),source:'declared',dataVersion:'v1',evidenceKind:'historical',returnBasis:'adjusted-price',returns:{'600001':.001,'600002':.002,'600003':.003}}));
 return {snapshot:{equity:10000,cash:2000,availableCash:1000,evidenceRef:'account-receipt',positions:[{symbol:'600001',marketValue:5000,industry:'A'},{symbol:'600003',marketValue:3000,industry:'B'}]},
 hold:{symbol:'600001',notional:2000,exitCost:10},candidate:{symbol:'600002',notional:1900,entryCost:20,cashRemainder:80,industry:'A'},reduce:{notional:1000,exitCost:8},
 observations,asOf,horizon:5};
}
test('whole-account comparison retains locked holdings and reserved cash in every scenario',()=>{const r=comparePortfolioScenarios(portfolio());assert.equal(r.status,'estimated-unverified');assert.deepEqual(r.scenarios.map(s=>s.id),['hold','reduce-to-cash','sellable-to-cash','replace-sellable']);assert.ok(r.scenarios.every(s=>s.lockedHoldingNotional===3000&&s.reservedCashUnchanged===1000));assert.equal(r.scenarios[3].cashAfter,2080);assert.equal(r.automaticSwitch,false);});
test('missing portfolio return or selling more than held abstains',()=>{const p=portfolio();delete p.observations[0].returns['600003'];assert.equal(comparePortfolioScenarios(p).status,'unknown');const q=portfolio();q.hold.notional=9000;assert.equal(comparePortfolioScenarios(q).status,'unknown');});

test('personal research focus abstains on duplicate and non-string identities without consuming unique slots',()=>{
 const view=code=>({identity:{code},opportunity:{level:1},risk:{independentReviewRecorded:true}});
 const p=validateAssistantPreferences({researchFocus:{riskStyle:'conservative',maxCandidates:1}});
 const r=assistantResearchFocus(p,[view('600001'),view('600001'),view(600002),view('600003')]);
 assert.deepEqual(r.selected.map(x=>x.identity.code),['600003']);
 assert.equal(r.excluded.filter(x=>x.reason==='ambiguous-security-identity').length,2);
 assert.equal(r.excluded.filter(x=>x.reason==='unknown-security').length,1);
 assert.equal(r.canNotify,false);
});
