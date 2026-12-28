import {fetchSinaQuotes} from './muse-closure-batch4.mjs';
import {fuseQuotes} from './takeover-03.mjs';
import {runPipeline} from './muse-pipeline.mjs';
import {payloadRejection,simulatedMarker,rowRejection} from './muse-wiring-state.mjs';
import {fourteenView, strategy36View, paperView} from './muse-wiring-batch10.mjs';
import {hitReasons} from './muse-wiring-stock.mjs';
import {pushLogView} from './muse-wiring-batch16.mjs';
import {reviewView, learningView} from './muse-wiring-batch14.mjs';
import {fetchTencentQuote, crossCheckQuotes} from './muse-quote-backup.mjs';
import {holdingsView} from './muse-wiring-batch15.mjs';
import {fetchTencentMinute} from './muse-minute-series.mjs';
import {fetchSinaFundFlow,sinaDailyEvidence} from './muse-fund-flow.mjs';
import {fetchSinaIndustryBoards} from './muse-sector-board.mjs';
import {fetchSinaIndexes} from './muse-index-quote.mjs';
import {fetchTencentDailyBars} from './muse-daily-bars.mjs';
import {fetchSinaFundamentals} from './muse-fundamentals.mjs';
import {computeTechnical} from './muse-technical.mjs';
import {computeOscillators} from './muse-oscillators.mjs';
import {computeVolatility} from './muse-volatility.mjs';
import {computeReturns} from './muse-returns.mjs';
import {computePricePosition} from './muse-price-position.mjs';
import {computeVolumeStructure} from './muse-volume-structure.mjs';
import {computeGapStructure} from './muse-gap-structure.mjs';
import {computeCandleStructure} from './muse-candle-structure.mjs';
import {computeCostStructure} from './muse-cost-structure.mjs';
import {computeTrendStrength} from './muse-trend-strength.mjs';
import {computeMoneyFlowIndex} from './muse-money-flow-index.mjs';
import {computeAccumulation} from './muse-accumulation.mjs';
import {computeCciWilliams} from './muse-cci-williams.mjs';
import {computeIchimoku} from './muse-ichimoku.mjs';
import {computeParabolicSar} from './muse-parabolic-sar.mjs';
import {computeAroon} from './muse-aroon.mjs';
import {computeVortex} from './muse-vortex.mjs';
import {computeChaikin} from './muse-chaikin.mjs';
import {computeUltimateOscillator} from './muse-ultimate-oscillator.mjs';
import {computeKeltner} from './muse-keltner.mjs';
import {classifyDataTiers} from './muse-data-tiers.mjs';
import {computePatterns6, patterns6Evidence} from './muse-patterns6.mjs';
import {PATTERNS6} from './muse-wiring-batch1.mjs';
import {computeRadarOffline} from './muse-radar-offline.mjs';
import {derivePaperPeakEquity} from './muse-paper-equity.mjs';
import {recheckFourteen} from './muse-fourteen-recheck.mjs';
import {auditMarketTimeliness,BATCH82_IDS} from './muse-batch82-market-timeliness.mjs';
import {fetchMultiTimeframeKline,multiTimeframeEvidence,cardEvidenceRows,SINA_SCALE_LABEL} from './muse-multitimeframe-kline.mjs';
// remaining7 任务C：四模块正式业务贯通（此前仅测试引用）。调度
// 15秒门/异动插队/K线缓存、工作台供数异动、K线业务五消费方挂载、
// 自算突破站稳回踩，统一组装 strategyEvidence 进 pipeline 决策。
import {MarketScheduler,KlineCache,decisionGate,gateAndRequeue} from './muse-market-scheduling.mjs';
import {fetchWorkbenchSupply,detectWorkbenchAnomalies,movingAverage,createRefreshGuard} from './muse-workbench-market.mjs';
import {buildKlineBusiness,attachToPatterns6,attachToFourteen,attachToRules36,attachToPools22,attachToRadar} from './muse-kline-business.mjs';
import {evaluateSelfCalcSignal} from './muse-selfcalc-signal.mjs';

