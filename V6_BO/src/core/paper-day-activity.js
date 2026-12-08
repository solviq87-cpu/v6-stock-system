'use strict';
// A dated slice of original durable simulated fills, not a reconstructed
// current balance, complete account settlement, or real broker statement.
const crypto=require('node:crypto');
const {digest}=require('./research-workspace-store');
const {isAShareCalendarDate,aShareCalendarDate}=require('./a-share-calendar');
const {validateAccount}=require('./paper-account-ledger');
const {rebuildPaperOrderState}=require('./paper-order-state-machine');
const {fillEvidenceOf,executionTimeOf}=require('./paper-fill-evidence');
const {cents}=require('./corporate-settlements');
const MODE='original-paper-day-activity-v1';
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const integer=x=>Number.isSafeInteger(x);
const id=x=>typeof x==='string'&&x.length>0&&x.length<=200&&!/[\x00-\x1f\x7f]/.test(x);
const flags={researchOnly:true,canTrade:false,canNotify:false,accountWrites:false,brokerVerified:false,fullAccountCoverage:false};
const reason='仅原 pool 模拟账本同日且具备原委托和报价证据的成交；非全账户历史、持仓或完整结算收益。公司行为与未核归属的卖出不推断为选股计划收益。';
function seal(value){return {...value,fingerprint:digest(value)};}
function unknown(day,throughAt){return seal({mode:MODE,day,throughAt,status:'unavailable',reason:'原模拟账本切片完整性、范围或时点未核对；保留未知。',operations:[],counts:null,...flags});}
function amount(value){try{return cents(value);}catch{return null;}}
function moneyFields(event){
 const grossCents=amount(event.gross),feeCents=amount(event.fee),costBasisCents=amount(event.costBasis),realizedPnlCents=amount(event.realizedPnl);
 const expected=amount(Math.round((event.quantity*event.price+Number.EPSILON)*100)/100);
 if(grossCents===null||grossCents<=0||grossCents!==expected||feeCents===null||feeCents<0||
    costBasisCents===null||costBasisCents<0||realizedPnlCents===null||
    (event.side==='buy'?(costBasisCents!==0||realizedPnlCents!==0):
      (!integer(grossCents-feeCents-costBasisCents)||realizedPnlCents!==grossCents-feeCents-costBasisCents)))
  return {grossCents:null,feeCents:null,costBasisCents:null,realizedPnlCents:null,amountStatus:'unverified'};
 return {grossCents,feeCents,costBasisCents,realizedPnlCents,amountStatus:'recorded-ledger-amounts'};
}
function totals(operations,excluded){
 const sums=key=>{let n=0;for(const o of operations){n+=o[key];if(!integer(n))return null;}return n;};
 const known=excluded===0&&operations.every(o=>o.amountStatus==='recorded-ledger-amounts');
 return {datedFills:operations.length,buyFills:operations.filter(o=>o.side==='buy').length,
  sellFills:operations.filter(o=>o.side==='sell').length,excluded,
  feesCents:known?sums('feeCents'):null,realizedPnlCents:known?sums('realizedPnlCents'):null};
}
// Shared original order/fill proof for daily slices and the existing FIFO importer.
function indexOriginalOrders(period,budget){
   const fillCounts=new Map(),validOrders=new Set();
   for(const [orderId,order] of Object.entries(period.orders)){
    if(++budget.orders>100000)throw Error('order capacity');
    if(!Array.isArray(order?.events))continue;
    for(const row of order.events){
     if(++budget.orderEvents>100000)throw Error('order event capacity');
     if(row?.type==='fill'&&id(row.eventId))fillCounts.set(row.eventId,(fillCounts.get(row.eventId)||0)+1);
    }
    if(order.order?.orderId!==orderId||!order.state)continue;
    try{
     if(hash(rebuildPaperOrderState(order.order,order.events,order.state))===hash(order.state))validOrders.add(orderId);
    }catch{/* Invalid original order state must not authorize its fills. */}
   }
 return {fillCounts,validOrders};
}
function verifiedOriginalFill(period,event,index,day,throughAt){
 const {fillCounts,validOrders}=index;
 if(event.tradeDate!==day||!isAShareCalendarDate(day))return null;
    const at=executionTimeOf(event);
    if(!integer(at)||at<=0||at>throughAt||aShareCalendarDate(at)!==day)return null;
    const evidence=fillEvidenceOf(event),order=Object.hasOwn(period.orders,event.orderId)?period.orders[event.orderId]:null;
    const matches=Array.isArray(order?.events)?order.events.filter(e=>e.type==='fill'&&e.eventId===event.eventId):[];
    const original=matches.length===1?matches[0]:null,orderEvidence=original?fillEvidenceOf(original):null;
    if(!validOrders.has(event.orderId)||fillCounts.get(event.eventId)!==1||
       !evidence||!orderEvidence||evidence.fingerprint!==orderEvidence.fingerprint||
       !id(event.orderId)||order?.order?.orderId!==event.orderId||original.orderId!==event.orderId||
       String(order.order.symbol)!==String(event.symbol)||order.order.side!==event.side||
       !['buy','sell'].includes(event.side)||!/^\d{6}$/.test(String(event.symbol))||
       original.quantity!==event.quantity||original.price!==event.price||original.fee!==event.fee||
       // The account fingerprint does not include eventHashes. Reuse the original
       // application request-hash contract for archived as well as active periods.
       period.account.eventHashes[event.eventId]!==hash({orderId:event.orderId,fill:original,tradeDate:day})||
       original.date!==day||executionTimeOf(original)!==at||!integer(event.quantity)||event.quantity<=0||
       typeof event.price!=='number'||!Number.isFinite(event.price)||event.price<=0)return null;
 return {at,evidence};
}
function projectPaperDayActivity({day,throughAt,ledgerReadAt,book,items=[]}={}){
 if(!isAShareCalendarDate(day)||!integer(throughAt)||throughAt!==Date.parse(day+'T15:00:00+08:00'))throw Error('模拟成交切片日期无效');
 try{
  // The original application service already validates the current book.
  // Preserve the exact whole-book identity including archived periods.
  if(!integer(ledgerReadAt)||ledgerReadAt<throughAt||!book||book.paperOnly!==true||book.brokerConnected!==false||
     !integer(book.revision)||book.revision<1||!hex(book.fingerprint)||book.archives!=null&&!Array.isArray(book.archives))throw Error('missing original book');
  const {fingerprint,...payload}=book;if(hash(payload)!==fingerprint)throw Error('book fingerprint');
  const periods=[...(book.archives||[]),book];
  if(periods.length>1000||!Array.isArray(items))throw Error('period limit');
  const refs=new Map(),ambiguous=new Set();
  for(const item of items){
   const entry=item?.entry;
   if(!item||item.state==='unknown'||!id(entry?.eventId)||!id(item.planId)||!hex(item.decisionId)||!hex(item.planVersion))continue;
   if(refs.has(entry.eventId))ambiguous.add(entry.eventId);else refs.set(entry.eventId,item);
  }
  // An original reset starts a new account period: fill IDs are unique
  // within that period, not across all archived periods. A repeated ID
  // across periods must never establish frozen-plan ownership by itself.
  const operations=[],eventOwners=new Set();let excluded=0,scanned=0;const budget={orders:0,orderEvents:0};
  for(const [periodIndex,period] of periods.entries()){
   validateAccount(period.account);
   if(!integer(period.revision)||period.revision<1||!period.orders||typeof period.orders!=='object'||Array.isArray(period.orders))throw Error('period identity');
   // Current application reads replay order state and require a one-to-one
   // relationship between orders and posted fills. Archives are not passed
   // through that current-account reader. Check each original journal once;
   // an inconsistent journal cannot authenticate a fill or plan attribution.
   const orderIndex=indexOriginalOrders(period,budget);
   const seen=new Set();
   for(const event of period.account.events){
    if(++scanned>100000||!id(event.eventId)||seen.has(event.eventId))throw Error('event identity or capacity');
    seen.add(event.eventId);
    if(eventOwners.has(event.eventId))ambiguous.add(event.eventId);
    eventOwners.add(event.eventId);
    if(isAShareCalendarDate(event.tradeDate)&&event.tradeDate!==day)continue;
    if(event.tradeDate!==day){excluded++;continue;}
    const proof=verifiedOriginalFill(period,event,orderIndex,day,throughAt);
    if(!proof){excluded++;continue;}
    const {at,evidence}=proof;
    const item=event.side==='buy'&&!ambiguous.has(event.eventId)?refs.get(event.eventId):null;
    const linked=item&&item.code===String(event.symbol)&&item.entry.tradeDate===day&&item.entry.executionAt===at&&item.entry.quantity===event.quantity&&item.entry.price===event.price;
    operations.push({account:'pool',periodIndex,eventId:event.eventId,orderId:event.orderId,
      code:String(event.symbol),side:event.side,quantity:event.quantity,price:event.price,tradeDate:day,executedAt:at,
      quoteAt:evidence.quoteAt,receivedAt:evidence.receivedAt,fillFingerprint:evidence.fingerprint,
      source:evidence.source,provider:evidence.provider,quoteMode:evidence.mode,
      planId:linked?item.planId:null,planVersion:linked?item.planVersion:null,decisionId:linked?item.decisionId:null,
      ...moneyFields(event)});
    if(operations.length>1000)throw Error('daily activity limit');
   }
  }
  // A collision discovered in a later period also invalidates earlier
  // tentative links, including collisions on a different trading date.
  for(const o of operations)if(ambiguous.has(o.eventId)){
   o.planId=null;o.planVersion=null;o.decisionId=null;
  }
  operations.sort((a,b)=>a.executedAt-b.executedAt||a.eventId.localeCompare(b.eventId)||a.periodIndex-b.periodIndex);
  return seal({mode:MODE,day,throughAt,status:'observed-ledger-slice',reason,operations,counts:totals(operations,excluded),...flags});
 }catch{return unknown(day,throughAt);}
}
function readPaperDayActivity(report,{day,now}={}){
 const a=report?.report?.dayActivity,ledger=report?.report?.sources?.ledger;
 if(!a||report.status!=='observed'||report.day!==day||!integer(report.recordedAt)||report.recordedAt>now||
    !hex(report.reportHash)||!integer(report.reportVersion)||report.reportVersion<1||
    !integer(ledger?.receivedAt)||ledger.receivedAt>report.recordedAt||ledger.receivedAt<a.throughAt||
    a.day!==day||a.throughAt!==Date.parse(day+'T15:00:00+08:00')||a.mode!==MODE||
    Object.keys(flags).some(k=>a[k]!==flags[k])||!Array.isArray(a.operations)||a.operations.length>1000)return null;
 const {fingerprint,...value}=a;
 if(!hex(fingerprint)||digest(value)!==fingerprint||a.status!=='observed-ledger-slice'||!hex(ledger.fingerprint)||!integer(ledger.revision)||ledger.revision<1)return null;
 if(!a.counts||!integer(a.counts.excluded)||a.counts.excluded<0||digest(totals(a.operations,a.counts.excluded))!==digest(a.counts))return null;
 return {...a,sourceReceipt:{reportHash:report.reportHash,reportVersion:report.reportVersion,recordedAt:report.recordedAt,
   ledgerRevision:ledger.revision,ledgerFingerprint:ledger.fingerprint,ledgerReadAt:ledger.receivedAt,knowledgeAsOf:now}};
}
module.exports={projectPaperDayActivity,readPaperDayActivity,MODE,indexOriginalOrders,verifiedOriginalFill,moneyFields};
