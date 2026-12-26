'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {dailyReview,freezeBoard}=require('../src/core/daily-pick-review');
const {appendEvent,readEvents}=require('../src/core/research-workspace-store');
const {createFixture}=require('./helpers/v6-studio-fixture');
const day='2026-11-20',at=Date.parse(day+'T10:10:00+08:00'),target='2026-11-23',after=Date.parse(target+'T16:10:00+08:00');
const authorize=()=>true;
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-replay-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return {root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'research'),day,authorize};
}
function board(now=at){
 const decisionId='a'.repeat(64);
 return {authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:now,sessionOpen:true,ruleVersion:'native-test-rule',
  scan:{status:'finished',validQuotes:1,examined:1},weather:{status:'green',canConsider:true},reasons:[],reviewControls:[],
  cards:[{code:'600000',authority:'fayo-decision-center',day,decisionId,reason:'原量价',priceBasis:'unadjusted',
   plan:{decisionId,buyLow:9.8,buyHigh:10,target:12,stop:9},quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:now-500,receivedAt:now-200},
   resonanceStrategies:[{id:'volume',label:'量价'}],conclusion:{evidence:[]}}]};
}
function observe(root,bar,now=after){
 const b={date:target,open:9,high:12,low:8,close:9.5,volume:9000,knownAt:after-3000,corporateAction:false,corporateActionKnownAt:after-4000,...bar};
 return appendEvent(root,'analysis',{asOf:now-2000,symbol:'600000',provider:'tencent',observationHash:'f'.repeat(64),priceBasis:'unadjusted',bars:[b]},
  {requestId:'source_'+now,now});
}
test('the actual native journal freezes once, retains changed and withdrawn selections, and observes a Friday cohort on Monday',t=>{
 const cfg=setup(t),b=board();const f=freezeBoard(cfg.root,b,{now:at,authorize});
 assert.equal(freezeBoard(cfg.root,b,{now:at,authorize}).hash,f.hash);
 const changed=board(at+1000);changed.cards[0].decisionId='b'.repeat(64);changed.cards[0].plan.decisionId=changed.cards[0].decisionId;
 const v=freezeBoard(cfg.root,changed,{now:at+1000,authorize});assert.notEqual(v.hash,f.hash);
 const {frozenRevision}=require('../src/core/daily-pick-review');
 const version={...cfg,code:'600000',revision:v.hash};
 assert.equal(frozenRevision({...version,now:at}).status,'unavailable');
 assert.equal(frozenRevision({...version,now:at+1000}).rule,'native-test-rule');
 assert.equal(frozenRevision({...version,now:at+1000,code:'000001'}).status,'unavailable');
 const empty={...board(at+2000),cards:[]};freezeBoard(cfg.root,empty,{now:at+2000,authorize});
 const early=dailyReview({...cfg,now:at+3000});assert.equal(early.rows[0].windows[0].target,target);assert.equal(early.counts.pending,1);
 observe(cfg.workspaceRoot,{});const done=dailyReview({...cfg,now:after+1000,save:true});
 assert.equal(done.counts.selected,1);assert.equal(done.counts.down,1);assert.equal(done.rows[0].freezeHash,f.hash);
 assert.equal(done.diagnostics.recent.zeroBasis,'selected-recorded');assert.equal(done.diagnostics.recent.zeroObservedSessions,0);
 assert.deepEqual(done.rows[0].versions,[f.hash,v.hash]);const w=done.rows[0].windows[0];
 assert.equal(w.order,'unknown-intraday-order');assert.equal(w.execution,'unknown');assert.equal(w.ohlc.open,9);assert.equal(w.netReturn,null);
 assert.deepEqual(done.rows[0].windows.map(w=>w.days),[1,3,5,10,20]);
 assert.deepEqual(done.rows[0].windows.slice(0,3).map(w=>w.target),['2026-11-23','2026-11-25','2026-11-27']);
 for(const w of done.rows[0].windows.slice(3)){assert.equal(w.status,'pending-close');assert.equal(w.changePct,null);assert.equal(w.ohlc,null);assert.ok(w.target>target);}
 assert.equal(dailyReview({...cfg,now:after+2000,save:true}).reviewHash,done.reviewHash);
 assert.equal(dailyReview({...cfg,now:after+3000}).counts.down,1);
 observe(cfg.workspaceRoot,{close:10.3},after+4000);
 const corrected=dailyReview({...cfg,now:after+4500,save:true});
 assert.equal(corrected.counts.unknown,1);assert.equal(corrected.rows[0].windows[0].status,'conflict');
 assert.equal(readEvents(path.join(cfg.root,day)).filter(e=>e.data.type==='daily-pick-outcomes').length,2);
});

test('C37 WB-20261224-42 persists independent outcomes for a later freeze without changing the primary row',async t=>{
 const cfg=setup(t),{frozenRevision}=require('../src/core/daily-pick-review');
 const first=freezeBoard(cfg.root,board(),{now:at,authorize});
 const changed=board(at+1000),decisionId='b'.repeat(64);
 changed.cards[0].decisionId=decisionId;changed.cards[0].plan={...changed.cards[0].plan,decisionId,buyLow:10.8,buyHigh:11,target:13,stop:10};
 changed.cards[0].quoteBasis.price=11;
 const later=freezeBoard(cfg.root,changed,{now:at+1000,authorize});assert.notEqual(later.hash,first.hash);
 const unfilled=frozenRevision({...cfg,code:'600000',revision:later.hash,now:at+1000});
 assert.equal(unfilled.outcomeStatus,'missing');assert.equal(Object.hasOwn(unfilled,'windows'),false);
 observe(cfg.workspaceRoot,{close:9.5});
 const saved=dailyReview({...cfg,now:after+1000,save:true});
 const receipt=readEvents(path.join(cfg.root,day)).find(e=>e.hash===saved.reviewHash);
 const identities=receipt.data.facts.map(f=>f.slice(0,3));
 assert.deepEqual(identities,[[first.hash,'600000','selected'],[later.hash,'600000','selected']]);
 assert.equal(saved.rows.length,1);assert.equal(saved.counts.selected,1);assert.equal(saved.counts.down,1);
 assert.equal(saved.rows[0].freezeHash,first.hash);assert.equal(saved.rows[0].price,10);
 assert.deepEqual(saved.rows[0].versions,[first.hash,later.hash]);
 assert.equal(saved.rows[0].windows[0].changePct,(9.5/10-1)*100);
 const {reviewWindowText}=await import('../public/nova/daily-pick-review.mjs');
 assert.match(reviewWindowText(saved.rows[0],saved.rows[0].windows[0]),/T\+1 2026-11-23.*原价变动 -5\.00%/);
 const laterFact=receipt.data.facts.find(f=>f[0]===later.hash),laterWindow=laterFact[3][0];
 assert.equal(laterWindow.status,'observed');assert.notEqual(laterWindow.changePct,saved.rows[0].windows[0].changePct);
 assert.ok(Math.abs(laterWindow.changePct-(9.5/11-1)*100)<1e-8);
 const revision=frozenRevision({...cfg,code:'600000',revision:later.hash,now:after+1000});
 assert.equal(revision.price,11);assert.equal(revision.outcomeStatus,'available');assert.deepEqual(revision.windows,laterFact[3]);
 const long=saved.diagnostics.horizonDiagnostics.horizons.find(h=>h.days===3);
 assert.equal(long.selected.total,2);assert.equal(long.selected.pending,2);assert.equal(long.selected.statuses['missing-frozen-receipt'],undefined);
 const reread=dailyReview({...cfg,now:after+2000});
 assert.equal(reread.reviewHash,saved.reviewHash);assert.equal(reread.rows.length,1);assert.equal(reread.counts.selected,1);
 assert.equal(reread.rows[0].freezeHash,first.hash);assert.deepEqual(reread.rows[0].windows[0],saved.rows[0].windows[0]);
 assert.deepEqual(frozenRevision({...cfg,code:'600000',revision:later.hash,now:after+2000}).windows,laterFact[3]);
});

