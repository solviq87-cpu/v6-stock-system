// Read-only presentation of existing account responses. No writes, no derived
// trading authority, and no replacement of missing accounting data with zero.
import {concentration} from './takeover-04.mjs';
import {holdingNewsReceipt} from './news-risk-receipt.mjs';
import {pushLogTimestamp} from './push-log-readout.mjs';
import {sha256Hex} from './muse-p3bc21-authority.mjs';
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

// A successful POST alone does not prove what the user currently sees.
// The next render must contain the exact commit for the selected paper book.
export function paperTrackingConfirmed(before,ack,read,key){
 const after=read?.paper?.[key];
 return ['pre','pool'].includes(key)&&before?.accountId===key&&typeof before.enabled==='boolean'&&
  Number.isSafeInteger(before.trackingRevision)&&before.trackingRevision>0&&visualHash(before.trackingFingerprint)&&
  ack?.ok===true&&ack.replica===false&&ack.accountId===key&&ack.enabled===!before.enabled&&
  Number.isSafeInteger(ack.revision)&&ack.revision===before.trackingRevision+1&&
  read?.ok===true&&after?.accountId===key&&after.enabled===ack.enabled&&
  after.trackingRevision===ack.revision&&visualHash(after.trackingFingerprint)&&after.trackingFingerprint!==before.trackingFingerprint&&
  (after.cashEvidence?.status!=='reconciled'||after.cashEvidence.accountId===key&&
    after.cashEvidence.revision===ack.revision&&after.cashEvidence.fingerprint===after.trackingFingerprint);
}

