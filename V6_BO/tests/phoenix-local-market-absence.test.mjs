import test from 'node:test';
import assert from 'node:assert/strict';
import {missingLocalMarket} from '../public/nova/market-evidence.js';

const day='2026-12-27', now=Date.parse(day+'T18:00:00+08:00');
const state={authenticated:true,sessionRole:'edit',snapshotSchemaVersion:1,
 localMarket:{syncEnabled:false,reviewConfigured:false,publicQuotesPending:true},
 stocksAt:0,trading:false,freezeUnavailable:true,snapshotRetained:false,snapshotDay:'',
 marketClock:{day,trading:false,openDay:false,nextOpenAt:Date.parse('2026-12-28T09:15:00+08:00')},
 closeSession:{day:'2026-12-25',archiveOnlyRead:true}};

test('A local clock can identify the requested close without inventing a snapshot or zero matches',()=>{
 const gap=missingLocalMarket(state,now);
 assert.equal(gap.target,state.closeSession.day);
 assert.equal(gap.session,'休市');
 assert.match(gap.detail,/目标交易日 2026-12-25.*无法判定.*未配置.*许可待核实/);
 assert.equal(gap.until,Date.parse('2026-12-28T00:00:00+08:00'));
 const configured=missingLocalMarket({...state,localMarket:{syncEnabled:false,reviewConfigured:true}},now);
 assert.match(configured.detail,/请核对原件日期和完整性/);
 assert.doesNotMatch(configured.detail,/许可待核实|未配置/);
});

test('Do not relabel incomplete, revoked, timed out or retained evidence as a clean installation',()=>{
 for(const override of [{authenticated:false},{sessionRole:'view'},{snapshotSchemaVersion:0},
   {localMarket:null},{localMarket:{...state.localMarket,syncEnabled:true}},{stocksAt:now-16000},
   {stocksAt:null},{snapshotRetained:true},{snapshotDay:'2026-12-25'},{marketAcquisition:{}},
   {localCloseBreadth:{}},{closeInputGap:{}},{closeScan:{}},{trading:true},{freezeUnavailable:false},
   {marketClock:{...state.marketClock,nextOpenAt:now}},{closeSession:{day,archiveOnlyRead:false}},
   {closeSession:{...state.closeSession,day:'2026-12-28'}},{closeSession:{...state.closeSession,day:'2026-02-30'}}])
  assert.equal(missingLocalMarket({...state,...override},now),null,JSON.stringify(override));
 assert.equal(missingLocalMarket(state,now+86400000),null);
});
test('An empty live session does not claim historical evidence or carry a previous close',()=>{
 const day='2026-12-28',live=Date.parse(day+'T10:00:00+08:00');
 const s={...state,trading:true,marketClock:{trading:true,openDay:true,day}};
 assert.equal(missingLocalMarket(s,live),null);
 const gap=missingLocalMarket({...s,closeSession:null},live);
 assert.equal(gap.session,'盘中');
 assert.equal(gap.target,day);
 assert.doesNotMatch(gap.detail,/复盘原件|12-25/);
});

test('A paused morning receipt expires with the original market segment, even before another refresh',()=>{
 const day='2026-12-28',at=t=>Date.parse(day+'T'+t+':00+08:00');
 const live={...state,trading:true,marketClock:{trading:true,openDay:true,day},closeSession:null,now:at('10:00')};
 assert.equal(missingLocalMarket(live,at('11:30')).until,at('11:31'));
 for(const t of ['09:10','09:55','11:31','12:59','13:00','15:00','22:00'])
  assert.equal(missingLocalMarket(live,at(t)),null,t);
 const afternoon={...live,now:at('13:00')};
 assert.equal(missingLocalMarket(afternoon,at('14:59')).until,at('15:00'));
 assert.equal(missingLocalMarket(afternoon,at('15:00')),null);
 const lunch={...live,trading:false,now:at('11:31'),marketClock:{day,openDay:true,trading:false,nextOpenAt:at('13:00')}};
 assert.equal(missingLocalMarket(lunch,at('12:05')).session,'午休');
 assert.equal(missingLocalMarket(lunch,at('13:00')),null);
});