test('C37 WB-20261224-42 frozen revision rejects duplicate and malformed outcome facts',t=>{
 const cfg=setup(t),{frozenRevision}=require('../src/core/daily-pick-review');
 freezeBoard(cfg.root,board(),{now:at,authorize});
 const changed=board(at+1000),decisionId='b'.repeat(64);changed.cards[0].decisionId=decisionId;changed.cards[0].plan.decisionId=decisionId;
 const later=freezeBoard(cfg.root,changed,{now:at+1000,authorize});observe(cfg.workspaceRoot,{});
 const saved=dailyReview({...cfg,now:after+1000,save:true}),journal=path.join(cfg.root,day);
 const original=readEvents(journal).find(e=>e.hash===saved.reviewHash),duplicate=structuredClone(original.data);
 duplicate.facts.push(structuredClone(duplicate.facts.find(f=>f[0]===later.hash)));
 appendEvent(journal,'diagnostic',duplicate,{requestId:'c37_duplicate_fact',now:after+2000});
 const disputed=frozenRevision({...cfg,code:'600000',revision:later.hash,now:after+2000});
 assert.equal(disputed.outcomeStatus,'conflict');assert.equal(Object.hasOwn(disputed,'windows'),false);
 assert.equal(dailyReview({...cfg,now:after+2000}).reviewHash,null);
 const malformed=structuredClone(duplicate);malformed.facts=malformed.facts.filter(f=>f[0]!==later.hash);
 malformed.facts.push([later.hash,'600000','selected',null]);
 appendEvent(journal,'diagnostic',malformed,{requestId:'c37_malformed_fact',now:after+3000});
 const unknown=frozenRevision({...cfg,code:'600000',revision:later.hash,now:after+3000});
 assert.equal(unknown.outcomeStatus,'unknown');assert.equal(Object.hasOwn(unknown,'windows'),false);
});

test('lost sources, verified empty, no freeze and late snapshots stay distinct',t=>{
 const cfg=setup(t),b=emptyScan();
 assert.equal(dailyReview({...cfg,now:at}).counts,null);
 freezeBoard(cfg.root,b,{now:at,authorize});const complete=dailyReview({...cfg,now:at});assert.equal(complete.status,'screened-empty');
 assert.equal(complete.diagnostics.recent.zeroBasis,'completed-source-scan');assert.equal(complete.diagnostics.recent.zeroObservedSessions,1);
 b.scan.status='partial';b.scan.outcome='incomplete';freezeBoard(cfg.root,b,{now:at,authorize});const incomplete=dailyReview({...cfg,now:at});assert.equal(incomplete.status,'coverage-incomplete');
 assert.equal(incomplete.diagnostics.recent.zeroBasis,'source-scan-unverified');assert.equal(incomplete.diagnostics.recent.zeroObservedSessions,null);
 assert.throws(()=>freezeBoard(cfg.root,b,{now:after,authorize}));
 assert.throws(()=>freezeBoard(cfg.root,b,{now:at,authorize:()=>false}));
});
test('a pending receipt stops certifying the read view when a trading-day outcome first becomes due',t=>{
 const cfg=setup(t);
 freezeBoard(cfg.root,board(),{now:at,authorize});
 const pending=dailyReview({...cfg,now:at+1000,save:true});
 assert.equal(dailyReview({...cfg,now:at+2000}).reviewHash,pending.reviewHash);
 const due=dailyReview({...cfg,now:after});
 assert.equal(due.rows[0].windows[0].status,'awaiting-review');
 assert.equal(due.reviewHash,null);
 observe(cfg.workspaceRoot,{},after+500);
 const refreshed=dailyReview({...cfg,now:after+1000,save:true});
 assert.notEqual(refreshed.reviewHash,pending.reviewHash);
 assert.equal(dailyReview({...cfg,now:after+2000}).reviewHash,refreshed.reviewHash);
 assert.equal(refreshed.rows[0].windows[0].status,'observed');
});
test('missing prices and suspensions remain in the denominator and after-close observations cannot enter a historical selection',t=>{
 const cfg=setup(t);freezeBoard(cfg.root,board(),{now:at,authorize});
 const missing=dailyReview({...cfg,now:after,save:true});assert.equal(missing.counts.unknown,1);
 observe(cfg.workspaceRoot,{suspended:true,volume:0},after+500);
 const result=dailyReview({...cfg,now:after+1000,save:true});assert.equal(result.rows[0].windows[0].status,'suspended-or-no-volume');
 assert.equal(dailyReview({...cfg,now:at}).rows[0].windows[0].status,'pending-close');
});
test('isolated native review endpoint leaves missing records unknown and keeps the viewer outside the private journal',async t=>{
 const server=await createFixture({count:0});t.after(()=>server.close());
 const url='/api/decision-center/pick-review?day='+day;
 const reply=await server.request(url);assert.equal(reply.body.ok,true);assert.equal(reply.body.result.counts,null);
 const viewer=await server.request(url,'GET',null,server.viewerToken);assert.equal(viewer.body.locked,true);assert.equal(viewer.body.result,undefined);
});
test('exchange-sample coverage keeps absent prices, explicit suspension, duplicate identifiers and the unknown listed denominator',()=>{
 const {scanCoverage}=require('../src/core/candidate-scan-coverage');
 const result=scanCoverage({universe:[{code:'600000',price:3,volume:0,suspended:true},{code:'000001',sector:'银行',price:null},
  {code:'000001',price:5},{code:'bad'}],prescreened:['600000'],scored:[]});
 assert.equal(result.expectedListed,null);assert.equal(result.positivePrices,1);assert.equal(result.invalidIdentifiers,1);
 assert.equal(result.duplicates,1);assert.equal(result.groups.find(g=>g.name==='明确停牌').received,1);
 assert.equal(result.groups.find(g=>g.name==='SZSE').positivePrice,0);
});
test('the aligned benchmark uses a frozen same-second index and an actual archived close; revised closes retain conflict',()=>{
 const api=require('../src/core/pick-review-benchmark');
 const quote={code:'1.000001',quoteSource:'tencent-index',price:3000,quoteAt:at-1000,receivedAt:at-500};
 const anchors=api.anchors([quote,{...quote,sourceConflict:true}],at);
 assert.equal(anchors.length,1);assert.equal(api.forPick(anchors,'600000',at),null);
 const anchor=api.forPick(anchors,'600000',quote.quoteAt);
 const series=[{code:quote.code,knownAt:after,day:target,source:'已入库指数日线',bars:[[target,3030]]}];
 const end=api.closingIndex(anchor,target,series,after+1);assert.equal(end.status,'observed');assert.ok(Math.abs(end.changePct-1)<1e-8);
 assert.deepEqual(api.closingIndex(anchor,target,[],after+1000,end),end);
 series[0].bars[0][1]=3020;assert.equal(api.closingIndex(anchor,target,series,after+2000,end).status,'conflict');
});
test('native scheduler retries a rejected freeze and rotates missing original close collection with bounded retries',async()=>{
 const {createDailyPickRuntime}=require('../src/server/daily-pick-runtime');
 let t=at,retry=true,open=true;const calls=[],captures=[];
 const b=board(),service=createDailyPickRuntime({enabled:()=>true,session:()=>({openDay:open,minute:open?610:970}),decision:async()=>b,
  now:()=>t,options:()=>({}),collect:row=>captures.push(row.symbol),job:async p=>{
   calls.push(p.action);if(retry){retry=false;return {ok:false};}return {ok:true,result:{day,needed:[{symbol:'600000',provider:'tencent'}]}};
  }});
 await assert.rejects(service.tick());await service.tick();await service.tick();
 assert.deepEqual(calls,['daily-pick-freeze','daily-pick-freeze']);
 open=false;t=after;await service.tick();t+=60000;await service.tick();assert.deepEqual(captures,['600000']);
});
test('an opening receipt visible by 09:30 may describe a gap; a later close or a late opening receipt cannot explain it',()=>{
 const {expectationGapReplay}=require('../src/core/expectation-gap-replay');
 const tuesday='2026-11-24',cut=Date.parse(tuesday+'T09:30:00+08:00'),print={code:'600000',day:tuesday,source:'腾讯逐笔成交与当日分时',
  quoteAt:cut-300000,knownAt:cut-200,price:9,openPct:-7,lots:100,amountYuan:100000};
 const pick={code:'600000',source:'tencent'};
 const read=rows=>expectationGapReplay(pick,day,[target,tuesday],[],cut+1000,{rows,fingerprint:'a'.repeat(64)});
 assert.equal(read([print]).stages[2].facts[0].openingGapPct,-7);
 assert.equal(read([{...print,knownAt:cut+1}]).stages[2].status,'unavailable-at-cutoff');
 assert.equal(read([print]).stages[3].status,'pending');assert.equal(read([print]).cause,'unknown');
});
test('backfill prioritizes the newly due 1, 3 and 5-session cohorts and reserves one slot for older missed dates',()=>{
 const {dueReviewDay}=require('../src/core/daily-pick-review');
 const dates=['2026-11-16','2026-11-17','2026-11-18','2026-11-19','2026-11-20','2026-11-23'];
 for(const [slot,expected] of [[0,'2026-11-20'],[1,'2026-11-18'],[2,'2026-11-16'],[3,'2026-11-17']]){
  assert.equal(dueReviewDay(dates,dates,{through:target,after:dates[0],prioritySlot:slot}).day,expected);
 }
});