// Presentation-only breakdown of the SAME authoritative simulated account.
// Never use declared holdings, a different epoch, available funds or partial marks.
const visualHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const visualTime=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const visualNumber=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function riskVisualScope(report){
 return report?.protocol==='fayo-risk-workbench-v1'&&report.readOnly===true&&report.canTrade===false&&report.writesAccount===false&&
 ['pool','pre'].includes(report.account?.id)&&visualHash(report.accountEpoch)&&visualTime(report.generatedAt);
}
// Same snapshot and denominator as the cash/market breakdown. Never infer
// a hedge allocation from uninvested cash or a news verdict from a mention.
export function riskHoldingConcentration(report){
 const r=riskAssetComposition(report),positions=report?.equity?.positions;
 if(!r?.positions||!Array.isArray(positions)||positions.length!==r.positions)return null;
 const seen=new Set(),rows=[];
 let total=0;
 for(const p of positions){
  const q=p?.quote;
  if(typeof p?.symbol!=='string'||seen.has(p.symbol)||p.evidenceStatus!=='available'||
   !Number.isSafeInteger(p.quantity)||p.quantity<=0||!visualNumber(p.price)||!visualNumber(p.marketValue)||
   Math.abs(p.price*p.quantity-p.marketValue)>.005001||q?.quoteStatus!=='recent-unverified'||
   !q.quoteSource||q.observedPrice!==p.price||q.missingReason!==null||!visualTime(q.quoteAt)||
   q.quoteAt>report.generatedAt||report.generatedAt-q.quoteAt>15000)return null;
  seen.add(p.symbol);
  rows.push({code:p.symbol,qty:p.quantity,price:p.price});
  total+=p.marketValue;
 }
 const result=concentration(rows,r.equity);
 if(Math.abs(total-r.marketValue)>.005001||result.kind!=='calculated')return null;
 const {code,pct}=result.maxSingle;
 const events=new Map();
 for(const row of Array.isArray(report.risks)?report.risks:[]){
  if(typeof row?.rootCauseId!=='string'||!holdingNewsReceipt(row,report))continue;
  const ref=row.references;
  if(ref.holdingSymbols.includes(code))events.set(ref.eventHash,ref.recordedAt);
 }
 return {code,pct,links:events.size,lastKnownAt:events.size?Math.max(...events.values()):null};
}
export function riskAssetComposition(report){
 const e=report?.equity,c=e?.coverage;
 if(!riskVisualScope(report)||e?.protocol!=='fayo-account-equity-evidence-v1'||e.accountId!==report.account.id||e.accountEpoch!==report.accountEpoch||
  e.observedAt!==report.generatedAt||e.source?.accountRevision!==report.accountRevision||!visualHash(e.source?.snapshotFingerprint)||
  !visualHash(e.fingerprint)||e.status!=='complete'||e.cashMovements?.status!=='reconciled'||e.manualHoldingsIncluded!==false||
  e.accountMutated!==false||e.canTrade!==false||!Number.isSafeInteger(c?.positions)||c.positions<0||c.pricedPositions!==c.positions||
  ![e.cash,e.marketValue,e.equity,e.observedMarketValue].every(visualNumber)||e.marketValue!==e.observedMarketValue||
  !Number.isFinite(e.cash+e.marketValue)||Math.abs(e.equity-e.cash-e.marketValue)>.021)return null;
 const total=e.cash+e.marketValue;
 return {cash:e.cash,marketValue:e.marketValue,equity:e.equity,cashPct:total>0?e.cash/total*100:null,marketPct:total>0?e.marketValue/total*100:null,positions:c.positions};
}
export function riskAssessmentReadout(report){
 if(!riskVisualScope(report)||report.selectedCode!=null||!Array.isArray(report.risks))return null;
 const rows=report.risks,ids=rows.map(r=>r?.id);
 if(ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length||rows.some(r=>typeof r.status!=='string'||!r.status))return null;
 const active=rows.filter(r=>r.status!=='resolved');
 const counts={detected:0,notTriggered:0,unable:0};
 for(const r of active)counts[r.assessmentState==='risk-detected'?'detected':r.assessmentState==='not-triggered'?'notTriggered':'unable']++;
 return {total:active.length,counts};
}
// Keep the server's original observed values and segmentation. Even when
// the server retains an observed comparison across a gap, do not draw a bridge.
export function riskEquityChartRuns(report){
 const outer=report?.equityHistory,h=outer?.history;
 if(!riskVisualScope(report)||outer?.protocol!=='fayo-account-equity-evidence-v1'||outer.accountId!==report.account.id||outer.accountEpoch!==report.accountEpoch||
  outer.canTrade!==false||outer.accountMutated!==false||h?.protocol!=='fayo-observed-equity-history-v1'||h.accountId!==outer.accountId||
  h.accountEpoch!==outer.accountEpoch||h.canTrade!==false||h.accountMutated!==false||!Array.isArray(h.points)||!Array.isArray(h.gaps)||
  h.points.length>4000||h.gaps.length>12000||h.sampleCount!==h.points.length||!Number.isSafeInteger(h.maxObservationGapMs)||h.maxObservationGapMs<1||
  h.maxObservationGapMs>3600000)return null;
 const points=h.points;
 if(points.length?(h.from!==points[0]?.at||h.to!==points.at(-1)?.at):h.from!==null||h.to!==null)return null;
 if(points.some((p,i)=>!p||!visualTime(p.at)||p.at>report.generatedAt||i>0&&p.at<=points[i-1].at||!visualHash(p.evidenceId)||
   (p.equity===null?(p.segment!==null||p.drawdownPct!==null):!visualNumber(p.equity)||!Number.isSafeInteger(p.segment)||p.segment<1||
    p.drawdownPct!==null&&(!visualNumber(p.drawdownPct)||p.drawdownPct>100))))return null;
 if(h.gaps.some(g=>!g||!visualTime(g.from)||!visualTime(g.to)||g.from>g.to||g.to>report.generatedAt||typeof g.code!=='string'))return null;
 const seen=new Set(points.map(p=>p.evidenceId));if(seen.size!==points.length)return null;
 // Original strict overlap: gap.from < next.at && gap.to > previous.at.
 // Prefix maximum end plus binary search avoids a full gap scan per sample.
 const gapIndex=h.gaps.slice().sort((a,b)=>a.from-b.from);
 const maxEnds=[];for(const gap of gapIndex)maxEnds.push(Math.max(maxEnds.at(-1)??-Infinity,gap.to));
 const overlaps=(previous,next)=>{
  let low=0,high=gapIndex.length;
  while(low<high){const mid=Math.floor((low+high)/2);if(gapIndex[mid].from<next)low=mid+1;else high=mid;}
  return low>0&&maxEnds[low-1]>previous;
 };
 const runs=key=>{
  const result=[];let active=null,prior=null;
  for(const p of points){
   if(!visualNumber(p[key])||p.segment===null){active=null;prior=null;continue;}
   const gap=prior&&(p.segment!==prior.segment||p.at-prior.at>h.maxObservationGapMs||
    overlaps(prior.at,p.at));
   if(!active||gap){active=[];result.push(active);}
   active.push({at:p.at,value:p[key]});prior=p;
  }
  return result;
 };
 return {from:h.from,to:h.to,samples:points.length,gapCount:h.gaps.length,truncated:h.truncated===true,equityRuns:runs('equity'),drawdownRuns:runs('drawdownPct')};
}

