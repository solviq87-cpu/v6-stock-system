'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {freezeReviewAnchor,projectRadarNextSession}=require('../src/core/radar-next-session-review');
const day='2026-11-20',target='2026-11-23',code='600000',at=Date.parse(day+'T10:10:00+08:00'),after=Date.parse(target+'T16:00:00+08:00'),id='a'.repeat(64);
const calendar={status:'available',tradeDates:[day,target],metadata:{sha256:'c'.repeat(64)}};
const quote={code,price:10,quoteAt:at-500,receivedAt:at-200,quoteSource:'tencent',priceBasis:'unadjusted'};
const state={code,publicMarketDiscovery:true,rootSignalId:id,revision:1,kind:'observed',observedAt:at,firstDiscoveredAt:at,firstQuoteAt:quote.quoteAt,firstPrice:10,firstSource:'tencent',eventTypes:['confirmed'],strategyVersion:'v1',strategyEvidence:[{id:'trend/a',version:'v1',source:'tencent',quoteAt:quote.quoteAt,firstSeenAt:at}]};
const anchor=freezeReviewAnchor(state,quote,{eligible:true});
const rec=(patch={},ePatch={})=>({recordedAt:at+1000,evidence:{code,signalId:'b'.repeat(64),supersedes:id,triggerAt:at,capturedAt:at,quote:{...quote},inputs:{metrics:{opportunityRadar:{...state,firstReviewAnchor:anchor,...patch}}},...ePatch}});
const valid={days:1,target,status:'observed',ohlc:{open:10,high:12,low:9,close:11},changePct:(11/10-1)*100,source:'tencent',receivedAt:after-1000,archiveHash:'d'.repeat(64),observationHash:'e'.repeat(64),windowEvidenceVersion:'complete-original-window-v1',windowEvidenceDates:[target]};
const run=(records=[rec()],opts={})=>projectRadarNextSession(records,{day,code,until:after,calendar,readEvents:()=>[],reviewWindow:()=>valid,...opts});
test('only first public confirmed exact explicitly unadjusted quote freezes a review anchor',()=>{a.equal(anchor.price,10);a.equal(anchor.rootSignalId,id);for(const q of [{...quote,priceBasis:undefined},{...quote,price:11},{...quote,receivedAt:at+1},{...quote,code:'600001'}])a.equal(freezeReviewAnchor(state,q,{eligible:true}),null);for(const s of [{...state,revision:2},{...state,kind:'waiting'},{...state,publicMarketDiscovery:false}])a.equal(freezeReviewAnchor(s,quote,{eligible:true}),null);a.equal(freezeReviewAnchor(state,quote),null);});
test('root-bound next-day result is descriptive gross change only',()=>{const r=run();a.equal(r.rows[0].status,'observed-price-change');a.equal(r.observedCount,1);a.equal(r.rows[0].binding.rootSignalId,id);a.equal(r.rows[0].binding.anchorArchiveId,'b'.repeat(64));a.equal(r.rows[0].binding.targetBarArchiveHash,valid.archiveHash);a.equal(r.returnPct,null);a.equal(r.realizedProfit,null);a.equal(r.canTrade,false);a.equal(r.attribution.strategies[0].positive,1);});
test('exact source, unadjusted price and next trading session are forwarded to the original gate',()=>{let calls=0;run([rec()],{reviewWindow:(pick,sessions,days,events,now)=>{calls++;a.deepEqual(pick,{code,source:'tencent',price:10,priceBasis:'unadjusted'});a.deepEqual(sessions,[target]);a.equal(days,1);a.equal(now,after);return valid;}});a.equal(calls,1);});
test('legacy missing price basis or mismatching first raw receipt cannot gain a return',()=>{for(const r of [rec({firstReviewAnchor:null}),rec({}, {quote:{...quote,price:12}}),rec({}, {supersedes:'f'.repeat(64)}),rec({}, {quote:{...quote,negativeEvidence:['flag:conflict']}})]){let called=false;const v=run([r],{readEvents:()=>{called=true;return [];}});a.equal(v.rows[0].status,'original-anchor-unknown');a.equal(v.rows[0].changePct,null);a.equal(called,false);}});
test('pending and unknown calendar never read the price archive',()=>{for(const opts of [{until:at+2000},{calendar:null}]){let called=false;const r=run([rec()],{...opts,readEvents:()=>{called=true;return [];}});a.equal(called,false);a.ok(['pending-close','calendar-unknown'].includes(r.rows[0].status));a.equal(r.observedCount,0);}});
test('original price archive vetoes and absent archive stay unknown',()=>{for(const status of ['missing-bar','conflict','suspended-or-no-volume','corporate-action-unknown']){const r=run([rec()],{reviewWindow:()=>({days:1,target,status,changePct:null})});a.equal(r.rows[0].status,status);a.equal(r.rows[0].changePct,null);a.equal(r.attribution.strategies[0].positiveRatePct,null);}a.equal(run([rec()],{readEvents:()=>{throw Error('broken archive');}}).rows[0].status,'outcome-archive-unavailable');});
test('wrong outcome time, provider, hash, window or arithmetic fails closed',()=>{for(const patch of [{target:day},{source:'sina'},{receivedAt:after+1},{archiveHash:null},{windowEvidenceDates:[day]},{changePct:0}]){const r=run([rec()],{reviewWindow:()=>({...valid,...patch})});a.ok(['invalid-outcome'].includes(r.rows[0].status));a.equal(r.observedCount,0);}});
test('same rule version is deduplicated, shared price is not independent or realized profit',()=>{const r=run([rec({strategyEvidence:[state.strategyEvidence[0],state.strategyEvidence[0],{...state.strategyEvidence[0],id:'trend/b'}]})]);a.equal(r.attribution.strategies.length,2);a.ok(r.attribution.strategies.every(g=>g.samples===1&&g.observed===1));a.equal(r.attribution.independentEvidenceCount,null);a.equal(r.attribution.performanceCertified,false);});
test('wrong rule version or late first-seen cannot inherit the first discovery result',()=>{for(const hit of [{...state.strategyEvidence[0],version:'v2'},{...state.strategyEvidence[0],firstSeenAt:at+1000}]){const r=run([rec({strategyEvidence:[hit]})]);a.equal(r.observedCount,1);a.equal(r.attribution.strategies.length,0);a.equal(r.attribution.unattributedRoots,1);}});
const second=(patch={})=>{const t=at+2000;return {...rec({revision:2,observedAt:t,kind:'invalid',eventTypes:['invalidated'],...patch},{signalId:'f'.repeat(64),triggerAt:t,capturedAt:t}),recordedAt:t};};
test('invalidated cohort remains in the original sample rather than disappearing',()=>{const r=run([rec(),second()]);a.equal(r.rows[0].lastArchivedState,'invalid');a.equal(r.observedCount,1);});
test('late anchor replacement and incomplete revisions cannot produce a result',()=>{const r=run([rec(),second({firstReviewAnchor:{...anchor,price:20}})]);a.equal(r.rows[0].status,'original-anchor-unknown');const gap=run([rec(),second({revision:3})]);a.equal(gap.rows[0].status,'archive-incomplete');a.equal(gap.observedCount,0);});
test('private records and later-known public records cannot change historical scope',()=>{const privateRecord=rec({publicMarketDiscovery:false,rootSignalId:'9'.repeat(64)});a.deepEqual(run([rec(),privateRecord]),run());const future=second();future.recordedAt=after+1;a.deepEqual(run([rec(),future]),run());});

