import {payloadRejection} from './muse-wiring-state.mjs';
// 四域分类门（22池/十四条件/六形态/36规则，2026-12-19）。
// 背景（最新代码核对，batch81 后）：
// - 22池 poolBoard（muse-wiring-shell）逐池状态已分 ready/empty/
//   missing/stale/forbidden/simulated/error/locked，但无整域
//   完整性汇总，下游易把「有池 ready」误读为 22 池齐全。
// - 十四 recheckFourteen 已独立复算并拦截 fourteenView 过报，
//   但 evidenceBoard 的 conditions 仍误用 strategy36 状态。
// - 六形态 computePatterns6 可复算结构指标，无策略 spec 时
//   patterns6Evidence 全 unknown，不得判形态命中。
// - 36规则 strategy36View 仅 1 条 evaluation 也判 ready，
//   未核 catalog/evaluations 是否恰 36、id 唯一且两边一致；
//   research_candidate 永不升级正式 hit。
// 本模块为纯函数分类门：只吃已算好的四域结果（poolBoard 数组 /
// recheckFourteen 结果 / computePatterns6 结果+可选证据 /
// strategy36View 结果），不发请求、不改共享文件、不设阈值、
// 不升级裁决。complete 仅指「分类完整可判」，不等于正式签收；
// 正式签收仍归主工程。剩余项按规范全集计算，不按返回数凑满。

export const POOLS22_NAMES = Object.freeze([
  '系统精选', '量化发现', '竞价引力', '盘中动量', '一进二', '二进三',
  '连板接力', '异动轨迹', '十四条件', '重点跟踪', '全部命中', '趋势轨道',
  '形态前沿', '全市场扫描', '稳态上行', '小阳线', '蓄势池', '补涨链',
  '涨停图谱', '洗盘观察', '封板前哨', '短线信号',
]);
export const PATTERNS6_NAMES = Object.freeze([
  'N字反转', '倍量过左峰', '均线粘合', '箱体突破', '老鸭头', '强势趋势',
]);
const RULE_STATUSES = new Set([
  'research_candidate', 'not_matched', 'insufficient_data', 'disabled', 'matched',
]);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const poolNo = name => {
  const i = POOLS22_NAMES.indexOf(name);
  return i < 0 ? null : `POOL${String(i + 1).padStart(2, '0')}`;
};

function classifyPools(board) {
  if (!Array.isArray(board) || board.length === 0)
    return { domain: 'pools22', status: 'missing', total: 22, judged: 0,
      counts: {}, remaining: POOLS22_NAMES.map(n => ({ id: poolNo(n), pool: n, state: 'missing' })),
      issues: ['poolBoard-missing'] };
  const issues = [], counts = {}, seenId = new Set(), seenPool = new Set();
  const byPool = new Map();
  for (const p of board) {
    if (!isObj(p) || typeof p.pool !== 'string' || !p.pool) { issues.push('pool-unnamed'); continue; }
    if (seenPool.has(p.pool)) issues.push(`pool-duplicate:${p.pool}`);
    seenPool.add(p.pool);
    if (p.id != null) {
      if (seenId.has(p.id)) issues.push(`pool-id-duplicate:${p.id}`);
      seenId.add(p.id);
    }
    if (!POOLS22_NAMES.includes(p.pool)) issues.push(`pool-unknown:${p.pool}`);
    else if (!byPool.has(p.pool)) byPool.set(p.pool, p);
    counts[p.state ?? 'unknown'] = (counts[p.state ?? 'unknown'] ?? 0) + 1;
    // ready/empty 必须带行数组且 count 与行数一致，否则不计可判
    if ((p.state === 'ready' || p.state === 'empty') &&
        (!Array.isArray(p.rows) || p.count !== p.rows.length ||
         (p.state === 'ready') !== (p.rows.length > 0)))
      issues.push(`pool-rows-count-mismatch:${p.pool}`);
  }
  const remaining = [], judgedPools = [];
  for (const name of POOLS22_NAMES) {
    const p = byPool.get(name);
    const ok = p && (p.state === 'ready' || p.state === 'empty') &&
      Array.isArray(p.rows) && p.count === p.rows.length &&
      (p.state === 'ready') === (p.rows.length > 0);
    if (ok) judgedPools.push(name);
    else remaining.push({ id: poolNo(name), pool: name, state: p?.state ?? 'missing' });
  }
  const blocked = remaining.some(r => ['simulated', 'error', 'forbidden', 'locked'].includes(r.state));
  const status = issues.length ? 'partial'
    : remaining.length === 0 ? 'complete'
    : judgedPools.length === 0 ? (blocked ? 'blocked' : 'missing') : 'partial';
  return { domain: 'pools22', status, total: 22, judged: judgedPools.length,
    counts, remaining, issues };
}

