'use strict';
// Two retained journal summaries. Pure calendar and schedule reads. No worker, tick, account, external I/O or publication.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]),product=path.join(root,'V6_BO'),req=require('node:module').createRequire(path.join(product,'server.js'));
const git=(...a)=>cp.execFileSync('git',['-C',root,...a],{encoding:'utf8',maxBuffer:4000000});
const sha=git('rev-parse','HEAD').trim();assert.equal(sha,'649386b78cd12f41f0698da6368d01a2973d6f23');
const H=b=>crypto.createHash('sha256').update(b).digest('hex'),sources={};
const read=n=>{const b=fs.readFileSync(path.join(root,n));sources[n]=H(b);return b.toString('utf8')};
const doc=n=>JSON.parse(read('docs/validation/'+n+'.json'));
const dec22=doc('fayo-1149-pick-journal'),dec25=doc('fayo-1151-browser/10584ca5/pick-review');
const stages=doc('fayo-1149-frozen-stage-route'),roots=doc('fayo-1149-radar-daily-roots'),review=doc('fayo-1149-review-core');
const ev=doc('fayo-1151-browser/review-4d7a387a/ev05/checks').verifiedUI[0];
const {readResearchCalendar}=req('./src/core/research-calendar-source');
const {horizons,rotation,dueReviewDay}=req('./src/core/pick-review-horizons');
const {HORIZONS}=req('./src/core/forward-signal-observer');
for(const file of ['research-calendar-source','pick-review-horizons','daily-pick-review','forward-signal-observer'])read('V6_BO/src/core/'+file+'.js');
for(const file of ['verify-1149-pick-journal.py','verify-1151-pick-review.py'])assert.equal(H(read('V6_BO/scripts/'+file)),dec25.scripts[file]);
const calendars=[2026,2027].map(y=>JSON.parse(read('V6_BO/config/research-calendar-'+y+'.json')));
const asOf='2026-12-27T13:00:00+08:00',now=Date.parse(asOf),late=readResearchCalendar({asOf:now});
assert.equal(late.status,'available');assert.deepEqual(horizons,[1,3,5,10,20]);assert.deepEqual(HORIZONS,[1,5,20,60]);
assert.equal(late.metadata.runtimeEligible,false);
const after=(days,day,n)=>{const index=days.indexOf(day);assert(index!==-1);return days[index+n]??null};
const close=t=>Date.parse(t+'T15:10:00+08:00');
let totals={versions:0,reviewWindows:0,originalTargetDated:0,knownDue:0,knownNotDue:0,calendarUnknownAtFreeze:0,lateResolvedDateOnly:0};
const groups=[];
for(const j of [dec22,dec25]){
 const day=j.day,historic=readResearchCalendar({asOf:close(day)});
 assert.equal(historic.status,'available');assert.equal(historic.tradeDates.length,242);
 assert.equal(j.centralStatus,'coverage-incomplete');
 const count=Object.values(j.producers).reduce((n,x)=>n+x.count,0);
 assert.deepEqual(j.views.map(v=>[v.width,v.versions,v.windows]),[[1440,count,count*5],[390,count,count*5]]);
 assert.deepEqual(j.windows.map(v=>v.days),horizons);
 const rows=j.windows.map(w=>{
  const date=after(historic.tradeDates,day,w.days),target=after(late.tradeDates,day,w.days);
  assert.equal(w.target,date);assert.equal(w.dueAt,date?close(date):null);assert.equal(w.signals,count);
  assert.equal(w.registeredStatus,date?'registered':'calendar-unknown');
  assert.ok(target);if(date)assert.equal(date,target);
  const run=dueReviewDay([day],late.tradeDates,{through:target,prioritySlot:rotation.indexOf(w.days)});
  assert.equal(run.day,day);assert.equal(run.backlog,false);
  totals.reviewWindows+=count;
  if(date){totals.originalTargetDated+=count;totals[w.dueAt<=now?'knownDue':'knownNotDue']+=count}
  else{totals.calendarUnknownAtFreeze+=count;totals.lateResolvedDateOnly+=count;assert.ok(close(target)>now)}
  return {h:w.days,signals:count,original:date,registeredStatus:w.registeredStatus,originalDue:w.dueAt?new Date(w.dueAt).toISOString():null,
          asOfResearchDate:target,scheduledByDateAtTarget:run.day,dateReached:close(target)<=now};
 });
 groups.push({day,centralFreezes:j.centralFreezes,centralStatus:j.centralStatus,producers:Object.values(j.producers),versions:count,
  duplicateWidthsRemoved:true,calendarAtLocalClose:historic.tradeDates.length,windows:rows});
 totals.versions+=count;
}
assert.deepEqual(totals,{versions:35,reviewWindows:175,originalTargetDated:97,knownDue:54,knownNotDue:43,calendarUnknownAtFreeze:78,lateResolvedDateOnly:78});
const ids25=dec25.views[0].checked;
assert.equal(ids25.length,8);assert.equal(new Set(ids25).size,8);
assert.deepEqual([...ids25].sort(),[...dec25.views[1].checked].sort());
assert.ok(dec25.views.every(v=>v.http===200&&v.dateInvalidated&&v.dayRoundTrip));
const s=stages.selection;
assert(stages.views.every(v=>v.rows.some(r=>r.code==='000837'&&r.stage==='published')));
assert.equal(dec22.producers[stages.freezeHash].producer,'candidate-pool');
assert.ok(review.independentHashes.includes(stages.freezeHash));
assert.equal(s.canTrade,false);assert.equal(s.canNotify,false);
const anchor=roots.views[0].pending;
assert(roots.views.every(v=>v.pending.rootSignalId===anchor.rootSignalId&&v.targetDay===groups[0].windows[0].original));
assert.equal(anchor.code,'000795');
const k={dec22Discovery:anchor.rootSignalId,dec22Candidate:s.signalId,dec25Trigger:ev.triggerSignal,dec25Paired:ev.pairedRecord,
 dec22CandidateFreeze:stages.freezeHash,...Object.fromEntries(ids25.map((id,i)=>['producer'+(i+1),id]))};
