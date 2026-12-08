'use strict';

// Server-only bridge. Only the two existing V6 simulation ledgers are read.
// The caller owns the research lock and persists the research transaction.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {createPaperApplicationService} = require('../core/paper-application-service');
const {executionTimeOf} = require('../core/paper-fill-evidence');
const {frozenFeedbackQuote,planIdOf} = require('../core/paper-decision-plan');
const {validateAccount}=require('../core/paper-account-ledger');
const {indexOriginalOrders,verifiedOriginalFill,moneyFields}=require('../core/paper-day-activity');
const {planVersion}=require('../core/paper-plan-observer');
const {digest:canonicalDigest}=require('../core/research-workspace-store');
const {isAShareCalendarDate}=require('../core/a-share-calendar');

const CN = 8 * 3600000;
const money = n => Math.round((n + Number.EPSILON) * 100);
const preciseMoney = n => Number.isFinite(n) && Number.isSafeInteger(money(n)) && Math.abs(n * 100 - money(n)) < .0001;
const digest = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const wall = n => new Date(n + CN).toISOString().slice(0,16);
const source = 'V6 模拟成交';

function verifiedFill(book, e, now) {
  const entry = book.orders[e.orderId];
  const fill = entry?.events.find(f => f.type === 'fill' && f.eventId === e.eventId);
  if (!fill || book.account.eventHashes?.[e.eventId] !== digest({orderId:e.orderId,fill,tradeDate:e.tradeDate}) ||
      entry.order.symbol !== e.symbol || entry.order.side !== e.side ||
      entry.order.orderId !== e.orderId || fill.quantity !== e.quantity || fill.price !== e.price ||
      fill.fee !== e.fee || fill.date !== e.tradeDate || !preciseMoney(e.fee) || e.fee < 0 ||
      !Number.isFinite(e.price) || e.price <= 0 || !preciseMoney(e.gross) || e.gross <= 0 ||
      money(e.price * e.quantity) !== money(e.gross)) return null;
  const time = executionTimeOf(e);
  if (!time || time > now || executionTimeOf({...fill,symbol:e.symbol}) !== time ||
      digest(e.fillEvidence || null) !== digest(fill.fillEvidence || null)) return null;
  return {time, strategy:entry.order.strategyId || ''};
}

function closedSample(accountId, sell, legs, sellTime, observed, names) {
  const basis = legs.reduce((s,l) => s+l.costCents,0);
  const gross = legs.reduce((s,l) => s+l.grossCents,0);
  const quantity = legs.reduce((s,l) => s+l.quantity,0);
  const fee = money(sell.fee), net = money(sell.gross) - fee - basis;
  if (!basis || quantity !== sell.quantity || !preciseMoney(sell.costBasis) ||
      money(sell.costBasis)!==basis || !preciseMoney(sell.realizedPnl) ||
      money(sell.realizedPnl)!==net || gross > basis ||
      legs.some(l=>l.time>=sellTime || wall(l.time).slice(0,10)>=sell.tradeDate)) return null;
  const entryTime=wall(Math.min(...legs.map(l=>l.time))), exitTime=wall(sellTime);
  const strategies=[...new Set(legs.map(l=>l.strategy).filter(Boolean))];
  const provenance={
    accountId,symbol:sell.symbol,exitEventId:sell.eventId,exitOrderId:sell.orderId,exitTimestamp:sellTime,
    exitQuantity:sell.quantity,exitPrice:sell.price,tradeDate:sell.tradeDate,
    exitGrossCents:money(sell.gross),exitFeeCents:fee,costBasisCents:basis,
    realizedCents:net,entryFills:legs
  };
  const id='paper-'+digest([accountId,sell.eventId]);
  const cause='成交事实可核对，缺少事前冻结的研究计划';
  return {
    id,source,sourceSet:'模拟成交',code:sell.symbol,name:names.get(sell.symbol)||sell.symbol,
    entryTime,exitTime,date:entryTime.slice(0,10),exitDate:sell.tradeDate,
    holdDays:Math.round((Date.parse(sell.tradeDate)-Date.parse(entryTime.slice(0,10)))/86400000),
    shares:quantity,entryPrice:gross/100/quantity,exitPrice:sell.price,
    cost:(basis-gross+fee)/100,costBasis:basis/100,pnlAmount:net/100,
    pnl:Math.round(net/basis*10000)/100,position:null,
    strategy:strategies.length?strategies.join('、'):'未判定',strategies,
    trend:'未判定',factors:[],knownRiskFactors:[],labels:{sourceSet:'V6 模拟成交',overnight:'是'},
    frozenLabels:{},planId:null,planStatus:'历史补录',snapshotVerified:false,
    exitReason:sell.reason||'模拟卖出成交',attribution:'未判定',quality:'模拟结算样本',
    repeatable:null,blackSwan:null,reviewable:false,violations:[],
    disciplineFacts:['追高','超仓','违反止损','计划外交易','过早离场'].map(rule=>({rule,status:'资料不足',evidence:cause})),
    paperSettlement:provenance,sourceFingerprint:digest(provenance),createdAt:new Date(observed).toISOString()
  };
}

