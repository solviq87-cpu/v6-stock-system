// 15号闭环组装：模拟双账七编号逐号闭环（不换任务、不贴标）。
// 绑定编号：C10 模拟盘 / C27 权威账本 / FN019 回测启动 /
// FN106 内存回测账本 / FN109 磁盘回测账本 / SYS28 真实-模拟-
// 通知-生产权限隔离 / SYS29 资金守恒与仓位复算。
// 组装既有成果一次跑通：derivePaperOrder 双账组装 →
// simulatePaperOrderLoop 风控/次根撮合/费用/投影 →
// replayPaperHistory 真实K回放对账 → 内存/磁盘账本权益勾稽 →
// 隔离与守恒反例。每号给出 localClosed（本地链是否完整跑通）
// 与 lastStep（还差最后一步、具体缺什么）；真实双账/后端回包
// 缺失列外部，不伪造通过。countsAsReal 恒 false、signoffDelta 0，
// 本模块不认领转完整，326 台账更新归中央裁决。
import { derivePaperOrder } from './muse-core-order.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import { preTradeRiskCheck, simulatePaperOrderLoop,
  replayPaperHistory } from './muse-distill15-backtest-risk.mjs';

export const PAPER_CLOSURE15_IDS = Object.freeze(
  ['C10', 'C27', 'FN019', 'FN106', 'FN109', 'SYS28', 'SYS29']);

const cent = (v) => Math.round(v * 100) / 100;
const row = (id, localClosed, evidence, lastStep) => ({ id,
  localClosed: localClosed === true, evidence,
  lastStep, countsAsReal: false, signoffDelta: 0 });

