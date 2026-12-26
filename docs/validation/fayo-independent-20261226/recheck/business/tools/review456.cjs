'use strict';
// Historical reconstruction only. Audit every original WB129 research identifier separately,
// instead of projecting a single per-day sample onto all 24 securities.
const assert=require('assert/strict'),path=require('path'),fs=require('fs'),crypto=require('crypto');
const req=require('module').createRequire(path.resolve('server.js'));
const L=req('./src/core/wb129-learning-ledger.cjs');
const read=f=>fs.readFileSync(path.resolve('..',f)),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const file='docs/validation/fayo-wb122-real-market-input-20261225.json',raw=read(file),x=JSON.parse(raw);
const hist='docs/validation/fayo-unified-20261226/proof/forward-60/historical/replay.json',proof=JSON.parse(read(hist));
const ctx=L.loadContext('..'),q=L.frozenSignalQueue(ctx),horizons=[1,3,5,10,20],days=x.tradeDates.slice(x.splitDay);
assert.deepEqual(ctx.days,days);assert.deepEqual(L.REVIEW_HORIZONS,horizons);
const calendar=[2026,2027].flatMap(y=>req('./config/research-calendar-'+y+'.json').sessions.filter(r=>r.open&&r.date>=days[0]).map(r=>r.date));
assert.deepEqual(calendar.slice(0,days.length),days);
assert.equal(q.signals.length,456);assert.equal(new Set(q.signals.map(s=>s.signalId)).size,q.signals.length);
const prior=new Map(proof.rows.map(row=>[row.signalId,row]));assert.equal(prior.size,q.signals.length);
const barByCode=new Map(x.stocks.map(stock=>[stock.symbol,new Map(stock.bars.map(b=>[b.date,b]))]));
const forward=L.forwardForDay(ctx,q,days.at(-1));const maps=new Map(forward.records.map(row=>[row.signalId,row]));
const output={sha:process.env.AUDIT_SHA,node:process.version,source:file,inputSHA256:sha(raw),peer:hist,peerSHA256:sha(read(hist)),
 scope:'109-session historical reconstruction. IDs belong to the WB129 offline research queue, not original live central selections or original Radar IDs. No price is promoted to execution, return attribution, training eligibility or forward performance.',
 n:q.signals.length,days:days.length,first:days[0],last:days.at(-1),horizons,forward:forward.records[0].windows.map(w=>w.tradingDays),summary:{}};
const records=[],counts=()=>({due:0,notDue:0,fromBarClockOnly:0,missingIndependentReceipt:0,missingCorporateProof:0,reviewStatus:{},decisionStatuses:{},sameForwardDateAndGross:0});
const stats=new Map(horizons.map(h=>[h,counts()]));
const future=new Set(),targetByH=new Map(horizons.map(h=>[h,[]]));
for(const s of q.signals){
 const peer=prior.get(s.signalId),f=maps.get(s.signalId);assert.ok(peer&&f);
 assert.equal(s.signalDate,peer.signalDate);assert.equal(s.signalDate,f.signalDate);
 assert.equal(s.symbol,peer.symbol);assert.equal(s.symbol,f.symbol);assert.equal(s.baselineClose,peer.baselineClose);
 const i=calendar.indexOf(s.signalDate);assert.ok(i>=0);const bars=barByCode.get(s.symbol),base=bars.get(s.signalDate);
 assert.equal(base.close,s.baselineClose);
 for(const h of horizons){
  const stat=stats.get(h),target=calendar[i+h];assert.ok(target);
  const row={id:s.signalId,date:s.signalDate,symbol:s.symbol,h,target};
  if(target>days.at(-1)){stat.notDue++;future.add(s.signalId);row.status='not-yet-at-sample-end';records.push(row);continue;}
  stat.due++;targetByH.get(h).push(target);
  const series=calendar.slice(i+1,i+h+1).map(d=>bars.get(d));assert.equal(series.length,h);
  assert.ok(series.every(b=>b?.closed===true&&b.volume>0&&b.priceBasis==='unadjusted'));
  if(series.every(b=>b.knownAt===b.observedAt&&b.knownAt===b.date+'T15:00:00+08:00'))stat.fromBarClockOnly++;
  if(series.some(b=>!b.receivedAt&&!b.retrievedAt))stat.missingIndependentReceipt++;
  if(series.some(b=>typeof b.corporateAction!=='boolean'||!b.corporateActionKnownAt))stat.missingCorporateProof++;
  const outcome=L.reviewEngineCheck(ctx,{signals:[s]},target,h);
  assert.equal(outcome.target,target);assert.equal(outcome.changePct,null);
  const gross=(Math.round(100*series.at(-1).close)/Math.round(100*base.close)-1)*100;
  row.status=outcome.status;row.gross=gross;row.attributed=outcome.changePct;
  stat.reviewStatus[row.status]=(stat.reviewStatus[row.status]||0)+1;
  const same=f.windows.find(w=>w.tradingDays===h);
  if(same){
   assert.equal(same.targetDate,target);assert.equal(same.status,'observed');
   assert.ok(Math.abs(gross-same.priceReturnPct)<0.00001);stat.sameForwardDateAndGross++;
   stat.decisionStatuses[same.status]=(stat.decisionStatuses[same.status]||0)+1;
  }
  records.push(row);
 }
}
for(const [h,s] of stats){
 s.uniqueSessionTargets=new Set(targetByH.get(h)).size;
 assert.equal(s.due+s.notDue,q.signals.length);assert.equal(s.reviewStatus['invalid-bar'],s.due);
 output.summary[h]=s;
}
const ledger=L.buildLearningDailyLedger('..'),coverage=[];
assert.equal(ledger.dailyReports.length,days.length);
for(const [i,day] of days.entries()){
 const d=ledger.dailyReports[i];
 for(const h of horizons){
  const group=d.maturityLabels.review[h],fresh=targetByH.get(h).filter(t=>t===day).length,all=targetByH.get(h).filter(t=>t<=day).length;
  assert.equal(group.maturedLabels,all);assert.equal(group.maturedToday,fresh);
  assert.equal(group.legalIndependent,0);assert.equal(group.excluded,all);
  assert.ok(group.sample.every(r=>!r.legal&&!r.independent&&r.target<=day));
  const o=group.originalEngineReceipt;
  assert.equal(o.status,fresh?'invalid-bar':'no-real-frozen-signal-window');
  coverage.push([day,h,all,fresh,o.status,group.legalIndependent]);
 }
}
const totals=ledger.summary;
assert.equal(totals.reviewMaturedLabelsLastDay,records.filter(r=>r.status==='invalid-bar').length);
assert.equal(totals.reviewLegalIndependentLabels,0);assert.equal(totals.approvedPromotions,0);assert.equal(totals.productionWeightsChanged,false);
const keys=new Set(records.map(r=>r.id+'#'+r.h));assert.equal(keys.size,2280);
output.ledger={projections:coverage.length,dayHorizonWithAtLeastOneDue:coverage.filter(r=>r[3]>0).length,perSignalWindows:records.length,
 due:totals.reviewMaturedLabelsLastDay,notDue:records.length-totals.reviewMaturedLabelsLastDay,independent:totals.reviewLegalIndependentLabels,approvals:totals.approvedPromotions,
 weightsChanged:totals.productionWeightsChanged,storedEvidenceScope:'WB129 review label arithmetic only. Daily engine check samples the first member due. Every due identifier is independently re-run in this audit.',
 reviewDigest:sha(JSON.stringify(records)),projectionDigest:sha(JSON.stringify(coverage))};
console.log(JSON.stringify(output,null,2));