// The legacy position lock is a user-declared attribute. Preserve denial
// flags on the envelope, summary and nested evidence for normal rejection.
export function declaredBookForReview(book){
 const declaration=x=>x?.recordKind==='legacy-declared-estimate'&&x.brokerVerified===false&&
  x.canTrade===false&&x.userConfirmed===false&&x.holdingPeriodKnown===false;
 if(book?.ok!==true||!declaration(book)||!declaration(book.summary)||!Array.isArray(book.items)||
    book.summary.count!==book.items.length||!['empty','pending','incomplete','valued'].includes(book.valuationStatus)||
    (book.valuationStatus==='empty')!==(book.items.length===0))throw Error('请核对申报簿来源和原始条数');
 const seen=new Set();
 const items=book.items.map(item=>{
  if(!declaration(item)||typeof item.code!=='string'||!/^\d{6}$/.test(item.code)||seen.has(item.code)||
     typeof item.locked!=='boolean'||typeof item.muted!=='boolean'||Object.hasOwn(item,'positionLock')||
     !Number.isSafeInteger(item.shares)||item.shares<=0||!Number.isFinite(item.cost)||item.cost<=0)
   throw Error('申报持仓身份、份额或成本待核验');
  seen.add(item.code);
  const {locked,...rest}=item;
  // Quote, order flow and strategy inputs have their own clocks. They are
  // not declaration attributes. An incomplete book must have no aggregate
  // valuation; never carry per-stock marks into this three-card projection.
  if(book.valuationStatus==='incomplete'){
   if(!['market','positionPct','profit','floatPct','dayPnl'].every(k=>book.summary[k]===null))
    throw Error('估值不完整，拒绝采用部分汇总');
   const {quoteQuality,fundsQuality,activeOrderObservation,observedActs,researchRisk,acts,
          price,pct,market,weight,profitAmt,floatPct,dayPnl,mainIn,mainPct,newsStatus,...declarationFields}=rest;
   return {...declarationFields,positionLock:locked};
  }
  return {...rest,positionLock:locked};
 });
 return {...book,items};
}

