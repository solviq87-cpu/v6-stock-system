'use strict';
const path=require('node:path'),assert=require('node:assert/strict');
const {marketFilter}=require(path.resolve('src/core/wb129-c03-c37-closure.cjs'));
const C=require(path.resolve('src/core/research-calendar-source'));
const years=[2026,2027].map(year=>require(path.resolve('config/research-calendar-'+year+'.json')).sessions.filter(x=>x.open).length);
const dates=['2026-12-26','2026-12-31','2027-01-04','2027-05-03','2027-05-06'];
const rows=[];
for(const symbol of ['600000','000001','920001'])for(const day of dates){
 const now=Date.parse(day+'T16:00:00+08:00'),calendar=C.readResearchCalendar({asOf:now,symbol});
 const r=marketFilter({day,now,calendar});
 rows.push({symbol,day,source:calendar.status,total:r.calendarOpenSessions,year:r.openSessions,open:r.openSession});
}
console.log(JSON.stringify({years,rows},null,2));
for(const r of rows){
 if(r.symbol==='920001'){assert.equal(r.year,null);assert.equal(r.total,null);assert.equal(r.source,'unavailable');continue;}
 assert.equal(r.year,years[Number(r.day.slice(0,4))-2026]);
 assert.equal(r.total,years[0]+years[1]);
 assert.equal(r.open,!['2026-12-26','2027-05-03'].includes(r.day));
}
assert.equal(marketFilter({day:'2027-01-04',now:Date.parse('2027-01-04T16:00:00+08:00'),calendar:{status:'available',tradeDates:['2026-12-31']}}).openSessions,null);