function classifyFourteen(r) {
  if (!isObj(r) || r.status === 'missing')
    return { domain: 'fourteen', status: 'missing', total: 14, judged: 0,
      remaining: Array.from({ length: 14 }, (_, i) => ({ id: `fourteen-${i + 1}`, state: 'missing' })),
      issues: ['fourteen-recheck-missing'] };
  const items = Array.isArray(r.items) ? r.items : [];
  const issues = [...(Array.isArray(r.issues) ? r.issues : [])];
  const seen = new Set();
  for (const it of items) {
    if (!Number.isInteger(it?.i) || it.i < 1 || it.i > 14) issues.push(`fourteen-i-invalid:${it?.i}`);
    else if (seen.has(it.i)) issues.push(`fourteen-i-duplicate:${it.i}`);
    else seen.add(it.i);
  }
  const judged = fin(r.judged) ? r.judged : 0;
  if (r.hit + r.miss !== judged) issues.push('fourteen-hit-miss-judged-mismatch');
  const remaining = [];
  for (let i = 1; i <= 14; i++) {
    const it = items.find(x => x?.i === i);
    if (!it || it.recomputed === 'unknown' || !['hit', 'miss'].includes(it.recomputed))
      remaining.push({ id: `fourteen-${i}`, state: it?.recomputed ?? 'missing' });
  }
  const complete = r.status === 'ok' && r.total === 14 && judged === 14 &&
    remaining.length === 0 && !r.viewOverclaims;
  const status = complete ? 'complete'
    : r.status === 'invalid' || r.status === 'simulated' ? 'blocked'
    : judged > 0 || items.length ? 'partial' : 'missing';
  return { domain: 'fourteen', status, total: 14, judged,
    hit: r.hit ?? null, miss: r.miss ?? null, unknown: r.unknown ?? null,
    viewOverclaims: r.viewOverclaims === true, remaining, issues };
}

function classifyPatterns6(r, evidence) {
  if (!isObj(r) || r.status === 'missing')
    return { domain: 'patterns6', status: 'missing', total: 6, judged: 0,
      remaining: PATTERNS6_NAMES.map(n => ({ id: `pattern-${n}`, state: 'missing' })),
      issues: ['patterns6-missing'] };
  const issues = [];
  const pats = Array.isArray(r.patterns) ? r.patterns : [];
  if (pats.length !== 6) issues.push(`patterns6-count-${pats.length}-not-6`);
  pats.forEach((p, i) => {
    if (p?.name !== PATTERNS6_NAMES[i]) issues.push(`patterns6-name-mismatch:${i}:${p?.name ?? 'null'}`);
  });
  const withMetrics = pats.filter(p => isObj(p?.metrics)).length;
  // 证据可判须恰 6 条、id 对应六形态、value/op/threshold 齐全；
  // 无证据（无 spec）时指标齐全也只到 partial，不判命中。
  let judged = 0;
  if (Array.isArray(evidence)) {
    const seen = new Set();
    for (const e of evidence) {
      if (!isObj(e) || seen.has(e.id)) { issues.push(`patterns6-evidence-duplicate:${e?.id}`); continue; }
      seen.add(e.id);
      if (PATTERNS6_NAMES.some(n => e.id === `pattern-${n}`) &&
          fin(e.value) && ['>=', '>', '<=', '<', '=='].includes(e.op) && fin(e.threshold))
        judged++;
    }
  }
  const remaining = PATTERNS6_NAMES.filter((n, i) =>
    !isObj(pats[i]?.metrics) || judged < 6)
    .map(n => ({ id: `pattern-${n}`,
      state: !isObj(pats[PATTERNS6_NAMES.indexOf(n)]?.metrics) ? 'metrics-missing'
        : 'no-spec-unknown' }));
  const complete = r.status === 'ok' && withMetrics === 6 && judged === 6 && issues.length === 0;
  const status = complete ? 'complete'
    : r.status === 'invalid' || r.status === 'simulated' ? 'blocked'
    : withMetrics > 0 || pats.length ? 'partial' : 'missing';
  return { domain: 'patterns6', status, total: 6, judged,
    withMetrics, stale: r.status === 'stale', remaining: complete ? [] : remaining, issues };
}