// input: { code, targetDay, intent, paperPayload, ledgerPayload,
//   confirmedAt, loopBars, bars, intents, initialCash,
//   backtestPlan:{strategyId,fromDay,toDay,confirmed,idempotencyKey},
//   storage?{getItem,setItem}, storageKey? }
// paperPayload/ledgerPayload 为调用方供给的双账回包（真实回包
// 到达前为隔离样本，evidence 如实标注来源由调用方声明
// dualLedgerSource，缺省 'unspecified' 不升级）。
export function runPaperClosure15(input = {}) {
  const inp = input && typeof input === 'object' && !Array.isArray(input)
    ? input : {};
  // 判定真源：拒绝信封入参整单未判定，七号全不闭环不造价。
  if (payloadRejection(inp))
    return { ok: false, localOk: false, verdict: 'local-incomplete',
      externalRemaining: [...PAPER_CLOSURE15_IDS],
      ids: [...PAPER_CLOSURE15_IDS],
      rows: PAPER_CLOSURE15_IDS.map((id) => row(id, false,
        { reason: 'closure-input-rejected' }, '合法双账/回放输入')),
      localClosedCount: 0, externalLastSteps: [],
      countsAsReal: false, signoffDelta: 0,
      execution: 'none-evidence-only' };
  const rows = [];
  // 撮合环读 startAt 形状 K（loopBars），回放读 day 形状真实K
  // （bars），两形状不混传；loopBars 缺省由 day bars 派生
  // startAt=序号（次根语义不变），confirmedAt 缺省取首根前。
  const loopBars = Array.isArray(inp.loopBars) ? inp.loopBars
    : Array.isArray(inp.bars)
      ? inp.bars.map((b, i) => ({ startAt: i, open: b?.open,
          completed: b?.barState == null || b.barState === 'closed',
          code: b?.code }))
      : undefined;
  const loop = simulatePaperOrderLoop({ ...inp, bars: loopBars,
    confirmedAt: inp.confirmedAt ?? -1 });
  const replay = replayPaperHistory({ code: inp.code, bars: inp.bars,
    intents: inp.intents, initialCash: inp.initialCash,
    limits: inp.limits, rates: inp.rates,
    slippageBps: inp.slippageBps });
  const dualSource = typeof inp.dualLedgerSource === 'string'
    ? inp.dualLedgerSource : 'unspecified';
  const realDual = dualSource === 'fetched-paper-dual-ledger';

  // C10 模拟盘：双账组装+风控+撮合投影跑通，且切账户不串显
  // （指定不存在的 accountId 必须 missing，不回退上一账户）。
  const switched = derivePaperOrder({ ...inp,
    intent: { ...(inp.intent ?? {}), accountId: '__other-account__' } });
  rows.push(row('C10',
    loop.ok === true && switched.status === 'missing' &&
      loop.order?.accountId != null,
    { loopStage: loop.stage, fill: loop.fill,
      projection: loop.projection, accountId: loop.order?.accountId ?? null,
      switchIsolation: switched.status, dualLedgerSource: dualSource },
    realDual ? '盘中模拟盘落账回读+真机'
      : '真实 /api/paper + /api/paper/ledger 双账回包（现为隔离样本）+盘中落账回读'));

  // C27 权威账本：缺任一侧账本不组装（申报/单侧不拼接互写），
  // 订单种类恒 paper、来源恒双账对账。
  const oneSide = derivePaperOrder({ ...inp, ledgerPayload: null });
  rows.push(row('C27',
    oneSide.status === 'missing' && loop.order?.kind === 'paper' &&
      loop.order?.source === 'dual-ledger-reconciled',
    { oneSideStatus: oneSide.status, kind: loop.order?.kind ?? null,
      source: loop.order?.source ?? null },
    realDual ? '研究/申报/模拟三账真实回包互核'
      : '真实三账回包（研究 order-account/申报 holdings/模拟 ledger）互核'));

  // FN019 回测启动：启动计划字段/日期序/确认/幂等校验 + 本地
  // 真实K回放实际执行；POST /api/backtest 后端启动列外部。
  const plan = inp.backtestPlan ?? {};
  const planOk = typeof plan.strategyId === 'string' && plan.strategyId &&
    /^\d{4}-\d{2}-\d{2}$/.test(plan.fromDay ?? '') &&
    /^\d{4}-\d{2}-\d{2}$/.test(plan.toDay ?? '') &&
    plan.fromDay <= plan.toDay && plan.confirmed === true &&
    typeof plan.idempotencyKey === 'string' && plan.idempotencyKey.length >= 8;
  rows.push(row('FN019', planOk && replay.ok === true,
    { planValid: planOk, replayVerdict: replay.verdict,
      entries: replay.entries?.length ?? 0,
      finalProjection: replay.finalProjection ?? null },
    'POST /api/backtest 真实后端启动+结果回包（本地回放已执行）'));

  // FN106/FN109 内存/磁盘回测账本：回放账目权益勾稽
  // equity=cash+holdings*lastClose；磁盘面经注入 storage 落盘
  // 读回全等，未注入如实未闭环不冒充。
  const fp = replay.finalProjection;
  const equity = fp ? cent(fp.cash + fp.holdings * fp.lastClose) : null;
  // entries 为空时 every 空真，不得冒充账本已勾稽（弱判定收紧）。
  const equityOk = replay.ok === true && fp != null &&
    Array.isArray(replay.entries) && replay.entries.length > 0 &&
    replay.entries.every((e) => e.checks?.cashConserved === true &&
      e.checks?.amountConserved === true &&
      e.checks?.sellableWithinHoldings === true);
  rows.push(row('FN106', equityOk,
    { equity, cash: fp?.cash ?? null, holdings: fp?.holdings ?? null,
      lastClose: fp?.lastClose ?? null, entries: replay.entries?.length ?? 0 },
    '后端 cache-ledger 真实回包字段核对（本地权益勾稽已通）'));
  let diskOk = false, diskEvidence = { storage: 'not-injected' };
  const st = inp.storage;
  if (equityOk && st && typeof st.getItem === 'function' &&
      typeof st.setItem === 'function') {
    const key = inp.storageKey || 'fayo-paper-closure15-ledger';
    const payload = JSON.stringify({ equity, cash: fp.cash,
      holdings: fp.holdings, sellable: fp.sellable,
      entries: replay.entries.length, lastBarDay: fp.lastBarDay });
    try {
      st.setItem(key, payload);
      const back = st.getItem(key);
      // 读回须逐字相等且可解析、权益字段与写入一致，三者齐才算通。
      let parsed = null;
      try { parsed = JSON.parse(back); } catch { parsed = null; }
      diskOk = back === payload && parsed != null &&
        parsed.equity === equity && parsed.entries === replay.entries.length;
      diskEvidence = { storage: 'injected', readbackEqual: diskOk, key };
    } catch { diskEvidence = { storage: 'injected', readbackEqual: false }; }
  }
  rows.push(row('FN109', diskOk, diskEvidence,
    diskOk ? '后端 disk-ledger 真实回包字段核对（本地落盘读回已通）'
      : '宿主注入 storage 落盘读回 + 后端 disk-ledger 真实回包'));

  // SYS28 隔离：真实意图拒绝、执行恒 none、countsAsReal 恒 false。
  const realIntent = derivePaperOrder({ ...inp,
    intent: { ...(inp.intent ?? {}), mode: 'live' } });
  rows.push(row('SYS28',
    realIntent.status === 'invalid' && loop.execution === 'none-evidence-only' &&
      loop.countsAsReal === false && replay.countsAsReal === false,
    { realIntentStatus: realIntent.status, execution: loop.execution },
    '真实/模拟/通知/生产四面真实配置核查（本地隔离门已通）'));

  // SYS29 守恒：现金链逐笔守恒、仓位占比按市值/权益复算不信
  // 自报、可卖为零卖出被风控拒绝。
  const zeroSell = preTradeRiskCheck(
    { code: inp.code, side: 'sell', qty: 100, price: fp?.lastClose ?? 1, at: 1 },
    { cash: fp?.cash ?? 0, sellableQty: 0 }, {});
  const marketValue = fp ? cent(fp.holdings * fp.lastClose) : null;
  const positionPct = equity > 0 ? cent(marketValue / equity * 10000) / 100 : null;
  rows.push(row('SYS29',
    equityOk && payloadRejection(zeroSell) != null && positionPct != null,
    { equity, marketValue, positionPctRecomputed: positionPct,
      zeroSellableSell: zeroSell.reason },
    '真实账本守恒/仓位回包复算（本地守恒链已通）'));

  // 顶层 ok 不得弱判定：外部最后一步未清（真实双账/后端回包
  // 未到）时 ok 恒 false，本地全通只报 localOk，防止消费方
  // 只看 ok 误读为真正完整（架构门弱 ok 整改）。
  const localOk = rows.every((r) => r.localClosed === true);
  return { ok: false, localOk,
    verdict: localOk ? 'local-closed-external-remaining' : 'local-incomplete',
    externalRemaining: rows.map((r) => r.id),
    ids: [...PAPER_CLOSURE15_IDS], rows,
    localClosedCount: rows.filter((r) => r.localClosed).length,
    externalLastSteps: rows.map((r) => ({ id: r.id, lastStep: r.lastStep })),
    countsAsReal: false, signoffDelta: 0,
    execution: 'none-evidence-only',
    note: '本地闭环≠正式完整：真实双账/后端回包到达前不转完整，326剩余由中央台账裁决' };
}