// Link only the plan identifier carried by the verified original buy event.
// Matching a later plan by stock/date would manufacture a pre-trade decision.
function linkDecisionPlan(sample, state, events, now) {
  if(sample.paperSettlement.accountId!=='pool'||state.scope==='demo')return sample;
  const legs=sample.paperSettlement.entryFills;
  const entries=legs.map(leg=>events.get(leg.eventId));
  if(entries.some((event,i)=>!event||event.side!=='buy'||event.symbol!==sample.code||executionTimeOf(event)!==legs[i].time))return sample;
  const ids=entries.map(event=>planIdOf(event.reason));
  if(ids.some(id=>!id)||new Set(ids).size!==1)return sample;
  const matches=(state.plans||[]).filter(plan=>plan.id===ids[0]);
  if(matches.length!==1)return sample;
  const plan=matches[0],at=Math.min(...legs.map(leg=>leg.time)),frozen=Date.parse(plan.frozenAt);
  const stamp=value=>Number.isSafeInteger(value)&&value>0&&value<=8e15;
  if(plan.code!==sample.code||!frozenFeedbackQuote(plan,at)||entries.some(event=>event.tradeDate!==plan.intendedDate||
    event.fillEvidence!=null&&(event.fillEvidence.executionKind!=='automatic-paper'||event.fillEvidence.mode!=='public-live-unverified')))return sample;
  // Do not choose one of several conflicting check records or borrow its
  // factors. A valid frozen plan may still be linked without that optional check.
  const checks=plan.checkId?(state.checks||[]).filter(check=>check.id===plan.checkId):[];
  const check=checks.length===1?checks[0]:null,checkAt=Date.parse(check?.createdAt);
  const frozenCheck=check&&check.code===plan.code&&stamp(checkAt)&&checkAt<=frozen&&
    (check.sampleSet===undefined||check.sampleSet===plan.sampleSet)?check:null;
  const strings=value=>[...new Set((Array.isArray(value)?value:[]).filter(item=>typeof item==='string'&&item&&item.length<=100))].slice(0,64);
  const codes=strings(frozenCheck?.factorCodes).filter(code=>/^[A-Z]{2,6}-\d{2,4}$/.test(code));
  const factors=strings([...strings(plan.factors),...codes]);
  const within=legs.every(leg=>leg.price>=plan.entryMin&&leg.price<=plan.entryMax);
  const facts=[
    {rule:'计划外交易',status:'符合',evidence:'原账本买入事件关联事前冻结计划 '+plan.id},
    {rule:'追高',status:legs.every(leg=>leg.price<=plan.entryMax)?'符合':'触发',evidence:'各买入批次与冻结买入上界 '+plan.entryMax+' 元逐笔核对'},
    {rule:'买入区间偏离',status:within?'符合':'触发',evidence:'各买入批次与冻结区间 '+plan.entryMin+'–'+plan.entryMax+' 元逐笔核对'},
    {rule:'超仓',status:'资料不足',evidence:'原结算记录没有买入前权益快照，不用当前权益反推历史仓位'},
    {rule:'违反止损',status:'资料不足',evidence:'需关联当时原始报价触发与可成交窗口，卖出结果不证明及时止损'},
    {rule:'过早离场',status:plan.holdUntil?'资料不足':'不适用',evidence:plan.holdUntil?'需核对离场时点与原计划豁免条件':'冻结计划未限制最早离场时间'}
  ];
  return {...sample,sampleSet:'real',planId:plan.id,planStatus:'已冻结',planVerified:true,
    planLinkedAt:new Date(now).toISOString(),entryTimestamp:at,exitTimestamp:sample.paperSettlement.exitTimestamp,
    strategy:plan.strategy,strategies:[plan.strategy],trend:plan.trend||'未判定',
    factors,knownRiskFactors:strings(plan.knownRiskFactors),
    checkId:frozenCheck?.id||null,customTags:strings(plan.customTags),
    frozenLabels:structuredClone(plan.labels||{}),labels:{...sample.labels,...structuredClone(plan.labels||{})},
    snapshotVerified:true,reviewable:true,disciplineFacts:facts,violations:facts.filter(f=>f.status==='触发').map(f=>f.rule),
    decisionLink:{planId:plan.id,decisionId:plan.decisionId,planFingerprint:digest(plan),
      entryEventIds:entries.map(event=>event.eventId),knownAt:now,factorsMissing:!factors.length}};
}

