import {fetchSinaQuotes} from './muse-closure-batch4.mjs';
import {fuseQuotes} from './takeover-03.mjs';
import {runPipeline} from './muse-pipeline.mjs';
import {payloadRejection} from './muse-wiring-state.mjs';
import {fourteenView, strategy36View, paperView} from './muse-wiring-batch10.mjs';
import {hitReasons} from './muse-wiring-stock.mjs';

const INPUTS = [
  'patterns', 'fourteen', 'rules36', 'pools', 'bars', 'ledgerA', 'ledgerB',
  'positions', 'account', 'order', 'radar', 'series', 'notify',
  'reviewPrices', 'role', 'minutes'
];

// 第十七轮：只用候选页已取的真实回包组装核心链输入，不造数。
// poolsView 来自 poolBoard（/api/state + 池路由真实回包派生），仅
// ready/empty 池纳入；klineRows 来自 /api/kline，代码不一致整组丢弃。
// 第十八轮：十四条件接 /api/analyze 真实回包（fourteenView 已复算
// val/op/threshold，unknown 不造 value）；形态接 /api/v6/matches 命中
// 原因，但无时点/数值，pipeline 判 unknown 不冒充 hit。
// 第十九轮：rules36 接 /api/research/strategy36（research_candidate
// 是研究候选非正式命中，绝不转 hit；仅 not_matched 且 checks 复算
// 一致可判 miss，其余 unknown）；双账接 /api/paper + /api/paper/ledger
// （paperView ready 才纳入，两侧独立提取不互补，account 不造 verified）；
// 雷达接已取 /api/state 的 opportunityRadar.items（仅本股带时点事件，
// 无本股事件不冒充 radar ok）。
// 数值时点只认毫秒 epoch(>=1e12),秒级不猜单位判缺失
const epochMs = v => (Number.isFinite(v) && v >= 1e12) ? v
  : (typeof v === 'string' && v.includes('T') && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null);