test('original next-session OHLC and excursions bind to the first discovery price',()=>{const r=run().rows[0];a.deepEqual(r.ohlc,valid.ohlc);a.equal(r.close,11);a.equal(r.sessionRange.openChangePct,0);a.ok(Math.abs(r.sessionRange.highChangePct-20)<1e-8);a.ok(Math.abs(r.sessionRange.lowChangePct+10)<1e-8);a.ok(Math.abs(r.sessionRange.favorableExcursionPct-20)<1e-8);a.ok(Math.abs(r.sessionRange.adverseExcursionPct-10)<1e-8);});
test('one-sided and flat bars preserve signed changes and zero unavailable-side excursion',()=>{for(const [ohlc,change,favorable,adverse] of [[{open:11,high:12,low:11,close:11},10,20,0],[{open:9,high:9,low:8,close:9},-10,0,20],[{open:10,high:10,low:10,close:10},0,0,0]]){const r=run([rec()],{reviewWindow:()=>({...valid,ohlc,changePct:change})}).rows[0];a.equal(r.status,'observed-price-change');a.ok(Math.abs(r.sessionRange.favorableExcursionPct-favorable)<1e-8);a.ok(Math.abs(r.sessionRange.adverseExcursionPct-adverse)<1e-8);}});
test('missing or impossible original OHLC does not create prices or excursions',()=>{for(const ohlc of [{close:11},{open:12,high:11,low:9,close:11},{open:10,high:12,low:11,close:11},{open:10,high:Infinity,low:9,close:11},{open:10,high:12,low:0,close:11}]){const r=run([rec()],{reviewWindow:()=>({...valid,ohlc})}).rows[0];a.equal(r.status,'invalid-outcome');a.equal(r.close,null);a.equal(r.ohlc,null);a.equal(r.sessionRange,null);}});
test('pending, corporate-action and missing archives never invent an OHLC range',()=>{for(const v of [run([rec()],{until:at+2000}),run([rec()],{reviewWindow:()=>({...valid,status:'corporate-action-unknown'})}),run([rec()],{reviewWindow:()=>({...valid,status:'missing-bar'})})]){a.equal(v.rows[0].ohlc,null);a.equal(v.rows[0].sessionRange,null);a.equal(v.observedCount,0);}});

