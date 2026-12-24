// 开合/易方达重点股备用授权守卫离线测试：合成证据/回包，非真实 Key 验收；
// 两源仍 pending-owner，须本人注册/申请并盘中实测后才可能放行。
import test from 'node:test';
import assert from 'node:assert/strict';
import { FOCUS_BACKUP_PROVIDERS, planFocusBackupUsage,
  guardFocusBackupAuthorization, normalizeFocusBackupQuote }
  from '../public/nova/muse-source-openbox-efunds-focus-guard.mjs';

const NOW = Date.parse('2026-12-19T10:00:00+08:00');
const evidence = (extra = {}) => ({
  ownerRegistered: true, keyConfigured: true, freeTierOnly: true,
  termsAllowSystemUse: true, termsAllowDisplay: true,
  termsAllowCache: false, intradayVerified: true,
  quoteTimeVerified: true, officialSkillInstalled: true,
  verifiedAt: NOW - 86400e3, expiresAt: NOW + 30 * 86400e3, ...extra,
});
const codes = (n) => Array.from({ length: n },
  (_, i) => String(600000 + i));

test('注册表: 两源 pending-owner、只报价、主力等字段禁填', () => {
  for (const p of Object.values(FOCUS_BACKUP_PROVIDERS)) {
    assert.equal(p.readiness, 'pending-owner');
    assert.deepEqual([...p.allowedFields], ['quote']);
    assert.ok(p.forbiddenFields.includes('mainForce'));
  }
  assert.equal(FOCUS_BACKUP_PROVIDERS['openbox-mcp'].independenceDefault,
    'unproven');
  assert.equal(FOCUS_BACKUP_PROVIDERS['efunds-indexhub'].batchMaxVerified,
    false);
});

test('额度测算: 易方达50只60秒=240次/日可行、15秒=960超额;开合15秒=960积分内', () => {
  const e60 = planFocusBackupUsage('efunds-indexhub',
    { symbolCount: 50, intervalSec: 60 });
  assert.equal(e60.projectedDailyCalls, 240);
  assert.equal(e60.withinQuota, true);
  const e15 = planFocusBackupUsage('efunds-indexhub',
    { symbolCount: 50, intervalSec: 15 });
  assert.equal(e15.projectedDailyCalls, 960);
  assert.equal(e15.withinQuota, false);
  assert.equal(e15.minIntervalSec, 29); // ceil(14400/500)
  const o15 = planFocusBackupUsage('openbox-mcp',
    { symbolCount: 50, intervalSec: 15 });
  assert.equal(o15.projectedDailyCalls, 960);
  assert.equal(o15.withinQuota, true);
  // 当日已用计入: 已用 300 时易方达 60 秒轮询也超剩余 200
  assert.equal(planFocusBackupUsage('efunds-indexhub',
    { symbolCount: 50, intervalSec: 60, usedToday: 300 }).withinQuota, false);
  assert.equal(planFocusBackupUsage('nope', { symbolCount: 1 }).status,
    'undetermined');
  assert.equal(planFocusBackupUsage('openbox-mcp',
    { symbolCount: 0 }).status, 'invalid');
});

test('无证据默认 pending-owner, 不冒充已接通; 字符串真值不算证据', () => {
  const r = guardFocusBackupAuthorization('efunds-indexhub',
    { symbols: codes(10), intervalSec: 60 }, {}, { now: NOW });
  assert.equal(r.status, 'pending-owner');
  assert.equal(r.usable, false);
  assert.ok(r.missingEvidence.includes('evidence-missing:ownerRegistered'));
  const fake = guardFocusBackupAuthorization('openbox-mcp',
    { symbols: codes(10), intervalSec: 60 },
    evidence({ ownerRegistered: 'yes', keyConfigured: 1 }), { now: NOW });
  assert.equal(fake.status, 'pending-owner');
});