// Rebuild FIFO exactly at the ledger's cent precision. Unknown opening lots,
// corporate entitlements and date-only fills consume volume but cannot supply
// an invented entry time or cost. Subsequent independently closed lots remain usable.
function projectSymbol(book, accountId, symbol, fills, actions, now, report, names) {
  const finalQuantity=book.account.positions[symbol]?.quantity??0;
  const sellCount=fills.filter(e=>e.side==='sell').length;
  const validQty=e=>Number.isSafeInteger(e.quantity)&&e.quantity>0&&['buy','sell'].includes(e.side);
  if (!/^\d{6}$/.test(symbol) || !fills.every(validQty) || !Number.isSafeInteger(finalQuantity) ||
      finalQuantity<0 || !actions.every(e=>Number.isSafeInteger(e.shareDelta)&&Number.isSafeInteger(e.accountRevision)) ||
      (actions.length && !fills.every(e=>Number.isSafeInteger(e.accountRevision)))) {
    report.skipped+=sellCount;return [];
  }
  const filled=fills.reduce((n,e)=>n+(e.side==='buy'?e.quantity:-e.quantity),0);
  let balance=finalQuantity-filled-actions.reduce((n,e)=>n+e.shareDelta,0);
  if (!Number.isSafeInteger(balance)||balance<0) {report.skipped+=sellCount;return [];}
  const lots=balance?[{quantity:balance}]:[],out=[];
  const sequence=[...fills,...actions].sort((a,b)=>(a.accountRevision||0)-(b.accountRevision||0));
  for(const e of sequence){
    if(e.kind){
      // Preserve unverified entitlement economics as unknown lots until cleared.
      balance+=e.shareDelta;
      if(balance<0){report.skipped+=sellCount;return [];}
      lots.length=0;if(balance)lots.push({quantity:balance});continue;
    }
    const fact=verifiedFill(book,e,now);
    if(e.side==='buy'){
      balance+=e.quantity;
      const lot={quantity:e.quantity};
      if(fact)Object.assign(lot,{eventId:e.eventId,orderId:e.orderId,...fact,price:e.price,
        grossCents:money(e.gross),costCents:money(e.gross)+money(e.fee)});
      lots.push(lot);continue;
    }
    balance-=e.quantity;
    if(balance<0){report.skipped+=sellCount;return [];}
    let remaining=e.quantity,complete=Boolean(fact);
    const legs=[];
    while(remaining&&lots.length){
      const lot=lots[0],quantity=Math.min(lot.quantity,remaining);
      if(lot.eventId){
        const grossCents=Math.round(lot.grossCents*quantity/lot.quantity);
        const costCents=Math.round(lot.costCents*quantity/lot.quantity);
        legs.push({eventId:lot.eventId,orderId:lot.orderId,time:lot.time,price:lot.price,
          strategy:lot.strategy,quantity,grossCents,costCents});
        lot.grossCents-=grossCents;lot.costCents-=costCents;
      } else complete=false;
      lot.quantity-=quantity;remaining-=quantity;
      if(!lot.quantity)lots.shift();
    }
    const trade=complete&&!remaining?closedSample(accountId,e,legs,fact.time,now,names):null;
    if(trade)out.push(trade);else report.skipped++;
  }
  return out;
}