// The editable form takes magnitudes. Readouts retain the server's signed
// thresholds and distinguish an unset declaration from an explicit zero.
export function declarationTerms(book){
 const unknown='申报资金、风控边界和交易权限待核验';
 if(book?.hidden||book?.locked||book?.partial||book?.denied||!(/^[a-f0-9]{64}$/).test(book?.declarationRevision||''))return unknown;
 try{declaredBookForReview(book)}catch{return unknown}
 const {cfg,summary}=book;
 const pct=(key,min,max)=>{
  const n=cfg?.[key];
  return Number.isFinite(n)&&n>=min&&n<=max?n+'%':'未知';
 };
 const capital=summary.capital;
 return ['手工申报','总资金 '+(Number.isFinite(capital)&&capital>=0?capital+' 元'+(capital===0?'（未设）':''):'未知'),
  '总仓位上限 '+pct('maxPosPct',0,100),'止损 '+pct('stopPct',-Infinity,0),
  '减仓预警 '+pct('reducePct',-Infinity,0),'止盈 '+pct('takePct',0,Infinity),
  '未经券商核验','不可交易'].join(' · ');
}

// Use only the declared aggregate. A stale price can explain a historical
// valuation, never a current risk percentage or permission to send.
export function declarationValuation(book,now=Date.now()){
 if(!book||book.hidden||book.partial||book.denied||book.locked||!(/^[a-f0-9]{64}$/).test(book.declarationRevision||''))return null;
 try{declaredBookForReview(book)}catch{return null}
 const {valuationStatus:status,summary,items}=book,rows=[];
 const label={empty:'空仓',pending:'估值中',incomplete:'估值不完整',valued:'申报估值'}[status];
 const known=status==='empty'||status==='valued';
 const money=n=>known&&Number.isFinite(n)?n+' 元':'未知';
 // A once-valid response may already be old by the time a second card renders.
 let expiresAt=null;
 const fresh=status==='valued'&&visualTime(now)&&summary.capital>0&&Number.isFinite(summary.capital)&&
  Number.isFinite(summary.positionPct)&&summary.positionPct>=0&&items.every(item=>{
   const q=item.quoteQuality;
   if(item.valuationOnly!==false||!Number.isFinite(item.price)||item.price<=0||q?.canNotify!==true||
      q.quoteStatus!=='recent-unverified'||q.missingReason!==null||!q.quoteSource||!visualTime(q.quoteAt)||
      !visualTime(q.receivedAt)||q.quoteAt>q.receivedAt||q.receivedAt>now||now-q.quoteAt>15000)return false;
   const midnight=(Math.floor((q.quoteAt+28800000)/86400000)+1)*86400000-28800000;
   if(now>=midnight)return false;
   expiresAt=Math.min(expiresAt??Infinity,q.quoteAt+15001,midnight);
   return true;
  });
 const position=fresh||status==='empty'&&summary.positionPct===0?summary.positionPct+'%':'未知';
 const facts=[label+' '+items.length+' 只','市值 '+money(summary.market),'浮盈亏 '+money(summary.profit),'仓位 '+position];
 for(const item of items){
  const q=item.quoteQuality;
  const priced=Number.isFinite(item.price)&&item.price>0&&status!=='pending';
  const clock=priced&&visualTime(q?.quoteAt)?new Date(q.quoteAt+28800000).toISOString().slice(0,19).replace('T',' ')+' 北京时间':'';
  const mark=priced?'估价 '+item.price+' 元（'+(q?.quoteSource||'来源待核')+' '+(clock||'时点待核')+'）':'估价待核';
  rows.push(item.code+' '+item.shares+' 股，成本 '+item.cost+' 元，'+mark);
 }
 const cap=book.cfg?.maxPosPct;
 const near=Number.isFinite(cap)&&cap>=0&&cap<=100&&summary.positionPct>=cap*0.9;
 const exposure=summary.capital>0&&position!=='未知'?position+(near?' · 接近边界':''):'估值不完整，仓位未知';
 const result={summary:facts.join(' · '),rows,exposure};
 if(fresh){
  result.expiresAt=expiresAt;
  result.expiredSummary=[...facts.slice(0,-1),'仓位 未知'].join(' · ');
 }
 return result;
}