test('the original selection preregisters disjoint exchange windows with embargo and never substitutes a later matched pair',()=>{
 const {registration,pairedDay}=require('../src/core/pick-review-protocol');
 const original=registration(day,at,'1'.repeat(64));
 assert.ok(original);assert.equal(original.spec.purgeSessions,5);
 assert.ok(original.spec.training[1]<original.spec.validation[0]&&original.spec.validation[1]<original.spec.holdout[0]);
 assert.equal(registration(day,at,null),null);
 const event={hash:'a',data:{day,selected:[{code:'600000'}],protocol:original,weather:'green'}};
 const later={...event,hash:'b'};
 const paired={paired:true,selectedGross:3,comparisonGross:1};
 assert.equal(pairedDay([event,later],[{freezeHash:'b',baseline:paired}]).matchedGrossDeltaPct,null);
 assert.equal(pairedDay([event],[{freezeHash:'a',baseline:paired}]).matchedGrossDeltaPct,2);
});

test('four-stage review compares consecutive exchange sessions and preserves the original receipt', t => {
 const cfg = setup(t);
 freezeBoard(cfg.root, board(), {now: at, authorize});
 const cutoff = Date.parse(target + 'T15:10:00+08:00');
 const bar = (date, close) => ({date, close, volume: close * 100, knownAt: Date.parse(date + 'T15:10:00+08:00')});
 const bars = [bar('2026-11-19', 8), bar(target, 10)];
 const record = {asOf: cutoff, symbol: '600000', provider: 'tencent', priceBasis: 'unadjusted', observationHash: 'f'.repeat(64), bars};
 appendEvent(cfg.workspaceRoot, 'analysis', record, {requestId: 'monday_missing_friday', now: cutoff});
 const first = dailyReview({...cfg, now: after, save: true});
 assert.equal(first.rows[0].scenario.stages[1].status, 'unavailable-at-cutoff');
 assert.equal(first.rows[0].scenario.hypotheses[0].monday, '证据未知');
 assert.ok(first.rows[0].scenario.stages[1].missing.includes(day));

 const journal = path.join(cfg.root, day);
 const original = readEvents(journal).find(e => e.hash === first.reviewHash);
 const legacy = structuredClone(original.data);
 const stage = legacy.scenarios[0].value.stages[1];
 Object.assign(stage, {status:'observed', priceUp:true, volumeUp:true, facts:[{priorDate:'2026-11-19'}]});
 delete stage.missing;
 legacy.scenarios[0].value.hypotheses[0].monday = '支持';
 const receipt = appendEvent(journal, original.kind, legacy, {requestId:'legacy_nonconsecutive', now:after+1});
 const projected = dailyReview({...cfg, now:after+2}).rows[0].scenario;
 assert.equal(projected.stages[1].status, 'unavailable-at-cutoff');
 assert.equal(projected.hypotheses[0].monday, '证据未知');
 assert.equal(readEvents(journal).find(e => e.hash === receipt.hash).data.scenarios[0].value.stages[1].status, 'observed');

 const completed = {...record, bars: [bar(day, 9), bar(target, 10)]};
 appendEvent(cfg.workspaceRoot, 'analysis', completed, {requestId: 'friday_received_late', now: after});
 const late = dailyReview({...cfg, now: after + 3, save: true});
 assert.equal(late.rows[0].scenario.stages[1].status, 'unavailable-at-cutoff');
 assert.equal(late.rows[0].freezeHash, first.rows[0].freezeHash);
});

test('four-stage review accepts the immediately preceding exchange session at the frozen cutoff', () => {
 const {expectationGapReplay} = require('../src/core/expectation-gap-replay');
 const prior = '2026-11-19', tuesday = '2026-11-24';
 const cutoff = Date.parse(target + 'T15:10:00+08:00');
 const data = {symbol:'600000', provider:'tencent', priceBasis:'unadjusted', asOf:cutoff,
  bars:[{date:day, close:9, volume:100, knownAt:Date.parse(day+'T15:10:00+08:00')}, {date:target, close:10, volume:200, knownAt:cutoff}]};
 const scenario = expectationGapReplay({code:'600000', source:'tencent'}, day, [target,tuesday],
  [{kind:'analysis', recordedAt:cutoff, hash:'a'.repeat(64), data}], after, null, prior);
 assert.equal(scenario.stages[1].status, 'observed');
 assert.equal(scenario.stages[1].facts[0].priorDate, day);
 assert.equal(scenario.hypotheses[0].monday, '支持');
});

