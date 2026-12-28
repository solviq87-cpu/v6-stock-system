'use strict';

const { symbolExchange } = require('../core/research-calendar-source');
const { isAShareCalendarDate, aShareCalendarDate, knownOnMarketDay } = require('../core/a-share-calendar');
const { validateScanEvidence } = require('../core/candidate-scan-coverage');
const { marketEvidenceAdverse } = require('../core/market-evidence-quality');
const { historicalReceiptOK } = require('../core/historical-market-receipt');
const DEFINITIONS = Object.freeze({
  rule14: ['十四条选股', '十四条', 'rule14', 'myrules'],
  bazi: ['八字口诀', '八字', 'bazi'],
  gpt: ['GPT五策略', 'GPT 五策略', 'GPT策略', 'gpt'],
  python: ['Python三轮筛选', 'Python三轮', 'python']
});

function normalize(value) {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s_-]+/g, '') : '';
}
const strategyByAlias = new Map(Object.entries(DEFINITIONS).flatMap(([key, aliases]) =>
  aliases.map(alias => [normalize(alias), key])));

function attributedStrategy(row) {
  const match = value => strategyByAlias.get(normalize(value));
  const declarations = [row.strategy, row.strategyName, row.strategyKey].filter(value =>
    value != null && (typeof value !== 'string' || value.trim() !== ''));
  if (!declarations.length) return match(row.source);
  const keys = declarations.map(match);
  if(match(row.source)&&match(row.source)!==keys[0])return undefined;
  return keys[0] && keys.every(key => key === keys[0]) ? keys[0] : undefined;
}

function stockCode(identity) {
  if (typeof identity !== 'string') return null;
  const input = identity.trim().toUpperCase();
  try { symbolExchange(input); } catch { return null; }
  const code = input.match(/\d{6}/)?.[0];
  return code && /^(?:60\d{4}|688\d{3}|00[0-3]\d{3}|30[01]\d{3}|302132|(?:43|83|87|88|92)\d{4})$/.test(code) ? code : null;
}

const sourceKind='candidatePool-explicit-strategy-attribution';
function buildReferenceStrategyStats(rows, asOf = Date.now(), {scan, sourceRows} = {}) {
  const source = Array.isArray(rows) ? rows : [];
  const items = {}, union=new Set();
  let knownRows=0;
  const declarations = source.map(row => row && typeof row === 'object' && !Array.isArray(row) ? attributedStrategy(row) : undefined);
  // Bind the frozen attribution to the ordered security identities and
  // explicit declarations, without including mutable quote/score fields.
  const inputHash=require('node:crypto').createHash('sha256').update(JSON.stringify(source.map(row=>
    [row?.code,row?.symbol,row?.strategy,row?.strategyKey,row?.strategyName,row?.source]
      .map(v=>typeof v==='string'?v:v==null?null:false)))).digest('hex');
  const frozen=scan?.strategyAttribution;

  for (const key of Object.keys(DEFINITIONS)) {
    const codes = new Set();
    let attributedRows = 0;
    for (const [index, row] of source.entries()) {
      if (declarations[index] !== key) continue;
      attributedRows++;
      const code=stockCode(row.code??row.symbol);
      if(!code||row.code!=null&&row.symbol!=null&&stockCode(row.symbol)!==code)continue;
      codes.add(code);union.add(code);knownRows++;
    }
    items[key] = {
      count: codes.size || null,
      attributedRows,
      status: codes.size ? 'attributed' : 'unavailable'
    };
  }
  const readAt = Number.isFinite(Number(asOf)) ? Number(asOf) : Date.now();
  // Identity hashes bind rows, not the summary derived from them. A changed
  // per-strategy denominator must not earn a matched publication badge.
  // Check explicit provenance at the original decision, not the later GET.
  // A price or score refresh cannot create or withdraw a strategy label.
  const at=frozen?.asOf??scan?.finishedAt??readAt;
  const decisionOK=value=>historicalReceiptOK(value,at);
  const scanOK=value=>historicalReceiptOK(value,scan.finishedAt);
  const revoked=source.some(row=>row!=null&&typeof row==='object'&&!decisionOK(row))||
    scan!=null&&(!scanOK(scan)||scan.scanEvidence!=null&&!scanOK(scan.scanEvidence))||
    frozen!=null&&(frozen.attributionBinding==='unverified'||!decisionOK(frozen)||
      Object.keys(DEFINITIONS).some(key=>{
        const item=frozen.items?.[key];
        if(!item||typeof item!=='object'||Array.isArray(item))return true;
        // 'unavailable' on an item is the original result for an unlabelled
        // strategy. Its exact value is checked against the recomputed item below.
        const {status,...receipt}=item;
        return !decisionOK(receipt);
      }));
  const conflict=revoked||frozen!=null&&(frozen.ok!==true||frozen.source!==sourceKind||
    !knownOnMarketDay(frozen.asOf,scan.day,readAt)||
    frozen.inputHash!==inputHash||frozen.candidatePoolSize!==source.length||
    scan.published!==source.length||sourceRows!==source.length||
    frozen.unresolvedRows!==source.length-knownRows||frozen.explicitUnique!==(knownRows?union.size:null)||
    Object.keys(DEFINITIONS).some(key=>['status','count','attributedRows'].some(
      field=>frozen.items?.[key]?.[field]!==items[key][field])));
  if(conflict){
    knownRows=0;
    for(const key of Object.keys(DEFINITIONS))items[key]={count:null,attributedRows:0,status:'unavailable'};
  }
  const completeScan = !conflict && scan?.published === sourceRows && sourceRows === source.length &&
    isAShareCalendarDate(scan.day) &&
    Number.isSafeInteger(scan.finishedAt) && scan.finishedAt > 0 && scan.finishedAt <= readAt &&
    typeof scan.snapshotVersion === 'string' && /^[a-f0-9]{64}$/.test(scan.snapshotVersion) &&
    // The same publication receipt must satisfy the neighbouring consumers'
    // evidence contract: one China-market day, a receivedAt/finishedAt clock
    // pair on that day, no adverse provenance, clear ok/error/pending flags,
    // and a validated scan funnel published over exactly this candidate pool.
    // A stale, future, forged or evidence-less receipt earns no verified badge.
    scan.day === aShareCalendarDate(readAt) &&
    Number.isSafeInteger(scan.receivedAt) && scan.receivedAt > 0 && scan.receivedAt <= scan.finishedAt &&
    aShareCalendarDate(scan.receivedAt) === scan.day && aShareCalendarDate(scan.finishedAt) === scan.day &&
    !marketEvidenceAdverse(scan) && scan.ok !== false && !scan.error && !scan.pending &&
    scan.scanEvidence != null &&
    validateScanEvidence(scan.scanEvidence, {day: scan.day, requireZero: source.length === 0}).valid &&
    scan.scanEvidence.published === source.length;
  return {
    ok: true,
    source: sourceKind,
    asOf: readAt,
    inputHash,
    attributionBinding:conflict?'unverified':completeScan&&frozen&&knownRows>0?'matched':'unbound',
    ...(completeScan ? {day:scan.day,snapshotVersion:scan.snapshotVersion,scanFinishedAt:scan.finishedAt} : {}),
    candidatePoolSize: source.length,
    explicitUnique:knownRows?union.size:null,unresolvedRows:source.length-knownRows,
    items,
    note: '仅统计候选记录中明确标注的策略来源；未标注不推断归属。该数量不是策略绩效或收益统计。'
  };
}

