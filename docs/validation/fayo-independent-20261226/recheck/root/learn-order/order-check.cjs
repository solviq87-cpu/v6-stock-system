'use strict';
// Only a private offline copy. Reuse source by name, moving its writable __dirname.
// All dates are row identities. Timestamp controls are synthetic, not prior knowledge.
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), assert=require('node:assert/strict');
const {createRequire}=require('node:module'),{census,digest,fingerprint}=require('./audit-db.cjs');
const [raw,work,dest]=process.argv.slice(2).map(x=>path.resolve(x));
const read=p=>fs.readFileSync(p), json=p=>JSON.parse(read(p)), data=path.join(work,'private.json');
assert.equal(digest(read(data)),json(path.join(work,'input-result.json')).privateInputSHA256);
const series=json(data);
const keys=Object.keys(series).filter(k=>series[k].rows[65].pct>=3&&series[k].rows[66].pct<3).sort().slice(0,12);
assert.equal(keys.length,12);assert.equal(keys[0],'000002');
const source=path.join(raw,'learnall.js'),req=createRequire(source);
const mod=new Function('require','module','exports','__dirname','__filename',read(source).toString());
const clock=Date.parse('2026-12-26T22:00:00+08:00');
const calendar=req('./src/core/research-calendar-source').readResearchCalendar({symbol:keys[0],asOf:clock});
assert.equal(calendar.status,'available');
const dates=new Set(calendar.tradeDates);
const snap=(k,rows=series[k].rows)=>structuredClone({...series[k],code:k,rows});
const group=()=>Object.fromEntries(keys.map(k=>[k,snap(k)]));
const hh=(day,t)=>Date.parse(day+'T'+t+'+08:00');
const heart=65;
for (const k of keys){
 const rows=series[k].rows;
 assert.equal(rows.length,84);
 assert.deepEqual(rows.slice(64,67).map(r=>r.date),['2026-11-30','2026-12-01','2026-12-02']);
}
const changes={
 'gap':r=>r.splice(heart,1),'duplicate':r=>r.splice(66,0,{...r[65]}),
 'reordered':r=>{[r[65],r[66]]=[r[66],r[65]];},
 'missing-day':r=>{delete r[65].date;}, 'wrong-market-day':r=>{r[65].date='2026-11-29';},
 'no-price':r=>{r[65].close=null;}, 'bad-volume':r=>{r[65].volume=-1;},
 'bad-date':r=>{r[65].date='2026-11-31';},'missing-tail-day':r=>{delete r.at(-1).date;},
 'zero-change':r=>{r[65].pct=0;},'growing':r=>r.splice(66),'whole':()=>{},
 'forward-receipt':(r,a)=>{a.receivedAt=clock+1;},'forward-bar':r=>{r[65].knownAt=clock+1;},
 'forward-observation':r=>{r[65].firstObservedAt=clock+1;},
 'premature-daily':r=>{r[65].firstObservedAt=hh(r[65].date,'14:59:59');},
 'wrong-issuer':r=>{r[65].code=keys[1];},'conflict-issuer':(r,a)=>{a.symbol=keys[1];},
 'mixed-basis':(r,a)=>{a.adjust='none';r[65].adjust='qfq';},
 'bad-frequency':r=>{r[65].frequency='5m';},'withdrawn':(r,a)=>{a.withdrawn=true;},
 'no-volume':r=>{r[65].volume=0;},'impossible-high':r=>{r[65].high=r[65].low/2;},
 'bad-known':r=>{r[65].knownAt='unspecified';},
 'observed-tail':(r,a)=>{a.observedAt=hh(r.at(-1).date,'14:59:59');},
 'same-day-full':(r,a)=>{a.receivedAt=hh(r.at(-1).date,'16:00:00');},
 'later-known':r=>{r[65].firstObservedAt=clock-1;},
 'trailing-row-in-future':r=>{r.at(-1).date='2026-12-28';},
 'hole-in-cursor':r=>r.splice(67),
 'short-prefix':r=>r.splice(66),
 'full-prefix':r=>r.splice(66),
 'revised-prefix':r=>r.splice(66),
 'blind-symbol':(r,a)=>{delete a.code;a.symbol=keys[1];},
 'aliased-row':r=>{r[65].c=r[65].close+5;},
 'alias-amount':r=>{r[65].amt=r[65].amount*10;},
 'altered-range':r=>r.splice(66),
 'backward-day':r=>r.splice(66),
 'legacy-overlap':r=>r.splice(66),
 'unbound-symbol':r=>r.splice(66),
 'retroactive':r=>r.splice(66),
 'more-history':r=>r.splice(66),
 'six-bars':r=>r.splice(6),
 'rolling-exact':r=>r.splice(66),
 'just-short':r=>r.splice(66),
};
const master=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-count-'));
function instance(){
 const dir=fs.mkdtempSync(path.join(master,'case-')),m={exports:{}};
 mod(req,m,m.exports,dir,path.join(dir,'learnall.js'));
 assert.equal(m.exports.FILE,path.join(dir,'learnall.json'));
 return m.exports;
}
function session(rows){
 const learn=instance();
 const run=packet=>{const r=learn.ingestAll(packet,{marketTime:clock});
  return {added:r.added,excluded:r.excluded,changed:r.modelChanged};};
 const start=run(rows), file=learn.FILE, load=()=>json(file);
 return {learn,run,start,file,load};
}
function compare(model,base,changed){
 const out={};
 for(const target of ['up3','zt']){
  const d=out[target]={eligible:0,changed:0,meaningfulToSixDecimals:0,nullCrossings:0,maxAbs:0};
  for (const code of keys) for (const i of [64,65,66,82,83]){
   const f=model.extractFeatures(series[code].rows,i,{code,name:series[code].name,limitPct:series[code].limitPct});
   const p=db=>model.predictML(f,db,target)?.p??null;
   const x=p(base),y=p(changed);
   if(x===null||y===null){if(x!==y)d.nullCrossings++; continue;}
   d.eligible++;d.changed+=x!==y;d.meaningfulToSixDecimals+=x.toFixed(6)!==y.toFixed(6);d.maxAbs=Math.max(d.maxAbs,Math.abs(x-y));
  }
 }
 return out;
}
try{
 const all=group(),warm=session(all),model=warm.learn,ref=warm.load();
 const clean=census(model,ref,dates);
 assert.deepEqual(clean.issues,[]);assert.equal(clean.n,984);
 const tests={};
 function test(name,rows,corrected=group()){
  const current=session(rows),before=current.load();
  if(name==='legacy-overlap'){delete before.learningBoundary;fs.writeFileSync(current.file,JSON.stringify(before));}
  const retry=current.run(corrected),db=current.load();
  const bytes=digest(read(current.file)),again=current.run(corrected);
  const stable=again.added===0&&digest(read(current.file))===bytes;
  const first=census(model,before,dates);
  const last=census(model,db,dates,ref);
  const recovery=current.run(group()),final=current.load();
  tests[name]={initial:current.start,initialErrors:first.issues,repair:retry,stable,last,scores:compare(model,ref,db),
   retryOriginal:recovery,afterOriginal:census(model,final,dates,ref).compare,exact:fingerprint(ref)===fingerprint(final)};
 }
 const mixed=group();
 for(const [i,[label,fn]] of Object.entries(Object.entries(changes))){
  if (+i<12) fn(mixed[keys[i]].rows,mixed[keys[i]]);
  const trial=group(),k=keys[0],one=trial[k];fn(one.rows,one);
  const corrected=group();
  if(label==='short-prefix')corrected[k].rows.splice(0,64);
  if(label==='full-prefix')corrected[k].rows.splice(0,5);
  if(label==='hole-in-cursor')corrected[k].rows.splice(0,67);
  if(label==='revised-prefix')corrected[k].rows[65].pct=2.5;
  if(label==='altered-range')corrected[k].limitPct=20;
  if(label==='backward-day')corrected[k].rows=corrected[k].rows.slice(0,64);
  if(label==='unbound-symbol')corrected[k].symbol=keys[2];
  if(label==='retroactive')corrected[k].rows[45].pct=6;
  if(label==='more-history')trial[k].rows=trial[k].rows.slice(2);
  if(label==='rolling-exact')corrected[k].rows.splice(0,5);
  if(label==='just-short')corrected[k].rows.splice(0,6);
  test(label,trial,corrected);
 }
 test('combined',mixed);
 const integrity={};
 function mutate(label,f){const q=structuredClone(ref);f(q);integrity[label]=census(model,q,dates).issues;}
 mutate('reverse-hit',q=>{q.hits=q.n+1;});
 mutate('date-missing',q=>{delete q.days['2026-12-01'];});
 mutate('impossible-day',q=>{q.days['2026-11-31']=q.days['2026-11-30'];delete q.days['2026-11-30'];});
 mutate('stale-cursor',q=>{q.prog[keys[0]]='2026-12-23';});
 mutate('wrong-key',q=>{q.stat['P:1:2:1:3']=[1,0,0];});
 mutate('bad-cell',q=>{q.stat[Object.keys(q.stat)[0]]=[1,2,1];});
 mutate('lost-pair',q=>{delete q.stat[Object.keys(q.stat).find(k=>k.startsWith('P:'))];});
 mutate('symmetric-shift',q=>{
  const k=Object.keys(q.stat).filter(k=>k.startsWith('P:0:')&&k.split(':')[3]==='1'&&q.stat[k][0]>=q.stat[k][1]+2&&q.stat[k][0]>=q.stat[k][2]+2);
  q.stat[k[0]][0]--;q.stat[k[1]][0]++;
 });
 mutate('wrong-rate',q=>{q.baseZt+=0.01;});
 mutate('surplus-bucket',q=>{q.buckets.more={};});
 mutate('broken-rules',q=>{delete q.rules.up3;});
 mutate('stale-zt',q=>{q.rules.zt.single.push({});});
 assert(Object.values(integrity).every(v=>v.length));
 const out={scope:'Late historical replay. Deliberate controls. Score differences on fixed feature inputs are diagnostic only.',source:digest(read(source)),input:digest(read(data)),
  asOf:new Date(clock).toISOString(),node:process.version,calendar:[calendar.tradeDates[0],calendar.tradeDates.at(-1)],keys,clean,tests,integrity};
 fs.writeFileSync(dest,JSON.stringify(out,null,1)+'\n',{flag:'wx'});
 console.log(Object.keys(tests).length,tests.combined.last.compare,tests.combined.scores,
  Object.keys(tests).filter(k=>tests[k].initial.added===984).join(' '));
} finally {fs.rmSync(master,{recursive:true});}