// Both shells replace the summary element on refresh. Never update a later
// receipt or retain an account/book in an expiry callback.
export function bindDeclarationSummary(node,view){
 node.textContent=view?.summary||'申报估值待核验';
 if(!visualTime(view?.expiresAt))return;
 const {expiresAt,expiredSummary}=view;
 const page=node.ownerDocument;
 let timer;
 function check(){
  clearTimeout(timer);
  const delay=expiresAt-Date.now();
  if(delay>0&&delay<=15001){
   timer=setTimeout(check,delay);
   timer?.unref?.();
   return;
  }
  node.textContent=expiredSummary;
  page?.removeEventListener('visibilitychange',check);
 }
 page?.addEventListener('visibilitychange',check);
 check();
}

export function declarationCardFacts(card,book,code){
 if(!book||!['C07','C08','C09'].includes(card))return [];
 if(!book.items.length)return ['暂无手工申报持仓'];
 const item=book.items.find(r=>r.code===code);
 if(!item)return ['手工申报 '+book.items.length+' 条 · 本次所选证券未申报'];
 const fact=card==='C07'?(item.muted?'该股提醒已暂停':'该股未单独静音，实际通知仍受通道及风控限制'):
   card==='C08'?(item.positionLock?'仓位已锁定':'仓位未锁定'):
   ({valued:'已取得申报估值，报价时效需另核',pending:'估值尚未返回',incomplete:'估值不完整，总盈亏待核验'})[book.valuationStatus];
 return [code+' · 手工申报 '+book.items.length+' 条 · '+fact+' · 未经券商确认'];
}

