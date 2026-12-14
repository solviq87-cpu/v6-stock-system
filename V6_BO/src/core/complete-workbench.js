'use strict';
const {validateDataset,runValidatedBacktest}=require('./historical-validation');
const {createTradingCalendar}=require('./trading-calendar');
const {runNativeDaily}=require('./native-strategy-daily-runner');
const {buildSession}=require('./paper-session');
const {reconcileAccount}=require('./account-reconciliation');
const {aShareCalendarDate}=require('./a-share-calendar');
const {historicalExplanations}=require('./research-explanation-projection');
const {evaluatePublicRuleForwardAudit}=require('../strategy/public-rule-forward-audit');
const {buildEightPointEvidence}=require('./eight-point-research-pipeline');
const {projectStrategyRegistryEvidence,buildEnvironmentMatrix}=require('./strategy-registry-coverage');
const {projectPatternEnvironmentQuality}=require('./research-pattern-candidates');
const {loadDataFactorIncrement80j}=require('./final-evaluation-artifacts');
const {projectDataFactorIncrementalStudy}=require('./factor-shadow-evolution');
const {buildFinalEvaluationEvidence}=require('./final-evaluation-evidence');
function runCompleteWorkbench(payload,{previousWatchStates=[]}={}){
  if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('研究输入必须是对象');
  if(payload.includeStrategyComparison!==undefined&&typeof payload.includeStrategyComparison!=='boolean')throw Error('同条件回放开关必须是布尔值');
  if(payload.includeHoldingPeriodComparison!==undefined&&typeof payload.includeHoldingPeriodComparison!=='boolean')throw Error('多期限研究开关必须是布尔值');
  const history=payload.history,ds=validateDataset(history);
  if(ds.stocks*ds.barsPerStock>20000||ds.barsPerStock>1000)throw Error('交互研究限制总K线20000条、每只1000条；更大任务使用离线CLI');
  if(history.asOf>aShareCalendarDate())throw Error('研究数据截至日期位于未来');
  const calendar=payload.calendar?createTradingCalendar(payload.calendar).assertDates(history.stocks[0].bars.map(b=>b.date)):{valid:null,reason:'未提供交易所日历，未进行开闭市核验'};
  const periodStudy=payload.includeHoldingPeriodComparison===true?require('./holding-period-comparison').runHoldingPeriodStudy(history):null;
  const backtest=periodStudy?periodStudy.baseline:runValidatedBacktest(history);
  const session=buildSession(history,payload.paperConfig||{}).session;
  const native=runNativeDaily(history,{snapshots:payload.snapshots||{},pythonEvidence:payload.pythonEvidence||{},splitDay:history.splitDay});
  // Additional research explanation is isolated so unsupported optional market
  // evidence cannot break the existing ledger, strategy or replay results.
  let selectionEvidence;
  try {
    selectionEvidence=historicalExplanations(history,{market:payload.market&&typeof payload.market==='object'&&!Array.isArray(payload.market)?payload.market:{},
      announcements:payload.announcements||[]});
  } catch(e) {
    selectionEvidence={schemaVersion:1,mode:'historical-selection-evidence',
      status:'unavailable',verifiedLive:false,canTrade:false,officialCandidates:0,
      source:history.source,reason:String(e?.message||'研究解释不可用').slice(0,180),
      candidates:[],researchWatchlist:[]};
  }
  // Optional fixed-rule forward audit: report unavailable evidence without
  // silently changing the already validated backtest, paper or original strategies.
  let publicRuleForwardAudit;
  if(payload.validatePublicRules===true){
    try{
      const options=payload.publicRuleAuditOptions===undefined?{}:payload.publicRuleAuditOptions;
      publicRuleForwardAudit=evaluatePublicRuleForwardAudit(history,options);
    }catch(e){
      publicRuleForwardAudit={schemaVersion:1,mode:'frozen-public-rule-forward-audit',
        status:'unavailable',historicalOnly:true,canTrade:false,verifiedLive:false,
        weightsChanged:false,autoPromotion:false,rules:[],events:[],
        reason:String(e?.message||'无法完成样本外评估').slice(0,180)};
    }
  }
  let strategyComparison;
  if(payload.includeStrategyComparison===true){
    try{
      const {replayStrategyPortfolios,comparisonConfig,describeStrategyComparison}=require('./strategy-portfolio-lab');
      const portfolios=replayStrategyPortfolios(history,native.signals,{config:comparisonConfig(payload.strategyComparisonConfig)});
      // Preserve complete order/fill/valuation evidence, never a favorable
      // truncation. Larger reports belong in the original offline CLI.
      const evidenceRows=Object.values(portfolios.systems).reduce((n,s)=>n+s.orders.length+s.fills.length+s.equity.length+s.positions.length,0);
      if(evidenceRows>40000)throw Error('同条件完整证据超过交互预算，请使用原离线统一策略CLI；未截断结果');
      strategyComparison=describeStrategyComparison(history,native,portfolios);
      strategyComparison.executionEvidence=portfolios;
    }catch(e){strategyComparison={schemaVersion:1,mode:'native-strategy-protocol-comparison',status:'unavailable',reason:String(e?.message||'同条件回放未完成').slice(0,180),canTrade:false,canTrain:false,canNotify:false,verifiedLive:false,eligibleForPromotion:false,weightsChanged:false};}
  }
  let eightCoreOpportunityReview;
  if(payload.eightCoreOpportunityResearch!==undefined){
    try{eightCoreOpportunityReview=require('./eight-core-opportunity-review').runEightCoreOpportunityReview(history,payload.eightCoreOpportunityResearch,{calendar,market:payload.market||{},announcements:payload.announcements||[],previousWatchStates});}
    catch(e){eightCoreOpportunityReview={status:'unavailable',reason:String(e?.message||'研究不可用').slice(0,180),researchOnly:true,canTrade:false,canNotify:false,canTrain:false,weightsChanged:false,effectVerified:false};}
  }
  const reconciliation={backtest:reconcileAccount(backtest),paper:reconcileAccount(session.report)};
  const strategies={coverage:native.coverage,details:native.details,replay:native.replay};
  Object.assign(strategies,{subStrategyDetails:native.subStrategyDetails},projectStrategyRegistryEvidence(native));
  // DTL 80.d/e/j final-evaluation formation, consumed by this original
  // workbench entry. Formation only: unknown cells/gaps stay unknown, the
  // registry completeness ruling stays pending, and no data/factor
  // independent contribution is certified from self-reported differences.
  const envInput=payload.environmentMatrix&&typeof payload.environmentMatrix==='object'&&!Array.isArray(payload.environmentMatrix)?payload.environmentMatrix:{};
  // Caller-supplied observed cells are not this run's evidence: an observed
  // cell whose window ends after this history's asOf (or is not a real
  // YYYY-MM-DD window) is future/unbound identity and must not enter the
  // matrix as an observed fact of this formation.
  const envDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
   Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(Date.parse(v+'T00:00:00Z')).toISOString().slice(0,10)===v;
  const suppliedCells=Array.isArray(envInput.cells)?envInput.cells:[],identityRejectedCells=[];
  const boundCells=suppliedCells.filter(c=>{
   if(c?.status!=='observed')return true;
   if(envDay(c.windowStart)&&envDay(c.windowEnd)&&c.windowStart<=c.windowEnd&&c.windowEnd<=history.asOf)return true;
   identityRejectedCells.push({declaredKey:c?.declaredKey??null,environment:c?.environment??null,
    reasons:['observed-window-not-bound-to-history-asof']});return false;});
  const environmentMatrix=buildEnvironmentMatrix({
    environments:Array.isArray(envInput.environments)?envInput.environments:['牛','熊','震荡','弱修复','强加速','退潮','流动收缩'],
    cells:boundCells});
  // 80.j incremental study over caller-supplied paired with/without arms
  // (original values + receipt hashes, recomputed inside the projection).
  // Absent/over-budget arms stay honest unknown; caller supply is not
  // source-authenticated and never certifies independent contribution.
  const suppliedArms=Array.isArray(payload.dataKindArms)?payload.dataKindArms:null;
  const suppliedPairs=suppliedArms?suppliedArms.reduce((n,a)=>n+(Array.isArray(a?.pairs)?a.pairs.length:0),0):0;
  const incrementalStudy=!suppliedArms||suppliedPairs>5000
    ?{schemaVersion:1,kind:'dtl-data-factor-incremental-study',originalConditions:['80.j'],
      formed:true,status:'unknown',independentContributionVerified:false,acceptanceRegistered:false,
      canTrade:false,autoPromotion:false,productionWeightsChanged:false,kinds:[],
      missingKinds:['market-quote','technical-pattern'],
      reason:suppliedArms?'paired-arms-over-interactive-budget':'paired-with-without-originals-not-supplied'}
    :projectDataFactorIncrementalStudy({arms:suppliedArms,
      asOf:Math.min(Date.now(),Date.parse(history.asOf+'T23:59:59.999+08:00')),
      qs:payload.dataKindQs&&typeof payload.dataKindQs==='object'&&!Array.isArray(payload.dataKindQs)?payload.dataKindQs:null});
  const dataFactorIncrement80j={...loadDataFactorIncrement80j(payload.finalEvaluationArtifacts),
    incrementalStudy,
    incrementalStudySupply:suppliedArms?'caller-supplied-paired-originals-not-source-authenticated':'not-supplied'};
  const evidence80de=buildFinalEvaluationEvidence(history,native);
  const finalEvaluation80={schemaVersion:1,mode:'dtl-final-evaluation-80dej',canTrade:false,
    historyAsOf:history.asOf,dataFingerprint:native.dataFingerprint,
    autoPromotion:false,contributionVerified:false,
    environmentMatrix80d:{status:environmentMatrix.status,reason:environmentMatrix.reason,
      environments:environmentMatrix.environments,leafCount:environmentMatrix.leafCount,
      cellCount:environmentMatrix.cellCount,observedCells:environmentMatrix.observedCells,
      completeness:environmentMatrix.completeness,registryScope:environmentMatrix.registryScope,
      rankingGate:environmentMatrix.rankingGate,rows:environmentMatrix.rows,
      rejectedCells:[...(environmentMatrix.rejected||[]),...identityRejectedCells],
      suppliedCellIdentity:'caller-supplied; observed windows bound to history asOf only, content not independently verified',
      observedEvidence:evidence80de.observedMatrix,environmentDefinition:evidence80de.environmentDefinition,
      nextAction:evidence80de.observedMatrix.observedCells?'review-observed-cells':'supply-observed-environment-cells'},
    historicalEvaluation80e:{status:'formed-with-gaps',
      declaredLeafCount:strategies.strategyRegistry.declaredLeafCount,
      wiredLeafCount:strategies.strategyRegistry.wiredLeafCount,
      engineWiredLeafCount:strategies.strategyRegistry.engineWiredLeafCount??null,
      notWiredLeafCount:strategies.strategyRegistry.notWiredLeafCount,
      completeness:strategies.strategyRegistry.completeness,
      registryScope:strategies.strategyRegistry.registryScope,
      coverageBySystem:Object.fromEntries(Object.entries(native.coverage).map(([k,v])=>[k,
        {evaluated:v.evaluated??null,unknown:v.unknown??null}])),
      subStrategyCoverage:strategies.subStrategyCoverage,
      evidenceFingerprint:strategies.subStrategyEvidenceFingerprint,
      leafEvaluations:evidence80de.leafEvaluations,evaluatedLeafCount:evidence80de.evaluatedLeafCount,
      unknownLeafCount:evidence80de.unknownLeafCount,evidenceScope:evidence80de.scope,
      nextAction:'await-owner-completeness-ruling-and-independent-validation'},
    dataFactorIncrement80j,
    proofLimit:'只签80.d/e/j形成物被原workbench入口消费、所供历史窗逐叶真实引擎评价与环境格观测及缺口披露；不签27/28/31/41-49/51上游成熟、全部策略已独立验证、统计优势或数据/因子独立贡献。'};
  const eightPointFlow=buildEightPointEvidence({history,selectionEvidence,
    publicRuleForwardAudit,reconciliation,strategies,calendar,previousWatchStates,
    marketShockContext:payload.marketShockContext});
  return {schemaVersion:1,mode:'integrated-research',canTrade:false,verifiedLive:false,dataset:ds,calendar,
    backtest,paper:session.report,reconciliation,
    strategies,selectionEvidence,eightPointFlow,finalEvaluation80,
    ...(payload.includeStrategyComparison===true?{strategyComparison}:{}),
    ...(payload.eightCoreOpportunityResearch!==undefined?{eightCoreOpportunityReview}:{}),
    ...(periodStudy?{holdingPeriodComparison:periodStudy.comparison}:{}),
    ...(payload.validatePublicRules===true?{publicRuleForwardAudit}:{}),
    // DTL 32.h: caller-supplied pattern/index archives are stratified by the
    // pre-declared environment definition; absent archives stay absent.
    ...(payload.patternEnvironmentArchives!==undefined
      ?{patternEnvironmentQuality:projectPatternEnvironmentQuality(payload.patternEnvironmentArchives)}:{}),
    externalAcceptance:['供应商行情授权及对账','真实短信送达','生产HTTPS和跨机恢复','电脑手机真机验收']};
}
module.exports={runCompleteWorkbench};
