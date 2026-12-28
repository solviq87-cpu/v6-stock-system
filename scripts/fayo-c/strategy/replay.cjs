'use strict';
// Retrospective formula audit. WB122 does not supply per-session receipt
// clocks. Never manufacture them to enter a production evaluator.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {gzipSync} = require('node:zlib');
const {stage,sha,loadWb122,patch,evidence} = require('./candidate.cjs');
const {sessions} = require('../../../V6_BO/config/research-calendar-2026.json');
const {tradingFees,maxAffordableQuantity,paperBuyLotSize} = require('../../../V6_BO/src/core/trading-fees');
const {exactLimitPrices,priceToTickCents} = require('../../../V6_BO/src/core/a-share-price-limit');
const {neweyWest} = require('../../../V6_BO/src/core/research-stats-validity');
const actions = require('../../../docs/validation/fayo-c/factors/action-days.json');
const styles = require('./style.json');
assert.equal(sha(JSON.stringify(actions.days)),'1f26c40f29384831f01fd097b03eb96ae3fcb388a18431717bc7db34a8db7a79');
assert.equal(sha(JSON.stringify(styles.rows)),'b22c473d624976d7c79671cd45cfa4f319961fbf7494f933eb4de1e541a217cf');
const styleByDate = new Map(styles.rows.map(([d,big,small]) => [d,big>small?'large':big<small?'small':'tie']));
const flagged = new Set(actions.days.map(([code,date]) => code+'/'+date));
const fees = {version:'panel-plan', feeBps:8, minFee:5, transferBps:0.1, sellTaxBps:5};
const slips = [0,5,25,50];
const budget = 100000;
const lookback = 61, hold = 5;
const mean = a => a.length ? a.reduce((s,x) => s+x,0)/a.length : null;
const asKey = r => r.alias || r.declaredKey || r.sourceId;
const tag = status => status === 'candidate' ? '+' : status === 'not_matched' ? '-' : '?';

function checkArchive(a) {
  const dates = a.tradeDates.slice(a.splitDay - lookback + 1);
  assert.deepEqual(dates,sessions.filter(s => s.open && s.date >= dates[0] && s.date <= dates.at(-1)).map(s => s.date));
  assert.equal(a.source,'sina-kline-unadjusted');
  assert.equal(a.priceAdjustment.mode,'unadjusted');
  assert.equal(new Set(a.stocks.map(s => s.symbol)).size,a.stocks.length);
  for (const s of a.stocks) {
    assert.equal(s.source,a.source);
    assert.equal(s.provider,a.provider);
    assert.deepEqual(s.bars.map(b => b.date),a.tradeDates);
    for (const b of s.bars.slice(a.splitDay - lookback + 1)) {
      assert.equal(b.priceBasis,'unadjusted');
      assert.equal(b.closed,true);
      assert.ok([b.open,b.high,b.low,b.close].every(p => priceToTickCents(p) !== null));
      assert.ok(b.low <= Math.min(b.open,b.close) && b.high >= Math.max(b.open,b.close));
      assert.ok(Number.isSafeInteger(b.volume) && b.volume > 0);
    }
  }
}