const INPUTS = [
  'patterns', 'fourteen', 'rules36', 'pools', 'bars', 'ledgerA', 'ledgerB',
  'positions', 'account', 'declaredAccount', 'order', 'radar', 'series', 'notify',
  'reviewEvidence', 'learning', 'riskLimits', 'role', 'minutes'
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
// 第二十轮：通知接 /api/push-log 本股最新带时点回执（受理≠实收，
// 不伪造状态迁移）；复盘接 /api/decision-center/pick-review 本股行
// （须 freezeHash 关联冻结信号，windows 为同一入选相关观察，只取
// 最长已观察窗作 reviewEvidence，不算命中率、不造价格序列）；
// 账户接 /api/holdings 申报持仓（与模拟双账分开，绝不替代 paper
// account，brokerVerified 非 true 不判可交易）。三路均为编辑路由，
// role 非 edit 不接。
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
      : Array.isArray(acct.positions) ? acct.positions : null,
    // batch51: 双账净值历史原样透传供 paper-equity 逐日对账派生峰值
    equityHistory: Array.isArray(acct.equityHistory) ? acct.equityHistory
      : Array.isArray(acc.equityHistory) ? acc.equityHistory
      : Array.isArray(acct.history) ? acct.history
      : Array.isArray(acc.history) ? acc.history : null
  };
}
export function deriveCoreInputs({ code, poolsView, klineRows, klineCode, klinePeriod,
  analyzePayload, analyzeCode, matchesPayload,
  strategy36Payload, strategy36Code, strategy36Date,
  paperPayload, ledgerPayload, statePayload,
  pushLogPayload, pickReviewPayload, holdingsPayload, learnPayload, role, today, tradeDay } = {}) {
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
    // 红队 H7 跨日新鲜度门：期望日 = tradeDay（市场时钟交易日，
    // 周末为上一交易日不误杀）优先，缺失退 today（上海日）；
    // 两者皆无/非法则新鲜度未验证，整组不接。末根（最大日期）
    // 须恰等于期望日：跨日旧根、未来根、垃圾日期（如 2026-13-45）
    // 一律整组拒绝，不挑行、不以旧 K 线冒充当日证据。
    const strictDay = d => typeof d === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) &&
      new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
    const expectDay = strictDay(tradeDay) ? tradeDay
      : strictDay(today) ? today : null;
    const valid = klineRows.filter(r => r && strictDay(r.date) &&
      ['open', 'high', 'low', 'close'].every(k => Number.isFinite(r[k]) && r[k] > 0));
    const lastDay = valid.length
      ? valid.map(r => r.date).sort().at(-1) : null;
    if (!expectDay) skipped.push('bars:expect-day-missing-freshness-unverified');
    else if (valid.length && lastDay !== expectDay)
      skipped.push(`bars:${lastDay > expectDay ? 'future' : 'stale'}-last-${lastDay}-expect-${expectDay}`);
    else if (valid.length) {
      bars = valid.map(r => ({
        code, date: r.date, open: r.open, high: r.high, low: r.low,
        close: r.close, volume: Number.isFinite(r.volume) ? r.volume : null
      }));
      wired.push(`bars:${bars.length}根(/api/kline)`);
      if (valid.length < klineRows.length) skipped.push(`bars-invalid:${klineRows.length - valid.length}根`);
    } else skipped.push('bars:all-invalid');
  }
  let fourteen = null, fourteenRecheck = null;
  if (analyzeCode !== code || !analyzePayload) skipped.push('fourteen:analyze-unqueried-or-code-mismatch');
  else {
    // batch51: 十四离线复算门禁。结构身份缺陷(i重复/缺号/条数/代码/
    // 交易日/status/name)整组不接,防 view ready 过报进证据链。
    // expect 不传 today:周末 tradeDate 为上一
    // 交易日不误杀,日期真实性由复算内部核对。
    fourteenRecheck = recheckFourteen(analyzePayload, { code });
    const structuralBlock = fourteenRecheck.issues.filter(s =>
      !s.startsWith('item-'));
    const view = fourteenView(analyzePayload, { code });
    if (structuralBlock.length) {
      skipped.push(`fourteen:recheck-structural-${structuralBlock.join('|')}`);
    } else
    if ((view.state === 'ready' || view.state === 'partial') && view.items.length) {
      // 模块14: 逐项以独立复算为准，recheck unknown（未来时点/无时点/
      // ok冲突等）不得借 view 数值进 pipeline 判 hit/miss。
      const recheckByI = new Map(fourteenRecheck.items.map(x => [x.i, x.recomputed]));
      fourteen = view.items.map(({ i, val, unknown, threshold, op, source, at, reason }) => ({
        code, id: `fourteen-${i}`,
        // pipeline noLookahead 只认数值时点，字符串时点会被误判未来
        time: Number.isFinite(at) ? at : (typeof at === 'string' && at.includes('T') && Number.isFinite(Date.parse(at)) ? Date.parse(at) : null),
        value: unknown || recheckByI.get(i) === 'unknown' || !recheckByI.has(i) ? null : val,
        threshold, op, source, basis: reason || source
      }));
      wired.push(`fourteen:${view.judged}/${view.total}可判(/api/analyze,${view.state},复算${fourteenRecheck.status}判${fourteenRecheck.judged}/14${fourteenRecheck.viewOverclaims ? ',view过报已拦截' : ''})`);
    } else skipped.push(`fourteen:state-${view.state}`);
  }

  let patterns = null;
  const hits = matchesPayload ? hitReasons(matchesPayload, { code }) : [];
  const seenPattern = new Set();
  const patternItems = [];
  for (const h of hits) {
    const name = typeof h.pattern === 'string' ? h.pattern.trim() : null;
    if (!name || !PATTERNS6.includes(name) || seenPattern.has(name)) continue; // 模块14: 自创形态不进六形态证据组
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
        const determinable = checks.length > 0 && checks.every(c => c.pass === true || Object.is(c.pass, false));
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

  let ledgerA = null, ledgerB = null, positions = null, account = null, paperEquity = null;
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
        // batch51: 双账净值历史逐日对账派生 peakEquity,供 pipeline
        // drawdown 判定;today 缺失/历史缺失如实 missing 不造峰值。
        paperEquity = derivePaperPeakEquity(ledgerA, ledgerB, today);
        if (paperEquity.status === 'ok')
          wired.push(`paperEquity:峰值${paperEquity.peakEquity}@${paperEquity.peakDate}/当前回撤${paperEquity.drawdownPct.toFixed(2)}%(双账净值历史${paperEquity.points}点对账一致)`);
        else skipped.push(`paperEquity:${paperEquity.status}`);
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
    // batch69 H1: 模拟/拒绝行不得洗白; 身份字段标量保留
    const scalar=v=>v==null||typeof v==='string'||(typeof v==='number'&&Number.isFinite(v))?v:null;
    const own = (payloadRejection(statePayload)||simulatedMarker(statePayload)?[]:radarItems)
      .filter(e => e && typeof (e.code ?? e.symbol) === 'string' && (e.code ?? e.symbol) === code &&
        typeof (e.type ?? e.kind) === 'string' && (e.type ?? e.kind).trim() &&
        !simulatedMarker(e) && !payloadRejection(e) && !rowRejection(e))
      .map(e => ({
        code, type: (e.type ?? e.kind).trim(),
        at: epochMs(e.at ?? e.time ?? e.ts),
        ruleVersion: scalar(e.ruleVersion), window: scalar(e.window),
        severity: scalar(e.severity), source: scalar(e.source), id: scalar(e.id)
      }))
      .filter(e => e.at != null);
    if (own.length) {
      radar = own;
      wired.push(`radar:${own.length}本股事件(/api/state opportunityRadar)`);
    } else skipped.push('radar:no-own-timed-event-not-ok');
  }

  let notify = null;
  if (role !== 'edit') skipped.push('notify:push-log-edit-role-required');
  else if (!pushLogPayload) skipped.push('notify:push-log-unqueried');
  else {
    const view = pushLogView(pushLogPayload, { role });
    if (view.state !== 'ready') skipped.push(`notify:push-log-state-${view.state}`);
    else {
      const ownAll = view.rows.filter(r => r.codeText === code)
        .map(r => ({ ...r, at: /^\d{13}$/.test(r.ts) ? Number(r.ts) : epochMs(r.ts) }))
        .filter(r => r.at != null);
      // 旧回执不冒充当前通知：只认 today（上海日）当天的回执，
      // today 缺失不接（无从判新旧）。
      const own = /^\d{4}-\d{2}-\d{2}$/.test(today ?? '')
        ? ownAll.filter(r => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(r.at)) === today)
        : [];
      if (!own.length) skipped.push(ownAll.length ? 'notify:stale-receipt-not-today' : 'notify:no-own-timed-receipt-not-sent');
      else {
        const latestAt = Math.max(...own.map(r => r.at));
        const latest = own.filter(r => r.at === latestAt);
        const states = [...new Set(latest.map(r => r.state))];
        notify = { code, state: states.length === 1 ? states[0] : 'unknown',
          conflict: states.length > 1, at: latestAt,
          channel: latest[0].channel, source: '/api/push-log',
          ownCount: own.length };
        wired.push(`notify:本股回执${notify.state}${notify.conflict ? '(同刻冲突)' : ''}(/api/push-log,受理不等于实收)`);
      }
    }
  }

  let reviewEvidence = null, review = null, reviewReturns = null, reviewReturnsMeta = null, reviewSamples = null;
  if (role !== 'edit') skipped.push('review:pick-review-edit-role-required');
  else if (!pickReviewPayload) skipped.push('review:pick-review-unqueried');
  else {
    const view = reviewView(pickReviewPayload);
    // batch68 P1-B: strategyHealth 此前 reviewReturns 零生产恒空转。
    // 从同一 pick-review 全行按固定期限组装样本:同期限才可比,取样本最多
    // 期限(并列取最长),须 freezeHash 关联、代码六位、change 有限,
    // 按 code+freezeHash 去重;不足30如实由 strategyHealth 判 unknown。
    if (view.state === 'ready' && /^\d{4}-\d{2}-\d{2}$/.test(view.day) &&
        !(/^\d{4}-\d{2}-\d{2}$/.test(today ?? '') && view.day > today)) {
      const byDays = new Map();
      for (const r of view.rows) {
        if (!/^\d{6}$/.test(String(r.code ?? '')) ||
            !r.freezeHash || r.freezeHash === '—') continue;
        for (const w of [...r.windows.observed, ...r.windows.zeroChange]) {
          const raw = w?.days ?? w?.window ?? w?.horizon;
          const days = Number.isSafeInteger(raw) ? raw
            : (typeof raw === 'string' && /^T\+(\d+)$/i.test(raw.trim())
              ? Number(raw.trim().slice(2)) : null);
          if (!(days > 0) || !Number.isFinite(w?.change)) continue;
          if (!byDays.has(days)) byDays.set(days, new Map());
          const key = r.code + '|' + r.freezeHash;
          const m = byDays.get(days);
          // batch74: 逐样本溯源,裸收益数组不得冒充健康复算输入(wire04)。
          const sample = { code: String(r.code), freezeHash: r.freezeHash,
            horizonDays: days, returnPct: w.change, signalDate: view.day,
            source: '/api/decision-center/pick-review' };
          if (m.has(key) && m.get(key)?.returnPct !== w.change) m.set(key, null);
          else m.set(key, sample);
        }
      }
      let best = null;
      for (const [days, m] of byDays) {
        const vals = [...m.values()].filter(v => v != null);
        if (!best || vals.length > best.vals.length ||
            (vals.length === best.vals.length && days > best.days))
          best = { days, vals };
      }
      if (best && best.vals.length) {
        reviewSamples = best.vals;
        reviewReturns = best.vals.map(v => v.returnPct);
        reviewReturnsMeta = { horizonDays: best.days, samples: best.vals.length,
          signalDate: view.day, source: '/api/decision-center/pick-review' };
        wired.push(`reviewReturns:T+${best.days}固定期限样本${best.vals.length}条(pick-review全行去重,健康判定须>=30)`);
      } else skipped.push('reviewReturns:no-fixed-horizon-samples');
    }
    const row = view.state === 'ready' ? view.rows.find(r => r.code === code) : null;
    if (!row) skipped.push(`review:pick-review-state-${view.state}-or-no-own-row`);
    else if (!row.freezeHash || row.freezeHash.trim() === '' || row.freezeHash.trim() === '—') skipped.push('review:no-freezeHash-not-linked');
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(view.day)) skipped.push('review:signal-day-missing');
    else if (/^\d{4}-\d{2}-\d{2}$/.test(today ?? '') && view.day > today) skipped.push('review:signal-day-future');
    else {
      const observed = [...row.windows.observed, ...row.windows.zeroChange]
        .map(w => {
          const raw = w?.days ?? w?.window ?? w?.horizon;
          const days = Number.isSafeInteger(raw) ? raw
            : (typeof raw === 'string' && /^T\+(\d+)$/i.test(raw.trim()) ? Number(raw.trim().slice(2)) : null);
          return { days, change: Number.isFinite(w?.change) ? w.change : null };
        })
        .filter(w => w.days > 0 && w.change != null)
        .sort((a, b) => b.days - a.days);
      if (!observed.length) skipped.push('review:no-observed-window-with-days');
      else if (new Set(observed.filter(w => w.days === observed[0].days).map(w => w.change)).size > 1)
        skipped.push('review:window-conflict-same-days');
      else {
        reviewEvidence = { code, signalDate: view.day, window: observed[0].days,
          returnPct: observed[0].change, freezeHash: row.freezeHash,
          source: '/api/decision-center/pick-review' };
        review = { day: view.day, freezeHash: row.freezeHash,
          observedWindows: observed.length,
          notDue: row.windows.notDue.length, unvaluable: row.windows.unvaluable.length };
        wired.push(`review:T+${observed[0].days}已观察${observed[0].change}%(/api/decision-center/pick-review,单入选不算命中率)`);
      }
    }
  }

  let declaredAccount = null;
  if (role !== 'edit') skipped.push('declaredAccount:holdings-edit-role-required');
  else if (!holdingsPayload) skipped.push('declaredAccount:holdings-unqueried');
  else {
    const view = holdingsView(holdingsPayload);
    const itemAccts = [...new Set((Array.isArray(holdingsPayload.items) ? holdingsPayload.items : [])
      .map(r => r?.accountId).filter(v => v != null && v !== '').map(String))];
    const acctCross = itemAccts.length > 1 ||
      (holdingsPayload.account != null && itemAccts.length === 1 && itemAccts[0] !== String(holdingsPayload.account));
    const simSource = typeof holdingsPayload.source === 'string' &&
      /mock|simulat|demo|fixture/i.test(holdingsPayload.source);
    if (view.state !== 'ready') skipped.push(`declaredAccount:holdings-state-${view.state}`);
    else if (acctCross) skipped.push('declaredAccount:holdings-account-cross');
    else if (simSource) skipped.push('declaredAccount:holdings-simulated-source');
    else {
      const own = view.rows.find(r => r.code === code) || null;
      declaredAccount = { source: '/api/holdings', held: !!own,
        qtyText: own?.qtyText ?? null, valuationStatus: holdingsPayload.valuationStatus ?? null,
        brokerVerified: holdingsPayload.brokerVerified === true,
        canTrade: holdingsPayload.brokerVerified === true && holdingsPayload.canTrade === true,
        holdingsCount: view.count };
      wired.push(`declaredAccount:申报持仓${view.count}行本股${own ? '持有' : '未持有'}(/api/holdings,与模拟双账分开${declaredAccount.brokerVerified ? '' : ',未核验不可交易'})`);
    }
  }

  // 第二十一轮：自动学习接 /api/learn-status（GET E，learningView 复用）。
  // success 只映射 reviewed（学习运行成功≠已学会），绝不冒充 learned；
  // 有禁用/缺因子如实降级 pending。
  let learning = null;
  if (role !== 'edit') skipped.push('learning:learn-status-edit-role-required');
  else if (!learnPayload) skipped.push('learning:learn-status-unqueried');
  else {
    const view = learningView(learnPayload);
    const sim = typeof learnPayload.source === 'string' && /mock|simulat|demo|fixture/i.test(learnPayload.source);
    if (view.state !== 'ready') skipped.push(`learning:learn-status-state-${view.state}`);
    else if (sim) skipped.push('learning:simulated-source');
    else {
      learning = { source: '/api/learn-status', status: view.status,
        success: view.success, disabled: view.disabled.length,
        missingFactor: view.missingFactor.length, outOfSample: view.outOfSample.length,
        learningState: view.success ? 'reviewed' : 'pending' };
      wired.push(`learning:${view.success ? '学习运行成功(reviewed,不冒充learned)' : '未成功(pending)'}禁用${learning.disabled}/缺因子${learning.missingFactor}/样本外${learning.outOfSample}(/api/learn-status)`);
    }
  }

  // 第二十一轮：风控阈值接 /api/holdings cfg（C09 证据字段 maxPosPct/stopPct）。
  // 只认数值型且 0<值<=100，字符串百分比不猜；drawdown 仍需 peakEquity
  // （无证据来源不造），阈值接通但回撤判定如实待峰值输入。
  let riskLimits = null;
  const cfg = holdingsPayload && typeof holdingsPayload.cfg === 'object' ? holdingsPayload.cfg : null;
  const pct = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 100) ? v : null;
  if (role !== 'edit') skipped.push('riskLimits:holdings-edit-role-required');
  else if (!cfg) skipped.push('riskLimits:holdings-cfg-unqueried');
  else {
    const maxConcentrationPct = pct(cfg.maxPosPct);
    const drawdownThresholdPct = pct(cfg.stopPct);
    if (maxConcentrationPct == null && drawdownThresholdPct == null)
      skipped.push('riskLimits:cfg-values-not-numeric');
    else {
      riskLimits = { source: '/api/holdings cfg', maxConcentrationPct, drawdownThresholdPct,
        reducePct: pct(cfg.reducePct), takePct: pct(cfg.takePct) };
      wired.push(`riskLimits:单票上限${maxConcentrationPct ?? '缺失'}%/止损${drawdownThresholdPct ?? '缺失'}%(/api/holdings cfg,回撤判定待peakEquity)`);
    }
  }

  return { pools: poolCount ? pools : null, bars, fourteen, fourteenRecheck, patterns,
    rules36, ledgerA, ledgerB, positions, account, paperEquity,
    peakEquity: paperEquity?.status === 'ok' ? paperEquity.peakEquity : null, radar, notify,
    reviewEvidence, review, reviewReturns, reviewReturnsMeta, reviewSamples, declaredAccount, learning, riskLimits, wired, skipped };
}

// wired 是旧接线回执，含历史资金标题，禁止按标题读金额。展示和正式路由只使用原始凭据。
export function visibleCoreWires(r) {
  const wires = Array.isArray(r?.wired) ? r.wired : [];
  const keep = wires.filter(w => typeof w !== 'string' || !w.startsWith('fundFlow:'));
  if (keep.length === wires.length) return wires;
  const f = sinaDailyEvidence(r.fundFlow, r.quote?.code, r.quote?.date, r.quote);
  if (!f || f.checks?.closeOk !== true) return [...keep,'fundFlow:资金原件未核实'];
  const ratio = f.checks.r0RatioRounded ? '原报零（舍入范围）' : (f.r0Ratio*100).toFixed(2)+'%';
  const state = r.status === 'stale' ? 'stale不进信号' : '无逐股时刻及收盘终态凭据，不进信号';
  return [...keep,`fundFlow:主力净${f.r0NetYuan}元/占比${ratio}/全部四档净${f.netAmountYuan}元/${f.date}日级(新浪主力为超大单，${state})`];
}

export function coreChainSummary(r) {
  if (!r || typeof r !== 'object') r = {}; // batch79: null 此前抛错
  const q = r.quote;
  const quote = q
    ? `行情价:${q.price ?? '缺失'} 日期时间:${q.date ?? '-'} ${q.time ?? '-'}`
    : '行情价:缺失 日期时间:-';
  const stages = r.stages
    ? Object.entries(r.stages).map(([k, v]) => `${k}=${v?.status ?? 'missing'}`).join(',')
    : `quote=${r.stage === 'quote' ? r.status : 'missing'}`;
  return `${quote} 来源:${r.crossCheck?.verified ? 'sina+tencent双源一致' : 'sina-free单源'} 已接:${visibleCoreWires(r).join(';') || '无'} 阶段:${stages} 裁决:${r.verdict?.status ?? r.status ?? 'missing'} 缺失项:${(r.missingInputs || []).join(',')} 时效分层:${r.dataTiers?.summary ?? '未分层'}(盘中可用:${(r.dataTiers?.intradayReady||[]).join(',')||'无'}) 多周期:${r.multiTimeframe?.status==='ok'?`可用${r.multiTimeframe.okScales.length}/7档结构票${r.multiTimeframe.structureVotes}(同族1票辅助不计票)`:'未判定'} 行情时效batch82:${r.marketTimeliness ? `pass${r.marketTimeliness.counts.pass}/拒${r.marketTimeliness.counts.rejected}/未全${r.marketTimeliness.counts.incomplete}/缺${r.marketTimeliness.counts.missing}` : '未复核'} 策略证据:${r.strategyEvidence?`调度门${r.strategyEvidence.gate?.state}/K线业务${r.strategyEvidence.klineBusiness?.status}挂载${Object.values(r.strategyEvidence.attachments||{}).filter(a=>a.status==='attached').length}/5新增0票/工作台异动${r.strategyEvidence.workbench?.anomalies?.length??0}/自算${r.strategyEvidence.selfCalc?.overall}结构${r.strategyEvidence.selfCalc?.structure?.state}`:'未组装'}`;
}

