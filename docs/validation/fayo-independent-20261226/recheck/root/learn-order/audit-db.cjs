'use strict';
// Read-only census of a v3 aggregate. Never call load(), save(), ingest or a migration.
// An aggregate cannot establish the original per-security labels. Compare a separately
// rebuilt reference if available. Missing session rows can be legitimate nontrading days.
const fs = require('node:fs');
const path = require('node:path');
const {isDeepStrictEqual: same} = require('node:util');
const {createHash} = require('node:crypto');
const digest = x => createHash('sha256').update(x).digest('hex');
const normal = x => Array.isArray(x) ? x.map(normal) : x && typeof x === 'object'
  ? Object.fromEntries(Object.keys(x).sort().filter(k=>k!=='updatedAt' && k!=='minedAt').map(k=>[k,normal(x[k])])) : x;
const fingerprint = x => digest(JSON.stringify(normal(x)));
function census(learn, db, dates, separate) {
  const issues = new Set();
  const mark = k => issues.add(k);
  const int = n => Number.isSafeInteger(n) && n>=0;
  const rec = x => !!x && typeof x==='object' && !Array.isArray(x);
  const vector = x => Array.isArray(x) && x.length===3 && x.every(int) && x[1]<=x[0] && x[2]<=x[0];
  if (!rec(db) || !['days','prog','stat','rules','buckets'].every(k=>rec(db[k]))) return {issues:['schema']};
  const total = [db.n,db.hits,db.hitsZt];
  if (db.ver!==learn.VER || !vector(total)) mark('versionOrCounters');
  if (!Number.isSafeInteger(db.updatedAt) || db.updatedAt<=0) mark('writeClock');
  const keyCount=Object.keys(db.prog).length;
  const cursorCount=new Map();
  for (const [key,day] of Object.entries(db.prog)) {
    if (!/^\d{6}$/.test(key) || !dates.has(day)) mark('cursor');
    cursorCount.set(day,(cursorCount.get(day)||0)+1);
  }
  let count=0;
  for (const [day,n] of Object.entries(db.days)) {
    if (!dates.has(day)) mark('offCalendarDay');
    if (!int(n) || !n || n>keyCount) mark('dayBounds');
    if (int(n)) count+=n;
  }
  if (count!==db.n) mark('dayTotal');
  let active=0;
  for (const day of [...new Set([...Object.keys(db.days),...cursorCount.keys()])].sort().reverse()) {
    const last=cursorCount.get(day)||0;
    active+=last;
    const n=Object.hasOwn(db.days,day)?db.days[day]:0;
    if (n<last || n>active) mark('dayCursorConflict');
  }
  const dim=learn.DIMS.length;
  const bins=k=>learn.DIMS[k].bins.length;
  const good=(a,i)=>int(a)&&a<dim&&int(i)&&i<bins(a);
  const singles=new Map(),partials=new Map(), sums=new Map();
  const zero=()=>[0,0,0];
  function add(dst,k,z) {
    const v = dst.get(k)||zero();
    for (let i=0;i<3;i++) { v[i]+=z[i]; if(!int(v[i])) mark('overflow'); }
    dst.set(k,v);
  }
  for (const [k,z] of Object.entries(db.stat)) {
    if(!vector(z)||!z[0]) {mark('cellBounds');continue;}
    const [kind,...indices]=k.split(':');
    if(!indices.every(t=>/^(0|[1-9]\d*)$/.test(t))) {mark('cellKey');continue;}
    const [a,i,b,j]=indices.map(Number);
    if (kind==='S' && indices.length===2 && good(a,i)) {
      singles.set(a+':'+i,z); add(sums,a,z);
    } else if (kind==='P' && indices.length===4 && good(a,i) && good(b,j) && a<b) {
      add(partials,a+':'+i+':'+b,z);add(partials,b+':'+j+':'+a,z);add(sums,a+':'+b,z);
    } else mark('cellKey');
  }
  let sides=0;
  for (let a=0;a<dim;a++){
    if (!same(sums.get(a)||zero(),total)) mark('singleTotal');
    for (let b=0;b<dim;b++) if (a!==b) {
      if (a<b && !same(sums.get(a+':'+b)||zero(),total)) mark('pairTotal');
      for (let i=0;i<bins(a);i++) {
        if (!same(singles.get(a+':'+i)||zero(),partials.get(a+':'+i+':'+b)||zero())) mark('pairMarginal');
        sides++;
      }
    }
  }
  if (vector(total)) {
    const rate=x=>db.n?Number((x/db.n).toFixed(6)):0;
    if(rate(db.hits)!==db.base || rate(db.hitsZt)!==db.baseZt) mark('base');
  }
  // Rebuild only the derived summaries in memory with the inspected implementation.
  if (![...issues].some(k=>['cellBounds','cellKey','overflow','versionOrCounters'].includes(k))) {
    if(!same(db.buckets,learn.computeBuckets(db))) mark('buckets');
    for(const target of ['up3','zt']) {
      const orig=db.rules[target];
      if (!orig || !same(normal(orig),normal(learn.mineRules(db,{target})))) mark('rules-'+target);
    }
  }
  const sha256=fingerprint(db);
  let compare=null;
  if(separate) {
    if (sha256!==fingerprint(separate)) mark('replayMismatch');
    const diff=(a,b)=>[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>!same(a[k],b[k])).length;
    compare={stat:diff(db.stat,separate.stat),days:diff(db.days,separate.days),prog:diff(db.prog,separate.prog)};
  }
  return {n:db.n,daysSum:count,dayKeys:Object.keys(db.days).length,securities:keyCount,hits:db.hits,hitsZt:db.hitsZt,
    statCells:Object.keys(db.stat).length,dimensions:dim,pairs:dim*(dim-1)/2,sides,sha256,issues:[...issues].sort(),compare};
}
module.exports={census,fingerprint,digest,normal};
if(require.main===module){
  const [base,dbFile,symbol,time,other]=process.argv.slice(2);
  const bo=path.resolve(base);
  const cal=require(path.join(bo,'src/core/research-calendar-source.js')).readResearchCalendar({symbol,asOf:Date.parse(time)});
  if(cal.status!=='available')throw Error('Official calendar unavailable for the chosen exchange and cutoff');
  const read=p=>JSON.parse(fs.readFileSync(p));
  const out=census(require(path.join(bo,'learnall.js')),read(dbFile),new Set(cal.tradeDates),other&&read(other));
  console.log(JSON.stringify(out,null,2));
  if(out.issues.length) process.exitCode=1;
}
