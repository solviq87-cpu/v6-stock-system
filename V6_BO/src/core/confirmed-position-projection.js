'use strict';

// A read-only projection of the ORIGINAL manual decision journal. There is no
// second ledger here, and a recommendation or a price observation is not a fill.
const {digest} = require('./research-workspace-store');
const {createTradingCalendar} = require('./trading-calendar');
const chinaDay = at => new Date(at + 8 * 3600000).toISOString().slice(0, 10);
const integer = n => Number.isSafeInteger(n) && n >= 0;
const clone = v => JSON.parse(JSON.stringify(v));
function invalid(message) {
  throw Object.assign(Error(message), {code:'LOOP_INTEGRITY'});
}
function money(n) {
  if (!Number.isSafeInteger(n) || Math.abs(n) > 1e15) invalid('人工成交金额或累计成本超限');
  return n;
}
function allocate(amount, part, whole) {
  if (!integer(amount) || !integer(part) || !Number.isSafeInteger(whole) || whole < 1 || part > whole)
    invalid('人工成交费用分摊基数无效');
  return Number((BigInt(amount) * BigInt(part) + BigInt(Math.floor(whole / 2))) / BigInt(whole));
}

// Only the supported A-share code families have the existing T+1 rule. A fund,
// bond or unknown instrument is NOT silently assigned stock settlement rules.
function securityOf(symbol, declared) {
  const knownStock = /^(?:(?:600|601|603|605|688|689|000|001|002|003|300|301)\d{3}|302132|(?:43|83|87|88|92)\d{4})$/.test(symbol);
  const exchange = /^(?:600|601|603|605|688|689)/.test(symbol) ? 'SSE' :
    symbol === "302132" || /^(?:000|001|002|003|300|301)/.test(symbol) ? 'SZSE' : knownStock ? 'BSE' : null;
  // The exchange roster separates STAR depositary receipts from ordinary A shares.
  if (typeof symbol === 'string' && /^689\d{3}$/.test(symbol)) return {type:'depositary-receipt',
    exchange:'SSE',settlement:'unknown',ruleBasis:'unsupported-or-conflicting-security-rule',verifiedExternal:false};
  if (declared && typeof declared === 'object') {
    const type = String(declared.type || declared.instrumentType || 'unknown');
    if (knownStock && ['a-share','stock','equity'].includes(type) &&
        (declared.exchange == null || declared.exchange === exchange) &&
        (declared.settlement == null || declared.settlement === 'T+1'))
      return {type:'a-share',exchange,settlement:'T+1',ruleBasis:'frozen-a-share-classification',verifiedExternal:false};
    return {type,exchange:typeof declared.exchange === 'string' ? declared.exchange : null,
      settlement:'unknown',ruleBasis:'unsupported-or-conflicting-security-rule',verifiedExternal:false};
  }
  return knownStock ? {type:'a-share',exchange,settlement:'T+1',ruleBasis:'existing-a-share-code-family',verifiedExternal:false} :
    {type:'unknown',exchange:null,settlement:'unknown',ruleBasis:'security-type-not-established',verifiedExternal:false};
}
function coversExchange(calendar, exchange) {
  return calendar?.exchange===exchange || Array.isArray(calendar?.supportedExchanges) && calendar.supportedExchanges.includes(exchange);
}
function lotAvailability(lot, at) {
  if (!lot.quantity) return {quantity:0,reason:null};
  if (lot.security.settlement !== 'T+1') return {quantity:null,reason:'证券品种或可卖规则尚未核实'};
  let cal;
  try {
    cal = createTradingCalendar(lot.calendar);
    // Exchange-specific closures cannot be borrowed from another exchange.
    if (!coversExchange(lot.calendar,lot.security.exchange)) return {quantity:null,reason:'冻结日历未明确覆盖该证券市场'};
    if (!cal.isOpen(lot.buyDate)) return {quantity:null,reason:'买入日期不是冻结日历的开市日'};
    const today = chinaDay(at);
    if (!cal.isOpen(today)) return {quantity:0,reason:'当前日期为冻结日历休市日'};
    if (today <= lot.buyDate) return {quantity:0,reason:'A股当日买入受T+1限制'};
    const next = cal.next(lot.buyDate);
    if (!next) return {quantity:null,reason:'冻结日历未覆盖下一可卖交易日'};
    return {quantity:today >= next ? lot.quantity : 0,reason:today >= next ? null : '尚未到下一可卖交易日'};
  } catch { return {quantity:null,reason:'当前日期或买入日期超出冻结日历范围'}; }
}
function addDeviation(position, summary, message) {
  if (!position.deviations.includes(message)) position.deviations.push(message);
  if (summary && !summary.deviations.includes(message)) summary.deviations.push(message);
}
function summaryOf(map, planId) {
  if (!map.has(planId)) map.set(planId,{quantity:0,buyCents:0,sellCents:0,realizedPnlCents:0,
    corporateCashCents:0,netPnlCents:null,deviations:[],fillIds:[],hasBuy:false});
  return map.get(planId);
}
function planRef(plan, meta) {
  const versions = plan.planVersions || [], wanted = meta?.planVersion;
  const p = versions.find(v => v.plan.planVersion === wanted)?.plan || plan.participationPlan;
  return {recordId:plan.id,planId:p?.planId || plan.id,planVersion:p?.planVersion ?? null,
    signalId:p?.signalId ?? null,strategyName:p?.strategyName || null,code:plan.symbol};
}

