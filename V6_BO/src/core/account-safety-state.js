'use strict';
const {orderExpired}=require('./paper-order-expiry');
// Additional reconciliation of the original combined snapshot. This module has
// no persistence, account, price source, order router or independent risk policy.
const crypto=require('node:crypto');
const {tradingFees}=require('./trading-fees');
const {inspectSettlementAmounts,cents}=require('./corporate-settlements');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const quantity=value=>Number.isSafeInteger(value)&&value>=0;
const plain=value=>value!==null&&typeof value==='object'&&
 (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
const symbolIdentity=value=>(typeof value==='string'||Number.isSafeInteger(value))&&/^\d{6}$/.test(String(value));
const corporateIdentity=value=>typeof value==='string'&&/^[A-Za-z0-9_.:-]{1,100}$/.test(value);
const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const money=value=>Math.round((value+Number.EPSILON)*100)/100;
const DEFENSIVE_HISTORY_LIMIT=1000;

// Only the stored opening amount is examined. Do not reconstruct capital from
// later balances or normalize an old ledger. Tiny binary arithmetic residue in
// legacy values remains unknown, rather than being asserted as half-cent cash.
function inspectOpeningAmount(book){
 const result={status:'unknown',source:'original-stored-initialCash',requiresProtection:false,externalVerified:false,accountMutated:false};
 const value=book?.initialCash;
 if(!finite(value))return result;
 const scaled=value*100,units=Math.round(scaled);
 if(!Number.isSafeInteger(units))return {...result,status:'unsafe-opening-cash',requiresProtection:true};
 if(value===units/100)return {...result,status:'safe-integer-cents'};
 if(Math.abs(scaled-units)<.5&&Math.abs(scaled-units)<=Number.EPSILON*Math.max(1,Math.abs(scaled))*2)return {...result,status:'legacy-representation-unknown'};
 return {...result,status:'non-cent-opening-cash',requiresProtection:true};
}
function openingReconciliationEvidence(account,{kind,at,sourceFingerprint}={}){
 return {version:1,kind,recordedAt:at,sourceFingerprint:sourceFingerprint||account.fingerprint,
  cash:account.cash,positions:Object.fromEntries(Object.entries(account.positions).map(([symbol,p])=>[symbol,p.quantity]))};
}
// Recheck a floating-point discrepancy against the recorded components.
// Historical sub-cent values cannot establish this exact proof.
function recordedCashMatchesInCents(book){
 const units=value=>BigInt(cents(value));
 try{
  let balance=units(book.initialCash);
  for(const event of book.corporateEvents||[])balance+=units(event.cashDelta);
  for(const event of book.account.events){
   const gross=units(event.gross),fee=units(event.fee);
   balance+=(event.side==='buy'?-gross:gross)-fee;
  }
  return balance===units(book.account.cash);
 }catch{return null;}
}
function availableAfterReservations(book,reserved){
 if(!book||reserved==null)return null;
 try{
  const frozen=cents(reserved),cash=cents(book.account.cash);
  return frozen>=0&&cash>=frozen?(cash-frozen)/100:null;
 }catch{return null;}
}
function cashReadout(book,report){
 const cashReconciled=recordedCashMatchesInCents(book);
 return {cashReconciled,availableCash:cashReconciled===true&&report.status==='consistent'
  ?availableAfterReservations(book,report.reservedCash):null};
}
function pendingBuyOrderBudget(book,item,tradeDate=null,checkedAt=null){
 const order=item?.order,state=item?.state;
 if(!order||order.side!=='buy'||!state||typeof state.terminal!=='boolean')throw Error('待买委托冻结预算输入无效');
 if(state.terminal)return 0;
 if(!quantity(state.remainingQuantity)||!state.remainingQuantity||!day(order.tradeDate)||tradeDate!==null&&!day(tradeDate)||!Array.isArray(item.events))throw Error('待买委托冻结预算输入无效');
 if(orderExpired(order,tradeDate,checkedAt))return 0;
 // Every writer and reconciliation use the same remaining order, execution-day
 // fee schedule and original partial fills. An old order date cannot preserve
 // yesterday's minimum commission credit after the next trading day starts.
 const executionDay=tradeDate===null?order.tradeDate:[tradeDate,order.tradeDate].sort().at(-1);
 // 费用先拒绝异常后仍保留原冻结预算接口的错误语义，不让异常费用变成现金信用。
 let fees;
 try{fees=tradingFees({side:'buy',quantity:state.remainingQuantity,price:order.limitPrice,tradeDate:executionDay,
  policy:book.feePolicy,schedules:book.feeSchedules||null,priorFills:item.events.filter(event=>event?.type==='fill')});}
 catch(cause){throw new Error('待买委托冻结预算不可计算：'+(cause?.message||'历史费用证据或费率无效'),{cause});}
 const units=cents(fees.gross)+cents(fees.total);
 const budget=units/100;
 if(!Number.isSafeInteger(units)||cents(budget)!==units)throw Error('待买委托冻结预算不可计算');
 if(!finite(fees.total)||fees.total<0||!finite(budget)||budget<0)throw Error('待买委托冻结预算不可计算');
 return budget;
}
// Each order has its own rounded notional and commission. Compare integer
// cents throughout, including a partial fill that excludes its own reservation.
function addReservation(total,book,item,tradeDate,checkedAt){
 const sum=total+cents(pendingBuyOrderBudget(book,item,tradeDate,checkedAt));
 if(!Number.isSafeInteger(sum)||cents(sum/100)!==sum)throw Error('冻结预算超出安全金额范围');
 return sum;
}
function reservedBuyCents(book,tradeDate,exclude=null,checkedAt=null){
 let units=0;
 for(const item of Object.values(book.orders)){
  if(item.order.side==='buy'&&!item.state.terminal&&item.order.orderId!==exclude)
   units=addReservation(units,book,item,tradeDate,checkedAt);
 }
 return units;
}
function reconcileAccountSnapshot(book,{tradeDate=null,checkedAt=null}={}){
 const reasons=[],restrictions=[],fail=code=>{if(!reasons.includes(code))reasons.push(code);};
 const corporateAmountEvidence=inspectSettlementAmounts(book?.corporateEvents);
 const openingAmountEvidence=inspectOpeningAmount(book);
 if(corporateAmountEvidence.requiresProtection)restrictions.push(corporateAmountEvidence.contradictions?'CORPORATE_SETTLEMENT_AMOUNT_CONFLICT':'CORPORATE_SETTLEMENT_AMOUNT_UNVERIFIED');
 if(openingAmountEvidence.requiresProtection)restrictions.push('OPENING_CASH_PRECISION_CONFLICT');
 // Old version-1 histories may have spent their last slot on a release. Keep
 // that historical fact and every original hash, but do not admit new risk
 // when the next emergency stop cannot be recorded within the original cap.
 if(Array.isArray(book?.defensiveControl?.events)&&book.defensiveControl.events.length>=DEFENSIVE_HISTORY_LIMIT)
  restrictions.push('DEFENSIVE_HISTORY_EXHAUSTED');
 const result=()=>({mode:'original-account-reconciliation',status:reasons.length?'mismatch':restrictions.length?'restricted':'consistent',
  accountRevision:book?.revision??null,internallyConsistent:!reasons.length,
  quantityFlowVerified:!!book?.reconciliationOpening&&!reasons.length,completeExternalReconciliation:false,
  newExposureAllowed:!reasons.length&&!restrictions.length,reasonCodes:[...reasons,...restrictions],
  scope:['original-cash-and-order-validation','fill-identity-and-idempotency','lot-quantity-and-origin','pending-reservations',...(book?.reconciliationOpening?['opening-plus-fill-and-corporate-quantity-flow']:[])],
  missing:book?.reconciliationOpening?['独立外部托管或券商对账证据未接入']:['历史迁入期初数量未单独封存，不追认完整数量流水','独立外部托管或券商对账证据未接入'],
  corporateAmountEvidence,openingAmountEvidence,canTrade:false,writesAccount:false});
 if(!plain(book?.account)||!finite(book.account.cash)||book.account.cash<0||!plain(book.account.positions)||!Array.isArray(book.account.events)||!plain(book.orders)||!plain(book.account.eventHashes)){
  fail('INVALID_ACCOUNT_STRUCTURE');return {...result(),reservedCash:null};
 }
 if(book.corporateEvents!==undefined&&!Array.isArray(book.corporateEvents)){
  fail('INVALID_CORPORATE_EVENT');return {...result(),reservedCash:null};
 }
 const byEvent=new Map(),fills=new Map(),corporate=new Map(),reserved=new Map(),corporateRemaining=new Map();
 for(const event of book.account.events){
  if(!event||typeof event.eventId!=='string'||byEvent.has(event.eventId))fail('DUPLICATE_LEDGER_EVENT');
  else byEvent.set(event.eventId,event);
  if(!/^\d{6}$/.test(event?.symbol||'')||!['buy','sell'].includes(event?.side)||!quantity(event?.quantity)||event.quantity===0||!finite(event.price)||event.price<=0||!finite(event.fee)||event.fee<0||!day(event.tradeDate)||!finite(event.gross)||event.gross!==money(event.quantity*event.price)||!finite(event.cashAfter)||event.cashAfter<0)fail('INVALID_LEDGER_FILL');
  if(!/^[a-f0-9]{64}$/.test(book.account.eventHashes[event?.eventId]||''))fail('INVALID_IDEMPOTENCY_INDEX');
 }
 if(Object.keys(book.account.eventHashes).length!==byEvent.size)fail('INVALID_IDEMPOTENCY_INDEX');
 for(const event of book.corporateEvents||[]){
  if(!plain(event)||!corporateIdentity(event.eventId)||corporate.has(event.eventId)||byEvent.has(event.eventId)||!symbolIdentity(event.symbol)||!Number.isSafeInteger(event.shareDelta)||!finite(event.cashDelta)||!day(event.effectiveDate))fail('INVALID_CORPORATE_EVENT');
  else corporate.set(event.eventId,event);
 }
 // Never present the sum of only the computable orders as the full frozen cash.
 let reservedUnits=0,cashBudgetKnown=true;
 for(const [id,item] of Object.entries(book.orders)){
  const order=item?.order,state=item?.state;
  if(!plain(order)||id!==order.orderId||!symbolIdentity(order.symbol)||!['buy','sell'].includes(order.side)||!Array.isArray(item.events)||!item.events.every(plain)||!plain(state)||!quantity(state.remainingQuantity)||typeof state.terminal!=='boolean'){fail('INVALID_ORDER_IDENTITY');cashBudgetKnown=false;continue;}
  for(const fill of item.events.filter(event=>event.type==='fill')){
   if(fills.has(fill.eventId))fail('DUPLICATE_ORDER_FILL');
   fills.set(fill.eventId,fill);
   const event=byEvent.get(fill.eventId);
   if(!event||event.orderId!==id||fill.orderId!==id||event.symbol!==order.symbol||event.side!==order.side||event.tradeDate!==fill.date||event.quantity!==fill.quantity||event.price!==fill.price||event.fee!==fill.fee)fail('ORDER_LEDGER_FILL_MISMATCH');
   if(book.account.eventHashes[fill.eventId]!==hash({orderId:id,fill,tradeDate:fill.date}))fail('FILL_IDEMPOTENCY_HASH_MISMATCH');
  }
  if(state.terminal)continue;
  if(state.remainingQuantity===0)fail('EMPTY_NONTERMINAL_ORDER');
  if(orderExpired(order,tradeDate,checkedAt))continue;
  // Aggregate by the string-keyed holding identity, not the raw request type.
  // Keep strict order/fill identity and historical hashes unchanged above.
  if(order.side==='sell'){const symbol=String(order.symbol);reserved.set(symbol,(reserved.get(symbol)||0)+state.remainingQuantity);}
  else if(order.side==='buy')try{
   reservedUnits=addReservation(reservedUnits,book,item,tradeDate,checkedAt);
  }catch{cashBudgetKnown=false;if(!restrictions.includes('PENDING_BUY_BUDGET_UNKNOWN'))restrictions.push('PENDING_BUY_BUDGET_UNKNOWN');}
 }
 if(fills.size!==byEvent.size)fail('ORPHAN_LEDGER_FILL');
 if(reservedUnits/100>book.account.cash)restrictions.push('PENDING_CASH_RESERVATION_MISMATCH');
 const roundedCash=reservedUnits/100;
 if(!finite(roundedCash)){cashBudgetKnown=false;if(!restrictions.includes('PENDING_BUY_BUDGET_UNKNOWN'))restrictions.push('PENDING_BUY_BUDGET_UNKNOWN');}
 for(const [symbol,position] of Object.entries(book.account.positions)){
  if(!/^\d{6}$/.test(symbol)||!plain(position)||!quantity(position?.quantity)||!Array.isArray(position?.lots)){fail('INVALID_POSITION');continue;}
  let total=0,lotReserved=0;
  for(const lot of position.lots){
   if(!quantity(lot?.quantity)||!day(lot.buyDate)||lot.sellableDate!=null&&(!day(lot.sellableDate)||lot.sellableDate<lot.buyDate)||!quantity(lot.reserved??0)||(lot.reserved||0)>lot.quantity||!finite(lot.price)||lot.price<0||!finite(lot.cost??lot.price*lot.quantity)||(lot.cost??lot.price*lot.quantity)<0||!finite(lot.fee??0)||(lot.fee??0)<0){fail('INVALID_HOLDING_LOT');continue;}
   total+=lot.quantity;lotReserved+=lot.reserved||0;
   if(lot.sourceActionId){
    const source=corporate.get(lot.sourceActionId);
    if(!source||String(source.symbol)!==symbol||source.shareDelta<=0)fail('ORPHAN_CORPORATE_LOT');
    else {
     // The original settlement writer binds each grant to its effective day.
     // A later lock remains conservative; an earlier or relabelled lot does not.
     if(lot.buyDate!==source.effectiveDate)fail('CORPORATE_LOT_DATE_MISMATCH');
     const remaining=(corporateRemaining.get(source.eventId)||0)+lot.quantity;
     corporateRemaining.set(source.eventId,remaining);
     if(!quantity(remaining)||remaining>source.shareDelta)fail('CORPORATE_LOT_QUANTITY_MISMATCH');
    }
   }
   else if(lot.sourceEventId!=='opening-'+symbol){const source=byEvent.get(lot.sourceEventId);if(!source||String(source.symbol)!==symbol||source.side!=='buy')fail('ORPHAN_PURCHASE_LOT');}
  }
  if(!quantity(total)||total!==position.quantity)fail('LOT_QUANTITY_MISMATCH');
  if((reserved.get(symbol)||0)>total-lotReserved)restrictions.push('PENDING_SELL_RESERVATION_MISMATCH');
 }
 for(const [symbol,amount] of reserved)if(amount>0&&!book.account.positions[symbol])restrictions.push('ORPHAN_SELL_RESERVATION');
 const opening=book.reconciliationOpening;
 if(opening!==undefined){
  if(!plain(opening)||opening.version!==1||!plain(opening.positions)||opening.cash!==book.initialCash||!finite(opening.recordedAt)||!/^[a-f0-9]{64}$/.test(opening.sourceFingerprint||''))fail('INVALID_RECONCILIATION_OPENING');
  else {
   const expected=new Map();
   for(const [symbol,count] of Object.entries(opening.positions)){if(!/^\d{6}$/.test(symbol)||!quantity(count))fail('INVALID_RECONCILIATION_OPENING');else expected.set(symbol,count);}
   for(const event of byEvent.values()){const symbol=String(event.symbol);expected.set(symbol,(expected.get(symbol)||0)+(event.side==='buy'?event.quantity:-event.quantity));}
   for(const event of corporate.values()){const symbol=String(event.symbol);expected.set(symbol,(expected.get(symbol)||0)+event.shareDelta);}
   for(const symbol of new Set([...expected.keys(),...Object.keys(book.account.positions)]))if(expected.get(symbol)!==undefined&&(expected.get(symbol)<0||expected.get(symbol)!==(book.account.positions[symbol]?.quantity||0))||expected.get(symbol)===undefined&&book.account.positions[symbol]?.quantity)fail('POSITION_QUANTITY_FLOW_MISMATCH');
  }
 }
 return {...result(),reservedCash:cashBudgetKnown?roundedCash:null};
}
function assertAccountReconciliation(book,options){
 const report=reconcileAccountSnapshot(book,options);
 if(!report.internallyConsistent){const error=Error('权威账户对账失败: '+report.reasonCodes.join(','));error.reasonCodes=report.reasonCodes;throw error;}
 return report;
}
function defensiveStatus(book){
 // Only genuinely absent legacy control is open by default. A corrupt or
 // inherited control must not silently remove an existing restriction.
 if(!Object.hasOwn(book??{},'defensiveControl')){
  if(book!=null&&'defensiveControl' in Object(book))throw Error('防御状态完整性无效：非自有记录');
  return {state:'open',version:1,reasonCodes:[],changedAt:null,releaseRequiresApproval:true,originalEntryGatesRemain:true,
   historyCount:0,historyLimit:DEFENSIVE_HISTORY_LIMIT,stopSlotAvailable:true,newExposureAllowed:true};
 }
 const state=book.defensiveControl;
 if(!plain(state)||state.version!==1||!['open','restricted'].includes(state.state)||!Array.isArray(state.events)||!state.events.length||state.events.length>DEFENSIVE_HISTORY_LIMIT)throw Error('防御状态完整性无效');
 let previous=null,previousAt=0;
 for(const event of state.events){
  if(!plain(event))throw Error('防御状态审计链无效');
  const {hash:stored,...payload}=event;
  if(stored!==hash(payload)||event.previousHash!==previous||!['open','restricted'].includes(event.state))throw Error('防御状态审计链无效');
  if(!Number.isSafeInteger(event.at)||event.at<=0||event.at<previousAt)throw Error('防御状态审计时间无效或回拨');
  if(event.state==='open'&&event.approved!==true)throw Error('防御状态解除缺少明确审批');
  previous=stored;previousAt=event.at;
 }
 const last=state.events.at(-1);
 if(last.state!==state.state)throw Error('防御状态与审计回执不一致');
 const stopSlotAvailable=state.events.length<DEFENSIVE_HISTORY_LIMIT;
 return {version:1,state:state.state,reasonCodes:last.reasonCodes,reason:last.reason,changedAt:last.at,receipt:last.hash,
  releaseRequiresApproval:true,originalEntryGatesRemain:true,historyCount:state.events.length,historyLimit:DEFENSIVE_HISTORY_LIMIT,
  stopSlotAvailable,newExposureAllowed:state.state==='open'&&stopSlotAvailable};
}
function appendDefensiveEvent(book,{state,reason,reasonCodes=[],at,actor='original-risk-gate',approved=false}){
 defensiveStatus(book);
 if(!['open','restricted'].includes(state)||typeof reason!=='string'||!reason.trim()||reason.length>240||!Number.isSafeInteger(at)||at<=0||typeof actor!=='string'||!/^[A-Za-z0-9_.:-]{1,100}$/.test(actor)||!Array.isArray(reasonCodes)||reasonCodes.length>20||reasonCodes.some(x=>typeof x!=='string'||!/^[A-Z0-9_]{1,80}$/.test(x)))throw Error('防御状态输入无效');
 const events=book.defensiveControl?.events||[];
 if(state==='open'&&approved!==true)throw Error('解除防御需要明确审批');
 if(events.length&&at<events.at(-1).at)throw Error('防御状态审计时间回拨');
 if(events.length>=DEFENSIVE_HISTORY_LIMIT)throw Error('防御状态审计达到预算，请先按原备份流程归档核对');
 if(state==='open'&&events.length>=DEFENSIVE_HISTORY_LIMIT-1)throw Error('防御状态审计须为下一次紧急停止保留一个槽位，请先按原备份流程归档核对');
 const payload={state,reason:reason.trim(),reasonCodes,at,actor,approved:approved===true,accountRevision:book.revision,previousHash:events.at(-1)?.hash||null};
 book.defensiveControl={version:1,state,events:[...events,{...payload,hash:hash(payload)}]};
 return book;
}
module.exports={recordedCashMatchesInCents,availableAfterReservations,cashReadout,reservedBuyCents,openingReconciliationEvidence,inspectOpeningAmount,pendingBuyOrderBudget,reconcileAccountSnapshot,assertAccountReconciliation,defensiveStatus,appendDefensiveEvent};
