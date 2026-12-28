'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
let I;
// Explicit synthetic calendar fixtures; not actual exchange schedules.
function calendar(from,to,open){
 const sessions=[];
 for(let t=Date.parse(from+'T00:00:00Z');t<=Date.parse(to+'T00:00:00Z');t+=86400000){
  const date=new Date(t).toISOString().slice(0,10);
  sessions.push({date,open:open.includes(date)});
 }
 return {schemaVersion:1,exchange:'SSE',source:'synthetic-test-only',from,to,sessions};
}
const old=()=>calendar('2026-12-30','2026-12-31',['2026-12-30','2026-12-31']);
const extended=()=>calendar('2026-12-30','2027-01-05',['2026-12-30','2026-12-31','2027-01-04','2027-01-05']);
function withFile(fn){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-calendar-reload-'));
 const saved=process.env.V6_TRADING_CALENDAR_FILE;
 const file=path.join(dir,'calendar.json');
 process.env.V6_TRADING_CALENDAR_FILE=file;
 delete require.cache[require.resolve('../src/core/learning-outcome-integrity')];
 I=require('../src/core/learning-outcome-integrity');
 try{return fn(file,dir);}finally{
  if(saved===undefined)delete process.env.V6_TRADING_CALENDAR_FILE;
  else process.env.V6_TRADING_CALENDAR_FILE=saved;
  fs.rmSync(dir,{recursive:true,force:true});
 }
}
function write(file,data){fs.writeFileSync(file,JSON.stringify(data));}
function replace(file,data){write(file+'.new',data);fs.renameSync(file+'.new',file);}
test('initial unavailable calendar recovers without restarting',()=>withFile(file=>{
 assert.equal(I.nextDay('20261230'),null);
 write(file,old());assert.equal(I.nextDay('20261230'),'2026-12-31');
}));
test('atomic calendar extension crosses year only with explicit sessions',()=>withFile(file=>{
 write(file,old());assert.equal(I.nextDay('20261231'),null);
 assert.equal(I.tradeDay('20270104'),false);
 replace(file,extended());assert.equal(I.nextDay('20261231'),'2027-01-04');
 assert.equal(I.tradeDay('20270104'),true);assert.equal(I.nextDay('20270105'),null);
}));
test('invalid replacement and deletion invalidate the previous successful snapshot',()=>withFile(file=>{
 write(file,extended());assert.equal(I.nextDay('20261231'),'2027-01-04');
 fs.writeFileSync(file,'{');assert.equal(I.nextDay('20261231'),null);
 write(file,extended());assert.equal(I.nextDay('20261231'),'2027-01-04');
 fs.unlinkSync(file);assert.equal(I.tradeDay('20261231'),false);
 write(file,old());assert.equal(I.nextDay('20261231'),null);
}));
test('a same-size calendar correction with preserved mtime is not hidden by cache',()=>withFile(file=>{
 const a=extended();write(file,a);assert.equal(I.nextDay('20261231'),'2027-01-04');
 const st=fs.statSync(file),b=extended();
 b.sessions.find(x=>x.date==='2027-01-04').open=false;
 b.sessions.find(x=>x.date==='2027-01-03').open=true;
 assert.equal(JSON.stringify(a).length,JSON.stringify(b).length);
 replace(file,b);fs.utimesSync(file,st.atime,st.mtime);
 assert.equal(I.nextDay('20261231'),'2027-01-03');
}));
test('changing the operator-selected file does not retain the former calendar',()=>withFile((file,dir)=>{
 write(file,extended());assert.equal(I.nextDay('20261231'),'2027-01-04');
 const other=path.join(dir,'other.json');process.env.V6_TRADING_CALENDAR_FILE=other;
 assert.equal(I.nextDay('20261231'),null);
 write(other,old());assert.equal(I.nextDay('20261230'),'2026-12-31');
}));
test('outcome eligibility follows corrected dates, never substitutes a later available bar',()=>withFile(file=>{
 write(file,old());const signal={date:'20261231'};
 const now=Date.parse('2027-01-05T16:00:00+08:00');
 const bar=date=>({date,open:10,high:11,low:9,close:10.5,volume:100,pct:5});
 const feed={src:'synthetic',adjust:'qfq',receivedAt:now,rows:[bar('2026-12-31'),bar('2027-01-05')]};
 assert.equal(I.usableBars(signal,feed,now),null);
 replace(file,extended());assert.equal(I.usableBars(signal,feed,now),null);
 feed.rows.push(bar('2027-01-04'));assert.equal(I.usableBars(signal,feed,now).target,'2027-01-04');
 signal.nd={date:'20270104',integrity:{version:'calendar-final-ohlcv-v1',targetDate:'2027-01-04'},nextPct:5,maxGain:5,closeGain:5,openGap:0,hit:true};
 assert.equal(I.validNext(signal,Date.parse('2027-01-04T15:09:59+08:00')),false);
 assert.equal(I.validNext(signal,now),true);
 fs.writeFileSync(file,'invalid');assert.equal(I.validNext(signal,now),false);
}));
