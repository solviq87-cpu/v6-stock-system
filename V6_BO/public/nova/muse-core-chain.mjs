import {fetchSinaQuotes} from './muse-closure-batch4.mjs';
import {fuseQuotes} from './takeover-03.mjs';
import {runPipeline} from './muse-pipeline.mjs';
import {payloadRejection} from './muse-wiring-state.mjs';

const INPUTS = [
  'patterns', 'fourteen', 'rules36', 'pools', 'ledgerA', 'ledgerB',
  'positions', 'account', 'order', 'radar', 'series', 'notify',
  'reviewPrices', 'role', 'minutes'
];

export function coreChainSummary(r) {
  const q = r.quote;
  const quote = q
    ? `行情价:${q.price ?? '缺失'} 日期时间:${q.date ?? '-'} ${q.time ?? '-'}`
    : '行情价:缺失 日期时间:-';
  const stages = r.stages
    ? Object.entries(r.stages).map(([k, v]) => `${k}=${v?.status ?? 'missing'}`).join(',')
    : `quote=${r.stage === 'quote' ? r.status : 'missing'}`;
  return `${quote} 来源:sina-free单源 阶段:${stages} 裁决:${r.verdict?.status ?? r.status ?? 'missing'} 缺失项:${(r.missingInputs || []).join(',')}`;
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
    patterns, fourteen, rules36, pools, ledgerA, ledgerB, positions,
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
    missingInputs
  };
  result.summary = coreChainSummary(result);
  return result;
}