// Both shells consume the same private, account-bound server receipts.
export function paperAuthorityResult(receipt,key){
 if(!['pool','pre'].includes(key)||receipt?.ok!==true||receipt.accountId!==key||
    receipt.paperOnly!==true||receipt.verifiedLive!==false||receipt.brokerConnected!==false||!record(receipt.result))
  throw Error('模拟账户回执未确认，请重新读取并核对账户。');
 return receipt.result;
}
export function checkedRiskCoverage(result,query){
 const checks=result?.checks;
 if(result?.symbol!==query.symbol||result.tradeDate!==query.tradeDate||!Number.isSafeInteger(result.accountRevision)||
    result.paperOnly!==true||result.verifiedLive!==false||!Array.isArray(checks)||checks.length!==2||
    !['sector','previous-close'].every(k=>checks.some(r=>r?.kind===k))||
    checks.some(r=>typeof r.ready!=='boolean'||typeof r.required!=='boolean')||
    result.evidenceReady!==checks.every(r=>r.ready))throw Error('风险证据与查询不匹配，请重新核对。');
 return checks;
}
// C28 and the account workbench share the verdict. An optional check can
// legitimately have ready=true without any supporting observation.
export function riskCoverageReadout(result,query){
 const checks=checkedRiskCoverage(result,query);
 const required=checks.some(r=>r.required);
 const summary=!result.evidenceReady?'证据不完整，请查看缺失项目。':
   !required?'当前策略未要求这两类凭据，不代表执行风险已通过。':'当前规则所需证据齐备，仍需通过执行风控。';
 const version='账户版本 '+result.accountRevision+' · 规则版本 '+(result.policyVersion||'未配置');
 const rows=[['核对范围',query.symbol+' · '+query.tradeDate],['核对版本',version],['核对结论',summary]];
 if(visualTime(result.observedAt))rows.push(['核对时间',new Date(result.observedAt+28800000).toISOString().slice(0,19).replace('T',' ')+' 北京时间']);
 for(const r of checks){
  const name=r.kind==='sector'?'行业归属':'前收盘价';
  rows.push([name,!r.required?'未要求 · 不适用':r.ready?'需要 · 齐备':'需要 · 缺失']);
  for(const [key,label] of [['reasonCodes','原因'],['missingSymbols','缺失股票'],['evidenceRefs','证据引用']]){
   const items=r[key];
   if(Array.isArray(items)&&items.length)rows.push([name+' · '+label,
    items.map(v=>typeof v==='string'?v:JSON.stringify(v)).join(' · ')]);
  }
 }
 return {checks,required,summary,version,rows};
}
export function checkedSettlement(snapshot,expected,original){
 const records=Array.isArray(snapshot?.corporateEvents)?snapshot.corporateEvents.filter(x=>x?.eventId===expected?.eventId):[];
 const row=records[0];
 const fail=()=>{throw Error('结算回执未匹配，请重新读取账户核对，勿重复提交。');};
 if(!record(expected)||!record(row)||records.length!==1||row.verifiedExternal!==false||
    !Number.isSafeInteger(snapshot.revision)||!visualHash(row.requestHash)||row.requestHash!==sha256Hex(JSON.stringify(expected))||
    !Number.isSafeInteger(row.accountRevision)||row.accountRevision<=0||row.accountRevision>snapshot.revision||
    (original?(row.requestHash!==original.requestHash||row.accountRevision!==original.accountRevision):row.accountRevision!==snapshot.revision)||
    ['actionId','sourceRecordId','symbol','kind','source','provider','effectiveDate','publishedAt',
     'expectedQuantity','expectedCostBasis','cashDelta','shareDelta','basisDelta'].some(k=>row[k]!==expected[k]))fail();
 // A previously stored unversioned row can only be confirmed as its own
 // unchanged original. Never upgrade a legacy payment on a repeated read.
 if(row.amountContractVersion===undefined&&original&&original.amountContractVersion===undefined){
  if(JSON.stringify(row)!==JSON.stringify(original))fail();
  return row;
 }
 const cash=Math.round(expected.cashDelta*100),basis=Math.round(expected.expectedCostBasis*100);
 const pnl=expected.kind==='delisting-cash'?cash-basis:
   ['cash-dividend','fractional-cash'].includes(expected.kind)?cash:0;
 if(!Number.isSafeInteger(pnl)||row.amountContractVersion!==1||row.realizedPnl!==pnl/100)fail();
 // Compare all submitted source fields, including nested receipts. The
 // writer owns these five derived fields and may replace input versions.
 const derived=new Set(['requestHash','accountRevision','amountContractVersion','realizedPnl','verifiedExternal']);
 for(const k of new Set([...Object.keys(expected),...Object.keys(row)])){
  if(!derived.has(k)&&(!Object.hasOwn(row,k)||!Object.hasOwn(expected,k)||
     JSON.stringify(row[k])!==JSON.stringify(expected[k])))fail();
 }
 return row;
}
export function ledgerAccountFacts(ledger,receipt,key){
 const account=paperAuthorityResult(receipt,key),book=ledger?.paper?.[key];
 if(!Number.isSafeInteger(account.revision)||!visualHash(account.fingerprint)||!Number.isFinite(account.account?.cash))
  throw Error('权威账户版本或余额未确认');
 const label=accountScopeLabel(key,'ledger');
 const rows=[[label,'版本 '+account.revision+' · 现金 '+account.account.cash.toFixed(2)+' 元'],
             [key+' 账本指纹',account.fingerprint]];
 const {totals,positions,events}=ledgerReadout(book),proof=totals.cashEvidence;
 const matched=ledger?.ok===true&&book?.accountId===key&&book.paperOnly===true&&book.brokerConnected===false&&
   book.authoritative===true&&proof?.accountId===key&&proof.status==='reconciled'&&
   proof.revision===account.revision&&proof.fingerprint===account.fingerprint&&proof.canTrade===false&&
   totals.cash===account.account.cash&&totals.auditStatus==='passed'&&
   totals.audit?.settlementCount===(account.corporateEvents??[]).length;
 if(matched)rows.push([key+' 同版模拟投影','持仓 '+(positions?.length??'未知')+' · 成交 '+(events?.length??'未知')+' · 权益结算 '+totals.audit.settlementCount]);
 return {rows,issue:matched?null:label+'投影未核平，未合并显示'};
}
