// 14闭环永久回归：8编号绑定、信号自动入队、逐号证据、页面UI区。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { autoEnqueueSignals, assembleSignalEvidence, feishu14Evidence,
  signalToCardInput, FEISHU14_IDS }
  from '../public/nova/muse-feishu14-closure.mjs';
import { createFeishuNotifyChain, createFeishuMemoryStorage }
  from '../public/nova/muse-distill14-feishu-notify.mjs';

const radarSignal = (id = 'sig-radar-1') => ({
  id, kind: 'radar_confirmed', code: '600000', day: '2026-12-18',
  scene: 'radar', generatedAt: '2026-12-18T15:30:00+08:00',
  severity: 'high',
  data: { strategyStatus: 'confirmed', summary: 'Radar确认',
    dataTime: '2026-12-18T15:30:00+08:00' },
  dashboard: { conclusion: '证据支持', trend: '未判定', risk: '未判定' },
  evidence: [{ label: '收盘', value: 10.41, source: 'sina',
    asOf: '2026-12-18T15:30:00+08:00', code: '600000',
    day: '2026-12-18', scene: 'radar' }],
});

test('信号自动入队+跨重启去重+逐号证据内部闭环', () => {
  const storage = createFeishuMemoryStorage();
  const chain = createFeishuNotifyChain({ storage });
  const auto = autoEnqueueSignals(chain, [radarSignal()]);
  assert.equal(auto.queued, 1);
  assert.equal(auto.results[0].delivery.state, 'not_sent');
  // SYS23：重启新实例同信号 duplicate，不重复入队
  const chain2 = createFeishuNotifyChain({ storage });
  const auto2 = autoEnqueueSignals(chain2, [radarSignal()]);
  assert.equal(auto2.duplicate, 1);
  assert.equal(chain2.list().length, 1);
  const ev = feishu14Evidence({ auto: auto2, entries: chain2.list(),
    status: chain2.status(), channel: chain2.channelStatus() });
  assert.deepEqual(ev.missingIds, []);
  assert.deepEqual(ev.internalClosed, [...FEISHU14_IDS]);
  for (const id of FEISHU14_IDS) {
    assert.equal(ev.perId[id].countsAsReal, false);
    assert.ok(ev.perId[id].lastStepExternal.length > 0);
  }
  assert.equal(chain2.attemptDispatch().state, 'not_sent');
  assert.equal(chain2.status().sent, 0);
});

test('证据串股/缺必填未判定不入队，未供给不造队列', () => {
  const bad = radarSignal('sig-bad');
  bad.evidence[0].code = '000001';
  const m = signalToCardInput(bad);
  assert.equal(m.state, 'undetermined');
  assert.ok(m.missing.includes('evidence-code-mismatch'));
  const chain = createFeishuNotifyChain({});
  const auto = autoEnqueueSignals(chain, [bad,
    { id: 'sig-x', kind: 'market_risk', day: '2026-12-18',
      generatedAt: '2026-12-18T15:30:00+08:00', data: {},
      evidence: [{ label: 'x', value: 1, source: 's',
        asOf: '2026-12-18T15:30:00+08:00' }] }]);
  assert.equal(auto.undetermined, 2);
  assert.equal(chain.list().length, 0);
  const none = autoEnqueueSignals(null, [radarSignal()]);
  assert.equal(none.state, 'undetermined');
  const ev = feishu14Evidence({});
  assert.deepEqual(ev.internalClosed, []);
  assert.equal(ev.missingIds.length, 8);
});

test('信号证据组装逐条展示面+跨重启留存，恒not_sent', () => {
  const storage = createFeishuMemoryStorage();
  const chain = createFeishuNotifyChain({ storage });
  autoEnqueueSignals(chain, [radarSignal()]);
  // 重启恢复后证据仍在（页面真实展示不靠内存）
  const chain2 = createFeishuNotifyChain({ storage });
  const asm = assembleSignalEvidence(chain2.list());
  assert.equal(asm.total, 1);
  assert.equal(asm.withEvidence, 1);
  const r = asm.rows[0];
  assert.equal(r.signalId, 'sig-radar-1');
  assert.equal(r.code, '600000');
  assert.equal(r.evidence[0].label, '收盘');
  assert.equal(r.evidence[0].value, 10.41);
  assert.equal(r.evidence[0].source, 'sina');
  assert.equal(r.delivery.state, 'not_sent');
  assert.equal(chain2.status().sent, 0);
  // 无 display 旧条目如实证据缺失，不造
  const legacy = assembleSignalEvidence([{ id: 'feishu-local-9',
    state: 'queued', cardType: 'strategy', dedupeKey: 's:strategy',
    receipt: { code: null } }]);
  assert.equal(legacy.rows[0].evidenceMissing, true);
  assert.equal(assembleSignalEvidence([]).total, 0);
});

test('页面UI区与自动入队调用方在位', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-live.html', import.meta.url), 'utf8');
  for (const s of ['id="secFeishu"', 'btnFeishuRefresh', 'outFeishu',
    'feishuAutoEnqueue', '__FAYO_FEISHU_AUTO_ENQUEUE__',
    'r.notifySignals', 'drainBusinessSignals', "'飞书五类','secFeishu'",
    'R21/REPORT04/EV07/FLOW07/FLOW08/C25/SYS14/SYS23',
    'signalEvidence.rows', '信号证据组装', '证据缺失未判定',
    'renderFeishu();'])
    assert.ok(html.includes(s), s);
});