// The native fourteen-rule board has its own universe. Never assign its
// declarations to candidatePool by symbol, or extrapolate omitted records.
async function readRulePublication(display, now) {
  const p=display?.state?.myrules;
  if (!p?.evaluatedAt) return null;
  const day=p.date?.replaceAll('-', '');
  const fieldDay=display.meta?.snapshotFieldDays?.myrules;
  if (!isAShareCalendarDate(p.date)||fieldDay!=null&&fieldDay!==day) return null;
  const {originalRules}=await import('../../public/nova/fourteen-receipt.mjs');
  const records=originalRules(p,now);
  if (!records?.size||p.items.length!==Math.min(p.count,12)) return null;
  const minHits=require('../../myrules').DEFAULTS.minHits;
  const passed=[],unresolved=[];
  for (const row of records.values()) {
    if (stockCode(row.code)!==row.code||row.minHits!==minHits||
        row.canTrade!==false||row.canNotify!==false) return null;
    if (row.verdict==='unknown') unresolved.push({code:row.code,missing:row.unknownList.slice()});
    if (row.pass) passed.push({code:row.code,hits:row.hits,known:row.known});
  }
  if (p.items.some((item,i)=>item.code!==passed[i]?.code)) return null;
  return {source:'myrules',strategy:'rule14',evaluatorVersion:'v6-fourteen-native-2',
    day:p.date,evaluatedAt:p.evaluatedAt,minHits,candidates:p.candidates,withoutInputs:p.withoutInputs,
    ...(p.sectorArchive?{sectorArchive:{source:p.sectorArchive.source,scope:p.sectorArchive.scope,tradeDate:p.date,
      receivedAt:p.sectorArchive.receivedAt,capturedAt:p.sectorArchive.capturedAt,records:p.sectorArchive.records,
      canTrade:false,canNotify:false,canTrain:false}}:{}),
    ...(p.inputGaps?{inputGaps:p.inputGaps.map(({code,reason})=>({code,reason}))}:{}),
    evaluated:p.evaluated,undecided:p.undecided,reported:p.count,retained:records.size,passed,unresolved,
    canTrade:false,canNotify:false,canTrain:false};
}

module.exports = { buildReferenceStrategyStats, DEFINITIONS, readRulePublication };