function engines(load) {
  const registry = load('core/strategy-registry-coverage');
  const {entries,completeness} = registry.buildStrategyRegistry();
  const {adaptiveRules,publicRules} = registry.existingResearchRulePaths();
  const keys = [...entries,...adaptiveRules,...publicRules].map(asKey);
  assert.equal(new Set(keys).size,keys.length);
  const r36 = load('strategy/research36'), rules = r36.settings();
  const {evaluatePlaybooks} = load('strategy/research-playbook-engine');
  const {signals} = load('core/adaptive-market-lab');
  const {evaluateOpenSourceRules} = load('strategy/open-source-research-signals');
  const {evaluateLinkedResearch} = load('strategy/linked-factor-research');
  const {evaluateQualityMomentumResearch} = load('strategy/quality-volume-reversal-research');
  const {evaluateSignalConfirmation} = load('strategy/signal-confirmation-research');
  function evaluate(code,bars) {
    const stock = {symbol:code,code,bars};
    const values = r36.dailyValues(bars);
    const out = new Map(), families = new Set();
    for (const entry of entries.filter(e => e.tier === 'native-leaf')) out.set(entry.declaredKey,'?');
    for (const rule of rules) {
      assert.ok(rule.experimental && !rule.productionEnabled);
      const complete = rule.enabled && rule.weight > 0 && rule.rules.every(r =>
        r.type === 'boolean' ? typeof values[r.field] === 'boolean' : Number.isFinite(values[r.field]));
      const verdict = !complete ? '?' : rule.rules.every(r => r36.accepts(values[r.field],r)) ? '+' : '-';
      out.set('research36:'+rule.id,verdict);
      if (verdict === '+') families.add(rule.family);
    }
    for (const p of evaluatePlaybooks(stock).playbooks) out.set('playbook:'+p.id,tag(p.status));
    const adaptive = signals(bars,bars.length-1);
    for (const r of adaptiveRules) out.set(asKey(r),adaptive.includes(r.sourceId) ? '+' : '-');
    const external = [...evaluateOpenSourceRules(stock).strategies,...evaluateLinkedResearch(stock).strategies,
      ...evaluateQualityMomentumResearch(stock).strategies,...evaluateSignalConfirmation(stock)];
    assert.deepEqual(external.map(x => x.id),publicRules.map(x => x.sourceId));
    external.forEach((x,i) => out.set(asKey(publicRules[i]),tag(x.status)));
    assert.deepEqual([...out.keys()],keys);
    return {status:[...out.values()].join(''),families:[...families]};
  }
  return {keys,completeness,declared:entries.length,registrySha:sha(JSON.stringify(entries)),evaluate};
}

// The research environment definition uses a compounded equal-weight basket
// over 20 sessions. A flagged return makes the environment unknown for that day.
function environment(stocks,i) {
  let compound = 1;
  for (let j=i-19; j<=i; j++) {
    if (stocks.some(s => flagged.has(s.symbol+'/'+s.bars[j].date))) return 'unknown';
    compound *= mean(stocks.map(s => s.bars[j].close/s.bars[j-1].close));
  }
  return compound > 1 ? 'up' : compound < 1 ? 'down' : 'flat';
}
function formation(a,i,engine) {
  const date = a.tradeDates[i];
  return {date,style:styleByDate.get(date) || 'unknown',environment:environment(a.stocks,i),rows:a.stocks.map(({symbol,bars}) => {
    const prefix = bars.slice(i-lookback+1,i+1);
    assert.equal(prefix.length,lookback);
    assert.equal(prefix.at(-1).date,date);
    const digest = sha(JSON.stringify(prefix));
    if (prefix.slice(1).some(b => flagged.has(symbol+'/'+b.date)))
      return {symbol,digest,status:'?'.repeat(engine.keys.length),excluded:'action-in-prefix'};
    return {symbol,digest,...engine.evaluate(symbol,prefix)};
  })};
}

