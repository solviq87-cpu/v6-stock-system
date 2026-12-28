import test from 'node:test';
import assert from 'node:assert/strict';
import { abnormalMoveRows } from '../public/nova/phoenix-card-readouts.mjs';

const now = Date.parse('2026-11-16T14:00:00+08:00');
const first = { code:'600000', days:3, gain:21, pct:6.14, status:'top', threshold:20,
  quoteAt:now-1000, evidenceDay:'2026-11-16', historyEvidence:{
    startDay:'2026-11-11', endDay:'2026-11-16', startClose:10, endClose:12.1, endBasis:'daily-bar' } };
const next = { ...first, code:'600001', pct:0, status:'near', gain:19.5,
  historyEvidence:{...first.historyEvidence,endClose:null,endPrice:11.95,endBasis:'intraday-quote',endQuoteAt:now-1000} };
const coverage = { evaluated:4, eligible:5, missingHistory:1, unprocessed:0, reportedHits:2, completeForEligible:false };
const page = { asOf:now, validThrough:now+14000, status:'partial', totalScanned:4, total:2, count:1,
  items:[first], scanCoverage:coverage };
const read = (overrides={}, at=now) => abnormalMoveRows({...page,...overrides},null,at);
const text = r => r.rows.map(row=>row.join(' ')).join('\n');

test('C38 preserves scope when max=1 truncates the hit list and labels current vs cumulative movement', () => {
  const one = read(), two = read({count:2,items:[first,next]});
  for(const sample of [one,two]) {
    assert.match(text(sample),/命中 \/ 已判定 2 \/ 4/);
    assert.match(text(sample),/判定覆盖 4 \/ 5.*缺日线 1/);
    assert.match(text(sample),/3 日累计 21%.*达到.*20%.*当日 6\.14%/);
    assert.match(text(sample),/日线.*2026-11-16/);
    assert.ok(sample.issues.length);
  }
  assert.match(text(one),/本页 1 只/);
  assert.match(text(two),/本页 2 只/);
  assert.match(text(two),/3 日累计 19\.5%.*接近.*20%.*当日 0%.*盘中/);
  assert.doesNotMatch(text(one),/600001/);
});

test('C38 never turns incomplete, contradictory or legacy evidence into a verified zero', () => {
  const zero = {status:'ok', count:0,total:0,items:[],
    scanCoverage:{...coverage,eligible:4,reportedHits:0,missingHistory:0,completeForEligible:true}};
  const ok = read(zero);
  assert.deepEqual(ok.issues,[]);
  assert.match(text(ok),/本次缓存扫描无命中（不等于全市场无异动）/);
  const pending = read({count:null,total:null,items:[],scanCoverage:{...coverage,reportedHits:null}});
  assert.match(text(pending),/命中 \/ 已判定 未判定 \/ 4/);
  for(const bad of [{...zero,count:1},{...zero,total:2},{...zero,totalScanned:3},
    {...zero,scanCoverage:{...zero.scanCoverage,missingHistory:1}},
    {...zero,scanCoverage:{...zero.scanCoverage,reportedHits:1}}, {...zero,asOf:now+1}]) {
    assert.ok(read(bad).issues.length);
    assert.doesNotMatch(text(read(bad)),/本次缓存扫描无命中/);
  }
  const legacy=abnormalMoveRows({status:'ok',asOf:now,count:0,total:10,items:[]},null,now);
  assert.doesNotMatch(text(legacy),/本次缓存扫描无命中|命中 \/ 覆盖 0 \/ 10/);
});

test('C38 clears the item and its claim on expiry, backward time and incomplete coverage receipts', () => {
  assert.match(text(read({},page.validThrough)),/600000/);
  for(const r of [read({},page.validThrough+1),read({},now-1),read({totalScanned:1}),read({count:0}),
    read({total:5,scanCoverage:{...coverage,reportedHits:5}})]) {
    assert.ok(r.issues.length);
    assert.doesNotMatch(text(r),/600000|3 日累计 21%/);
  }
});

test('C38 rejects duplicate symbols, future inputs and a cumulative gain inconsistent with raw endpoints',()=>{
  for(const item of [{...first,quoteAt:now+1},{...first,receivedAt:now-1500},{...first,gain:6.14},
    {...first,status:'near'},{...first,historyEvidence:{...first.historyEvidence,endDay:'2026-11-13'}}]){
    const result=read({items:[item]});
    assert.ok(result.issues.some(issue=>issue.includes('逐票')));
    assert.doesNotMatch(text(result),/600000|3 日累计/);
  }
  assert.doesNotMatch(text(read({count:2,items:[first,first]})),/600000|3 日累计/);
});
