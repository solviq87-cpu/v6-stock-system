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
const {projectStrategyRegistryEvidence,buildEnvironmentMatrix,existingResearchRulePaths}=require('./strategy-registry-coverage');
const {projectPatternEnvironmentQuality}=require('./research-pattern-candidates');
const {loadDataFactorIncrement80j}=require('./final-evaluation-artifacts');
const {projectDataFactorIncrementalStudy}=require('./factor-shadow-evolution');
const {buildFinalEvaluationEvidence}=require('./final-evaluation-evidence');
// Only the audit produced by this workbench call is eligible here. Never
// accept a caller's report, start another research run or fill a matrix cell.
function researchPathCoverage(audit,options,fingerprint){
  const {publicRules,adaptiveRules}=existingResearchRulePaths();
  const available=audit?.mode==='frozen-public-rule-forward-audit' && audit.status!=='unavailable' &&
    audit.datasetFingerprint===fingerprint;
  const rules=publicRules.map(rule=>{
    const requested=!!audit && (!rule.option || (available?audit.configuration:options)?.[rule.option]===true);
    const result=requested&&available ? audit.rules.find(r=>r.id===rule.sourceId) : null;
    return {...rule,status:result?'audited':requested?'unavailable':'not-run',
      outcomeStatus:result&&Object.values(result.byHorizon).some(x=>x.modeled>0)?'modeled':'unknown',
      inputDiagnostics:result ? audit.ruleInputDiagnostics?.[rule.sourceId]??null : null,
      byHorizon:result?.byHorizon??null,byMarketRegime:result?.byMarketRegime??null};
  });
  return {
    originalConditions:['27.a','31.b','51.a','51.b','51.c','51.d'],
    fairComparisonVerified:false,canTrade:false,addedToLeafMatrices:false,
    publicAudit:{
      entry:'V6_BO/src/strategy/public-rule-forward-audit.js evaluatePublicRuleForwardAudit',
      enable:'validatePublicRules=true，另按各条 publicRuleAuditOptions 开关启用',
      window:'默认持有1、5、20、60个交易日，实际期限随原审计配置',
      execution:'次日开盘假设买入，持有期后开盘假设卖出，逐信号扣除模型成本',benchmark:null,
      status:available?'audited':audit?'unavailable':'not-run',
      source:available?audit.source:null,datasetFingerprint:available?audit.datasetFingerprint:null,
      configuration:available?audit.configuration:null,
      folds:available?audit.folds.map(({statistics,...window})=>window):null,
      rules
    },
    adaptive:{
      entry:'V6_BO/src/core/adaptive-market-lab.js runAdaptiveResearch',
      enable:'separate POST /api/research/adaptive-market or scripts/adaptive-research.js',
      status:'not-run',rules:adaptiveRules,benchmark:null,
      window:'next open to following open',
      execution:'各规则按 learningCostBps 扣减开盘价变，模拟账本仅使用融合排名'
    }
  };
}
// Opt-in knobs for the original offline multi-window suite. Only the declared
// numeric parameters are forwarded; absent knobs are left to the suite's own
// defaults (no values are invented here) and unknown keys are refused.
const multiWindowLimits={windows:[1,6],testDays:[3,60],gapDays:[1,20],feeBps:[0,100],
  slippageBps:[0,100],sellTaxBps:[0,100],topN:[1,10],initialCash:[1,1e9],
  maxPositionPct:[1,100],holdDays:[1,60]};
const multiWindowIntegers=new Set(['windows','testDays','gapDays','topN','holdDays']);
function multiWindowSuiteOptions(input){
  if(input===undefined)return {};
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('多窗口评估配置必须是对象');
  const options={};
  for(const key of Object.keys(input)){
    const range=multiWindowLimits[key];
    if(!range)throw Error('多窗口评估配置不支持 '+key);
    const value=input[key];
    if(typeof value!=='number'||!Number.isFinite(value)||value<range[0]||value>range[1]||
      (multiWindowIntegers.has(key)&&!Number.isInteger(value)))throw Error('多窗口评估配置 '+key+' 超出交互预算');
    options[key]=value;
  }
  // Budget check only: the suite's declared defaults are used to bound the
  // number of extra ledger replays inside the 30s worker, never forwarded.
  if((options.windows??3)*(options.testDays??20)>240)throw Error('多窗口评估窗口组合超出交互预算');
  return options;
}
// Opt-in knobs for the original offline trading-cost stress backtest. Only the
// declared numeric parameters are forwarded; absent knobs are left to the
// engine's own defaults (no values are invented here) and unknown keys refused.
const costStressLimits={feeBps:[0,100],slippageBps:[0,100],sellTaxBps:[0,100],
  splitDay:[27,1000],end:[29,1000],initialCash:[1,1e9]};