function emptyScan(now=at){
 const b=board(now);b.cards=[];b.weather.missing=[];
 b.scan={...b.scan,status:'finished',outcome:'screened-empty',enabled:true,unassessed:0,selected:0,
  receipt:{day,receivedAt:now-1000,finishedAt:now-500,observed:2,prescreened:1,scored:1,currentHistory:1,evidenceMissing:0,
   coverage:{uniqueReceived:2,positivePrices:2,invalidIdentifiers:0,duplicates:0}}};
 return b;
}
test('a frozen zero requires a complete original scan; contradictory archived zero stays unknown after restart',t=>{
 const cfg=setup(t);const b=emptyScan();b.scan.status='partial';
 const first=freezeBoard(cfg.root,b,{now:at,authorize});assert.equal(first.data.status,'unavailable');
 const journal=path.join(cfg.root,day);
 const legacy=appendEvent(journal,'diagnostic',{...first.data,status:'screened-empty'},{now:at,requestId:'legacy_partial_zero'});
 assert.equal(dailyReview({...cfg,now:at}).status,'coverage-incomplete');
 const unknown=dailyReview({...cfg,now:at});assert.equal(unknown.diagnostics.recent.zeroObservedSessions,null);
 assert.equal(unknown.diagnostics.recent.zeroBasis,'source-scan-unverified');
 assert.equal(readEvents(journal).at(-1).hash,legacy.hash);
 const saved=dailyReview({...cfg,now:at,save:true});
 const receipt=readEvents(journal).find(e=>e.hash===saved.reviewHash);
 assert.equal(receipt.data.health.zeroBasis,'source-scan-unverified');assert.equal(receipt.data.health.zeroObservedSessions,null);
 assert.equal(dailyReview({...cfg,now:at+1,save:true}).reviewHash,saved.reviewHash);
 assert.equal(readEvents(journal).find(e=>e.hash===legacy.hash).data.status,'screened-empty');
 for(const patch of [s=>{delete s.receipt;},s=>{s.receipt.day='2026-11-19';},s=>{s.receipt.coverage.duplicates=1;},
  s=>{s.receipt.currentHistory=0;},s=>{s.unassessed=1;},s=>{s.receipt.finishedAt=at+1;}]){
  const next=emptyScan();patch(next.scan);assert.equal(freezeBoard(cfg.root,next,{now:at,authorize}).data.status,'unavailable');
 }
});
test('risk-blocked is not a shortcut to a verified zero in the dated view or private close',async t=>{
 const {readCloseScorecard}=require('../src/core/pick-close-scorecard');
 const {frozenReviewCounts}=await import('../public/nova/daily-pick-review.mjs');
 const blocked=()=>{const b=emptyScan();b.scan.outcome='risk-blocked';b.weather={status:'red',canConsider:false,missing:[]};return b;};
 const valid=setup(t),b=blocked();
 b.scan.receipt.coverage.listing={day,listed:2,matched:2,missing:[],outside:[]};
 const original=freezeBoard(valid.root,b,{now:at,authorize});
 assert.equal(original.data.status,'risk-blocked');
 const review=dailyReview({...valid,now:after});
 assert.equal(review.status,'risk-blocked');assert.equal(frozenReviewCounts(review).selected,0);
 assert.equal(review.diagnostics.recent.zeroObservedSessions,null);
 assert.match(readCloseScorecard({...valid,closeDay:target,now:after}).summary,/风控拦截/);
 for(const patch of [
  s=>{delete s.receipt;},s=>{s.status='partial';},s=>{s.receipt.coverage.listing.missing=['600099'];},
  s=>{s.outcome='screened-empty';s.receipt.coverage.listing.outside=['600098'];}
 ]){
  const cfg=setup(t),changed=structuredClone(b);patch(changed.scan);
  assert.equal(freezeBoard(cfg.root,changed,{now:at,authorize}).data.status,'unavailable');
 }
 for(const patch of [
  d=>{delete d.scan.receipt;},d=>{d.status='unconfirmed';},d=>{d.scan.outcome='screened-empty';},
  d=>{d.status=d.scan.outcome='screened-empty';d.scan.receipt.coverage.listing.missing=['600099'];}
 ]){
  const cfg=setup(t),journal=path.join(cfg.root,day),data=structuredClone(original.data);patch(data);
  const legacy=appendEvent(journal,'diagnostic',data,{now:at,requestId:'legacy_blocked_zero'});
  const saved=dailyReview({...cfg,now:after,save:true}),read=dailyReview({...cfg,now:after});
  assert.equal(saved.status,'coverage-incomplete');assert.equal(read.status,'coverage-incomplete');
  assert.equal(frozenReviewCounts(read).selected,null);assert.equal(read.diagnostics.recent.zeroObservedSessions,null);
  const sheet=readCloseScorecard({...cfg,closeDay:target,now:after});
  assert.match(sheet.summary,/筛选覆盖不完整/);assert.doesNotMatch(sheet.summary,/风控拦截|已冻结批次无入选/);
  const retained=readEvents(journal)[0];assert.equal(retained.hash,legacy.hash);assert.deepEqual(retained.data,legacy.data);
 }
});
test('closed session cannot be backfilled as an originally frozen weekend or lunch candidate',t=>{
 const cfg=setup(t);
 for(const time of ['2026-11-21T10:10:00+08:00','2026-11-20T12:10:00+08:00']){
  const tick=Date.parse(time),b=board(tick);b.day=b.cards[0].day=time.slice(0,10);
  assert.throws(()=>freezeBoard(cfg.root,b,{now:tick,authorize}),/交易时段/);
 }
});
test('a new completed scan receipt remains distinguishable even if both observed zero picks',t=>{
 const cfg=setup(t),b=emptyScan(),initial=freezeBoard(cfg.root,b,{now:at,authorize});
 const later=emptyScan(at+1000),next=freezeBoard(cfg.root,later,{now:at+1000,authorize});
 assert.notEqual(next.hash,initial.hash);assert.equal(dailyReview({...cfg,now:at+1000}).status,'screened-empty');
 assert.equal(freezeBoard(cfg.root,later,{now:at+1000,authorize}).hash,next.hash);
});
test('same-key retry must reconfirm journal directory sync after a write has become visible',t=>{
 const cfg=setup(t),b=board(),sync=fs.fsyncSync;
 let reachable=false,deny=true,calls=0;
 fs.fsyncSync=function(fd){if(deny&&fs.fstatSync(fd).isDirectory()&&fs.existsSync(path.join(cfg.root,day,'000001.json'))){
  reachable=true;calls++;throw Error('isolated directory sync failure');}return sync.call(this,fd);};
 try{
  assert.throws(()=>freezeBoard(cfg.root,b,{now:at,authorize}),/directory sync failure/);assert.equal(reachable,true);
  assert.throws(()=>freezeBoard(cfg.root,b,{now:at+1,authorize}),/directory sync failure/);
  deny=false;const restored=freezeBoard(cfg.root,b,{now:at+2,authorize});assert.equal(calls,2);
  const entries=readEvents(path.join(cfg.root,day));assert.equal(entries.length,1);assert.equal(entries[0].hash,restored.hash);
 }finally{fs.fsyncSync=sync;}
});
test('ambiguous paper entries and a paper fill without a settled exit have no executable net return',()=>{
 const {executionEvidence}=require('../src/core/pick-execution-evidence');
 const pick={code:'600000',decisionId:'b'.repeat(64),at};
 const good={code:pick.code,decisionId:pick.decisionId,intendedDate:day,planId:'p',state:'executed',
  entry:{eventId:'e',tradeDate:day,source:'original-paper-ledger',price:10,quantity:100,executionAt:at+500}};
 const read=items=>executionEvidence(pick,day,{paper:{reportHash:'a'.repeat(64),checklist:{items}}},after);
 assert.equal(read([good]).paperReturn.status,'entry-only');assert.equal(read([good]).paperReturn.netReturnPct,null);
 assert.equal(read([good,{...good,state:'unknown'}]).paper,null);assert.equal(read([{...good,state:'unknown'}]).paper,null);
 assert.equal(read([good]).settledReturn.netReturnPct,null);
});
test('shared PC and mobile view labels reconciled, zero, nonexecuted and unknown returns separately',async()=>{
 const {settledReturnText}=await import('../public/nova/daily-pick-review.mjs');
 const row={basis:'manual-reconciled-round-trip',status:'reconciled-manual-outcome',brokerVerified:false,
  netPnlCny:0,netReturnPct:0,costBasisCny:1005,feesCny:10};
 assert.match(settledReturnText(row),/已对账.*净盈亏 0.*净收益率 0.*券商核验未知/);
 assert.equal(settledReturnText({...row,netReturnPct:null}),'人工记录净收益未知');
 assert.match(settledReturnText({...row,status:'not-executed'}),/未执行/);
 assert.equal(settledReturnText(undefined),'人工记录净收益未知');
});

function backfillRuntime(collect,needed=[{provider:'tencent',symbol:'600000'}]){
 const {createDailyPickRuntime}=require('../src/server/daily-pick-runtime');
 let clock=after,enabled=true;
 const runtime=createDailyPickRuntime({enabled:()=>enabled,session:()=>({openDay:false}),options:()=>({}),now:()=>clock,
  collect,job:async()=>({ok:true,result:{day,needed}})});
 return {tick:()=>runtime.tick(),advance:minutes=>{clock+=minutes*60000;},enable:value=>{enabled=value;}};
}
function savedPickHistory(row){
 return {ok:true,result:{stock:{symbol:row.symbol,provider:row.provider,priceBasis:'unadjusted'},
  workspace:{status:'saved',runId:'a'.repeat(64)}}};
}
test('review backfill retries actual busy receipt on the next sweep and coalesces outstanding reads',async()=>{
 let finish,started,calls=0;const ready=new Promise(resolve=>{started=resolve;});
 const flow=backfillRuntime(async row=>{calls++;if(calls===1){started();await new Promise(resolve=>{finish=resolve;});
  return {ok:false,code:'WORKSPACE_BUSY'};}return savedPickHistory(row);});
 const first=flow.tick();await ready;const second=flow.tick();assert.equal(second,first);assert.equal(calls,1);
 finish();await Promise.all([first,second]);
 flow.advance(1);await flow.tick();
 assert.equal(calls,2,'a worker which never started cannot reserve the six-hour success cooldown');
 flow.advance(1);await flow.tick();assert.equal(calls,2);
 flow.advance(360);await flow.tick();assert.equal(calls,3);
});
test('review backfill separates permission refusal, incomplete archive and short recoverable failure',async()=>{
 for(const response of [()=>({ok:true,result:{workspace:{status:'failed'}}}),()=>({ok:false}),
  row=>savedPickHistory({...row,symbol:'000001'})]){
  let calls=0;const flow=backfillRuntime(row=>{calls++;return calls===1?response(row):savedPickHistory(row);});
  await flow.tick();flow.advance(1);await flow.tick();assert.equal(calls,1);
  flow.advance(4);await flow.tick();assert.equal(calls,2);
 }
 let stopped=0;const throws=backfillRuntime(row=>{if(++stopped===1)throw Error('collector stopped');return savedPickHistory(row);});
 await assert.rejects(throws.tick(),/collector stopped/);
 throws.advance(1);await throws.tick();assert.equal(stopped,1);
 throws.advance(4);assert.equal((await throws.tick()).collection,'saved');
 let denied=0;const flow=backfillRuntime(()=>{denied++;return {ok:false,httpStatus:403};});
 assert.equal((await flow.tick()).collection,'denied');flow.advance(5);await flow.tick();assert.equal(denied,1);
 flow.enable(false);flow.advance(360);await flow.tick();assert.equal(denied,1);
 flow.enable(true);await flow.tick();assert.equal(denied,2);
});

test('one repeatedly failed source does not occupy another source for the same stock',async()=>{
 const calls=[],needed=['tencent','eastmoney'].map(provider=>({symbol:'600000',provider}));
 const flow=backfillRuntime(row=>{calls.push(row.provider);return row.provider==='eastmoney'?savedPickHistory(row):{ok:false};},needed);
 assert.equal((await flow.tick()).collection,'failed');
 flow.advance(1);assert.equal((await flow.tick()).collection,'saved');
 flow.advance(4);assert.equal((await flow.tick()).collection,'failed');
 flow.advance(5);assert.equal(await flow.tick(),undefined);
 flow.advance(5);assert.equal((await flow.tick()).collection,'failed');
 assert.deepEqual(calls,['tencent','eastmoney','tencent','tencent']);
});