const finOrNull = v => Number.isFinite(v) ? v : null;
function ledgerSide(acct) {
  if (!acct || typeof acct !== 'object') return null;
  const acc = acct.accounting && typeof acct.accounting === 'object' ? acct.accounting : {};
  const ce = acc.cashEvidence && typeof acc.cashEvidence === 'object' ? acc.cashEvidence : {};
  return {
    accountId: acct.accountId ?? ce.accountId ?? acc.accountId ?? null,
    date: ce.day ?? acc.day ?? null,
    revision: ce.revision ?? acc.revision ?? null,
    fingerprint: ce.fingerprint ?? acc.fingerprint ?? null,
    status: ce.status ?? acc.status ?? null,
    cash: finOrNull(acc.cash ?? acct.cash),
    availableCash: finOrNull(acc.availableCash),
    reservedCash: finOrNull(acc.reservedCash),
    equity: finOrNull(acct.equity ?? acc.equity),
    marketValue: finOrNull(acct.marketValue ?? acc.marketValue),
    positions: Array.isArray(acc.positions) ? acc.positions
      : Array.isArray(acct.positions) ? acct.positions : null
  };
}
export function deriveCoreInputs({ code, poolsView, klineRows, klineCode, klinePeriod,
  analyzePayload, analyzeCode, matchesPayload,
  strategy36Payload, strategy36Code, strategy36Date,
  paperPayload, ledgerPayload, statePayload } = {}) {
  const pools = {};
  const wired = [];
  const skipped = [];
  let ready = 0, empty = 0;
  if (Array.isArray(poolsView)) {
    for (const item of poolsView) {
      if (!item || typeof item.pool !== 'string' || !item.pool) { skipped.push('pool-unnamed'); continue; }
      if (item.state !== 'ready' && item.state !== 'empty') { skipped.push(`pool-${item.state ?? 'unknown'}:${item.pool}`); continue; }
      if (!Array.isArray(item.rows)) { skipped.push(`pool-rows-missing:${item.pool}`); continue; }
      if (Object.hasOwn(pools, item.pool)) { skipped.push(`pool-duplicate:${item.pool}`); continue; }
      const rows = item.rows
        .filter(r => r && typeof r === 'object')
        .map(r => {
          const own = r.date ?? r.tradeDate ?? r.day ?? null;
          // 行无自身日期不继承池日期判入池（防旧行冒充当日成员），
          // 池日期只作 poolTradeDate 展示字段。
          return {
            code: String(r.code ?? r.symbol ?? ''),
            date: own,
            dateSource: own ? 'row' : null,
            poolTradeDate: item.tradeDate ?? null
          };
        });
      pools[item.pool] = { rows, tradeDate: item.tradeDate ?? null };
      if (item.state === 'ready') ready++; else empty++;
    }
  }
  const poolCount = Object.keys(pools).length;
  if (poolCount) wired.push(`pools:${poolCount}池(ready${ready}/empty${empty})`);
  else skipped.push('pools:none-ready');

  let bars = null;
  if (klineCode !== code) skipped.push('bars:code-mismatch-or-unqueried');
  else if (klinePeriod !== 'day') skipped.push(`bars:period-${klinePeriod ?? 'unknown'}-not-daily`);
  else if (!Array.isArray(klineRows) || !klineRows.length) skipped.push('bars:none');
  else {
    const valid = klineRows.filter(r => r && /^\d{4}-\d{2}-\d{2}$/.test(r.date ?? '') &&
      ['open', 'high', 'low', 'close'].every(k => Number.isFinite(r[k]) && r[k] > 0));
    if (valid.length) {
      bars = valid.map(r => ({
        code, date: r.date, open: r.open, high: r.high, low: r.low,
        close: r.close, volume: Number.isFinite(r.volume) ? r.volume : null
      }));
      wired.push(`bars:${bars.length}根(/api/kline)`);
      if (valid.length < klineRows.length) skipped.push(`bars-invalid:${klineRows.length - valid.length}根`);
    } else skipped.push('bars:all-invalid');
  }
  let fourteen = null;
  if (analyzeCode !== code || !analyzePayload) skipped.push('fourteen:analyze-unqueried-or-code-mismatch');
  else {
    const view = fourteenView(analyzePayload, { code });
    if ((view.state === 'ready' || view.state === 'partial') && view.items.length) {
      fourteen = view.items.map(({ i, val, unknown, threshold, op, source, at, reason }) => ({
        code, id: `fourteen-${i}`,
        // pipeline noLookahead 只认数值时点，字符串时点会被误判未来
        time: Number.isFinite(at) ? at : (typeof at === 'string' && at.includes('T') && Number.isFinite(Date.parse(at)) ? Date.parse(at) : null),
        value: unknown ? null : val,
        threshold, op, source, basis: reason || source
      }));
      wired.push(`fourteen:${view.judged}/${view.total}可判(/api/analyze,${view.state})`);
    } else skipped.push(`fourteen:state-${view.state}`);
  }

  let patterns = null;
  const hits = matchesPayload ? hitReasons(matchesPayload, { code }) : [];
  const seenPattern = new Set();
  const patternItems = [];
  for (const h of hits) {
    const name = typeof h.pattern === 'string' ? h.pattern.trim() : null;
    if (!name || seenPattern.has(name)) continue;
    seenPattern.add(name);
    patternItems.push({ code, id: `pattern-${name}`, basis: h.reason ?? null });
  }
  if (patternItems.length) {
    patterns = patternItems;
    wired.push(`patterns:${patternItems.length}命中原因(/api/v6/matches,无时点数值未判)`);
  } else skipped.push(matchesPayload ? 'patterns:no-hit-record-not-miss' : 'patterns:matches-unqueried');

  let rules36 = null;
  if (strategy36Code !== code || !strategy36Payload) skipped.push('rules36:strategy36-unqueried-or-code-mismatch');
  else {
    const view = strategy36View(strategy36Payload, { code, date: strategy36Date });
    if ((view.state === 'ready' || view.state === 'partial') && view.evaluations.length) {
      const time = epochMs(view.asOf);
      const idCount = new Map();
      for (const e of view.evaluations) idCount.set(String(e.id ?? e.name ?? ''), (idCount.get(String(e.id ?? e.name ?? '')) || 0) + 1);
      rules36 = view.evaluations.map(e => {
        const checks = Array.isArray(e.checks) ? e.checks : [];
        const passCount = checks.filter(c => c.pass === true).length;
        const determinable = checks.length > 0 && checks.every(c => c.pass === true || c.pass === false);
        // 仅 not_matched 且复算确有未过项可判 miss；research_candidate
        // 全过也只是研究候选，value=null 判 unknown，不冒充正式 hit。
        const miss = e.status === 'not_matched' && determinable && passCount < checks.length && idCount.get(String(e.id ?? e.name ?? '')) === 1;
        return {
          code, id: `rule36-${e.id ?? e.name ?? 'unnamed'}`,
          time, value: miss ? passCount : null,
          threshold: checks.length || null, op: '==',
          basis: `strategy36:${e.id ?? ''}:${e.status ?? 'unknown'}`,
          source: '/api/research/strategy36'
        };
      });
      wired.push(`rules36:${view.counts.researchCandidate}研究候选/${view.counts.notMatched}未命中/${view.counts.insufficient}未判定/${view.counts.disabled}停用(/api/research/strategy36,研究口径不判正式hit)`);
    } else skipped.push(`rules36:state-${view.state}`);
  }

  let ledgerA = null, ledgerB = null, positions = null, account = null;
  if (!paperPayload || !ledgerPayload) skipped.push('ledger:paper-unqueried-or-view-role');
  else {
    const views = paperView(paperPayload, ledgerPayload);
    // 双账户都 ready 时取账日最新者,不让旧 pool 遮蔽新 pre
    const ready = views.filter(v => v.state === 'ready')
      .sort((a, b) => String(b.day ?? '').localeCompare(String(a.day ?? '')))[0];
    if (!ready) skipped.push(`ledger:not-ready(${views.map(v => `${v.key}:${v.state}`).join(',')})`);
    else {
      ledgerA = ledgerSide(paperPayload.paper?.[ready.key]);
      ledgerB = ledgerSide(ledgerPayload.paper?.[ready.key]);
      if (!ledgerA || !ledgerB || String(ledgerA.accountId) !== String(ready.accountId) ||
          String(ledgerB.accountId) !== String(ready.accountId)) {
        ledgerA = ledgerB = null;
        skipped.push('ledger:side-extract-mismatch');
      } else if ((ready.positions || []).some(p => p?.accountId != null && String(p.accountId) !== String(ready.accountId))) {
        ledgerA = ledgerB = null;
        skipped.push('ledger:position-account-cross');
      } else {
        positions = (ready.positions || []).map(p => ({ ...p, accountId: ready.accountId }));
        // 不造 verified：canTrade 由 pipeline 如实判 unverified。
        account = { accountId: ready.accountId, availableCash: ready.availableCash };
        wired.push(`ledger:${ready.key}双账对账一致(/api/paper+/api/paper/ledger,持仓${positions.length}行)`);
      }
    }
  }

  let radar = null;
  const radarItems = statePayload?.opportunityRadar?.items;
  if (!Array.isArray(radarItems)) skipped.push('radar:state-opportunityRadar-unqueried');
  else {
    const own = radarItems
      .filter(e => e && String(e.code ?? e.symbol ?? '') === code &&
        typeof (e.type ?? e.kind) === 'string' && (e.type ?? e.kind).trim())
      .map(e => ({
        code, type: (e.type ?? e.kind).trim(),
        at: epochMs(e.at ?? e.time ?? e.ts),
        ruleVersion: e.ruleVersion ?? null, window: e.window ?? null
      }))
      .filter(e => e.at != null);
    if (own.length) {
      radar = own;
      wired.push(`radar:${own.length}本股事件(/api/state opportunityRadar)`);
    } else skipped.push('radar:no-own-timed-event-not-ok');
  }

  return { pools: poolCount ? pools : null, bars, fourteen, patterns,
    rules36, ledgerA, ledgerB, positions, account, radar, wired, skipped };
}