function accountSamples(book,key,now,report,state){
  const result=[];
  for(const period of [...(book.archives||[]),book]){
    const ledger=period.account;
    if(!ledger||!period.orders||ledger.fingerprint!==digest({cash:ledger.cash,positions:ledger.positions,events:ledger.events}))throw Error('结算存档校验失败');
    const seen=new Set(),groups=new Map(),actions=new Map(),names=new Map();
    for(const t of period.legacy?.trades||[])if(t.name&&t.name!==t.code)names.set(t.code,t.name);
    for(const e of ledger.events){
      if(!e.eventId||seen.has(e.eventId))throw Error('重复或缺失成交编号');
      seen.add(e.eventId);
      if(!groups.has(e.symbol))groups.set(e.symbol,[]);
      groups.get(e.symbol).push(e);
    }
    for(const e of period.corporateEvents||[]){
      if(!actions.has(e.symbol))actions.set(e.symbol,[]);
      actions.get(e.symbol).push(e);
    }
    const events=new Map(ledger.events.map(event=>[event.eventId,event]));
    for(const [symbol,rows] of groups)result.push(...projectSymbol(period,key,symbol,rows,actions.get(symbol)||[],now,report,names)
      .map(settlement=>({settlement,sample:linkDecisionPlan(settlement,state,events,now)})));
  }
  return result;
}

// Compare only the causal link and frozen learning inputs, not the collection clock.
function samePlanProjection(a,b){
  if(!a||!b||a.planVerified!==true||b.planVerified!==true||!a.decisionLink?.planFingerprint||!b.decisionLink?.planFingerprint)return false;
  const basis=row=>({planId:row.planId,decisionId:row.decisionLink?.decisionId,planFingerprint:row.decisionLink?.planFingerprint,
    entryEventIds:row.decisionLink?.entryEventIds,checkId:row.checkId??null,factors:row.factors,
    knownRiskFactors:row.knownRiskFactors,customTags:row.customTags,frozenLabels:row.frozenLabels,
    strategy:row.strategy,trend:row.trend});
  return digest(basis(a))===digest(basis(b));
}

