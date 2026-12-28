'use strict';
/** Deterministic, offline paper-account replay. Research ranking at close t executes no earlier than open t+1. */
const crypto=require('node:crypto');
const {validateDataset}=require('./historical-validation');
const {universeObservation}=require('./historical-universe');
const {dailyModelClock}=require('../strategy/model-evidence-clock');
const {assertUnadjustedExecutionPriceBasis}=require('./historical-execution-price-basis');
const {scanUniverse}=require('../strategy/universe-scanner');
const {evaluatePreviousCloseRisk}=require('./portfolio-risk-gate');
const {atLockedLimit,historicalStock}=require('../strategy/historical-session');
const {bindReplayControls,executionCapacity}=require('./execution-risk');
const {evaluateEntryRisk,consecutiveLosses}=require('./common-entry-risk');
const {tradingFees,maxAffordableQuantity}=require('./trading-fees');
const {performanceStatistics}=require('./performance-statistics');
const {corporateAction,entitlement}=require('./corporate-actions');
const {reconcilePaperAccount}=require('./paper-account-reconciliation');
const sha256=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Read-only audit of the replay report's signal -> order provenance graph. */
function auditPaperReplayProvenance(report){
 const errors=[];
 if(!report||typeof report!=='object'||report.mode!=='offline-paper-replay')return {ok:false,errors:['回放报告类型无效'],signals:0,orders:0};
 const fingerprint=report.fingerprint;
 if(typeof fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(fingerprint))errors.push('数据集指纹无效');
 const signals=Array.isArray(report.signals)?report.signals:[];
 const orders=Array.isArray(report.orders)?report.orders:[];
 if(!Array.isArray(report.signals))errors.push('信号列表缺失');
 if(!Array.isArray(report.orders))errors.push('订单列表缺失');
 const byId=new Map();
 for(let i=0;i<signals.length;i++){
  const signal=signals[i];
  if(!signal||typeof signal!=='object'){errors.push(`信号[${i}]结构无效`);continue;}
  const {signalId,canTrade,...payload}=signal;
  if(typeof signalId!=='string'||!/^[a-f0-9]{64}$/.test(signalId)||sha256(payload)!==signalId)errors.push(`信号[${i}]指纹不匹配`);
  if(byId.has(signalId))errors.push(`信号[${i}]重复`);
  else byId.set(signalId,signal);
  if(signal.datasetFingerprint!==fingerprint)errors.push(`信号[${i}]数据集指纹不一致`);
  if(signal.source!==report.source)errors.push(`信号[${i}]行情来源不一致`);
  if(signal.canTrade!==false)errors.push(`信号[${i}]交易授权标记无效`);
  if(typeof signal.signalDate!=='string'||typeof signal.executionDate!=='string'||signal.signalDate>=signal.executionDate)errors.push(`信号[${i}]日期顺序无效`);
 }
 let linked=0;
 for(let i=0;i<orders.length;i++){
  const order=orders[i],prov=order&&order.provenance;
  if(order?.status==="risk-paused")continue;
  if(!prov||prov.kind!=='offline-replay-decision'||prov.canTrade!==false){errors.push(`订单[${i}]缺少离线证据或授权标记无效`);continue;}
  linked++;
  const signal=byId.get(prov.signalId);
  if(!signal)errors.push(`订单[${i}]引用了不存在的信号`);
  else if(signal.signalDate!==prov.signalDate||signal.executionDate!==order.day||prov.executionDate!==order.day)errors.push(`订单[${i}]信号日期或执行日期不匹配`);
  if(prov.datasetFingerprint!==fingerprint)errors.push(`订单[${i}]数据集指纹不一致`);
  if(prov.source!==report.source)errors.push(`订单[${i}]行情来源不一致`);
  if(typeof order.day!=='string'||typeof order.symbol!=='string'||!['buy','sell'].includes(order.side))errors.push(`订单[${i}]关键字段无效`);
 }
 if(report.provenance?.ordersWithSignalReference!==linked)errors.push('证据汇总订单数量不一致');
 if(report.provenance?.datasetFingerprint!==fingerprint||report.provenance?.canTrade!==false)errors.push('证据汇总指纹或交易授权标记无效');
 return {ok:errors.length===0,errors,signals:signals.length,orders:orders.length,linkedOrders:linked,datasetFingerprint:fingerprint,canTrade:false};
}
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const round=x=>Math.round(x*100)/100;
function replayPaperAccount(history,settings={}){
 const dataset=validateDataset(history);
 assertUnadjustedExecutionPriceBasis(history);
 const cfg={initialCash:100000,maxPositions:3,allocationPct:0.25,feeBps:8,slippageBps:10,sellTaxBps:5,stopLossPct:0.08,startDay:31,maxDrawdownPausePct:null,maxDailyLossPausePct:null,maxParticipationPct:null,minPriorTurnover:null,...bindReplayControls(history,settings)};
 if(!finite(cfg.initialCash)||cfg.initialCash<=0||!Number.isInteger(cfg.maxPositions)||cfg.maxPositions<1||cfg.maxPositions>30||!finite(cfg.allocationPct)||cfg.allocationPct<=0||cfg.allocationPct>1||!Number.isInteger(cfg.startDay)||cfg.startDay<31||cfg.startDay>=dataset.barsPerStock-1||![cfg.feeBps,cfg.slippageBps,cfg.sellTaxBps].every(x=>finite(x)&&x>=0&&x<=1000)||!finite(cfg.stopLossPct)||cfg.stopLossPct<=0||cfg.stopLossPct>=1)throw Error('模拟盘参数无效');
 const fingerprint=crypto.createHash('sha256').update(JSON.stringify(history)).digest('hex');
 const stocks=history.stocks.map(s=>({...s,symbol:String(s.symbol||s.code)}));
 const dates=stocks[0].bars.map((b,i)=>b.date||`day-${i}`);
 // Reuse the model reader's declared receipt/revision contract. Omitted
 // legacy clocks remain unverified research, never vendor certification.
 const rawAvailability=new Map(stocks.map(s=>[s.symbol,s.bars.map(b=>dailyModelClock({...b,date:b.date??history.asOf},-Infinity,['fixture','simulated'].includes(history.source)))]));
 const cashFlows=[{day:dates[cfg.startDay],kind:"initial",amount:cfg.initialCash,balance:cfg.initialCash}],closedTrades=[];
 const positions=new Map(),orders=[],equity=[],signals=[];let cash=cfg.initialCash,peak=cash,closed=0,win=0,realized=0;let riskPauseDays=0,activeSignal=null;
 const valuation=day=>cash+[...positions.values()].reduce((sum,p)=>sum+p.qty*stocks.find(s=>s.symbol===p.symbol).bars[day].close,0);
 const bySymbol=new Map(stocks.map(s=>[s.symbol,s]));
 const fill=(s,side,day,qty,reason,previousClose,budget)=>{
  const b=s.bars[day],prev=s.bars[day-1],symbol=s.symbol;
  const provenance={kind:"offline-replay-decision",signalId:activeSignal.signalId,signalDate:activeSignal.signalDate,executionDate:dates[day],datasetFingerprint:fingerprint,source:history.source,canTrade:false};
  // Selection membership gates entries only; it is not a ban on lawful exits.
  if(side==='buy'&&!universeObservation(history.universeHistory,symbol,b.date,{at:'open'}).eligible){orders.push({day:dates[day],symbol,side,status:'blocked',reason:'NO_POINT_IN_TIME_MEMBERSHIP',provenance});return false;}
  if(side==='buy'&&(b.isST??s.isST)===true){orders.push({day:dates[day],symbol,side,status:'blocked',reason:'开盘为 ST，禁止新增研究仓位',provenance});return false;}
  if((b.suspended??s.suspended)||(b.tradable??s.tradable)===false||b.volume===0){orders.push({day:dates[day],symbol,side,status:'blocked',reason:'停牌或无成交量',provenance});return false;}
  // An opening fill cannot use the later high/low to infer that the limit unlocked.
  const lock=atLockedLimit(b,prev,s,side);
  if(lock.blocked){orders.push({day:dates[day],symbol,side,status:'blocked',reason:lock.reason,provenance});return false;}
  const price=side==='buy'?Math.min(lock.boundary,b.open*(1+cfg.slippageBps/10000)):Math.max(lock.boundary,b.open*(1-cfg.slippageBps/10000));
  if(side==='buy'&&cfg.feeSchedules){
   qty=maxAffordableQuantity({budget,price,lotSize:100,tradeDate:dates[day],schedules:cfg.feeSchedules});
   if(qty<100){
    orders.push({day:dates[day],symbol,side,status:'blocked',reason:'按当日费用计算后不足一手',provenance});
    return false;
   }
  }
  const capacity=executionCapacity(s,prev,qty,100,cfg);
  if(capacity.shares<qty){orders.push({day:dates[day],symbol,side,status:'blocked',reason:capacity.reason,provenance});return false;}
  const feeEvidence=cfg.feeSchedules?tradingFees({side,quantity:qty,price,tradeDate:dates[day],schedules:cfg.feeSchedules}):null;
  const gross=price*qty,fees=feeEvidence?.total??gross*(cfg.feeBps+(side==='sell'?cfg.sellTaxBps:0))/10000;
  let entryRisk;
  if(side==='buy'&&cfg.riskPolicy){
   const held=[...positions.values()],sectors=Object.create(null),marks=Object.create(null);
   for(const p of held){
    const stock=bySymbol.get(p.symbol),action=corporateAction(stock.bars[day]);
    const prior=stock.bars[day-1].close;
    marks[p.symbol]=p.buyDay===day?p.entry:action?(prior-action.netCashPerShare)/action.shareMultiplier:prior;
   }
   for(const code of [...positions.keys(),symbol])
    sectors[code]=universeObservation(history.universeHistory,code,dates[day-1]).sector;
   entryRisk=evaluateEntryRisk({policy:cfg.riskPolicy,symbol,strategyId:s.strategyId,quantity:qty,price,cash,previousClose,
    positions:held.map(p=>({symbol:p.symbol,quantity:p.qty,strategyId:bySymbol.get(p.symbol).strategyId})),marks,sectors,
    lossStreak:consecutiveLosses(closedTrades.map(t=>({side:'sell',realizedPnl:t.netPnl})))});
   if(!entryRisk.allowed){
    orders.push({day:dates[day],symbol,side,status:'blocked',reason:entryRisk.reasonCodes.join(','),entryRisk,provenance});
    return false;
   }
  }
  if(side==='buy'){
   if(gross+fees>cash+1e-7)return false;
   cash-=gross+fees;cashFlows.push({day:dates[day],symbol,kind:'buy',amount:-(gross+fees),balance:cash});positions.set(symbol,{symbol,qty,buyDay:day,cost:gross+fees,entry:price});
  }else{
   const p=positions.get(symbol);if(!p||p.buyDay>=day)return false;
   if(fees>cash+gross){orders.push({day:dates[day],symbol,side,status:'blocked',reason:'卖出费用超过所得与可用现金',provenance});return false;}
   cash+=gross-fees;const pnl=gross-fees-p.cost;realized+=pnl;closedTrades.push({symbol,netPnl:pnl});cashFlows.push({day:dates[day],symbol,kind:'sell',amount:gross-fees,balance:cash});closed++;if(pnl>0)win++;positions.delete(symbol);
  }
  orders.push({day:dates[day],symbol,side,status:'filled',qty,price:round(price),fees:round(fees),amount:round(gross),reason,provenance,
   ...(entryRisk?{entryRisk}:{}),...(feeEvidence?{feeEvidence}:{})});return true;
 };
 for(let day=cfg.startDay;day<dataset.barsPerStock;day++){
  // Only yesterday's close can generate today's orders.
  const previous=day-1,ts=Date.parse((stocks[0].bars[previous].date||history.asOf)+'T15:00:00+08:00');
  // Missing candidate evidence is not a sell signal. Held marks are required
  // by valuation, risk and sizing; without a known version no equity is valid.
  if([...positions.keys()].some(symbol=>!rawAvailability.get(symbol).slice(0,previous+1).every(at=>at<=ts)))
   throw Error('持仓历史报价当时不可知，无法继续估值或风险回放');
  for(const symbol of positions.keys()){
   const membership=universeObservation(history.universeHistory,symbol,stocks[0].bars[previous].date);
   if(['NO_POINT_IN_TIME_MEMBERSHIP','SECURITY_MASTER_NOT_AVAILABLE','MISSING_POINT_IN_TIME_SECURITY_MASTER','AMBIGUOUS_POINT_IN_TIME_MEMBERSHIP'].includes(membership.reason))
    throw Error('持仓历史名册当时不可知，不能据缺失证据生成再平衡退出');
  }
  const priorCloseEquity=valuation(day-1),priorClosePeak=peak,priorDayEquity=day>cfg.startDay?equity.at(-2)?.equity??cfg.initialCash:cfg.initialCash;
  for(const s of stocks){const action=corporateAction(s.bars[day]),p=positions.get(s.symbol);if(!action||!p)continue;
   const value=entitlement(p.qty,action);p.qty=value.shares;p.entry=(p.entry-action.netCashPerShare)/action.shareMultiplier;p.cost-=value.cash;cash+=value.cash;
   cashFlows.push({day:dates[day],symbol:s.symbol,kind:'corporate-action',amount:value.cash,balance:cash});
  }
  const members=stocks.filter(s=>universeObservation(history.universeHistory,s.symbol,s.bars[previous].date).eligible);
  const snapshot=members.filter(s=>rawAvailability.get(s.symbol).slice(0,previous+1).every(at=>at<=ts)).map(s=>{const b=s.bars[previous],p=s.bars[previous-1];return {...historicalStock(s,previous,history.source,ts),price:b.close,volume:b.volume};});
  const scan=scanUniverse({stocks:snapshot,now:ts,maxAgeMs:86400000});
  const picks=scan.items.filter(x=>x.tradable).slice(0,cfg.maxPositions).map(x=>x.symbol);
  const signalPayload={signalDate:dates[previous],executionDate:dates[day],picks,eligible:scan.eligible,inputQuality:{providedStocks:stocks.length,pointInTimeEligible:members.length,rawWindowUnavailable:members.length-snapshot.length,scannedStocks:snapshot.length},source:history.source,datasetFingerprint:fingerprint,decisionMode:'offline-next-day-replay'};
  activeSignal={...signalPayload,signalId:sha256(signalPayload)};
  signals.push({...activeSignal,canTrade:false});
  for(const s of stocks){const p=positions.get(s.symbol);if(!p)continue;
   const priorEntry=p.entry*(s.bars[day].corporateAction?.shareMultiplier??1)+(s.bars[day].corporateAction?.netCashPerShare??0);
   const breached=s.bars[previous].close<=priorEntry*(1-cfg.stopLossPct);
   if(breached||!picks.includes(s.symbol))fill(s,'sell',day,p.qty,breached?'stop-loss':'rebalance');
  }
  // Risk limits use the prior close only; today's close must never determine today's orders.
  const previousClose={priorEquity:priorCloseEquity,priorPeak:priorClosePeak,previousEquity:priorDayEquity};
  const risk=evaluatePreviousCloseRisk({...cfg,...previousClose});
  const pauseReasons=risk.reasons;
  if(risk.paused){riskPauseDays++;orders.push({day:dates[day],side:'buy',status:'risk-paused',reason:pauseReasons.join('；'),drawdownPct:round(risk.drawdownPct),dailyLossPct:round(risk.dailyLossPct)});}
  for(const symbol of (pauseReasons.length?[]:picks)){if(positions.size>=cfg.maxPositions)break;if(positions.has(symbol))continue;
   const s=bySymbol.get(symbol),b=s.bars[day];
   const budget=Math.min(cash,priorCloseEquity*Math.min(cfg.allocationPct,(cfg.maxPositionPct??100)/100));
   const unit=b.open*(1+cfg.slippageBps/10000)*(1+cfg.feeBps/10000);
   const qty=cfg.feeSchedules?null:Math.floor(budget/unit/100)*100;
   if(cfg.feeSchedules||qty>=100)fill(s,'buy',day,qty,'previous-close-ranking',previousClose,budget);
  }
  const markAt=Date.parse((stocks[0].bars[day].date||history.asOf)+'T15:00:00+08:00');
  if([...positions.keys()].some(symbol=>rawAvailability.get(symbol)[day]>markAt))
   throw Error('持仓历史报价当时不可知，无法生成收盘权益');
  const value=valuation(day);peak=Math.max(peak,value);
  equity.push({date:dates[day],cash:round(cash),positions:positions.size,equity:round(value),drawdownPct:round((peak-value)/peak*100)});
 }
 const last=equity.at(-1);const maxDrawdownPct=Math.max(0,...equity.map(x=>x.drawdownPct));
 const report={schemaVersion:1,mode:'offline-paper-replay',source:history.source,verifiedLive:false,canTrade:false,dataset,fingerprint,
  cashFlows,statistics:performanceStatistics(equity,{initialCash:cfg.initialCash,trades:closedTrades}),config:cfg,metrics:{initialCash:cfg.initialCash,finalEquity:last.equity,returnPct:round((last.equity/cfg.initialCash-1)*100),maxDrawdownPct,closedTrades:closed,winRatePct:closed?round(win/closed*100):null,realizedPnl:round(realized),blockedOrders:orders.filter(x=>x.status==='blocked').length,riskPauseDays,openPositions:positions.size},
  positions:[...positions.values()],orders,equity,signals,provenance:{kind:"offline-replay-only",datasetFingerprint:fingerprint,ordersWithSignalReference:orders.filter(o=>o.provenance?.signalId).length,canTrade:false},
  warnings:['使用历史日线的下一交易日开盘价进行纸面撮合，不代表真实可成交','不包含盘口排队、部分成交、退市及公司行为完整对账','仅供离线研究，不构成自动交易授权']};
 report.provenanceAudit=auditPaperReplayProvenance(report);
 const trades=orders.filter(o=>o.status==='filled').map((o,index)=>({t:(()=>{const parsed=Date.parse(`${o.day}T00:00:00Z`);return Number.isSafeInteger(parsed)?parsed:index;})(),tradeId:`${fingerprint.slice(0,12)}-${index+1}`,side:o.side==='buy'?'BUY':'SELL',code:o.symbol,shares:o.qty,amount:o.amount,fee:o.fees}));
 const accountPositions=Object.fromEntries(positions.entries().map(([symbol,p])=>[symbol,{shares:p.qty,basis:round(p.cost)}]));
 report.accountReconciliation=cashFlows.some(f=>f.kind==="corporate-action")?{ok:false,status:"unsupported-corporate-actions",errors:["成交对账不包含公司行为，请使用现金流审计"]}:reconcilePaperAccount({initialCash:cfg.initialCash,trades,account:{cash:last.cash,realized:round(realized),positions:accountPositions}});
 report.accountReconciliation.mode='offline-paper-replay-read-only';report.accountReconciliation.canTrade=false;
 return report;
}
const {bind:bindRun}=require('../strategy/strategy-run');
module.exports={replayPaperAccount:bindRun(replayPaperAccount),auditPaperReplayProvenance};