test('original target prices remain readable when attribution evidence is unknown without counting performance',()=>{
 for(const status of ['corporate-action-present','corporate-action-unknown','volume-unknown']){
  const r=run([rec()],{reviewWindow:()=>({...valid,status,changePct:null})}),x=r.rows[0],p=x.priceObservation;
  a.equal(x.status,status);a.equal(r.observedCount,0);a.deepEqual(p.ohlc,valid.ohlc);
  a.equal(p.scope,'original-target-session-ohlc');a.equal(p.code,code);a.equal(p.targetDay,target);a.equal(p.source,'tencent');a.equal(p.priceBasis,'unadjusted');
  a.equal(p.receivedAt,valid.receivedAt);a.equal(p.binding.rootSignalId,id);a.equal(p.binding.anchorArchiveId,'b'.repeat(64));
  a.equal(p.binding.targetBarArchiveHash,valid.archiveHash);a.equal(p.binding.observationHash,valid.observationHash);a.equal(p.binding.calendarHash,calendar.metadata.sha256);
  for(const key of ['changePct','close','ohlc','sessionRange','binding'])a.equal(x[key],null,key);
  a.equal(r.attribution.strategies[0].unknown,1);a.equal(r.attribution.strategies[0].observed,0);a.equal(r.attribution.strategies[0].averagePriceChangePct,null);
 }
});
test('unverified prices, source clocks and unsafe window states cannot enter a price-only observation',()=>{
 for(const patch of [{source:'eastmoney'},{receivedAt:after+1},{receivedAt:Date.parse(target+'T15:09:59+08:00')},{archiveHash:null},{observationHash:null},
  {ohlc:{...valid.ohlc,low:11}},{changePct:10},{status:'conflict'},{status:'invalid-bar'},{status:'missing-bar'},{status:'pending-close'},{status:'basis-unknown'}]){
  const r=run([rec()],{reviewWindow:()=>({...valid,status:'corporate-action-unknown',changePct:null,...patch})});
  a.equal(r.rows[0].priceObservation,null);a.equal(r.observedCount,0);a.equal(r.rows[0].changePct,null);
 }
});

test('R18/R20 rule attribution excludes a different price or security but preserves the confirmed root',()=>{
 const original={...state.strategyEvidence[0],price:10,code};
 for(const patch of [{price:9.99},{price:null},{price:'10'},{code:'000001'},{symbol:'600001'}]){
  const r=run([rec({strategyEvidence:[original,{...original,...patch}]})]);
  a.equal(r.observedCount,1);a.equal(r.rows[0].rules,null);
  a.equal(r.attribution.strategies.length,0);a.equal(r.attribution.unattributedRoots,1);
 }
 a.equal(run([rec({strategyEvidence:[original]})]).attribution.strategies[0].observed,1);
});
