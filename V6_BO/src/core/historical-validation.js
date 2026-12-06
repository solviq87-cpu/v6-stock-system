'use strict';
const {ledgerBacktest}=require('../strategy/research-v2-position-ledger-backtest');
const {holdoutBacktest}=require('../strategy/holdout-backtest');
const {validateUniverseHistory,historicalUniverseCoverage}=require('./historical-universe');
const {corporateAction}=require('./corporate-actions');
const {institutionalReview}=require('./fayo-institutional-review');
const {validateSettlementTable}=require('./corporate-settlements');
const {assertUnadjustedExecutionPriceBasis}=require('./historical-execution-price-basis');
const finite=n=>typeof n==='number'&&Number.isFinite(n);
function validCalendarDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const t=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value;
}
// This gate is for admission/comparison of provider evidence, not structural
// inspection of quarantined bytes. An explicit negative declaration cannot
// be erased by an identical second feed or an imported parent envelope.
function assertAdmissibleHistoricalEvidence(data){
 const check=(row,where)=>{
  const flags=['sourceConflict','quoteSourceConflict','conflict','retracted','withdrawn','revoked','invalidated','superseded','expired','synthetic','simulated','fixture','mock','testSample','readOnlyBackup'];
  const clocks=['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt','quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'];
  const statuses=['evidenceStatus','quoteStatus','feedStatus'];
  if(flags.some(k=>Object.hasOwn(row,k)&&row[k]!==false)||
     clocks.some(k=>row[k]!=null)||
     statuses.some(k=>typeof row[k]==='string'&&/^(?:conflict(?:ing)?|retracted|withdrawn|revoked|invalidated|superseded|expired|simulat(?:ed|ion)|synthetic|mock|fixture)$/i.test(row[k].trim()))||
     ['complete','closed','isClosed','final'].some(k=>Object.hasOwn(row,k)&&row[k]!==true))
   throw Error('历史行情冲突、失效或未闭合证据: '+where);
 };
 check(data,'dataset');
 for(const stock of data.stocks){
  const symbol=String(stock.code||stock.symbol);
  check(stock,symbol);
  for(const bar of stock.bars)check(bar,symbol+'/'+bar.date);
 }
}
function validateDataset(data){
 validateUniverseHistory(data?.universeHistory);validateSettlementTable(data?.settlements);
 if(data?.settlements?.some(e=>e.effectiveDate>data.asOf))throw Error('权益结算超过数据截至日期');
 if(!data||typeof data!=='object'||!data.source||!validCalendarDate(data.asOf)||!Array.isArray(data.stocks)||!data.stocks.length)throw Error('需要来源、截至日期和非空股票历史');
 if(data.stocks.length>500)throw Error('离线股票池超过500只');
 const ids=new Set();let length=null;let dates=null;let dateMode=null;
 for(const stock of data.stocks){
  const symbol=stock.symbol===undefined?null:String(stock.symbol);const code=stock.code===undefined?null:String(stock.code);
  const id=symbol||code||'';if(!/^\d{6}$/.test(id)||ids.has(id))throw Error('股票代码无效或重复: '+id);
  if(symbol!==null&&code!==null&&symbol!==code)throw Error('股票 symbol 与 code 不一致: '+id);ids.add(id);
  if(!Array.isArray(stock.bars)||stock.bars.length<32||stock.bars.length>10000)throw Error('历史长度不足或超过限制: '+id);
  if(length===null)length=stock.bars.length;
  if(length!==stock.bars.length)throw Error('各股票历史交易日未对齐');
  for(let i=0;i<stock.bars.length;i++){
   const b=stock.bars[i];if(!b||![b.open,b.high,b.low,b.close,b.volume].every(finite)||b.open<=0||b.close<=0||b.high<Math.max(b.open,b.close,b.low)||b.low<=0||b.low>Math.min(b.open,b.close)||b.volume<0||!Number.isSafeInteger(b.volume)||(b.amount!==undefined&&(!finite(b.amount)||b.amount<0)))throw Error(`${id} 第${i}条OHLCV无效`);
   if(b.priceBasis&&b.priceBasis!=='unadjusted')throw Error('成交账本要求未复权价格');
   corporateAction(b);
   if(b.date!==undefined){if(!validCalendarDate(b.date))throw Error('日期无效');if(i>0&&b.date<=stock.bars[i-1].date)throw Error('日期非递增');}
  }
  const ds=stock.bars.map(b=>b.date);
  if(data.source==='imported'&&!ds.every(Boolean))throw Error('导入行情每条K线必须有交易日期');
  if(ds.some(Boolean)&&!ds.every(Boolean))throw Error('禁止混用带日期和无日期行情');
  const mode=ds.every(Boolean)?'dated':'undated';
  if(dateMode!==null&&mode!==dateMode)throw Error('不同股票禁止混用带日期和无日期行情');
  dateMode=mode;
  if(mode==='dated'){if(dates===null)dates=ds;else if(ds.some((d,i)=>d!==dates[i]))throw Error('交易日期不一致');}
 }
 if(data.settlements?.some(e=>!ids.has(e.symbol)))throw Error('权益结算股票不在输入历史股票池');
 if(data.universeHistory?.some(e=>!ids.has(e.symbol)))throw Error('股票池时点记录包含缺少行情的股票');
 if(dates&&dates.at(-1)>data.asOf)throw Error('历史行情包含超过截至日期的未来K线');
 // An account may receive a lawful retrospective correction later. A
 // historical backtest must not replay that correction as if it was known at
 // the old effective-date open, or silently ignore an off-calendar event.
 // Keep this gate local to research datasets: never rewrite live account history.
 for(const event of data.settlements||[]){
  const knownAt=Date.parse(event.publishedAt);
  const effectiveOpen=Date.parse(event.effectiveDate+'T09:30:00+08:00');
  if(knownAt>effectiveOpen)
   throw Error('历史公司行为结算在生效日开盘时尚未公布，禁止回测前视');
  if(data.source==='imported'&&dates&&!dates.includes(event.effectiveDate))
   throw Error('历史公司行为结算生效日缺少导入交易日K，禁止静默遗漏');
 }
 if(!['fixture','simulated','imported'].includes(data.source)&&!data.provider&&!data.datasetId)throw Error('外部数据需要provider或datasetId以便追溯');
 return {stocks:data.stocks.length,barsPerStock:length,firstDate:dates?.[0]||null,lastDate:dates?.at(-1)||null,source:data.source,asOf:data.asOf,
  historicalCoverage:historicalUniverseCoverage(data),verifiedExternal:false};
}
function validateBacktestConfig(history,barCount){
 if(history.institutionalReview!==undefined&&typeof history.institutionalReview!=='boolean')throw Error('制度断点复核开关必须为布尔值');
 const integer=(name,min,max)=>{const value=history[name];if(value!==undefined&&(!Number.isSafeInteger(value)||value<min||value>max))throw Error(name+' 参数无效');};
 const numeric=(name,min,max,allowNull=false)=>{const value=history[name];if(value===undefined||(allowNull&&value===null))return;if(!finite(value)||value<min||value>max)throw Error(name+' 参数无效');};
 for(const key of ['maxDrawdownPausePct','maxDailyLossPausePct','maxParticipationPct'])numeric(key,0.000001,100,true);
 numeric('minPriorTurnover',0,1e18,true);
 integer('start',27,barCount-2);integer('end',28,barCount-1);
 integer('topN',1,500);integer('holdDays',1,barCount);integer('splitDay',0,barCount-1);
 numeric('feeBps',0,10000);numeric('slippageBps',0,10000);numeric('sellTaxBps',0,10000);
 numeric('initialCash',0.01,1e15);numeric('maxPositionPct',0.01,100);
 numeric('stopLossPct',0,100,true);numeric('drawdownAlertPct',0,100,true);
 const start=history.start??27,end=history.end??barCount-1;
 if(start>=end)throw Error('回测起止区间无效');
 if(history.splitDay!==undefined&&(history.splitDay<start+2||history.splitDay>=end))throw Error('样本内外各需至少两个交易日');
}
function runValidatedBacktest(history){
 const dataset=validateDataset(history);
 assertUnadjustedExecutionPriceBasis(history);
 validateBacktestConfig(history,dataset.barsPerStock);
 require('./trading-fees').validateFeeSchedules(history.feeSchedules);require('./common-entry-risk').validateEntryPolicy(history.riskPolicy);
 const options={stocks:history.stocks,source:history.source,start:history.start??27,
  feeBps:history.feeBps??8,slippageBps:history.slippageBps??10,
  sellTaxBps:history.sellTaxBps??5,topN:history.topN??3,
  holdDays:history.holdDays??1,initialCash:history.initialCash??100000,
  stopLossPct:history.stopLossPct??null,maxPositionPct:history.maxPositionPct??100,
  drawdownAlertPct:history.drawdownAlertPct??null,
  settlements:history.settlements,universeHistory:history.universeHistory,feeSchedules:history.feeSchedules??null,riskPolicy:history.riskPolicy??null,
  maxDrawdownPausePct:history.maxDrawdownPausePct??null,maxDailyLossPausePct:history.maxDailyLossPausePct??null,
  maxParticipationPct:history.maxParticipationPct??null,minPriorTurnover:history.minPriorTurnover??null,
  ...(history.end===undefined?{}:{end:history.end})};
 const result=ledgerBacktest(options);
 const institutions=institutionalReview(history,{coverage:dataset.historicalCoverage,options,result,replay:ledgerBacktest});
 let holdout={status:'not-tested',reason:'未预先指定样本外分割点'};
 if(Number.isInteger(history.splitDay)){
  const split=holdoutBacktest({...options,splitDay:history.splitDay});
  holdout={status:'evaluated',splitDay:history.splitDay,method:split.method,
   inSample:split.inSample.metrics,outOfSample:split.outOfSample.metrics};
 }
 return {status:result.metrics.closedTrades?'research-only':'insufficient',dataset,
  metrics:result.metrics,statistics:result.statistics,cashFlows:result.cashFlows,signalExecution:result.signalExecution,holdout,institutionalReview:institutions,assumptions:result.assumptions,warnings:result.warnings,
  trades:result.trades,orders:result.orders,equity:result.equity,openPositions:result.openPositions,
  releaseEligible:false,reason:'研究回测不构成实盘放行；需要真实来源校验、模拟盘和人工风控验收'};
}
module.exports={validateDataset,assertAdmissibleHistoricalEvidence,validateBacktestConfig,runValidatedBacktest};
