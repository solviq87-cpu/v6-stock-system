const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const base=process.argv[2],day='2026-12-22',root=path.join(base,'signal-evidence'),news=path.join(base,'news-evidence');
const journal=require(path.resolve('src/core/news-evidence-journal')),radar=require(path.resolve('src/core/production-signal-journal'));
const digest=r=>crypto.createHash('sha256').update(JSON.stringify(r)).digest('hex');
const codes=fs.readdirSync(path.join(root,day)).sort();
const now=Date.parse(day+'T15:00:00+08:00'),rows=journal.readJournal(news,{now}),asOf=rows.at(-1).recordedAt-1;
const sample=rows.find(x=>x.evidence.securities.length)?.evidence.securities[0];
assert(sample&&codes.length);
const results={},rounds=5;
for(let i=0;i<=rounds;i++){
 function check(label,read){
  const t=performance.now(),r=read(),ms=performance.now()-t;
  const hash=digest(r);
  const item=results[label]??={hash,ms:[]};assert.equal(item.hash,hash);
  if(i)item.ms.push(+ms.toFixed(2));
  return r;
 }
 const all=check('news',()=>journal.queryAt(news,{asOf:now,now,limit:200}));
 const selected=check('stock',()=>journal.queryAt(news,{asOf:now,now,symbol:sample}));
 const past=check('cutoff',()=>journal.queryAt(news,{asOf,now,limit:200}));
 assert.equal(all.total,rows.length);
 assert(past.total>0&&past.total<all.total);
 assert.equal(past.headHash,rows.filter(e=>e.recordedAt<=asOf).at(-1).eventHash);
 assert.equal(past.total,rows.filter(e=>e.recordedAt<=asOf).length);
 assert(past.rows.every(e=>e.recordedAt<=asOf));
 assert(selected.total>0&&selected.rows.every(e=>e.associated||!e.eligibleForResearchSupport));
 const signals=check('radar',()=>codes.map(code=>radar.readEvidence(root,{date:day,code,limit:200})));
 const archive=signals.flatMap(s=>s.records);
 assert(archive.every(e=>e.recordedAt<=now));
 for(const list of signals)assert(list.total===list.records.length&&list.canTrade===false);
 const a=archive[0].evidence;
 const one=check('radarId',()=>radar.readEvidence(root,{date:day,code:a.code,id:a.signalId}));
 assert.deepEqual(one.records,[archive[0]]);
 if(!i)console.log(JSON.stringify({now,asOf,day,sample,news:all.total,past:past.total,codes:codes.length,signals:archive.length,stock:selected.total}));
}
console.log(JSON.stringify(results));
