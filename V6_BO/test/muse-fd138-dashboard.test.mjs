import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardView } from '../src/core/dashboard-view.js';
import { adaptWire08 } from '../public/nova/muse-batch72-wire08.mjs';
import { dispatchIntegrated } from '../public/nova/muse-integration-hub.mjs';
import { feedP2A52FromProducers } from '../public/nova/muse-p2a-producer-feed.mjs';

const now = Date.parse('2026-12-18T10:20:00+08:00');
const ctx = { now, tradeDay: '2026-12-18' };
const rows = [
  ['1.000001','上证'], ['0.399001','深成'], ['0.399006','创业板'], ['1.000688','科创50'],
].map(([code,name],i) => ({
  code,name,price:3200+i,pct:i/10,quoteAt:now-15000,receivedAt:now-1000,
  quoteSource:i%2 ? 'sina-index' : 'tencent-index',quoteMode:'index-observation',
  canTrade:false,canNotify:false,
}));
const dashboard = dashboardView({idxRt:{at:now,items:rows}},null,now);
const projected = dashboard.indices;
const wire = (indices,opts=ctx) => adaptWire08({indices,indexObservedAt:dashboard.indexObservedAt},opts)
  .find(r=>r.id==='FD138');
const hub = (indices,opts=ctx,source=dashboard) => dispatchIntegrated('FD138',{
  '/api/state':{sessionRole:'view',marketClock:{day:ctx.tradeDay,trading:true},
    dashboard:{...source,indices}},
},opts);

test('FD138 uses the complete producer envelope and the index clock independently of the stock scan',()=>{
  const earlier=dashboardView({stocksAt:now-86400000,idxRt:{at:now,items:rows}},null,now);
  assert.equal(earlier.observedAt,now-86400000);
  assert.equal(earlier.indexObservedAt,now);
  assert.equal(earlier.verifiedLive,false);
  assert.equal(hub(earlier.indices,ctx,earlier).state,'consumed');
  const latestReceipt=Math.max(...earlier.indices.map(r=>r.receivedAt));
  assert.equal(hub(earlier.indices,ctx,{...earlier,indexObservedAt:latestReceipt}).state,'consumed');
  for(const indexObservedAt of [undefined,null,0,String(now),now+1,latestReceipt-1]){
    const adapted=adaptWire08({indices:projected,indexObservedAt},ctx).find(r=>r.id==='FD138');
    assert.notEqual(adapted.state,'ok',String(indexObservedAt));
    assert.notEqual(hub(projected,ctx,{...dashboard,indexObservedAt}).state,'consumed',String(indexObservedAt));
  }
  for(const patch of [{source:'mock'},{riskEvidence:{...dashboard.riskEvidence,source:'fixture'}},
    {simulated:true},{source:dashboard.source+' demo'},{verifiedLive:true},{canTrade:true},{canNotify:true},
    {riskEvidence:{...dashboard.riskEvidence,canTrade:true}}]){
    assert.notEqual(hub(projected,ctx,{...dashboard,...patch}).state,'consumed',JSON.stringify(patch));
  }
});

test('FD138 consumes dashboard observations without reconstructing a previous close or granting use',()=>{
  const result=wire(projected);
  assert.equal(result.state,'ok');
  assert.deepEqual(result.evidence.rows.map(r=>r.key),['sh000001','sz399001','sz399006','sh000688']);
  assert.equal(result.evidence.rows[0].changePctReported,0);
  assert.equal(result.evidence.rows[0].prevClose,undefined);
  assert.equal(result.evidence.rows[0].changePctCalc,undefined);
  assert.equal(result.evidence.rows[0].raw,projected[0]);
  assert.equal(hub(projected).state,'consumed');
  assert.equal(hub(projected).acceptance,'not-formally-accepted');
  assert.equal(wire(projected,{...ctx,now:now+1,maxQuoteAgeMs:600000}).state,'stale');
  assert.notEqual(hub(projected,{...ctx,now:now+1}).state,'consumed');
});

