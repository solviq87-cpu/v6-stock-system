// 05再下一波：候选页同型角色/ctx 传参适配（与正式页
// muse-05-live-verify-ctx 同口径，文件边界：本批只改
// muse-candidate.html，不碰 10 号正式页 muse-live.html）。
// 原缺陷：sessionRole 未知时候选页 verify/evidence/cardGap/
// evidenceBoard 传 'view' 冒充查看者，skipped 少报（view 96 条
// vs unknown 126 条）；ctx 未传 now/tradeDay，旧快照字段
// （snapshotDay/marketClock.day 串日）判 ok 冒充当日。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyCardWithTier } from '../public/nova/muse-card-tier-verify.mjs';
import { evidenceDisplay } from '../public/nova/muse-card-evidence-display.mjs';
import { cardGapCentral } from '../public/nova/muse-integration-hub.mjs';
import { evidenceBoard } from '../public/nova/muse-wiring-shell.mjs';

const candHtml = readFileSync(join(dirname(fileURLToPath(import.meta.url)),
  '../public/nova/muse-candidate.html'), 'utf8');

test('候选页传参：verify/evidence/cardGap 未知角色 unknown 且带 now/tradeDay', () => {
  assert.match(candHtml,
    /const verifyCtx = \{ role: sessionRole \?\? 'unknown',\s*\n\s*now: ctxCard\.now, tradeDay: ctxCard\.tradeDay \};/);
  assert.match(candHtml, /verifyCardWithTier\(id, payload, verifyCtx\)/);
  assert.match(candHtml, /evidenceDisplay\(id, payload, verifyCtx\)/);
  assert.match(candHtml, /cardGapCentral\(payload, verifyCtx\)/);
  assert.match(candHtml,
    /cardGapCentral\(resolved\.payload,\s*\n\s*\{ role: sessionRole \?\? 'unknown',\s*\n\s*now: ctxAll\.now, tradeDay: ctxAll\.tradeDay \}\)/);
  assert.match(candHtml, /evidenceBoard\([^)]*sessionRole \?\? 'unknown'\)/);
  // verify/evidence 面不得再有未知冒充 view（apiGet 探活守卫、
  // UI05/核心链 role、模拟链显式 view 不在本批范围，见凭据登记，
  // 与正式页保留口径一致）。
  assert.doesNotMatch(candHtml,
    /(verifyCardWithTier|evidenceDisplay|cardGapCentral|evidenceBoard)\([^;]*sessionRole \?\? 'view'/);
});

test('行为：unknown skipped 不少报，串日字段带 tradeDay 判 stale', () => {
  const skipped = (role) => cardGapCentral({}, { role })
    .totals.skippedRouteInstances;
  assert.equal(skipped('unknown'), 126);
  assert.equal(skipped('view'), skipped('unknown'), '撤销查看权限后全部路由跳过');
  assert.ok(skipped('edit') < skipped('unknown'), '只有所有者可请求');
  const now = Date.parse('2026-12-19T10:00:00+08:00');
  const payload = { '/api/state': { snapshotDay: '20261218',
    marketClock: { day: '2026-12-18' } } };
  const ctx = { role: 'unknown', now, tradeDay: '2026-12-19' };
  const v = verifyCardWithTier('C01', payload, ctx);
  assert.equal(v.role, 'unknown');
  assert.ok(v.routeOutcomes.every(o => o.outcome.startsWith('skipped')));
  assert.equal(v.fieldSummary.stale, 2);
  assert.equal(v.fieldSummary.ok, 0);
  const d = evidenceDisplay('C01', payload, ctx);
  assert.equal(d.skippedRoutes.length, v.routeOutcomes.length);
  assert.ok(d.invalidFields.some(f => f.state === 'stale'));
  // 未知角色形态证据不计命中，不冒充 view。
  const ev = evidenceBoard({ '/api/v6/matches':
    { items: [{ code: '600000', pattern: '箱体突破', date: '2026-12-19' }] } },
    'unknown');
  assert.ok(ev.patterns.every(p => p.rows.length === 0));
  const evView = evidenceBoard({ '/api/v6/matches':
    { items: [{ code: '600000', pattern: '箱体突破', date: '2026-12-19' }] } },
    'view');
  assert.ok(evView.patterns.every(p => p.state === 'forbidden' && p.rows.length === 0));
  const owner = evidenceBoard({ '/api/v6/matches':
    { items: [{ code: '600000', pattern: '箱体突破', date: '2026-12-19' }] } },
    'edit');
  assert.ok(owner.patterns.some(p => p.rows.length > 0), '所有者可见本人证据');
});