test('证据齐全: 易方达放行独立重点备用; 开合上游未证只算交叉校验', () => {
  const e = guardFocusBackupAuthorization('efunds-indexhub',
    { symbols: codes(50), intervalSec: 60, transport: 'official-api-client' },
    evidence(), { now: NOW });
  assert.equal(e.status, 'allowed');
  assert.equal(e.usable, true);
  assert.equal(e.countsAsIndependentBackup, true);
  assert.equal(e.role, 'independent-focus-backup');
  assert.equal(e.constraints.cacheAllowed, false);
  assert.ok(e.warnings.includes('cache-not-authorized-do-not-persist-quotes'));
  assert.ok(e.warnings.includes('stock-batch-50-assumed-unverified'));

  const o = guardFocusBackupAuthorization('openbox-mcp',
    { symbols: codes(50), intervalSec: 60 }, evidence(), { now: NOW });
  assert.equal(o.status, 'allowed');
  assert.equal(o.independence, 'unproven');
  assert.equal(o.countsAsIndependentBackup, false);
  assert.equal(o.role, 'unproven-upstream-crosscheck');

  const ov = guardFocusBackupAuthorization('openbox-mcp',
    { symbols: codes(50), intervalSec: 60 },
    evidence({ upstreamVerified: true, upstreamIndependent: true }),
    { now: NOW });
  assert.equal(ov.independence, 'independent-verified');
  assert.equal(ov.countsAsIndependentBackup, true);
  const os = guardFocusBackupAuthorization('openbox-mcp',
    { symbols: codes(50), intervalSec: 60 },
    evidence({ upstreamVerified: true, upstreamIndependent: false }),
    { now: NOW });
  assert.equal(os.independence, 'same-upstream-verified');
  assert.equal(os.countsAsIndependentBackup, false);
});

test('硬拒: 会员工具/主力字段/付费档/易方达直连/非报价端点', () => {
  const member = guardFocusBackupAuthorization('openbox-mcp',
    { symbols: codes(5), tool: 'openbox_stock_capital_board' },
    evidence(), { now: NOW });
  assert.equal(member.status, 'denied');
  assert.ok(member.reasons.includes('member-tool-not-free'));
  for (const f of ['mainForce', 'riseSpeed', 'stockAnomaly', 'orderBook5']) {
    const r = guardFocusBackupAuthorization('efunds-indexhub',
      { symbols: codes(5), fields: [f] }, evidence(), { now: NOW });
    assert.equal(r.status, 'denied', f);
  }
  assert.equal(guardFocusBackupAuthorization('openbox-mcp',
    { symbols: codes(5), tier: 'member' }, evidence(), { now: NOW }).status,
    'denied');
  const direct = guardFocusBackupAuthorization('efunds-indexhub',
    { symbols: codes(5), transport: 'direct-https' }, evidence(),
    { now: NOW });
  assert.equal(direct.status, 'denied');
  assert.ok(direct.reasons.includes(
    'direct-http-refused-official-api-client-only'));
  assert.equal(guardFocusBackupAuthorization('efunds-indexhub',
    { symbols: codes(5), endpoint: 'quote/etf/list' }, evidence(),
    { now: NOW }).status, 'denied');
  assert.equal(guardFocusBackupAuthorization('openbox-mcp',
    { symbols: codes(5), purpose: 'full-market' }, evidence(),
    { now: NOW }).status, 'denied');
});

test('硬拒: 密钥材料传入不回显; Key 进 URL 拒', () => {
  const r = guardFocusBackupAuthorization('openbox-mcp',
    { symbols: codes(5), apiKey: 'SHOULD-NOT-ECHO' }, evidence(),
    { now: NOW });
  assert.equal(r.status, 'denied');
  assert.ok(!JSON.stringify(r).includes('SHOULD-NOT-ECHO'));
  const nested = guardFocusBackupAuthorization('efunds-indexhub',
    { symbols: codes(5) }, evidence({ auth: { token: 'SHOULD-NOT-ECHO' } }),
    { now: NOW });
  assert.equal(nested.status, 'denied');
  assert.ok(!JSON.stringify(nested).includes('SHOULD-NOT-ECHO'));
  assert.equal(guardFocusBackupAuthorization('openbox-mcp',
    { symbols: codes(5), keyInUrl: true }, evidence(), { now: NOW }).status,
    'denied');
});

