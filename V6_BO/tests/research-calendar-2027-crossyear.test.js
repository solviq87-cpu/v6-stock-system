'use strict';
/*
 * WB-120 final ruling #3: the SSE/SZSE 2027 holiday closure notices are now
 * available. A separate 2027 operator calendar file is added in the original
 * schema; the bundled 2026 calendar and its frozen interface are unchanged.
 * These tests verify the transcribed sessions, source evidence (no backfilled
 * knowledge) and the 2026 -> 2027 year boundary without changing any gate.
 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {readResearchCalendar}=require('../src/core/research-calendar-source');
const {createTradingCalendar}=require('../src/core/trading-calendar');
const FILE=path.resolve(__dirname,'../config/research-calendar-2027.json');
const BUNDLED=path.resolve(__dirname,'../config/research-calendar-2026.json');
const data=JSON.parse(fs.readFileSync(FILE,'utf8'));
const asOf='2027-01-04T01:00:00Z';
const read=(o={})=>readResearchCalendar({asOf,...o,calendarFile:FILE});

test('2027 calendar is readable through the operator-only calendarFile entry, in the original schema',()=>{
 const r=read();
 assert.equal(r.status,'available',r.reason);
 assert.equal(r.calendar.schemaVersion,1);
 assert.equal(r.calendar.from,'2027-01-01');
 assert.equal(r.calendar.to,'2027-12-31');
 assert.equal(r.calendar.exchange,'SSE');
 assert.deepEqual(data.supportedExchanges,['SSE','SZSE']);
 // operator calendarFile narrows coverage to the file's own exchange
 assert.deepEqual(r.metadata.supportedExchanges,['SSE']);
 assert.equal(r.metadata.exchange,'SSE');
 assert.equal(r.tradeDates.length,243);
 assert.equal(r.nextTradeDate,'2027-01-05');
 assert.equal(read({symbol:'600000'}).calendar.exchange,'SSE');
 // A custom operator calendar establishes coverage only for its own exchange:
 // the frozen source contract is intentionally not widened here.
 assert.equal(read({symbol:'000001'}).status,'unavailable');
 assert.match(read({symbol:'000001'}).reason,/不受此日历支持/);
 assert.equal(read({symbol:'920001'}).status,'unavailable');
 assert.match(read({symbol:'920001'}).reason,/BSE/);
});

test('sessions cover every 2027 date exactly once and the seven official closure ranges are respected',()=>{
 assert.equal(data.sessions.length,365);
 assert.equal(new Set(data.sessions.map(x=>x.date)).size,365);
 assert.equal(data.sessions[0].date,'2027-01-01');
 assert.equal(data.sessions.at(-1).date,'2027-12-31');
 assert.equal(data.holidayRanges.length,7);
 const closure=new Set();
 for(const h of data.holidayRanges){
  let d=Date.parse(h.from+'T00:00:00Z');
  const end=Date.parse(h.to+'T00:00:00Z');
  while(d<=end){closure.add(new Date(d).toISOString().slice(0,10));d+=86400000;}
 }
 const byDate=new Map(data.sessions.map(x=>[x.date,x.open]));
 for(const row of data.sessions){
  const weekday=new Date(row.date+'T00:00:00Z').getUTCDay();
  assert.equal(row.open,weekday!==0&&weekday!==6&&!closure.has(row.date),row.date);
 }
 for(const d of closure)assert.equal(byDate.get(d),false,d);
 const calendar=createTradingCalendar({schemaVersion:1,exchange:'SSE',source:data.source,from:data.from,to:data.to,sessions:data.sessions});
 assert.equal(calendar.isOpen('2027-01-01'),false);
 assert.equal(calendar.next('2027-01-01'),'2027-01-04');
 assert.throws(()=>calendar.assertDates(['2027-01-01','2027-01-04']),/休市日/);
});

test('official notices agree on closure ranges, resumptions and the five declared weekend closures',()=>{
 const expected=[['元旦','2027-01-01','2027-01-03'],['春节','2027-02-05','2027-02-13'],
  ['清明节','2027-04-03','2027-04-05'],['劳动节','2027-05-01','2027-05-05'],
  ['端午节','2027-06-09','2027-06-09'],['中秋节','2027-09-15','2027-09-15'],
  ['国庆节','2027-10-01','2027-10-07']];
 assert.deepEqual(data.holidayRanges.map(h=>[h.name,h.from,h.to]),expected);
 assert.deepEqual(data.weekendMakeupClosures,['2027-01-31','2027-02-14','2027-05-08','2027-09-26','2027-10-09']);
 const byDate=new Map(data.sessions.map(x=>[x.date,x.open]));
 for(const d of data.weekendMakeupClosures)assert.equal(byDate.get(d),false,d);
 for(const d of ['2027-01-04','2027-02-15','2027-04-06','2027-05-06','2027-06-10','2027-09-16','2027-10-08'])
  assert.equal(byDate.get(d),true,d);
});

test('source evidence is real, dated 2026-12-23, and never backfills knowledge before observation',()=>{
 assert.equal(data.sourceEvidence.length,2);
 const keys=data.sourceEvidence.map(e=>e.key).sort();
 assert.deepEqual(keys,['sse_2027','szse_2027']);
 for(const e of data.sourceEvidence){
  assert.equal(e.httpStatus,200);
  assert.equal(e.sourcePublicationDate,'2026-12-23');
  assert.equal(e.publicationPrecision,'date');
  assert.match(e.rawHash,/^sha256:[0-9a-f]{64}$/);
  assert.ok(e.bytes>1000);
  assert.equal(e.firstObservedAt,data.firstObservedAt);
 }
 assert.equal(data.sourceEvidence[0].documentId,'上证函〔2026〕4229号');
 assert.equal(data.sourceEvidence[1].documentId,'深证会〔2026〕492号');
 const firstDay=data.firstObservedAt.slice(0,10);
 for(const e of data.sourceEvidence)assert.ok(e.sourcePublicationDate<=firstDay);
 for(const flag of ['sourceAuthenticated','verifiedExternal','tradeEligible','runtimeEligible','realTime'])
  assert.equal(data[flag],false,flag);
 assert.equal(data.unconfirmedExchanges[0].exchange,'BSE');
 assert.equal(data.unconfirmedExchanges[0].rawCaptured,false);
 assert.equal(data.ruleBasis.length,2);
 for(const rule of data.ruleBasis){
  assert.equal(rule.appliesFrom,'2027-01-01');
  assert.equal(rule.appliesTo,'2027-12-31');
  assert.equal(rule.evidenceKeys.length,1);
 }
 assert.equal(read().metadata.sourceEvidence.length,2);
 assert.equal(read().metadata.sha256,crypto.createHash('sha256').update(fs.readFileSync(FILE)).digest('hex'));
});

test('year boundary: bundled 2026 calendar ends 2026-12-31 and the 2027 file starts 2027-01-01 without a gap or overlap',()=>{
 const y2026=JSON.parse(fs.readFileSync(BUNDLED,'utf8'));
 assert.equal(y2026.from,'2026-01-01');
 assert.equal(y2026.to,'2026-12-31');
 assert.equal(data.from,'2027-01-01');
 assert.equal(data.to,'2027-12-31');
 assert.equal(y2026.sessions.at(-1).date,'2026-12-31');
 assert.equal(y2026.sessions.at(-1).open,true);
 // The bundled (frozen) interface still resolves the 2026 calendar.
 const bundled=readResearchCalendar({asOf:'2026-12-25T08:00:00Z'});
 assert.equal(bundled.status,'available');
 assert.equal(bundled.calendar.to,'2026-12-31');
 assert.equal(readResearchCalendar({asOf:'2026-12-31T12:00:00+08:00'}).nextTradeDate,'2027-01-04');
 assert.equal(readResearchCalendar({asOf:'2027-12-31T12:00:00+08:00'}).nextTradeDate,null);
 const c2026=createTradingCalendar({schemaVersion:1,exchange:y2026.exchange,source:y2026.source,from:y2026.from,to:y2026.to,sessions:y2026.sessions});
 const c2027=createTradingCalendar({schemaVersion:1,exchange:data.exchange,source:data.source,from:data.from,to:data.to,sessions:data.sessions});
 assert.equal(c2026.isOpen('2026-12-31'),true);
 assert.equal(c2027.isOpen('2027-01-01'),false);
 assert.equal(c2027.next('2027-01-01'),'2027-01-04');
 assert.equal(c2027.assertDates(['2027-01-04','2027-01-05']).sessions,2);
 // A single explicit vintage cannot answer for other years. The combined default can.
 assert.equal(read({asOf:'2026-12-31T12:00:00+08:00'}).status,'unavailable');
 assert.equal(read({asOf:'2028-01-02T12:00:00+08:00'}).status,'unavailable');
 assert.equal(readResearchCalendar({asOf:'2027-01-04T01:00:00Z',calendarFile:BUNDLED}).status,'unavailable');
 assert.equal(readResearchCalendar({asOf:'2027-01-04T01:00:00Z'}).status,'available');
});