// batch44：已解析证据统一时效分层进卡片/策略证据链。
function buildDataTiers({raw,book,series,fundFlow,sector,index,fundamentals,technical,oscillators,volatility,returns,pricePosition,volumeStructure,gapStructure,candleStructure,costStructure,trendStrength,moneyFlowIndex,accumulation,cciWilliams,ichimoku,parabolicSar,aroon,vortex,chaikin,ultimateOscillator,keltner,bars,patterns6,radarOffline,fourteenRecheck,paperEquity,multiTimeframe},now,targetDay){
  const ev=[];
  if(raw?.date&&raw?.time)ev.push({id:'quote',granularity:'realtime',source:raw.source??'sina-free',kind:'native',date:raw.date,at:Date.parse(`${raw.date}T${raw.time}+08:00`)});
  if(book)ev.push({id:'book',granularity:'realtime',source:'tencent',kind:'native',date:book.date??raw?.date,at:book.at??null});
  if(Array.isArray(series)&&series.length)ev.push({id:'series',source:'tencent-minute',kind:'native',date:targetDay,at:series[series.length-1]?.at??null});
  if(fundFlow?.status==='ok')ev.push({id:'fundFlow',source:fundFlow.source,kind:fundFlow.kind,date:fundFlow.date});
  if(sector?.status==='ok')ev.push({id:'sector',source:sector.source,kind:sector.kind,date:null});
  if(index?.status==='ok')ev.push({id:'index',granularity:'realtime',source:index.source,kind:index.kind,date:index.date,at:index.indexes?.[0]?.time?Date.parse(`${index.date}T${index.indexes[0].time}+08:00`):null});
  if(fundamentals?.status==='ok')ev.push({id:'fundamentals',source:fundamentals.source,kind:fundamentals.kind,date:fundamentals.publishDate});
  if(technical?.status==='ok')ev.push({id:'technical',source:technical.source,kind:technical.kind,date:technical.date});
  if(oscillators?.status==='ok')ev.push({id:'oscillators',source:oscillators.source,kind:oscillators.kind,date:oscillators.date});
  if(volatility?.status==='ok')ev.push({id:'volatility',source:volatility.source,kind:volatility.kind,date:volatility.date});
  if(returns?.status==='ok')ev.push({id:'returns',source:returns.source,kind:returns.kind,date:returns.date});
  if(pricePosition?.status==='ok')ev.push({id:'pricePosition',source:pricePosition.source,kind:pricePosition.kind,date:pricePosition.date});
  if(volumeStructure?.status==='ok')ev.push({id:'volumeStructure',source:volumeStructure.source,kind:volumeStructure.kind,date:volumeStructure.date});
  if(gapStructure?.status==='ok')ev.push({id:'gapStructure',source:gapStructure.source,kind:gapStructure.kind,date:gapStructure.date});
  if(candleStructure?.status==='ok')ev.push({id:'candleStructure',source:candleStructure.source,kind:candleStructure.kind,date:candleStructure.date});
  if(costStructure?.status==='ok')ev.push({id:'costStructure',source:costStructure.source,kind:costStructure.kind,date:costStructure.date});
  if(trendStrength?.status==='ok')ev.push({id:'trendStrength',source:trendStrength.source,kind:trendStrength.kind,date:trendStrength.date});
  if(moneyFlowIndex?.status==='ok')ev.push({id:'moneyFlowIndex',source:moneyFlowIndex.source,kind:moneyFlowIndex.kind,date:moneyFlowIndex.date});
  if(accumulation?.status==='ok')ev.push({id:'accumulation',source:accumulation.source,kind:accumulation.kind,date:accumulation.date});
  if(cciWilliams?.status==='ok')ev.push({id:'cciWilliams',source:cciWilliams.source,kind:cciWilliams.kind,date:cciWilliams.date});
  if(ichimoku?.status==='ok')ev.push({id:'ichimoku',source:ichimoku.source,kind:ichimoku.kind,date:ichimoku.date});
  if(parabolicSar?.status==='ok')ev.push({id:'parabolicSar',source:parabolicSar.source,kind:parabolicSar.kind,date:parabolicSar.date});
  if(aroon?.status==='ok')ev.push({id:'aroon',source:aroon.source,kind:aroon.kind,date:aroon.date});
  if(vortex?.status==='ok')ev.push({id:'vortex',source:vortex.source,kind:vortex.kind,date:vortex.date});
  if(chaikin?.status==='ok')ev.push({id:'chaikin',source:chaikin.source,kind:chaikin.kind,date:chaikin.date});
  if(ultimateOscillator?.status==='ok')ev.push({id:'ultimateOscillator',source:ultimateOscillator.source,kind:ultimateOscillator.kind,date:ultimateOscillator.date});
  if(keltner?.status==='ok')ev.push({id:'keltner',source:keltner.source,kind:keltner.kind,date:keltner.date});
  if(Array.isArray(bars)&&bars.length)ev.push({id:'bars',source:'tencent-daily',kind:'native',date:bars[bars.length-1]?.date});
  if(patterns6?.status==='ok')ev.push({id:'patterns6',source:patterns6.source,kind:patterns6.kind,date:patterns6.date});
  if(radarOffline?.status==='ok')ev.push({id:'radarOffline',granularity:radarOffline.minutePoints?'minute':'daily',source:radarOffline.source,kind:radarOffline.kind,date:radarOffline.date});
  if(fourteenRecheck&&(fourteenRecheck.status==='ok'||fourteenRecheck.status==='partial'))ev.push({id:'fourteenRecheck',source:fourteenRecheck.source,kind:fourteenRecheck.kind,date:fourteenRecheck.tradeDate});
  if(paperEquity?.status==='ok')ev.push({id:'paperEquity',source:paperEquity.source,kind:paperEquity.kind,date:paperEquity.currentDate});
  // 任务14:多周期混合分钟/日级,含分钟档标 minute、纯日周月标 daily,
  // 永不 realtime,不进盘中信号白名单。
  if(multiTimeframe?.status==='ok')ev.push({id:'multiTimeframe',granularity:multiTimeframe.okScales.some(x=>x<240)?'minute':'daily',source:multiTimeframe.source,kind:multiTimeframe.kind,date:multiTimeframe.date});
  return classifyDataTiers(ev,now,targetDay);
}
// batch82 行情时效接核心链：MD07/SYS01/SYS02 用本链实值复核
// （主备报价/交易阶段/行情日对目标日），调用方自报不得覆盖；
// 其余 13 编号（源授权/覆盖/熔断/耗时/排序/限频/快照/去重/全市场
// 覆盖/缺页/文档/日线连续/指标依赖）核心链无证据入参，须调用方经
// marketEvidence 传入真实证据才复核，缺失如实 missing 不造数。
// 任一 rejected 为硬门禁（证据在场但不合格不静默放行）；
// missing/incomplete 只登记缺失，不升级也不冒充签收。
const BATCH82_AUTO_IDS = ['MD07', 'SYS01', 'SYS02'];
export function auditCoreMarketTimeliness({ code, raw, backup, now,
  targetDay, isTradingDay, minutes, marketEvidence } = {}) {
  const opts = { now, today: targetDay };
  const atOf = q => Number.isFinite(q?.at) ? q.at
    : (q?.date && q?.time ? Date.parse(`${q.date}T${q.time}+08:00`) : null);
  const primaryAt = atOf(raw);
  // 备份非 ok（stale/invalid/missing）不作主备复核证据，防旧价洗白。
  const backupOk = backup && (backup.status == null || backup.status === 'ok')
    ? backup : null;
  const backupAt = atOf(backupOk);
  const auto = {
    SYS01: auditMarketTimeliness('SYS01', { isTradingDay, minutes }, opts),
    SYS02: raw?.date
      ? auditMarketTimeliness('SYS02',
          { dataDay: raw.date, targetDay, isTradingDay }, opts)
      : { id: 'SYS02', state: 'missing', ok: false,
          reasons: ['行情日期缺失，未判定'], computed: null,
          acceptance: 'not-formally-accepted' },
    MD07: (raw && backupOk && Number.isFinite(primaryAt) &&
        Number.isFinite(backupAt))
      ? auditMarketTimeliness('MD07', {
          primary: { code, quoteAt: primaryAt, price: raw.price },
          backup: { code: backupOk.code ?? code, quoteAt: backupAt,
            price: backupOk.price } }, opts)
      : { id: 'MD07', state: 'missing', ok: false,
          reasons: ['主备双源报价不齐，未判定（单源不冒充主备复核）'],
          computed: null, acceptance: 'not-formally-accepted' }
  };
  const evidence = marketEvidence && typeof marketEvidence === 'object' &&
    !Array.isArray(marketEvidence) ? marketEvidence : {};
  const ignoredAutoIds = BATCH82_AUTO_IDS.filter(id => id in evidence);
  const results = BATCH82_IDS.map(id => auto[id] ??
    (evidence[id] != null
      ? auditMarketTimeliness(id, evidence[id], opts)
      : { id, state: 'missing', ok: false,
          reasons: ['核心链无此证据入参，未判定'], computed: null,
          acceptance: 'not-formally-accepted' }));
  const counts = { pass: 0, rejected: 0, incomplete: 0, missing: 0 };
  for (const r of results) counts[r.state] = (counts[r.state] ?? 0) + 1;
  const rejectedIds = results.filter(r => r.state === 'rejected')
    .map(r => r.id);
  const undecidedIds = results
    .filter(r => r.state === 'missing' || r.state === 'incomplete')
    .map(r => r.id);
  return { source: 'batch82-market-timeliness', results, counts,
    rejectedIds, undecidedIds, ignoredAutoIds,
    gate: rejectedIds.length ? 'blocked' : 'not-blocked',
    acceptance: 'not-formally-accepted' };
}
function wireMarketTimeliness(mt, wired, missingInputs) {
  wired = [...(wired || []),
    `marketTimeliness:batch82复核pass${mt.counts.pass}/拒${mt.counts.rejected}/未全${mt.counts.incomplete}/缺${mt.counts.missing}(MD07/SYS01/SYS02核心链实值,其余须marketEvidence真实证据,不冒充签收)`];
  if (mt.undecidedIds.length)
    missingInputs.push(`marketTimeliness:${mt.undecidedIds.join(',')}`);
  if (mt.rejectedIds.length)
    missingInputs.push(`marketTimeliness-rejected:${mt.rejectedIds.join(',')}`);
  return wired;
}

