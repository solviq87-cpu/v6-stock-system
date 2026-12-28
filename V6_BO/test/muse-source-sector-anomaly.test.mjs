import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateSectorAnomalies, parseSectorTimestamp,
  SECTOR_SOURCES } from '../public/nova/muse-source-sector-anomaly.mjs';

const T = Date.parse('2026-12-19T10:30:00+08:00');
const rec = (over = {}) => ({ source: 'sina', name: '半导体',
  taxonomy: 'industry', changePct: 4.2, asOf: T, ...over });

test('三源一致:共识中位数+覆盖来源+四榜排名+异动事件confirmed', () => {
  const r = aggregateSectorAnomalies([
    rec({ riseSpeed: 0.8, limitUpCount: 6, fundNetInflow: 3e8,
      leader: { code: 'sh688001', name: '甲股', changePct: 10 } }),
    rec({ source: 'eastmoney-clist', changePct: 4.4, riseSpeed: 0.9,
      limitUpCount: 6, fundNetInflow: 3.2e8,
      leaderCode: '688001', leaderName: '甲股', leaderChangePct: 9.9 }),
    rec({ source: '扶摇', changePct: 4.3 }),
    rec({ name: '银行', source: 'eastmoney', changePct: -1.2 }),
  ], { now: T + 60000 });
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.summary.sourcesPresent, [...SECTOR_SOURCES]);
  const g = r.groups.find(x => x.name === '半导体');
  assert.equal(g.changePct, 4.3);
  assert.equal(g.metrics.changePct.corroboration, 'multi-source');
  assert.equal(g.metrics.changePct.min, 4.2);
  assert.equal(g.metrics.changePct.max, 4.4);
  assert.deepEqual(g.metrics.fundNetInflow.missingSources, ['fuyao']);
  assert.equal(g.fundNetInflow, 3.1e8); // 有则用,两源中位数
  assert.equal(g.leader.code, 'sh688001');
  assert.equal(g.leader.changePct, 9.95);
  assert.equal(r.rankings.byChangePct[0].name, '半导体');
  assert.equal(r.rankings.byChangePct[0].rank, 1);
  assert.equal(r.rankings.byLimitUpCount[0].value, 6);
  assert.equal(r.rankings.byFundNetInflow[0].value, 3.1e8);
  assert.ok(Math.abs(r.rankings.byRiseSpeed[0].value - 0.85) < 1e-9);
  const types = r.events.filter(e => e.sectorName === '半导体')
    .map(e => e.type);
  for (const t of ['surge', 'fast-rise', 'limit-up-cluster',
    'fund-resonance', 'leader-strong'])
    assert.ok(types.includes(t), t);
  assert.ok(r.events.every(e => e.confirmed && !e.provisional));
  assert.equal(r.summary.up, 1);
  assert.equal(r.summary.down, 1);
});

test('异源冲突不合并冒充:涨幅差超容差consensus=null/原值并列/退榜/不发surge', () => {
  const r = aggregateSectorAnomalies([
    rec({ changePct: 5.0 }),
    rec({ source: 'eastmoney', changePct: 1.0 }),
  ], { now: T });
  const g = r.groups[0];
  assert.equal(g.changePct, null);
  assert.equal(g.metrics.changePct.corroboration, 'conflict');
  assert.deepEqual(g.metrics.changePct.values.map(v => v.value), [5.0, 1.0]);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].metric, 'changePct');
  assert.equal(r.rankings.byChangePct.length, 0);
  assert.ok(!r.events.some(e => e.type === 'surge'));
  assert.ok(r.events.some(e => e.type === 'source-conflict' && !e.confirmed));
  assert.equal(r.summary.unknownDirection, 1);
  assert.equal(r.status, 'partial');
});

test('涨停家数/资金符号/领涨股代码冲突分别登记,互不污染其它指标', () => {
  const r = aggregateSectorAnomalies([
    rec({ limitUpCount: 5, fundNetInflow: 2e8,
      leader: { code: 'sh600001', name: '甲', changePct: 10 } }),
    rec({ source: 'fuyao', changePct: 4.3, limitUpCount: 2,
      fundNetInflow: -1e8,
      leader: { code: 'sz000002', name: '乙', changePct: 10 } }),
  ], { now: T });
  const g = r.groups[0];
  assert.equal(g.changePct, 4.25); // 涨幅一致仍给共识
  assert.equal(g.limitUpCount, null);
  assert.equal(g.fundNetInflow, null);
  assert.equal(g.leader, null);
  assert.match(g.leaderConflict, /领涨股/);
  assert.deepEqual(r.conflicts.map(c => c.metric).sort(),
    ['fundNetInflow', 'leader', 'limitUpCount']);
  assert.equal(r.rankings.byLimitUpCount.length, 0);
  assert.ok(r.events.some(e => e.type === 'surge'));
  assert.ok(!r.events.some(e => e.type === 'limit-up-cluster'));
});