function importSettledPaperTrades(state,{accountDir=process.env.V6_ORDER_ACCOUNTS_DIR||path.resolve(__dirname,'../../data/order-accounts'),now=Date.now()}={}){
  const report={imported:0,updated:0,existing:0,skipped:0,missing:0,issues:[],exitDays:[]};
  const records=new Map(state.trades.map(t=>[t.id,t])),days=new Set();
  for(const key of ['pool','pre']){
    const file=path.join(accountDir,key+'.json');
    let samples;
    try{
      fs.lstatSync(file); // No constructors or directory creation for absent accounts.
      const book=createPaperApplicationService({file}).read();
      if(book.paperOnly!==true||book.brokerConnected!==false)throw Error('模拟账本身份无效');
      samples=accountSamples(book,key,now,report,state);
    }catch(e){
      if(e.code==='ENOENT'){report.missing++;continue;}
      report.issues.push(key+' 模拟账本未通过完整性核对');continue;
    }
    for(const {settlement,sample} of samples){
      if(state.ledgerStartAt&&sample.paperSettlement.entryFills.some(f=>f.time<=state.ledgerStartAt))continue;
      const old=records.get(sample.id);
      if(old){
        if(old.source===source&&old.sourceFingerprint===sample.sourceFingerprint){
          const review=old.planEvidenceReview,active=old.planVerified===true||old.snapshotVerified===true;
          const firstCollectedAt=old.firstCollectedAt||old.createdAt;
          let next=null;
          if(active&&!samePlanProjection(old,sample)){
            // Revalidate old learning links too. Keep the original settlement and
            // the first verified projection for audit, but no stale factors in the
            // current sample. A changed plan with the same ID is not new evidence.
            const {planEvidenceReview:previousReview,...previousProjection}=old;
            next={...settlement,firstCollectedAt,planEvidenceReview:{
              status:'quarantined',firstQuarantinedAt:review?.firstQuarantinedAt||settlement.createdAt,
              lastQuarantinedAt:settlement.createdAt,priorProjection:review?.priorProjection||previousProjection,
              reason:sample.planVerified?'frozen-link-changed':'frozen-link-not-verifiable'}};
          }else if(!active&&sample.planVerified&&(!review||samePlanProjection(review.priorProjection,sample))){
            // A first link can be added; after quarantine only the exact original
            // attribution may be restored, not a replacement frozen plan.
            next={...sample,firstCollectedAt,...(review?{planEvidenceReview:{...review,status:'revalidated',revalidatedAt:sample.createdAt}}:{})};
          }
          if(next){
            if(!Number.isFinite(Date.parse(old.createdAt))||Date.parse(old.createdAt)>now){
              report.skipped++;report.issues.push(key+' 学习关联复核时间无效或回退');continue;
            }
            state.trades[state.trades.indexOf(old)]=next;records.set(next.id,next);
            report.updated++;days.add(next.exitDate);
          }else report.existing++;
        }
        else{report.skipped++;report.issues.push(key+' 成交编号对应的归档内容冲突');}
        continue;
      }
      state.trades.push(sample);records.set(sample.id,sample);days.add(sample.exitDate);report.imported++;
    }
  }
  report.exitDays=[...days].sort();
  if(report.skipped)report.issues.push('部分模拟成交的开仓批次、成交时间或净成本无法完整核对');
  return report;
}

