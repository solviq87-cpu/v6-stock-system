import assert from 'node:assert/strict';
import test from 'node:test';
import {publishedSelectionDay} from '../public/nova/market.js';

const day='2026-12-28',now=Date.parse(day+'T10:03:00+08:00'),version='a'.repeat(64);
function selection(){
 const observedAt=now-100;
 return {authenticated:true,sessionRole:'edit',marketClock:{day,trading:true},
  snapshotFieldDays:{candidatePool:'20261228'},
  dashboard:{snapshotDay:'20261228',observedAt,snapshotVersion:version,counts:{candidates:1,focused:0},
   candidateDisplay:{receivedAt:observedAt,finishedAt:now-50,snapshotVersion:version,observed:1,scored:1,published:1},
   rows:[{code:'600000',focused:false,tradeDate:day,quoteAt:now-1000}]}};
}

test('C03 uses the bound selection day for both focused and nonfocused candidates',()=>{
 const state=selection();
 assert.equal(publishedSelectionDay(state,now),day);
 state.dashboard.rows[0].focused=true;state.dashboard.counts.focused=1;
 assert.equal(publishedSelectionDay(state,now),day);
 assert.equal(publishedSelectionDay(state,now+86400000),null);
});

test('C03 cannot borrow a date from the index or quant pool when selection proof is missing or inconsistent',()=>{
 for(const mutate of [
  s=>s.authenticated=false,s=>s.sessionRole='view',s=>s.marketFrozen=true,s=>s.snapshotRetained=true,
  s=>s.marketClock.trading=false,s=>s.snapshotFieldDays.candidatePool='20261225',
  (s,d)=>delete d.snapshotDay,(s,d)=>delete d.candidateDisplay,(s,d)=>d.counts.candidates=0,
  (s,d)=>d.rows[0].tradeDate='2026-12-25',(s,d)=>d.rows[0].quoteAt=now+1,
  (s,d,p)=>p.pending=true,(s,d,p)=>p.snapshotVersion='b'.repeat(64),
  (s,d,p)=>p.receivedAt--,(s,d,p)=>p.finishedAt=now+1,(s,d,p)=>p.published=0
 ]){
  const state=selection();state.snapshotDay=day;state.poolDay=day;
  mutate(state,state.dashboard,state.dashboard.candidateDisplay);
  assert.equal(publishedSelectionDay(state,now),null,String(mutate));
 }
});
