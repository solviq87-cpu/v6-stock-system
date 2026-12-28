import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildC1Evidence, fetchC1Public, C1_IDS } from '../public/nova/muse-cards-c1-public-evidence.mjs';

test('C1 九项逐卡证据：公开partial与后端missing分开，不冒充转完整', () => {
  const r = buildC1Evidence({ pools:{ zt:{total:50,complete:true}, zb:{total:17,complete:true}, dt:{total:12,complete:true} },
    klineDays:['2026-12-17','2026-12-18'], tradingDays:['2026-12-17','2026-12-18'] });
  assert.deepEqual(r.ids, [...C1_IDS]);
  assert.equal(r.rows.length, 9);
  assert.equal(r.counts.converted, 0);
  assert.equal(r.countsAsReal, false);
  const by = Object.fromEntries(r.rows.map(x=>[x.id,x]));
  assert.equal(by.C03.state,'public-partial');
  assert.equal(by.C03.publicEvidence.zt,50);
  assert.equal(by.C04.state,'missing');
  assert.equal(by.C39.state,'missing');
  assert.ok(by.MD17.publicEvidence.unverified.length>=3);
  for (const row of r.rows) assert.ok(row.lastStep.length>5, row.id);
});
test('无公开供数时 C03/C37/MD18 如实 missing 不填零', () => {
  const r = buildC1Evidence({});
  const by = Object.fromEntries(r.rows.map(x=>[x.id,x]));
  assert.equal(by.C03.state,'missing'); assert.equal(by.C03.publicEvidence,null);
  assert.equal(by.C37.state,'missing'); assert.equal(by.MD18.state,'missing');
});
test('fetchC1Public 三池解析与失败隔离', async () => {
  const ok = async url => ({ ok:true, json:async()=>({ data:{ tc:2, pool:[{c:'600000'},{c:'000001'}] } }) });
  const r = await fetchC1Public({ fetchFn:ok });
  assert.equal(r.pools.zt.total,2); assert.equal(r.pools.zt.complete,true);
  const bad = await fetchC1Public({ fetchFn:async()=>{ throw new Error('down'); } });
  assert.equal(bad.pools,null); assert.equal(bad.errors.length,1);
});

test('C1 判定真源门：拒绝/模拟 pools 不产公开证据', () => {
  const pools = { zt:{total:50,complete:true}, zb:{total:17,complete:true},
    dt:{total:12,complete:true} };
  for (const bad of [{ ...pools, meta:{ ok:false } },
      { ...pools, simulated:true }]) {
    const r = buildC1Evidence({ pools:bad });
    assert.equal(r.rows.find(x=>x.id==='C03').state, 'missing');
    assert.equal(r.rows.find(x=>x.id==='C03').publicEvidence, null);
    assert.equal(r.rows.find(x=>x.id==='C37').state, 'missing');
  }
});
