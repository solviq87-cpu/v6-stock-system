#!/usr/bin/env node
'use strict';
// SYS31 / REPORT10. During load.py, run this read-only observer with arguments
// PAYLOAD and the corresponding run directory. Nothing here contacts the server.
// Never export a log entry, alert title, account, recipient or stored record.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
const [payload,run]=process.argv.slice(2).map(p=>fs.realpathSync(p));
assert.equal(path.basename(payload),'payload');
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const meta=json(path.join(run,'meta.json')),manifest=json(path.resolve(payload,'../manifest.json'));
assert.equal(meta.base,manifest.sourceSha);
assert.equal(meta.payloadFiles,manifest.files.length);
assert.equal(sha(fs.readFileSync(path.resolve(__dirname,'load.py'))),meta.script);
const moduleFile='src/server/pushlog-original-archive.js';
assert.equal(sha(fs.readFileSync(path.join(payload,moduleFile))),manifest.files.find(x=>x.path===moduleFile).sha256);
const file=path.join(payload,'durable','pushlog-original-audit.json');
const archive=require(path.join(payload,moduleFile)).createPushLogArchive(file);
const raw=fs.readFileSync(path.join(run,'reads.jsonl'),'utf8');
const rows=raw.slice(0,raw.lastIndexOf('\n')).trimEnd().split('\n').map(JSON.parse);
assert.ok(rows.length>=2&&rows.every((r,i)=>r.i===i));
const closed=rows[meta.closeAt]?.at,resumed=rows[meta.reopenAt]?.at;
const count=()=>({records:0,privateDisabled:0,localRelease:0,healthRelease:0,deliveryReservation:0});
const totals=count(),phases={interactive:count(),closed:count(),resumed:count()};
const minute=new Map(),healthKeys=new Set();
const limits=archive.status().limits;
const start=rows[0].at,last=rows.at(-1);
const headBefore=sha(fs.readFileSync(file));
const scan=archive.scanRecords(record=>{
  const at=record.ts;
  assert.ok(Number.isSafeInteger(at));
  const phase=at>=resumed?'resumed':at>=closed?'closed':'interactive';
  const key=Math.floor((at-start)/60000);
  const cell=minute.get(key)||count();
  minute.set(key,cell);
  const disabled=record.status==='🔒 私密未送达·不外发';
  const release=record.status==='↩️ 占位已退回';
  const health=release&&typeof record.title==='string'&&record.title.includes('健康告警 · ');
  if(health)healthKeys.add(record.title);
  for(const data of [totals,phases[phase],cell]){
    data.records++;
    if(disabled)data.privateDisabled++;
    if(release)data.localRelease++;
    if(health)data.healthRelease++;
    if(record.extra?.deliveryReservation)data.deliveryReservation++;
  }
});
assert.equal(sha(fs.readFileSync(file)),headBefore,'archive changed during scan, retry observation');
assert.equal(scan.verified,true);
const sliceStats=(from,to)=>{
  const first=rows[from],tail=rows[to];
  const delta=k=>tail.metrics[k]-first.metrics[k];
  return {seconds:Math.round(tail.elapsed-first.elapsed),writeBytes:delta('diskWrites'),
    treeGrowth:delta('diskBytes'),rx:delta('rx'),tx:delta('tx')};
};
const completedMinutes=Math.floor((last.at-start)/60000),histogram={};
for(let i=0;i<completedMinutes;i++){
  const n=minute.get(i)?.healthRelease||0;
  histogram[n]=(histogram[n]||0)+1;
}
console.log(JSON.stringify({base:meta.base,bundle:meta.bundle,indexHash:headBefore,archiveEventCount:scan.total,
  readLimit:limits.maxScanEvents,archiveReadBytes:scan.bytesRead,elapsed:last.elapsed,healthCategories:healthKeys.size,
  totals,phases,completedMinutes,healthReleasesPerMinute:histogram,all:sliceStats(0,last.i),
  // The reopening sample includes two browser navigations. Do not count
  // their network and I/O work as activity during the quiet interval.
  ...(resumed?{closedScheduleSeconds:Math.round((resumed-closed)/1000),
    fullyClosedSamples:sliceStats(meta.closeAt,meta.reopenAt-1),
    reopeningSample:sliceStats(meta.reopenAt-1,meta.reopenAt)}:{})},null,2));