test('runtime and frozen journal retain material control and selected inputs once per original quote',async t=>{
 const cfg=setup(t),b=board(),service=require('../src/server/daily-pick-runtime');
 b.reviewControls=[{code:'000001',role:'near',reason:'排名未入前三',score:71,price:9,priceBasis:'unadjusted',
  quoteAt:at-300,receivedAt:at-100,source:'tencent'}];
 let when=at,calls=0;
 const runtime=service.createDailyPickRuntime({enabled:()=>true,session:()=>({openDay:true,minute:610}),now:()=>when,decision:()=>b,options:()=>({}),
  job:async()=>{calls++;freezeBoard(cfg.root,b,{now:when,authorize});return {ok:true};}});
 const tick=async()=>{b.calculatedAt=when;await runtime.tick();when+=100;};
 const read=()=>readEvents(path.join(cfg.root,day)).filter(e=>e.data.type==='daily-pick-freeze');
 await tick();const first=read()[0].hash;
 const c=b.reviewControls[0],s=b.cards[0];
 c.receivedAt+=50;s.quoteBasis.receivedAt+=50;await tick();
 assert.equal(calls,1,'rereading the original quote does not dispatch a freeze');
 for(const patch of [{price:9.5},{quoteAt:at-100},{score:72},{source:'eastmoney'},{priceBasis:'unknown'}]){
  const before=read().length;Object.assign(c,patch);await tick();assert.equal(read().length,before+1,JSON.stringify(patch));
 }
 for(const mutate of [()=>{s.quoteBasis.quoteAt+=100;},()=>{s.plan.target+=0.1;}]){
  const before=read().length;mutate();await tick();assert.equal(read().length,before+1);
 }
 const review=dailyReview({...cfg,now:when});
 assert.equal(review.counts.selected,1);assert.equal(review.rows.filter(row=>row.role==='near').length,1);
 assert.equal(review.rows.find(row=>row.role==='near').price,9);assert.equal(review.rows.find(row=>row.role==='selected').freezeHash,first);
 const lookup=require('../src/core/daily-pick-review').frozenRevision({...cfg,code:c.code,revision:read().at(-1).hash,now:when});
 assert.equal(lookup.price,9.5);assert.equal(lookup.score,72);assert.equal(lookup.priceBasis,'unknown');
});

test('original control journal changes on a new price under the same role and reason',t=>{
 const cfg=setup(t),b=board();
 b.reviewControls=[{code:'000001',role:'blocked',reason:'证据不足',score:0,price:8.01,quoteAt:at-500,
  receivedAt:at-250,source:'tencent',priceBasis:'unadjusted'}];
 const first=freezeBoard(cfg.root,b,{now:at,authorize});
 b.reviewControls[0].price=8.02;
 const revised=freezeBoard(cfg.root,b,{now:at+1000,authorize});
 assert.notEqual(revised.hash,first.hash);
 assert.equal(revised.data.controls[0].price,8.02);assert.equal(first.data.controls[0].score,0);
});

test('a legacy freeze is revalidated under its original receipt without a migration write',t=>{
 const cfg=setup(t),b=board(),{digest}=require('../src/core/research-workspace-store');
 b.reviewControls=[{code:'600001',role:'blocked',reason:'同一原因',score:0,price:8,priceBasis:'unadjusted',
  quoteAt:at-500,receivedAt:at-300,source:'eastmoney'}];
 const initial=freezeBoard(cfg.root,b,{now:at,authorize}),legacyRoot=path.join(cfg.root,'prior-format');
 const data=structuredClone(initial.data);
 delete data.inputKeyVersion;for(const row of data.selected){delete row.score;delete row.plan.positionPct;}
 data.key=digest({status:data.status,protocol:data.protocol?.fingerprint||null,study:data.study,rule:data.rule,ruleFingerprint:data.ruleFingerprint||null,
  weather:data.weather,scanStatus:b.scan.status,scanReceipt:b.scan.receipt||null,
  selected:data.selected.map(s=>[s.decisionId,s.reason,s.strategies,s.sharedQuoteGroups,s.opposition,s.evidence]),controls:data.controls.map(r=>[r.code,r.role,r.reason])});
 const prior=appendEvent(path.join(legacyRoot,day),'diagnostic',data,{requestId:'original_daily_freeze',now:at});
 b.calculatedAt+=200;b.reviewControls[0].receivedAt+=150;
 assert.equal(freezeBoard(legacyRoot,b,{now:at+200,authorize}).hash,prior.hash);
 assert.equal(readEvents(path.join(legacyRoot,day)).length,1);
 b.reviewControls[0].score=74;
 const next=freezeBoard(legacyRoot,b,{now:at+300,authorize});assert.notEqual(next.hash,prior.hash);
 assert.equal(next.data.inputKeyVersion,2);
});

test('revoking and restoring primary during collection cannot record success or suppress a fresh epoch',async()=>{
 const {revokeNoticeAuthority}=require('../src/research/shortline-notice-scheduler');
 const {createDailyPickRuntime}=require('../src/server/daily-pick-runtime');
 let clock=after,calls=0,finish,started;
 const ready=new Promise(resolve=>{started=resolve;});
 const row={symbol:'600000',provider:'tencent'};
 const rt=createDailyPickRuntime({enabled:()=>true,session:()=>({openDay:false}),now:()=>clock,options:()=>({}),
  job:async()=>({ok:true,result:{needed:[row]}}),collect:async(input,{authorize})=>{
   assert.equal(authorize(),true);
   if(++calls===1){started();await new Promise(r=>{finish=r;});assert.equal(authorize(),false);}
   return savedPickHistory(input);
  }});
 const first=rt.tick();await ready;revokeNoticeAuthority();finish();
 assert.equal((await first).collection,'denied');
 clock+=60000;assert.equal((await rt.tick()).collection,'saved');assert.equal(calls,2);
});

test('existing scheduler advances through all five follow-ups and the backlog without another timer',async()=>{
 const {createDailyPickRuntime}=require('../src/server/daily-pick-runtime');
 let now=after;const slots=[];
 const service=createDailyPickRuntime({enabled:()=>true,session:()=>({openDay:false,minute:970}),now:()=>now,options:()=>({}),job:async p=>{
  slots.push(p.prioritySlot);return {ok:true,result:{day,backlog:p.prioritySlot===3}};
 }});
 for(let i=0;i<7;i++){await Promise.all([service.tick(),service.tick()]);now+=60000;}
 assert.deepEqual(slots,[0,1,2,3,4,5,0]);
});

test('private closing worker uses the prior session, preserves zero and separates both returns from controls',async t=>{
 const cfg=setup(t),b=board();
 b.cards[0].score=0;
 b.reviewControls=[{code:'000001',role:'blocked',reason:'未入选'}];
 freezeBoard(cfg.root,b,{now:at,authorize});
 observe(cfg.workspaceRoot,{date:day,close:9.5});
 observe(cfg.workspaceRoot,{close:9.5},after+100);
 const {runWorkspaceJob}=require('../src/server/research-workspace-job');
 const payload={action:'daily-pick-read',root:cfg.root,workspaceRoot:cfg.workspaceRoot,closeDay:target,now:after+100};
 const reply=await runWorkspaceJob(payload);
 assert.equal(reply.ok,true,reply.error);
 const sheet=reply.result;
 assert.equal(sheet.day,day);assert.equal(sheet.lines.length,1);assert.deepEqual(sheet.counts,{up:0,down:0,flat:1,unknown:0});
 assert.match(sheet.lines[0],/600000.*评分0.*量价.*昨收 9.5.*次日涨跌 0.00%.*较入选 -5.00%/);
 assert.doesNotMatch(JSON.stringify(sheet),/000001|execution|accountReview/);
 const ui=require('../src/core/daily-pick-review').readPickReviewResearch({...cfg,now:after+100});
 assert.equal(ui.rows[0].nextSession.changePct,0);
 const {reviewPathText}=await import('../public/nova/daily-pick-review.mjs');
 assert.match(reviewPathText(ui.rows[0].reviewPaths[0]),/触及两线，日内先后未知/);
 observe(cfg.workspaceRoot,{withdrawn:true},after+200);
 const amended=await runWorkspaceJob({...payload,now:after+200});
 assert.equal(amended.result.counts.unknown,1);assert.match(amended.result.lines[0],/原日线无效或已撤回/);
 assert.doesNotMatch(amended.result.lines[0],/-5.00%/);
});

