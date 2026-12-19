import {fetchSinaQuotes} from './muse-closure-batch4.mjs';
import {fuseQuotes} from './takeover-03.mjs';
import {runPipeline} from './muse-pipeline.mjs';
import {payloadRejection} from './muse-wiring-state.mjs';

const INPUTS = [
  'patterns', 'fourteen', 'rules36', 'pools', 'bars', 'ledgerA', 'ledgerB',
  'positions', 'account', 'order', 'radar', 'series', 'notify',
  'reviewPrices', 'role', 'minutes'
];

// 第十七轮：只用候选页已取的真实回包组装核心链输入，不造数。
// poolsView 来自 poolBoard（/api/state + 池路由真实回包派生），仅
// ready/empty 池纳入；klineRows 来自 /api/kline，代码不一致整组丢弃。
// patterns/fourteen/rules36 的 op 契约未确认，不在此臆造 hit，仍缺失。
export function deriveCoreInputs({ code, poolsView, klineRows, klineCode, klinePeriod } = {}) {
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
  return { pools: poolCount ? pools : null, bars, wired, skipped };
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