export function coreChainSummary(r) {
  const q = r.quote;
  const quote = q
    ? `行情价:${q.price ?? '缺失'} 日期时间:${q.date ?? '-'} ${q.time ?? '-'}`
    : '行情价:缺失 日期时间:-';
  const stages = r.stages
    ? Object.entries(r.stages).map(([k, v]) => `${k}=${v?.status ?? 'missing'}`).join(',')
    : `quote=${r.stage === 'quote' ? r.status : 'missing'}`;
  return `${quote} 来源:sina-free单源 已接:${(r.wired || []).join(';') || '无'} 阶段:${stages} 裁决:${r.verdict?.status ?? r.status ?? 'missing'} 缺失项:${(r.missingInputs || []).join(',')}`;
}

export async function runCoreChain({
  code,
  market = 'sh',
  fetchImpl,
  now,
  role,
  targetDay,
  isTradingDay,
  minutes,
  patterns,
  fourteen,
  rules36,
  pools,
  bars,
  wired,
  ledgerA,
  ledgerB,
  positions,
  account,
  order,
  radar,
  series,
  notify,
  reviewPrices
}) {
  const values = {
    patterns, fourteen, rules36, pools, bars, ledgerA, ledgerB, positions,
    account, order, radar, series, notify, reviewPrices, role, minutes
  };
  const missingInputs = INPUTS.filter(k => values[k] == null);
  missingInputs.push('single-source-no-backup');

  const key = market + code;
  const fetched = await fetchSinaQuotes([key], {
    fetchImpl,
    expectedDate: targetDay
  });
  const raw0 = fetched?.quotes?.[key] ?? null;
  const raw = raw0?.status === 'ok' && payloadRejection(raw0) ? null : raw0;

  if (!raw || raw.status !== 'ok') {
    const status = raw?.status || 'missing';
    const result = {
      status,
      stage: 'quote',
      candidate: false,
      singleSource: true,
      quote: raw,
      missingInputs,
      wired: wired || [],
      verdict: {
        status: 'blocked',
        explain: `行情${status}不进信号`
      }
    };
    result.summary = coreChainSummary(result);
    return result;
  }

  const at = Date.parse(`${raw.date}T${raw.time}+08:00`);
  const quotes = [{
    code,
    price: raw.price,
    prevClose: raw.prevClose,
    at,
    source: 'sina',
    kind: 'native'
  }];
  const fused = fuseQuotes(quotes, now);
  const pipeline = runPipeline({
    provenance: 'real',
    now,
    code,
    role,
    dataDay: targetDay,
    targetDay,
    isTradingDay,
    minutes,
    quotes,
    primary: {
      code,
      price: raw.price,
      quoteAt: at
    },
    backup: null,
    series,
    pools,
    bars,
    patterns,
    fourteen,
    rules36,
    radar,
    ledgerA,
    ledgerB,
    positions,
    account,
    order,
    notify,
    reviewPrices
  });
  const age = now - at;
  const result = {
    status: pipeline.verdict.status,
    verdict: pipeline.verdict,
    stages: pipeline.stages,
    quote: {
      code,
      price: raw.price,
      prevClose: raw.prevClose,
      at,
      date: raw.date,
      time: raw.time,
      source: 'sina-free',
      kind: 'native'
    },
    fused,
    singleSource: true,
    quoteAgeMs: age,
    fresh: age >= 0 && age <= 15000,
    wired: wired || [],
    missingInputs
  };
  result.summary = coreChainSummary(result);
  return result;
}