test('scorecard refuses unsupported conclusions and reports a bounded overflow honestly',t=>{
 const cfg=setup(t),{readCloseScorecard,appendScorecard}=require('../src/core/pick-close-scorecard');
 const read=(closeDay=target,now=after)=>readCloseScorecard({...cfg,closeDay,now});
 assert.match(read().summary,/缺少冻结/);
 freezeBoard(cfg.root,board(),{now:at,authorize});
 assert.match(read('2026-11-22').summary,/日历/);
 assert.match(read(target,after-4000000).summary,/尚未收盘/);
 observe(cfg.workspaceRoot,{close:9.5});
 const sheet=read();
 assert.match(sheet.lines[0],/昨收缺少原日线.*较入选 -5.00%/);
 assert.equal(sheet.counts.unknown,1);
 const msg=appendScorecard('每日复盘',{...sheet,lines:Array(500).fill(sheet.lines[0])});
 assert.ok(Buffer.byteLength(JSON.stringify(msg))<=18500);
 assert.match(msg,/另 \d+ 只请在选股复盘按 2026-11-20 查看/);
});

test('long market summaries cannot silently discard yesterday\'s selected stocks',()=>{
 const {appendScorecard}=require('../src/core/pick-close-scorecard');
 const sheet={day:'2026-11-20',summary:'【入选成绩】2026-11-20 → 2026-11-23',
  lines:['600000 较入选 -5.00%','000001 昨收待核 · 停牌或无成交']};
 const title='═══ 📋 每日复盘 · 涨停形态与归因 ═══';
 const original=title+'\n'+'行情摘要😀\n'.repeat(4000);
 const result=appendScorecard(original,sheet);
 assert.ok(result.startsWith(title+'\n'));
 for(const line of sheet.lines)assert.ok(result.includes(line));
 assert.match(result,/行情摘要.*面板/);
 assert.ok(Buffer.byteLength(JSON.stringify(result))<=18500);
 const many={...sheet,lines:Array.from({length:1000},(_,i)=>i+'号原入选股票😀\\n较入选 -5.00%')};
 const clipped=appendScorecard(original,many),included=many.lines.filter(line=>clipped.includes('\n'+line+'\n')).length;
 assert.ok(included>0&&included<1000);
 assert.ok(clipped.includes('另 '+(1000-included)+' 只'));
 assert.ok(Buffer.byteLength(JSON.stringify(clipped))<=18500);
 assert.equal(appendScorecard('短摘要',sheet),'短摘要\n\n'+sheet.summary+'\n'+sheet.lines.join('\n'));
 assert.equal(appendScorecard(original,null),original);
 assert.match(appendScorecard(original,{summary:'冻结档案读取失败，请重查'}),/冻结档案读取失败/);
});

test('private five-window path rechecks the full archive, orders touches by date, and never counts selection-day extremes',async t=>{
 const cfg=setup(t),pick=board(),end=Date.parse('2026-11-25T16:20:00+08:00');
 freezeBoard(cfg.root,pick,{now:at,authorize});
 const dates=[day,target,'2026-11-24','2026-11-25'];
 const bars=dates.map((date,i)=>({date,open:10,high:[100,11,14,14][i],low:[1,8,10,9][i],close:10,
  knownAt:Date.parse(date+'T16:00:00+08:00'),volume:1000,corporateAction:false,corporateActionKnownAt:end-5000}));
 const save=(list,now)=>appendEvent(cfg.workspaceRoot,'analysis',{asOf:now-2000,symbol:'600000',provider:'tencent',
  observationHash:'c'.repeat(64),priceBasis:'unadjusted',bars:list},{requestId:'path_'+now,now});
 const read=async now=>{
  const out=await require('../src/server/research-workspace-job').runWorkspaceJob({root:cfg.root,workspaceRoot:cfg.workspaceRoot,day,action:'daily-pick-read',now});
  assert.equal(out.ok,true,out.error);return out.result.rows[0];
 };
 save(bars,end);
 const persisted=dailyReview({...cfg,now:end+100,save:true});
 assert.equal(persisted.rows[0].windows[1].path,undefined);
 const row=await read(end+100),[one,three,five]=row.reviewPaths;
 assert.equal(one.firstStop,target);assert.equal(one.firstTarget,null);
 assert.equal(three.status,'observed');assert.equal(three.start,target);assert.equal(three.target,dates[3]);
 assert.equal(three.high,14);assert.equal(three.highDay,dates[2]);assert.equal(three.low,8);assert.equal(three.lowDay,target);
 assert.equal(three.firstTarget,dates[2]);assert.equal(three.firstStop,target);
 assert.ok(Math.abs(three.mfePct-40)<1e-8&&Math.abs(three.maePct+20)<1e-8);
 assert.equal(three.archiveHash,row.windows[1].archiveHash);
 const {reviewPathText}=await import('../public/nova/daily-pick-review.mjs');
 assert.match(reviewPathText(three),/最高 14.*最低 8.*先触及止损.*触及目标/);
 assert.match(reviewPathText(five),/待收盘/);
 assert.equal(five.status,'pending-close');assert.equal(five.high,undefined);
 assert.equal((await read(end-1)).reviewPaths[1].high,undefined);
 save(bars.map((b,i)=>i===2?{...b,high:13}:b),end+5000);
 const later=await read(end+5001);
 assert.equal(later.reviewPaths[1].status,'conflict');assert.equal(later.reviewPaths[1].mfePct,undefined);
 assert.equal(later.windows[1].archiveHash,three.archiveHash);
 assert.equal(later.reviewPaths[0].status,'observed');
 const {selectedCardRows,matchingRevision}=await import('../public/nova/daily-pick-review.mjs');
 const card=(item,requested=day)=>selectedCardRows({status:'selected',day,counts:{selected:1},rows:[item]},requested);
 const visible=card(row)[0];
 assert.deepEqual(visible.windows.map(w=>w.value),[0,0,null,null,null]);
 assert.equal(visible.price,10);
 assert.equal(card(later)[0].windows[1].status,'conflict');
 assert.equal(card(later)[0].windows[1].value,null);
 assert.equal(card(row,target),null);
 assert.equal(card({...row,freezeHash:'b'.repeat(64)}),null);
 assert.equal(card({...row,price:null})[0].windows[0].value,null);
 assert.equal(card({...row,price:11})[0].windows[0].value,null);
 assert.equal(card({...row,windows:row.windows.slice(1)})[0].windows[0].status,'source-unavailable');
 assert.equal(card({...row,windows:[...row.windows,row.windows[0]]})[0].windows[0].status,'conflict');
 assert.equal(card({...row,windows:row.windows.slice().reverse()})[0].windows[0].value,0);
 const revision={...row,status:'observed',day,revision:row.freezeHash};
 assert.equal(matchingRevision(revision,day,row,row.freezeHash),true);
 for(const patch of [{role:'blocked'},{day:target},{code:'000001'},{price:null}])
  assert.equal(matchingRevision({...revision,...patch},day,row,row.freezeHash),false);
 const {reviewWindowText}=await import('../public/nova/daily-pick-review.mjs');
 assert.match(reviewWindowText(row,row.windows[1]),/^T\+3 2026-11-25 · 已回验 .* 收 10/);
 assert.match(reviewWindowText(later,later.windows[1]),/^T\+3 2026-11-25 · 多个原始版本冲突$/);
 assert.match(reviewWindowText(later,later.windows[0]),/^T\+1 2026-11-23 · 已回验/);
 assert.match(reviewWindowText(later,later.windows[2]),/^T\+5 .*待收盘/);
 assert.match(reviewWindowText({...later,reviewPaths:undefined},later.windows[1]),/已回验/);
 const controls={...later,role:'contrast'};
 assert.match(reviewWindowText(controls,controls.windows[1]),/已回验/);

});
test('full sessions with no favorable move, invalid levels and overlapping thresholds are distinguished',t=>{
 const cfg=setup(t),b=board();
 freezeBoard(cfg.root,b,{now:at,authorize});
 const {readPickReviewResearch}=require('../src/core/daily-pick-review');
 observe(cfg.workspaceRoot,{high:9.9,low:9,close:9.5});
 const view=readPickReviewResearch({...cfg,now:after});
 assert.equal(view.rows[0].reviewPaths[0].mfePct,0);
 const other=setup(t);
 b.cards[0].plan.stop=null;
 freezeBoard(other.root,b,{now:at,authorize});observe(other.workspaceRoot,{});
 const path=readPickReviewResearch({...other,now:after}).rows[0].reviewPaths[0];
 assert.equal(path.levelsVerified,false);assert.equal(path.firstTarget,undefined);assert.equal(path.firstStop,undefined);
});
test('the private closing message reuses only a matching local index before outcome persistence',async t=>{
 const cfg=setup(t),b=board();
 b.reviewIndices=[{code:'1.000001',price:3000,source:'tencent-index',quoteAt:at-500,receivedAt:at-200}];
 freezeBoard(cfg.root,b,{now:at,authorize});observe(cfg.workspaceRoot,{});
 const series={code:'1.000001',knownAt:after,day:target,source:'已入库指数日线',bars:[[target,3030]]};
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const body=src.slice(src.indexOf('async function readReviewScorecard('),src.indexOf('function buildReviewMessage('));
 const run=async items=>{
  const read=require('node:vm').runInNewContext(body+'\nreadReviewScorecard',{
   dailyPickOptions:()=>({root:cfg.root,workspaceRoot:cfg.workspaceRoot}),
   marketRecovery:()=>({display:()=>({indexSeries:items})}),Date:{now:()=>after+100},
   require:require('node:module').createRequire(require.resolve('../server.js'))});
  const reply=await read(target);assert.equal(reply.ok,true,reply.error);return reply.result.lines[0];
 };
 assert.match(await run([series]),/同期指数 \+1.00% · 较指数 -6.00 个百分点/);
 for(const bad of [{day:'2026-11-24'},{knownAt:after+200},{code:'0.399001'},{bars:[[target,3030],[target,3050]]}]){
  const line=await run([{...series,...bad}]);
  assert.match(line,/同期指数待核/);assert.doesNotMatch(line,/较指数/);
 }
});

