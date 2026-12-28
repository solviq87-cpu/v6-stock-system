'use strict';
// Explicit provider settlement statements. Fractional shares must have been
// settled into net cash by the source; prices/entitlements are never inferred.
const crypto=require('node:crypto');
const {validPublication}=require('./corporate-actions');
const {validatePositionQuantities}=require('./paper-account-ledger');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
// Preserve the original number-valued API, but compare ledger money only as
// safe integer cents. A submitted amount must round-trip exactly; derived lot
// multiplication may contain only the machine representation error of cents.
function cents(value,derived=false){
 if(typeof value!=='number'||!Number.isFinite(value))throw Error('公司行为结算金额或成本须为安全整数分');
 const scaled=value*100,units=Math.round(scaled);
 const representationOnly=derived&&Math.abs(scaled-units)<.5&&Math.abs(scaled-units)<=Number.EPSILON*Math.max(1,Math.abs(scaled))*2;
 if(!Number.isSafeInteger(units)||value!==units/100&&!representationOnly)throw Error('公司行为结算金额或成本须为安全整数分');
 return units;
}
function sumCents(a,b){const total=a+b;if(!Number.isSafeInteger(total))throw Error('公司行为结算金额或成本超出安全整数分');return total;}
function storedAmount(units){
 const amount=units/100;
 if(cents(amount)!==units)throw Error('公司行为结算金额无法按整数分精确写回');
 return amount;
}
// Check only newly presented evidence. Stored receipts and idempotent
// retries keep their original identity and are never restamped to "now".
const sourceStatuses=/^(?:revoked|retracted|withdrawn|invalidated|invalid|expired|superseded|void(?:ed)?|cancel(?:l)?ed|incomplete|partial|conflict(?:ing)?|unavailable|pending|failed|stale|unknown|unconfirmed|rejected|blocked|not-ready|error)$/i;
const adverse=['revoked','retracted','withdrawn','invalidated','expired','superseded','voided','cancelled','canceled'];
function requireSettlementSource(e,now){
 const time=v=>Number.isSafeInteger(v)&&v>0&&v<=8e15?v:validPublication(v)?Date.parse(v):null;
 const fail=()=>{throw Error('公司行为结算缺少有效来源、日期或已知证据，原时点冲突或凭据已失效');};
 let firstKnown=0,known=Infinity;
 for(const part of [e,e.quality,e.feed,e.feed?.quality,e.sourceReceipt,e.sourceReceipt?.quality,e.evidence,e.evidence?.quality]){
  if(part==null)continue;
  if(typeof part!=='object'||Array.isArray(part)||
     ['code','symbol'].some(k=>part[k]!=null&&part[k]!==e.symbol)||
     ['provider','sourceRecordId','actionId','effectiveDate','kind','cashDelta','shareDelta',
      'basisDelta','expectedCostBasis','expectedQuantity'].some(k=>part[k]!=null&&part[k]!==e[k])||
     ['complete','valid','ok','ready','success','confirmed'].some(k=>part[k]!==undefined&&part[k]!==true)||
     [...adverse,'conflict','sourceConflict','partial','stale','pending','failed','rejected','blocked']
      .some(k=>part[k]!==undefined&&part[k]!==false)||part.error||
     adverse.some(k=>part[k+'At']!=null)||
     ['state','status','feedStatus','evidenceStatus'].some(k=>typeof part[k]==='string'&&sourceStatuses.test(part[k].trim())))fail();
  for(const k of ['knownAt','firstKnownAt','publishedAt','receivedAt','availableAt','recordedAt','observedAt','sourceObservedAt','asOf','revisedAt','retrievedAt','capturedAt']){
   if(part[k]!=null&&(time(part[k])===null||time(part[k])>now))fail();
  }
  if(part.firstKnownAt!=null)firstKnown=Math.max(firstKnown,time(part.firstKnownAt));
  if(part.knownAt!=null)known=Math.min(known,time(part.knownAt));
  for(const k of ['validUntil','expiresAt'])if(part[k]!=null&&(time(part[k])===null||time(part[k])<now))fail();
 }
 if(firstKnown>known)fail();
}
function validateSettlement(e,{now=Date.now()}={}){
 if(!Number.isSafeInteger(now)||now<=0||!Number.isFinite(new Date(now).getTime()))throw Error('公司行为结算时钟无效');
 if(!e||!['cash-dividend','share-distribution','rights-subscription','delisting-cash','fractional-cash'].includes(e.kind)||!['eventId','actionId','sourceRecordId'].every(k=>typeof e[k]==='string'&&/^[A-Za-z0-9_.:-]{1,100}$/.test(e[k]))||typeof e.symbol!=='string'||!/^\d{6}$/.test(e.symbol)||e.source!=='imported'||typeof e.provider!=='string'||!e.provider.trim()||!validDate(e.effectiveDate)||!validPublication(e.publishedAt)||Date.parse(e.publishedAt)>now||Date.parse(e.effectiveDate+'T00:00:00+08:00')>now)throw Error('公司行为结算缺少有效来源、日期或已知证据');
 requireSettlementSource(e,now);
 if(![e.cashDelta,e.basisDelta,e.expectedCostBasis].every(x=>typeof x==='number'&&Number.isFinite(x))||!Number.isSafeInteger(e.shareDelta)||!Number.isSafeInteger(e.expectedQuantity)||e.expectedQuantity<0||e.expectedCostBasis<0||Math.abs(e.cashDelta)>1e12||Math.abs(e.basisDelta)>1e12||Math.abs(e.shareDelta)>1e12)throw Error('公司行为结算金额、整股或期初证据无效');
 if(e.amountContractVersion!==undefined&&e.amountContractVersion!==1)throw Error('公司行为结算金额契约版本无效');
 const cash=cents(e.cashDelta),basis=cents(e.basisDelta),expectedBasis=cents(e.expectedCostBasis);
 if(['cash-dividend','fractional-cash'].includes(e.kind)&&(e.cashDelta<0||e.shareDelta!==0||e.basisDelta!==0))throw Error('净现金权益不得改变股份与成本');
 if(e.kind==='share-distribution'&&(e.shareDelta<=0||e.cashDelta!==0||e.basisDelta!==0))throw Error('送转股结算必须提供正整股');
 if(e.kind==='rights-subscription'&&(e.shareDelta<=0||cash>=0||basis!==-cash))throw Error('配股结算必须提供认购扣款与成本');
 if(e.kind==='delisting-cash'&&(e.shareDelta!==-e.expectedQuantity||e.expectedQuantity<=0||cash<0||basis!==-expectedBasis))throw Error('退市清算必须完整核销持股与成本');
 return e;
}
function settlementPnl(kind,cashDelta,basisCents){
 if(kind==='delisting-cash')return storedAmount(sumCents(cashDelta,-basisCents));
 if(kind==='cash-dividend'||kind==='fractional-cash')return storedAmount(cashDelta);
 if(kind==='share-distribution'||kind==='rights-subscription')return 0;
 return null;
}
// Same identity as the per-row role in corporate-source-linkage, scoped
// to this provider, security and account. Re-labelling the action or
// payment day cannot create another cash or stock entitlement. A distinct
// installment needs its own source record. Conflicts need reconciliation.
function entitlementKey(e) {
 const fields=[e?.provider,e?.sourceRecordId,e?.symbol,e?.kind];
 if(!fields.every(x=>typeof x==='string'&&x.trim()))return null;
 return JSON.stringify(fields.map(x=>x.trim()));
}
function requireNewEntitlement(events,event){
 const id=entitlementKey(event);
 if(id&&events.some(e=>entitlementKey(e)===id))throw Error('同一来源权益分项已记账，请核对原件，禁止重复入账');
}
function applySettlement(account,e,options={}){
 validateSettlement(e,options);const before=account.positions[e.symbol]||{quantity:0,lots:[]};
 validatePositionQuantities(before);
 const nextQuantity=before.quantity+e.shareDelta;
 if(!Number.isSafeInteger(nextQuantity)||nextQuantity<0)throw Error('公司行为结算股份数量超出安全范围');
 const basisCents=(before.lots||[]).reduce((n,l)=>sumCents(n,cents(l.cost??l.price*l.quantity,true)),0),cashDelta=cents(e.cashDelta),basisDelta=cents(e.basisDelta);
 if(before.quantity!==e.expectedQuantity||basisCents!==cents(e.expectedCostBasis))throw Error('公司行为期初持仓/成本与结算证据不一致');
 storedAmount(sumCents(basisCents,basisDelta)); // The aggregate must also round-trip through this number-valued API.
 const next=JSON.parse(JSON.stringify(account));next.cash=storedAmount(sumCents(cents(next.cash,true),cashDelta));if(next.cash<0)throw Error('配股认购资金不足');
 const p=next.positions[e.symbol]||{quantity:0,lots:[],sellable:0};p.lots=p.lots||[];
 if(e.shareDelta>0){p.lots.push({buyDate:e.effectiveDate,sellableDate:e.effectiveDate,quantity:e.shareDelta,price:e.basisDelta/e.shareDelta,fee:0,cost:basisDelta/100,sourceActionId:e.eventId,sourceEventId:p.lots.length===1?p.lots[0].sourceEventId:null});p.quantity=nextQuantity;}
 if(e.shareDelta<0){p.quantity=0;p.lots=[];p.sellable=0;}
 p.sellable=p.lots.filter(l=>l.sellableDate?l.sellableDate<=e.effectiveDate:l.buyDate<e.effectiveDate).reduce((n,l)=>n+l.quantity,0);next.positions[e.symbol]=p;
 const record={...e,cashDelta:cashDelta/100,basisDelta:basisDelta/100,realizedPnl:settlementPnl(e.kind,cashDelta,basisCents),requestHash:hash(e),verifiedExternal:false,amountContractVersion:1};
 return {account:next,record};
}
module.exports={validateSettlement,applySettlement,cents,requireNewEntitlement};
// Inspect stored facts without replay, normalization, inferred opening basis or
// writes. Unversioned historical records are never certified as the new writer.
function inspectSettlementAmounts(events=[]){
 const result={status:'not-applicable',checked:0,legacyUnversioned:0,strictV1:0,contradictions:0,unknown:0,requiresProtection:false,diagnostics:[],diagnosticsTruncated:false,externalVerified:false,accountMutated:false};
 if(!Array.isArray(events))return {...result,status:'unknown',unknown:1,requiresProtection:true};
 const note=(e,reason,conflict,protect=true)=>{
  if(conflict)result.contradictions++;else result.unknown++;
  if(protect)result.requiresProtection=true;
  if(result.diagnostics.length<25)result.diagnostics.push({eventId:typeof e?.eventId==='string'?e.eventId.slice(0,100):null,reason});else result.diagnosticsTruncated=true;
 };
 const seenRights=new Set();
 for(const e of events){
  result.checked++;
  if(e?.amountContractVersion===undefined)result.legacyUnversioned++;else if(e.amountContractVersion===1)result.strictV1++;else{note(e,'UNSUPPORTED_AMOUNT_CONTRACT_VERSION',false);continue;}
  let cash,basis,expected;
  try{cash=cents(e.cashDelta);basis=cents(e.basisDelta);if(e.kind==='delisting-cash'||e.amountContractVersion===1)expected=cents(e.expectedCostBasis);}catch{note(e,'STORED_AMOUNT_NOT_SAFE_INTEGER_CENTS',false,e?.amountContractVersion===1);continue;}
  if(e.kind==='rights-subscription'&&basis!==-cash)note(e,'RIGHTS_CASH_BASIS_CENT_MISMATCH',true);
  else if(e.kind==='delisting-cash'&&basis!==-expected)note(e,'DELISTING_BASIS_CENT_MISMATCH',true);
  else {
   const key=entitlementKey(e);
   if(key&&seenRights.has(key))note(e,'DUPLICATE_SOURCE_ENTITLEMENT',true);
   if(key)seenRights.add(key);
  }
 }
 result.status=result.contradictions?'conflict':result.unknown?'unknown':result.legacyUnversioned?'legacy-unversioned-amounts-only':result.strictV1?'strict-v1-amounts-only':'not-applicable';
 return result;
}
module.exports.inspectSettlementAmounts=inspectSettlementAmounts;
// Research tables are account-specific settlement evidence. Different entitlement
// quantities must fail rather than be rescaled to improve a backtest result.
function applyResearchSettlements({cash,positions,events=[],day,date,quantityKey='shares',basisKey='costBasis'}){
 const flows=[],realizations=[];
 const today=events.filter(e=>e.effectiveDate===date);
 if(!today.length)return {cash,flows,realizations};
 const rights=new Set(),ids=new Set();
 for(const e of events)if(e.effectiveDate<date){
  const k=entitlementKey(e);
  if(k)rights.add(k);
  ids.add(e.eventId);
 }
 for(const e of today){
  if(ids.has(e.eventId))throw Error('权益结算事件ID重复');
  ids.add(e.eventId);
  const k=entitlementKey(e);
  if(k&&rights.has(k))throw Error('研究权益结算表重复来源分项');
  if(k)rights.add(k);
 }
 // Do not expose one leg of an uncommitted day to the portfolio. Later
 // components of the same statement must see earlier components in order.
 const staged=new Map();
 for(const e of today){
  const pending=staged.has(e.symbol),p=pending?staged.get(e.symbol):positions.get(e.symbol);
  const present=pending?p!==null:positions.has(e.symbol);
  const quantity=present?p?.[quantityKey]:0,basis=present?p?.[basisKey]:0;
  // Only an absent position means zero. An unknown opening balance must survive
  // as an error, not disappear when the settlement updates the existing map.
  if(basis<0||quantity===0&&basis!==0)throw Error('公司行为期初持仓/成本无效');
  cents(basis,true);
  const account={cash,positions:{[e.symbol]:{quantity,lots:quantity?[{quantity,cost:basis,price:p.entry,buyDate:p.buyDate||date}]:[]}}};
  const result=applySettlement(account,e,{now:Date.parse(date+'T09:30:00+08:00')});cash=result.account.cash;const next=result.account.positions[e.symbol];
  if(next.quantity){
   const cost=storedAmount(sumCents(cents(basis,true),cents(e.basisDelta)));
   staged.set(e.symbol,{...(p||{}),symbol:e.symbol,[quantityKey]:next.quantity,[basisKey]:cost,
    entry:next.quantity===quantity&&e.basisDelta===0?p.entry:cost/next.quantity,
    buyDay:p?.buyDay??day-1,buyDate:p?.buyDate||date,sellPending:p?.sellPending||false});
  }else staged.set(e.symbol,null);
  flows.push({day,symbol:e.symbol,kind:e.kind,amount:e.cashDelta,balance:cash,eventId:e.eventId,verifiedExternal:false});
  if(e.kind==='delisting-cash')realizations.push({symbol:e.symbol,buyDay:p?.buyDay,sellDay:day,shares:quantity,entry:p?.entry,exit:quantity?e.cashDelta/quantity:0,costBasis:basis,netPnl:result.record.realizedPnl,holdingDays:day-(p?.buyDay??day),execution:'provider-settlement',eventId:e.eventId});
 }
 for(const [symbol,p] of staged)if(p===null)positions.delete(symbol);else positions.set(symbol,p);
 return {cash,flows,realizations};
}
function validateSettlementTable(events,{now=Date.now()}={}){if(events==null)return;if(!Array.isArray(events)||events.length>10000)throw Error('权益结算表无效');const ids=new Set(),rights=new Set();
 for(const e of events){
  validateSettlement(e,{now});
  if(ids.has(e.eventId))throw Error('权益结算事件ID重复');
  const k=entitlementKey(e);
  if(rights.has(k))throw Error('权益结算表重复来源分项');
  rights.add(k);ids.add(e.eventId);
 }
}
module.exports.applyResearchSettlements=applyResearchSettlements;
module.exports.validateSettlementTable=validateSettlementTable;