function classifyRules36(v) {
  if (!isObj(v) || v.state === 'missing' || v.state === 'not_run')
    return { domain: 'rules36', status: 'missing', total: 36, judged: 0,
      formalHit: null, remaining: [{ id: 'rules36-catalog', state: v?.state ?? 'missing' }],
      issues: ['rules36-not-run-or-missing'] };
  if (['simulated', 'error', 'identity_mismatch'].includes(v.state))
    return { domain: 'rules36', status: 'blocked', total: 36, judged: 0,
      formalHit: null, remaining: [{ id: 'rules36-all', state: v.state }],
      issues: [`rules36-${v.state}`] };
  const issues = [];
  const catalog = Array.isArray(v.catalog) ? v.catalog : [];
  const evals = Array.isArray(v.evaluations) ? v.evaluations : [];
  if (v.catalogCount !== 36 || catalog.length !== 36)
    issues.push(`rules36-catalog-${catalog.length}-not-36`);
  if (evals.length !== 36) issues.push(`rules36-evaluations-${evals.length}-not-36`);
  const catIds = new Set(), evalIds = new Set();
  for (const c of catalog) {
    if (c?.id == null || c.id === '') issues.push('rules36-catalog-id-empty');
    else if (catIds.has(c.id)) issues.push(`rules36-catalog-duplicate:${c.id}`);
    else catIds.add(c.id);
  }
  for (const e of evals) {
    if (e?.id == null || e.id === '') issues.push('rules36-evaluation-id-empty');
    else if (evalIds.has(e.id)) issues.push(`rules36-evaluation-duplicate:${e.id}`);
    else evalIds.add(e.id);
    if (!RULE_STATUSES.has(e?.status)) issues.push(`rules36-status-unknown:${e?.id}:${e?.status}`);
  }
  for (const id of catIds) if (!evalIds.has(id)) issues.push(`rules36-catalog-without-evaluation:${id}`);
  for (const id of evalIds) if (!catIds.has(id)) issues.push(`rules36-evaluation-without-catalog:${id}`);
  const c = isObj(v.counts) ? v.counts : {};
  const sum = ['researchCandidate', 'notMatched', 'insufficient', 'disabled']
    .reduce((s, k) => s + (fin(c[k]) ? c[k] : 0), 0);
  // matched 旧状态不进 counts 四列，sum 可小于 total；但不得大于
  if (fin(c.total) && c.total !== evals.length) issues.push('rules36-counts-total-mismatch');
  if (sum > evals.length) issues.push('rules36-counts-sum-exceeds-evaluations');
  const remaining = evals
    .filter(e => e?.status === 'insufficient_data' || !RULE_STATUSES.has(e?.status))
    .map(e => ({ id: `rule-${e?.id ?? 'unknown'}`, state: e?.status ?? 'missing' }));
  if (evals.length < 36)
    remaining.push({ id: 'rules36-missing-evaluations', state: `${36 - evals.length}-missing` });
  const complete = v.state === 'ready' && issues.length === 0;
  return { domain: 'rules36', status: complete ? 'complete' : 'partial',
    total: 36, judged: evals.length, counts: v.counts ?? null,
    // 研究口径铁律：research_candidate/matched 均不升级正式 hit
    formalHit: null, viewOverclaims: v.state === 'ready' && !complete,
    remaining, issues };
}

export function classifyFourDomains(input = {}) {
  // Domain states describe independent results. A rejected wrapper,
  // however, must never count its nested results as complete.
  const {poolBoard,fourteenRecheck,patterns6,patterns6Evidence,strategy36View,...envelope} =
    isObj(input) ? input : {};
  const rejected = payloadRejection(envelope);
  const src = rejected ? {} : {poolBoard,fourteenRecheck,patterns6,patterns6Evidence,strategy36View};
  const domains = [
    classifyPools(src.poolBoard),
    classifyFourteen(src.fourteenRecheck),
    classifyPatterns6(src.patterns6, src.patterns6Evidence),
    classifyRules36(src.strategy36View),
  ];
  const completeCount = domains.filter(d => d.status === 'complete').length;
  const status = rejected ? 'blocked' : completeCount === 4 ? 'complete'
    : domains.every(d => d.status === 'missing') ? 'missing'
    : domains.some(d => d.status === 'blocked') && completeCount === 0 &&
        domains.every(d => d.status === 'blocked' || d.status === 'missing') ? 'blocked'
    : 'partial';
  return {
    status, completeDomains: completeCount, totalDomains: 4,
    domains,
    remaining: domains.flatMap(d => d.remaining.map(r => ({ domain: d.domain, ...r }))),
    note: 'complete 仅指分类完整可判，不等于正式签收；研究候选不升级 hit，无 spec 形态不判命中',
  };
}