test('无时点降级:整组无时点不进实时榜,事件provisional且降档', () => {
  const r = aggregateSectorAnomalies([
    rec({ asOf: undefined, changePct: 6.0, receivedAt: T }),
    rec({ name: '医药', changePct: 2.0 }),
  ], { now: T });
  const g = r.groups.find(x => x.name === '半导体');
  assert.equal(g.degraded, true);
  assert.deepEqual(g.degradeReasons, ['missing']); // receivedAt 不冒充时点
  assert.ok(!r.rankings.byChangePct.some(x => x.name === '半导体'));
  assert.equal(r.rankings.degradedByChangePct[0].name, '半导体');
  const ev = r.events.find(e => e.type === 'surge');
  assert.equal(ev.confirmed, false);
  assert.equal(ev.provisional, true);
  assert.equal(ev.severity, 'medium'); // high 降一档
  assert.equal(r.status, 'partial');
});

test('组内有带时点源时无时点源只作附带证据,不参与共识', () => {
  const r = aggregateSectorAnomalies([
    rec({ changePct: 4.0 }),
    rec({ source: 'eastmoney', changePct: 9.9, asOf: undefined }),
  ], { now: T });
  const g = r.groups[0];
  assert.equal(g.degraded, false);
  assert.equal(g.hasUntimedSource, true);
  assert.equal(g.changePct, 4.0); // 无时点 9.9 未污染共识,也不判冲突
  assert.equal(r.conflicts.length, 0);
  assert.equal(g.sources.find(s => s.source === 'eastmoney')
    .inConsensusBasis, false);
});

test('仅日期/过期/未来时点均降级;不给now不臆测新鲜度', () => {
  const day = aggregateSectorAnomalies(
    [rec({ asOf: '2026-12-19' })], { now: T });
  assert.deepEqual(day.groups[0].degradeReasons, ['day-only']);
  const stale = aggregateSectorAnomalies([rec()], { now: T + 16 * 60000 });
  assert.deepEqual(stale.groups[0].degradeReasons, ['stale']);
  const future = aggregateSectorAnomalies([rec()], { now: T - 3600000 });
  assert.deepEqual(future.groups[0].degradeReasons, ['future']);
  const noNow = aggregateSectorAnomalies([rec({ asOf: T - 86400000 })]);
  assert.equal(noNow.groups[0].degraded, false);
});

test('跨源时点错位超5分钟:不判冲突也不给共识(time-skew)', () => {
  const r = aggregateSectorAnomalies([
    rec({ changePct: 1.0, asOf: T }),
    rec({ source: 'eastmoney', changePct: 5.0, asOf: T + 10 * 60000 }),
  ], { now: T + 10 * 60000 });
  const g = r.groups[0];
  assert.equal(g.timeSkew, true);
  assert.equal(g.changePct, null);
  assert.equal(g.metrics.changePct.corroboration, 'time-skew');
  assert.equal(r.conflicts.length, 0);
  assert.equal(r.rankings.byChangePct.length, 0);
});

test('同源多条取最新;同时点数值不一致整源退出共识', () => {
  const latest = aggregateSectorAnomalies([
    rec({ changePct: 1.0, asOf: T - 600000 }),
    rec({ changePct: 4.0, asOf: T }),
  ], { now: T });
  assert.equal(latest.groups[0].changePct, 4.0);
  assert.equal(latest.groups[0].sources[0].supersededCount, 1);

  const dup = aggregateSectorAnomalies([
    rec({ changePct: 4.0 }),
    rec({ changePct: 1.0 }),
    rec({ source: 'fuyao', changePct: 4.1 }),
  ], { now: T });
  const g = dup.groups[0];
  assert.equal(g.changePct, 4.1); // 仅扶摇进共识,新浪冲突源退出
  assert.equal(g.metrics.changePct.corroboration, 'single-source');
  assert.ok(dup.conflicts.some(c => c.metric === 'duplicate'));
});

test('同名不同taxonomy拆组不硬合并;未知taxonomy不塞入任一组', () => {
  const r = aggregateSectorAnomalies([
    rec({ name: '新能源', taxonomy: 'industry', changePct: 2.0 }),
    rec({ name: '新能源', taxonomy: '概念', source: 'eastmoney',
      changePct: 6.0 }),
    rec({ name: '新能源', taxonomy: undefined, source: 'fuyao',
      changePct: 3.0 }),
  ], { now: T });
  assert.equal(r.groups.length, 3);
  assert.ok(r.groups.every(g => g.taxonomySplit));
  assert.deepEqual(r.groups.map(g => g.changePct).sort(), [2, 3, 6]);
});

