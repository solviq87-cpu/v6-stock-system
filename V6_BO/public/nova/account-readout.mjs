// Read-only presentation of existing account responses. No writes, no derived
// trading authority, and no replacement of missing accounting data with zero.
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const cents=value=>{
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)return null;
 const result=Math.round(value*100);
 return Number.isSafeInteger(result)&&result/100===value?result:null;
};
// Remaining lot cost already includes its allocated purchase fee. This is a
// display sum only; never estimate missing costs from price or grant sellability.
export function authorityPositionReadout(position={}){
 position=record(position)?position:{};
 const quantity=Number.isSafeInteger(position.quantity)&&position.quantity>=0?position.quantity:null;
 const lots=accountRows(position.lots);
 let totalQuantity=0,totalCents=0,complete=quantity!==null&&lots!==null;
 for(const lot of lots||[]){
  const cost=cents(lot.cost);
  if(!Number.isSafeInteger(lot.quantity)||lot.quantity<=0||cost===null){complete=false;break;}
  totalQuantity+=lot.quantity;totalCents+=cost;
  if(!Number.isSafeInteger(totalQuantity)||!Number.isSafeInteger(totalCents)){complete=false;break;}
 }
 complete=complete&&totalQuantity===quantity;
 const explicit=Object.hasOwn(position,'costBasis')?'costBasis':Object.hasOwn(position,'basis')?'basis':null;
 const authoritative=explicit?cents(position[explicit]):null;
 return {quantity,lots,cost:explicit?authoritative===null?null:authoritative/100:complete?totalCents/100:null,
  costSource:explicit?'account-total':complete?'remaining-lots':'unknown',currentSellable:null};
}
export function authorityAvailability(snapshot,receipt,{now=Date.now()}={}){
 const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 const whole=v=>Number.isSafeInteger(v)&&v>=0;
 if(!record(snapshot)||!record(receipt)||!Number.isSafeInteger(now)||now<=0||now>=8e15||
  receipt.version!==1||receipt.readOnly!==true||receipt.canTrade!==false||receipt.source!=='original-authority-lots-and-orders'||
  receipt.accountRevision!==snapshot.revision||!hash(snapshot.fingerprint)||receipt.snapshotFingerprint!==snapshot.fingerprint||
  !hash(snapshot.account?.fingerprint)||receipt.accountFingerprint!==snapshot.account.fingerprint||
  !Number.isSafeInteger(receipt.checkedAt)||receipt.checkedAt<=0||receipt.checkedAt>now||
  receipt.tradeDate!==new Date(now+28800000).toISOString().slice(0,10)||
  receipt.tradeDate!==new Date(receipt.checkedAt+28800000).toISOString().slice(0,10)||
  !Array.isArray(receipt.positions)||!record(snapshot.account?.positions))return null;
 const positions=new Map();
 for(const row of receipt.positions){
  const original=snapshot.account.positions[row?.symbol];
  if(!/^\d{6}$/.test(row?.symbol||'')||positions.has(row.symbol)||!record(original)||
   row.quantity!==original.quantity||!whole(row.quantity)||
   ['sellableQuantity','lotReservedQuantity','pendingSellQuantity','availableQuantity'].some(k=>row[k]!==null&&(!whole(row[k])||row[k]>row.quantity)))return null;
  positions.set(row.symbol,row);
 }
 if(Object.keys(snapshot.account.positions).some(symbol=>!positions.has(symbol)))return null;
 return {positions,tradeDate:receipt.tradeDate,checkedAt:receipt.checkedAt};
}
export function accountRows(value,{keyed=false}={}){
 const rows=Array.isArray(value)?value:keyed&&record(value)?Object.values(value):null;
 return rows&&rows.every(record)?rows:null;
}
export function accountAudit(account,totals){
 // Modern authoritative accounting must win even when its status is unknown.
 if(Object.hasOwn(account,'accounting')||Object.hasOwn(totals,'auditStatus')){
  return totals.auditStatus==='passed'?'已核对':totals.auditStatus==='replica'?'副本 · 主实例为准':totals.auditStatus==='incomplete'?'对账证据不完整':'待核验';
 }
 return account.reconciliation?.ok===true||account.audit?.ok===true?'已核对':'待核验';
}
export function ledgerReadout(value){
 const account=record(value)?value:{};
 const modern=Object.hasOwn(account,'accounting');
 const totals=modern?(record(account.accounting)?account.accounting:{}):
  [account.summary,account.balance,account].find(record);
 const positions=accountRows(modern?totals.positions:Object.hasOwn(totals,'positions')?totals.positions:account.positions,{keyed:!modern});
 const events=accountRows(modern||Object.hasOwn(account,'events')?account.events:Object.hasOwn(account,'ledger')?account.ledger:account.trades);
 return {totals,positions,events,audit:accountAudit(account,totals)};
}
export function accountOverview(paper){
 if(paper?.hidden===true)return {pool:null,pre:null,hidden:true};
 return {pool:record(paper?.pool)?paper.pool:null,pre:record(paper?.pre)?paper.pre:null,hidden:false};
}
