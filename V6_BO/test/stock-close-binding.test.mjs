import test from 'node:test';
import assert from 'node:assert/strict';
import {projectStateRead} from '../public/nova/market-read-scope.mjs';
import {checkStockMarks,stockCloseBinding,checkCloseStock,closeStockUrl} from '../public/nova/stock-close-binding.mjs';
import {payloadRejection} from '../public/nova/muse-wiring-state.mjs';
const code='002077',snapshot='abc123'.repeat(4),day='2026-12-18';
const permissions={historicalOnly:true,canTrade:false,canNotify:false};
const meta={...permissions,day,snapshotId:snapshot,decisionUsable:false};
const state={dashboard:{},snapshotSchemaVersion:1,sessionRole:'edit',authenticated:true,
 marketClock:{trading:false,day:'2026-12-20',openDay:false},localCloseBreadth:{day},closeScan:meta};
const row={...permissions,code,closeDay:day,closeSnapshotId:snapshot};

test('stock lookup and chart bind a single generation without changing intraday requests',async()=>{
 const read=async url=>{assert.equal(url,'/api/search?q='+code);return {ok:true,items:[row]};};
 const binding=await stockCloseBinding(state,code,read);
 assert.equal(closeStockUrl('/api/kline?code='+code+'&n=30',binding),
  '/api/kline?code='+code+'&n=30&day='+day+'&snapshot='+snapshot+'&prefer=reported');
 assert.equal(checkCloseStock({...row,asOf:day},binding).code,code);
 assert.throws(()=>checkCloseStock({...row,asOf:day,closeSnapshotId:'older'},binding));
 assert.throws(()=>checkCloseStock({...row,rows:[{date:'2026-12-21'}]},binding));
 assert.throws(()=>closeStockUrl('/api/analyze?code=000001',binding));
 for(const patch of [{canTrade:true},{code:'000001'},{closeSnapshotId:'old'},{closeDay:'2026-12-17'}])
  await assert.rejects(stockCloseBinding(state,code,read,{...row,...patch}));
 const live={...state,marketClock:{trading:true}};
 assert.equal(await stockCloseBinding(live,code,()=>assert.fail()),null);
 await assert.rejects(stockCloseBinding(live,code,read,row));
});
test('normal collector failure removes affected sections and keeps unrelated receipts',()=>{
 const raw={...state,external:{items:{commodities:{value:2},north:{value:3}},
  ok:{commodities:true},fail:{north:'provider unavailable'}},
  ztReviewVerification:{status:'incomplete'},ztReviewPool:[{code}],abMove:{status:'unavailable'},
  extLink:{status:'unverified-session-display-only',ok:false}};
 const {state:s}=projectStateRead(raw);
 assert.ok(!payloadRejection(s));
 assert.equal(s.external.items.commodities.value,2);
 assert.equal(s.external.items.north,undefined);
 assert.equal(s.ztReviewPool,undefined);
 assert.equal(s.abMove,undefined);
 assert.equal(s.extLink,undefined);
 assert.equal(raw.ztReviewPool.length,1);
 for(const patch of [{ok:false},{ok:{north:false}},{fail:{unknown:'do not trust'}}])
  assert.ok(payloadRejection(projectStateRead({...raw,external:{...raw.external,...patch}}).state));
 assert.ok(payloadRejection(projectStateRead({...raw,ok:false}).state));
});

test('prior-day marks retain the selected close generation and reject private viewer responses',()=>{
 const date='2026-12-17', binding={code,day,snapshot};
 const receipt={ok:true,code,...permissions,asOf:date,focusBar:{date},closeSnapshotId:snapshot,canSeePaper:false};
 assert.equal(checkStockMarks(receipt,code,date,binding,false),receipt);
 for(const change of [{code:'000001'},{asOf:day},{focusBar:{date:day}},{canTrade:true},{canSeePaper:true},{paper:[]},{closeSnapshotId:'other'}])
  assert.throws(()=>checkStockMarks({...receipt,...change},code,date,binding,false));
 assert.throws(()=>checkStockMarks(receipt,code,date,{...binding,day:'2026-12-16'},true));
});

test('stale exchange quotes do not reject other authenticated market sections',()=>{
 const raw={...state,exchangeListing:{quotes:{stale:true}}};
 const result=projectStateRead(raw);
 assert.equal(result.state.exchangeListing,undefined);
 assert.ok(result.excluded.some(x=>x.key==='exchangeListing'&&x.reason==='stale'));
 assert.ok(!payloadRejection(result.state));
 assert.ok(payloadRejection(projectStateRead({...raw,ok:false}).state));
 const fresh={day,quotes:{stale:false}};
 assert.deepEqual(projectStateRead({...state,exchangeListing:fresh}).state.exchangeListing,fresh);
});
