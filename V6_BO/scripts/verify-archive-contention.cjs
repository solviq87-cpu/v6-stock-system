'use strict';
// SYS16, STR08: replay just the last original batch in an isolated copy.
// Pause after its first file is linked so peer access is deterministic.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const journal=require('../src/core/news-evidence-journal');
const radar=require('../src/core/production-signal-journal');
const mix=require('../../docs/validation/fayo-1149-mix208.json');
const {day,now,asOf}=mix.inputs;
const digest=value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
function run(base){
  const source=path.join(base,'news-evidence');
  const records=journal.readJournal(source,{now});
  const last=records.filter(r=>r.recordedAt>asOf);
  assert.equal(last.length,3);
  const stamp=last[0].recordedAt;
  assert.ok(last.every(r=>r.recordedAt===stamp));
  const inputs=last.map(({evidence:{bodyHash,uncertainty,...input}})=>input);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-news-'));
  try {
    for(const row of records.slice(0,-last.length)){
      const file=String(row.sequence).padStart(6,'0')+'.json';
      fs.copyFileSync(path.join(source,file),path.join(root,file));
    }
    assert.equal(journal.readJournal(root,{now}).length,mix.inputs.past);
    const link=fs.linkSync;
    let peer;
    fs.linkSync=function(from,to){
      link(from,to);
      if(peer||path.dirname(to)!==root)return;
      peer=JSON.parse(execFileSync(process.execPath,[__filename,'--peer',root,path.join(base,'signal-evidence')],
        {input:JSON.stringify(inputs),timeout:30000}));
    };
    try{journal.appendBatch(root,inputs,{now:stamp});}finally{fs.linkSync=link;}
    assert.equal(peer.visibleFiles,mix.inputs.past+1);
    assert.equal(peer.radarHash,mix.baseline.radar.hash);
    const retry=journal.appendBatch(root,inputs,{now});
    assert.ok(retry.results.every((row,i)=>row.reused&&row.eventHash===last[i].eventHash));
    const full=journal.queryAt(root,{now,asOf:now,limit:200});
    const past=journal.queryAt(root,{now,asOf,limit:200});
    assert.equal(digest(full),mix.baseline.news.hash);
    assert.equal(digest(past),mix.baseline.cutoff.hash);
    assert.deepEqual(journal.readJournal(root,{now}),records);
    assert.equal(fs.readdirSync(root).length,records.length);
    console.log(JSON.stringify({historicalOnly:true,peer,before:past.total,after:full.total,
      reused:retry.results.length,head:full.headHash,pastHash:digest(past),fullHash:digest(full)},null,2));
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}

if(process.argv[2]==='--peer'){
  const [, , ,root,signals]=process.argv;
  assert.equal(path.dirname(root),os.tmpdir());
  assert.match(path.basename(root),/^fayo-news-[a-zA-Z0-9]{6}$/);
  assert.ok(!fs.lstatSync(root).isSymbolicLink()&&fs.lstatSync(path.join(root,".lock")).isFile());
  const inputs=JSON.parse(fs.readFileSync(0,'utf8'));
  const visibleFiles=fs.readdirSync(root).filter(s=>s.endsWith('.json')).length;
  assert.throws(()=>journal.queryAt(root,{now,asOf}),/EVIDENCE_WRITER_ACTIVE_OR_RECOVERY_REQUIRED/);
  assert.throws(()=>journal.appendBatch(root,inputs,{now}),e=>e.code==='EEXIST'&&e.path===path.join(root,'.lock'));
  const codes=fs.readdirSync(path.join(signals,day)).sort();
  const rows=codes.map(code=>radar.readEvidence(signals,{date:day,code,limit:200}));
  assert.equal(rows.reduce((sum,r)=>sum+r.records.length,0),mix.inputs.signals);
  console.log(JSON.stringify({visibleFiles,readBlocked:true,writeBlocked:true,radarHash:digest(rows)}));
}else run(path.resolve(process.argv[2]));