function price({symbol,bars},i) {
  if (!bars[i+hold]) return {reason:'immature'};
  const path = bars.slice(i+1,i+hold+1);
  if (path.some(b => flagged.has(symbol+'/'+b.date))) return {reason:'action-in-label'};
  const first = path[0], last = path.at(-1);
  if (path.some(b => b.suspended || b.tradable === false || b.volume<=0)) return {reason:'unavailable'};
  const limit = j => exactLimitPrices({code:symbol,asOf:bars[j].date,preClose:bars[j-1].close});
  const entry = limit(i+1), exit = limit(i+hold);
  if (entry.status !== 'ok' || exit.status !== 'ok') return {reason:'unknown-limit'};
  if (priceToTickCents(first.open) >= entry.limitUpCents) return {reason:'entry-upper-limit'};
  if (priceToTickCents(last.close) <= exit.limitDownCents) return {reason:'exit-lower-limit'};
  const quantity = maxAffordableQuantity({budget,price:first.open,tradeDate:first.date,policy:fees,lotSize:paperBuyLotSize(symbol)});
  if (!quantity) return {reason:'below-one-lot'};
  if (quantity > Math.min(first.volume,last.volume)) return {reason:'above-session-volume'};
  const fee = (side,price,tradeDate) => tradingFees({side,quantity,price,tradeDate,policy:fees});
  const buy = fee('buy',first.open,first.date), sell = fee('sell',last.close,last.date);
  // Slippage is a separate notional cost surcharge on each side. Freeze
  // both quantity and cohort to prevent a stress case silently dropping trades.
  const netBp = slips.map(bp => ((sell.gross-buy.gross-sell.total-buy.total)*10000 - (buy.gross+sell.gross)*bp)/budget);
  return {entry:first.date,exit:last.date,quantity,buy:buy.gross,sell:sell.gross,buyCost:buy.total,sellCost:sell.total,netBp};
}
function group(values) { return Object.fromEntries([...new Set(values)].map(v => [v,values.filter(x => x===v).length])); }
function summarize(days,k) {
  const rows = days.flatMap(d => d.rows);
  const active = rows.filter(r => r.status[k] === '+');
  const priced = active.filter(r => r.netBp);
  const daily = days.flatMap(d => {
    const available = d.rows.filter(r => r.netBp);
    if (!available.length) return [];
    const hits = available.filter(r => r.status[k] === '+');
    return [{day:d.date,hits:hits.length,benchmark:mean(available.map(r => r.netBp[0])),
      // No-signal cash at zero on *known non-hits* only. No missing label or
      // unavailable verdict is treated as cash.
      fixed:slips.map((_,s) => hits.reduce((v,row) => v+row.netBp[s],0)/available.length),
      conditional:mean(hits.map(r => r.netBp[0]))}];
  });
  const spreads = daily.map(d => d.fixed[0]-d.benchmark);
  // Only apply time-series lags on adjacent days of the original calendar.
  const sequence = daily.length ? sessions.filter(s=>s.open && s.date>=daily[0].day) : [];
  const adjacent = daily.every((d,j) => d.day === sequence[j]?.date);
  const nw = adjacent ? neweyWest(spreads,{lags:hold-1}) : {status:'unknown'};
  const conditional = daily.filter(d => d.hits);
  return {opportunities:rows.length,pass:active.length,fail:rows.filter(r=>r.status[k]==='-').length,
    unknown:rows.filter(r => r.status[k]==='?').length,priced:priced.length,loss:priced.filter(r => r.netBp[0]<0).length,
    unpriced:group(active.filter(r => r.reason).map(r => r.reason)),
    signalDays:conditional.length,conditionalNetBp:mean(conditional.map(d => d.conditional)),
    conditionalMinusBenchmarkBp:mean(conditional.map(d => d.conditional-d.benchmark)),
    commonDays:daily.length,fixedSleeveNetBp:slips.map((_,s) => mean(daily.map(d => d.fixed[s]))),
    fixedMinusBenchmarkBp:mean(spreads),hacSEBp:nw.status==='ok'?nw.hacSE:null};
}