test('超重点上限只保留不淘汰; 重复去重; 坏代码拒; 额度超限拒', () => {
  const over = guardFocusBackupAuthorization('openbox-mcp',
    { symbols: codes(51), intervalSec: 60 }, evidence(), { now: NOW });
  assert.equal(over.status, 'retained-not-for-focus');
  assert.equal(over.retained, true);
  assert.equal(over.usable, false);
  const dup = guardFocusBackupAuthorization('efunds-indexhub',
    { symbols: ['600519.SH', '600519', '000001.SZ'], intervalSec: 60 },
    evidence(), { now: NOW });
  assert.equal(dup.status, 'allowed');
  assert.equal(dup.symbolCount, 2);
  assert.ok(dup.warnings.includes('duplicate-symbols-deduped'));
  assert.equal(guardFocusBackupAuthorization('openbox-mcp',
    { symbols: ['ABC'] }, evidence(), { now: NOW }).status, 'denied');
  const quota = guardFocusBackupAuthorization('efunds-indexhub',
    { symbols: codes(50), intervalSec: 15 }, evidence(), { now: NOW });
  assert.equal(quota.status, 'denied');
  assert.ok(quota.reasons.includes('free-quota-exceeded'));
  assert.equal(quota.plan.minIntervalSec, 29);
});

test('证据过期/未来核验: 过期待复验, 未来时刻硬拒', () => {
  const expired = guardFocusBackupAuthorization('efunds-indexhub',
    { symbols: codes(5), intervalSec: 60 },
    evidence({ expiresAt: NOW - 1 }), { now: NOW });
  assert.equal(expired.status, 'pending-owner');
  assert.ok(expired.missingEvidence.includes(
    'evidence-expired-reverify-required'));
  assert.equal(guardFocusBackupAuthorization('openbox-mcp',
    { symbols: codes(5), intervalSec: 60 },
    evidence({ verifiedAt: NOW + 86400e3 }), { now: NOW }).status, 'denied');
});

test('报价归一: 新鲜行标注口径, 缺失不填零, 涨跌幅单位未验原样保留', () => {
  const e = normalizeFocusBackupQuote('efunds-indexhub',
    { stockCode: '600519', lastPrice: 1400, changeRate: 0.01,
      quoteTime: NOW - 30e3 }, { now: NOW, expectedCode: '600519' });
  assert.equal(e.status, 'ok');
  assert.equal(e.kind, 'native-as-reported');
  assert.equal(e.changeRateUnit, 'unverified-as-reported');
  assert.equal(e.mainForceNet, null);
  assert.ok(e.missing.includes('mainForceNet'));
  const o = normalizeFocusBackupQuote('openbox-mcp',
    { code: '000001.SZ', price: 11, quoteTs: (NOW - 10e3) / 1000 },
    { now: NOW });
  assert.equal(o.status, 'ok');
  assert.equal(o.kind, 'vendor-calculated');
  assert.equal(o.independence, 'unproven');
  assert.equal(o.countsAsIndependentBackup, false);
  assert.equal(o.changeRate, null);
});

test('报价归一拒绝: 串股/主力误标/过期/未来/无时刻/价格缺失/拒绝信封', () => {
  const row = { code: '600519', price: 10, quoteTs: NOW };
  assert.equal(normalizeFocusBackupQuote('openbox-mcp', row,
    { now: NOW, expectedCode: '000001' }).note,
    'code-mismatch-not-this-stock');
  assert.equal(normalizeFocusBackupQuote('efunds-indexhub',
    { ...row, mainForceNet: 1e8 }, { now: NOW }).status, 'invalid');
  assert.equal(normalizeFocusBackupQuote('openbox-mcp',
    { ...row, quoteTs: NOW - 3600e3 }, { now: NOW }).note, 'quote-stale');
  assert.equal(normalizeFocusBackupQuote('openbox-mcp',
    { ...row, quoteTs: NOW + 3600e3 }, { now: NOW }).note,
    'quote-ts-in-future');
  assert.equal(normalizeFocusBackupQuote('openbox-mcp',
    { code: '600519', price: 10 }, { now: NOW }).status, 'undetermined');
  assert.equal(normalizeFocusBackupQuote('openbox-mcp',
    { code: '600519', price: 0, quoteTs: NOW }, { now: NOW }).status,
    'undetermined');
  assert.equal(normalizeFocusBackupQuote('openbox-mcp',
    { ...row, ok: false }, { now: NOW }).status, 'undetermined');
  assert.equal(normalizeFocusBackupQuote('nope', row, { now: NOW }).status,
    'undetermined');
});
