'use strict';
const {isDeepStrictEqual}=require('node:util');
/** Four INDEPENDENT research portfolios, built exclusively from dated native strategy
 * pass/fail/unknown signals. Signal at close t may fill no earlier than open t+1.
 * Paper estimates: no broker connection, no claimed live liquidity or fill guarantee. */
const {tradingFees,validateFeeSchedules,maxAffordableQuantity}=require('./trading-fees');
const {validateEntryPolicy,evaluateEntryRisk,consecutiveLosses}=require('./common-entry-risk');
const {validateUniverseHistory,universeObservation}=require('./historical-universe');
const {validateDataset}=require('./historical-validation');
const {validateExecutionRisk,executionCapacity,bindReplayControls}=require('./execution-risk');
const {evaluatePreviousCloseRisk}=require('./portfolio-risk-gate');
const {assertUnadjustedExecutionPriceBasis}=require('./historical-execution-price-basis');
const {SYSTEMS}=require('./independent-strategy-attribution');
const {atLockedLimit,historicalLimitEvidence,researchMarket,limitPct:historicalLimitPct}=require('../strategy/historical-session');
const EXECUTION_MODEL_VERSION='native-paper-prior-liquidity-dated-limits-v4';
const {applyResearchSettlements,validateSettlementTable}=require('./corporate-settlements');
const inputDigest=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const validVersion=v=>typeof v==='string'&&v.length>0&&v.length<=256&&v.trim()===v&&!/[\x00-\x1f\x7f]/.test(v);
const r=n=>Math.round((n+Number.EPSILON)*1e4)/1e4;
function checkConfig(config={}){
 if(!config||typeof config!=='object'||Array.isArray(config))throw Error('独立模拟盘配置无效');
 const c={initialCash:100000,maxPositions:3,allocationPct:0.25,feeBps:8,slippageBps:10,sellTaxBps:5,lotSize:100,minCommission:5,stopLossPct:0.08,maxDrawdownPct:20,startDay:31,...config};
 if(!finite(c.initialCash)||c.initialCash<=0||c.initialCash>1e15||!Number.isSafeInteger(c.maxPositions)||c.maxPositions<1||c.maxPositions>30||!finite(c.allocationPct)||c.allocationPct<=0||c.allocationPct>1||!Number.isSafeInteger(c.lotSize)||c.lotSize<1||c.lotSize>10000||!finite(c.minCommission)||c.minCommission<0||c.minCommission>100||!Number.isSafeInteger(c.startDay)||c.startDay<1||!finite(c.stopLossPct)||c.stopLossPct<0||c.stopLossPct>=1||!finite(c.maxDrawdownPct)||c.maxDrawdownPct<=0||c.maxDrawdownPct>100||![c.feeBps,c.slippageBps,c.sellTaxBps].every(x=>finite(x)&&x>=0&&x<=1000))throw Error('独立模拟盘参数超出安全范围');
 validateExecutionRisk(c);
 return c;
}
function limitPct(stock){
 if(finite(stock.tradingLimitPct)&&stock.tradingLimitPct>0&&stock.tradingLimitPct<=1)return stock.tradingLimitPct;
 if(stock.isST)return .05;
 return ['star','chinext'].includes(String(stock.market||'').toLowerCase())?.20:.10;
}
function dailyTradingState(stock,day){
 const bar=stock.bars[day];
 return Object.fromEntries(['isST','suspended','tradable'].map(k=>[k,bar[k]===undefined?stock[k]:bar[k]]));
}
function executionCheck(stock,day,side,dataset){
 const now=stock.bars[day],prev=stock.bars[day-1],state=dailyTradingState(stock,day);
 if(Object.values(state).some(value=>value!==undefined&&typeof value!=='boolean'))return {blocked:true,reason:'历史交易状态明确未知或无效，拒绝成交'};
 if(state.tradable===false||state.suspended===true||now.volume<=0)return {blocked:true,reason:'停牌、无成交量或明确不可交易'};
 const dated=now.date!==undefined||prev?.date!==undefined;
 const market=typeof stock.market==='string'?stock.market.toLowerCase():(dated?researchMarket(stock):stock.market);
 const mathematical=['fixture','simulated'].includes(dataset?.source);
 const declared=['upperLimit','lowerLimit','limitPct','noPriceLimit','ipoNoLimit','noLimit','tradingLimitPct',
  'market','board','securityType','isST','priceBasis','priceAdjustment','statusKnownAt','limitKnownAt','corporateActionKnownAt']
  .some(k=>now[k]!==undefined||stock[k]!==undefined||dataset?.[k]!==undefined);
 // A supplied closing identity or receipt must survive the same checks
 // even on an otherwise anonymous, simulated price path.
 const declaredReference=['code','symbol','knownAt'].some(key=>prev?.[key]!==undefined);
 if(declared||(dated&&(!mathematical||declaredReference))){
  const ruleStock={...stock,...state,market};
  // Preserve the legacy stock-level fractional override, while the shared
  // historical contract takes percentages and respects explicit daily unknowns.
  if(ruleStock.limitPct===undefined&&stock.tradingLimitPct!==undefined)ruleStock.limitPct=finite(stock.tradingLimitPct)&&stock.tradingLimitPct>0&&stock.tradingLimitPct<=1?stock.tradingLimitPct*100:null;
  return atLockedLimit(now,prev,ruleStock,side,dataset);
 }
 // Legacy mathematical inputs without a declared market, state or price
 // basis keep their percentage approximation (including sub-tick stress).
 // If dated, use the same board rate and never rely on a later unlock.
 if(day>0&&(dated||now.high===now.low)){
  const ratio=now.open/prev.close-1,limit=dated?historicalLimitPct({...stock,market},now.date,now)/100:limitPct({...stock,...state});
  if(!limit)return {blocked:true,reason:'历史涨跌停制度未知'};
  if(side==='buy'&&ratio>=limit-.002)return {blocked:true,reason:dated?'开盘近涨停无法保证买入':'一字涨停无法保证买入'};
  if(side==='sell'&&ratio<=-limit+.002)return {blocked:true,reason:dated?'开盘近跌停无法保证卖出':'一字跌停无法保证卖出'};
 }
 return {blocked:false,boundary:null};
}
function executionBlock(stock,day,side,dataset){const result=executionCheck(stock,day,side,dataset);return result.blocked?result.reason:null;}
// Use the exact recorded equity series for both the original metric and its
// comparison integrity check; do not reconstruct unrounded executions.
function recordedSharpeEstimate(equity){
 const returns=equity.slice(1).map((e,i)=>e.equity/equity[i].equity-1);
 const mean=returns.length?returns.reduce((a,b)=>a+b,0)/returns.length:0;
 const variance=returns.length>1?returns.reduce((a,b)=>a+(b-mean)**2,0)/(returns.length-1):0;
 return returns.length>1&&variance>0?r(mean/Math.sqrt(variance)*Math.sqrt(252)):null;
}
function recordedWinRateMatches(rate,count,definiteWins,roundedZeroExits){
 if(count===0)return rate===null;
 if(!finite(rate)||rate<0||rate>100)return false;
 // Ordinary fills store four-decimal P&L, so rounded zero may conceal
 // either sign. Provider settlements retain the exact P&L used by the producer.
 const possibleWins=Math.min(definiteWins+roundedZeroExits,Math.max(definiteWins,Math.round(rate/100*count)));
 return rate===r(possibleWins/count*100);
}
function replayStrategyPortfolios(history,signals,{config={}}={}){
 const ds=validateDataset(history),cfg=checkConfig(bindReplayControls(history,config));assertUnadjustedExecutionPriceBasis(history);
 for(const stock of history.stocks){assertUnadjustedExecutionPriceBasis(stock);for(const bar of stock.bars)assertUnadjustedExecutionPriceBasis(bar);}validateFeeSchedules(cfg.feeSchedules);validateEntryPolicy(cfg.riskPolicy);const settlementsBySystem=cfg.settlementsBySystem??history.strategySettlements??{};if(history.settlements?.length&&!SYSTEMS.every(k=>Array.isArray(settlementsBySystem[k])))throw Error('独立策略账户需要各自的权益结算凭据（无权益时显式空数组）');for(const [system,rows] of Object.entries(settlementsBySystem)){if(!SYSTEMS.includes(system))throw Error('未知权益策略账户');validateSettlementTable(rows);}const universeHistory=cfg.universeHistory??history.universeHistory;validateUniverseHistory(universeHistory);
 if(cfg.startDay>=ds.barsPerStock)throw Error('模拟起点超过行情日期');
 if(!Array.isArray(signals)||signals.length>ds.stocks*ds.barsPerStock*SYSTEMS.length)throw Error('独立模拟盘策略证据数量无效');
 const dates=history.stocks[0].bars.map(b=>b.date);
 if(dates.some(x=>!x))throw Error('独立模拟盘需要完整交易日期');
 const stocks=new Map(history.stocks.map(s=>[String(s.symbol||s.code),s]));
 const index=new Map(dates.map((d,i)=>[d,i]));
 const daily=Object.fromEntries(SYSTEMS.map(s=>[s,new Map()]));const seen=new Set();
 for(const sig of signals){
  if(!sig||!SYSTEMS.includes(sig.system)||!stocks.has(sig.symbol)||!index.has(sig.date)||!['pass','fail','unknown'].includes(sig.verdict)||typeof sig.provenance!=='string'||!sig.provenance.trim()||!validVersion(sig.evaluatorVersion)||sig.observedThrough!==sig.date)throw Error('独立模拟盘信号来源、日期或策略无效');
  const key=`${sig.system}/${sig.symbol}/${sig.date}`;if(seen.has(key))throw Error('独立模拟盘重复信号: '+key);seen.add(key);
  const idx=index.get(sig.date);if(!daily[sig.system].has(idx))daily[sig.system].set(idx,[]);
  if(sig.verdict==='pass')daily[sig.system].get(idx).push({symbol:sig.symbol,signalDate:sig.date,evaluatorVersion:sig.evaluatorVersion,provenance:sig.provenance});
 }
 const reports={};
 for(const system of SYSTEMS){
  const settlements=settlementsBySystem[system]||[];
  let cash=cfg.initialCash,peak=cash,halted=false,closed=0,wins=0,realized=0,signalsPassed=0;
  const positions=new Map(),orders=[],equity=[],fills=[];
  let previousCloseEquity=cfg.initialCash,unattributedFills=0;
  const versionStats=new Map();
  function versionOf(ref){
   if(!ref)return null;
   const v=ref.evaluatorVersion;
   if(!versionStats.has(v))versionStats.set(v,{evaluatorVersion:v,passSignalsConsidered:0,buys:0,closedTrades:0,wins:0,realizedPnl:0});
   return versionStats.get(v);
  }
  function attributeExit(ref,pnl){
   const v=versionOf(ref);
   if(!v){unattributedFills++;return;}
   v.closedTrades++;if(pnl>0)v.wins++;v.realizedPnl+=pnl;
  }
  const evaluate=day=>cash+[...positions.values()].reduce((sum,p)=>sum+p.qty*stocks.get(p.symbol).bars[day].close,0);
  const block=(day,symbol,side,reason,entryRisk)=>orders.push({date:dates[day],symbol,side,status:'blocked',reason,...(entryRisk?{entryRisk}:{})});
  for(let day=cfg.startDay;day<dates.length;day++){
   // Use the stored previous close before today's settlements and opening
   // executions change cash or holdings. Current cash still limits purchases.
   const prevEquity=previousCloseEquity;
   const settlementRefs=new Map([...positions].map(([symbol,p])=>[symbol,p.signalRef]));
   const applied=applyResearchSettlements({cash,positions,events:settlements||[],day,date:dates[day],quantityKey:'qty',basisKey:'cost'});cash=applied.cash;
   for(const t of applied.realizations){realized+=t.netPnl;closed++;if(t.netPnl>0)wins++;
    const signalRef=settlementRefs.get(t.symbol)??null;
    attributeExit(signalRef,t.netPnl);fills.push({...t,date:dates[day],side:'sell',executionCertified:false,pnl:t.netPnl,signalRef});}
   orders.push(...applied.flows.map(f=>({...f,date:dates[day],status:'corporate-settlement'})));
   const signalDay=day-1,selected=(daily[system].get(signalDay)||[]).slice().sort((a,b)=>a.symbol.localeCompare(b.symbol));
   signalsPassed+=selected.length;
   for(const ref of selected)versionOf(ref).passSignalsConsidered++;
   // Exit on next trading day after entry; stop-loss is observable only as of previous close.
   for(const [symbol,p] of [...positions]){
    if(day<=p.buyDay)continue;
    const s=stocks.get(symbol);const b=s.bars[day];const reason=cfg.stopLossPct>0&&s.bars[day-1].close<=p.entry*(1-cfg.stopLossPct)?'stop-loss-from-previous-close':'one-session-hold';
    const opening=executionCheck(s,day,'sell',history);if(opening.blocked){block(day,symbol,'sell',opening.reason);continue;}
    const capacity=executionCapacity(s,s.bars[day-1],p.qty,cfg.lotSize,cfg);
    if(!capacity.shares){block(day,symbol,'sell',capacity.reason);continue;}
    const requestedQty=p.qty,sold=capacity.shares,basis=p.cost*sold/p.qty;
    const estimatedPrice=b.open*(1-cfg.slippageBps/10000),price=finite(opening.boundary)?Math.max(opening.boundary,estimatedPrice):estimatedPrice,gross=price*sold,feeEvidence=cfg.feeSchedules?tradingFees({side:'sell',quantity:sold,price,tradeDate:dates[day],schedules:cfg.feeSchedules}):null,fee=feeEvidence?feeEvidence.total:Math.max(cfg.minCommission,gross*cfg.feeBps/10000)+gross*cfg.sellTaxBps/10000;
    if(fee>cash+gross){block(day,symbol,'sell','成交费用超过所得及可用现金，拒绝透支');continue;}
    cash+=gross-fee;const pnl=gross-fee-basis;realized+=pnl;closed++;if(pnl>0)wins++;
    attributeExit(p.signalRef,pnl);
    if(sold===p.qty)positions.delete(symbol);
    else{p.qty-=sold;p.cost-=basis;}
    const entry={date:dates[day],symbol,side:'sell',qty:sold,...historicalLimitEvidence(opening),executionCertified:false,requestedQty,liquidityReason:capacity.reason,price:r(price),fees:r(fee),feeEvidence,reason,pnl:r(pnl),signalRef:p.signalRef??null};
    fills.push(entry);orders.push({...entry,status:'filled'});
   }
   // Circuit breaker is based on last available close and cannot peek at today's close.
   peak=Math.max(peak,prevEquity);
   if((peak-prevEquity)/peak*100>=cfg.maxDrawdownPct)halted=true;
   const previousClose={priorEquity:prevEquity,priorPeak:peak,previousEquity:equity.at(-2)?.equity??cfg.initialCash};
   const pause=cfg.maxDailyLossPausePct!=null||cfg.maxDrawdownPausePct!=null?
    evaluatePreviousCloseRisk({...cfg,...previousClose}):null;
   if(halted||pause?.paused){for(const {symbol} of selected)block(day,symbol,'buy',halted?'账户回撤熔断，禁止新增仓位':pause.reasons.join('；'));}
   else for(const signalRef of selected){
    const {symbol}=signalRef;
    if(positions.has(symbol)||positions.size>=cfg.maxPositions)continue;
    if(!universeObservation(universeHistory,symbol,dates[signalDay]).eligible||!universeObservation(universeHistory,symbol,dates[day],{at:'open'}).eligible){block(day,symbol,'buy','NO_POINT_IN_TIME_MEMBERSHIP');continue;}
    const s=stocks.get(symbol),stStates=[dailyTradingState(s,signalDay).isST,dailyTradingState(s,day).isST];
    if(stStates.some(value=>value!==undefined&&typeof value!=='boolean')){block(day,symbol,'buy','历史ST状态明确未知或无效');continue;}
    if(stStates.includes(true)){block(day,symbol,'buy','历史ST风险门禁');continue;}
    const opening=executionCheck(s,day,'buy',history);if(opening.blocked){block(day,symbol,'buy',opening.reason);continue;}
    const estimatedPrice=s.bars[day].open*(1+cfg.slippageBps/10000),price=finite(opening.boundary)?Math.min(opening.boundary,estimatedPrice):estimatedPrice,unit=price*(1+cfg.feeBps/10000);
    const budget=Math.min(cash,prevEquity*Math.min(cfg.allocationPct,(cfg.maxPositionPct??100)/100));let qty=cfg.feeSchedules?maxAffordableQuantity({budget,price,lotSize:cfg.lotSize,tradeDate:dates[day],schedules:cfg.feeSchedules}):Math.floor(budget/unit/cfg.lotSize)*cfg.lotSize;
    while(!cfg.feeSchedules&&qty>=cfg.lotSize){const gross=price*qty,fee=Math.max(cfg.minCommission,gross*cfg.feeBps/10000);if(gross+fee<=budget+1e-7)break;qty-=cfg.lotSize;}
    if(qty<cfg.lotSize){block(day,symbol,'buy','含最低佣金后可用资金不足以购买一手');continue;}
    const requestedQty=qty,capacity=executionCapacity(s,s.bars[signalDay],qty,cfg.lotSize,cfg);
    qty=capacity.shares;
    if(qty<cfg.lotSize){block(day,symbol,'buy',capacity.reason);continue;}
    const riskInput={policy:cfg.riskPolicy,symbol,strategyId:system,quantity:qty,price,cash,positions:[...positions.values()].map(p=>({symbol:p.symbol,quantity:p.qty,strategyId:system})),marks:Object.fromEntries([...stocks].map(([c,s])=>[c,s.bars[signalDay].close])),sectors:Object.fromEntries([...stocks.keys()].map(c=>[c,universeObservation(universeHistory,c,dates[signalDay]).sector])),lossStreak:consecutiveLosses(fills.filter(f=>f.side==='sell').map(f=>({side:'sell',realizedPnl:f.pnl}))),previousClose};
    const entryRisk=evaluateEntryRisk(riskInput);if(!entryRisk.allowed){block(day,symbol,'buy',entryRisk.reasonCodes.join(','),entryRisk);continue;}
    const cost=price*qty,feeEvidence=cfg.feeSchedules?tradingFees({side:'buy',quantity:qty,price,tradeDate:dates[day],schedules:cfg.feeSchedules}):null,fee=feeEvidence?feeEvidence.total:Math.max(cfg.minCommission,cost*cfg.feeBps/10000);
    cash-=cost+fee;positions.set(symbol,{symbol,qty,buyDay:day,buyDate:dates[day],entry:r(price),cost:cost+fee,signalRef:{...signalRef}});
    versionOf(signalRef).buys++;
    const fill={date:dates[day],signalDate:dates[signalDay],symbol,side:'buy',qty,...historicalLimitEvidence(opening),executionCertified:false,requestedQty,liquidityReason:capacity.reason,price:r(price),fees:r(fee),feeEvidence,entryRisk,reason:'previous-session-native-pass',signalRef:{...signalRef}};
    fills.push(fill);orders.push({...fill,status:'filled'});
   }
   const value=evaluate(day);previousCloseEquity=value;peak=Math.max(peak,value);
   const drawdownPct=peak>0?(peak-value)/peak*100:0;
   if(drawdownPct>=cfg.maxDrawdownPct)halted=true;
   equity.push({date:dates[day],cash:r(cash),equity:r(value),positions:positions.size,drawdownPct:r(drawdownPct)});
  }
  const final=equity.at(-1);
  // Capital is isolated by system, not evaluator version. Do not present a
  // mixed-version account's equity or drawdown as independently funded P&L.
  const versions=[...versionStats.values()].sort((a,b)=>a.evaluatorVersion.localeCompare(b.evaluatorVersion)).map(v=>({...v,
   realizedPnl:r(v.realizedPnl),winRatePct:v.closedTrades?r(v.wins/v.closedTrades*100):null}));
  reports[system]={versionAttribution:{scope:'entry-signal-version-within-system-account',separateCapitalByVersion:false,
   status:unattributedFills?'incomplete':!versions.length?'not-evaluated':versions.length===1?'single-version':'mixed-version',
   unattributedFills,versions},status:signalsPassed?'research-paper-estimate':'no-passing-signals',canTrade:false,verifiedLive:false,
   metrics:{initialCash:cfg.initialCash,finalEquity:final.equity,returnPct:r((final.equity/cfg.initialCash-1)*100),
    maxDrawdownPct:r(Math.max(0,...equity.map(e=>e.drawdownPct))),closedTrades:closed,winRatePct:closed?r(wins/closed*100):null,
    realizedPnl:r(realized),blockedOrders:orders.filter(o=>o.status==='blocked').length,openPositions:positions.size,
    sharpeEstimate:recordedSharpeEstimate(equity),halted,
    passSignalsConsidered:signalsPassed},
   equity,orders,positions:[...positions.values()],fills};
 }
 return {schemaVersion:1,mode:'four-independent-native-evidence-paper-portfolios',canTrade:false,verifiedLive:false,
  executionModelVersion:EXECUTION_MODEL_VERSION,
  inputFingerprints:{dataset:inputDigest(history),signals:inputDigest(signals),config:inputDigest(cfg)},
  config:cfg,source:history.source,asOf:history.asOf,systems:reports,
  limitations:['流动性约束为显式配置的逐委托前日参与率近似，不代表当日盘口成交；closedTrades/胜率按卖出成交片段统计','只有 pass 信号触发次日开盘纸面委托；unknown/fail 不伪造交易','独立模拟盘不合并四套策略的评分或资金','不含盘口排队、真实成交、除权除息到账及交易所完整交易日历','一字板、T+1、买入整手、最低佣金、停牌、ST和成本为保守近似，不构成真实可成交证明']};
}
// The interactive comparison accepts only the existing numeric research
// settings. It never accepts a second set of per-system capital or risk rules.
function comparisonConfig(value={},history={}){
 const keys=['initialCash','maxPositions','allocationPct','feeBps','slippageBps','sellTaxBps','lotSize','minCommission','stopLossPct','maxDrawdownPct','startDay','maxParticipationPct','minPriorTurnover'];
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))throw Error('同条件回放配置只接受原研究资金、成本与退出参数');
 return checkConfig(bindReplayControls(history,value));
}
// Reconcile the original recorded summary against its own valuation and
// transaction rows before projecting a comparison. This is a consistency
// check, not a second ledger, reconstructed executions or real-fill evidence.
function assertAccountComparisonEvidence(account,{cfg,valuationDates,stocks,passed}){
 const invalid=()=>{throw Error('独立组合账本与估值、成交或资金汇总证据不一致');};
 const m=account?.metrics,rows=account?.equity,orders=account?.orders,fills=account?.fills,positions=account?.positions;
 if(!m||account.canTrade!==false||account.verifiedLive!==false||!finite(cfg.initialCash)||cfg.initialCash<=0||
  m.initialCash!==cfg.initialCash||!Array.isArray(rows)||rows.length!==valuationDates.length||
  !Array.isArray(orders)||!Array.isArray(fills)||!Array.isArray(positions))invalid();
 const days=new Set(valuationDates),seen=new Set(),final=rows.at(-1);
 for(let i=0;i<rows.length;i++){
  const e=rows[i];
  if(!e||e.date!==valuationDates[i]||![e.cash,e.equity,e.drawdownPct].every(finite)||
   e.cash<0||e.equity<e.cash||e.drawdownPct<0||e.drawdownPct>100||
   !Number.isSafeInteger(e.positions)||e.positions<0)invalid();
 }
 let mark=0;
 for(const p of positions){
  if(!p||!stocks.has(p.symbol)||seen.has(p.symbol)||!Number.isSafeInteger(p.qty)||p.qty<=0||
   !finite(p.cost)||p.cost<0)invalid();
  seen.add(p.symbol);mark+=p.qty*stocks.get(p.symbol).bars.at(-1).close;
 }
 // Valuations are rounded to four decimals by the original recorder.
 // Preserve rounding error only; do not assume recorded rounded fills are
 // exact enough to rebuild the historical ledger or corporate settlements.
 const markedEquity=final.cash+mark;
 const tolerance=.00011+Number.EPSILON*Math.max(1,Math.abs(markedEquity),Math.abs(final.equity))*4*(positions.length+1);
 if(!finite(markedEquity)||Math.abs(markedEquity-final.equity)>tolerance)invalid();
 let sellCount=0,ordinaryFills=0,pnl=0,pnlAbs=0,definiteWins=0,roundedZeroExits=0;
 for(const f of fills){
  if(!f||!['buy','sell'].includes(f.side)||!days.has(f.date)||!stocks.has(f.symbol)||f.executionCertified!==false)invalid();
  if(f.execution==='provider-settlement'){
   if(f.side!=='sell'||!Number.isSafeInteger(f.shares)||f.shares<=0||!finite(f.netPnl)||f.netPnl!==f.pnl)invalid();
  }else{
   if(!Number.isSafeInteger(f.qty)||f.qty<=0||!finite(f.price)||f.price<=0||!finite(f.fees)||f.fees<0)invalid();
   ordinaryFills++;
  }
  if(f.side==='sell'){
   if(!finite(f.pnl))invalid();sellCount++;pnl+=f.pnl;pnlAbs+=Math.abs(f.pnl);
   if(f.pnl>0)definiteWins++;
   else if(f.pnl===0&&f.execution!=='provider-settlement')roundedZeroExits++;
  }
 }
 if(orders.some(o=>!o||!days.has(o.date)||!['filled','blocked','corporate-settlement'].includes(o.status)))invalid();
 const pnlTolerance=.000051*(sellCount+1)+Number.EPSILON*pnlAbs*4*(sellCount+1);
 if(!finite(pnl)||!finite(pnlAbs)||!finite(pnlTolerance)||
  ![m.finalEquity,m.returnPct,m.maxDrawdownPct,m.realizedPnl].every(finite)||
  m.finalEquity!==final.equity||m.returnPct!==r((final.equity/cfg.initialCash-1)*100)||
  m.maxDrawdownPct!==r(Math.max(0,...rows.map(e=>e.drawdownPct)))||
  m.closedTrades!==sellCount||Math.abs(m.realizedPnl-pnl)>pnlTolerance||
  m.openPositions!==positions.length||final.positions!==positions.length||
  m.passSignalsConsidered!==passed||m.blockedOrders!==orders.filter(o=>o.status==='blocked').length||
  ordinaryFills!==orders.filter(o=>o.status==='filled').length||
  !recordedWinRateMatches(m.winRatePct,sellCount,definiteWins,roundedZeroExits)||
  (m.sharpeEstimate!==null&&!finite(m.sharpeEstimate))||m.sharpeEstimate!==recordedSharpeEstimate(rows)||typeof m.halted!=='boolean')invalid();
}
// Ordinary filled orders are copies of the exact original fill receipts.
// Corporate settlement flows are separate records, not ordinary executions.
function recordedOrderReceiptsMatch(account){
 if(!Array.isArray(account?.fills)||!Array.isArray(account.orders))return false;
 const ordinary=account.fills.filter(f=>f?.execution!=='provider-settlement');
 const filled=account.orders.filter(o=>o?.status==='filled');
 return ordinary.length===filled.length&&ordinary.every((f,i)=>{
  const {status,...receipt}=filled[i];
  return isDeepStrictEqual(f,receipt);
 });
}
// Read-only statistics over the already validated original paper receipts.
// Gross notional includes both ordinary buys and sells. It is not annualized
// turnover, real fills, an unrounded ledger reconstruction, or settlement cost.
function recordedExecutionSummary(account,assessed,lineageKnown){
 if(!assessed||!lineageKnown)return null;
 const ordinary=account.fills.filter(f=>f.execution!=='provider-settlement');
 const safeRounded=n=>finite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER?Number(n.toFixed(4)):null;
 const gross=ordinary.reduce((sum,f)=>sum+f.qty*f.price,0);
 const fees=ordinary.reduce((sum,f)=>sum+f.fees,0);
 const marks=account.equity;
 const invested=marks.every(e=>e.equity>0)?Math.max(0,...marks.map(e=>(1-e.cash/e.equity)*100)):null;
 return {schemaVersion:1,basis:'recorded-rounded-ordinary-paper-fills-and-close-valuations',
  status:ordinary.length?'paper-receipts-observed':'no-ordinary-fills',
  ordinaryFillCount:ordinary.length,buyFillCount:ordinary.filter(f=>f.side==='buy').length,
  sellFillCount:ordinary.filter(f=>f.side==='sell').length,
  settlementExitCount:account.fills.length-ordinary.length,
  grossRecordedNotionalCny:safeRounded(gross),recordedOrdinaryFeesCny:safeRounded(fees),
  grossNotionalToInitialCashPct:safeRounded(gross/account.metrics.initialCash*100),
  valuationSessions:marks.length,investedCloseSessions:marks.filter(e=>e.positions>0).length,
  maxMarkedInvestedPct:invested===null?null:safeRounded(invested),
  verifiedLive:false,rankingAuthorized:false,canTrade:false,
  limitations:'普通纸面买卖成交额及记录费用，不含权益结算费用或独立滑点分解；成交额/初始资金不是年化换手；持仓按收盘估值日，不代表日内占用或真实成交。'};
}
// Summarize an ALREADY computed independent replay. No new signals, scoring,
// account ledger, return arithmetic, ranking or promotion logic is created.
function comparisonProtocol(cfg,dates){
 return {...cfg,signalStart:dates[cfg.startDay-1],signalEnd:dates.at(-2),entryStart:dates[cfg.startDay],valuationThrough:dates.at(-1),
  exitPolicy:'next-eligible-session-open-after-entry; T+1/limit/suspension constraints retained'};
}
function describeStrategyComparison(history,native,portfolios){
 const dataset=validateDataset(history),dates=history.stocks[0].bars.map(b=>b.date),cfg=portfolios?.config;
 if(portfolios?.mode!=='four-independent-native-evidence-paper-portfolios'||portfolios.source!==history.source||portfolios.asOf!==history.asOf||!cfg||!Number.isSafeInteger(cfg.startDay)||cfg.startDay<1||cfg.startDay>=dates.length||!Array.isArray(native?.signals))throw Error('同条件回放缺少原生信号或独立账本');
 if(native.dataFingerprint!==undefined&&native.dataFingerprint!==inputDigest(history))throw Error('原生数据指纹与同条件回放行情不一致');
 const symbols=history.stocks.map(s=>String(s.symbol||s.code)),allDates=new Set(dates),windowDates=dates.slice(cfg.startDay-1,-1),windowSet=new Set(windowDates),symbolsSet=new Set(symbols);
 const seen=new Set(),bySystem=Object.fromEntries(SYSTEMS.map(id=>[id,new Map()]));
 const stocksBySymbol=new Map(history.stocks.map(s=>[String(s.symbol||s.code),s])),dateIndex=new Map(dates.map((d,i)=>[d,i]));
 const valuationDates=dates.slice(cfg.startDay);
 for(const signal of native.signals){
  if(!signal||!SYSTEMS.includes(signal.system)||!symbolsSet.has(signal.symbol)||!allDates.has(signal.date)||!['pass','fail','unknown'].includes(signal.verdict))throw Error('同条件信号的体系、证券、日期或状态无效');
  const key=JSON.stringify([signal.symbol,signal.date]),identity=JSON.stringify([signal.system,signal.symbol,signal.date]);
  if(seen.has(identity))throw Error('同条件回放不接受重复信号');seen.add(identity);
  if(signal.observedThrough!==signal.date)throw Error('同条件信号含无效或未来观察时点，须保持原同日信号合同');
  if(typeof signal.provenance!=='string'||!signal.provenance.trim()||!validVersion(signal.evaluatorVersion))throw Error('同条件信号缺少原来源或评估版本');
  if(windowSet.has(signal.date))bySystem[signal.system].set(key,signal);
 }
 // Never relabel old portfolio returns with a new dataset, decision set or costs.
 // This binds inputs for consistency; it is not a signature of ledger authenticity.
 const inputs=portfolios.inputFingerprints;
 if(portfolios.executionModelVersion!==EXECUTION_MODEL_VERSION||!inputs||inputs.dataset!==inputDigest(history)||inputs.signals!==inputDigest(native.signals)||
    inputs.config!==inputDigest(cfg))throw Error('回放输入指纹不一致或缺失，须按相同数据、信号及配置重新回放');
 if(!isDeepStrictEqual(bindReplayControls(history,cfg),cfg))throw Error('回放缺少历史风控或成本配置，须按原数据重新回放');
 const evaluated=s=>s&&['pass','fail'].includes(s.verdict)&&typeof s.observedThrough==='string'&&s.observedThrough<=s.date&&typeof s.evaluatorVersion==='string'&&!!s.evaluatorVersion.trim();
 const total=dataset.stocks*windowDates.length;
 let commonEvaluatedSignals=0;
 for(const date of windowDates)for(const symbol of symbols){const key=JSON.stringify([symbol,date]);if(SYSTEMS.every(id=>evaluated(bySystem[id].get(key))))commonEvaluatedSignals++;}
 // F21.3: pairwise descriptive overlap on the exact shared candidate universe.
 // Unknown and absent decisions cannot be interpreted as rejections.
 // Do not infer factor independence, portfolio alpha or realized fill eligibility.
 const pairRows=[];
 const buyKeys=Object.fromEntries(SYSTEMS.map(id=>{
  const account=portfolios.systems?.[id],keys=new Set();
  let valid=recordedOrderReceiptsMatch(account);
  if(valid)for(const fill of account.fills){
   if(fill?.side!=='buy')continue;
   const ref=fill.signalRef,key=JSON.stringify([fill.symbol,fill.signalDate]),signal=bySystem[id].get(key);
   if(!ref||ref.symbol!==fill.symbol||ref.signalDate!==fill.signalDate||
    !signal||fill.date!==dates[dateIndex.get(fill.signalDate)+1]||signal.verdict!=='pass'||ref.evaluatorVersion!==signal.evaluatorVersion||
    ref.provenance!==signal.provenance||keys.has(key)){valid=false;break;}
   keys.add(key);
  }
  return [id,valid?keys:null];
 }));
 const fraction=(n,d)=>d?Number((n/d).toFixed(6)):null;
 for(let i=0;i<SYSTEMS.length;i++)for(let j=i+1;j<SYSTEMS.length;j++){
  const a=SYSTEMS[i],b=SYSTEMS[j],p={a,b,total,commonEvaluated:0,bothPass:0,onlyAPass:0,onlyBPass:0,bothFail:0,
   unknownEither:0,missingEither:0,sharedExactReferences:0,sharedPassBothBought:0,sharedPassOnlyABought:0,sharedPassOnlyBBought:0,sharedPassNeitherBought:0};
  const versionsA=new Set(),versionsB=new Set();
  const fillEvidenceAvailable=buyKeys[a]!==null&&buyKeys[b]!==null;
  for(const date of windowDates)for(const symbol of symbols){
   const key=JSON.stringify([symbol,date]),x=bySystem[a].get(key),y=bySystem[b].get(key);
   if(!x||!y)p.missingEither++;
   if(!evaluated(x)||!evaluated(y)){p.unknownEither++;continue;}
   p.commonEvaluated++;versionsA.add(x.evaluatorVersion);versionsB.add(y.evaluatorVersion);
   if(x.provenance===y.provenance)p.sharedExactReferences++;
   if(x.verdict==='pass'&&y.verdict==='pass'){
    p.bothPass++;
    if(fillEvidenceAvailable){
     const fa=buyKeys[a].has(key),fb=buyKeys[b].has(key);
     p[fa&&fb?'sharedPassBothBought':fa?'sharedPassOnlyABought':fb?'sharedPassOnlyBBought':'sharedPassNeitherBought']++;
    }
   }else if(x.verdict==='pass')p.onlyAPass++;
   else if(y.verdict==='pass')p.onlyBPass++;
   else p.bothFail++;
  }
  if(!fillEvidenceAvailable)for(const k of ['sharedPassBothBought','sharedPassOnlyABought','sharedPassOnlyBBought','sharedPassNeitherBought'])p[k]=null;
  const union=p.bothPass+p.onlyAPass+p.onlyBPass;
  pairRows.push({...p,fillEvidenceAvailable,commonCoverage:fraction(p.commonEvaluated,total),passOverlap:fraction(p.bothPass,union),
   evaluatorVersionsA:[...versionsA].sort(),evaluatorVersionsB:[...versionsB].sort(),
   mixedVersions:versionsA.size>1||versionsB.size>1});
 }
 const complementarity={status:'descriptive-only',pairs:pairRows,expectedCandidates:total,
  independentEvidenceCertified:false,incrementalNetBenefit:null,errorCorrelation:null,productionWeightsChanged:false,canTrade:false,
  basis:'exact-symbol-and-signal-date; common pass/fail only; unknown and missing retained',
  note:'重复候选不是独立投票；仅统计共同已评估信号，原独立账户的买入份额按封存信号关联，未买入不推断为拒绝或零收益。混合版本不证明单版本表现。增量净收益与错误相关仍待冻结消融及成熟样本。'};
 const digest=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
 const systems=SYSTEMS.map(id=>{
  const rows=[...bySystem[id].values()],known=rows.filter(evaluated),account=portfolios.systems?.[id];
  assertAccountComparisonEvidence(account,{cfg,valuationDates,stocks:stocksBySymbol,passed:known.filter(s=>s.verdict==='pass').length});
  const bought=account.fills.filter(f=>f.side==='buy').length,assessed=known.length>0,lineageKnown=buyKeys[id]!==null;
  return {id,status:!lineageKnown?'account-evidence-unavailable':!assessed?'not-evaluated':!bought?'no-buy-fills':'paper-estimate',
   coverage:{total,evaluated:known.length,unknown:total-known.length,missing:total-rows.length,passed:known.filter(s=>s.verdict==='pass').length,failed:known.filter(s=>s.verdict==='fail').length},
   evaluatorVersions:[...new Set(known.map(s=>s.evaluatorVersion))].sort(),
   paperReturnPct:lineageKnown&&assessed&&bought?account.metrics.returnPct:null,
   paperDrawdownPct:lineageKnown&&assessed&&bought?account.metrics.maxDrawdownPct:null,
   accountMetrics:lineageKnown?{...account.metrics}:null,executionSummary:recordedExecutionSummary(account,assessed,lineageKnown),buyFills:lineageKnown?bought:null,orderCount:account.orders.length,
   blockedOrders:account.metrics.blockedOrders,openPositions:account.metrics.openPositions,
   versionAttribution:lineageKnown?account.versionAttribution:null,accountEvidenceFingerprint:digest(account)};
 });
 const datasetFingerprint=digest(history),protocolFingerprint=digest({config:cfg,dates,symbols});
 const identityBound=native.dataFingerprint===datasetFingerprint&&
  [native.snapshotsFingerprint,native.pythonEvidenceFingerprint].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x));
 const groupInputs=identityBound?{datasetFingerprint,snapshotsFingerprint:native.snapshotsFingerprint,
  pythonEvidenceFingerprint:native.pythonEvidenceFingerprint,protocolFingerprint,
  executionModelVersion:EXECUTION_MODEL_VERSION}:null;
 // Identity is a grouping constraint, never certification of data, fills or alpha.
 // Different strategy signals may compete on the same frozen input boundary.
 const fairComparisonGroup={schemaVersion:1,status:identityBound?'input-identity-bound-not-certified':'input-identity-missing',
  fingerprint:groupInputs?digest(groupInputs):null,inputs:groupInputs,productionCertified:false,rankingAuthorized:false};
 const invalidLineage=SYSTEMS.some(id=>buyKeys[id]===null);
 return {schemaVersion:1,mode:'native-strategy-protocol-comparison',status:invalidLineage?'unavailable':commonEvaluatedSignals?'shared-protocol-descriptive-only':'insufficient-common-evaluated-signals',
  ...(invalidLineage?{reason:'独立组合买入成交与原信号身份或下一交易日不一致，或普通委托与成交回执不一致，保留诊断但不展示该账户收益'}:{}),
  scope:'existing-four-native-systems-only',datasetFingerprint,signalsFingerprint:digest(native.signals),protocolFingerprint,fairComparisonGroup,
  source:history.source,provider:history.provider||null,asOf:history.asOf,retrievedAt:history.retrievedAt??null,
  dataset,protocol:comparisonProtocol(cfg,dates),
  commonEvaluatedSignals,totalCandidateSignals:total,systems,complementarity,
  limitations:[...portfolios.limitations,'当前取得的历史版本不等于逐日当时已知的完整股票池、因子与证券状态','共同已评估信号不是独立成熟收益样本；没有选出赢家','无评估或无买入成交时，现金未动不显示为策略零收益胜出'],
  canTrade:false,canTrain:false,canNotify:false,verifiedLive:false,eligibleForPromotion:false,weightsChanged:false,pointInTimeCertified:false};
}
module.exports={replayStrategyPortfolios,checkConfig,executionBlock,comparisonConfig,comparisonProtocol,describeStrategyComparison};