function run(a,engine) {
  checkArchive(a);
  const days = a.tradeDates.slice(a.splitDay).map((_,j) => formation(a,j+a.splitDay,engine));
  const formationSha = sha(JSON.stringify(days));
  const eligible = days.flatMap(d => d.rows.filter(r => !r.excluded));
  const usable = engine.keys.map((_,k) => eligible.length > 0 && eligible.every(r => r.status[k]!=='?'));
  for (const [j,d] of days.entries()) {
    for (const [n,r] of d.rows.entries()) {
      assert.equal(r.symbol,a.stocks[n].symbol);
      if (!r.excluded) Object.assign(r,price(a.stocks[n],a.splitDay+j));
    }
  }
  const all = days.flatMap(d => d.rows);
  const controls = days.filter(d => d.rows.some(r => r.netBp));
  const comparable = engine.keys.filter((_,k) => usable[k]);
  const commonHits = controls.filter(d => usable.every((ok,k) => !ok || d.rows.some(r => r.netBp && r.status[k]==='+')));
  const base = d => d.rows.filter(r => r.netBp);
  const benchmark = slips.map((_,s) => mean(controls.map(d => mean(base(d).map(r => r.netBp[s])))));
  const env = group(days.map(d => d.environment));
  const style = group(days.map(d => d.style));
  const matrix = engine.keys.map((key,k) => {
    const scope = k<engine.declared ? 'declared' : 'outside-registry';
    if (!usable[k]) return {key,scope,status:'unknown-or-incomplete',coverage:group(all.map(r => r.status[k]))};
    const byEnvironment = Object.fromEntries(Object.keys(env).map(e => [e,summarize(days.filter(d => d.environment===e),k)]));
    const byStyle = Object.fromEntries(Object.keys(style).map(s => [s,summarize(days.filter(d => d.style===s),k)]));
    return {key,scope,status:'formula-only',...summarize(days,k),byEnvironment,byStyle};
  });
  const knownFamilyKeys = comparable.filter(k=>k.startsWith('research36:'));
  const pairs = controls.flatMap(d => {
    const single = base(d).filter(r => r.families.length===1);
    const multi = base(d).filter(r => r.families.length>=2);
    if (!single.length || !multi.length) return [];
    return [{date:d.date,single:single.length,multi:multi.length,
      deltaBp:slips.map((_,s)=>mean(multi.map(r=>r.netBp[s]))-mean(single.map(r=>r.netBp[s])))}];
  });
  const summary = {archiveSha:a.sha256,formationSha,registrySha:engine.registrySha,patchSha:sha(fs.readFileSync(patch)),
    styleSource:styles.source,styleSourceSha:styles.sha256,actionSource:actions.commit+":"+actions.file,actionSourceSha:actions.sha256,declared:engine.declared,completeness:engine.completeness,
    retrospectiveOnly:true,pitVerified:false,canTrade:false,canTrain:false,autoPromotion:false,ranking:null,
    from:days[0].date,to:days.at(-1).date,lookback,hold,fees,budget,slips,opportunities:all.length,env,style,
    excluded:group(all.filter(r=>r.excluded).map(r=>r.excluded)),eligible:eligible.length,
    priceFailures:group(eligible.filter(r=>r.reason).map(r=>r.reason)),priced:eligible.filter(r=>r.netBp).length,
    comparable,commonDays:controls.length,allRulesHitDays:commonHits.length,benchmark,
    familyComparison:{scope:'research36 formula subset',knownFamilyKeys,pairedDays:pairs.length,pairs,
      multiMinusSingleBp:slips.map((_,s) => mean(pairs.map(p=>p.deltaBp[s])))},matrix};
  return {summary,days};
}
module.exports = {engines,run,formation,price,checkArchive,slips};
if (require.main===module) {
  const {load,cleanup} = stage();
  try {
    const {summary,days} = run(loadWb122(),engines(load));
    const json = (x,indent) => JSON.stringify(x,(k,v)=>typeof v==='number'?Number(v.toFixed(8)):v,indent)+'\n';
    const detail = json(days);
    fs.writeFileSync(path.join(evidence,'daily.json.gz'),gzipSync(detail,{level:9}));
    fs.writeFileSync(path.join(evidence,'summary.json'),json({...summary,dailySha:sha(detail)},2));
    const {matrix, familyComparison, ...brief} = summary;
    console.log(brief);
    console.table(matrix.filter(r => r.status==='formula-only').map(({key,pass,priced,loss,signalDays,conditionalNetBp}) =>
      ({key,pass,priced,loss,signalDays,conditionalNetBp})));
  } finally { cleanup(); }
}
