// Read-only presentation of existing account responses. No writes, no derived
// trading authority, and no replacement of missing accounting data with zero.
import {pushLogTimestamp} from './push-log-readout.mjs';
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
// Display the original reconciliation verdict, never infer execution permission
// from its narrower cash/order/quantity-consistency flag.
export function authorityReconciliationReadout(report){
 const unknown={state:'unknown',label:'账务核验未知',exposure:'新增风险条件待核验',reasonCodes:[],reasons:[],corporate:'权益金额版本证据未返回'};
 if(!record(report)||report.mode!=='original-account-reconciliation')return unknown;
 const reasonCodes=Array.isArray(report.reasonCodes)?[...new Set(report.reasonCodes.filter(x=>typeof x==='string'&&/^[A-Z0-9_]{1,80}$/.test(x)))].slice(0,20):[];
 const evidence=record(report.corporateAmountEvidence)?report.corporateAmountEvidence:null;
 const conflict=evidence?.status==='conflict'||reasonCodes.includes('CORPORATE_SETTLEMENT_AMOUNT_CONFLICT');
 const restricted=conflict||evidence?.requiresProtection===true||report.status==='restricted'||report.newExposureAllowed===false;
 let state='unknown';
 if(report.status==='mismatch')state='mismatch';
 else if(restricted)state='restricted';
 else if(report.status==='consistent'&&report.internallyConsistent===true&&report.newExposureAllowed===true)state='consistent';
 const label=state==='restricted'?'已限制新增风险':state==='mismatch'?'原账务核验异常':state==='consistent'?'原内部范围一致':unknown.label;
 const corporate=conflict?'已证权益结算金额矛盾 · 只读保护':({
  'legacy-unversioned-amounts-only':'旧权益金额未版本认证',
  'strict-v1-amounts-only':'原 V1 金额约束已核对 · 非外部认证',
  'not-applicable':'无适用权益金额记录',unknown:'权益金额证据未知'
 })[evidence?.status]||unknown.corporate;
 const labels={CORPORATE_SETTLEMENT_AMOUNT_CONFLICT:'权益结算现金与成本金额存在已证矛盾，原账户进入只读保护',
  OPENING_CASH_PRECISION_CONFLICT:'原初始本金金额精度存在已证矛盾，原账户进入只读保护',
  PENDING_CASH_RESERVATION_MISMATCH:'待买委托冻结资金与原账户现金不一致',PENDING_BUY_BUDGET_UNKNOWN:'待买委托含费预算未知',
  PENDING_SELL_RESERVATION_MISMATCH:'待卖委托冻结数量与原持仓不一致',ORPHAN_SELL_RESERVATION:'待卖冻结缺少对应持仓'};
 return {state,label,exposure:restricted?'原后台不允许新增风险':state==='consistent'?'仍须原授权、报价与风控逐笔核验':unknown.exposure,
  reasonCodes,reasons:reasonCodes.map(code=>labels[code]||'原后台核验代码：'+code),corporate};
}
const ruleStatuses={'bounded-official-text-inspected':'有界官方原件已核读 · 非逐证券认证','source-observed-after-asof':'来源晚于该时点 · 仅后验参考',
 'outside-reviewed-date-range':'超出已审日期范围','invalid-observation-clock':'观察时钟矛盾'};
export function authorityRuleReadout(value,{now=Date.now()}={}){
 const checkedAt=pushLogTimestamp(value?.checkedAt);
 if(!record(value)||value.version!==1||value.scope!=='exchange-rule-shadow-reference'||value.researchOnly!==true||
  value.ruleApprovalGranted!==false||value.canTrade!==false||value.canNotify!==false||value.originalExecutionGatesUnchanged!==true||
  !checkedAt||!Number.isSafeInteger(now)||checkedAt>now||value.asOf!==new Date(checkedAt+28800000).toISOString().slice(0,10)||!Array.isArray(value.evidence))return null;
 const texts=(list,max=160)=>Array.isArray(list)?list.filter(v=>typeof v==='string').map(v=>v.slice(0,max)):[];
 const dayText=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v?v:'未知';
 const evidence=value.evidence.slice(0,32).map(row=>{
  let sourceUrl=null;try{const u=new URL(row?.sourceUrl);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&
   ['sse.com.cn','szse.cn','bse.cn'].some(d=>u.hostname===d||u.hostname.endsWith('.'+d)))sourceUrl=u.href;}catch{}
  const observedAt=pushLogTimestamp(row?.observedAt),sourceSha256=/^[a-f0-9]{64}$/.test(row?.sourceSha256||'')?row.sourceSha256:null;
  const status=Object.hasOwn(ruleStatuses,row?.status)?ruleStatuses[row.status]:'来源状态未知';
  return {ruleId:typeof row?.ruleId==='string'?row.ruleId.slice(0,100):'制度身份未知',exchange:typeof row?.exchange==='string'?row.exchange.slice(0,16):'市场未知',
   sourceUrl,sourceSha256,observedAt,clauses:texts(row?.clauses,80),scope:typeof row?.scope==='string'?row.scope.slice(0,400):'适用范围待核验',
   effectiveFrom:dayText(row?.effectiveFrom),reviewedThrough:dayText(row?.reviewedThrough),
   status:!observedAt||!sourceUrl||!sourceSha256?'来源证据待核验':row?.status==='bounded-official-text-inspected'&&observedAt>checkedAt?'来源时点冲突 · 仅后验参考':status,
   originalConsumers:texts(row?.originalConsumers).filter(v=>!/[\\/]/.test(v))};
 });
 return {asOf:value.asOf,checkedAt,evidence,total:value.evidence.length,availability:{
  priceCage:value.availability?.priceCage==='input-not-certified'?'逐证券/盘口输入未认证':'适用输入待核验',
  listingStage:value.availability?.listingStage==='input-not-certified'?'上市阶段输入未认证':'上市阶段待核验',
  afterHours:value.availability?.afterHours==='channel-and-state-not-certified'?'实际通道及证券状态未认证':'盘后适用范围待核验'}};
}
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

// Presentation-only receipts; original accounting and execution permission are unchanged.
export function accountCollectionReadout(rows){
 const records=accountRows(rows);
 return records===null?{count:null,label:'原集合待核验，不代表零记录'}:{count:records.length,label:'本次返回 '+records.length+' 条记录 · 原返回范围'};
}

export function holdingSelectionReadout(visible,selected){
 const codes=new Set((accountRows(visible)||[]).map(row=>row.code));
 const keys=selected instanceof Set?[...selected]:[];
 const total=keys.length,shown=keys.filter(code=>codes.has(code)).length;
 return {total,shown,hidden:total-shown};
}

export function accountValueDirection(value){
 return typeof value==='number'&&Number.isFinite(value)?value>0?'fy-up':value<0?'fy-down':'':'';
}

export function accountScopeLabel(key,kind='paper'){
 const name=key==='pool'?'A · 策略跟踪':key==='pre'?'B · 机会预选':null;
 return name?name+(kind==='ledger'?'模拟账本':'模拟账户'):'模拟账户身份待核验';
}