test('T+1 full detail drops withdrawn outcomes immediately without rewriting saved history or requiring yesterday’s close',async t=>{
 const cfg=setup(t);
 freezeBoard(cfg.root,board(),{now:at,authorize});
 observe(cfg.workspaceRoot,{close:10.5});
 const saved=dailyReview({...cfg,now:after+100,save:true});
 const {runWorkspaceJob}=require('../src/server/research-workspace-job');
 const {frozenReviewCounts,filterFrozenReviewRows}=await import('../public/nova/daily-pick-review.mjs');
 const read=async now=>{
  const r=await runWorkspaceJob({action:'daily-pick-read',day,now,root:cfg.root,workspaceRoot:cfg.workspaceRoot});
  assert.equal(r.ok,true,r.error);return r.result;
 };
 const before=await read(after+150);
 assert.equal(before.rows[0].nextSession.status,'missing-bar'); // Yesterday’s close is not an entry price.
 assert.equal(frozenReviewCounts(before).up,1);
 observe(cfg.workspaceRoot,{close:10.5,withdrawn:true},after+200);
 const view=await read(after+250);
 assert.equal(view.rows[0].reviewPaths[0].status,'invalid-bar');
 assert.deepEqual(frozenReviewCounts(view),{selected:1,observed:0,up:0,down:0,flat:0,unknown:1,pending:0});
 assert.equal(filterFrozenReviewRows(view.rows,{role:'selected',state:'observed'}).length,0);
 assert.equal(filterFrozenReviewRows(view.rows,{role:'selected',state:'unknown'}).length,1);
 assert.equal(frozenReviewCounts(await read(after+150)).up,1);
 assert.equal(view.reviewHash,saved.reviewHash);
 assert.equal(view.rows[0].windows[0].status,'observed');assert.equal(view.counts.up,1);
 assert.equal(view.reviewHistory.total,1);
});

test('DTL control projection and diagnostics history enter readPickReviewResearch read-only',t=>{
 const cfg=setup(t),b=board();
 const ctrl=(code,role,reason,extra={})=>({code,role,reason,score:70,price:10,priceBasis:'unadjusted',
  quoteAt:at-300,receivedAt:at-100,source:'tencent',...extra});
 b.reviewControls=[
  ctrl('000001','near','通过个股筛选，排名未进入前三'),
  ctrl('000002','blocked','当前已封板，原模拟盘不能成交',{exclusionKind:'sealed-limit'}),
  ctrl('000003','blocked','某新门禁',{exclusionKind:'new-gate-x'}),
  ctrl('000004','blocked','原模拟盘已持有该股'),
 ];
 freezeBoard(cfg.root,b,{now:at,authorize});
 observe(cfg.workspaceRoot,{});
 for(const [code,close] of [['000001',11],['000002',9],['000003',9],['000004',9]])
  appendEvent(cfg.workspaceRoot,'analysis',{asOf:after-2000,symbol:code,provider:'tencent',
   observationHash:'e'.repeat(64),priceBasis:'unadjusted',
   bars:[{date:target,open:10,high:Math.max(10,close),low:Math.min(10,close),close,volume:9000,
    knownAt:after-3000,corporateAction:false,corporateActionKnownAt:after-4000}]},
   {requestId:'ctrl_'+code,now:after});
 const {readPickReviewResearch}=require('../src/core/daily-pick-review');
 // 原流程先由调度 save 落 outcomes 回执，对照行窗口才可读回分类
 const formal=dailyReview({...cfg,now:after+100,save:true});
 const view=readPickReviewResearch({...cfg,now:after+100,caseContractThresholds:{successPct:0,missedPct:5}});
 // 正式复盘口径不变：counts 仍只计入选，投影不写回
 assert.deepEqual(view.counts,formal.counts);
 assert.equal(view.counts.selected,1);
 const p=view.controlCaseProjection;
 assert.equal(p.readOnly,true);assert.equal(p.formalReviewUnchanged,true);
 assert.deepEqual(p.roleCounts,{near:1,contrast:0,blocked:3});
 const byCode=Object.fromEntries(p.cases.map(c=>[c.code,c]));
 assert.equal(byCode['000001'].type,'missed');
 assert.equal(byCode['000002'].type,'correct-rejection');
 assert.equal(byCode['000002'].exclusionKind,'sealed-limit');
 assert.equal(byCode['000003'].type,'unknown');
 assert.equal(byCode['000003'].reason,'exclusion-kind-unknown');
 assert.equal(byCode['000003'].learningEligible,false);
 // 真实生产者自由文本行：不猜 kind，unknown 且来源披露
 assert.equal(byCode['000004'].type,'unknown');
 assert.equal(byCode['000004'].exclusionKindStatus,'missing');
 assert.equal(byCode['000004'].originalReason,'原模拟盘已持有该股');
 assert.equal(p.learningEligibleCount,2);
 // DTL case-feature + degradation consumers in the original review entry.
 assert.equal(view.caseFeatureEvidence.denominator,5);
 assert.equal(view.caseFeatureEvidence.reconciled,true);
 assert.equal(view.strategyDegradationEvidence.status,'unknown');
 assert.ok(view.researchNextActions.length>=1);
 // 未声明阈值时投影全部 unknown，正式口径仍不变
 const bare=readPickReviewResearch({...cfg,now:after+100});
 assert.equal(bare.controlCaseProjection.counts.unknown,4);
 assert.equal(bare.controlCaseProjection.learningEligibleCount,0);
 assert.deepEqual(bare.counts,formal.counts);
 // 跨日聚合随原入口返回，警告带稳定类型码
 const h=view.diagnosticsHistory;
 assert.equal(h.readOnly,true);assert.ok(h.inputDays>=1);
 for(const w of view.diagnostics.warnings)assert.ok(typeof w.code==='string'&&w.code.length>0);
 assert.ok(Array.isArray(h.byWarningCode)&&Array.isArray(h.byFailureKind));
 // 完整调用链实际消费：投影案例经草案准入重分类，合格者入草案、
 // unknown/自由文本行拒绝，错误标签不进学习
 const {buildHypothesisDraft}=require('../src/core/review-case-contract');
 const draft={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:3}};
 assert.equal(buildHypothesisDraft(byCode['000001'],draft).status,'pending-owner-ruling');
 assert.equal(buildHypothesisDraft(byCode['000002'],draft).status,'pending-owner-ruling');
 assert.equal(buildHypothesisDraft(byCode['000003'],draft).status,'rejected');
 assert.equal(buildHypothesisDraft(byCode['000004'],draft).status,'rejected');
 assert.equal(buildHypothesisDraft({...byCode['000001'],type:'correct-rejection'},draft).reason,
  'case-reclassification-mismatch');
 assert.equal(buildHypothesisDraft(byCode['000001'],{...draft,budget:{maxTrials:21}}).reason,
  'trial-budget-exceeds-cap');
});

