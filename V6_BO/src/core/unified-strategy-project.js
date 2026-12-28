'use strict';
/** One entry point for date-bounded native evidence, research ranking and paper ledger.
 * Every subsystem consumes the same validated dataset. No real orders or fabricated Python results. */
const crypto=require('node:crypto');
const {validateDataset}=require('./historical-validation');
const {runNativeDaily}=require('./native-strategy-daily-runner');
const {runOfflineResearchClosure}=require('./offline-research-closure');
const {buildRunAudit}=require('./unified-run-audit');
const {auditMarketData}=require('./market-data-quality');
const {replayStrategyPortfolios,describeStrategyComparison}=require('./strategy-portfolio-lab');
const {strategyHealth}=require('./strategy-health-monitor');
const {projectStrategyRegistryEvidence}=require('./strategy-registry-coverage');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function runUnifiedStrategyProject(history,options={}){
 const validation=validateDataset(history);
 // The writer validates the original request independently. Passing the bound
 // history-only fee and risk fields as interactive overrides would reject them.
 const requested=options;
 if(options.experiment!==undefined)options=require('./native-strategy-experiment').experimentOptions(history,options,validation);
 const execute=experimentPasses=>{
 const native=runNativeDaily(history,{experimentPasses,snapshots:options.snapshots||{},pythonEvidence:options.pythonEvidence||{},splitDay:options.splitDay??history.splitDay,generatedAt:options.generatedAt||'1970-01-01T00:00:00Z'});
 const research=runOfflineResearchClosure(history,{now:options.now});
 // The ranking and paper ledger are research-only; never promote a pass into an order.
 const coverage=native.coverage;
 const marketQuality=auditMarketData(history,options.marketQuality||{});
 const nativeSignals=native.signals;
 const independentPortfolios=replayStrategyPortfolios(history,nativeSignals,{config:options.portfolioConfig||{}});
 const strategyDiagnostics=strategyHealth(native,independentPortfolios,{...(options.strategyHealth||{}),sessionDates:history.stocks[0].bars.map(b=>b.date),universeCount:history.stocks.length,marketQuality});
 const blockers=['未核验真实行情供应商与公司行为','没有独立模拟盘持续样本外验收'];
 for(const [system,v] of Object.entries(coverage))if(!v.evaluated)blockers.push(`${system}无可评估原生信号`);
 const value={schemaVersion:1,mode:'unified-offline-strategy-project',canTrade:false,verifiedLive:false,
  datasetFingerprint:hash(history),validation,asOf:research.asOf,coverage,
  audit:buildRunAudit(history,options,native,options.pythonExecution),marketQuality,independentPortfolios,strategyDiagnostics,
  strategyComparison:describeStrategyComparison(history,native,independentPortfolios),
  native:{signals:native.signals,details:native.details,subStrategyDetails:native.subStrategyDetails,replay:native.replay},
  ...projectStrategyRegistryEvidence(native),ranking:research.ranking,
  paper:research.paper,backtest:research.backtest,gate:{eligible:false,blockers},
  warnings:['研究排行榜不是交易指令','历史回测和纸面撮合不能证明真实成交或未来收益']};
 return {value,native};
 };
 return options.experiment!==undefined?require('./native-strategy-experiment').runRegisteredExperiment({history,options:requested},execute):execute().value;
}
module.exports={runUnifiedStrategyProject};