test('缺失指标不填零:无资金/涨速/涨停时为null且不入对应榜', () => {
  const r = aggregateSectorAnomalies([rec()], { now: T });
  const g = r.groups[0];
  assert.equal(g.riseSpeed, null);
  assert.equal(g.limitUpCount, null);
  assert.equal(g.fundNetInflow, null);
  assert.equal(g.metrics.fundNetInflow.corroboration, 'missing');
  assert.equal(r.rankings.byFundNetInflow.length, 0);
  assert.ok(!r.events.some(e => e.type === 'fund-resonance'));
});

test('非法记录拒绝登记不静默丢弃:未知源/字符串涨幅/超域/无名', () => {
  const r = aggregateSectorAnomalies([
    rec(),
    rec({ source: 'tencent' }),
    rec({ name: '医药', changePct: '4.2' }),
    rec({ name: '医药', changePct: 99 }),
    rec({ name: '  ' }),
    null,
  ], { now: T });
  assert.equal(r.summary.acceptedCount, 1);
  assert.equal(r.summary.rejectedCount, 5);
  assert.equal(r.status, 'partial');
  assert.equal(aggregateSectorAnomalies('nope').status, 'invalid');
  assert.equal(aggregateSectorAnomalies([]).status, 'missing');
  assert.equal(aggregateSectorAnomalies([null]).status, 'invalid');
});

test('可选字段非法只弃字段并登记invalidFields,成交额不冒充资金', () => {
  const r = aggregateSectorAnomalies([
    rec({ riseSpeed: 'fast', limitUpCount: 3.5, amountYuan: 9e9,
      memberCount: 40 }),
  ], { now: T });
  const g = r.groups[0];
  assert.equal(g.riseSpeed, null);
  assert.equal(g.limitUpCount, null);
  assert.equal(g.fundNetInflow, null); // amountYuan 不是资金流
  assert.equal(g.sources[0].amountYuan, 9e9);
  assert.deepEqual(g.sources[0].invalidFields.sort(),
    ['limitUpCount', 'riseSpeed']);
  assert.equal(r.status, 'partial');
});

test('排名并列同名次(1,2,2,4),跌幅榜尾与plunge/fast-fall事件', () => {
  const mk = (name, changePct, extra = {}) =>
    rec({ name, changePct, ...extra });
  const r = aggregateSectorAnomalies([
    mk('甲板块', 5), mk('乙板块', 3), mk('丙板块', 3),
    mk('丁板块', -4, { riseSpeed: -0.7 }),
  ], { now: T });
  assert.deepEqual(r.rankings.byChangePct.map(x => x.rank), [1, 2, 2, 4]);
  assert.equal(r.rankings.byChangePct.at(-1).name, '丁板块');
  assert.ok(r.events.some(e => e.type === 'plunge' &&
    e.sectorName === '丁板块' && e.severity === 'medium'));
  assert.ok(r.events.some(e => e.type === 'fast-fall'));
});

test('阈值可覆盖且非法阈值不生效;容差可调', () => {
  const r = aggregateSectorAnomalies([rec({ changePct: 2.0 })],
    { now: T, thresholds: { surgePct: 1.5, plungePct: 'x' } });
  assert.ok(r.events.some(e => e.type === 'surge'));
  assert.equal(r.thresholds.plungePct, -3);
  const loose = aggregateSectorAnomalies([
    rec({ changePct: 5 }), rec({ source: 'fuyao', changePct: 4 }),
  ], { now: T, tolerancePct: 1.5 });
  assert.equal(loose.groups[0].changePct, 4.5);
});

test('时点解析:epoch秒/毫秒/ISO/裸时间按+08并标记/非法日期拒绝', () => {
  assert.equal(parseSectorTimestamp(T).ms, T);
  assert.equal(parseSectorTimestamp(Math.floor(T / 1000)).ms,
    Math.floor(T / 1000) * 1000);
  assert.equal(parseSectorTimestamp('2026-12-19T10:30:00+08:00').ms, T);
  const naive = parseSectorTimestamp('2026-12-19 10:30:00');
  assert.equal(naive.ms, T);
  assert.equal(naive.assumedTimezone, true);
  assert.equal(parseSectorTimestamp('2026-02-30'), null);
  assert.equal(parseSectorTimestamp('not-a-time'), null);
  assert.equal(parseSectorTimestamp(null), null);
  assert.equal(parseSectorTimestamp(0), null);
});

test('输入不被修改(纯函数)', () => {
  const input = [rec({ leader: { code: 'sh600001', name: '甲',
    changePct: 10 } })];
  const snapshot = JSON.stringify(input);
  aggregateSectorAnomalies(input, { now: T });
  assert.equal(JSON.stringify(input), snapshot);
});