function projectConfirmedPositions(plans, {asOf=Date.now()}={}) {
  if (!Array.isArray(plans) || !Number.isSafeInteger(asOf) || asOf <= 0) invalid('持仓投影时点或计划无效');
  const activities = [], ids = new Set(), references = new Set(), summaries = new Map(), plansById = new Map(plans.map(p=>[p.id,p]));
  for (const p of plans) {
    summaryOf(summaries,p.id);
    for (const f of p.fills || []) {
      if (ids.has(f.id) || references.has(f.reference)) invalid('人工成交事件或成交编号重复');
      ids.add(f.id); references.add(f.reference);
      if (!['buy','sell'].includes(f.side) || !Number.isSafeInteger(f.quantity) || f.quantity < 1 ||
          !Number.isSafeInteger(f.priceUnits) || f.priceUnits < 1 || !integer(f.feeCents) || !integer(f.amountCents) ||
          !Number.isSafeInteger(f.executedAt) || f.executedAt <= 0 || f.executedAt > asOf ||
          Number((BigInt(f.quantity)*BigInt(f.priceUnits)+50n)/100n) !== f.amountCents) invalid('人工成交金额、数量或时点无效');
      const meta = p.fillMeta?.[f.id] || {};
      activities.push({type:'fill',plan:p,fill:f,meta,at:f.executedAt,sequence:meta.sequence || 0,id:f.id});
    }
    for (const a of p.adjustments || []) activities.push({type:'adjustment',plan:p,adjustment:a,
      at:a.effectiveAt,sequence:a.sequence || 0,id:a.id});
  }
  activities.sort((a,b)=>a.at-b.at || a.sequence-b.sequence || a.id.localeCompare(b.id));
  const active = new Map(), periods = new Map(), positions = [];
  for (const item of activities) {
    const p = item.plan, symbol = p.symbol, own = summaryOf(summaries,p.id);
    if (!/^\d{6}$/.test(symbol)) invalid('人工持仓标的无效');
    let position = active.get(symbol);
    if (item.type === 'adjustment') {
      const a = item.adjustment;
      if (!position || position.positionId !== a.positionId || !Number.isSafeInteger(a.effectiveAt) || a.effectiveAt > asOf ||
          !Number.isSafeInteger(a.priceFactorUnits) || a.priceFactorUnits <= 0 || !Number.isSafeInteger(a.quantityFactorUnits) || a.quantityFactorUnits <= 0 ||
          !integer(a.cashCents)) invalid('公司行为未对应有效实际持仓或换算参数无效');
      const oldQuantity = position.quantity;
      for (const lot of position.lots) if (lot.quantity) {
        const scaled = BigInt(lot.quantity)*BigInt(a.quantityFactorUnits);
        if (scaled % 1000000n !== 0n) invalid('公司行为产生零碎股，须先取得明确的零碎股结算记录');
        const q = Number(scaled/1000000n);
        if (!integer(q) || q < 1 || q > 1e9) invalid('公司行为后批次数量无效');
        const originalQuantity = lot.quantity;
        lot.quantity = q;
        lot.adjustedEntryPrice *= a.priceFactorUnits/1e6;
        const total = summaryOf(summaries,lot.planRecordId);
        total.quantity += q-originalQuantity;
      }
      position.quantity = position.lots.reduce((n,l)=>n+l.quantity,0);
      position.entryPrice *= a.priceFactorUnits/1e6;
      position.maxConfirmedPrice *= a.priceFactorUnits/1e6;
      position.currentPriceFactor *= a.priceFactorUnits/1e6;
      if (![position.entryPrice,position.maxConfirmedPrice,position.currentPriceFactor].every(n=>Number.isFinite(n)&&n>0)) invalid('公司行为累计价格换算超限');
      position.priceAdjustmentRevision++;
      position.corporateCashCents = money(position.corporateCashCents+a.cashCents);
      position.realizedPnlCents = money(position.realizedPnlCents+a.cashCents);
      // Allocate the declared NET cash exactly to the pre-action owners. No
      // tax, dividend or capital change is guessed from a price movement.
      const owners = new Map();
      for (const l of position.lots) if (l.quantity) owners.set(l.planRecordId,(owners.get(l.planRecordId)||0)+l.quantity);
      let leftCash=a.cashCents,leftQuantity=position.quantity;
      for (const [owner,q] of owners) {
        const credit=q===leftQuantity?leftCash:allocate(leftCash,q,leftQuantity);
        const total=summaryOf(summaries,owner);
        total.corporateCashCents=money(total.corporateCashCents+credit);
        total.realizedPnlCents=money(total.realizedPnlCents+credit);
        leftCash-=credit;leftQuantity-=q;
      }
      position.adjustments.push({...clone(a),priceFactor:a.priceFactorUnits/1e6,quantityFactor:a.quantityFactorUnits/1e6,
        oldQuantity,newQuantity:position.quantity,brokerVerified:false,userConfirmed:true});
      continue;
    }
    const f = item.fill, meta = item.meta;
    if (f.side === 'buy' && !position) {
      const period = (periods.get(symbol)||0)+1; periods.set(symbol,period);
      const positionId = meta.positionId || digest(['confirmed-position',symbol,f.id]);
      if (positions.some(x=>x.positionId===positionId)) invalid('已清仓持仓期不能重新复用');
      position = {positionId,symbol,code:symbol,name:p.name || symbol,period,quantity:0,availableToSell:0,costCents:0,costPrice:null,
        fees:{buyCents:0,sellCents:0,totalCents:0},realizedPnlCents:0,corporateCashCents:0,openedAt:f.executedAt,closedAt:null,
        entryPrice:f.priceUnits/10000,maxConfirmedPrice:f.priceUnits/10000,lastFillAt:f.executedAt,
        lots:[],planRefs:[],fillRefs:[],deviations:[],availabilityReasons:[],security:securityOf(symbol,p.security),
        priceAdjustmentRevision:0,currentPriceFactor:1,adjustments:[],brokerVerified:false,userConfirmed:true,
        canTrade:false,accountWrites:false,costRule:'FIFO including actual buy fees; partial allocation in integer cents'};
      active.set(symbol,position); positions.push(position);
    }
    if (!position || meta.positionId && meta.positionId !== position.positionId) invalid('成交未对应当前同股持仓期');
    if (f.side === 'sell' && f.quantity > position.quantity) invalid('卖出超过该证券已确认的实际持仓');
    const ref = planRef(p,meta);
    if (!position.planRefs.some(r=>r.recordId===ref.recordId&&r.planVersion===ref.planVersion)) position.planRefs.push(ref);
    const fillRef = {...clone(f),price:f.priceUnits/10000,planRecordId:p.id,planId:ref.planId,planVersion:ref.planVersion,
      recordedAt:meta.recordedAt || null,correctionId:meta.correctionId || null,allocations:[]};
    position.fillRefs.push(fillRef); position.lastFillAt=f.executedAt;
    if (!own.fillIds.includes(f.id)) own.fillIds.push(f.id);
    let open;
    try { open=createTradingCalendar(p.calendar).isOpen(chinaDay(f.executedAt)); }
    catch { addDeviation(position,own,'成交日期不在冻结日历范围'); }
    if (open===false) addDeviation(position,own,'成交日期不是冻结日历开市日');
    if (f.executedAt<p.frozenAt) addDeviation(position,own,'成交早于建议冻结时点');
    if (f.side === 'buy') {
      const security=securityOf(symbol,p.security),buyDate=chinaDay(f.executedAt);
      let sellableDate=null;
      try { if (security.settlement==='T+1'&&coversExchange(p.calendar,security.exchange)&&createTradingCalendar(p.calendar).isOpen(buyDate)) sellableDate=createTradingCalendar(p.calendar).next(buyDate); } catch {}
      const cost=money(f.amountCents+f.feeCents);
      position.lots.push({lotId:f.id,sourceFillId:f.id,planRecordId:p.id,planId:ref.planId,planVersion:ref.planVersion,
        openedAt:f.executedAt,buyDate,sellableDate,originalQuantity:f.quantity,quantity:f.quantity,
        originalCostCents:cost,costCents:cost,entryPrice:f.priceUnits/10000,adjustedEntryPrice:f.priceUnits/10000,
        security,calendar:p.calendar});
      position.quantity+=f.quantity;position.costCents=money(position.costCents+cost);
      position.fees.buyCents=money(position.fees.buyCents+f.feeCents);
      position.maxConfirmedPrice=Math.max(position.maxConfirmedPrice,f.priceUnits/10000);
      own.hasBuy=true;own.quantity+=f.quantity;own.buyCents=money(own.buyCents+cost);
      const version=(p.planVersions||[]).find(v=>v.plan.planVersion===meta.planVersion)?.plan || p.participationPlan;
      const upper=version?.entry?.noChase != null ? version.entry.noChase*10000 : p.limitPriceUnits;
      if (Number.isFinite(upper)&&f.priceUnits>upper) addDeviation(position,own,'买价高于建议上限');
      if (Number.isSafeInteger(p.shares)&&own.quantity>p.shares) addDeviation(position,own,'数量超过建议数量');
      if (version?.entry==null&&p.participationPlan) addDeviation(position,own,'观察计划没有经确认的参与区间');
      const expires=typeof version?.expiresAt==='string'?Date.parse(version.expiresAt):version?.expiresAt;
      if(Number.isSafeInteger(expires)&&f.executedAt>=expires)addDeviation(position,own,'成交发生在原参与计划有效期之后');
      if(version&&['observe','invalid','over-limit'].includes(version.state))addDeviation(position,own,'成交时所绑定计划未授予参与确认');
    } else {
      let left=f.quantity,remainingGross=f.amountCents,remainingFee=f.feeCents,allocatedQty=0,consumed=0;
      for (const lot of position.lots) {
        if (!left || !lot.quantity) continue;
        const take=Math.min(left,lot.quantity),available=lotAvailability(lot,f.executedAt),owner=summaryOf(summaries,lot.planRecordId);
        if (available.quantity===null) addDeviation(position,owner,'卖出可用数量无法按冻结证券规则和日历核实');
        else if (available.quantity<take) addDeviation(position,owner,lot.buyDate>=chinaDay(f.executedAt)?'卖出未满足 T+1':'卖出时交易日历不可执行');
        const cost=take===lot.quantity?lot.costCents:allocate(lot.costCents,take,lot.quantity);
        const gross=take===left?remainingGross:allocate(remainingGross,take,left);
        const fee=take===left?remainingFee:allocate(remainingFee,take,left);
        lot.quantity-=take;lot.costCents-=cost;left-=take;allocatedQty+=take;consumed+=cost;
        remainingGross-=gross;remainingFee-=fee;
        owner.quantity-=take;owner.sellCents=money(owner.sellCents+gross-fee);owner.realizedPnlCents=money(owner.realizedPnlCents+gross-fee-cost);
        if(!owner.fillIds.includes(f.id))owner.fillIds.push(f.id);
        fillRef.allocations.push({lotId:lot.lotId,planRecordId:lot.planRecordId,quantity:take,costCents:cost,grossCents:gross,feeCents:fee});
      }
      if(left||allocatedQty!==f.quantity||remainingGross||remainingFee)invalid('FIFO成交数量或费用分摊不完整');
      position.quantity-=f.quantity;position.costCents=money(position.costCents-consumed);
      position.realizedPnlCents=money(position.realizedPnlCents+f.amountCents-f.feeCents-consumed);
      position.fees.sellCents=money(position.fees.sellCents+f.feeCents);
      if(!position.quantity){position.closedAt=f.executedAt;active.delete(symbol);}
    }
  }
  for(const p of positions){
    p.fees.totalCents=money(p.fees.buyCents+p.fees.sellCents);
    p.costPrice=p.quantity? p.costCents/100/p.quantity:null;
    let available=0,unknown=false;
    for(const lot of p.lots){
      const a=lotAvailability(lot,asOf);lot.availableToSell=a.quantity;
      if(a.reason&&!p.availabilityReasons.includes(a.reason))p.availabilityReasons.push(a.reason);
      if(a.quantity===null)unknown=true;else available+=a.quantity;
      delete lot.calendar;
    }
    p.availableToSell=unknown?null:available;
    p.sellabilityScope='declared-settlement-quantity-estimate-only; frozen calendar is not authenticated execution permission; suspension, limits, gaps and liquidity require current market checks';
    p.evidenceRevision=digest({positionId:p.positionId,fills:p.fillRefs,adjustments:p.adjustments});
  }
  for(const [id,t]of summaries){
    t.netPnlCents=t.hasBuy&&t.quantity===0?money(t.sellCents+t.corporateCashCents-t.buyCents):null;
    t.relatedFills=t.fillIds.map(id=>plans.flatMap(p=>p.fills).find(f=>f.id===id)).filter(Boolean);
    if(!plansById.has(id))invalid('持仓批次缺少冻结计划');
  }
  return {positions,activePositions:positions.filter(p=>p.quantity>0),planTotals:Object.fromEntries(summaries)};
}

module.exports={projectConfirmedPositions,securityOf,lotAvailability};