const SETTLEMENT_MODE='original-paper-plan-settlements-v1';
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const identity=v=>typeof v==='string'&&v.length>0&&v.length<=200&&!/[\x00-\x1f\x7f]/.test(v);
const safeSum=values=>{let sum=0;for(const v of values){if(!Number.isSafeInteger(v)||!Number.isSafeInteger(sum+v))throw Error('unsafe settlement sum');sum+=v;}return sum;};
function sealSettlements(day,status,rows){
 const value={mode:SETTLEMENT_MODE,day,status,rows,researchOnly:true,brokerVerified:false,canTrade:false,canNotify:false,accountMutated:false};
 return {...value,fingerprint:canonicalDigest(value)};
}
// Reuse the original FIFO settlement importer, without touching either ledger
// or research state. A report stores only the original single-entry plan's
// complete, attributable exit set. Partial, mixed and unknown lots remain unknown.
function projectPaperPlanSettlements({book,plans,items,day,ledgerReadAt,now}){
 try{
  if(!isAShareCalendarDate(day)||!stamp(ledgerReadAt)||!stamp(now)||ledgerReadAt>now||ledgerReadAt<Date.parse(day+'T15:00:00+08:00')||
     !book||book.paperOnly!==true||book.brokerConnected!==false||!hex(book.fingerprint)||
     !Number.isSafeInteger(book.revision)||book.revision<1||!Array.isArray(items)||items.length>1000||!Array.isArray(plans)||plans.length>10000||
     book.archives!=null&&!Array.isArray(book.archives))throw Error('unavailable original book');
  const {fingerprint,...payload}=book;if(digest(payload)!==fingerprint)throw Error('book fingerprint');
  const relevant=items.filter(item=>item?.intendedDate===day&&item.state!=='unknown'&&identity(item.planId)&&hex(item.decisionId)&&hex(item.planVersion)&&identity(item.entry?.eventId));
  if(!relevant.length)return sealSettlements(day,'observed',[]);
  const symbols=new Set(relevant.map(item=>item.code)),periods=[...(book.archives||[]),book],owners=new Map(),proofs=new Map(),bad=new Set(),budget={orders:0,orderEvents:0};
  if(periods.length>1000)throw Error('period limit');
  let scanned=0,actions=0;
  for(const [periodIndex,period] of periods.entries()){
   validateAccount(period.account);
   if(!Number.isSafeInteger(period.revision)||period.revision<1||!period.orders||typeof period.orders!=='object'||Array.isArray(period.orders))throw Error('period identity');
   const orderIndex=indexOriginalOrders(period,budget),lastTime=new Map();
   for(const event of period.account.events){
    if(++scanned>100000||!identity(event.eventId))throw Error('event limit');
    owners.set(event.eventId,(owners.get(event.eventId)||0)+1);
    const code=String(event.symbol);if(!symbols.has(code))continue;
    const key=periodIndex+'/'+code,proof=verifiedOriginalFill(period,event,orderIndex,event.tradeDate,ledgerReadAt),amount=moneyFields(event);
    if(!proof||amount.amountStatus!=='recorded-ledger-amounts'||proof.at<(lastTime.get(code)||0)){bad.add(key);continue;}
    lastTime.set(code,proof.at);
    proofs.set(event.eventId,{event,periodIndex,at:proof.at,evidence:proof.evidence,amount});
   }
   for(const action of period.corporateEvents||[]){
    if(++actions>100000)throw Error('corporate capacity');
    if(symbols.has(String(action.symbol)))bad.add(periodIndex+'/'+String(action.symbol));
   }
  }
  // Reconstruct the exact already-implemented FIFO lots and integer-cent
  // settlement amounts. The local array is not the persisted research journal.
  const samples=accountSamples(book,'pool',ledgerReadAt,{skipped:0},{plans,scope:'real'});
  const byEntry=new Map();
  for(const row of samples){
   for(const id of new Set(row.settlement.paperSettlement.entryFills.map(leg=>leg.eventId))){
    if(!byEntry.has(id))byEntry.set(id,[]);byEntry.get(id).push(row);
   }
  }
  const rows=[];let exits=0;
  for(const item of relevant){
   const entry=proofs.get(item.entry.eventId),matches=plans.filter(p=>p.id===item.planId),parts=byEntry.get(item.entry.eventId)||[];
   if(!entry||owners.get(item.entry.eventId)!==1||matches.length!==1||!parts.length||bad.has(entry.periodIndex+'/'+item.code))continue;
   const plan=matches[0],frozen=Date.parse(plan.frozenAt),e=entry.event,a=entry.amount;
   if(plan.code!==item.code||plan.decisionId!==item.decisionId||plan.intendedDate!==day||planVersion(plan)!==item.planVersion||
      !frozenFeedbackQuote(plan,entry.at)||!stamp(frozen)||entry.at<frozen||e.side!=='buy'||String(e.symbol)!==item.code||
      e.tradeDate!==day||entry.at!==item.entry.executionAt||e.price!==item.entry.price||e.quantity!==item.entry.quantity||
      entry.evidence.executionKind!=='automatic-paper'||entry.evidence.mode!=='public-live-unverified')continue;
   const seen=new Set(),exitFills=[];let invalid=false;
   for(const part of parts){
    if(++exits>10000)throw Error('settlement capacity');
    const row=part.sample,s=row.paperSettlement,exit=proofs.get(s.exitEventId),leg=s.entryFills[0];
    if(!exit||owners.get(s.exitEventId)!==1||seen.has(s.exitEventId)||exit.periodIndex!==entry.periodIndex||exit.event.side!=='sell'||
       row.planVerified!==true||row.snapshotVerified!==true||row.planId!==plan.id||row.decisionLink?.decisionId!==item.decisionId||
       row.decisionLink?.planFingerprint!==digest(plan)||s.accountId!=='pool'||s.symbol!==item.code||s.entryFills.length!==1||
       leg.eventId!==e.eventId||leg.orderId!==e.orderId||leg.time!==entry.at||leg.price!==e.price||
       leg.quantity!==s.exitQuantity||s.exitTimestamp!==exit.at||exit.at<=entry.at||exit.event.quantity!==s.exitQuantity||
       exit.event.orderId!==s.exitOrderId||exit.event.price!==s.exitPrice||exit.amount.grossCents!==s.exitGrossCents||
       exit.amount.feeCents!==s.exitFeeCents||exit.amount.costBasisCents!==s.costBasisCents||exit.amount.realizedPnlCents!==s.realizedCents||
       !hex(row.sourceFingerprint)){invalid=true;break;}
    seen.add(s.exitEventId);
    exitFills.push({eventId:s.exitEventId,orderId:s.exitOrderId,executedAt:exit.at,tradeDate:s.tradeDate,quantity:s.exitQuantity,
     price:s.exitPrice,grossCents:s.exitGrossCents,feeCents:s.exitFeeCents,costBasisCents:s.costBasisCents,netPnlCents:s.realizedCents,
     fillFingerprint:exit.evidence.fingerprint,quoteMode:exit.evidence.mode,sourceFingerprint:row.sourceFingerprint});
   }
   if(invalid||!exitFills.length)continue;
   const quantity=safeSum(exitFills.map(f=>f.quantity)),costBasisCents=safeSum(exitFills.map(f=>f.costBasisCents)),
    netPnlCents=safeSum(exitFills.map(f=>f.netPnlCents)),exitGrossCents=safeSum(exitFills.map(f=>f.grossCents)),
    exitFeesCents=safeSum(exitFills.map(f=>f.feeCents)),feesCents=safeSum([a.feeCents,exitFeesCents]);
   if(quantity!==e.quantity||costBasisCents<=0||costBasisCents!==safeSum([a.grossCents,a.feeCents])||
      netPnlCents!==safeSum([exitGrossCents,-exitFeesCents,-costBasisCents]))continue;
   exitFills.sort((a,b)=>a.executedAt-b.executedAt||a.eventId.localeCompare(b.eventId));
   rows.push({account:'pool',periodIndex:entry.periodIndex,planId:plan.id,planVersion:item.planVersion,decisionId:item.decisionId,symbol:item.code,
    frozenAt:frozen,entryEventId:e.eventId,entryOrderId:e.orderId,entryAt:entry.at,entryPrice:e.price,quantity,
    entryGrossCents:a.grossCents,entryFeeCents:a.feeCents,entryFillFingerprint:entry.evidence.fingerprint,
    exitAt:exitFills.at(-1).executedAt,exitFills,costBasisCents,exitGrossCents,exitFeesCents,netPnlCents,feesCents});
  }
  return sealSettlements(day,'observed',rows);
 }catch{return sealSettlements(day,'unavailable',[]);}
}
// Consume a saved report, not the current account at the historical cutoff.
// Its actual receipt time is a knowledge boundary, never the exit timestamp.
function readPaperPlanSettlement(report,{pick,day,now,linked,fill}){
 try{
  const value=report?.report?.planSettlements,ledger=report?.report?.sources?.ledger;
  if(!fill||!linked||!value||report.status!=='observed'||report.day!==day||!stamp(now)||!stamp(report.recordedAt)||report.recordedAt>now||
     !hex(report.reportHash)||report.reportHash!==fill.reportHash||!Number.isSafeInteger(report.reportVersion)||report.reportVersion<1||
     !stamp(ledger?.receivedAt)||ledger.receivedAt>report.recordedAt||!hex(ledger.fingerprint)||!Number.isSafeInteger(ledger.revision)||ledger.revision<1||
     value.mode!==SETTLEMENT_MODE||value.status!=='observed'||value.day!==day||value.researchOnly!==true||value.brokerVerified!==false||
     value.canTrade!==false||value.canNotify!==false||value.accountMutated!==false||!Array.isArray(value.rows)||value.rows.length>1000)return null;
  const {fingerprint,...payload}=value;if(!hex(fingerprint)||canonicalDigest(payload)!==fingerprint)return null;
  const rows=value.rows.filter(row=>row?.planId===linked.planId||row?.entryEventId===fill.eventId||row?.decisionId===pick.decisionId);
  if(rows.length!==1)return null;
  const row=rows[0],exits=row.exitFills;
  if(row.account!=='pool'||row.planId!==linked.planId||row.planVersion!==linked.planVersion||row.symbol!==pick.code||
     row.decisionId!==pick.decisionId||row.entryEventId!==fill.eventId||row.entryAt!==fill.executionAt||row.entryPrice!==fill.price||row.quantity!==fill.quantity||
     !stamp(row.frozenAt)||row.frozenAt!==Date.parse(linked.frozenAt)||row.frozenAt<pick.at||row.frozenAt>row.entryAt||
     !stamp(row.exitAt)||row.exitAt<=row.entryAt||row.exitAt>ledger.receivedAt||!hex(row.entryFillFingerprint)||
     !identity(row.entryOrderId)||!Number.isSafeInteger(row.periodIndex)||row.periodIndex<0||
     !Array.isArray(exits)||!exits.length||exits.length>10000||new Set(exits.map(e=>e.eventId)).size!==exits.length||
     exits.some(e=>!identity(e.eventId)||e.eventId===row.entryEventId||!identity(e.orderId)||!stamp(e.executedAt)||e.executedAt<=row.entryAt||
      e.executedAt>row.exitAt||!Number.isSafeInteger(e.quantity)||e.quantity<=0||!Number.isFinite(e.price)||e.price<=0||
      !hex(e.sourceFingerprint)||!hex(e.fillFingerprint)||!Number.isSafeInteger(e.grossCents)||e.grossCents<=0||
      !Number.isSafeInteger(e.feeCents)||e.feeCents<0||!Number.isSafeInteger(e.costBasisCents)||e.costBasisCents<=0||
      e.netPnlCents!==safeSum([e.grossCents,-e.feeCents,-e.costBasisCents]))||
     !Number.isSafeInteger(row.entryGrossCents)||row.entryGrossCents<=0||!Number.isSafeInteger(row.entryFeeCents)||row.entryFeeCents<0||
     row.costBasisCents!==safeSum([row.entryGrossCents,row.entryFeeCents])||
     row.costBasisCents!==safeSum(exits.map(e=>e.costBasisCents))||row.quantity!==safeSum(exits.map(e=>e.quantity))||
     row.exitGrossCents!==safeSum(exits.map(e=>e.grossCents))||row.exitFeesCents!==safeSum(exits.map(e=>e.feeCents))||
     row.netPnlCents!==safeSum(exits.map(e=>e.netPnlCents))||row.feesCents!==safeSum([row.entryFeeCents,row.exitFeesCents])||
     row.exitAt!==Math.max(...exits.map(e=>e.executedAt)))return null;
  return {...row,basis:'original-paper-ledger-round-trip',netReturnPct:100*row.netPnlCents/row.costBasisCents,
   netPnlCny:row.netPnlCents/100,costBasisCny:row.costBasisCents/100,feesCny:row.feesCents/100,
   reportHash:report.reportHash,reportVersion:report.reportVersion,recordedAt:report.recordedAt,ledgerReadAt:ledger.receivedAt,
   ledgerFingerprint:ledger.fingerprint,sourceFingerprint:fingerprint,brokerVerified:false,researchOnly:true};
 }catch{return null;}
}
module.exports={importSettledPaperTrades,projectPaperPlanSettlements,readPaperPlanSettlement};
