'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('../src/core/learning-outcome-integrity');
const {readResearchCalendar}=require('../src/core/research-calendar-source');
const boundary=Date.parse(require('../config/research-calendar-2027.json').firstObservedAt);
test('a cached 2027 label calendar cannot leak through a rollback of the observation clock',t=>{
 t.mock.method(Date,'now',()=>boundary+1);
 assert.equal(I.tradeDay('20270104'),true);
 Date.now.mock.mockImplementation(()=>boundary-1);
 assert.equal(I.tradeDay('20270104'),false);
 assert.equal(I.nextDay('20261231'),null);
 Date.now.mock.mockImplementation(()=>boundary+1);
 assert.equal(I.nextDay('20261231'),'2027-01-04');
});
for(const symbol of ['600000','000001'])test('explicit annual boundary and May sessions '+symbol,()=>{
 const before=readResearchCalendar({symbol,asOf:boundary-1}),known=readResearchCalendar({symbol,asOf:boundary+1});
 assert.equal(before.calendar.to,'2026-12-31');
 assert.equal(known.calendar.to,'2027-12-31');
 assert.deepEqual(known.tradeDates.filter(x=>x.startsWith('2026-')),before.tradeDates);
 assert.equal(known.tradeDates.filter(x=>x.startsWith('2027-')).length,243);
 for(const [day,next] of [['2026-12-31','2027-01-04'],['2027-01-01','2027-01-04'],['2027-05-03','2027-05-06'],['2027-05-04','2027-05-06'],['2027-05-05','2027-05-06']]){
  const asOf=day+'T15:00:00+08:00';
  assert.equal(readResearchCalendar({symbol,asOf}).nextTradeDate,next);
  assert.equal(readResearchCalendar({symbol:'920001',asOf}).status,'unavailable');
 }
});