assert.equal(new Set(Object.values(k)).size,Object.keys(k).length);
const paths=cp.execFileSync('git',['-C',root,'grep','-l','-F','-f','-','--','docs/validation','V6_BO/docs/validation'],
 {input:Object.values(k).join('\n'),encoding:'utf8'}).trim().split('\n');
const mentions={};
for(const name of paths){const b=read(name);for(const [label,id]of Object.entries(k))if(b.includes(id))(mentions[label]??=[]).push(name)}
for(let i=1;i<=8;i++)assert.deepEqual(mentions['producer'+i],['docs/validation/fayo-1151-browser/10584ca5/pick-review.json']);
const record={sha,asOf,sources,scope:'Independent publication versions, two retained dates. Deduplicated UI widths. A date reaching a target is not a result receipt. No worker was started.',
 calendar2027FirstObserved:calendars[1].firstObservedAt,asOfResearchSessions:late.tradeDates.length,originalCalendarAtCloseVerified:true,
 officialTrackWindows:HORIZONS,reviewWindows:horizons,groups,totals,
 anchors:{dec22Discovery:{code:anchor.code,prefix:anchor.rootSignalId.slice(0,8),target:roots.views[0].targetDay,onlyOriginalFrozenPublicDiscovery:true},
          dec22Candidate:{code:'000837',prefix:s.signalId.slice(0,8),freeze:stages.freezeHash.slice(0,8),producerReviewSourceMatched:true,
            quoteToEvaluationMs:s.evaluatedAt-s.quoteAt,receivedToEvaluationMs:s.evaluatedAt-s.receivedAt,centralSelectionConfirmed:false},
          dec25Independent:{ids:ids25.length,sortedIDsDigest:H(JSON.stringify([...ids25].sort())),triggerOrPairedIDPresent:false,
            exactAcrossWidths:true,firstDue:groups[1].windows[0].original}},
 fullIDMentions:mentions,liveLinkageProven:0,formalDelta:0};
console.log(JSON.stringify(record,null,2));