test('changed coverage evidence is frozen once through both scheduler and journal while reads stay idle',async t=>{
 const cfg=setup(t),b=board();
 b.cards=[];b.scan.status='incomplete';b.reasons=['原市场依据不足'];
 const {createDailyPickRuntime}=require('../src/server/daily-pick-runtime');
 let tickAt=at,calls=0;
 const runtime=createDailyPickRuntime({enabled:()=>true,now:()=>tickAt,session:()=>({openDay:true,minute:610}),
  decision:()=>b,options:()=>({}),job:async()=>{
   calls++;freezeBoard(cfg.root,b,{now:tickAt,authorize});return {ok:true};
  }});
 const tick=async()=>{b.calculatedAt=tickAt;await runtime.tick();tickAt+=500;};
 await tick();await tick();assert.equal(calls,1);
 b.reasons=['候选尚未发布'];await tick();await tick();
 b.blockedCounts={weather:2};await tick();
 b.weather.missing=['breadth'];await tick();await tick();
 assert.equal(calls,4);
 const review=dailyReview({...cfg,now:tickAt});
 assert.equal(review.status,'coverage-incomplete');
 assert.equal(review.freezeCount,4);
 assert.deepEqual(review.coverageGap.reasons,b.reasons);
 assert.equal(review.coverageGap.freezeHash,review.lastFreezeHash);
 const {coverageGapText}=await import('../public/nova/daily-pick-review.mjs');
 assert.deepEqual(coverageGapText({...review,asOf:at}),[]);
 assert.deepEqual(coverageGapText({...review,asOf:tickAt}).slice(1),b.reasons);
});

test('C23 and C37 share original central rows, hide subsequently withdrawn prices and never rewrite the receipt',async t=>{
 const cfg=setup(t),code='600000',date=day,pick='/api/decision-center/pick-review';
 const {runWorkspaceJob}=require('../src/server/research-workspace-job');
 const {radarCardCheck}=await import('../public/nova/radar-card-check.mjs');
 const {reviewCardFacts}=await import('../public/nova/review-card-facts.mjs');
 const {hash}=freezeBoard(cfg.root,board(),{now:at,authorize});
 observe(cfg.workspaceRoot,{close:10.5});
 const saved=dailyReview({...cfg,now:after+100,save:true});
 async function check(now){
  const reply=await runWorkspaceJob({action:'daily-pick-read',day,now,root:cfg.root,workspaceRoot:cfg.workspaceRoot,centralOnly:true});
  assert.equal(reply.ok,true,reply.error);
  const raw={[pick]:reply},options={code,date};
  const facts=radarCardCheck('C37',raw,options);
  assert.deepEqual(reviewCardFacts('C23',raw,raw,options),facts);
  // A fully closed final batch can include rejected and pending decisions.
  // Neither count denotes a failed HTTP request or a pending T+1 review.
  const decisionEntries=[
   {code,status:'selected',qualified:true,decisionId:reply.result.rows[0].decisionId,identityStatus:'stable'},
   {code:'600001',status:'rejected',qualified:true,decisionId:'b'.repeat(64),identityStatus:'stable',
    exclusionKind:'held-position',frozenWeather:{day,status:'green',canConsider:true,missing:[]}},
   {code:'600002',status:'pending',qualified:false,decisionId:null,identityStatus:'insufficient-evidence'}
  ];
  const {validateDecisionLedger}=require('../src/core/decision-ledger');
  const decisionLedger=validateDecisionLedger({decisionEntries,scan:{examined:3,selected:1,unassessed:1,
   qualified:2,blockedBeforeRanking:1},blockedKindCounts:{'held-position':1},reviewControls:[]});
  assert.equal(decisionLedger.status,'ready');
  const full={...reply.result,decisionLedger,decisionEntries};
  const checkCard=result=>radarCardCheck('C37',{[pick]:{ok:true,result}},options);
  assert.deepEqual(checkCard(full),facts);
  for(const invalid of [{...full,rejected:true},{...full,decisionLedger:{...decisionLedger,rejected:2}},
    {...full,decisionLedger:{...decisionLedger,locked:true}},
    {...full,decisionEntries:decisionEntries.map(row=>({...row,denied:true}))}]){
   assert.match(checkCard(invalid).join(' '),/暂无法核对/);
  }
  assert.equal(reply.result.reviewHash,saved.reviewHash);
  return facts.join(' ');
 }
 const before=await check(after+150);
 assert.match(before,/600000.*原参考价 10\.00 元/);
 assert.ok(before.includes(hash));
 assert.match(before,/T\+1 2026-11-23 相对冻结价 5\.00%.*T\+3 .*T\+5 .*T\+10 .*T\+20 /);
 observe(cfg.workspaceRoot,{close:10.5,withdrawn:true},after+200);
 const withdrawn=await check(after+250);
 assert.doesNotMatch(withdrawn,/5\.00%|已回验 1 只/);
 assert.match(withdrawn,/已回验 0 只.*未知 1 只.*T\+1 2026-11-23 原始日线证据无效/);
 assert.equal(await check(after+150),before);
});

test('selected distributions retain flat prices and separate immature and disputed rows',async()=>{
 const {selectedDistributions}=await import('../public/nova/daily-pick-review.mjs');
 const rows=[-4,0,2,10,null,9,7].map((value,i)=>({windows:[{days:1,value,
  status:i===6?'conflict':i===5?'pending-close':'observed'}]}));
 const [one,three]=selectedDistributions(rows);
 assert.deepEqual(one,{days:1,total:7,mature:4,up:2,upPct:50,pending:1,unknown:2,quartiles:[-1,1,4]});
 assert.equal(three.unknown,7);
 assert.equal(three.upPct,null);
 assert.equal(three.quartiles,null);
});

test('C23 and C37 retain an unknown default day without accepting it for a dated request',async()=>{
 const {selectedCardRows,reviewIdentityLines}=await import('../public/nova/daily-pick-review.mjs');
 const absent={day:null,status:'calendar-unknown',rows:[],counts:null};
 assert.deepEqual(selectedCardRows(absent),[]);
 assert.equal(selectedCardRows(absent,'2026-12-21'),null);
 assert.equal(selectedCardRows({...absent,rows:[{}]}),null);
 assert.deepEqual(reviewIdentityLines(absent),['复盘日 未知','冻结状态 calendar-unknown','查阅截至 待核对']);
 for(const asOf of [0,Date.now()+60000,'123'])
  assert.equal(reviewIdentityLines({...absent,asOf})[2],'查阅截至 待核对');
});

test('WB-20261224-64 adverse opening auction provenance cannot become an observed Tuesday fact',()=>{
 const {expectationGapReplay}=require('../src/core/expectation-gap-replay');
 const {marketEvidenceAdverse}=require('../src/core/market-evidence-quality');
 const tuesday='2026-11-24',cut=Date.parse(tuesday+'T09:30:00+08:00');
 const print={code:'600000',day:tuesday,source:'腾讯逐笔成交与当日分时',
  quoteAt:cut-300000,knownAt:cut-200,price:9,openPct:-7,lots:100,amountYuan:100000};
 const pick={code:'600000',source:'tencent'};
 const read=rows=>expectationGapReplay(pick,day,[target,tuesday],[],cut+1000,{rows,fingerprint:'a'.repeat(64)});
 const clean=read([print]).stages[2];
 assert.equal(marketEvidenceAdverse(print),false);
 assert.equal(clean.label,'周二开盘');assert.equal(clean.status,'observed');
 assert.equal(clean.facts.length,1);assert.equal(clean.facts[0].openingGapPct,-7);
 assert.equal(clean.facts[0].archive,'a'.repeat(64));
 // 原有三个已挡标记与干净行的行为不变
 for(const patch of [{retracted:true},{sourceConflict:true},{simulated:true}]){
  const stage=read([{...print,...patch}]).stages[2];
  assert.equal(stage.status,'unavailable-at-cutoff',JSON.stringify(patch));
  assert.deepEqual(stage.facts,[],JSON.stringify(patch));
  assert.equal(stage.missing,'缺少当时已收到的唯一原始开盘撮合回执');
 }
 for(const patch of [{withdrawn:true},{evidenceStatus:'conflict'},{revoked:true},{expired:true},
  {quoteRetractedAt:cut-1},{quoteWithdrawnAt:cut-1},{quoteStatus:'revoked'},
  {superseded:true},{invalidatedAt:cut-1},{sourceConflict:'true'},{evidenceStatus:'expired'}]){
  const tag=JSON.stringify(patch),row={...print,...patch};
  assert.equal(marketEvidenceAdverse(row),true,tag);
  const replay=read([row]),stage=replay.stages[2];
  assert.equal(stage.label,'周二开盘');
  assert.notEqual(stage.status,'observed',tag);
  assert.equal(stage.status,'unavailable-at-cutoff',tag);
  assert.deepEqual(stage.facts,[],tag);
  assert.equal(stage.missing,'缺少当时已收到的唯一原始开盘撮合回执',tag);
  assert.equal(replay.stages[3].status,'pending',tag);
 }
 // 不利行不牵连同一档案内的干净唯一原始回执
 const mixed=read([{...print,withdrawn:true},print]).stages[2];
 assert.equal(mixed.status,'observed');assert.equal(mixed.facts.length,1);
 assert.equal(mixed.facts[0].openingGapPct,-7);
});