// remaining7 任务C 策略证据组装：四模块在正式核心链内真调用。
// 口径：调度15秒门是硬门（未判定不进信号且自动排重点复核）；
// K线业务同族1票、挂五消费方新增0票不升级裁决；工作台异动与
// 自算异动只发现不产生信号，突破站稳回踩提示为研究提示进
// pipeline 证据阶段与裁决说明，不改十四/36/形态正式计数与阈值。
export async function buildStrategyEvidence({code,market='sh',now,raw,at,
  series,bars,book,metrics,patterns6,fourteenRecheck,rules36,poolsView,
  radarOffline,mtfByScale,mtfPerScale,marketScheduler,klineCache,
  workbenchFetchImpl,workbenchRefreshGuard,workbenchUnacked,
  selfCalcLevel,selfCalcLevelSource,sectorRecords,sectorName,
  previousSeal}={}) {
  const key=market+code;
  const signalAt=raw?.date&&raw?.time?`${raw.date} ${raw.time}`:null;
  const scheduler=marketScheduler instanceof MarketScheduler
    ?marketScheduler:new MarketScheduler();
  const cache=klineCache instanceof KlineCache?klineCache:new KlineCache();
  // 1) 行情调度：15秒决策门 + 未判定自动复核 + 重点派发回报覆盖
  const gateRow={code,price:raw?.price??null,at:at??null};
  const gated=gateAndRequeue(scheduler,[gateRow],now);
  const gate=gated.eligible[0]?.gate??gated.undetermined[0]?.gate
    ??decisionGate(gateRow,now);
  let dispatch=null;
  if(gate.canSignal){
    scheduler.enqueueFocus([code],now);
    const next=scheduler.nextTask(now);
    if(next.task){
      const outcome=scheduler.reportOutcome(next.task.id,
        {ok:true,rows:[gateRow],latencyMs:null},now);
      dispatch={taskId:next.task.id,kind:next.task.kind,
        source:next.task.source,isBackup:next.task.isBackup===true,
        outcomeStatus:outcome.status,coverage:outcome.coverage??null,
        degraded:outcome.degraded===true};
    }else dispatch={taskId:null,reason:next.reason,retryAt:next.retryAt??null};
  }
  // K线缓存增量计划 + 本轮七档 bars 合并（冲突如实标 needsFullRefetch）
  const cachePlan=signalAt?cache.plan([code],
    {focus:new Set([code]),now:signalAt}):{plan:[],invalid:[]};
  const merges=[];
  for(const [scale,scaleBars] of Object.entries(mtfByScale??{})){
    const m=cache.merge(code,Number(scale),scaleBars,
      {fetchedAt:now,now:signalAt??''});
    merges.push({scale:Number(scale),status:m.status,
      accepted:m.accepted,totalBars:m.totalBars,
      needsFullRefetch:m.needsFullRefetch===true,
      conflicts:m.conflicts?.length??0});
  }
  // 2) K线业务：七档结构证据挂六形态/十四/36/22池/Radar（0票）
  const klineBusiness=buildKlineBusiness({code,signalAt,
    byScale:mtfByScale??{},perScale:mtfPerScale});
  const slim=r=>({status:r?.status??'rejected',
    reason:r?.reason??null,votesAdded:r?.votesAdded??0,
    membershipChanged:r?.membershipChanged===true,
    eventsCreated:r?.eventsCreated??0,
    verdictChanged:r?.verdictChanged===true,
    auxiliary:r?.consumer?.klineAuxiliary??null});
  const missingConsumer=(name)=>({status:'rejected',
    reason:`${name}-missing`,votesAdded:0,membershipChanged:false,
    eventsCreated:0,verdictChanged:false,auxiliary:null});
  const attachments={
    patterns6:patterns6?slim(attachToPatterns6(patterns6,klineBusiness))
      :missingConsumer('patterns6'),
    fourteen:fourteenRecheck
      ?slim(attachToFourteen(fourteenRecheck,klineBusiness))
      :missingConsumer('fourteen'),
    rules36:Array.isArray(rules36)&&rules36.length
      ?slim(attachToRules36(rules36,klineBusiness,code))
      :missingConsumer('rules36'),
    pools22:Array.isArray(poolsView)
      ?slim(attachToPools22(poolsView,klineBusiness,code))
      :missingConsumer('pools22'),
    radar:radarOffline?slim(attachToRadar(radarOffline,klineBusiness))
      :missingConsumer('radar')};
  // 3) 工作台：注入 fetch 才真供数（报价五档三指数+七档），未注入
  // 用核心链已取报价/分时/日线做异动识别，不假装已供数。
  let supply=null,refresh=null;
  if(typeof workbenchFetchImpl==='function'){
    supply=await fetchWorkbenchSupply(key,
      {fetchImpl:workbenchFetchImpl,now:signalAt});
    const guard=workbenchRefreshGuard
      &&typeof workbenchRefreshGuard.next==='function'
      &&typeof workbenchRefreshGuard.accept==='function'
      ?workbenchRefreshGuard:createRefreshGuard();
    refresh=supply?.quote?.asOf
      ?guard.accept(guard.next(),supply.quote.asOf)
      :{accepted:false,reason:'supply-quote-missing'};
  }
  const wbQuote=supply?.quote??{symbol:key,price:raw?.price??null,
    pct:Number.isFinite(raw?.prevClose)&&raw.prevClose>0
      ?(raw.price-raw.prevClose)/raw.prevClose*100:null,
    volumeShares:Number.isFinite(raw?.volume)?raw.volume:null,
    asOf:signalAt};
  const history=(Array.isArray(series)?series:[])
    .filter(p=>p&&p.code===code)
    .map(p=>({symbol:key,price:p.price,at:p.at,
      volumeShares:Number.isFinite(p.vol)?p.vol*100:null}));
  const anomalies=detectWorkbenchAnomalies({quote:wbQuote,history,
    dailyBars:Array.isArray(bars)?bars:[],
    unacked:workbenchUnacked instanceof Set?workbenchUnacked:new Set()});
  const workbench={status:anomalies.status,
    supplyStatus:supply?supply.status:'not-injected',
    equivalentImplementation:true,
    indices:supply?.indices??[],refresh,
    anomalies:anomalies.events,ma20:movingAverage(bars,20),
    note:'工作台异动只进观察(signal=false),不产生策略信号'};
  // 4) 自算信号：分时序列+原生盘口封单+关口（调用方关口优先，
  // 否则此前20日高点自算并标注来源；样本不足如实未判定）
  let level=Number.isFinite(selfCalcLevel)&&selfCalcLevel>0
    ?selfCalcLevel:null;
  let levelSource=typeof selfCalcLevelSource==='string'
    &&selfCalcLevelSource.trim()?selfCalcLevelSource.trim():null;
  if(level===null&&Array.isArray(bars)){
    const prior=bars.filter(b=>b&&b.code===code
      &&Number.isFinite(b.high)&&b.high>0
      &&(!raw?.date||b.date<raw.date)).slice(-20);
    if(prior.length>=5){
      level=Math.max(...prior.map(b=>b.high));
      levelSource='calculated:daily-bars-prior-20d-high';
    }
  }
  const selfCalcFull=evaluateSelfCalcSignal({code,now,
    points:Array.isArray(series)?series:[],book:book??null,
    limitUp:metrics?.limitUp??null,
    limitUpSource:metrics?.limitUp!=null?'tencent-free':null,
    level,levelSource,sectorRecords,sectorName,previousSeal});
  const selfCalc={overall:selfCalcFull.overall,
    anomaly:{status:selfCalcFull.anomaly.status,
      isAnomaly:selfCalcFull.anomaly.isAnomaly===true,kind:'calculated'},
    confirmation:selfCalcFull.confirmation,
    structure:{state:selfCalcFull.structure.state,
      determined:selfCalcFull.structure.determined===true,
      promptEligible:selfCalcFull.structure.promptEligible===true,
      level:selfCalcFull.structure.level,
      levelSource:selfCalcFull.structure.levelSource,
      breakoutAt:selfCalcFull.structure.breakoutAt,
      holdAchievedAt:selfCalcFull.structure.holdAchievedAt,
      pullbackAt:selfCalcFull.structure.pullbackAt,
      reclaimAt:selfCalcFull.structure.reclaimAt,
      reasons:selfCalcFull.structure.reasons},
    seal:{status:selfCalcFull.seal.status,
      determined:selfCalcFull.seal.determined===true,
      sealAmountYuan:selfCalcFull.seal.sealAmountYuan},
    signalPrompt:selfCalcFull.signalPrompt,
    undeterminedReasons:selfCalcFull.undeterminedReasons,
    invalidations:selfCalcFull.invalidations};
  // 异动插队：工作台/自算异动只排调度复核，不直达信号
  let anomalyEnqueue=null;
  const anomalyReasons=[
    ...anomalies.events.map(e=>`workbench:${e.type}`),
    ...(selfCalc.anomaly.isAnomaly?['selfcalc:speed-anomaly']:[])];
  if(anomalyReasons.length&&Number.isFinite(now))
    anomalyEnqueue=scheduler.enqueueAnomaly([code],now,
      {reason:anomalyReasons.join(',')});
  const attachedNames=Object.entries(attachments)
    .filter(([,v])=>v.status==='attached').map(([k])=>k);
  const strategyEvidence={code,at:now??null,signalAt,gate,
    scheduling:{requeuedCodes:gated.requeuedCodes,dispatch,
      anomalyEnqueue,snapshot:scheduler.snapshot(now),
      klineCache:{planCount:cachePlan.plan.length,
        plan:cachePlan.plan,merges,
        needsFullRefetchScales:merges.filter(m=>m.needsFullRefetch)
          .map(m=>m.scale)}},
    workbench,klineBusiness,attachments,selfCalc,
    votesAdded:0,canUpgradeVerdict:false,
    acceptance:'not-formally-accepted'};
  const wired=[`strategyEvidence:调度门${gate.state}`+
    `(15秒${gate.canSignal?'可判定':'未判定排复核'+gated.requeuedCodes.join('/')})`+
    ` K线业务${klineBusiness.status}可用${klineBusiness.okScales.length}/7档`+
    `挂载[${attachedNames.join('/')||'无'}]新增0票`+
    ` 工作台异动${anomalies.events.length}条(供数${workbench.supplyStatus})`+
    ` 自算${selfCalc.overall}/结构${selfCalc.structure.state}`+
    `(关口${selfCalc.structure.level??'未判定'} ${selfCalc.structure.levelSource??''})`];
  const missing=[];
  if(!gate.canSignal)missing.push('decisionGate-undetermined');
  if(klineBusiness.status!=='ok')missing.push('klineBusiness');
  if(supply&&supply.status!=='ok')missing.push('workbenchSupply');
  return {strategyEvidence,wired,missing,scheduler,klineCache:cache};
}