// Aggregate the authoritative statements separately from fills. A dividend
// must never add a trade or make a synthetic fill eligible for learning.
function settlementTotals(events=[]){
 const proof=inspectSettlementAmounts(events);
 if(proof.requiresProtection||proof.unknown)return null;
 const seen=new Set(),shares=new Map();
 let cash=0,realized=0;
 for(const event of events){
  if(!event.eventId||seen.has(event.eventId)||!/^\d{6}$/.test(event.symbol)||
     !Number.isSafeInteger(event.shareDelta)||!Number.isFinite(event.realizedPnl))return null;
  if(event.kind==='delisting-cash'&&!Number.isFinite(event.expectedCostBasis))return null;
  const amount=cents(event.cashDelta);
  const basis=event.kind==='delisting-cash'?cents(event.expectedCostBasis):0;
  if(event.realizedPnl!==settlementPnl(event.kind,amount,basis))return null;
  seen.add(event.eventId);
  const quantity=(shares.get(event.symbol)||0)+event.shareDelta;
  if(!Number.isSafeInteger(quantity))return null;
  shares.set(event.symbol,quantity);
  cash=sumCents(cash,amount);
  realized=sumCents(realized,cents(event.realizedPnl));
 }
 return {count:seen.size,cash:storedAmount(cash),realized:storedAmount(realized),shares};
}
module.exports.settlementTotals=settlementTotals;