const costStressIntegers=new Set(['splitDay','end','initialCash']);
const costStressAnnotation='仅为当前留出样本在假设成本压力下的描述性重放，不等于真实交易成本、收益认证、策略准入或验收通过；未观察不等于正常；禁止缺失补零、禁止固定亏损承诺';
// Already-validated point-in-time evidence of the same history only. No file
// reads, requests, timers, writes or second replay engine are introduced.
const costStressContextKeys=['priceBasis','priceAdjustment','provider','adjust','adjustment',
  'universeHistory','settlements','feeSchedules','riskPolicy','stopLossPct','drawdownAlertPct',
  'maxDrawdownPausePct','maxDailyLossPausePct','maxParticipationPct','minPriorTurnover','maxPositionPct','topN','holdDays'];
function costStressOptions(input){
  if(input===undefined)return {};
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('成本压力回测配置必须是对象');
  const options={};
  for(const key of Object.keys(input)){
    const range=costStressLimits[key];
    if(!range)throw Error('成本压力回测配置不支持 '+key);
    const value=input[key];
    if(typeof value!=='number'||!Number.isFinite(value)||value<range[0]||value>range[1]||
      (costStressIntegers.has(key)&&!Number.isInteger(value)))throw Error('成本压力回测配置 '+key+' 超出交互预算');
    options[key]=value;
  }
  return options;
}
function runCompleteWorkbench(payload,{previousWatchStates=[],watchJournal=null}={}){
  if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('研究输入必须是对象');
  if(payload.includeStrategyComparison!==undefined&&typeof payload.includeStrategyComparison!=='boolean')throw Error('同条件回放开关必须是布尔值');
  if(payload.includeHoldingPeriodComparison!==undefined&&typeof payload.includeHoldingPeriodComparison!=='boolean')throw Error('多期限研究开关必须是布尔值');
  if(payload.includeMultiWindowValidation!==undefined&&typeof payload.includeMultiWindowValidation!=='boolean')throw Error('多窗口样本外评估开关必须是布尔值');
  if(payload.includeCostStress!==undefined&&typeof payload.includeCostStress!=='boolean')throw Error('成本压力回测开关必须是布尔值');
  const history=payload.history,ds=validateDataset(history);
  if(ds.stocks*ds.barsPerStock>20000||ds.barsPerStock>1000)throw Error('交互研究限制总K线20000条、每只1000条；更大任务使用离线CLI');
  if(history.asOf>aShareCalendarDate())throw Error('研究数据截至日期位于未来');
  // Optional offline rolling out-of-sample evaluation (embargo + doubled
  // commission/slippage stress). Same validated history and point-in-time
  // evidence; report unavailable honestly, never alter existing results.
  let multiWindowValidation;
  if(payload.includeMultiWindowValidation===true){
    try{
      multiWindowValidation=require('./research-validation-suite').evaluateResearchSuite(history,
        multiWindowSuiteOptions(payload.multiWindowOptions));
    }catch(e){
      multiWindowValidation={schemaVersion:1,mode:'offline-multi-window-validation',
        status:'unavailable',canTrade:false,verifiedLive:false,weightsChanged:false,
        reason:String(e?.message||'无法完成多窗口样本外评估').slice(0,180)};
    }
  }
  // Optional offline cost-stress replay of four scenarios over the same
  // validated history. The engine owns the strict holdout, unadjusted-price,
  // corporate-action, OHLCV and source gates; any failure is reported as
  // unavailable, never as fabricated scenarios or altered existing results.
  let costStress;
  if(payload.includeCostStress===true){
    try{
      const declared=costStressOptions(payload.costStressOptions);
      const minBars=Math.min(...history.stocks.map(s=>s.bars.length));
      const splitDay=history.splitDay??declared.splitDay;
      const end=declared.end??minBars-1;
      if(!Number.isInteger(splitDay)||!Number.isInteger(end)||end>=minBars||end<splitDay+2)
        throw Error('成本压力回测样本外区间无效');
      const tradingDates=history.stocks[0].bars.map(b=>b?.date);
      if(tradingDates.slice(0,end+1).some(d=>typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)))
        throw Error('成本压力回测需要完整交易日期');
      const options={stocks:history.stocks,splitDay,end,tradingDates};
      // A legal declared source is reused; otherwise the engine's own default
      // 'imported' applies rather than inventing a provenance here.
      if(['imported','simulated'].includes(history.source))options.source=history.source;
      for(const key of ['feeBps','slippageBps','sellTaxBps','initialCash'])
        if(declared[key]!==undefined||history[key]!=null)options[key]=declared[key]??history[key];
      for(const key of costStressContextKeys)
        if(history[key]!==undefined)options[key]=history[key];
      const report=require('../strategy/cost-stress').costStress(options);
      if(!report||typeof report!=='object'||Array.isArray(report)||!Array.isArray(report.scenarios)||
        report.scenarios.length!==4)throw Error('成本压力回测回执结构无效');
      const pnls=report.scenarios.map(s=>s?.realizedNetPnl);
      // Descriptive read-only verdict only: never an admission, certification
      // or acceptance denominator. Missing/unverifiable evidence stays null.
      const costStressPassed=pnls.every(v=>typeof v==='number'&&Number.isFinite(v))
        ?pnls.every(v=>v>0):null;
      costStress={schemaVersion:1,mode:'offline-cost-stress-backtest',status:'observed',
        canTrade:false,verifiedLive:false,weightsChanged:false,autoModified:false,readOnly:true,
        source:report.source,strategyId:report.strategyId,startDate:report.startDate,endDate:report.endDate,
        method:report.method,scenarios:report.scenarios,costStressPassed,
        scope:'offline-cost-stress-readonly',limitations:[costStressAnnotation]};
    }catch(e){
      costStress={schemaVersion:1,mode:'offline-cost-stress-backtest',
        status:'unavailable',canTrade:false,verifiedLive:false,weightsChanged:false,
        reason:String(e?.message||'无法完成成本压力回测').slice(0,180)};
    }
  }
  const calendar=payload.calendar?createTradingCalendar(payload.calendar).assertDates(history.stocks[0].bars.map(b=>b.date)):{valid:null,reason:'未提供交易所日历，未进行开闭市核验'};
  const periodStudy=payload.includeHoldingPeriodComparison===true?require('./holding-period-comparison').runHoldingPeriodStudy(history):null;
  let backtest;
  try{backtest=periodStudy?periodStudy.baseline:runValidatedBacktest(history);}
  catch(error){
    const {UnavailableHistoricalBar,unavailableHistoricalBars}=require('../strategy/historical-receipt-validation');
    if(!(error instanceof UnavailableHistoricalBar))throw error;
    // Preserve only the independent, dated diagnostic windows. The native
    // reader must also reject every affected bar through the final date.
    const unavailable=unavailableHistoricalBars(history.stocks,ds.barsPerStock-1);
    const {barVisibleAt}=require('./native-strategy-daily-runner');
    const {researchInstant}=require('./observed-market-timing');
    const lastClose=Date.parse(ds.lastDate+'T23:59:59.999+08:00');
    const synthetic=['fixture','simulated'].includes(history.source);
    if(!unavailable.size||history.stocks.some(stock=>stock.bars.some(bar=>unavailable.has(bar)&&
       (!['recordedAt','receivedAt','availableAt','knownAt'].some(field=>researchInstant(bar[field])>lastClose)||
        barVisibleAt(bar,String(stock.symbol||stock.code),ds.lastDate,synthetic)))))throw error;
    const native=runNativeDaily(history,{snapshots:payload.snapshots||{},pythonEvidence:payload.pythonEvidence||{},splitDay:history.splitDay});
    const evidence=buildFinalEvaluationEvidence(history,native,payload.evidenceByDate);
    const closed={status:'unavailable',releaseEligible:false,reason:error.message};
    return {status:'unavailable',canTrade:false,canNotify:false,canTrain:false,releaseEligible:false,
      backtest:closed,paper:{...closed},unavailableRawBars:unavailable.size,
      finalEvaluation80:{schemaVersion:1,mode:'dtl-final-evaluation-80dej',canTrade:false,
        historyAsOf:history.asOf,dataFingerprint:native.dataFingerprint,autoPromotion:false,contributionVerified:false,
        environmentMatrix80d:{status:'formed-with-gaps',observedEvidence:evidence.observedMatrix,
          environmentDefinition:evidence.environmentDefinition},
        historicalEvaluation80e:{status:'formed-with-gaps',leafEvaluations:evidence.leafEvaluations,
          evaluatedLeafCount:evidence.evaluatedLeafCount,unknownLeafCount:evidence.unknownLeafCount,evidenceScope:evidence.scope}}};
  }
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
      const portfolios=replayStrategyPortfolios(history,native.signals,{config:comparisonConfig(payload.strategyComparisonConfig,history)});
      // Preserve complete order/fill/valuation evidence, never a favorable
      // truncation. Larger reports belong in the original offline CLI.
      const evidenceRows=Object.values(portfolios.systems).reduce((n,s)=>n+s.orders.length+s.fills.length+s.equity.length+s.positions.length,0);
      if(evidenceRows>40000)throw Error('同条件完整证据超过交互预算，请使用原离线统一策略CLI；未截断结果');
      strategyComparison=describeStrategyComparison(history,native,portfolios);
      strategyComparison.executionEvidence=portfolios;
      try{
        const {reviewNativeBacktest,readBacktestReviewArchive}=require('../strategy/native-backtest-review');
        strategyComparison.scopeReview=reviewNativeBacktest(history,ds,native,readBacktestReviewArchive(ds.lastDate));
      }catch(e){
        strategyComparison.scopeReview={schemaVersion:1,mode:'native-backtest-scope-review',status:'unavailable',
          reason:String(e?.message||'分层与覆盖核验暂不可用').slice(0,180),canTrade:false,canTrain:false,canNotify:false};
      }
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
  // Validate conflicts before removing unbound rows. Otherwise a future or
  // malformed duplicate would silently select the other version.
  const environmentMatrix=buildEnvironmentMatrix({
    environments:Array.isArray(envInput.environments)?envInput.environments:['牛','熊','震荡','弱修复','强加速','退潮','流动收缩'],
    cells:Array.isArray(envInput.cells)?envInput.cells:[],historyAsOf:history.asOf});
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
  const evidence80de=buildFinalEvaluationEvidence(history,native,payload.evidenceByDate);
  // Matched labels on imported cells describe the submission only. They do
  // not bind a benchmark or execution path to the native daily evaluations.
  const rankingGate=Object.fromEntries(Object.entries(environmentMatrix.rankingGate).map(([env,gate])=>[env,{
    ...gate,declaredBasisMatches:gate.rankingAllowed,rankingAllowed:false,
    allDeclaredLeavesComparable:false,
    reason:gate.rankingAllowed?'caller-basis-not-verified-against-native-run':gate.reason
  }]));
  const finalEvaluation80={schemaVersion:1,mode:'dtl-final-evaluation-80dej',canTrade:false,
    historyAsOf:history.asOf,dataFingerprint:native.dataFingerprint,
    autoPromotion:false,contributionVerified:false,
    existingResearchPaths:researchPathCoverage(publicRuleForwardAudit,payload.publicRuleAuditOptions,native.dataFingerprint),
    environmentMatrix80d:{status:environmentMatrix.status,reason:environmentMatrix.reason,
      environments:environmentMatrix.environments,leafCount:environmentMatrix.leafCount,
      cellCount:environmentMatrix.cellCount,observedCells:environmentMatrix.observedCells,
      completeness:environmentMatrix.completeness,registryScope:environmentMatrix.registryScope,
      rankingGate,rows:environmentMatrix.rows,
      rejectedCells:environmentMatrix.rejected||[],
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
    // Reuse the two already-formed 80.d/80.e projections over this run's own
    // environments/cells/evidence: no second assembly, no new state enum, no
    // new file reads or endpoints. A strict read-only contract gate refuses
    // any formation that cannot be verified, reporting unknown + reason.
    environmentStrategyMatrix80d:(()=>{
      const unknown=reason=>({schemaVersion:1,kind:'dtl-environment-strategy-matrix-readout',
        originalConditions:['80.d'],formed:false,status:'unknown',reason:String(reason).slice(0,180),
        canTrade:false,contentMature:false,allStrategiesEvaluated:false,
        acceptanceRegistered:false,completeness:'pending-owner-ruling'});
      try{
        const {projectEnvironmentStrategyMatrix}=require('./strategy-registry-coverage');
        const p=projectEnvironmentStrategyMatrix({environments:environmentMatrix.environments,
          cells:Array.isArray(envInput.cells)?envInput.cells:[]});
        if(!p||typeof p!=='object'||Array.isArray(p))return unknown('projection-contract-violation:not-an-object');
        if(p.schemaVersion!==1||p.kind!=='dtl-environment-strategy-matrix')return unknown('projection-contract-violation:schema-or-kind');
        if(!Array.isArray(p.originalConditions)||p.originalConditions.join()!=='80.d')return unknown('projection-contract-violation:originalConditions');
        if(p.formed!==true||p.canTrade!==false||p.contentMature!==false||p.allStrategiesEvaluated!==false||p.acceptanceRegistered!==false)return unknown('projection-contract-violation:invariants');
        if(p.completeness!=='pending-owner-ruling'||p.registryScope!=='source-enumerable-native-only')return unknown('projection-contract-violation:completeness-or-scope');
        if(!/^[a-f0-9]{64}$/.test(p.matrixFingerprint))return unknown('projection-contract-violation:matrixFingerprint');
        if(!Array.isArray(p.environments)||!Array.isArray(p.matrix)||!Number.isSafeInteger(p.strategies)||!Number.isSafeInteger(p.totalCells)||!Number.isSafeInteger(p.suppliedCells)||!Number.isSafeInteger(p.unknownCells))return unknown('projection-contract-violation:shape');
        const statuses=new Set(['supplied-descriptive','unknown-not-supplied','unknown-duplicate-cell']);
        let supplied=0,cells=0;
        for(const row of p.matrix){
          if(!row||!row.cells||typeof row.cells!=='object'||Array.isArray(row.cells))return unknown('projection-contract-violation:row-shape');
          for(const [env,cell] of Object.entries(row.cells)){
            if(!p.environments.includes(env)||!cell||!statuses.has(cell.status))return unknown('projection-contract-violation:cell-status-enum');
            cells++;
            if(cell.status==='supplied-descriptive'){
              supplied++;
              if(!/^[a-f0-9]{64}$/.test(cell.evidenceHash)||typeof cell.scope!=='string'||!cell.scope.trim())return unknown('projection-contract-violation:supplied-cell-evidence');
            }
          }
        }
        if(p.strategies!==p.matrix.length||p.totalCells!==p.strategies*p.environments.length||cells!==p.totalCells||p.suppliedCells!==supplied||p.unknownCells!==p.totalCells-p.suppliedCells)return unknown('projection-contract-violation:count-inconsistent');
        return p;
      }catch(e){return unknown('projection-call-failed:'+String(e?.message||'error'));}
    })(),
    allStrategyEvaluation80e:(()=>{
      const unknown=reason=>({schemaVersion:1,kind:'dtl-all-strategy-evaluation-readout',
        originalConditions:['80.e'],formed:false,status:'unknown',reason:String(reason).slice(0,180),
        canTrade:false,allStrategiesEvaluated:false,acceptanceRegistered:false,
        completeness:'pending-owner-ruling'});
      try{
        const {projectAllStrategyEvaluation}=require('./strategy-registry-coverage');
        const p=projectAllStrategyEvaluation({evaluations:evidence80de.leafEvaluations});
        if(!p||typeof p!=='object'||Array.isArray(p))return unknown('projection-contract-violation:not-an-object');
        if(p.schemaVersion!==1||p.kind!=='dtl-all-strategy-evaluation')return unknown('projection-contract-violation:schema-or-kind');
        if(!Array.isArray(p.originalConditions)||p.originalConditions.join()!=='80.e')return unknown('projection-contract-violation:originalConditions');
        if(p.formed!==true||p.canTrade!==false||p.allStrategiesIndependentlyVerified!==false||p.acceptanceRegistered!==false)return unknown('projection-contract-violation:invariants');
        if(p.completeness!=='pending-owner-ruling'||p.registryScope!=='source-enumerable-native-only')return unknown('projection-contract-violation:completeness-or-scope');
        if(!Array.isArray(p.rows)||!Number.isSafeInteger(p.declaredLeaves)||!Number.isSafeInteger(p.evaluated)||!Number.isSafeInteger(p.pendingOwnerRuling)||!Number.isSafeInteger(p.unknownNotSupplied))return unknown('projection-contract-violation:shape');
        const statuses=new Set(['evaluated-descriptive','pending-owner-ruling','unknown-not-supplied','unknown-duplicate-evaluation']);
        let evaluated=0,pending=0,unknownRows=0;
        for(const row of p.rows){
          if(!row||!statuses.has(row.status))return unknown('projection-contract-violation:row-status-enum');
          if(row.status==='evaluated-descriptive'){
            evaluated++;
            if(!/^[a-f0-9]{64}$/.test(row.evidenceHash)||typeof row.scope!=='string'||!row.scope.trim())return unknown('projection-contract-violation:evaluated-row-evidence');
          }else if(row.status==='pending-owner-ruling')pending++;
          else unknownRows++;
        }
        if(p.declaredLeaves!==p.rows.length||p.evaluated!==evaluated||p.pendingOwnerRuling!==pending||p.unknownNotSupplied!==unknownRows||p.evaluated+p.pendingOwnerRuling+p.unknownNotSupplied!==p.declaredLeaves||p.evaluated===p.declaredLeaves)return unknown('projection-contract-violation:count-inconsistent-or-all-evaluated');
        return p;
      }catch(e){return unknown('projection-call-failed:'+String(e?.message||'error'));}
    })(),
    runEvidence80p:require('./acceptance-ledger-validator').projectRunEvidenceTraceability({
      declaredConditionIds:Array.from({length:15},(_,i)=>'80.'+String.fromCharCode(97+i)),
      evidence:payload.finalEvaluationRunEvidence??[]}),
    // WB-105: the 80-ledger remaining diff (remainingLedgerDiff /
    // readLedgerProjection) had no production consumer beyond the module's own
    // CLI entry and tests. Reuse the existing read-only projection over the two
    // canonical ledger files here, under the same strict contract as the
    // producer; no new request, endpoint, timer, payload knob or write.
    ledgerDiffReadout:(()=>{
      const annotation='差集一致仅为只读描述性回执，不等于正式验收通过或台账可改；不自动修改 accepted、不构成交易或通知依据';
      const unknown=reason=>({schemaVersion:1,kind:'dtl-remaining-ledger-diff-readout',
        status:'unknown',reason:String(reason).slice(0,180),readOnly:true,
        autoModified:false,canTrade:false,acceptanceRegistered:false,
        scope:'dtl-80-ledger-remaining-diff-readonly',limitations:[annotation]});
      try{
        const p=require('./acceptance-ledger-validator').readLedgerProjection();
        if(!p||typeof p!=='object'||Array.isArray(p))return unknown('projection-contract-violation:not-an-object');
        const allowed=['schemaVersion','kind','canonicalValidator','totalConditions','unacceptedConditions',
          'remainingRows','missingFromRemaining','extraInRemaining','issues','consistent',
          'autoModified','canTrade','sourceFiles'];
        const keys=Object.keys(p);
        if(keys.length!==allowed.length||allowed.some(k=>!keys.includes(k)))return unknown('projection-contract-violation:top-level-allowlist');
        if(p.schemaVersion!==1||p.kind!=='dtl-remaining-ledger-diff')return unknown('projection-contract-violation:schema-or-kind');
        if(p.canonicalValidator!=='V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py')return unknown('projection-contract-violation:canonicalValidator');
        for(const k of ['totalConditions','unacceptedConditions','remainingRows'])
          if(!Number.isSafeInteger(p[k])||p[k]<0)return unknown('projection-contract-violation:'+k);
        const idArray=k=>Array.isArray(p[k])&&p[k].every(x=>typeof x==='string'&&x.trim().length>0)&&
          new Set(p[k]).size===p[k].length;
        if(!idArray('missingFromRemaining')||!idArray('extraInRemaining'))return unknown('projection-contract-violation:diff-id-arrays');
        const issueCode=/^(?:ledger-items-missing-or-empty|ledger-item-\d+-conditions-missing-or-empty|ledger-condition-malformed:\S+|ledger-condition-duplicate-id:\S+|ledger-conditions-empty|remaining-rows-missing|remaining-row-malformed|remaining-row-duplicate-id:\S+|ledger-file-unreadable:[A-Za-z0-9_.-]+)$/;
        if(!Array.isArray(p.issues)||!p.issues.every(x=>typeof x==='string'&&issueCode.test(x)))return unknown('projection-contract-violation:issue-code-shape');
        const clean=p.issues.length===0&&p.missingFromRemaining.length===0&&p.extraInRemaining.length===0;
        if(p.consistent!==clean)return unknown('projection-contract-violation:consistent-contradiction');
        // Two empty inputs agreeing with each other proves nothing (fail-closed).
        if(p.consistent===true&&(p.totalConditions===0||p.remainingRows===0))return unknown('projection-contract-violation:empty-input-consistent');
        if(p.autoModified!==false||p.canTrade!==false)return unknown('projection-contract-violation:invariants');
        if(!Array.isArray(p.sourceFiles)||p.sourceFiles.join()!=='acceptance-80.json,MUSE_REMAINING_96_20261213.json')return unknown('projection-contract-violation:sourceFiles');
        return {schemaVersion:1,kind:p.kind,totalConditions:p.totalConditions,
          unacceptedConditions:p.unacceptedConditions,remainingRows:p.remainingRows,
          missingFromRemaining:[...p.missingFromRemaining],extraInRemaining:[...p.extraInRemaining],
          issues:[...p.issues],consistent:p.consistent,autoModified:false,canTrade:false,
          readOnly:true,status:p.consistent?'consistent-descriptive':'unknown',
          scope:'dtl-80-ledger-remaining-diff-readonly',limitations:[annotation]};
      }catch(e){return unknown('projection-call-failed:'+String(e?.message||'error'));}
    })(),
    proofLimit:'只签80.d/e/j形成物被原workbench入口消费、所供历史窗逐叶真实引擎评价与环境格观测及缺口披露；不签27/28/31/41-49/51上游成熟、全部策略已独立验证、统计优势或数据/因子独立贡献。'};
  const eightPointFlow=buildEightPointEvidence({history,selectionEvidence,
    publicRuleForwardAudit,reconciliation,strategies,calendar,previousWatchStates,
    marketShockContext:payload.marketShockContext,watchJournal});
  return {schemaVersion:1,mode:'integrated-research',canTrade:false,verifiedLive:false,dataset:ds,calendar,
    backtest,paper:session.report,reconciliation,
    strategies,selectionEvidence,eightPointFlow,finalEvaluation80,
    ...(payload.includeStrategyComparison===true?{strategyComparison}:{}),
    ...(payload.eightCoreOpportunityResearch!==undefined?{eightCoreOpportunityReview}:{}),
    ...(periodStudy?{holdingPeriodComparison:periodStudy.comparison}:{}),
    ...(payload.validatePublicRules===true?{publicRuleForwardAudit}:{}),
    ...(payload.includeMultiWindowValidation===true?{multiWindowValidation}:{}),
    // DTL 32.h: caller-supplied pattern/index archives are stratified by the
    // pre-declared environment definition; absent archives stay absent.
    ...(payload.patternEnvironmentArchives!==undefined
      ?{patternEnvironmentQuality:projectPatternEnvironmentQuality(payload.patternEnvironmentArchives)}:{}),
    ...(payload.includeCostStress===true?{costStress}:{}),
    externalAcceptance:['供应商行情授权及对账','真实短信送达','生产HTTPS和跨机恢复','电脑手机真机验收']};
}
const {bind:bindRun}=require('../strategy/strategy-run');
module.exports={runCompleteWorkbench:bindRun(runCompleteWorkbench)};