export async function runCoreChain({
  code,
  market = 'sh',
  fetchImpl,
  now,
  decisionClock,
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
  reviewPrices,
  reviewReturns,
  reviewSamples,
  reviewReturnsMeta,
  reviewEvidence,
  declaredAccount,
  learning,
  riskLimits,
  fourteenRecheck,
  paperEquity,
  peakEquity,
  backupFetchImpl,
  seriesFetchImpl,
  fundFetchImpl,
  sectorFetchImpl,
  indexFetchImpl,
  barsFetchImpl,
  fundamentalsFetchImpl,
  klineFetchImpl,
  multiTimeframeBars,
  marketEvidence,
  poolsView,
  marketScheduler,
  klineCache,
  workbenchFetchImpl,
  workbenchRefreshGuard,
  workbenchUnacked,
  selfCalcLevel,
  selfCalcLevelSource,
  sectorRecords,
  sectorName,
  previousSeal
}) {
  const values = {
    patterns, fourteen, rules36, pools, bars, ledgerA, ledgerB, positions,
    account, declaredAccount, order, radar, series, notify, reviewEvidence, learning, riskLimits, role, minutes
  };
  const missingInputs = INPUTS.filter(k => values[k] == null);

  const key = market + code;
  const fetched = await fetchSinaQuotes([key], {
    fetchImpl,
    expectedDate: targetDay
  });
  const raw0 = fetched?.quotes?.[key] ?? null;
  let raw = raw0?.status === 'ok' && payloadRejection(raw0) ? null : raw0;
  let prefetchedBackup = null, failover = false;

  // 主源缺失/旧日期而备份源当日 ok：故障切换用备份价进链，
  // 如实标 failover 单源，不冒充双源验证。
  if ((!raw || raw.status !== 'ok') && backupFetchImpl) {
    prefetchedBackup = await fetchTencentQuote(key, { fetchImpl: backupFetchImpl, expectedDate: targetDay });
    if (prefetchedBackup?.status === 'ok') {
      raw = { ...prefetchedBackup, status: 'ok', failoverFrom: raw?.status ?? 'missing' };
      failover = true;
    }
  }
  // 第二十三轮：腾讯分时接 series（涨速 calcSpeed 此前零真实输入）。
  // 调用方已给 series 不覆盖；未注入 seriesFetchImpl 不假执行。
  let minute = null;
  if (series == null && seriesFetchImpl) {
    minute = await fetchTencentMinute(key, {fetchImpl: seriesFetchImpl,
      expectedDate: raw?.status === 'stale' ? raw.date : targetDay});
    if (minute.status === 'ok' && minute.code === code && minute.points.length) {
      series = minute.points;
      wired = [...(wired || []), `series:分时${minute.points.length}点(腾讯1分钟)`];
      const i = missingInputs.indexOf('series');
      if (i >= 0) missingInputs.splice(i, 1);
    }
  }
  // 第二十八轮：日线 bars 缺失时取腾讯未复权日线（此前只靠登录
  // /api/kline）。已有 bars 不覆盖；末根日期须与行情日期一致，
  // 末收与现价偏差>5% 视为串股/口径错位整组不用。
  let dailyBars = null;
  if (bars == null && barsFetchImpl && raw?.date) {
    dailyBars = await fetchTencentDailyBars(key, {fetchImpl: barsFetchImpl, expectedDate: raw.date});
    const last = dailyBars.bars[dailyBars.bars.length - 1];
    if (dailyBars.status === 'ok' && dailyBars.code === code && last &&
        Math.abs(last.close - raw.price) / raw.price <= 0.05) {
      bars = dailyBars.bars;
      wired = [...(wired || []), `bars:${bars.length}根日线(腾讯未复权,末根${dailyBars.date})`];
      const i = missingInputs.indexOf('bars');
      if (i >= 0) missingInputs.splice(i, 1);
    }
  }
  // 任务14:多周期K线七档(5/15/30/60/日/周/月)接核心链辅助证据。
  // 注入 klineFetchImpl 才取数(单股重点档,单档失败隔离);或调用方
  // 传 multiTimeframeBars(byScale,缓存复用)不重拉。signalAt=报价
  // 时刻,只用已完成K线防未来;同族结构票恒<=1,辅助不进形态/十四/
  // 36 计票、不造入池/雷达事件、不升级裁决。无报价锚不取不算。
  let multiTimeframe = null, multiTimeframeFetch = null;
  let mtfByScale = null, mtfPerScale = null;
  const mtfSignalAt = raw?.date && raw?.time ? `${raw.date} ${raw.time}` : null;
  if (mtfSignalAt && (multiTimeframeBars || klineFetchImpl)) {
    let byScale = multiTimeframeBars ?? null;
    if (!byScale) {
      const nowText = Number.isFinite(now)
        ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: false }).format(new Date(now)) : mtfSignalAt;
      multiTimeframeFetch = await fetchMultiTimeframeKline(key,
        { fetchImpl: klineFetchImpl, now: nowText, quoteClose: raw.price });
      if (multiTimeframeFetch.code === code) {
        byScale = multiTimeframeFetch.byScale;
        mtfPerScale = multiTimeframeFetch.perScale ?? null;
      }
    }
    mtfByScale = byScale;
    if (byScale) multiTimeframe = multiTimeframeEvidence(byScale, code, mtfSignalAt);
  }
  if (multiTimeframe?.status === 'ok')
    wired = [...(wired || []), `multiTimeframe:七档可用${multiTimeframe.okScales.length}/7(${multiTimeframe.okScales.map(x=>SINA_SCALE_LABEL[x]).join('/')})趋势对齐${multiTimeframe.trendAligned}突破档${multiTimeframe.breakoutScales.length}结构票${multiTimeframe.structureVotes}(同族只计1票,辅助证据不进形态/十四/36计票,池/雷达仅辅助不造入池/事件,新浪复权未核实${raw?.status==='ok'?'':',stale不进信号'})`];
  else missingInputs.push('multiTimeframe');
  if (!raw || raw.status !== 'ok') {
    // stale 主源也取备份交叉核价（同旧日期一致只证明双源同价，
    // 不把 stale 升级为信号）；备份失败如实单源。
    let staleBackup = null, staleCross = null;
    if (raw?.status === 'stale' && backupFetchImpl) {
      staleBackup = prefetchedBackup?.date === raw.date ? { ...prefetchedBackup, status: 'ok' }
        : await fetchTencentQuote(key, { fetchImpl: backupFetchImpl, expectedDate: raw.date });
      staleCross = crossCheckQuotes({ ...raw, status: 'ok' }, staleBackup);
    }
    if (!staleCross?.verified) missingInputs.push('single-source-no-backup');
    // 第二十五轮：主力资金随 stale 暴露供核对，裁决仍 blocked
    let staleFund = null;
    if (raw?.status === 'stale' && fundFetchImpl) {
      staleFund = await fetchSinaFundFlow(key, { fetchImpl: fundFetchImpl,
        expectedDate: raw.date, expectedClose: raw.price,
        expectedAmountYuan: staleBackup?.metrics?.amountWan != null ? staleBackup.metrics.amountWan * 10000 : null });
      if (staleFund.status === 'ok' && staleFund.code === code)
        wired = [...(wired || []), `fundFlow:主力净${staleFund.netAmountYuan}元/占比${(staleFund.netRatio*100).toFixed(2)}%(新浪厂商计算=超大+大,stale不进信号)`];
      else missingInputs.push('fundFlow');
    } else missingInputs.push('fundFlow');
    // 第二十六轮：板块异动随 stale 暴露供核对（回包无日期，不冒充当日）
    let staleSector = null;
    if (sectorFetchImpl) {
      staleSector = await fetchSinaIndustryBoards({ fetchImpl: sectorFetchImpl });
      if (staleSector.status === 'ok')
        wired = [...(wired || []), `sector:行业${staleSector.boardCount}涨${staleSector.up}/跌${staleSector.down}领涨${staleSector.top.name}${staleSector.top.changePct.toFixed(2)}%(新浪原生,无时点不进信号)`];
      else missingInputs.push('sector');
    } else missingInputs.push('sector');
    // 第二十七轮：大盘指数随 stale 暴露供核对（同旧日期才展示，裁决仍 blocked）
    let staleIndex = null;
    if (indexFetchImpl) {
      staleIndex = await fetchSinaIndexes({fetchImpl: indexFetchImpl, expectedDate: raw?.date ?? targetDay});
      if (staleIndex.status === 'ok')
        wired = [...(wired || []), `index:${staleIndex.indexes.map(i=>`${i.name}${i.changePct>=0?'+':''}${i.changePct.toFixed(2)}%`).join('/')}(新浪原生,${staleIndex.date}不进信号)`];
      else missingInputs.push('index');
    } else missingInputs.push('index');
    // 第二十九轮：财务关键指标随 stale 暴露供核对（发布日须不晚于
    // 行情日，裁决仍 blocked）
    let staleFundamentals = null;
    if (fundamentalsFetchImpl && raw?.date) {
      staleFundamentals = await fetchSinaFundamentals(key, {fetchImpl: fundamentalsFetchImpl, asOfDate: raw.date});
      if (staleFundamentals.status === 'ok' && staleFundamentals.code === code)
        wired = [...(wired || []), `fundamentals:${staleFundamentals.periodEnd}报告EPS${staleFundamentals.metrics.epsBasicYuan.value}元/ROE${staleFundamentals.metrics.roeWeightedPct.value}%/归母净利同比${staleFundamentals.metrics.netProfitParentYuan.yoy==null?'缺失':(staleFundamentals.metrics.netProfitParentYuan.yoy*100).toFixed(2)+'%'}(新浪厂商计算,${staleFundamentals.publishDate}发布${staleFundamentals.audit ?? ''},stale不进信号)`];
      else missingInputs.push('fundamentals');
    } else missingInputs.push('fundamentals');
    // 第三十轮：技术指标随 stale 暴露供核对（bars 末根=行情日才算，
    // 自行计算口径，裁决仍 blocked）
    const staleTechnical = bars && raw?.date
      ? computeTechnical(bars, code, raw.date) : null;
    if (staleTechnical?.status === 'ok')
      wired = [...(wired || []), `technical:MA20${staleTechnical.ma20?.toFixed(2) ?? '样本不足'}/偏离${staleTechnical.deviation20Pct?.toFixed(2) ?? '缺失'}%/量比5${staleTechnical.volRatio5?.toFixed(2) ?? '缺失'}/连涨${staleTechnical.upStreak ?? '缺失'}日(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('technical');
    const staleOscillators = bars && raw?.date
      ? computeOscillators(bars, code, raw.date) : null;
    if (staleOscillators?.status === 'ok')
      wired = [...(wired || []), `oscillators:RSI14${staleOscillators.rsi14?.toFixed(1) ?? '样本不足'}/MACD柱${staleOscillators.macdHist?.toFixed(3) ?? '样本不足'}/K${staleOscillators.k?.toFixed(1) ?? '样本不足'} D${staleOscillators.d?.toFixed(1) ?? '样本不足'} J${staleOscillators.j?.toFixed(1) ?? '样本不足'}(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('oscillators');
    const staleVolatility = bars && raw?.date
      ? computeVolatility(bars, code, raw.date) : null;
    if (staleVolatility?.status === 'ok')
      wired = [...(wired || []), `volatility:ATR14${staleVolatility.atr14?.toFixed(3) ?? '样本不足'}(${staleVolatility.atrPct?.toFixed(2) ?? '缺失'}%)/布林%B${staleVolatility.bollPctB?.toFixed(2) ?? '样本不足'}/距60日高${staleVolatility.distHigh60Pct?.toFixed(2) ?? '样本不足'}%(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('volatility');
    const staleReturns = bars && raw?.date
      ? computeReturns(bars, code, raw.date) : null;
    if (staleReturns?.status === 'ok')
      wired = [...(wired || []), `returns:20日${staleReturns.ret20Pct?.toFixed(2) ?? '样本不足'}%/60日${staleReturns.ret60Pct?.toFixed(2) ?? '样本不足'}%/60日最大回撤${staleReturns.maxDrawdown60Pct?.toFixed(2) ?? '样本不足'}%(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('returns');
    const stalePricePosition = bars && raw?.date
      ? computePricePosition(bars, code, raw.date) : null;
    if (stalePricePosition?.status === 'ok')
      wired = [...(wired || []), `pricePosition:20日位置${stalePricePosition.pos20Pct?.toFixed(1) ?? '样本不足'}%/60日位置${stalePricePosition.pos60Pct?.toFixed(1) ?? '样本不足'}%(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('pricePosition');
    const staleVolumeStructure = bars && raw?.date
      ? computeVolumeStructure(bars, code, raw.date) : null;
    if (staleVolumeStructure?.status === 'ok')
      wired = [...(wired || []), `volumeStructure:近5/此前15均量比${staleVolumeStructure.vol5vs20Ratio?.toFixed(2) ?? '样本不足'}/20日上涨量占比${staleVolumeStructure.upVolShare20Pct?.toFixed(1) ?? '样本不足'}%(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('volumeStructure');
    const staleGapStructure = bars && raw?.date
      ? computeGapStructure(bars, code, raw.date) : null;
    if (staleGapStructure?.status === 'ok')
      wired = [...(wired || []), `gapStructure:20日上跳${staleGapStructure.gapUpCount20 ?? '样本不足'}次/下跳${staleGapStructure.gapDownCount20 ?? '样本不足'}次/最近跳空${staleGapStructure.lastGapPct?.toFixed(2) ?? '样本不足'}%(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('gapStructure');
    const staleCandleStructure = bars && raw?.date
      ? computeCandleStructure(bars, code, raw.date) : null;
    if (staleCandleStructure?.status === 'ok')
      wired = [...(wired || []), `candleStructure:20日实体占比${staleCandleStructure.bodyShare20Pct?.toFixed(1) ?? '零振幅缺失'}%/上影${staleCandleStructure.upperShadowShare20Pct?.toFixed(1) ?? '缺失'}%/下影${staleCandleStructure.lowerShadowShare20Pct?.toFixed(1) ?? '缺失'}%/收盘位置${staleCandleStructure.closePos20Pct?.toFixed(1) ?? '缺失'}%(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('candleStructure');
    const staleCostStructure = bars && raw?.date
      ? computeCostStructure(bars, code, raw.date) : null;
    if (staleCostStructure?.status === 'ok')
      wired = [...(wired || []), `costStructure:20日VWAP近似${staleCostStructure.vwap20?.toFixed(2) ?? '零量缺失'}/偏离${staleCostStructure.devFromVwap20Pct?.toFixed(2) ?? '缺失'}%/60日偏离${staleCostStructure.devFromVwap60Pct?.toFixed(2) ?? '样本不足'}%(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('costStructure');
    const staleTrendStrength = bars && raw?.date
      ? computeTrendStrength(bars, code, raw.date) : null;
    if (staleTrendStrength?.status === 'ok')
      wired = [...(wired || []), `trendStrength:ADX14 ${staleTrendStrength.adx14?.toFixed(1) ?? '样本不足'}/+DI${staleTrendStrength.plusDi14?.toFixed(1) ?? '缺失'}/-DI${staleTrendStrength.minusDi14?.toFixed(1) ?? '缺失'}(日线自行计算未复权,ADX只表强度不表方向,stale不进信号)`];
    else missingInputs.push('trendStrength');
    const staleMoneyFlowIndex = bars && raw?.date
      ? computeMoneyFlowIndex(bars, code, raw.date) : null;
    if (staleMoneyFlowIndex?.status === 'ok')
      wired = [...(wired || []), `moneyFlowIndex:MFI14 ${staleMoneyFlowIndex.mfi14?.toFixed(1) ?? '零量/全平缺失'}/正流${staleMoneyFlowIndex.posFlowDays14 ?? '样本不足'}日负流${staleMoneyFlowIndex.negFlowDays14 ?? '缺失'}日(日线自行计算未复权,非主力净流入,stale不进信号)`];
    else missingInputs.push('moneyFlowIndex');
    const staleAccumulation = bars && raw?.date
      ? computeAccumulation(bars, code, raw.date) : null;
    if (staleAccumulation?.status === 'ok')
      wired = [...(wired || []), `accumulation:OBV20净比${staleAccumulation.obvNetRatio20Pct?.toFixed(1) ?? '零量/样本不足'}%/A-D20净比${staleAccumulation.adNetRatio20Pct?.toFixed(1) ?? '缺失'}%(日线自行计算未复权,非主力净流入,stale不进信号)`];
    else missingInputs.push('accumulation');
    const staleCciWilliams = bars && raw?.date
      ? computeCciWilliams(bars, code, raw.date) : null;
    if (staleCciWilliams?.status === 'ok')
      wired = [...(wired || []), `cciWilliams:CCI14 ${staleCciWilliams.cci14?.toFixed(1) ?? '样本不足/恒定价'}/Williams%R14 ${staleCciWilliams.williamsR14?.toFixed(1) ?? '缺失'}(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('cciWilliams');
    const staleIchimoku = bars && raw?.date
      ? computeIchimoku(bars, code, raw.date) : null;
    if (staleIchimoku?.status === 'ok')
      wired = [...(wired || []), `ichimoku:转折${staleIchimoku.tenkan9?.toFixed(2) ?? '样本不足'}/基准${staleIchimoku.kijun26?.toFixed(2) ?? '样本不足'}/价相对当前云${staleIchimoku.priceCloudPos ?? '样本不足'}${staleIchimoku.priceVsCloudPct?.toFixed(2) ?? ''}%(日线自行计算未复权,当前云为26根前生成防未来函数,stale不进信号)`];
    else missingInputs.push('ichimoku');
    const staleParabolicSar = bars && raw?.date
      ? computeParabolicSar(bars, code, raw.date) : null;
    if (staleParabolicSar?.status === 'ok')
      wired = [...(wired || []), `parabolicSar:SAR${staleParabolicSar.sar?.toFixed(2) ?? '样本不足'}/方向${staleParabolicSar.trend ?? '缺失'}/价相对SAR${staleParabolicSar.sarVsClosePct?.toFixed(2) ?? ''}%/AF${staleParabolicSar.af ?? '缺失'}(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('parabolicSar');
    const staleAroon = bars && raw?.date
      ? computeAroon(bars, code, raw.date) : null;
    if (staleAroon?.status === 'ok')
      wired = [...(wired || []), `aroon:Up${staleAroon.aroonUp25 ?? '样本不足'}/Down${staleAroon.aroonDown25 ?? '缺失'}/Osc${staleAroon.oscillator25 ?? '缺失'}(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('aroon');
    const staleVortex = bars && raw?.date
      ? computeVortex(bars, code, raw.date) : null;
    if (staleVortex?.status === 'ok')
      wired = [...(wired || []), `vortex:VI+${staleVortex.viPlus14?.toFixed(3) ?? '样本不足/恒定价'}/VI-${staleVortex.viMinus14?.toFixed(3) ?? '缺失'}/差${staleVortex.viSpread14?.toFixed(3) ?? '缺失'}(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('vortex');
    const staleChaikin = bars && raw?.date
      ? computeChaikin(bars, code, raw.date) : null;
    if (staleChaikin?.status === 'ok')
      wired = [...(wired || []), `chaikin:CO${staleChaikin.chaikin?.toFixed(0) ?? '样本不足'}/末MFM${staleChaikin.lastMfm?.toFixed(3) ?? '缺失'}(日线自行计算未复权,量单位随源手,非盘中主力资金,stale不进信号)`];
    else missingInputs.push('chaikin');
    const staleUltimateOscillator = bars && raw?.date
      ? computeUltimateOscillator(bars, code, raw.date) : null;
    if (staleUltimateOscillator?.status === 'ok')
      wired = [...(wired || []), `ultimateOscillator:UO${staleUltimateOscillator.uo?.toFixed(1) ?? '样本不足/恒定价'}/avg7 ${staleUltimateOscillator.avg7?.toFixed(3) ?? '缺失'}(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('ultimateOscillator');
    const staleKeltner = bars && raw?.date
      ? computeKeltner(bars, code, raw.date) : null;
    if (staleKeltner?.status === 'ok')
      wired = [...(wired || []), `keltner:EMA20 ${staleKeltner.ema20?.toFixed(2) ?? '样本不足'}/上轨${staleKeltner.upper?.toFixed(2) ?? '缺失'}/下轨${staleKeltner.lower?.toFixed(2) ?? '缺失'}/位置${staleKeltner.pricePos?.toFixed(2) ?? '恒定价/缺失'}(日线自行计算未复权,stale不进信号)`];
    else missingInputs.push('keltner');
    // batch51: 六形态/雷达离线随 stale 暴露研究证据,裁决仍 blocked
    const stalePatterns6 = bars && raw?.date
      ? computePatterns6(bars, code, raw.date) : null;
    if (stalePatterns6?.status === 'ok')
      wired = [...(wired || []), `patterns6:六形态结构指标${stalePatterns6.patterns.filter(p => p.metrics).length}/6有指标(日线自行计算未复权,无spec判unknown,stale不进信号)`];
    else missingInputs.push('patterns6');
    const staleRadarOffline = (series?.length || bars?.length)
      ? computeRadarOffline({code, series, bars, expectedDate: raw?.date, now,
          limitUp: staleBackup?.metrics?.limitUp ?? null,
          limitDown: staleBackup?.metrics?.limitDown ?? null}) : null;
    if (staleRadarOffline?.status === 'ok')
      wired = [...(wired || []), `radarOffline:离线研究事件${staleRadarOffline.events.length}条(${staleRadarOffline.events.map(e => e.type).join(',') || '无事件不冒充雷达正常'},分钟/日级不冒充实时,stale不进信号)`];
    else missingInputs.push('radarOffline');
    // batch82: stale/missing 路径同样复核（SYS02 跨日拒绝如实登记，
    // 裁决本已 blocked，不因复核 pass 升级 stale 行情）。
    const marketTimeliness = auditCoreMarketTimeliness({ code, raw,
      backup: staleBackup ?? prefetchedBackup, now, targetDay,
      isTradingDay, minutes, marketEvidence });
    wired = wireMarketTimeliness(marketTimeliness, wired, missingInputs);
    // remaining7 任务C：stale/missing 同样过调度门与策略证据组装，
    // 门未判定排重点复核；证据只供核对，裁决仍 blocked 不升级旧价。
    const staleAt = raw?.date && raw?.time
      ? Date.parse(`${raw.date}T${raw.time}+08:00`) : null;
    const strategyBuilt = await buildStrategyEvidence({code, market, now,
      raw, at: Number.isFinite(staleAt) ? staleAt : null, series, bars,
      book: staleBackup?.book ?? null,
      metrics: staleBackup?.metrics ?? raw?.metrics ?? null,
      patterns6: stalePatterns6, fourteenRecheck, rules36, poolsView,
      radarOffline: staleRadarOffline, mtfByScale, mtfPerScale,
      marketScheduler, klineCache, workbenchUnacked,
      selfCalcLevel, selfCalcLevelSource, sectorRecords, sectorName,
      previousSeal});
    const strategyEvidence = strategyBuilt.strategyEvidence;
    wired = [...(wired || []), ...strategyBuilt.wired];
    for (const m of strategyBuilt.missing)
      if (!missingInputs.includes(m)) missingInputs.push(m);
    const status = raw?.status || 'missing';
    const result = {
      status,
      stage: 'quote',
      candidate: false,
      singleSource: !staleCross?.verified,
      backup: staleBackup,
      book: staleBackup?.book ?? null,
      metrics: staleBackup?.metrics ?? raw?.metrics ?? null,
      series: series ?? null,
      fundFlow: staleFund?.status === 'ok' ? sinaDailyEvidence(staleFund,code,raw.date) : staleFund,
      sector: staleSector,
      index: staleIndex,
      dailyBars,
      fundamentals: staleFundamentals,
      technical: staleTechnical,
      oscillators: staleOscillators,
      volatility: staleVolatility,
      returns: staleReturns,
      pricePosition: stalePricePosition,
      volumeStructure: staleVolumeStructure,
      gapStructure: staleGapStructure,
      candleStructure: staleCandleStructure,
      costStructure: staleCostStructure,
      trendStrength: staleTrendStrength,
      moneyFlowIndex: staleMoneyFlowIndex,
      accumulation: staleAccumulation,
      cciWilliams: staleCciWilliams,
      ichimoku: staleIchimoku,
      parabolicSar: staleParabolicSar,
      aroon: staleAroon,
      vortex: staleVortex,
      chaikin: staleChaikin,
      ultimateOscillator: staleUltimateOscillator,
      keltner: staleKeltner,
      patterns6: stalePatterns6,
      radarOffline: staleRadarOffline,
      multiTimeframe,
      multiTimeframeFetch,
      multiTimeframeCardRows: cardEvidenceRows(multiTimeframe),
      strategyEvidence,
      klineBusiness: strategyEvidence.klineBusiness,
      klineBusinessCardRows: strategyEvidence.klineBusiness.cardRows,
      selfCalcSignal: strategyEvidence.selfCalc,
      workbenchMarket: strategyEvidence.workbench,
      marketScheduling: strategyEvidence.scheduling,
      marketScheduler: strategyBuilt.scheduler,
      klineCache: strategyBuilt.klineCache,
      fourteenRecheck: fourteenRecheck ?? null,
      paperEquity: paperEquity ?? null,
      peakEquity: peakEquity ?? (paperEquity?.status === 'ok' ? paperEquity.peakEquity : null),
      dataTiers: buildDataTiers({raw,book:staleBackup?.book,series,fundFlow:staleFund,sector:staleSector,index:staleIndex,fundamentals:staleFundamentals,technical:staleTechnical,oscillators:staleOscillators,volatility:staleVolatility,returns:staleReturns,pricePosition:stalePricePosition,volumeStructure:staleVolumeStructure,gapStructure:staleGapStructure,candleStructure:staleCandleStructure,costStructure:staleCostStructure,trendStrength:staleTrendStrength,moneyFlowIndex:staleMoneyFlowIndex,accumulation:staleAccumulation,cciWilliams:staleCciWilliams,ichimoku:staleIchimoku,parabolicSar:staleParabolicSar,aroon:staleAroon,vortex:staleVortex,chaikin:staleChaikin,ultimateOscillator:staleUltimateOscillator,keltner:staleKeltner,bars,patterns6:stalePatterns6,radarOffline:staleRadarOffline,fourteenRecheck,paperEquity,multiTimeframe},now,raw?.date??targetDay),
      crossCheck: staleCross,
      marketTimeliness,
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

  // 第二十一轮：腾讯第二源交叉验证（注入 backupFetchImpl 才取，不假执行）
  const backupRaw = failover ? null : backupFetchImpl
    ? await fetchTencentQuote(key, { fetchImpl: backupFetchImpl, expectedDate: targetDay })
    : null;
  const crossCheck = failover ? { state: 'backup-only-failover', verified: false, from: raw.failoverFrom }
    : crossCheckQuotes(raw, backupRaw);
  if (!crossCheck.verified) missingInputs.push('single-source-no-backup');
  // 第二十二轮：五档盘口接 pipeline（此前 orderBook 零调用者）。
  // 盘口只来自腾讯回包同刻字段，畸形整组 null 如实缺失；
  // 新鲜度/交叉由 pipeline orderBook 判定，不在此升级。
  const book = (failover ? raw.book : backupRaw?.book) ?? null;
  if (book && book.code === code) wired = [...(wired || []), 'book:五档盘口(腾讯同刻字段)'];
  else missingInputs.push('book');
  // 第二十四轮：原生指标（换手/量比/振幅/涨跌停/市值）随腾讯回包同刻
  // 进链，逐字段缺失 null 不填零，复算不一致 checks 如实不升级裁决。
  const metrics = (failover ? raw.metrics : backupRaw?.metrics) ?? null;
  if (metrics && [metrics.turnoverPct, metrics.volumeRatio, metrics.amplitudePct, metrics.limitUp].some(v => v != null))
    wired = [...(wired || []), `metrics:换手${metrics.turnoverPct ?? '缺失'}%/量比${metrics.volumeRatio ?? '缺失'}/振幅${metrics.amplitudePct ?? '缺失'}%(腾讯原生)`];
  else missingInputs.push('metrics');
  // 第二十五轮：主力资金净流入接新浪 MoneyFlow 原生（此前零真实来源）。
  // 回包无 code，以收盘价核对防串股；成交额复算不一致如实标注。
  let fundFlow = null;
  if (fundFetchImpl) {
    fundFlow = await fetchSinaFundFlow(key, { fetchImpl: fundFetchImpl,
      expectedDate: raw.date, expectedClose: raw.price,
      expectedAmountYuan: metrics?.amountWan != null ? metrics.amountWan * 10000 : null });
    if (fundFlow.status === 'ok' && fundFlow.code === code)
      wired = [...(wired || []), `fundFlow:主力净${fundFlow.netAmountYuan}元/占比${(fundFlow.netRatio*100).toFixed(2)}%/超大单净${fundFlow.r0NetYuan}元/大单净(派生)${fundFlow.r1NetYuan}元/${fundFlow.date}日级无时刻(新浪厂商计算=超大+大${Object.is(fundFlow.checks.amountOk, false) ? ',成交额复算不一致' : ''})`];
    else missingInputs.push('fundFlow');
  } else missingInputs.push('fundFlow');
  // 第二十六轮：板块异动接新浪行业原生（此前零真实来源）。回包无
  // 日期，只作证据进 pipeline，不升级裁决。
  let sector = null;
  if (sectorFetchImpl) {
    sector = await fetchSinaIndustryBoards({ fetchImpl: sectorFetchImpl });
    if (sector.status === 'ok')
      wired = [...(wired || []), `sector:行业${sector.boardCount}涨${sector.up}/跌${sector.down}领涨${sector.top.name}${sector.top.changePct.toFixed(2)}%领跌${sector.bottom.name}${sector.bottom.changePct.toFixed(2)}%(新浪原生,无时点)`];
    else missingInputs.push('sector');
  } else missingInputs.push('sector');
  // 第二十七轮：大盘指数环境接新浪三指数原生（此前零真实来源）。
  // 同日才进 pipeline 证据，不升级裁决。
  let index = null;
  if (indexFetchImpl) {
    index = await fetchSinaIndexes({fetchImpl: indexFetchImpl, expectedDate: raw.date});
    if (index.status === 'ok')
      wired = [...(wired || []), `index:${index.indexes.map(i=>`${i.name}${i.changePct>=0?'+':''}${i.changePct.toFixed(2)}%`).join('/')}(新浪原生)`];
    else missingInputs.push('index');
  } else missingInputs.push('index');
  // 第二十九轮：个股财务关键指标接新浪 gjzb 最新报告（此前零真实
  // 来源）。厂商计算口径，发布日不晚于行情日才进 pipeline 证据，
  // 不升级裁决；stale（发布超200天）如实缺失不冒充最新。
  let fundamentals = null;
  if (fundamentalsFetchImpl) {
    fundamentals = await fetchSinaFundamentals(key, {fetchImpl: fundamentalsFetchImpl, asOfDate: raw.date});
    if (fundamentals.status === 'ok' && fundamentals.code === code)
      wired = [...(wired || []), `fundamentals:${fundamentals.periodEnd}报告EPS${fundamentals.metrics.epsBasicYuan.value}元/ROE${fundamentals.metrics.roeWeightedPct.value}%/营收同比${fundamentals.metrics.revenueYuan.yoy==null?'缺失':(fundamentals.metrics.revenueYuan.yoy*100).toFixed(2)+'%'}/归母净利同比${fundamentals.metrics.netProfitParentYuan.yoy==null?'缺失':(fundamentals.metrics.netProfitParentYuan.yoy*100).toFixed(2)+'%'}(新浪厂商计算,${fundamentals.publishDate}发布${fundamentals.audit ?? ''})`];
    else missingInputs.push('fundamentals');
  } else missingInputs.push('fundamentals');
  // 第三十轮：日线技术指标自行计算（MA/偏离/量比/连涨，kind=
  // calculated 与原生区分，样本不足 null 不填零，不升级裁决）
  const technical = bars ? computeTechnical(bars, code, raw.date) : null;
  if (technical?.status === 'ok')
    wired = [...(wired || []), `technical:MA5${technical.ma5?.toFixed(2) ?? '样本不足'}/MA20${technical.ma20?.toFixed(2) ?? '样本不足'}/偏离${technical.deviation20Pct?.toFixed(2) ?? '缺失'}%/量比5${technical.volRatio5?.toFixed(2) ?? '缺失'}/连涨${technical.upStreak ?? '缺失'}日(日线自行计算未复权)`];
  else missingInputs.push('technical');
  const oscillators = bars ? computeOscillators(bars, code, raw.date) : null;
  if (oscillators?.status === 'ok')
    wired = [...(wired || []), `oscillators:RSI14${oscillators.rsi14?.toFixed(1) ?? '样本不足'}/MACD柱${oscillators.macdHist?.toFixed(3) ?? '样本不足'}/K${oscillators.k?.toFixed(1) ?? '样本不足'} D${oscillators.d?.toFixed(1) ?? '样本不足'} J${oscillators.j?.toFixed(1) ?? '样本不足'}(日线自行计算未复权)`];
  else missingInputs.push('oscillators');
  const volatility = bars ? computeVolatility(bars, code, raw.date) : null;
  if (volatility?.status === 'ok')
    wired = [...(wired || []), `volatility:ATR14${volatility.atr14?.toFixed(3) ?? '样本不足'}(${volatility.atrPct?.toFixed(2) ?? '缺失'}%)/布林%B${volatility.bollPctB?.toFixed(2) ?? '样本不足'}带宽${volatility.bollBandwidthPct?.toFixed(2) ?? '样本不足'}%/距20日高${volatility.distHigh20Pct?.toFixed(2) ?? '样本不足'}%距60日高${volatility.distHigh60Pct?.toFixed(2) ?? '样本不足'}%(日线自行计算未复权)`];
  else missingInputs.push('volatility');
  const returns = bars ? computeReturns(bars, code, raw.date) : null;
  if (returns?.status === 'ok')
    wired = [...(wired || []), `returns:5日${returns.ret5Pct?.toFixed(2) ?? '样本不足'}%/20日${returns.ret20Pct?.toFixed(2) ?? '样本不足'}%/60日${returns.ret60Pct?.toFixed(2) ?? '样本不足'}%/60日最大回撤${returns.maxDrawdown60Pct?.toFixed(2) ?? '样本不足'}%/20日上涨日占比${returns.upDayRatio20Pct?.toFixed(0) ?? '样本不足'}%(日线自行计算未复权)`];
  else missingInputs.push('returns');
  const pricePosition = bars ? computePricePosition(bars, code, raw.date) : null;
  if (pricePosition?.status === 'ok')
    wired = [...(wired || []), `pricePosition:20日位置${pricePosition.pos20Pct?.toFixed(1) ?? '样本不足'}%/60日位置${pricePosition.pos60Pct?.toFixed(1) ?? '样本不足'}%/距60日高${pricePosition.distHigh60Pct?.toFixed(2) ?? '样本不足'}%/距60日低${pricePosition.distLow60Pct?.toFixed(2) ?? '样本不足'}%(日线自行计算未复权)`];
  else missingInputs.push('pricePosition');
  const volumeStructure = bars ? computeVolumeStructure(bars, code, raw.date) : null;
  if (volumeStructure?.status === 'ok')
    wired = [...(wired || []), `volumeStructure:近5/此前15均量比${volumeStructure.vol5vs20Ratio?.toFixed(2) ?? '样本不足'}/20日上涨量占比${volumeStructure.upVolShare20Pct?.toFixed(1) ?? '样本不足'}%/下跌量占比${volumeStructure.downVolShare20Pct?.toFixed(1) ?? '样本不足'}%(日线自行计算未复权)`];
  else missingInputs.push('volumeStructure');
  const gapStructure = bars ? computeGapStructure(bars, code, raw.date) : null;
  if (gapStructure?.status === 'ok')
    wired = [...(wired || []), `gapStructure:20日上跳${gapStructure.gapUpCount20 ?? '样本不足'}次/下跳${gapStructure.gapDownCount20 ?? '样本不足'}次/最近跳空${gapStructure.lastGapPct?.toFixed(2) ?? '样本不足'}%/最大上跳${gapStructure.maxGapUp20Pct?.toFixed(2) ?? '无'}%/最大下跳${gapStructure.maxGapDown20Pct?.toFixed(2) ?? '无'}%(日线自行计算未复权)`];
  else missingInputs.push('gapStructure');
  const candleStructure = bars ? computeCandleStructure(bars, code, raw.date) : null;
  if (candleStructure?.status === 'ok')
    wired = [...(wired || []), `candleStructure:20日实体占比${candleStructure.bodyShare20Pct?.toFixed(1) ?? '零振幅缺失'}%/上影${candleStructure.upperShadowShare20Pct?.toFixed(1) ?? '缺失'}%/下影${candleStructure.lowerShadowShare20Pct?.toFixed(1) ?? '缺失'}%/收盘位置${candleStructure.closePos20Pct?.toFixed(1) ?? '缺失'}%/阳${candleStructure.upCandleCount20 ?? '样本不足'}阴${candleStructure.downCandleCount20 ?? '样本不足'}平${candleStructure.flatCandleCount20 ?? '样本不足'}(日线自行计算未复权)`];
  else missingInputs.push('candleStructure');
  const costStructure = bars ? computeCostStructure(bars, code, raw.date) : null;
  if (costStructure?.status === 'ok')
    wired = [...(wired || []), `costStructure:20日VWAP近似${costStructure.vwap20?.toFixed(2) ?? '零量缺失'}/偏离${costStructure.devFromVwap20Pct?.toFixed(2) ?? '缺失'}%/60日VWAP${costStructure.vwap60?.toFixed(2) ?? '样本不足'}/偏离${costStructure.devFromVwap60Pct?.toFixed(2) ?? '样本不足'}%/最大单日量占比${costStructure.maxDayVolShare20Pct?.toFixed(1) ?? '缺失'}%(日线自行计算未复权,非逐笔均价)`];
  else missingInputs.push('costStructure');
  const trendStrength = bars ? computeTrendStrength(bars, code, raw.date) : null;
  if (trendStrength?.status === 'ok')
    wired = [...(wired || []), `trendStrength:ADX14 ${trendStrength.adx14?.toFixed(1) ?? '样本不足'}/+DI${trendStrength.plusDi14?.toFixed(1) ?? '缺失'}/-DI${trendStrength.minusDi14?.toFixed(1) ?? '缺失'}/DX${trendStrength.dx14?.toFixed(1) ?? '缺失'}/ADX5日变化${trendStrength.adxChange5?.toFixed(1) ?? '样本不足'}(日线自行计算未复权,ADX只表强度不表方向)`];
  else missingInputs.push('trendStrength');
  const moneyFlowIndex = bars ? computeMoneyFlowIndex(bars, code, raw.date) : null;
  if (moneyFlowIndex?.status === 'ok')
    wired = [...(wired || []), `moneyFlowIndex:MFI14 ${moneyFlowIndex.mfi14?.toFixed(1) ?? '零量/全平缺失'}/资金流比${moneyFlowIndex.moneyFlowRatio14?.toFixed(2) ?? '负流为零或缺失'}/正流${moneyFlowIndex.posFlowDays14 ?? '样本不足'}日负流${moneyFlowIndex.negFlowDays14 ?? '缺失'}日/MFI5日变化${moneyFlowIndex.mfiChange5?.toFixed(1) ?? '样本不足'}(日线自行计算未复权,非主力净流入)`];
  else missingInputs.push('moneyFlowIndex');
  const accumulation = bars ? computeAccumulation(bars, code, raw.date) : null;
  if (accumulation?.status === 'ok')
    wired = [...(wired || []), `accumulation:OBV20净比${accumulation.obvNetRatio20Pct?.toFixed(1) ?? '零量/样本不足'}%/A-D20净比${accumulation.adNetRatio20Pct?.toFixed(1) ?? '缺失'}%/OBV5净比${accumulation.obvNetRatio5Pct?.toFixed(1) ?? '缺失'}%(日线自行计算未复权,非主力净流入)`];
  else missingInputs.push('accumulation');
  const cciWilliams = bars ? computeCciWilliams(bars, code, raw.date) : null;
  if (cciWilliams?.status === 'ok')
    wired = [...(wired || []), `cciWilliams:CCI14 ${cciWilliams.cci14?.toFixed(1) ?? '样本不足/恒定价'}/Williams%R14 ${cciWilliams.williamsR14?.toFixed(1) ?? '缺失'}/CCI5日变化${cciWilliams.cciChange5?.toFixed(1) ?? '样本不足'}(日线自行计算未复权)`];
  else missingInputs.push('cciWilliams');
  const ichimoku = bars ? computeIchimoku(bars, code, raw.date) : null;
  if (ichimoku?.status === 'ok')
    wired = [...(wired || []), `ichimoku:转折${ichimoku.tenkan9?.toFixed(2) ?? '样本不足'}/基准${ichimoku.kijun26?.toFixed(2) ?? '样本不足'}/先行A源${ichimoku.senkouASource?.toFixed(2) ?? '样本不足'}/先行B源${ichimoku.senkouBSource?.toFixed(2) ?? '样本不足'}/价相对当前云${ichimoku.priceCloudPos ?? '样本不足'}${ichimoku.priceVsCloudPct?.toFixed(2) ?? ''}%/云厚${ichimoku.cloudThicknessPct?.toFixed(2) ?? '样本不足'}%(日线自行计算未复权,当前云为26根前生成防未来函数)`];
  else missingInputs.push('ichimoku');
  const parabolicSar = bars ? computeParabolicSar(bars, code, raw.date) : null;
  if (parabolicSar?.status === 'ok')
    wired = [...(wired || []), `parabolicSar:SAR${parabolicSar.sar?.toFixed(2) ?? '样本不足'}/方向${parabolicSar.trend ?? '缺失'}/价相对SAR${parabolicSar.sarVsClosePct?.toFixed(2) ?? ''}%/AF${parabolicSar.af ?? '缺失'}/距反转${parabolicSar.barsSinceFlip ?? '缺失'}根/20根反转${parabolicSar.flips20 ?? '缺失'}次(日线自行计算未复权)`];
  else missingInputs.push('parabolicSar');
  const aroon = bars ? computeAroon(bars, code, raw.date) : null;
  if (aroon?.status === 'ok')
    wired = [...(wired || []), `aroon:Up${aroon.aroonUp25 ?? '样本不足'}/Down${aroon.aroonDown25 ?? '缺失'}/Osc${aroon.oscillator25 ?? '缺失'}/距新高${aroon.barsSinceHigh ?? '缺失'}根/距新低${aroon.barsSinceLow ?? '缺失'}根(日线自行计算未复权)`];
  else missingInputs.push('aroon');
  const vortex = bars ? computeVortex(bars, code, raw.date) : null;
  if (vortex?.status === 'ok')
    wired = [...(wired || []), `vortex:VI+${vortex.viPlus14?.toFixed(3) ?? '样本不足/恒定价'}/VI-${vortex.viMinus14?.toFixed(3) ?? '缺失'}/差${vortex.viSpread14?.toFixed(3) ?? '缺失'}(日线自行计算未复权)`];
  else missingInputs.push('vortex');
  const chaikin = bars ? computeChaikin(bars, code, raw.date) : null;
  if (chaikin?.status === 'ok')
    wired = [...(wired || []), `chaikin:CO${chaikin.chaikin?.toFixed(0) ?? '样本不足'}/ADL${chaikin.adl?.toFixed(0) ?? '缺失'}/末MFM${chaikin.lastMfm?.toFixed(3) ?? '缺失'}(日线自行计算未复权,量单位随源手,非盘中主力资金)`];
  else missingInputs.push('chaikin');
  const ultimateOscillator = bars ? computeUltimateOscillator(bars, code, raw.date) : null;
  if (ultimateOscillator?.status === 'ok')
    wired = [...(wired || []), `ultimateOscillator:UO${ultimateOscillator.uo?.toFixed(1) ?? '样本不足/恒定价'}/avg7 ${ultimateOscillator.avg7?.toFixed(3) ?? '缺失'}/avg14 ${ultimateOscillator.avg14?.toFixed(3) ?? '缺失'}/avg28 ${ultimateOscillator.avg28?.toFixed(3) ?? '缺失'}(日线自行计算未复权)`];
  else missingInputs.push('ultimateOscillator');
  const keltner = bars ? computeKeltner(bars, code, raw.date) : null;
  if (keltner?.status === 'ok')
    wired = [...(wired || []), `keltner:EMA20 ${keltner.ema20?.toFixed(2) ?? '样本不足'}/ATR10 ${keltner.atr10?.toFixed(3) ?? '缺失'}/上轨${keltner.upper?.toFixed(2) ?? '缺失'}/下轨${keltner.lower?.toFixed(2) ?? '缺失'}/带宽${keltner.bandwidthPct?.toFixed(2) ?? '缺失'}%/位置${keltner.pricePos?.toFixed(2) ?? '恒定价/缺失'}(日线自行计算未复权)`];
  else missingInputs.push('keltner');
  // batch51: 六形态日线结构指标接证据链。无主工程 spec 一律
  // value=null 判 unknown,不自创命中;与 matches 命中原因按 id
  // 合并补齐六形态,不重复不覆盖命中原因。
  const patterns6 = bars ? computePatterns6(bars, code, raw.date) : null;
  if (patterns6?.status === 'ok') {
    const evidence = patterns6Evidence(patterns6);
    const evidenceIds = new Set(evidence.map(e => e.id));
    // 模块14: matches 无时点占位不得挡住同 id 可判证据；保留命中原因作 basis 附注。
    const placeholders = (patterns || []).filter(p => !evidenceIds.has(p.id));
    const extra = evidence.map(e => {
      const hit = (patterns || []).find(p => p.id === e.id);
      return hit?.basis ? {...e, basis: `${e.basis};matches:${hit.basis}`} : e;
    });
    if (extra.length) {
      patterns = [...placeholders, ...extra];
      const i = missingInputs.indexOf('patterns');
      if (i >= 0) missingInputs.splice(i, 1);
    }
    wired = [...(wired || []), `patterns6:六形态结构指标${patterns6.patterns.filter(p => p.metrics).length}/6有指标(日线自行计算未复权,无spec判unknown不冒充命中)`];
  } else missingInputs.push('patterns6');
  // batch51: 雷达离线自算事件(分钟/日级研究证据,不进15秒雷达
  // 阶段冒充实时;无事件不冒充雷达正常)
  const radarOffline = (series?.length || bars?.length)
    ? computeRadarOffline({code, series, bars, expectedDate: raw.date, now,
        limitUp: metrics?.limitUp ?? null, limitDown: metrics?.limitDown ?? null})
    : null;
  if (radarOffline?.status === 'ok')
    wired = [...(wired || []), `radarOffline:离线研究事件${radarOffline.events.length}条(${radarOffline.events.map(e => `${e.type}[${e.tier}]`).join(',') || '无事件不冒充雷达正常'})`];
  else missingInputs.push('radarOffline');
  if (fourteenRecheck) wired = [...(wired || []),
    `fourteenRecheck:复算${fourteenRecheck.status}判${fourteenRecheck.judged}/14${fourteenRecheck.viewOverclaims ? '(view过报已拦截)' : ''}`];
  const effPeakEquity = peakEquity ?? (paperEquity?.status === 'ok' ? paperEquity.peakEquity : null);
  if (paperEquity?.status === 'ok')
    wired = [...(wired || []), `paperEquity:峰值${paperEquity.peakEquity}@${paperEquity.peakDate}/当前回撤${paperEquity.drawdownPct.toFixed(2)}%(双账对账派生,进pipeline回撤判定)`];
  const at = Date.parse(`${raw.date}T${raw.time}+08:00`);
  const quotes = [{
    code,
    price: raw.price,
    prevClose: raw.prevClose,
    at,
    source: failover ? 'tencent' : 'sina',
    kind: 'native'
  }];
  if (backupRaw?.status === 'ok') quotes.push({
    code, price: backupRaw.price, prevClose: backupRaw.prevClose,
    at: backupRaw.at, source: 'tencent', kind: 'native' });
  // 快照价作分时末点（同股原生点），使涨速窗口有真实末点；
  // 快照时刻不晚于末个分钟点则不追加，不造未来点。
  if (Array.isArray(series) && series.length && at > series[series.length - 1].at)
    series = [...series, {code, price: raw.price, at, vol: null}];
  // MD30 只在即时判定前重新取时。离线回放仍用显式注入的固定时点。
  // 抓取与指标计算的耗时不能延长报价寿命，时钟异常不回退到旧时点。
  if (decisionClock !== undefined) {
    let end;
    try { end = decisionClock(); } catch { end = null; }
    if (!Number.isFinite(now) || !Number.isSafeInteger(end) || end < now ||
        !Number.isFinite(new Date(end).getTime())) {
      return {status:'blocked', candidate:false, fresh:false, stage:'clock',
        verdict:{status:'blocked', explain:'决策时钟缺失或回拨，无法核实报价时效'},
        summary:'决策时钟缺失或回拨，无法核实报价时效', wired:wired || [], missingInputs};
    }
    now = end;
    const shanghai = new Date(now + 8 * 3600000);
    minutes = shanghai.getUTCHours() * 60 + shanghai.getUTCMinutes();
  }
  const fused = fuseQuotes(quotes, now);
  // remaining7 任务C：四模块策略证据真进 pipeline 决策（调度门
  // 硬门、K线挂载0票、自算结构提示/失效、工作台异动观察）。
  const strategyBuilt = await buildStrategyEvidence({code, market, now,
    raw, at, series, bars, book, metrics, patterns6, fourteenRecheck,
    rules36, poolsView, radarOffline, mtfByScale, mtfPerScale,
    marketScheduler, klineCache, workbenchFetchImpl,
    workbenchRefreshGuard, workbenchUnacked, selfCalcLevel,
    selfCalcLevelSource, sectorRecords, sectorName, previousSeal});
  const strategyEvidence = strategyBuilt.strategyEvidence;
  wired = [...(wired || []), ...strategyBuilt.wired];
  for (const m of strategyBuilt.missing)
    if (!missingInputs.includes(m)) missingInputs.push(m);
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
    backup: backupRaw?.status === 'ok' ? { code, price: backupRaw.price, quoteAt: backupRaw.at, source: 'tencent' } : null,
    series,
    book: book && book.code === code ? book : null,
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
    reviewPrices,
    reviewReturns,
    reviewSamples,
    reviewReturnsMeta,
    reviewEvidence,
    declaredAccount,
    learningState: learning?.learningState ?? 'pending',
    maxConcentrationPct: riskLimits?.maxConcentrationPct ?? undefined,
    drawdownThresholdPct: riskLimits?.drawdownThresholdPct ?? undefined,
    fundFlowNative: fundFlow?.status === 'ok' ? fundFlow : null,
    sectorNative: sector?.status === 'ok' ? sector : null,
    indexNative: index?.status === 'ok' ? index : null,
    fundamentalsNative: fundamentals?.status === 'ok' ? fundamentals : null,
    technicalNative: technical?.status === 'ok' ? technical : null,
    oscillatorsNative: oscillators?.status === 'ok' ? oscillators : null,
    volatilityNative: volatility?.status === 'ok' ? volatility : null,
    returnsNative: returns?.status === 'ok' ? returns : null,
    pricePositionNative: pricePosition?.status === 'ok' ? pricePosition : null,
    volumeStructureNative: volumeStructure?.status === 'ok' ? volumeStructure : null,
    gapStructureNative: gapStructure?.status === 'ok' ? gapStructure : null,
    candleStructureNative: candleStructure?.status === 'ok' ? candleStructure : null,
    costStructureNative: costStructure?.status === 'ok' ? costStructure : null,
    trendStrengthNative: trendStrength?.status === 'ok' ? trendStrength : null,
    moneyFlowIndexNative: moneyFlowIndex?.status === 'ok' ? moneyFlowIndex : null,
    accumulationNative: accumulation?.status === 'ok' ? accumulation : null,
    cciWilliamsNative: cciWilliams?.status === 'ok' ? cciWilliams : null,
    ichimokuNative: ichimoku?.status === 'ok' ? ichimoku : null,
    parabolicSarNative: parabolicSar?.status === 'ok' ? parabolicSar : null,
    aroonNative: aroon?.status === 'ok' ? aroon : null,
    vortexNative: vortex?.status === 'ok' ? vortex : null,
    chaikinNative: chaikin?.status === 'ok' ? chaikin : null,
    ultimateOscillatorNative: ultimateOscillator?.status === 'ok' ? ultimateOscillator : null,
    keltnerNative: keltner?.status === 'ok' ? keltner : null,
    patterns6Native: patterns6?.status === 'ok' ? patterns6 : null,
    radarOfflineNative: radarOffline?.status === 'ok' ? radarOffline : null,
    multiTimeframeNative: multiTimeframe?.status === 'ok' ? multiTimeframe : null,
    strategyEvidence,
    fourteenRecheckNative: fourteenRecheck ?? null,
    paperEquityNative: paperEquity?.status === 'ok' ? paperEquity : null,
    peakEquity: effPeakEquity ?? undefined
  });
  const age = now - at;
  // batch82 硬门禁：任一时效复核 rejected（主备同时点冲突/交易阶段
  // 参数域/跨日/调用方证据不合格）裁决降 blocked，不静默取一进信号；
  // pipeline 阶段原样保留供核对，missing/incomplete 不在此升级。
  const marketTimeliness = auditCoreMarketTimeliness({ code, raw,
    backup: failover ? null : backupRaw, now, targetDay, isTradingDay,
    minutes, marketEvidence });
  wired = wireMarketTimeliness(marketTimeliness, wired, missingInputs);
  const verdict = marketTimeliness.gate === 'blocked'
    ? { status: 'blocked',
        explain: `行情时效batch82复核拒绝 ${marketTimeliness.results
          .filter(r => r.state === 'rejected')
          .map(r => `${r.id}:${r.reasons.join('/')}`).join('; ')}，不进信号（原pipeline裁决 ${pipeline.verdict.status}）` }
    : pipeline.verdict;
  const result = {
    status: verdict.status,
    verdict,
    marketTimeliness,
    stages: pipeline.stages,
    quote: {
      code,
      price: raw.price,
      prevClose: raw.prevClose,
      at,
      date: raw.date,
      time: raw.time,
      source: failover ? 'tencent-free-failover' : 'sina-free',
      kind: 'native'
    },
    fused,
    backup: backupRaw,
    book,
    metrics,
    fundFlow: fundFlow?.status === 'ok' ? sinaDailyEvidence(fundFlow,code,raw.date) : fundFlow,
    sector,
    index,
    dailyBars,
    fundamentals,
    technical,
    oscillators,
    volatility,
    returns,
    pricePosition,
    volumeStructure,
    gapStructure,
    candleStructure,
    costStructure,
    trendStrength,
    moneyFlowIndex,
    accumulation,
    cciWilliams,
    ichimoku,
    parabolicSar,
    aroon,
    vortex,
    chaikin,
    ultimateOscillator,
    keltner,
    patterns6,
    radarOffline,
    multiTimeframe,
    multiTimeframeFetch,
    multiTimeframeCardRows: cardEvidenceRows(multiTimeframe),
    strategyEvidence,
    klineBusiness: strategyEvidence.klineBusiness,
    klineBusinessCardRows: strategyEvidence.klineBusiness.cardRows,
    selfCalcSignal: strategyEvidence.selfCalc,
    workbenchMarket: strategyEvidence.workbench,
    marketScheduling: strategyEvidence.scheduling,
    marketScheduler: strategyBuilt.scheduler,
    klineCache: strategyBuilt.klineCache,
    fourteenRecheck: fourteenRecheck ?? null,
    paperEquity: paperEquity ?? null,
    peakEquity: effPeakEquity,
    dataTiers: buildDataTiers({raw,book,series,fundFlow,sector,index,fundamentals,technical,oscillators,volatility,returns,pricePosition,volumeStructure,gapStructure,candleStructure,costStructure,trendStrength,moneyFlowIndex,accumulation,cciWilliams,ichimoku,parabolicSar,aroon,vortex,chaikin,ultimateOscillator,keltner,bars,patterns6,radarOffline,fourteenRecheck,paperEquity,multiTimeframe},now,targetDay),
    series: series ?? null,
    crossCheck,
    singleSource: !crossCheck.verified,
    quoteAgeMs: age,
    fresh: age >= 0 && age <= 15000,
    wired: wired || [],
    missingInputs
  };
  result.summary = coreChainSummary(result);
  return result;
}
