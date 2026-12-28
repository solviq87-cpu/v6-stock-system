'use strict';
/** Offline paper-intent simulator. Never connects to a broker or mutates inputs. */
const crypto = require('node:crypto');
const { preflightPaperExecution, priceWithinReference, buyLimitBlock, participationShares } = require('./paper-execution-preflight');
const { sessions } = require('./paper-plan-observer');
const scalar = v => typeof v === 'number' || typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

function simulatePaperIntents(plan, snapshot, account, options = {}) {
  const cfg = { slippageBps: 10, feeBps: 8, minCommission: 5, maxParticipationPct: 10, ...options };
  for (const [k, v] of Object.entries(cfg)) {
    const max = k === 'maxParticipationPct' ? 100 : 1000;
    if (!Number.isFinite(v) || v < 0 || v > max) throw new Error(`模拟撮合参数无效：${k}`);
  }
  const fillPrice = open => round(open * (1 + cfg.slippageBps / 10000));
  const volumeCap = volume => Math.floor(volume * cfg.maxParticipationPct / 100 / 100) * 100;
  const initialCash = Number(account.cash);
  if (!Number.isFinite(initialCash) || initialCash < 0) throw new Error('模拟盘现金无效');
  const positions = JSON.parse(JSON.stringify(account.positions || {}));
  const ledger = Array.isArray(account.ledger) ? JSON.parse(JSON.stringify(account.ledger)) : [];
  const seen = new Set(ledger.map(x => x.intentId).filter(Boolean));
  const usedVolume = new Map();
  for (const fill of ledger) {
    if (fill.date !== snapshot.asOf || fill.status !== 'simulated-filled') continue;
    if (!Number.isSafeInteger(fill.quantity) || fill.quantity <= 0) throw new Error('当日模拟流水成交量无效');
    usedVolume.set(fill.symbol, (usedVolume.get(fill.symbol) ?? 0) + fill.quantity);
  }
  let cash = initialCash, openingAt;
  const fills = [];
  // Reconcile each original intent once in input order. Only fills recorded
  // in this local simulation consume cash, volume and the preflight estimate.
  const gate = preflightPaperExecution(plan, snapshot, account, (row,intent,affordable,window) => {
    const intentId = hash({ fingerprint: plan.datasetFingerprint, intent });
    if (seen.has(intentId)) return '重复意图，幂等保护拒绝重复撮合';
    const open = scalar(row.open), volume = participationShares(row);
    if (!Number.isFinite(open) || open <= 0) return '缺少有效开盘价';
    // This matcher uses the opening price, never a later intraday price.
    // A later replay clock cannot turn the full day's volume into capacity.
    openingAt ??= sessions(snapshot.asOf)[0][0];
    if (window.dailyVolume||window.volumeAvailable>openingAt)
      return '历史开盘价可供观察，全日或开盘后才可知的成交量不能证明开盘容量';
    if (window.available>openingAt||window.until<openingAt)
      return '开盘时原行情、状态或限价尚不可知、时点不符或已失效';
    if (!Number.isFinite(volume) || volume <= 0) return '缺少有效成交量';
    const consumed = usedVolume.get(intent.symbol) ?? 0;
    if (intent.quantity > volumeCap(volume) - consumed) return '委托量超过成交量参与率限制';
    const price = fillPrice(open);
    const reason = buyLimitBlock(row, price);
    if (reason) return reason;
    if (!priceWithinReference(open, intent.referencePrice) || !priceWithinReference(price, intent.referencePrice))
      return '开盘价或计入滑点后的模拟成交价偏离计划价格超过3%，须重新核对';
    if (!affordable) return ''; // Preflight records the original estimate refusal.
    const gross = round(price * intent.quantity);
    const fee = round(Math.max(cfg.minCommission, gross * cfg.feeBps / 10000));
    const total = round(gross + fee);
    if (total > cash + 1e-8) return '计入滑点和费用后现金不足';
    cash = round(cash - total);
    const old = positions[intent.symbol] || { quantity: 0, sellable: 0, averageCost: 0, lots: [] };
    const oldQty = Number(old.quantity || 0), newQty = oldQty + intent.quantity;
    const averageCost = round((Number(old.averageCost || 0) * oldQty + total) / newQty);
    const lot = { date: snapshot.asOf, quantity: intent.quantity, sellableDate: null, price, gross, fee, totalCost: total, intentId };
    positions[intent.symbol] = { quantity: newQty, sellable: Number(old.sellable || 0), averageCost,
      lots: [...(Array.isArray(old.lots) ? old.lots : []), lot] };
    const fill = { intentId, system: intent.system, symbol: intent.symbol, side: 'buy', date: snapshot.asOf,
      quantity: intent.quantity, price, gross, fee, cashAfter: cash, status: 'simulated-filled',
      sellableDate: '下一交易日及以后（T+1）' };
    usedVolume.set(intent.symbol, consumed + intent.quantity);
    fills.push(fill); ledger.push(fill); seen.add(intentId);
    return '';
  });
  const blocked = gate.decisions.filter(d=>d.status==='blocked');
  const result = { schemaVersion: 1, mode: 'offline-paper-intent-simulation', canTrade: false,
    executed: false, brokerConnected: false, accountMutated: false, datasetFingerprint: plan.datasetFingerprint,
    asOf: snapshot.asOf, preflightId: gate.preflightId, initialCash, cash, positions, fills, blocked, ledger,
    metrics: { filledCount: fills.length, blockedCount: blocked.length, cashUsed: round(initialCash - cash), remainingCash: cash },
    warnings: ['仅为离线纸面模拟，不连接券商、不发送真实委托', '买入股份遵循T+1，当前交易日不可卖出',
      '成交量参与率、滑点和费用为模拟假设，不代表真实盘口成交'] };
  result.resultFingerprint = hash(result);
  return result;
}
module.exports = { simulatePaperIntents };
