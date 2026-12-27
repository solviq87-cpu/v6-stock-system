'use strict';
// Original recovery consumer on retrospective decisions only. Never construct an on-the-day scan receipt.
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const D=process.env.FAYO_PRIVATE,O=__dirname,M=path.resolve(process.argv[2]),req=require('node:module').createRequire(path.resolve('server.js'));
const src='src/core/observed-market-regime.js',R=req('./'+src),hash=b=>crypto.createHash('sha256').update(b).digest('hex'),sha=p=>hash(fs.readFileSync(p));
const load=n=>JSON.parse(z.gunzipSync(fs.readFileSync(path.join(D,n+'.json.gz'))));
const get=n=>JSON.parse(fs.readFileSync(n)),plan=get(path.join(O,'signal-plan.json')),planSha=sha(path.join(O,'signal-plan.json'));
assert.equal(planSha,'6467d9f782c38a67d2608394c87126cd5199d9281fee117172b69790318c2653');
for(const [k,v]of Object.entries(plan.privateInputs))assert.equal(sha(path.join(D,k+'.json.gz')),v);
for(const [k,v]of Object.entries(plan.publicInputs))assert.equal(sha(k.startsWith('market/')?path.join(M,k.slice(7)):k==='recovery-contract'?path.resolve('..',plan.origin):path.join(O,k)),v);
const X=load('warm'),P=load('warm-panel'),C=load('common'),panel=get(path.join(O,'panel-summary.json'));
const registry=req('./src/core/strategy-registry-coverage.js').declaredLeaves();
const csv=p=>fs.readFileSync(p,'utf8').trimEnd().replace(/^\uFEFF/,'').split(/\r?\n/).map(l=>l.split(','));
const [head,...rows]=csv(path.join(O,'common.csv'));
const rules=panel.mapped.six.map(({ref,version},i)=>({i,key:ref,version,source:'shape'}));
for(const [j,d]of rows.entries()){
 assert.equal(d[0],registry[j].declaredKey);if(d[3]!=='common-reference')continue;
 assert.ok(j>=8);rules.push({i:j-8,key:d[0],version:d[2],source:'registry'});
}
assert.equal(rules.length,17);
const day=X.calendar.slice(-30),n=X.codes.length,N=day.length;
assert.equal(day[0],'2026-11-16');assert.equal(n,1167);
const haltFile=path.join(M,'halts.csv'),[hh,...halts]=csv(haltFile),suspensions=new Set();
for(const x of halts)for(const d of day)if(d>=x[hh.indexOf('firstInWindow')]&&d<=x[hh.indexOf('lastInWindow')])suspensions.add(x[0]+'|'+d);
const observed=max=>new Date(max+8*3600000).toISOString().slice(0,10);
const cutoff=Math.max(...X.sources.map(r=>Date.parse(r.knownAt))),asOf=observed(cutoff);assert.ok(asOf>day.at(-1));
const points=[],all=[],bydate=[],caseDigest=[],brief=[],controls=[],stateSummary={};
const id=(u,j)=>u*60+30+j;
function state(rule,variant,u,j){
 const k=id(u,j),r=P.rows[k],symbol=X.codes[u],date=day[j];assert.ok(r.code===symbol&&r.day===date);
 const t=rule.source==='registry'?C.statuses[k][rule.i]:(variant==='isolated'?r.after.six:r.six)[rule.i];
 const halted=suspensions.has(symbol+'|'+date);if(halted){assert.equal(t,'?');return 'halt'}
 if(t==='p')return 'pass';
 if(t==='f')return 'miss';
 assert.equal(t,'?');
 if(!r.fail)return 'short';
 if(r.fail==='suspended_or_no_amount')return 'noTradeValue';
 if(r.fail==='absent')return 'absent';
 return 'excluded';
}
const outputCsv=(file,rows)=>{
 const keys=Object.keys(rows[0]),text=[keys.join(','),...rows.map(r=>keys.map(k=>r[k]??'').join(','))].join('\n')+'\n';
 assert.ok(rows.every(r=>Object.keys(r).join('')===keys.join('')&&!Object.values(r).some(v=>String(v).includes(','))));
 const f=path.join(O,file);fs.writeFileSync(f,text);return sha(f);
};
function projected(series,key,version,dates,a,b,closure){
 const facts=dates.slice(a,b+1).map((date,i)=>({date,knownAt:asOf,value:series[a+i],scope:key,unit:'count',source:'independent-offline-szse-1815',version,receiptHash:closure}));
 const data={tradeDates:dates.slice(0,b+1),troughDate:dates[a],dimensions:{strategySignals:facts},thresholds:{strategySignals:{value:1,direction:'at-or-above'}},asOf};
 const run=x=>R.projectRecoveryOrder(x).dimensions.strategySignals;
 const original=run(data);
 assert.ok(original.seriesFingerprint);
 let hit=-1;
 for(let j=a+1;j<b;j++)if(series[j]>=1&&series[j+1]>=1){hit=j;break}
 assert.equal(original.recoveredDate,hit<0?null:dates[hit]);
 assert.equal(original.status,hit<0?(series[b]>=1?'crossing-unconfirmed':'not-recovered-in-window'):'recovered-observed');
 if(!controls.length&&b-a>=4&&hit>0){
  for(const [tag,change]of [['missing',r=>r.splice(1,1)],['duplicate',r=>r.push(r[1])],['early',r=>r[1].knownAt=r[0].date]]){
   const q=structuredClone(data);change(q.dimensions.strategySignals);
   const check=run(q);assert.equal(check.status,'unknown');controls.push({tag,reason:check.reason});
  }
 }
 return {hit,status:original.status};
}
let tested=0;
for(const rule of rules)for(const variant of rule.source==='shape'?['original','isolated']:['original']){
 const code=rule.key,version=rule.version+'|'+variant;
 const events=Array.from({length:n},(_,u)=>day.map((_,j)=>state(rule,variant,u,j)));
 const closure=hash(JSON.stringify({planSha,code,version,events}));
 for(let j=0;j<N;j++){
  const counts={pass:0,miss:0,halt:0,noTradeValue:0,excluded:0,short:0,absent:0};
  for(const e of events)counts[e[j]]++;
  assert.equal(Object.values(counts).reduce((a,b)=>a+b,0),n);
  points.push({day:day[j],key:code,variant,expected:n,evaluated:counts.pass+counts.miss,...counts});
 }
 for(const anchor of ['2026-11-20','2026-12-04'])for(const end of ['2026-12-07','2026-12-25']){
  const a=day.indexOf(anchor),b=day.indexOf(end),eligible=new Array(N).fill(0),tallies=new Map();
  const summary={key:code,variant,anchor,end,sessions:b-a+1,universe:n,incomplete:0,complete:0,noPrior:0,positiveAtAnchor:0,dipped:0,reappeared:0,unconfirmed:0,notRecovered:0,firstConfirmedPair:null,lastConfirmedPair:null,aggregateAnchorHits:0,aggregateStatus:null,aggregateFirst:null};
  assert.ok(a>=4&&b>a);
  for(const [u,e]of events.entries()){
   const seen=e.map(s=>s==='pass'?1:s==='miss'?0:null),window=seen.slice(a-4,b+1);
   if(window.includes(null)){summary.incomplete++;continue}
   summary.complete++;
   for(let j=a-4;j<=b;j++)eligible[j]+=seen[j];
   if(!seen.slice(a-4,a).some(Boolean)){summary.noPrior++;continue}
   if(seen[a]){summary.positiveAtAnchor++;continue}
   summary.dipped++;
   const {hit,status}=projected(seen,code+'|'+X.codes[u],version,day,a,b,closure);
   tested++;
   caseDigest.push([code,variant,anchor,end,X.codes[u],status,hit<0?null:day[hit]]);
   if(hit>=0){
    summary.reappeared++;
    tallies.set(hit,(tallies.get(hit)??0)+1);
   }else if(status==='crossing-unconfirmed')summary.unconfirmed++;
   else summary.notRecovered++;
  }
  assert.equal(summary.complete+summary.incomplete,n);
  assert.equal(summary.noPrior+summary.positiveAtAnchor+summary.dipped,summary.complete);
  assert.equal(summary.reappeared+summary.unconfirmed+summary.notRecovered,summary.dipped);
  const hits=[...tallies.keys()].sort((x,y)=>x-y);
  if(hits.length){
   summary.firstConfirmedPair=day[hits[0]+1];summary.lastConfirmedPair=day[hits.at(-1)+1];
  }
  for(const j of hits)bydate.push({key:code,variant,anchor,end,first:day[j],confirmedBy:day[j+1],n:tallies.get(j)});
  summary.aggregateAnchorHits=eligible[a];
  if(!summary.complete)summary.aggregateStatus='no-complete-universe';
  else if(!eligible.slice(a-4,a).some(Boolean))summary.aggregateStatus='no-prior-signal';
  else if(eligible[a]>0)summary.aggregateStatus='never-zero-at-anchor';
  else {
   const r=projected(eligible,code+'|complete-universe',version,day,a,b,closure);
   summary.aggregateStatus=r.status;summary.aggregateFirst=r.hit<0?null:day[r.hit];
  }
  all.push(summary);
 }
}
const sha256=Object.fromEntries([['signal-by-date.csv',points],['signal-recovery.csv',all],['signal-confirmations.csv',bydate]].map(([f,x])=>[f,outputCsv(f,x)]));
const perRule=path.join(D,'signal-witnesses.json.gz');fs.writeFileSync(perRule,z.gzipSync(JSON.stringify(caseDigest)));
for(const anchor of ['2026-11-20','2026-12-04'])for(const end of ['2026-12-07','2026-12-25']){
 const group=all.filter(r=>r.variant==='original'&&r.anchor===anchor&&r.end===end),sum=k=>group.reduce((s,r)=>s+r[k],0);
 const detail=caseDigest.filter(d=>d[1]==='original'&&d[2]===anchor&&d[3]===end);
 const changes=group.filter(x=>{const g=all.find(r=>r.variant==='isolated'&&x.key===r.key&&r.anchor===anchor&&r.end===end);return g&&(x.dipped!==g.dipped||x.reappeared!==g.reappeared)});
 const earliest=detail.filter(d=>d.at(-1)).map(d=>d.at(-1)).sort()[0],s=detail.filter(d=>d.at(-1)===earliest);
 brief.push({anchor,end,uniqueDipped:new Set(detail.map(t=>t[4])).size,uniqueReappeared:new Set(detail.filter(t=>t.at(-1)).map(t=>t[4])).size,dipped:sum('dipped'),reappeared:sum('reappeared'),unconfirmed:sum('unconfirmed'),notRecovered:sum('notRecovered'),aggregateZero:group.filter(x=>x.aggregateAnchorHits===0).map(x=>[x.key,x.aggregateStatus,x.aggregateFirst]),earliest:earliest??null,early:earliest?s.length:0,affectedRuleCounts:changes.map(t=>t.key)});
}
const result={planSha,asOf,originalConsumer:sha(src),latestClock:cutoff,halts:sha(haltFile),sha256,checks:tested,controls,privateWitnesses:sha(perRule),rules,brief,
 basis:'Daily versions are offline from archived SZSE data, full-day signal evaluation only. Neither actual producer history nor executable or real-time signals. Original publication status unknown. At least one positive in prior four daily sessions required. Comparable whole-window coverage is selected after the fact. Counts overlap across rules and periods.'};
fs.writeFileSync(path.join(O,'signal.json'),JSON.stringify(result,null,2)+'\n');console.log({tested,controls,brief});