test('FD138 rejects ambiguous index identity, missing evidence, stale, future or contradictory observations',()=>{
  for(const patch of [
    {code:'000001'},{code:'0.000001'},{name:'平安银行'},{key:'sz399001'},{symbol:'600000'},
    {quoteSource:'other'},{source:'sina-index'},{quoteAt:null},{quoteAt:now+1},
    {receivedAt:now+1},{receivedAt:now-15001},{date:'2026-12-17'},
    {tradeDate:'2026-12-17'},{tradeDate:undefined},{quoteStatus:'invalid'},
    {pct:null},{pct:'0'},{changePct:0.5},{prevClose:0},{canNotify:true},
    {sourceConflict:true},{quoteMode:'replay'},{freshness:'stale'},{isStale:true},
    {quoteProvider:'sina-index'},{revoked:true},{mock:true},{verifiedLive:true},
    {quoteAgeMs:-1},{quoteAgeMs:15001},{missingReason:'conflicting-quote-evidence'},
    {quoteTimestamp:now-1000},{vendorQuoteAt:now},{quoteStatus:undefined},
  ]){
    const indices=[{...projected[0],...patch},...projected.slice(1)];
    assert.notEqual(wire(indices).state,'ok',JSON.stringify(patch));
    assert.notEqual(hub(indices).state,'consumed',JSON.stringify(patch));
  }
  assert.equal(wire([]).state,'missing');
  assert.equal(wire([projected[0],projected[0]]).state,'invalid');
});

test('FD138 verifies optional archive identity and source clocks without requiring a second schema',()=>{
  const archive={key:'sh000001',name:'上证指数',price:3100,prevClose:3100,date:ctx.tradeDay};
  assert.equal(hub([archive],ctx,{observedAt:now,rows:[]}).state,'consumed');
  for(const patch of [{code:'600000'},{at:now+1},{sourceConflict:true},{quoteStatus:'invalid'},
    {quoteAt:now+1},{quoteAt:now-1,at:now},{tradeDay:'2026-12-17'},{source:'mock'}]){
    assert.notEqual(wire([{...archive,...patch}]).state,'ok',JSON.stringify(patch));
    assert.notEqual(hub([{...archive,...patch}]).state,'consumed',JSON.stringify(patch));
  }
});

test('FD138 producer replay carries the original index clock independently and preserves both shapes',()=>{
  const first=dashboardView({stocksAt:now-86400000,idxRt:{at:now-250,items:rows}},null,now);
  const feed=(quote,opts=ctx)=>{
    const result=feedP2A52FromProducers({quote},opts);
    assert.equal(result.countsAsReal,false);
    assert.equal(result.responseVerified,false);
    return {payload:result.payloadByRoute['/api/state']?.dashboard,
      row:result.rows.find(r=>r.id==='FD138')};
  };
  const {payload,row}=feed(first);
  assert.equal(payload.indexObservedAt,now-250);
  assert.equal(payload.observedAt,now-86400000);
  assert.deepEqual(payload.indices,first.indices);
  assert.equal(row.supplied,true);
  assert.equal(row.deepState,'consumed');
  assert.equal(row.convertibleCandidate,true);
  assert.equal(feed(first,{...ctx,now:now+1}).row.deepState,'stale');
  const {indexObservedAt,...undated}=first;
  const absent=feed({...undated,observedAt:now});
  assert.equal(absent.payload.indexObservedAt,undefined);
  assert.equal(absent.row.supplied,false);
  assert.notEqual(absent.row.deepState,'consumed');
  for(const indexObservedAt of [now+1,now-1001,null,'']) {
    const replay=feed({...first,indexObservedAt});
    assert.equal(replay.payload.indexObservedAt,indexObservedAt);
    assert.equal(replay.row.convertibleCandidate,false);
    assert.notEqual(replay.row.deepState,'consumed');
  }
  for(const patch of [{source:'mock'},{locked:true},{verifiedLive:true},{canTrade:true},{canNotify:true},
    {riskEvidence:{...first.riskEvidence,source:'fixture'}},{indices:[]},
    {indices:[{...first.indices[0],pct:null}]},{indices:[{...first.indices[0],quoteStatus:undefined}]}]){
    const rejected=feed({...first,...patch});
    assert.equal(rejected.row.supplied,false,JSON.stringify(patch));
    assert.notEqual(rejected.row.deepState,'consumed',JSON.stringify(patch));
  }
  const archive=feed({indices:[{key:'sh000001',name:'上证指数',price:3100,prevClose:3100,date:ctx.tradeDay}]});
  assert.equal(archive.payload.indexObservedAt,undefined);
  assert.equal(archive.row.convertibleCandidate,true);
});
