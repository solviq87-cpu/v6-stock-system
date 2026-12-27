// 运行链路编排（任务C）：takeover-01..06 接入实际业务链路，非孤立纯函数。
// 全系统链路：入口守卫(11权限/01跨日) → 行情融合(03融合/01主备/03涨速资金盘口)
//   → 池筛选(02池状态/01同批冲突隔离) → 形态6/十四条件/36规则(02证据三态)
//   → 雷达(03去重时效/02异动) → 模拟盘风控(04双账/集中度/T+1/涨跌停/回撤)
//   → 通知回执(08状态机) → 复盘学习(05窗口/防未来/证据) → 验收门禁(12不自签)
// 守卫贯穿：串股拒绝、时效15秒决策门、缺失显missing/unknown不填零不造数、
// 估算不冒充原生、双账冲突停显、模拟回包强制标注且不得作真实信号。
// 阈值口径：形态/十四/36 的 op+threshold 由调用方（主工程策略层）传入，
// 本编排只做覆盖核查与三态判定，不自创、不改策略阈值。
// 纯函数：now 必须注入，无隐式时钟/网络/写操作；不发通知、不写池、不下单。
import {pickFresher,dedupeBatch,classifyState,sessionPhase,crossDayGuard,rankSources} from './takeover-01.mjs';
import {poolState,judgeEvidence,combineEvidence,validateBars,dedupeMoves,moveFreshness,receiptTransition,uiState,acceptResponse} from './takeover-02.mjs';
import {fuseQuotes,calcSpeed,mainFundFlow,orderBook,radarEvents,decisionFresh,screenSources,FRESH,normalizeSourceId} from './takeover-03.mjs';
import {reconcileLedgers,concentration,canTradeView,sellableQty,limitFill,drawdown,riskAlert,tradeCost,positionPnL,signoffGate,acceptanceStats} from './takeover-04.mjs';
import {reviewWindows,hitRate,payoff,noLookahead,reviewEvidence,learningState,strategyHealth} from './takeover-05.mjs';
import {rolePermission,validateInput,maskSensitive,auditRecord} from './takeover-06.mjs';
import {PATTERNS6,POOLS22} from './muse-wiring-batch1.mjs';
import {C329_BINDINGS,dispatchBinding,permissionFor} from './muse-wiring-runtime.mjs';
import {registry} from './muse-wiring-registry.mjs';
import {payloadRejection,simulatedMarker,isNegativeBasisText} from './muse-wiring-state.mjs'; // 判定真源（死 import 已清）
import {stripSensitive} from './muse-wiring-sensitive.mjs';
import {adaptCoreChainHealth} from './muse-batch72-wire04.mjs';

const fin=v=>typeof v==='number'&&Number.isFinite(v);
const code6=c=>/^\d{6}$/.test(String(c??''));
// batch28a：导出阶段表冻结，外部 push 不得污染 verdict 判定（状态污染）。
export const PIPELINE_STAGES=Object.freeze(['guard','market','pool','evidence','radar','paper','notify','review','acceptance']);
// 判定口径（编排默认，待主工程确认）：candidate 须十四+36全hit、无unknown、
// 形态至少1 hit、行情新鲜、双账平衡、目标在池内。任一硬守卫失败=blocked；
// 证据judged miss=rejected；覆盖/判据缺失=incomplete。模拟数据上限 candidate-simulated。
export const VERDICT_POLICY=Object.freeze({requireFourteenHit:true,requireRules36Hit:true,
  requirePatternHit:true,requirePoolMembership:true,requireLedgerBalanced:true,decisionFreshMs:FRESH.decisionMs});

function stage(name,status,reasons,detail,trace){
  return {stage:name,status,reasons,detail,trace};
}

// batch23 M6：basis/evidence/source 无有意义非否定依据的证据项判
// unknown（batch22 口径 basis 无证据 unknown），不进 candidate 判定。
function basisOk(v,depth=0){
  if(depth>4)return false;
  if(typeof v==='string')return v.trim()!==''&&!isNegativeBasisText(v);
  if(Array.isArray(v))return v.some(x=>basisOk(x,depth+1));
  if(v instanceof Map)return [...v.values()].some(x=>basisOk(x,depth+1));
  if(v instanceof Set)return [...v].some(x=>basisOk(x,depth+1));
  if(v&&typeof v==='object')
    return ['note','reason','text','description','verdict','rule','name','detail']
      .some(k=>basisOk(v[k],depth+1));
  return false;
}
const hasBasis=i=>basisOk(i?.basis)||basisOk(i?.evidence)||basisOk(i?.source);

// 证据组覆盖核查：期望条数不足补 unknown，绝不以少判 hit；串股证据剔除并留痕。
function evidenceGroup(items,expected,code,now,label){
  const list=Array.isArray(items)?items:[];
  const foreign=list.filter(i=>i?.code!=null&&i.code!==code);
  // 证据完整性：须带目标 code、id 唯一、时点在决策前 1 天内；缺失/重复/陈旧一律 unknown
  const seenIds=new Set();
  let identityConflict=false;
  const own=list.filter(i=>{
    if(i?.code!==code)return false;
    const id=typeof i.id==='string'?i.id.trim():Number.isSafeInteger(i.id)?String(i.id):'';
    if(!id||seenIds.has(id)){identityConflict=true;return false;}
    seenIds.add(id);
    const t=typeof i.time==='number'?i.time:Date.parse(i.time??'');
    if(!Number.isFinite(t)||t>now||now-t>24*3600_000)return false;
    if(simulatedMarker(i))return false; // 模拟证据不计真实证据（上限 candidate-simulated 由顶层 simulated 判定）
    if(!hasBasis(i))return false; // batch23 M6 basis 缺失补 unknown 阻断 candidate
    return true;
  });
  const excess=Math.max(0,list.length-expected);
  const judged=judgeEvidence(own);
  const missingCount=Math.max(0,expected-judged.length);
  for(let i=0;i<missingCount;i++)judged.push({id:`${label}-missing-${i+1}`,status:'unknown',value:null,reason:'evidence-missing'});
  const look=noLookahead(own.filter(i=>i?.time!=null).map(i=>({name:i.id,time:i.time})),now);
  const counts={hit:0,miss:0,unknown:0};
  for(const j of judged)counts[j.status]=(counts[j.status]||0)+1;
  return {label,expected,provided:list.length,excess,identityConflict,foreignDropped:foreign.length,
    counts,combined:(look.ok&&!excess)?combineEvidence(judged):'unknown',
    lookaheadOk:look.ok,items:judged};
}

export function runPipeline(input={},opts={}){
  // batch78: null/数组/标量输入此前抛错,应如实 blocked 不崩链
  if(!input||typeof input!=='object'||Array.isArray(input))input={};
  if(!opts||typeof opts!=='object'||Array.isArray(opts))opts={};
  // 硬门不可配置关闭：opts 只能收紧时效，不能放宽 require*
  const policy={...VERDICT_POLICY,
    decisionFreshMs:Math.min(VERDICT_POLICY.decisionFreshMs,
      fin(opts?.decisionFreshMs)&&opts.decisionFreshMs>0?opts.decisionFreshMs:VERDICT_POLICY.decisionFreshMs)};
  const traceAll=[];
  const stages={};
  const now=fin(input.now)&&Number.isFinite(new Date(input.now).getTime())?input.now:null;
  const code=input.code;
  const provenance=input?.provenance; // 'real' | 'simulated'，缺失即阻断（防模拟冒充真实）
  // H6 模拟扫描覆盖 book/trades/series/primary/backup/order（任一模拟
  // 输入上限 candidate-simulated，不因 provenance 自报 real 放行）
  const simulated=provenance==='simulated'||simulatedMarker({q:input?.quotes,e:[input?.patterns,input?.fourteen,input?.rules36],p:input?.pools,l:[input?.ledgerA,input?.ledgerB],r:input?.radar,b:input?.bars,pos:input?.positions,acct:input?.account,book:input?.book,trades:input?.trades,series:input?.series,primary:input?.primary,backup:input?.backup,order:input?.order,
    // batch26a H2：response/market/pool/sourcesMeta 模拟同样上限 candidate-simulated
    resp:input?.response,mkt:input?.market,pool:input?.pool,srcMeta:input?.sourcesMeta,
    ntf:input?.notify,revEv:input?.reviewEvidence,revFeat:input?.reviewFeatures,sector:input?.sectorNative,fundamentals:input?.fundamentalsNative,technical:input?.technicalNative,oscillators:input?.oscillatorsNative,volatility:input?.volatilityNative,returns:input?.returnsNative,pricePosition:input?.pricePositionNative,volumeStructure:input?.volumeStructureNative,gapStructure:input?.gapStructureNative,candleStructure:input?.candleStructureNative,costStructure:input?.costStructureNative,trendStrength:input?.trendStrengthNative,moneyFlowIndex:input?.moneyFlowIndexNative,accumulation:input?.accumulationNative,cciWilliams:input?.cciWilliamsNative,ichimoku:input?.ichimokuNative,parabolicSar:input?.parabolicSarNative,aroon:input?.aroonNative,vortex:input?.vortexNative,chaikin:input?.chaikinNative,ultimateOscillator:input?.ultimateOscillatorNative,keltner:input?.keltnerNative,patterns6:input?.patterns6Native,radarOffline:input?.radarOfflineNative,fourteenRecheck:input?.fourteenRecheckNative,paperEquity:input?.paperEquityNative,mtf:input?.multiTimeframeNative,strategyEvidence:input?.strategyEvidence});

  // ---- 0 入口守卫：输入/权限/跨日/时段/回包身份 ----
  {
    const reasons=[];const trace=[];
    const vi=validateInput({code,date:input?.targetDay});trace.push('takeover-06:validateInput');
    if(!code6(code)||!Array.isArray(input.quotes))reasons.push('code-or-quotes-invalid');
    if(!vi.ok)reasons.push('input-invalid:'+vi.errors.join(','));
    if(!fin(now))reasons.push('now-missing:决策时点未注入');
    if(provenance!=='real'&&provenance!=='simulated')reasons.push('provenance-missing:数据来源未标注（real/simulated），防模拟冒充真实');
    const perm=rolePermission(input?.role,'read'); // 角色缺失=unknown 默认拒绝，不默认 viewtrace.push('takeover-06:rolePermission');
    if(!perm.allowed)reasons.push('permission-denied:'+perm.reason);
    // batch22 H5：决策时点 now 的上海日期须=目标日（次日 now+次日报价
    // 不冒充目标日信号）
    if(fin(now)&&input?.targetDay){
      let nowDay=null;
      try{nowDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date(now));}catch{}
      if(nowDay&&nowDay!==String(input.targetDay).slice(0,10))
        reasons.push('now-day-mismatch:决策时点日期≠目标日');
    }
    const cd=crossDayGuard({dataDay:input?.dataDay,targetDay:input?.targetDay,isTradingDay:input?.isTradingDay});
    trace.push('takeover-01:crossDayGuard');
    if(!cd.allow)reasons.push('cross-day:'+cd.reason);
    const phase=sessionPhase({isTradingDay:input?.isTradingDay,minutes:input?.minutes});
    if(!['morning','afternoon','call-auction'].includes(phase))
      reasons.push('session-'+phase+':非交易时段/时段未知不得下信号');
    trace.push('takeover-01:sessionPhase');
    const rej=payloadRejection(input?.response)||payloadRejection(input?.market)||payloadRejection(input?.pool);
    if(rej)reasons.push('payload-'+rej+':回包拒绝/锁定/过期不得报正常');
    if(input?.request&&input?.response){
      trace.push('takeover-02:acceptResponse');
      if(!acceptResponse(input.request,input.response))reasons.push('response-identity-mismatch:回包requestId/code不一致，防串股旧包覆盖');
    }
    stages.guard=stage('guard',reasons.length?'blocked':'ok',reasons,
      {code:code??null,provenance:provenance??null,simulated,phase,permission:perm},trace);
    traceAll.push(...trace);
  }
  const guardBlocked=stages.guard.status==='blocked';

  // ---- 1 行情融合 ----
  let fused=null,newestAt=null,multiTimeframeNative=null;
  {
    const trace=[];const reasons=[];
    if(guardBlocked){stages.market=stage('market','skipped',['guard-blocked'],{},trace);}
    else{
      let screened=null;let acceptedSourceIds=null;
      if(Array.isArray(input.sourcesMeta)){
        screened=screenSources(input.sourcesMeta);trace.push('takeover-03:screenSources');
        const ranked=rankSources(screened.accepted.map(s=>({id:s.id,...(s.quality||{})})));
        trace.push('takeover-01:rankSources');
        // batch21 A-H5：有 sourcesMeta 只用 accepted 白名单（归一别名），
        // 未登记/被拒源一律不用，同源别名不计独立源。
        acceptedSourceIds=new Set(screened.accepted.map(x=>normalizeSourceId(x.id)));
        screened={accepted:screened.accepted.map(s=>s.id),rejected:screened.rejected,
          ranked:ranked.map(r=>({id:r.id,score:r.score}))};
      }
      const sourceAllowed=q=>acceptedSourceIds===null||
        acceptedSourceIds.has(normalizeSourceId(q?.source??q?.sourceId??''));
      // 收紧单条报价门限时，在融合前过滤，不能用被拒报价刷新时钟。
      const usableQuotes=input.quotes.filter(q=>sourceAllowed(q)&&
        (policy.decisionFreshMs===FRESH.decisionMs||now-q?.at<=policy.decisionFreshMs));
      const droppedRejectedQuotes=(input.quotes||[]).length-usableQuotes.length;
      fused=fuseQuotes(usableQuotes,now,fin(input.tolPct)&&input.tolPct>0?Math.min(input.tolPct,0.5):0.5,code); // M6 tolPct 上限 0.5
      trace.push('takeover-03:fuseQuotes');
      const ats=usableQuotes.filter(q=>q?.code===code&&fin(q.at)&&q.at<=now&&
        !payloadRejection(q)&&fin(q.price)&&q.price>0&&fused.sources?.includes(q.source)).map(q=>q.at);
      newestAt=ats.length?Math.max(...ats):null;
      const fresh=newestAt!=null&&decisionFresh(newestAt,now);
      trace.push('takeover-03:decisionFresh');
      let primaryPick=null;
      if(input.primary||input.backup){
        const usablePrimary=(input.primary&&(input.primary.source??input.primary.sourceId)==null&&acceptedSourceIds!==null)?null:sourceAllowed(input.primary)?input.primary:null;
        const usableBackup=(input.backup&&(input.backup.source??input.backup.sourceId)==null&&acceptedSourceIds!==null)?null:sourceAllowed(input.backup)?input.backup:null;
        primaryPick=pickFresher(usablePrimary,usableBackup,now);
        trace.push('takeover-01:pickFresher');
        if(primaryPick.value&&primaryPick.value.code!==code)reasons.push('primary-backup-cross-stock');
        if(!primaryPick.value&&!simulatedMarker(input.primary)&&!simulatedMarker(input.backup))
          reasons.push('primary-backup:'+primaryPick.reason);
      }
      // 中风险：series/trades 异股行不进涨速/主力资金计算
      const ownSeries=(input.series||[]).filter(x=>x?.code===code); // M6 series 须带目标 code
      const ownTrades=(input.trades||[]).filter(x=>x?.code==null||x.code===code);
      if(ownSeries.length!==(input.series||[]).length)reasons.push('series-cross-stock-dropped');
      if(ownTrades.length!==(input.trades||[]).length)reasons.push('trades-cross-stock-dropped');
      const speed=calcSpeed(ownSeries,input.speedWindowMs??60000,now);
      trace.push('takeover-03:calcSpeed');
      const fund=mainFundFlow(ownTrades,input.largeThreshold??null);
      // 第二十五轮：原生主力资金证据（新浪 MoneyFlow），与逐笔估算分开；
      // 异股/异日不进证据，不升级裁决。
      const ff=input.fundFlowNative;
      const fundNative=(ff&&ff.code===code&&ff.date===(input.targetDay??ff.date)&&fin(ff.netAmountYuan))
        ?{netAmountYuan:ff.netAmountYuan,netRatio:ff.netRatio??null,r0NetYuan:ff.r0NetYuan??null,r1NetYuan:ff.r1NetYuan??null,date:ff.date,timePrecision:ff.timePrecision??'date',definition:ff.definition??null,kind:ff.kind??'vendor-calculated',source:ff.source??null,checks:ff.checks??null,raw:ff.raw??null}:null;
      if(ff&&!fundNative)reasons.push('fundflow-native-mismatch:厂商计算主力资金异股或异日已隔离');
      if(fundNative)trace.push('sina-moneyflow:fundFlowNative');
      // 第二十六轮：板块异动原生证据（新浪行业，回包无日期）。只认
      // native+sina-industry+形状完整，异源/模拟已由 simulated 扫描
      // 上限；无时点不升级裁决，形状不符隔离并记 reason。
      const sb=input.sectorNative;
      const sectorNative=(sb&&sb.status==='ok'&&sb.kind==='native'&&sb.source==='sina-industry'&&sb.date==null&&fin(sb.boardCount)&&sb.boardCount>=10&&fin(sb.top?.changePct)&&fin(sb.bottom?.changePct)&&sb.top.changePct>=sb.bottom.changePct&&fin(sb.up)&&fin(sb.down)&&fin(sb.flat)&&sb.up+sb.down+sb.flat===sb.boardCount)
        ?{boardCount:sb.boardCount,up:sb.up??null,down:sb.down??null,top:sb.top,bottom:sb.bottom,kind:'native',source:sb.source,date:null}:null;
      if(sb&&!sectorNative)reasons.push('sector-native-mismatch:板块异动证据形状/来源不符已隔离');
      if(sectorNative){trace.push('sina-industry:sectorNative');reasons.push('sector-undated:板块回包无日期,不作当日信号依据');}
      // 第二十七轮：大盘指数原生证据（新浪三指数）。只认 native+
      // sina-index+三指数齐全+同日(targetDay)，异日/异源隔离，
      // 只作市场环境证据不升级裁决。
      const ix=input.indexNative;
      const indexNative=(ix&&ix.status==='ok'&&ix.kind==='native'&&ix.source==='sina-index'&&ix.date===(input.targetDay??ix.date)&&Array.isArray(ix.indexes)&&ix.indexes.length===3&&ix.indexes.every(i=>i&&i.date===ix.date&&fin(i.price)&&i.price>0&&fin(i.changePct)))
        ?{date:ix.date,indexes:ix.indexes.map(i=>({key:i.key,name:i.name,price:i.price,changePct:i.changePct,time:i.time})),kind:'native',source:ix.source}:null;
      if(ix&&!indexNative)reasons.push('index-native-mismatch:大盘指数证据形状/日期/来源不符已隔离');
      if(indexNative)trace.push('sina-index:indexNative');
      // 第二十九轮：财务关键指标原生证据（新浪 gjzb 最新报告，厂商
      // 计算）。只认 vendor-calculated+sina-finance-gjzb+本股+发布日
      // 不晚于 targetDay+核心指标齐全，异股/未来发布/异源隔离，
      // 只作基本面证据不升级裁决。
      const fm=input.fundamentalsNative;
      const fundamentalsNative=(fm&&fm.status==='ok'&&fm.kind==='vendor-calculated'&&fm.source==='sina-finance-gjzb'&&fm.code===code&&typeof fm.publishDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(fm.publishDate)&&fm.publishDate<=(input.targetDay??fm.publishDate)&&typeof fm.periodEnd==='string'&&fm.periodEnd<fm.publishDate&&fin(fm.metrics?.epsBasicYuan?.value)&&fin(fm.metrics?.roeWeightedPct?.value)&&fin(fm.metrics?.revenueYuan?.value)&&fin(fm.metrics?.netProfitParentYuan?.value))
        ?{periodEnd:fm.periodEnd,publishDate:fm.publishDate,audit:fm.audit??null,metrics:fm.metrics,checks:fm.checks??null,kind:'vendor-calculated',source:fm.source,code:fm.code}:null;
      if(fm&&!fundamentalsNative)reasons.push('fundamentals-native-mismatch:财务指标证据形状/日期/来源不符已隔离');
      if(fundamentalsNative)trace.push('sina-finance-gjzb:fundamentalsNative');
      // 第三十轮：日线技术指标自行计算证据。只认 calculated+
      // daily-bars-calculated+本股+末根日=targetDay，异股/异日/异源
      // 隔离，只作技术证据不升级裁决；MA 可为 null（样本不足）。
      const tc=input.technicalNative;
      const technicalNative=(tc&&tc.status==='ok'&&tc.kind==='calculated'&&tc.source==='daily-bars-calculated'&&tc.code===code&&tc.date===(input.targetDay??tc.date)&&fin(tc.bars)&&tc.bars>=1&&['ma5','ma10','ma20','ma60','high20','low20'].every(k=>tc[k]==null||(fin(tc[k])&&tc[k]>0&&tc[k]<=1e6))&&(tc.deviation20Pct==null||(fin(tc.deviation20Pct)&&tc.deviation20Pct>-100))&&(tc.volRatio5==null||(fin(tc.volRatio5)&&tc.volRatio5>=0))&&(tc.high20==null||tc.low20==null||tc.high20>=tc.low20)&&(tc.upStreak==null||(Number.isInteger(tc.upStreak)&&tc.upStreak>=0&&tc.upStreak<=tc.bars)))
        ?{date:tc.date,bars:tc.bars,ma5:tc.ma5??null,ma10:tc.ma10??null,ma20:tc.ma20??null,ma60:tc.ma60??null,deviation20Pct:tc.deviation20Pct??null,high20:tc.high20??null,low20:tc.low20??null,volRatio5:tc.volRatio5??null,upStreak:tc.upStreak??null,kind:'calculated',source:tc.source,adjust:tc.adjust??null,code:tc.code}:null;
      if(tc&&!technicalNative)reasons.push('technical-native-mismatch:技术指标证据形状/日期/来源不符已隔离');
      if(technicalNative)trace.push('daily-bars-calculated:technicalNative');
      // batch45: RSI/MACD/KDJ 自行计算证据,只认 calculated+本股+末根日,
      // 值域校验防伪造(RSI/K/D 0-100,J 可越界但有限),不升级裁决。
      const oc=input.oscillatorsNative;
      const oscillatorsNative=(oc&&oc.status==='ok'&&oc.kind==='calculated'&&oc.source==='daily-bars-oscillators'&&oc.code===code&&oc.date===(input.targetDay??oc.date)&&fin(oc.bars)&&oc.bars>=1&&['rsi14','k','d'].every(k=>oc[k]==null||(fin(oc[k])&&oc[k]>=0&&oc[k]<=100))&&(oc.j==null||(fin(oc.j)&&oc.j>=-100&&oc.j<=200))&&['macdDif','macdDea','macdHist'].every(k=>oc[k]==null||(fin(oc[k])&&Math.abs(oc[k])<=1e6))&&(oc.macdHist==null||oc.macdDif==null||oc.macdDea==null||Math.abs(oc.macdHist-2*(oc.macdDif-oc.macdDea))<1e-6)&&(oc.j==null||oc.k==null||oc.d==null||Math.abs(oc.j-(3*oc.k-2*oc.d))<1e-6))
        ?{date:oc.date,bars:oc.bars,rsi14:oc.rsi14??null,macdDif:oc.macdDif??null,macdDea:oc.macdDea??null,macdHist:oc.macdHist??null,k:oc.k??null,d:oc.d??null,j:oc.j??null,kind:'calculated',source:oc.source,adjust:oc.adjust??null,code:oc.code}:null;
      if(oc&&!oscillatorsNative)reasons.push('oscillators-native-mismatch:动量指标证据形状/日期/来源不符已隔离');
      if(oscillatorsNative)trace.push('daily-bars-oscillators:oscillatorsNative');
      // batch46: ATR/布林/高低距离自行计算证据,只认 calculated+本股+
      // 末根日,自洽校验(上轨>=中轨>=下轨,带宽/%B 与轨距一致,
      // 高>=低,距离符号与高低一致),不升级裁决。
      const vo=input.volatilityNative;
      const volatilityNative=(vo&&vo.status==='ok'&&vo.kind==='calculated'&&vo.source==='daily-bars-volatility'&&vo.code===code&&vo.date===(input.targetDay??vo.date)&&fin(vo.bars)&&vo.bars>=1&&(vo.atr14==null||(fin(vo.atr14)&&vo.atr14>=0&&vo.atr14<=1e6))&&(vo.atrPct==null||(fin(vo.atrPct)&&vo.atrPct>=0&&vo.atrPct<=1e4))&&['bollMid','bollUpper','high20','low20','high60','low60'].every(k=>vo[k]==null||(fin(vo[k])&&vo[k]>0&&vo[k]<=1e6))&&(vo.bollLower==null||(fin(vo.bollLower)&&vo.bollLower>=-1e6&&vo.bollLower<=1e6))&&(vo.bollPctB==null||(fin(vo.bollPctB)&&vo.bollPctB>=-10&&vo.bollPctB<=10))&&(vo.bollBandwidthPct==null||(fin(vo.bollBandwidthPct)&&vo.bollBandwidthPct>=0&&vo.bollBandwidthPct<=1e4))&&['distHigh20Pct','distLow20Pct','distHigh60Pct','distLow60Pct'].every(k=>vo[k]==null||(fin(vo[k])&&vo[k]>-100&&vo[k]<=1e4))&&(vo.bollUpper==null||vo.bollMid==null||vo.bollLower==null||(vo.bollUpper>=vo.bollMid&&vo.bollMid>=vo.bollLower&&Math.abs((vo.bollUpper+vo.bollLower)/2-vo.bollMid)<1e-6))&&(vo.bollBandwidthPct==null||vo.bollUpper==null||vo.bollLower==null||vo.bollMid==null||Math.abs(vo.bollBandwidthPct-(vo.bollUpper-vo.bollLower)/vo.bollMid*100)<1e-6)&&(vo.high20==null||vo.low20==null||vo.high20>=vo.low20)&&(vo.high60==null||vo.low60==null||vo.high60>=vo.low60)&&(vo.distHigh20Pct==null||vo.distHigh20Pct<=1e-9)&&(vo.distLow20Pct==null||vo.distLow20Pct>=-1e-9)&&(vo.distHigh60Pct==null||vo.distHigh60Pct<=1e-9)&&(vo.distLow60Pct==null||vo.distLow60Pct>=-1e-9)&&(vo.atr14==null||vo.atrPct==null||(vo.atr14===0)===(vo.atrPct===0))&&(vo.bollBandwidthPct==null||vo.bollBandwidthPct!==0||vo.bollPctB==null)&&(vo.bollBandwidthPct==null||vo.bollBandwidthPct===0||vo.bollPctB!=null))
        ?{date:vo.date,bars:vo.bars,atr14:vo.atr14??null,atrPct:vo.atrPct??null,bollMid:vo.bollMid??null,bollUpper:vo.bollUpper??null,bollLower:vo.bollLower??null,bollPctB:vo.bollPctB??null,bollBandwidthPct:vo.bollBandwidthPct??null,high20:vo.high20??null,low20:vo.low20??null,distHigh20Pct:vo.distHigh20Pct??null,distLow20Pct:vo.distLow20Pct??null,high60:vo.high60??null,low60:vo.low60??null,distHigh60Pct:vo.distHigh60Pct??null,distLow60Pct:vo.distLow60Pct??null,kind:'calculated',source:vo.source,adjust:vo.adjust??null,code:vo.code}:null;
      if(vo&&!volatilityNative)reasons.push('volatility-native-mismatch:波动指标证据形状/日期/来源不符已隔离');
      if(volatilityNative)trace.push('daily-bars-volatility:volatilityNative');
      // batch47: 收益/回撤自行计算证据,只认 calculated+本股+末根日,
      // 自洽校验(回撤<=0,current>=max,上涨占比0-100,收益>-100),
      // 不升级裁决。
      const rt=input.returnsNative;
      const returnsNative=(rt&&rt.status==='ok'&&rt.kind==='calculated'&&rt.source==='daily-bars-returns'&&rt.code===code&&rt.date===(input.targetDay??rt.date)&&fin(rt.bars)&&rt.bars>=1&&['ret5Pct','ret10Pct','ret20Pct','ret60Pct'].every(k=>rt[k]==null||(fin(rt[k])&&rt[k]>-100&&rt[k]<=1e4))&&['maxDrawdown60Pct','currentDrawdown60Pct'].every(k=>rt[k]==null||(fin(rt[k])&&rt[k]>-100&&rt[k]<=0))&&(rt.upDayRatio20Pct==null||(fin(rt.upDayRatio20Pct)&&rt.upDayRatio20Pct>=0&&rt.upDayRatio20Pct<=100&&Math.abs(rt.upDayRatio20Pct/5-Math.round(rt.upDayRatio20Pct/5))<1e-9))&&(rt.maxDrawdown60Pct==null||rt.currentDrawdown60Pct==null||rt.currentDrawdown60Pct>=rt.maxDrawdown60Pct-1e-9)&&((rt.maxDrawdown60Pct==null)===(rt.currentDrawdown60Pct==null)))
        ?{date:rt.date,bars:rt.bars,ret5Pct:rt.ret5Pct??null,ret10Pct:rt.ret10Pct??null,ret20Pct:rt.ret20Pct??null,ret60Pct:rt.ret60Pct??null,maxDrawdown60Pct:rt.maxDrawdown60Pct??null,currentDrawdown60Pct:rt.currentDrawdown60Pct??null,upDayRatio20Pct:rt.upDayRatio20Pct??null,kind:'calculated',source:rt.source,adjust:rt.adjust??null,code:rt.code}:null;
      if(rt&&!returnsNative)reasons.push('returns-native-mismatch:收益回撤证据形状/日期/来源不符已隔离');
      if(returnsNative)trace.push('daily-bars-returns:returnsNative');
      // batch48: 价格位置自行计算证据,只认 calculated+本股+末根日,
      // 自洽校验(pos 0-100,distHigh<=0,distLow>=0,天数0-59整数且
      // 与 dist 同有同无),不升级裁决。
      const pp=input.pricePositionNative;
      const pricePositionNative=(pp&&pp.status==='ok'&&pp.kind==='calculated'&&pp.source==='daily-bars-price-position'&&pp.code===code&&pp.date===(input.targetDay??pp.date)&&fin(pp.bars)&&pp.bars>=1&&['pos20Pct','pos60Pct'].every(k=>pp[k]==null||(fin(pp[k])&&pp[k]>=0&&pp[k]<=100))&&(pp.distHigh60Pct==null||(fin(pp.distHigh60Pct)&&pp.distHigh60Pct>-100&&pp.distHigh60Pct<=1e-9))&&(pp.distLow60Pct==null||(fin(pp.distLow60Pct)&&pp.distLow60Pct>=-1e-9&&pp.distLow60Pct<=1e4))&&['daysSinceHigh60','daysSinceLow60'].every(k=>pp[k]==null||(Number.isInteger(pp[k])&&pp[k]>=0&&pp[k]<=59))&&((pp.distHigh60Pct==null)===(pp.daysSinceHigh60==null))&&((pp.distLow60Pct==null)===(pp.daysSinceLow60==null))&&((pp.pos60Pct==null)===(pp.distHigh60Pct==null))&&(pp.bars>=60||(pp.pos60Pct==null&&pp.distHigh60Pct==null&&pp.distLow60Pct==null&&pp.daysSinceHigh60==null&&pp.daysSinceLow60==null))&&(pp.bars>=20||pp.pos20Pct==null))
        ?{date:pp.date,bars:pp.bars,pos20Pct:pp.pos20Pct??null,pos60Pct:pp.pos60Pct??null,distHigh60Pct:pp.distHigh60Pct??null,distLow60Pct:pp.distLow60Pct??null,daysSinceHigh60:pp.daysSinceHigh60??null,daysSinceLow60:pp.daysSinceLow60??null,kind:'calculated',source:pp.source,adjust:pp.adjust??null,code:pp.code}:null;
      if(pp&&!pricePositionNative)reasons.push('price-position-native-mismatch:价格位置证据形状/日期/来源不符已隔离');
      if(pricePositionNative)trace.push('daily-bars-price-position:pricePositionNative');
      // batch49: 量价结构自行计算证据,只认 calculated+本股+末根日,
      // 自洽校验(占比同有同无且和=100,天数和=20,ratio=均量商,
      // 样本门联动),不升级裁决。
      const vs=input.volumeStructureNative;
      const volumeStructureNative=(vs&&vs.status==='ok'&&vs.kind==='calculated'&&vs.source==='daily-bars-volume-structure'&&vs.code===code&&vs.date===(input.targetDay??vs.date)&&fin(vs.bars)&&vs.bars>=1&&['avgVolume5','avgVolumePrior15'].every(k=>vs[k]==null||(fin(vs[k])&&vs[k]>=0&&vs[k]<=1e10))&&(vs.vol5vs20Ratio==null||(fin(vs.vol5vs20Ratio)&&vs.vol5vs20Ratio>=0&&vs.vol5vs20Ratio<=1e6))&&['upVolShare20Pct','downVolShare20Pct','flatVolShare20Pct'].every(k=>vs[k]==null||(fin(vs[k])&&vs[k]>=0&&vs[k]<=100))&&['upDays20','downDays20','flatDays20'].every(k=>vs[k]==null||(Number.isInteger(vs[k])&&vs[k]>=0&&vs[k]<=20))&&((vs.upVolShare20Pct==null)===(vs.downVolShare20Pct==null))&&((vs.upVolShare20Pct==null)===(vs.flatVolShare20Pct==null))&&(vs.upVolShare20Pct==null||Math.abs(vs.upVolShare20Pct+vs.downVolShare20Pct+vs.flatVolShare20Pct-100)<1e-6)&&((vs.upDays20==null)===(vs.downDays20==null))&&((vs.upDays20==null)===(vs.flatDays20==null))&&(vs.upDays20==null||vs.upDays20+vs.downDays20+vs.flatDays20===20)&&((vs.avgVolume5==null)===(vs.avgVolumePrior15==null))&&(vs.vol5vs20Ratio==null||(vs.avgVolumePrior15>0&&Math.abs(vs.vol5vs20Ratio-vs.avgVolume5/vs.avgVolumePrior15)<1e-9))&&(vs.avgVolumePrior15==null||vs.avgVolumePrior15!==0||vs.vol5vs20Ratio==null)&&(vs.bars>=20||(vs.avgVolume5==null&&vs.avgVolumePrior15==null&&vs.vol5vs20Ratio==null))&&(vs.bars>=21||(vs.upVolShare20Pct==null&&vs.downVolShare20Pct==null&&vs.flatVolShare20Pct==null&&vs.upDays20==null&&vs.downDays20==null&&vs.flatDays20==null))&&(vs.upDays20==null||vs.bars>=21)&&(vs.bars<21||vs.upDays20!=null)&&(vs.bars<20||vs.avgVolume5!=null)&&(vs.upDays20!==0||vs.upVolShare20Pct==null||vs.upVolShare20Pct===0)&&(vs.downDays20!==0||vs.downVolShare20Pct==null||vs.downVolShare20Pct===0)&&(vs.flatDays20!==0||vs.flatVolShare20Pct==null||vs.flatVolShare20Pct===0))
        ?{date:vs.date,bars:vs.bars,avgVolume5:vs.avgVolume5??null,avgVolumePrior15:vs.avgVolumePrior15??null,vol5vs20Ratio:vs.vol5vs20Ratio??null,upVolShare20Pct:vs.upVolShare20Pct??null,downVolShare20Pct:vs.downVolShare20Pct??null,flatVolShare20Pct:vs.flatVolShare20Pct??null,upDays20:vs.upDays20??null,downDays20:vs.downDays20??null,flatDays20:vs.flatDays20??null,kind:'calculated',source:vs.source,adjust:vs.adjust??null,code:vs.code}:null;
      if(vs&&!volumeStructureNative)reasons.push('volume-structure-native-mismatch:量价结构证据形状/日期/来源不符已隔离');
      if(volumeStructureNative)trace.push('daily-bars-volume-structure:volumeStructureNative');
      // batch50(并行线A): 开盘跳空结构自行计算证据,只认
      // calculated+本股+末根日,自洽校验(计数0-20合计<=20,
      // 最大上>=0/最大下<=0且与计数同有同无,lastGap与最大
      // 方向幅度一致,bars<21全null),不升级裁决。
      const gs=input.gapStructureNative;
      const gapStructureNative=(gs&&gs.status==='ok'&&gs.kind==='calculated'&&gs.source==='daily-bars-gap-structure'&&gs.code===code&&gs.date===(input.targetDay??gs.date)&&fin(gs.bars)&&gs.bars>=1&&['gapUpCount20','gapDownCount20'].every(k=>gs[k]==null||(Number.isInteger(gs[k])&&gs[k]>=0&&gs[k]<=20))&&((gs.gapUpCount20==null)===(gs.gapDownCount20==null))&&(gs.gapUpCount20==null||gs.gapUpCount20+gs.gapDownCount20<=20)&&(gs.lastGapPct==null||(fin(gs.lastGapPct)&&gs.lastGapPct>=-50&&gs.lastGapPct<=50))&&(gs.maxGapUp20Pct==null||(fin(gs.maxGapUp20Pct)&&gs.maxGapUp20Pct>0&&gs.maxGapUp20Pct<=50))&&(gs.maxGapDown20Pct==null||(fin(gs.maxGapDown20Pct)&&gs.maxGapDown20Pct<0&&gs.maxGapDown20Pct>=-50))&&((gs.maxGapUp20Pct==null)===(gs.gapUpCount20==null||gs.gapUpCount20===0))&&((gs.maxGapDown20Pct==null)===(gs.gapDownCount20==null||gs.gapDownCount20===0))&&((gs.lastGapPct==null)===(gs.gapUpCount20==null))&&(gs.lastGapPct==null||gs.lastGapPct<=0||(gs.maxGapUp20Pct!==null&&gs.lastGapPct<=gs.maxGapUp20Pct+1e-9))&&(gs.lastGapPct==null||gs.lastGapPct>=0||(gs.maxGapDown20Pct!==null&&gs.lastGapPct>=gs.maxGapDown20Pct-1e-9))&&(gs.bars>=21||(gs.gapUpCount20==null&&gs.gapDownCount20==null&&gs.lastGapPct==null&&gs.maxGapUp20Pct==null&&gs.maxGapDown20Pct==null))&&(gs.bars<21||(gs.gapUpCount20!==null&&gs.gapDownCount20!==null&&gs.lastGapPct!==null)))
        ?{date:gs.date,bars:gs.bars,gapUpCount20:gs.gapUpCount20??null,gapDownCount20:gs.gapDownCount20??null,lastGapPct:gs.lastGapPct??null,maxGapUp20Pct:gs.maxGapUp20Pct??null,maxGapDown20Pct:gs.maxGapDown20Pct??null,kind:'calculated',source:gs.source,adjust:gs.adjust??null,code:gs.code}:null;
      if(gs&&!gapStructureNative)reasons.push('gap-structure-native-mismatch:跳空结构证据形状/日期/来源不符已隔离');
      if(gapStructureNative)trace.push('daily-bars-gap-structure:gapStructureNative');
      // batch53: K线实体影线结构自行计算证据,只认 calculated+
      // 本股+末根日,自洽校验(三占比同有同无且和=100,收盘位置
      // 介于下影与下影+实体之间,阳阴平和=20,零振幅天数联动,
      // 末根方向与实体/收盘位置一致,bars<20全null),不升级裁决。
      const cs=input.candleStructureNative;
      const candleStructureNative=(cs&&cs.status==='ok'&&cs.kind==='calculated'&&cs.source==='daily-bars-candle-structure'&&cs.code===code&&cs.date===(input.targetDay??cs.date)&&fin(cs.bars)&&cs.bars>=1&&['rangedDays20','zeroRangeDays20','upCandleCount20','downCandleCount20','flatCandleCount20'].every(k=>cs[k]==null||(Number.isInteger(cs[k])&&cs[k]>=0&&cs[k]<=20))&&['bodyShare20Pct','upperShadowShare20Pct','lowerShadowShare20Pct','closePos20Pct','lastBodyPct','lastClosePosPct'].every(k=>cs[k]==null||(fin(cs[k])&&cs[k]>=0&&cs[k]<=100))&&((cs.bodyShare20Pct==null)===(cs.upperShadowShare20Pct==null))&&((cs.bodyShare20Pct==null)===(cs.lowerShadowShare20Pct==null))&&((cs.bodyShare20Pct==null)===(cs.closePos20Pct==null))&&(cs.bodyShare20Pct==null||Math.abs(cs.bodyShare20Pct+cs.upperShadowShare20Pct+cs.lowerShadowShare20Pct-100)<1e-6)&&(cs.closePos20Pct==null||(cs.closePos20Pct>=cs.lowerShadowShare20Pct-1e-9&&cs.closePos20Pct<=cs.lowerShadowShare20Pct+cs.bodyShare20Pct+1e-9))&&((cs.upCandleCount20==null)===(cs.downCandleCount20==null))&&((cs.upCandleCount20==null)===(cs.flatCandleCount20==null))&&(cs.upCandleCount20==null||cs.upCandleCount20+cs.downCandleCount20+cs.flatCandleCount20===20)&&((cs.rangedDays20==null)===(cs.zeroRangeDays20==null))&&(cs.rangedDays20==null||cs.rangedDays20+cs.zeroRangeDays20===20)&&(cs.rangedDays20===null||cs.rangedDays20>0||cs.bodyShare20Pct==null)&&(cs.rangedDays20===null||cs.rangedDays20===0||cs.bodyShare20Pct!==null)&&(cs.flatCandleCount20==null||cs.zeroRangeDays20==null||cs.flatCandleCount20>=cs.zeroRangeDays20)&&(cs.upCandleCount20==null||cs.rangedDays20==null||cs.upCandleCount20+cs.downCandleCount20<=cs.rangedDays20)&&(['up','down','flat',null].includes(cs.lastDirection??null))&&((cs.lastDirection==null)===(cs.upCandleCount20==null))&&((cs.lastBodyPct==null)===(cs.lastClosePosPct==null))&&(cs.lastBodySignedPct==null||(fin(cs.lastBodySignedPct)&&cs.lastBodySignedPct>=-100&&cs.lastBodySignedPct<=100))&&((cs.lastBodyPct==null)===(cs.lastBodySignedPct==null))&&(cs.lastBodySignedPct==null||Math.abs(Math.abs(cs.lastBodySignedPct)-cs.lastBodyPct)<1e-9)&&(cs.lastDirection!=='up'||cs.lastBodySignedPct==null||cs.lastBodySignedPct>0)&&(cs.lastDirection!=='down'||cs.lastBodySignedPct==null||cs.lastBodySignedPct<0)&&(cs.lastDirection!=='flat'||cs.lastBodySignedPct==null||cs.lastBodySignedPct===0)&&(cs.lastDirection!=='flat'||cs.lastBodyPct==null||cs.lastBodyPct===0)&&(cs.lastDirection!=='up'||cs.lastBodyPct==null||(cs.lastBodyPct>0&&cs.lastClosePosPct>=cs.lastBodyPct-1e-9))&&(cs.lastDirection!=='down'||cs.lastBodyPct==null||(cs.lastBodyPct>0&&cs.lastBodyPct+cs.lastClosePosPct<=100+1e-9))&&(cs.bars>=20||(cs.rangedDays20==null&&cs.bodyShare20Pct==null&&cs.upCandleCount20==null&&cs.lastDirection==null&&cs.lastBodyPct==null))&&(cs.bars<20||(cs.rangedDays20!==null&&cs.upCandleCount20!==null&&cs.lastDirection!==null)))
        ?{date:cs.date,bars:cs.bars,rangedDays20:cs.rangedDays20??null,zeroRangeDays20:cs.zeroRangeDays20??null,bodyShare20Pct:cs.bodyShare20Pct??null,upperShadowShare20Pct:cs.upperShadowShare20Pct??null,lowerShadowShare20Pct:cs.lowerShadowShare20Pct??null,closePos20Pct:cs.closePos20Pct??null,upCandleCount20:cs.upCandleCount20??null,downCandleCount20:cs.downCandleCount20??null,flatCandleCount20:cs.flatCandleCount20??null,lastDirection:cs.lastDirection??null,lastBodyPct:cs.lastBodyPct??null,lastBodySignedPct:cs.lastBodySignedPct??null,lastClosePosPct:cs.lastClosePosPct??null,kind:'calculated',source:cs.source,adjust:cs.adjust??null,code:cs.code}:null;
      if(cs&&!candleStructureNative)reasons.push('candle-structure-native-mismatch:K线结构证据形状/日期/来源不符已隔离');
      if(candleStructureNative)trace.push('daily-bars-candle-structure:candleStructureNative');
      // batch55: 成本结构(VWAP近似)自行计算证据,只认 calculated+
      // 本股+末根日,自洽校验(VWAP/偏离同有同无,偏离与末收
      // 关系不可检故只查值域,量占比 max<=top3<=min(100,3max),
      // HHI 介于 maxShare^2 与 maxShare 之间,bars<20全null,
      // bars<60则60日字段null,零量天数联动),不升级裁决。
      const kt=input.costStructureNative;
      const costStructureNative=(kt&&kt.status==='ok'&&kt.kind==='calculated'&&kt.source==='daily-bars-cost-structure'&&kt.code===code&&kt.date===(input.targetDay??kt.date)&&fin(kt.bars)&&kt.bars>=1&&['vwap20','vwap60'].every(k=>kt[k]==null||(fin(kt[k])&&kt[k]>0&&kt[k]<=1e6))&&['devFromVwap20Pct','devFromVwap60Pct'].every(k=>kt[k]==null||(fin(kt[k])&&kt[k]>-100&&kt[k]<=1000))&&((kt.vwap20==null)===(kt.devFromVwap20Pct==null))&&((kt.vwap60==null)===(kt.devFromVwap60Pct==null))&&['maxDayVolShare20Pct','top3VolShare20Pct'].every(k=>kt[k]==null||(fin(kt[k])&&kt[k]>0&&kt[k]<=100))&&((kt.maxDayVolShare20Pct==null)===(kt.top3VolShare20Pct==null))&&((kt.maxDayVolShare20Pct==null)===(kt.volHhi20==null))&&(kt.volHhi20==null||(fin(kt.volHhi20)&&kt.volHhi20>0&&kt.volHhi20<=1))&&(kt.maxDayVolShare20Pct==null||(kt.top3VolShare20Pct>=kt.maxDayVolShare20Pct-1e-9&&kt.top3VolShare20Pct<=Math.min(100,3*kt.maxDayVolShare20Pct)+1e-9&&kt.volHhi20>=(kt.maxDayVolShare20Pct/100)**2-1e-9&&kt.volHhi20<=kt.maxDayVolShare20Pct/100+1e-9))&&(kt.zeroVolDays20==null||(Number.isInteger(kt.zeroVolDays20)&&kt.zeroVolDays20>=0&&kt.zeroVolDays20<=20))&&((kt.zeroVolDays20==null)===(kt.bars<20))&&(kt.zeroVolDays20!==20||kt.vwap20==null)&&(kt.zeroVolDays20==null||kt.zeroVolDays20<20||kt.maxDayVolShare20Pct==null)&&(kt.bars>=20||(kt.vwap20==null&&kt.maxDayVolShare20Pct==null&&kt.zeroVolDays20==null))&&(kt.bars<20||kt.zeroVolDays20!==null)&&(kt.bars>=60||kt.vwap60==null)&&(kt.bars<20||((kt.vwap20==null)===(kt.maxDayVolShare20Pct==null)))&&(kt.zeroVolDays20==null||kt.zeroVolDays20<18||kt.top3VolShare20Pct==null||Math.abs(kt.top3VolShare20Pct-100)<1e-9)&&(kt.zeroVolDays20!==19||kt.maxDayVolShare20Pct==null||Math.abs(kt.maxDayVolShare20Pct-100)<1e-9)&&(kt.volHhi20==null||kt.zeroVolDays20==null||kt.volHhi20>=1/(20-kt.zeroVolDays20)-1e-9))
        ?{date:kt.date,bars:kt.bars,vwap20:kt.vwap20??null,devFromVwap20Pct:kt.devFromVwap20Pct??null,vwap60:kt.vwap60??null,devFromVwap60Pct:kt.devFromVwap60Pct??null,maxDayVolShare20Pct:kt.maxDayVolShare20Pct??null,top3VolShare20Pct:kt.top3VolShare20Pct??null,volHhi20:kt.volHhi20??null,zeroVolDays20:kt.zeroVolDays20??null,kind:'calculated',source:kt.source,adjust:kt.adjust??null,code:kt.code}:null;
      if(kt&&!costStructureNative)reasons.push('cost-structure-native-mismatch:成本结构证据形状/日期/来源不符已隔离');
      if(costStructureNative)trace.push('daily-bars-cost-structure:costStructureNative');
      // batch56: 趋势强度 ADX14 自行计算证据,只认 calculated+
      // 本股+末根日,自洽校验(DI/DX/ADX 值域 0-100,diSpread=
      // +DI-(-DI),DX=100*|spread|/(+DI+-DI),bars<28 全 null,
      // bars<33 则 adxChange5 null),不升级裁决。
      const ts=input.trendStrengthNative;
      const trendStrengthNative=(ts&&ts.status==='ok'&&ts.kind==='calculated'&&ts.source==='daily-bars-trend-strength'&&ts.code===code&&ts.date===(input.targetDay??ts.date)&&Number.isInteger(ts.bars)&&ts.bars>=1&&['adx14','plusDi14','minusDi14','dx14'].every(k=>ts[k]==null||(fin(ts[k])&&ts[k]>=0&&ts[k]<=100))&&(ts.diSpread==null||(fin(ts.diSpread)&&ts.diSpread>=-100&&ts.diSpread<=100))&&(ts.adxChange5==null||(fin(ts.adxChange5)&&ts.adxChange5>=-100&&ts.adxChange5<=100))&&((ts.plusDi14==null)===(ts.minusDi14==null))&&((ts.plusDi14==null)===(ts.diSpread==null))&&(ts.diSpread==null||Math.abs(ts.diSpread-(ts.plusDi14-ts.minusDi14))<1e-6)&&((ts.plusDi14==null||ts.plusDi14+ts.minusDi14===0)?ts.dx14==null:(ts.dx14!==null&&Math.abs(ts.dx14-100*Math.abs(ts.diSpread)/(ts.plusDi14+ts.minusDi14))<1e-6))&&((ts.adx14==null)===(ts.plusDi14==null||ts.dx14==null))&&(ts.bars>=28||(ts.adx14==null&&ts.plusDi14==null&&ts.dx14==null&&ts.adxChange5==null))&&(ts.bars>=33||ts.adxChange5==null)&&(ts.adx14!==null||ts.adxChange5==null)&&(ts.plusDi14==null||ts.plusDi14+ts.minusDi14<=100+1e-9))
        ?{date:ts.date,bars:ts.bars,adx14:ts.adx14??null,plusDi14:ts.plusDi14??null,minusDi14:ts.minusDi14??null,dx14:ts.dx14??null,diSpread:ts.diSpread??null,adxChange5:ts.adxChange5??null,kind:'calculated',source:ts.source,adjust:ts.adjust??null,code:ts.code}:null;
      if(ts&&!trendStrengthNative)reasons.push('trend-strength-native-mismatch:趋势强度证据形状/日期/来源不符已隔离');
      if(trendStrengthNative)trace.push('daily-bars-trend-strength:trendStrengthNative');
      // batch57: 资金流量 MFI14 自行计算证据,只认 calculated+
      // 本股+末根日,自洽校验(MFI 与资金流比公式联动,正负平
      // 天数和=14,MFI=100 须负流0日/0 须正流0日/中间值双边
      // >0,bars<15 全 null,bars<20 则 mfiChange5 null),不升级裁决。
      const mf=input.moneyFlowIndexNative;
      const moneyFlowIndexNative=(mf&&mf.status==='ok'&&mf.kind==='calculated'&&mf.source==='daily-bars-money-flow-index'&&mf.code===code&&mf.date===(input.targetDay??mf.date)&&Number.isInteger(mf.bars)&&mf.bars>=1&&(mf.mfi14==null||(fin(mf.mfi14)&&mf.mfi14>=0&&mf.mfi14<=100))&&(mf.moneyFlowRatio14==null||(fin(mf.moneyFlowRatio14)&&mf.moneyFlowRatio14>=0&&mf.moneyFlowRatio14<=1e9))&&['posFlowDays14','negFlowDays14','flatFlowDays14'].every(k=>mf[k]==null||(Number.isInteger(mf[k])&&mf[k]>=0&&mf[k]<=14))&&((mf.posFlowDays14==null)===(mf.negFlowDays14==null))&&((mf.posFlowDays14==null)===(mf.flatFlowDays14==null))&&(mf.posFlowDays14==null||mf.posFlowDays14+mf.negFlowDays14+mf.flatFlowDays14===14)&&(mf.mfiChange5==null||(fin(mf.mfiChange5)&&mf.mfiChange5>=-100&&mf.mfiChange5<=100))&&((mf.mfi14==null)===(mf.posFlowDays14==null||mf.posFlowDays14+mf.negFlowDays14===0))&&(mf.mfi14===null||mf.moneyFlowRatio14===null||Math.abs(mf.mfi14-100*mf.moneyFlowRatio14/(1+mf.moneyFlowRatio14))<1e-6)&&(mf.moneyFlowRatio14!==null||mf.mfi14===null||mf.mfi14===100)&&(mf.mfi14!==100||(mf.negFlowDays14===0&&mf.posFlowDays14>0))&&(mf.mfi14!==0||(mf.posFlowDays14===0&&mf.negFlowDays14>0&&mf.moneyFlowRatio14===0))&&(!(mf.mfi14>0&&mf.mfi14<100)||(mf.posFlowDays14>0&&mf.negFlowDays14>0&&mf.moneyFlowRatio14!==null))&&(mf.bars>=15||(mf.mfi14==null&&mf.moneyFlowRatio14==null&&mf.posFlowDays14==null&&mf.mfiChange5==null))&&(mf.bars<15||mf.posFlowDays14!==null)&&(mf.bars>=20||mf.mfiChange5==null)&&(mf.mfi14!==null||mf.mfiChange5==null))
        ?{date:mf.date,bars:mf.bars,mfi14:mf.mfi14??null,moneyFlowRatio14:mf.moneyFlowRatio14??null,posFlowDays14:mf.posFlowDays14??null,negFlowDays14:mf.negFlowDays14??null,flatFlowDays14:mf.flatFlowDays14??null,mfiChange5:mf.mfiChange5??null,kind:'calculated',source:mf.source,adjust:mf.adjust??null,code:mf.code}:null;
      if(mf&&!moneyFlowIndexNative)reasons.push('money-flow-index-native-mismatch:资金流量证据形状/日期/来源不符已隔离');
      if(moneyFlowIndexNative)trace.push('daily-bars-money-flow-index:moneyFlowIndexNative');
      // batch58: 量能累积 OBV/A-D 自行计算证据,只认 calculated+
      // 本股+末根日,自洽校验(四比率值域[-100,100],20/5 两组
      // 各自同空同有,bars<21 全 null 且 zeroVolDays20 null,
      // bars>=21 zeroVolDays20 整数 0-20,20 比率 null 当且仅当
      // zeroVolDays20=20,20 总量零则 5 比率必 null),不升级裁决。
      const ac=input.accumulationNative;
      const accumulationNative=(ac&&ac.status==='ok'&&ac.kind==='calculated'&&ac.source==='daily-bars-accumulation'&&ac.code===code&&ac.date===(input.targetDay??ac.date)&&Number.isInteger(ac.bars)&&ac.bars>=1&&['obvNetRatio20Pct','adNetRatio20Pct','obvNetRatio5Pct','adNetRatio5Pct'].every(k=>ac[k]==null||(fin(ac[k])&&ac[k]>=-100&&ac[k]<=100))&&((ac.obvNetRatio20Pct==null)===(ac.adNetRatio20Pct==null))&&((ac.obvNetRatio5Pct==null)===(ac.adNetRatio5Pct==null))&&(ac.zeroVolDays20==null||(Number.isInteger(ac.zeroVolDays20)&&ac.zeroVolDays20>=0&&ac.zeroVolDays20<=20))&&(ac.bars>=21||(ac.obvNetRatio20Pct==null&&ac.obvNetRatio5Pct==null&&ac.zeroVolDays20==null))&&(ac.bars<21||ac.zeroVolDays20!==null)&&(ac.bars<21||((ac.obvNetRatio20Pct==null)===(ac.zeroVolDays20===20)))&&(ac.obvNetRatio20Pct!==null||ac.obvNetRatio5Pct===null)&&(ac.obvNetRatio20Pct!==100||ac.obvNetRatio5Pct===null||ac.obvNetRatio5Pct===100)&&(ac.obvNetRatio20Pct!==-100||ac.obvNetRatio5Pct===null||ac.obvNetRatio5Pct===-100)&&(ac.adNetRatio20Pct!==100||ac.adNetRatio5Pct===null||ac.adNetRatio5Pct===100)&&(ac.adNetRatio20Pct!==-100||ac.adNetRatio5Pct===null||ac.adNetRatio5Pct===-100))
        ?{date:ac.date,bars:ac.bars,obvNetRatio20Pct:ac.obvNetRatio20Pct??null,adNetRatio20Pct:ac.adNetRatio20Pct??null,obvNetRatio5Pct:ac.obvNetRatio5Pct??null,adNetRatio5Pct:ac.adNetRatio5Pct??null,zeroVolDays20:ac.zeroVolDays20??null,kind:'calculated',source:ac.source,adjust:ac.adjust??null,code:ac.code}:null;
      if(ac&&!accumulationNative)reasons.push('accumulation-native-mismatch:量能累积证据形状/日期/来源不符已隔离');
      if(accumulationNative)trace.push('daily-bars-accumulation:accumulationNative');
      const cw=input.cciWilliamsNative;
      const cciWilliamsNative=(cw&&cw.status==='ok'&&cw.kind==='calculated'&&cw.source==='daily-bars-cci-williams'&&cw.code===code&&cw.date===(input.targetDay??cw.date)&&Number.isInteger(cw.bars)&&cw.bars>=1&&(cw.cci14==null||(fin(cw.cci14)&&Math.abs(cw.cci14)<=10000))&&(cw.williamsR14==null||(fin(cw.williamsR14)&&cw.williamsR14>=-100&&cw.williamsR14<=0))&&(cw.cciChange5==null||(fin(cw.cciChange5)&&Math.abs(cw.cciChange5)<=20000))&&(cw.williamsChange5==null||(fin(cw.williamsChange5)&&cw.williamsChange5>=-100&&cw.williamsChange5<=100))&&(cw.bars>=14||(cw.cci14===null&&cw.williamsR14===null&&cw.cciChange5===null&&cw.williamsChange5===null))&&(cw.bars>=19||(cw.cciChange5===null&&cw.williamsChange5===null))&&(cw.cci14!==null||cw.cciChange5===null)&&(cw.williamsR14!==null||cw.williamsChange5===null)&&(cw.cciChange5===null||cw.cci14!==null)&&(cw.williamsChange5===null||cw.williamsR14!==null))
        ?cw:null;
      if(cw&&!cciWilliamsNative)reasons.push('cci-williams-native-mismatch:CCI/Williams证据形状/日期/来源不符已隔离');
      if(cciWilliamsNative)trace.push('daily-bars-cci-williams:cciWilliamsNative');
      // batch60: 一目均衡表自行计算证据,只认 calculated+本股+
      // 末根日,自洽校验(价格>0,senkouA源=(tenkan+kijun)/2,
      // 云顶>=云底,价位与相对云%符号一致,样本门 9/26/27/52/78
      // 逐项联动),当前云为26根前生成防未来函数,不升级裁决。
      const ic=input.ichimokuNative;
      const ichimokuNative=(ic&&ic.status==='ok'&&ic.kind==='calculated'&&ic.source==='daily-bars-ichimoku'&&ic.code===code&&ic.date===(input.targetDay??ic.date)&&Number.isInteger(ic.bars)&&ic.bars>=1&&['tenkan9','kijun26','senkouASource','senkouBSource','cloudTopCurrent','cloudBottomCurrent'].every(k=>ic[k]==null||(fin(ic[k])&&ic[k]>0&&ic[k]<=1e6))&&['cloudThicknessPct','priceVsCloudPct','chikouVsClose26Pct','tenkanKijunDiffPct'].every(k=>ic[k]==null||(fin(ic[k])&&Math.abs(ic[k])<=10000))&&(ic.cloudThicknessPct==null||ic.cloudThicknessPct>=0)&&((ic.bars>=9)===(ic.tenkan9!==null))&&((ic.bars>=26)===(ic.kijun26!==null&&ic.senkouASource!==null&&ic.tenkanKijunDiffPct!==null))&&((ic.bars>=27)===(ic.chikouVsClose26Pct!==null))&&((ic.bars>=52)===(ic.senkouBSource!==null))&&((ic.bars>=78)===(ic.cloudTopCurrent!==null&&ic.cloudBottomCurrent!==null&&ic.cloudThicknessPct!==null&&ic.priceCloudPos!==null&&ic.priceVsCloudPct!==null))&&(ic.senkouASource===null||Math.abs(ic.senkouASource-(ic.tenkan9+ic.kijun26)/2)<=1e-9*Math.max(1,ic.senkouASource))&&(ic.cloudTopCurrent===null||ic.cloudTopCurrent>=ic.cloudBottomCurrent)&&(ic.priceCloudPos===null||['above','inside','below'].includes(ic.priceCloudPos))&&(ic.priceCloudPos!=='above'||ic.priceVsCloudPct>0)&&(ic.priceCloudPos!=='below'||ic.priceVsCloudPct<0)&&(ic.priceCloudPos!=='inside'||ic.priceVsCloudPct===0)&&(ic.tenkanKijunDiffPct===null||Math.abs(ic.tenkanKijunDiffPct-(ic.tenkan9/ic.kijun26-1)*100)<=1e-6*Math.max(1,Math.abs(ic.tenkanKijunDiffPct)))&&(ic.cloudThicknessPct===null||(ic.priceCloudPos==='above'?Math.abs(ic.cloudThicknessPct-(1-ic.cloudBottomCurrent/ic.cloudTopCurrent)/(1+ic.priceVsCloudPct/100)*100)<=1e-6*Math.max(1,ic.cloudThicknessPct):ic.priceCloudPos==='below'?Math.abs(ic.cloudThicknessPct-(ic.cloudTopCurrent/ic.cloudBottomCurrent-1)/(1+ic.priceVsCloudPct/100)*100)<=1e-6*Math.max(1,ic.cloudThicknessPct):ic.cloudThicknessPct>=(ic.cloudTopCurrent-ic.cloudBottomCurrent)/ic.cloudTopCurrent*100-1e-9&&ic.cloudThicknessPct<=(ic.cloudTopCurrent-ic.cloudBottomCurrent)/ic.cloudBottomCurrent*100+1e-9)))
        ?ic:null;
      if(ic&&!ichimokuNative)reasons.push('ichimoku-native-mismatch:一目均衡表证据形状/日期/来源不符已隔离');
      if(ichimokuNative)trace.push('daily-bars-ichimoku:ichimokuNative');
      // batch61: Parabolic SAR 日级研究证据,只认 calculated+
      // 本股+目标日,自洽校验(样本门20、AF为0.02步进至0.20、
      // 方向与价相对SAR%符号、EP与方向/收盘关系、SAR与EP关系、
      // 距反转/20根反转次数值域),不升级裁决。
      const ps=input.parabolicSarNative;
      const parabolicSarNative=(ps&&ps.status==='ok'&&ps.kind==='calculated'&&ps.source==='daily-bars-parabolic-sar'&&ps.code===code&&ps.date===(input.targetDay??ps.date)&&Number.isInteger(ps.bars)&&ps.bars>=1&&((ps.bars>=20)===(ps.sar!==null&&ps.trend!==null&&ps.sarVsClosePct!==null&&ps.af!==null&&ps.ep!==null&&ps.epVsClosePct!==null&&ps.barsSinceFlip!==null&&ps.flips20!==null))&&(ps.sar===null||(fin(ps.sar)&&ps.sar>0&&ps.sar<=1e6&&fin(ps.ep)&&ps.ep>0&&ps.ep<=1e6&&fin(ps.sarVsClosePct)&&Math.abs(ps.sarVsClosePct)<=10000&&fin(ps.epVsClosePct)&&Math.abs(ps.epVsClosePct)<=10000&&fin(ps.af)&&ps.af>=0.02-1e-9&&ps.af<=0.20+1e-9&&Math.abs(ps.af/0.02-Math.round(ps.af/0.02))<1e-9&&['up','down'].includes(ps.trend)&&Number.isInteger(ps.barsSinceFlip)&&ps.barsSinceFlip>=0&&ps.barsSinceFlip<ps.bars&&Number.isInteger(ps.flips20)&&ps.flips20>=0&&ps.flips20<=20&&(ps.trend!=='up'||(ps.sarVsClosePct>=-1e-9&&ps.epVsClosePct>=-1e-9&&ps.sar<=ps.ep))&&(ps.trend!=='down'||(ps.sarVsClosePct<=1e-9&&ps.epVsClosePct<=1e-9&&ps.sar>=ps.ep))&&Math.abs((1+ps.sarVsClosePct/100)*(1+ps.epVsClosePct/100)-ps.ep/ps.sar)<=1e-6*Math.max(1,ps.ep/ps.sar)&&ps.af<=0.02+0.02*ps.barsSinceFlip+1e-9&&(ps.flips20===0||ps.barsSinceFlip<=19)&&(ps.barsSinceFlip>18||ps.flips20>=1))))
        ?ps:null;
      if(ps&&!parabolicSarNative)reasons.push('parabolic-sar-native-mismatch:抛物线SAR证据形状/日期/来源不符已隔离');
      if(parabolicSarNative)trace.push('daily-bars-parabolic-sar:parabolicSarNative');
      // batch62: Aroon25 日级研究证据,只认 calculated+本股+
      // 目标日,自洽校验(样本门26、Up=100-4*距新高根数、
      // Down=100-4*距新低根数、Osc=Up-Down、窗高>=窗低),
      // 不升级裁决。
      const ar=input.aroonNative;
      const aroonNative=(ar&&ar.status==='ok'&&ar.kind==='calculated'&&ar.source==='daily-bars-aroon'&&ar.code===code&&ar.date===(input.targetDay??ar.date)&&Number.isInteger(ar.bars)&&ar.bars>=1&&((ar.bars>=26)===(ar.aroonUp25!==null&&ar.aroonDown25!==null&&ar.oscillator25!==null&&ar.barsSinceHigh!==null&&ar.barsSinceLow!==null&&ar.windowHigh!==null&&ar.windowLow!==null))&&(ar.aroonUp25===null||(Number.isInteger(ar.barsSinceHigh)&&ar.barsSinceHigh>=0&&ar.barsSinceHigh<=25&&Number.isInteger(ar.barsSinceLow)&&ar.barsSinceLow>=0&&ar.barsSinceLow<=25&&fin(ar.aroonUp25)&&Math.abs(ar.aroonUp25-(100-4*ar.barsSinceHigh))<1e-9&&fin(ar.aroonDown25)&&Math.abs(ar.aroonDown25-(100-4*ar.barsSinceLow))<1e-9&&fin(ar.oscillator25)&&Math.abs(ar.oscillator25-(ar.aroonUp25-ar.aroonDown25))<1e-9&&fin(ar.windowHigh)&&ar.windowHigh>0&&ar.windowHigh<=1e6&&fin(ar.windowLow)&&ar.windowLow>0&&ar.windowLow<=ar.windowHigh)))
        ?ar:null;
      if(ar&&!aroonNative)reasons.push('aroon-native-mismatch:Aroon证据形状/日期/来源不符已隔离');
      if(aroonNative)trace.push('daily-bars-aroon:aroonNative');
      // batch63: Vortex VI14 日级研究证据,只认 calculated+本股+
      // 目标日,自洽校验(样本门15、sumTr>=0、sumTr=0时VI全null
      // 不填零、VI>=0、差=VI+-VI-),不升级裁决。
      const vx=input.vortexNative;
      const vortexNative=(vx&&vx.status==='ok'&&vx.kind==='calculated'&&vx.source==='daily-bars-vortex'&&vx.code===code&&vx.date===(input.targetDay??vx.date)&&Number.isInteger(vx.bars)&&vx.bars>=1&&((vx.bars>=15)===(vx.sumTr14!==null))&&(vx.sumTr14===null||(fin(vx.sumTr14)&&vx.sumTr14>=0&&((vx.sumTr14===0)===(vx.viPlus14===null&&vx.viMinus14===null&&vx.viSpread14===null))&&(vx.viPlus14===null||(fin(vx.viPlus14)&&vx.viPlus14>=0&&fin(vx.viMinus14)&&vx.viMinus14>=0&&fin(vx.viSpread14)&&Math.abs(vx.viSpread14-(vx.viPlus14-vx.viMinus14))<1e-9)))))
        ?vx:null;
      if(vx&&!vortexNative)reasons.push('vortex-native-mismatch:Vortex证据形状/日期/来源不符已隔离');
      if(vortexNative)trace.push('daily-bars-vortex:vortexNative');
      // batch64: Chaikin Oscillator 日级研究证据,只认 calculated+
      // 本股+目标日,自洽校验(样本门20、全有全无、CO=EMA3-EMA10、
      // lastMfm∈[-1,1]、zeroRangeDays20 为0..20整数),不升级裁决。
      const ck=input.chaikinNative;
      const chaikinNative=(ck&&ck.status==='ok'&&ck.kind==='calculated'&&ck.source==='daily-bars-chaikin'&&ck.code===code&&ck.date===(input.targetDay??ck.date)&&Number.isInteger(ck.bars)&&ck.bars>=1&&((ck.bars>=20)===(ck.chaikin!==null&&ck.adl!==null&&ck.ema3Adl!==null&&ck.ema10Adl!==null&&ck.lastMfm!==null&&ck.zeroRangeDays20!==null))&&(ck.chaikin===null||(fin(ck.adl)&&fin(ck.ema3Adl)&&fin(ck.ema10Adl)&&fin(ck.chaikin)&&Math.abs(ck.chaikin-(ck.ema3Adl-ck.ema10Adl))<1e-6&&fin(ck.lastMfm)&&ck.lastMfm>=-1&&ck.lastMfm<=1&&Number.isInteger(ck.zeroRangeDays20)&&ck.zeroRangeDays20>=0&&ck.zeroRangeDays20<=20)))
        ?ck:null;
      if(ck&&!chaikinNative)reasons.push('chaikin-native-mismatch:Chaikin证据形状/日期/来源不符已隔离');
      if(chaikinNative)trace.push('daily-bars-chaikin:chaikinNative');
      // batch65: Ultimate Oscillator 日级研究证据,只认 calculated+
      // 本股+目标日,自洽校验(样本门29、avg∈[0,1]、UO∈[0,100]且
      // =100*(4avg7+2avg14+avg28)/7、lastTr>=0、lastBp∈[0,lastTr],
      // 恒定价 avg/UO 全 null),不升级裁决。
      const uo=input.ultimateOscillatorNative;
      const ultimateOscillatorNative=(uo&&uo.status==='ok'&&uo.kind==='calculated'&&uo.source==='daily-bars-ultimate-oscillator'&&uo.code===code&&uo.date===(input.targetDay??uo.date)&&Number.isInteger(uo.bars)&&uo.bars>=1&&((uo.bars>=29)===(uo.lastBp!==null&&uo.lastTr!==null))&&(uo.lastBp===null||(fin(uo.lastBp)&&fin(uo.lastTr)&&uo.lastTr>=0&&uo.lastBp>=0&&uo.lastBp<=uo.lastTr+1e-9&&((uo.uo===null)===(uo.avg7===null||uo.avg14===null||uo.avg28===null))&&(uo.uo===null||([uo.avg7,uo.avg14,uo.avg28].every(v=>fin(v)&&v>=0&&v<=1)&&fin(uo.uo)&&uo.uo>=0&&uo.uo<=100&&Math.abs(uo.uo-100*(4*uo.avg7+2*uo.avg14+uo.avg28)/7)<1e-9)))))
        ?uo:null;
      if(uo&&!ultimateOscillatorNative)reasons.push('ultimate-oscillator-native-mismatch:UO证据形状/日期/来源不符已隔离');
      if(ultimateOscillatorNative)trace.push('daily-bars-ultimate-oscillator:ultimateOscillatorNative');
      // batch66: Keltner 通道日级研究证据,只认 calculated+本股+
      // 目标日,自洽校验(样本门20、全有全无、上下轨=EMA±2ATR、
      // 带宽/位置/收盘相对中轨差值自洽、ATR=0 位置 null),不升级裁决。
      const kc=input.keltnerNative;
      const keltnerNative=(kc&&kc.status==='ok'&&kc.kind==='calculated'&&kc.source==='daily-bars-keltner'&&kc.code===code&&kc.date===(input.targetDay??kc.date)&&Number.isInteger(kc.bars)&&kc.bars>=1&&fin(kc.lastClose)&&kc.lastClose>0&&((kc.bars>=20)===(kc.ema20!==null&&kc.atr10!==null&&kc.upper!==null&&kc.lower!==null&&kc.bandwidthPct!==null&&kc.closeVsMidPct!==null))&&(kc.ema20===null||(fin(kc.ema20)&&kc.ema20>0&&fin(kc.atr10)&&kc.atr10>=0&&fin(kc.upper)&&fin(kc.lower)&&Math.abs(kc.upper-(kc.ema20+2*kc.atr10))<1e-9&&Math.abs(kc.lower-(kc.ema20-2*kc.atr10))<1e-9&&fin(kc.bandwidthPct)&&Math.abs(kc.bandwidthPct-(kc.upper-kc.lower)/kc.ema20*100)<1e-9&&fin(kc.closeVsMidPct)&&Math.abs(kc.closeVsMidPct-(kc.lastClose/kc.ema20-1)*100)<1e-9&&((kc.atr10===0)===(kc.pricePos===null))&&(kc.pricePos===null||(fin(kc.pricePos)&&Math.abs(kc.pricePos-(kc.lastClose-kc.lower)/(kc.upper-kc.lower))<1e-9)))))
        ?kc:null;
      if(kc&&!keltnerNative)reasons.push('keltner-native-mismatch:Keltner证据形状/日期/来源不符已隔离');
      if(keltnerNative)trace.push('daily-bars-keltner:keltnerNative');
      // batch51 十线收口: 六形态/雷达离线/十四复算/双账峰值证据
      // 接入。只认 calculated/recheck+本股+目标日形状,研究证据
      // 不升级裁决;雷达离线事件不进15秒雷达阶段冒充实时。
      const p6=input.patterns6Native;
      const patterns6Native=(p6&&p6.status==='ok'&&p6.kind==='calculated'&&p6.source==='daily-bars-patterns6'&&p6.code===code&&p6.date===(input.targetDay??p6.date)&&Array.isArray(p6.patterns)&&p6.patterns.length===PATTERNS6.length&&p6.patterns.every((x,i)=>x&&x.name===PATTERNS6[i]&&(x.metrics===null||(typeof x.metrics==='object'&&!Array.isArray(x.metrics)&&Object.values(x.metrics).every(v=>v===null||typeof v==='boolean'||typeof v==='string'||fin(v))))))
        ?{date:p6.date,bars:p6.bars??null,withMetrics:p6.patterns.filter(x=>x.metrics).length,kind:'calculated',source:p6.source,adjust:p6.adjust??null,code:p6.code}:null;
      if(p6&&!patterns6Native)reasons.push('patterns6-native-mismatch:六形态证据形状/日期/来源不符已隔离');
      if(patterns6Native)trace.push('daily-bars-patterns6:patterns6Native');
      const ro=input.radarOfflineNative;
      const radarOfflineNative=(ro&&ro.status==='ok'&&ro.kind==='calculated'&&ro.source==='radar-offline'&&ro.code===code&&ro.date===(input.targetDay??ro.date)&&Array.isArray(ro.events)&&ro.events.length<=32&&ro.events.every(e=>e&&e.code===code&&e.severity==='research'&&['minute','daily'].includes(e.tier)&&typeof e.type==='string'&&e.type&&fin(e.at)&&fin(e.valuePct)))
        ?{date:ro.date,eventCount:ro.events.length,types:ro.events.map(e=>e.type),tiers:[...new Set(ro.events.map(e=>e.tier))],kind:'calculated',source:ro.source,code:ro.code,note:'research-only:not-realtime'}:null;
      if(ro&&!radarOfflineNative)reasons.push('radar-offline-native-mismatch:雷达离线证据形状/日期/来源不符已隔离');
      if(radarOfflineNative)trace.push('radar-offline:radarOfflineNative');
      const fr=input.fourteenRecheckNative;
      const fourteenRecheckNative=(fr&&fr.kind==='recheck'&&fr.source==='fourteen-offline-recheck'&&fr.code===code&&['ok','partial','invalid','missing','simulated'].includes(fr.status)&&fin(fr.total)&&fin(fr.judged)&&fin(fr.hit)&&fin(fr.miss)&&fin(fr.unknown)&&fr.hit+fr.miss===fr.judged&&fr.judged+fr.unknown===fr.total)
        ?{status:fr.status,tradeDate:fr.tradeDate??null,total:fr.total,judged:fr.judged,hit:fr.hit,miss:fr.miss,unknown:fr.unknown,viewOverclaims:fr.viewOverclaims===true,kind:'recheck',source:fr.source,code:fr.code}:null;
      if(fr&&!fourteenRecheckNative)reasons.push('fourteen-recheck-native-mismatch:十四复算证据形状/来源不符已隔离');
      if(fourteenRecheckNative)trace.push('fourteen-offline-recheck:fourteenRecheckNative');
      if(fourteenRecheckNative?.viewOverclaims)reasons.push('fourteen-view-overclaims:十四view过报,复算未全判');
      const pe=input.paperEquityNative;
      const paperEquityNative=(pe&&pe.status==='ok'&&pe.kind==='calculated'&&pe.source==='paper-dual-ledger-equity-history'&&fin(pe.peakEquity)&&pe.peakEquity>0&&fin(pe.currentEquity)&&pe.currentEquity>0&&pe.peakEquity>=pe.currentEquity-1e-9&&fin(pe.drawdownPct)&&pe.drawdownPct<=1e-9&&fin(pe.points)&&pe.points>=1&&(!fin(input.peakEquity)||Math.abs(input.peakEquity-pe.peakEquity)<0.005))
        ?{accountId:pe.accountId??null,points:pe.points,peakEquity:pe.peakEquity,peakDate:pe.peakDate??null,currentEquity:pe.currentEquity,currentDate:pe.currentDate??null,drawdownPct:pe.drawdownPct,maxDrawdownPct:pe.maxDrawdownPct??null,kind:'calculated',source:pe.source}:null;
      if(pe&&!paperEquityNative)reasons.push('paper-equity-native-mismatch:双账峰值证据形状/来源不符已隔离');
      if(paperEquityNative)trace.push('paper-dual-ledger-equity-history:paperEquityNative');
      // 任务14:多周期K线七档辅助证据。只认 calculated+本股+目标日
      // +七档子集形状;同族结构票恒<=1,自报多票/计票/升级裁决/
      // 造入池/造雷达事件一律隔离。辅助位只挂证据/池/雷达 detail,
      // 不进形态/十四/36 counts、不改 inPool/freshCount/裁决。
      const mtf=input.multiTimeframeNative;
      const MTF_SCALES=[5,15,30,60,240,1200,7200];
      const mtfOk=mtf&&mtf.status==='ok'&&mtf.kind==='calculated'&&
        mtf.source==='sina-kline-multitimeframe'&&mtf.code===code&&
        typeof mtf.signalAt==='string'&&
        /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(mtf.signalAt)&&
        mtf.date===mtf.signalAt.slice(0,10)&&
        (input.targetDay==null||mtf.date===String(input.targetDay).slice(0,10))&&
        Array.isArray(mtf.okScales)&&mtf.okScales.length>=1&&
        mtf.okScales.length<=7&&new Set(mtf.okScales).size===mtf.okScales.length&&
        mtf.okScales.every(s=>MTF_SCALES.includes(s)&&
          mtf.frames?.[s]?.status==='ok'&&
          mtf.frames[s].voteGroup==='kline-structure'&&
          typeof mtf.frames[s].asOf==='string'&&
          mtf.frames[s].asOf<=mtf.signalAt&&
          mtf.frames[s].metrics&&typeof mtf.frames[s].metrics==='object'&&
          ['breakout','falseBreakout','rushFallRisk','trendUp']
            .every(k=>mtf.frames[s].metrics[k]==null||
              typeof mtf.frames[s].metrics[k]==='boolean'))&&
        (mtf.structureVotes===0||mtf.structureVotes===1)&&
        mtf.voteGroup==='kline-structure'&&mtf.auxiliaryOnly===true&&
        mtf.evidenceVotesAdded===0&&mtf.canUpgradeVerdict===false&&
        mtf.canCreatePoolMembership===false&&
        mtf.canCreateRadarEvent===false;
      multiTimeframeNative=mtfOk?{code:mtf.code,date:mtf.date,
        signalAt:mtf.signalAt,okScales:[...mtf.okScales],
        trendAligned:typeof mtf.trendAligned==='string'?mtf.trendAligned:null,
        breakoutScales:mtf.okScales.filter(s=>mtf.frames[s].metrics.breakout===true),
        falseBreakoutScales:mtf.okScales.filter(s=>mtf.frames[s].metrics.falseBreakout===true),
        rushFallScales:mtf.okScales.filter(s=>mtf.frames[s].metrics.rushFallRisk===true),
        structureVotes:mtf.structureVotes,voteGroup:'kline-structure',
        auxiliaryOnly:true,evidenceVotesAdded:0,canUpgradeVerdict:false,
        canCreatePoolMembership:false,canCreateRadarEvent:false,
        kind:'calculated',source:mtf.source,adjust:mtf.adjust??null,
        note:'auxiliary-only:same-family-one-vote'}:null;
      if(mtf&&!multiTimeframeNative)reasons.push('multitimeframe-native-mismatch:多周期证据形状/日期/来源/计票口径不符已隔离');
      if(multiTimeframeNative)trace.push('sina-kline-multitimeframe:multiTimeframeNative');
      trace.push('takeover-03:mainFundFlow');
      const book=input.book?orderBook(input.book,now):null;
      if(book)trace.push('takeover-03:orderBook');
      if(book&&input.book.code!==code)reasons.push('orderbook-cross-stock');
      const state=classifyState({value:fused.value,stale:!fresh&&fused.value!=null});
      trace.push('takeover-01:classifyState');
      if(fused.kind==='missing')reasons.push('quote-missing:'+fused.reason);
      else if(!fresh)reasons.push('quote-stale:最新报价超15秒决策门');
      // batch23 H2：模拟源融合降级 estimated；真实链路估算价阻断信号，
      // 全模拟联调链路上限 candidate-simulated 已标注，不重复降级。
      if(fused.kind==='estimated'&&(!simulated||fused.kindEstimated))reasons.push('quote-estimated:估算价不作原生信号依据');
      const hard=reasons.some(r=>r.startsWith('quote-missing')||r.startsWith('quote-stale')||r.includes('cross-stock'));
      stages.market=stage('market',hard?'blocked':(reasons.length?'degraded':'ok'),reasons,
        {fused,newestAt,fresh,state,speed,fund,fundNative,sectorNative,indexNative,fundamentalsNative,technicalNative,oscillatorsNative,volatilityNative,returnsNative,pricePositionNative,volumeStructureNative,gapStructureNative,candleStructureNative,costStructureNative,trendStrengthNative,moneyFlowIndexNative,accumulationNative,cciWilliamsNative,ichimokuNative,parabolicSarNative,aroonNative,vortexNative,chaikinNative,ultimateOscillatorNative,keltnerNative,patterns6Native,radarOfflineNative,fourteenRecheckNative,paperEquityNative,multiTimeframeNative,book,primaryPick,screened,droppedRejectedQuotes},trace);
    }
    traceAll.push(...stages.market.trace);
  }
  const marketBlocked=stages.market.status==='blocked'||stages.market.status==='skipped';
  const price=!marketBlocked&&fin(fused?.value)?fused.value:null;

  // ---- 2 池筛选 ----
  let inPool=false,poolConflict=false;
  {
    const trace=[];const reasons=[];const pools={};
    if(guardBlocked){stages.pool=stage('pool','skipped',['guard-blocked'],{},trace);}
    else{
      const poolInput=input.pools&&typeof input.pools==='object'?input.pools:{};
      for(const name of Object.keys(poolInput)){
        const p=poolInput[name]||{};
        const ps=poolState(p);trace.push('takeover-02:poolState');
        const dd=dedupeBatch(Array.isArray(p.rows)?p.rows:[]);
        trace.push('takeover-01:dedupeBatch');
        const poolDay=p.date??p.tradeDate??p.day??null;
        const poolStale=poolDay!=null&&input.targetDay!=null&&String(poolDay).slice(0,10)!==String(input.targetDay).slice(0,10);
        if(poolStale)reasons.push(`pool-stale:${name}池日期${poolDay}≠目标日${input.targetDay}`);
        // H6 池行日期必填且须=目标日：行日期缺失不判入池（旧池行冒充当日）
        const rowDay=r=>r?.date??r?.tradeDate??r?.day??null;
        const member=!poolStale&&ps.state==='hit'&&POOLS22.includes(name)&&!payloadRejection(p)&&!simulatedMarker(p)&&dd.kept.some(r=>r?.code===code&&!payloadRejection(r)&&!simulatedMarker(r)&&
          rowDay(r)!=null&&input.targetDay!=null&&String(rowDay(r)).slice(0,10)===String(input.targetDay).slice(0,10));
        if(!member&&dd.kept.some(r=>r?.code===code&&rowDay(r)==null))
          reasons.push(`pool-row-date-missing:${name}池行缺日期，不判入池`);
        const conflicted=dd.isolated.some(g=>g.key===code);
        if(member)inPool=true;
        if(conflicted)poolConflict=true;
        pools[name]={state:ps.state,count:ps.count,knownPool:POOLS22.includes(name),
          member,conflicted,dedupRemoved:dd.dedupRemoved,
          isolatedKeys:dd.isolated.map(g=>g.key)};
      }
      if(!Object.keys(poolInput).length)reasons.push('pools-missing:无池数据，不判入池');
      if(poolConflict)reasons.push('pool-conflict:目标股同池同键异值已隔离');
      if(policy.requirePoolMembership&&!inPool&&!poolConflict)reasons.push('not-in-pool:目标股不在任一已查池内');
      stages.pool=stage('pool',poolConflict?'blocked':(reasons.length?'unknown':'ok'),reasons,
        {inPool,pools,multiTimeframeAuxiliary:multiTimeframeNative},trace);
    }
    traceAll.push(...stages.pool.trace);
  }

  // ---- 3 形态6 / 十四条件 / 36规则 ----
  let ev=null;
  {
    const trace=[];const reasons=[];
    if(guardBlocked||marketBlocked){
      stages.evidence=stage('evidence','skipped',[guardBlocked?'guard-blocked':'market-blocked:无新鲜行情不判信号'],{},trace);
    }else{
      const barsIn=Array.isArray(input.bars)?input.bars:[];
      const vb=validateBars(barsIn,code);trace.push('takeover-02:validateBars');
      const foreignBars=barsIn.filter(b=>b?.code&&b.code!==code).length;
      if(foreignBars)reasons.push(`bars-cross-stock-dropped:${foreignBars}根异股K线已剔除`);
      if(barsIn.length&&!vb.ok)reasons.push('bars-invalid:无有效K线');
      // M6 bars 时效：最新 bar 不得晚于目标日、不得早于目标日 10 天
      const barDays=vb.bars.map(b=>b.date).sort();
      const latestBar=barDays[barDays.length-1]??null;
      const barsStale=!!latestBar&&!!input.targetDay&&
        (latestBar>input.targetDay||
         (Date.parse(input.targetDay)-Date.parse(latestBar))>10*86400000);
      if(barsStale)reasons.push(`bars-stale:最新K线${latestBar}与目标日${input.targetDay}时效不符`);
      const patterns=evidenceGroup(input.patterns,PATTERNS6.length,code,now,'pattern');
      const fourteen=evidenceGroup(input.fourteen,14,code,now,'fourteen');
      const rules36=evidenceGroup(input.rules36,36,code,now,'rule36');
      trace.push('takeover-02:judgeEvidence','takeover-02:combineEvidence','takeover-05:noLookahead');
      for(const g of [patterns,fourteen,rules36]){
        if(g.foreignDropped)reasons.push(`${g.label}-cross-stock-dropped:${g.foreignDropped}`);
        if(!g.lookaheadOk)reasons.push(`${g.label}-lookahead:证据时点晚于决策时点`);
        if(g.counts.unknown)reasons.push(`${g.label}-unknown:${g.counts.unknown}项判据缺失`);
        if(g.excess)reasons.push(`${g.label}-excess:${g.excess}项超期望条数，证据集不可信`);
      }
      // remaining7 任务C 策略证据进决策：调度15秒门未判定/串股/
      // 伪造票数或可升级裁决一律 evidence unknown（incomplete，
      // 不产信号）；K线挂载只认新增0票；自算突破站稳回踩提示与
      // 失效、工作台异动进证据详情与裁决说明，研究口径不改
      // 十四/36/形态正式计数、不单独升级或否决 candidate。
      const se=input.strategyEvidence;
      let strategyEvidence=null,strategyBlocked=false;
      if(se!=null){
        const attach=se.attachments&&typeof se.attachments==='object'
          ?Object.values(se.attachments):[];
        const forged=se.code!==code||se.votesAdded!==0
          ||se.canUpgradeVerdict!==false
          ||attach.some(a=>!a||a.votesAdded!==0
            ||a.membershipChanged===true||a.eventsCreated>0
            ||a.verdictChanged===true)
          ||(se.klineBusiness&&se.klineBusiness.code!==code)
          ||(se.workbench?.anomalies||[]).some(e=>e?.signal!==false);
        if(forged){strategyBlocked=true;
          reasons.push('strategy-evidence-forged:策略证据串股/伪造票数/异动冒充信号已隔离');}
        else if(se.gate?.canSignal!==true){strategyBlocked=true;
          reasons.push(`strategy-gate-undetermined:调度15秒门未判定(${se.gate?.reason??'missing'})不进信号,已排重点复核`);}
        else{
          strategyEvidence={code:se.code,gate:se.gate,
            scheduling:se.scheduling??null,workbench:se.workbench??null,
            klineBusiness:se.klineBusiness?{status:se.klineBusiness.status,
              okScales:se.klineBusiness.okScales,
              missingScales:se.klineBusiness.missingScales,
              summary:se.klineBusiness.summary,
              structureVotes:se.klineBusiness.structureVotes,
              cardRows:se.klineBusiness.cardRows}:null,
            attachments:Object.fromEntries(Object.entries(
              se.attachments||{}).map(([k,a])=>[k,
              {status:a.status,reason:a.reason??null,votesAdded:0}])),
            selfCalc:se.selfCalc??null,votesAdded:0,
            canUpgradeVerdict:false};
          trace.push('muse-market-scheduling:decisionGate',
            'muse-kline-business:attach5consumers',
            'muse-workbench-market:detectWorkbenchAnomalies',
            'muse-selfcalc:evaluateSelfCalcSignal');
          if(se.selfCalc?.structure?.promptEligible)
            reasons.push('breakout-hold-pullback-prompt:突破站稳回踩研究提示成立(非下单,不改正式计数)');
          if(se.selfCalc?.overall==='evidence-invalidated')
            reasons.push('breakout-hold-pullback-invalidated:结构证据已失效,提示撤销(不否决正式十四/36判定)');
          if(se.workbench?.anomalies?.length)
            reasons.push(`workbench-anomaly:${se.workbench.anomalies.map(e=>e.type).join(',')}(异动只观察已排调度复核,非信号)`);
        }
      }
      ev={patterns,fourteen,rules36,multiTimeframeAuxiliary:multiTimeframeNative,strategyEvidence,bars:{valid:vb.bars.length,foreignDropped:foreignBars,ok:vb.ok}};
      const miss=(policy.requireFourteenHit&&fourteen.combined==='miss')||
                 (policy.requireRules36Hit&&rules36.combined==='miss');
      const unknown=patterns.excess>0||patterns.identityConflict||barsStale||strategyBlocked||(barsIn.length>0&&!vb.ok)||fourteen.combined==='unknown'||rules36.combined==='unknown'||
        (policy.requirePatternHit&&patterns.counts.hit===0&&patterns.counts.unknown>0);
      stages.evidence=stage('evidence',miss?'miss':(unknown?'unknown':'ok'),reasons,ev,trace);
    }
    traceAll.push(...stages.evidence.trace);
  }

  // ---- 4 雷达 ----
  {
    const trace=[];const reasons=[];
    if(guardBlocked||marketBlocked){
      stages.radar=stage('radar','skipped',[guardBlocked?'guard-blocked':'market-blocked'],{},trace);
    }else{
      const eventsIn=Array.isArray(input.radar)?input.radar:[];
      const foreign=eventsIn.filter(e=>e?.code&&e.code!==code).length;
      const own=eventsIn.filter(e=>e?.code===code&&fin(e.at)&&Number.isFinite(new Date(e.at).getTime()));
      const deduped=radarEvents(own,now);trace.push('takeover-03:radarEvents');
      const moves=dedupeMoves(own.map(e=>({code:e.code,type:e.type,at:e.at,ruleVersion:e.ruleVersion,window:e.window})));
      trace.push('takeover-02:dedupeMoves');
      const graded=deduped.map(e=>({...e,freshnessChecked:moveFreshness(new Date(e.at).toISOString(),new Date(now).toISOString(),FRESH.decisionMs)}));
      trace.push('takeover-02:moveFreshness');
      const freshEvents=graded.filter(e=>e.freshness==='fresh'&&!e.conflict);
      if(graded.some(e=>e.conflict))reasons.push('radar-conflict:同刻事件冲突，未判定');
      if(foreign)reasons.push(`radar-cross-stock-dropped:${foreign}`);
      if(graded.some(e=>e.freshness==='future'))reasons.push('radar-future-event:未来事件不作信号');
      if(!graded.length)reasons.push('radar-missing:无本股雷达事件不判ok');
      else if(!freshEvents.length)reasons.push('radar-stale:无15秒内新鲜事件');
      stages.radar=stage('radar',reasons.length?'degraded':'ok',reasons,
        {events:graded,freshCount:freshEvents.length,movesCount:moves.length,foreignDropped:foreign,multiTimeframeAuxiliary:multiTimeframeNative},trace);
    }
    traceAll.push(...stages.radar.trace);
  }

  // ---- 5 模拟盘风控 ----
  let ledgerOk=false;
  {
    const trace=[];const reasons=[];
    if(guardBlocked){stages.paper=stage('paper','skipped',['guard-blocked'],{},trace);}
    else{
      const rec=(input.ledgerA||input.ledgerB)?reconcileLedgers(input.ledgerA,input.ledgerB):null;
      trace.push('takeover-04:reconcileLedgers');
      const ledgerStale=[input.ledgerA,input.ledgerB].some(l=>{
        const d=l?.date??l?.day??l?.tradeDate??null;
        return d!=null&&input.targetDay!=null&&String(d).slice(0,10)!==String(input.targetDay).slice(0,10);});
      if(ledgerStale)reasons.push('ledger-stale:双账日期≠目标日，旧账不判平衡');
      const ledgerDateMissing=[input.ledgerA,input.ledgerB].some(l=>l&&(l.date??l.day??l.tradeDate)==null);
      if(ledgerDateMissing)reasons.push('ledger-date-missing:双账缺日期，不判平衡');
      ledgerOk=rec?.ok===true&&!ledgerStale&&!ledgerDateMissing;
      // H6 串户账户交叉核对 + account 缺失：input/account/双账/持仓/订单
      // 账户标识须一致；account 缺失或与账本身份未绑定不判 candidate
      const acctIds=[input.accountId,input.account?.accountId??input.account?.id,
        input.ledgerA?.accountId??input.ledgerA?.account,
        input.ledgerB?.accountId??input.ledgerB?.account,
        ...(Array.isArray(input.positions)?input.positions.map(x=>x?.accountId):[]),
        input.order?.accountId].filter(x=>x!=null&&x!=='').map(String);
      if(new Set(acctIds).size>1)reasons.push('account-cross:账户标识不一致（串户），阻断');
      if(!input.account)reasons.push('account-missing:账户未提供，不判可交易');
      else if((input.ledgerA?.accountId??input.ledgerA?.account)!=null&&
          (input.account?.accountId??input.account?.id)==null&&input.accountId==null)
        reasons.push('account-unbound:account 缺账户标识，与账本身份无从核对');
      if(!rec)reasons.push('ledger-missing:双账未提供');
      else if(!rec.ok)reasons.push(`ledger-${rec.reason}:missing=${(rec.missing||[]).join(',')} conflicts=${(rec.conflicts||[]).join(',')}`);
      // H6 T+1 字符串 qty 规范化：数字字符串转数值参与可卖/集中度核对，
      // 非数字 qty 如实 invalid，不因类型错位跳过 T+1 检查
      const qtyNum=v=>typeof v==='string'&&/^\d+$/.test(v.trim())?Number(v.trim()):v;
      const positions=(Array.isArray(input.positions)?input.positions:[])
        .map(x=>x&&typeof x==='object'?{...x,qty:qtyNum(x.qty??x.shares),
          shares:qtyNum(x.shares??x.qty),todayBuy:qtyNum(x.todayBuy)}:x);
      // 仅目标股且行情新鲜时以融合价补市值并标注来源；异股缺价不借价
      const priced=positions.map(p=>fin(p?.price)?{...p,priceSource:'provided'}
        :(p?.code===code&&price!=null?{...p,price,priceSource:'fused-quote'}:{...p,priceSource:'missing'}));
      const netAssets=rec?.ok?rec.equity:(fin(input.netAssets)?input.netAssets:null);
      const conc=concentration(priced.map(p=>({code:p.code,qty:p.qty??p.shares,price:p.price})),netAssets);
      trace.push('takeover-04:concentration');
      if(conc.kind==='missing')reasons.push('concentration-missing:'+conc.reason);
      const view=canTradeView(input.account||{});trace.push('takeover-04:canTradeView');
      if(input.account&&!view.canTrade)reasons.push('cannot-trade:'+view.reason);
      else if(input.order&&!view.canTrade)reasons.push('cannot-trade:'+view.reason);
      if(positions.some(p=>!code6(p?.code)))reasons.push('positions-invalid:持仓行缺六位代码，集中度不可信');
      if(positions.some(p=>(p?.qty??p?.shares)!=null&&!Number.isSafeInteger(p.qty??p.shares)))
        reasons.push('positions-invalid:持仓数量非整数，集中度/T+1不可信');
      // batch21 A-H7：input.positions 与双账持仓对账（代码+数量）
      {
        const agg=rows=>{const m=new Map();for(const r of rows||[]){
          const c=r?.code??r?.symbol;const q=qtyNum(r?.qty??r?.shares??r?.quantity);
          if(c!=null&&Number.isSafeInteger(q))m.set(c,(m.get(c)||0)+q);}return m;};
        const mine=agg(positions);
        for(const ledger of [input.ledgerA,input.ledgerB]){
          if(!Array.isArray(ledger?.positions))continue;
          const theirs=agg(ledger.positions);
          const keys=new Set([...mine.keys(),...theirs.keys()]);
          if([...keys].some(k=>mine.get(k)!==theirs.get(k)))
            reasons.push('positions-ledger-mismatch:input.positions 与双账持仓不一致');
        }
      }
      if(conc.kind!=='missing'&&fin(conc.value)&&conc.value>100)
        reasons.push('concentration-over-100:持仓市值超净资产');
      if(fin(input.maxConcentrationPct)&&conc.maxSingle&&
          conc.maxSingle.pct>input.maxConcentrationPct)
        reasons.push('concentration-exceeded:单票集中度超上限');
      let sellable=null,fill=null,cost=null;
      const ledgerTarget=[input.ledgerA,input.ledgerB]
        .flatMap(l=>Array.isArray(l?.positions)?l.positions:[])
        .find(r=>(r?.code??r?.symbol)===code);
      const targetPosRaw=positions.find(p=>p?.code===code);
      const targetPos=targetPosRaw?{...targetPosRaw,
        frozen:targetPosRaw.frozen??ledgerTarget?.frozen,
        locked:targetPosRaw.locked??ledgerTarget?.locked,
        frozenQty:targetPosRaw.frozenQty??ledgerTarget?.frozenQty,
        lockedQty:targetPosRaw.lockedQty??ledgerTarget?.lockedQty}:targetPosRaw;
      if(targetPos){sellable=sellableQty(targetPos,input.targetDay);trace.push('takeover-04:sellableQty');}
      // 不用输入持仓覆盖双账的可卖上界。同股分笔先汇总，未知不补零。
      if(sellable!=null){
        for(const ledger of [input.ledgerA,input.ledgerB]){
          if(!Array.isArray(ledger?.positions))continue;
          const rows=ledger.positions.filter(p=>(p?.code??p?.symbol)===code);
          const limits=rows.map(p=>p.available??p.availableQty??p.sellable);
          if(limits.length&&limits.every(Number.isSafeInteger))
            sellable=Math.min(sellable,limits.reduce((sum,q)=>sum+q,0));
        }
      }
      if(input.order){
        const o=input.order;
        if((o.day!=null&&o.day!==input.targetDay)||
           (o.revision!=null&&o.revision!==input.ledgerA?.revision)||
           (o.fingerprint!=null&&o.fingerprint!==input.ledgerA?.fingerprint))
          reasons.push('order-ledger-mismatch:订单与双账日期或版本不符');
        if(o.sellableQty!=null){
          if(!Number.isSafeInteger(o.sellableQty)||o.sellableQty<0)
            reasons.push('order-sellable-invalid');
          else if(sellable!=null)sellable=Math.min(sellable,o.sellableQty);
        }
        // batch26a：订单本体拒绝标志（blacklisted/quarantined 等）阻断
        if(payloadRejection(input.order))reasons.push('order-rejected:订单回包拒绝/黑名单，不判可交易');
        if(input.order.code!==code)
          reasons.push('order-code-mismatch:order.code 须等于目标代码');
        if(input.order.accountId!=null&&acctIds.length&&
            !acctIds.includes(String(input.order.accountId)))
          reasons.push('order-account-cross:订单账户与账户不一致');
        // M6 现金：买入金额不得超可用现金
        const orderQty=qtyNum(o.qty);
        const limit=o.price??o.limitPrice;
        const cents=v=>fin(v)&&Number.isSafeInteger(Math.round(v*100))&&
          Math.abs(v*100-Math.round(v*100))<1e-6?Math.round(v*100):null;
        const limitCents=cents(limit);
        if(limit!=null&&(!(limitCents>0)||limit>input.limitUp||limit<input.limitDown||
           (o.limitPrice!=null&&o.limitPrice!==limit)||
           (o.side==='buy'?price>limit:price<limit)))
          reasons.push('order-limit-invalid:限价不符或当前价格不可成交');
        const expected=Number.isSafeInteger(orderQty)&&limitCents!=null?orderQty*limitCents:null;
        const amountCents=o.amount==null?expected:cents(o.amount);
        if(!Number.isSafeInteger(amountCents)||amountCents<=0||
            (expected!=null&&expected!==amountCents))
          reasons.push('order-amount-invalid:缺少金额依据或与限价数量不符');
        const buyAmount=amountCents/100;
        cost=tradeCost(buyAmount,o.side,input.rates??{});
        trace.push('takeover-04:tradeCost');
        if(!fin(cost.value))reasons.push('order-cost-invalid:费用无法核实');
        const availCash=fin(rec?.availableCash)?rec.availableCash
          :fin(input.account?.availableCash)?input.account.availableCash:null;
        if(input.order.side==='buy'&&buyAmount!=null&&availCash!=null&&
            buyAmount+cost.value>availCash+1e-8)
          reasons.push('insufficient-cash:买入金额超可用现金');
        if(input.order.side==='buy'&&buyAmount!=null&&availCash==null)
          reasons.push('cash-unknown:可用现金未知，不判可买');
        fill=limitFill(input.order.side,price??input.order.price,input.limitUp,input.limitDown,input.volume);
        trace.push('takeover-04:limitFill');
        if(fill.fillable===null)reasons.push('order-fill-unconfirmed:'+fill.reason);
        else if(!fill.fillable)reasons.push('order-not-fillable:'+fill.reason);
        if(!Number.isSafeInteger(orderQty)||orderQty<=0)
          reasons.push('order-qty-invalid:订单数量非正整数，T+1无从核对');
        else if(input.order.side==='sell'&&sellable!=null&&orderQty>sellable)
          reasons.push(`t1-sellable-exceeded:可卖${sellable}<拟卖${orderQty}`);
        else if(input.order.side==='sell'&&sellable==null&&input.order.qty!=null)
          reasons.push('t1-sellable-unknown:可卖数量未知，不判可卖');
      }
      const dd=(fin(input.peakEquity)&&fin(netAssets))?drawdown(input.peakEquity,netAssets,input.drawdownThresholdPct??10):null;
      if(dd)trace.push('takeover-04:drawdown');
      const alert=dd?riskAlert(input.riskState||'normal',dd.stop?'triggered':(dd.value<=-5?'warning':'normal')):null;
      if(alert)trace.push('takeover-04:riskAlert');
      if(dd?.stop)reasons.push('drawdown-stop:回撤达止损阈值');
      const pnl=targetPos&&price!=null?positionPnL({qty:targetPos.qty??targetPos.shares,price,cost:targetPos.cost}):null;
      if(pnl)trace.push('takeover-04:positionPnL');
      const hard=reasons.some(r=>r.startsWith('ledger-')&&policy.requireLedgerBalanced)||
        reasons.some(r=>r.startsWith('cannot-trade')||r.startsWith('order-')||
          r.startsWith('t1-')||r.startsWith('drawdown-stop')||
          r.startsWith('account-cross')||r.startsWith('account-missing')||
          r.startsWith('account-unbound')||r.startsWith('order-qty-invalid')||
          r.startsWith('order-code-mismatch')||r.startsWith('order-account-cross')||r.startsWith('order-rejected')||
          r.startsWith('positions-ledger-mismatch')||r.startsWith('insufficient-cash')||
          r.startsWith('cash-unknown')||r.startsWith('concentration-'));
      stages.paper=stage('paper',hard?'blocked':(reasons.length?'unknown':'ok'),reasons,
        {reconcile:rec,concentration:conc,canTrade:view,sellable,fill,cost,drawdown:dd,alert,pnl,
         pricedPositions:priced.map(p=>({code:p.code,priceSource:p.priceSource}))},trace);
    }
    traceAll.push(...stages.paper.trace);
  }

  // ---- 6 通知回执（只判状态机，不实发） ----
  {
    const trace=[];const reasons=[];
    if(input.notify&&typeof input.notify.state==='string'){
      // 第二十轮：真实回执状态原样判定，受理不等于实收，不伪造迁移。
      const receipt=input.notify;
      let st=receipt.state;
      if(st==='confirmed'&&(receipt.code!==code||!Number.isSafeInteger(receipt.at)||
          receipt.at<=0||receipt.at>now||receipt.conflict||payloadRejection(receipt)||
          simulatedMarker(receipt)||!receipt.source||!receipt.channel||
          new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(receipt.at)!==input.targetDay)){
        st='unknown';
        reasons.push('receipt-unbound:实收缺少同股当日无冲突回执');
      }
      if(st==='rejected')reasons.push('receipt-rejected:回执明确拒绝');
      else if(st==='accepted')reasons.push('receipt-accepted-not-confirmed:网关受理不等于实收');
      else if(st!=='confirmed')reasons.push('receipt-'+st+':回执未决不记成功');
      stages.notify=stage('notify',st==='confirmed'?'ok':st==='rejected'?'blocked':'unknown',reasons,
        {receipt:{state:st,at:input.notify.at??null,channel:input.notify.channel??null,
          source:input.notify.source??null,conflict:!!input.notify.conflict},
         note:'本股真实回执判定，受理不等于实收'},trace);
    }else if(input.notify){
      const t=receiptTransition(input.notify.current,input.notify.next);
      trace.push('takeover-02:receiptTransition');
      if(!t.ok)reasons.push('receipt-illegal-transition');
      stages.notify=stage('notify',t.ok?'ok':'blocked',reasons,
        {transition:t,note:'仅状态机判定，未实发飞书'},trace);
    }else{
      stages.notify=stage('notify','skipped',['notify-not-provided:未配置通知判据，不冒充已实发'],{},trace);
    }
    traceAll.push(...stages.notify.trace);
  }

  // ---- 7 复盘学习（与实时行情解耦，但防未来函数+证据门） ----
  {
    const trace=[];const reasons=[];
    const prices=Array.isArray(input.reviewPrices)?input.reviewPrices:[];
    const tIdx=Number.isInteger(input.signalIndex)?input.signalIndex:null;
    const windows=tIdx!=null?reviewWindows(prices,tIdx,input.reviewWindowList||[1,3,5,10,20],input.costPct??0):null;
    if(windows)trace.push('takeover-05:reviewWindows');
    const rets=Array.isArray(input.reviewReturns)?input.reviewReturns:[];
    const hr=hitRate(rets,input.hitThresholdPct??0);trace.push('takeover-05:hitRate');
    const po=payoff(rets);trace.push('takeover-05:payoff');
    // 12复盘学习：健康结论必须经逐样本溯源复算。裸 reviewReturns
    // 或与 reviewSamples 不一致的收益只保留描述统计，health 恒 unknown，
    // 不得把无来源/串样本收益升级为 healthy（复用 wire04 既有判定）。
    const healthEvidence=adaptCoreChainHealth({reviewReturns:rets,
      reviewSamples:input.reviewSamples,reviewReturnsMeta:input.reviewReturnsMeta});
    const health={...strategyHealth(rets),health:healthEvidence.health,
      provenanceStatus:healthEvidence.status,
      provenanceReasons:healthEvidence.reasons??[],
      acceptance:'not-formally-accepted'};
    trace.push('takeover-05:strategyHealth','wire04:adaptCoreChainHealth');
    const evd=reviewEvidence(input.reviewEvidence||{});trace.push('takeover-05:reviewEvidence');
    const look=noLookahead(input.reviewFeatures??[],now);
    // T+n 至少需要 n 个自然日。该下界只否决不可能成熟的窗口，
    // 不替代主工程的交易日历、首次提示时刻及样本冻结证据。
    if(evd.complete){
      const row=input.reviewEvidence;
      const days=Number(String(row.window).trim().replace(/^T\+/i,''));
      const elapsed=Date.parse(input.targetDay)-Date.parse(String(row.signalDate).slice(0,10));
      if(row.code!==code)evd.missing.push('review-cross-stock');
      if(!fin(elapsed)||elapsed<days*86400000)evd.missing.push('window-not-mature');
      if(!look.ok||guardBlocked)evd.missing.push('decision-or-feature-time-invalid');
      if(evd.missing.length)evd.complete=evd.learnable=false;
    }
    const learn=learningState(input.learningState||'pending',evd.learnable?input.reviewEvidence:{});
    trace.push('takeover-05:learningState');
    trace.push('takeover-05:noLookahead');
    if(!look.ok)reasons.push('review-lookahead:'+(look.violations||[look.reason||'unknown']).join(','));
    if(!evd.complete)reasons.push('review-evidence-incomplete:'+evd.missing.join(','));
    if(hr.kind==='missing')reasons.push('review-no-valid-samples');
    else if(health.health==='unknown')reasons.push('review-health-provenance:'+health.provenanceStatus);
    stages.review=stage('review',!look.ok?'blocked':(reasons.length?'unknown':'ok'),reasons,
      {windows,hitRate:hr,payoff:po,health,healthEvidence,evidence:evd,learning:learn},trace);
    traceAll.push(...stages.review.trace);
  }

  // ---- 8 验收门禁（永不自签：无基线/证据即拒绝）+ UI状态 + 审计脱敏 ----
  {
    const trace=[];const reasons=[];
    const stats=input.acceptanceItems?acceptanceStats(input.acceptanceItems):(input.acceptanceStats||null);
    trace.push('takeover-04:acceptanceStats');
    const gate=signoffGate(stats,input.signoffEvidence||{},input.baselineTotal);
    trace.push('takeover-04:signoffGate');
    if(!gate.allowed)reasons.push('signoff-denied:'+gate.reason);
    const ui=uiState({loading:false,error:guardBlocked?'guard-blocked':null,
      rows:ev?[ev]:null,permission:stages.guard.detail.permission?.allowed});
    trace.push('takeover-02:uiState');
    const audit=auditRecord({actor:input.actor||'pipeline',action:'runPipeline',target:code||'unknown',
      time:fin(now)?new Date(now).toISOString():null,traceId:input.traceId||'pipeline-local',
      before:{},after:{provenance:provenance??null,apiKey:input.apiKey??undefined}});
    trace.push('takeover-06:auditRecord','takeover-06:maskSensitive');
    stages.acceptance=stage('acceptance',gate.allowed?'ok':'unknown',reasons,
      {stats,gate,uiState:ui,auditValid:audit.valid,
       auditAfter:maskSensitive(audit.record?.after||{}).value},trace);
    traceAll.push(...stages.acceptance.trace);
  }

  // ---- 可解释判定 ----
  const blockedStages=PIPELINE_STAGES.filter(s=>stages[s].status==='blocked');
  let verdict;
  if(blockedStages.length){
    verdict={status:'blocked',explain:`硬守卫阻断于 ${blockedStages.join('/')}: `+
      blockedStages.flatMap(s=>stages[s].reasons).join('; ')};
  }else if(stages.evidence.status==='miss'){
    const missIds=[...(ev?.fourteen.items||[]),...(ev?.rules36.items||[])]
      .filter(i=>i.status==='miss').map(i=>i.id);
    verdict={status:'rejected',explain:'证据判定未满足: '+missIds.join(',')};
  }else if(stages.evidence.status!=='ok'||stages.pool.status!=='ok'||
           stages.paper.status!=='ok'||stages.market.status==='degraded'||
           stages.radar.status==='degraded'){
    const why=['market','pool','evidence','paper','radar']
      .filter(s=>stages[s].status!=='ok')
      .map(s=>`${s}=${stages[s].status}(${stages[s].reasons.join(';')||'无'})`).join(' | ');
    verdict={status:'incomplete',explain:'判据不全不下信号: '+why};
  }else if(policy.requirePatternHit&&!(ev.patterns.counts.hit>=1)){
    verdict={status:'rejected',explain:'六形态无一命中'};
  }else{
    verdict={status:simulated?'candidate-simulated':'candidate',
      explain:`十四${ev.fourteen.counts.hit}/14、36规则${ev.rules36.counts.hit}/36、形态命中${ev.patterns.counts.hit}/6，`+
        `融合价${price}(${fused.kind}/${fused.confidence})，双账平衡，池内=${inPool}`+
        (ev.strategyEvidence?`，策略证据调度门${ev.strategyEvidence.gate?.state}/K线挂载${Object.values(ev.strategyEvidence.attachments).filter(a=>a.status==='attached').length}/5新增0票/自算${ev.strategyEvidence.selfCalc?.overall}结构${ev.strategyEvidence.selfCalc?.structure?.state}`:'')+
        (simulated?'；模拟回包仅联调，不得作真实信号/下单依据':'')};
  }
  return stripSensitive({code:code??null,provenance:provenance??null,simulated,now:now??null,
    verdict,stages,trace:traceAll,
    takeoverModulesUsed:[...new Set(traceAll.map(t=>t.split(':')[0]))].sort(),
    policy});
}

// 全量逐项链路核查（本地可枚举口径）：C329 绑定逐项空载荷分发不得假 executed、
// 40卡空回包不得 ok、105路由权限 fail-closed。1229 全量清单在主工程 #168 台账，
// 本地无权威清单的部分如实标 unverifiable-locally，绝不冒充全核/签收。
export function auditChainCoverage(){
  const items=[];
  for(const b of C329_BINDINGS){
    let r;try{r=dispatchBinding(b.id,{});}catch(e){r={state:'threw',ok:false,error:String(e?.message||e)};}
    items.push({kind:'C329-binding',id:b.id,module:b.module,handler:`${b.file}:${b.handler}`,
      check:'empty-payload-not-executed',pass:r.state!=='executed'&&r.ok!==true,observed:r.state});
  }
  const stats=registry.stats();
  for(const card of registry.cards){
    let vm;try{vm=registry.buildCardViewModel(card.id||card.cardId,{});}catch(e){vm=null;}
    const routes=vm?.routes||[];
    items.push({kind:'card',id:card.id||card.cardId,check:'empty-payload-not-ok',
      pass:!!vm&&routes.every(r=>r.dataState!=='ok'),observed:routes.map(r=>r.dataState).join(',')||'no-routes'});
  }
  const routePaths=[...new Set(Object.keys(registry.routeIndex).map(k=>k.split(' ').slice(1).join(' ')))];
  for(const path of routePaths){
    const viewWrite=permissionFor('view','POST',path);
    const unknownRole=permissionFor('__unknown__','GET',path);
    items.push({kind:'route',id:path,check:'permission-fail-closed',
      pass:unknownRole.allowed!==true,observed:`viewPOST=${viewWrite.allowed},unknownGET=${unknownRole.allowed}`});
  }
  const byKind={};
  for(const i of items){byKind[i.kind]=byKind[i.kind]||{total:0,pass:0,fail:0};
    byKind[i.kind].total++;i.pass?byKind[i.kind].pass++:byKind[i.kind].fail++;}
  return {scope:'local-enumerable',registryStats:stats,byKind,
    total:items.length,passed:items.filter(i=>i.pass).length,
    failed:items.filter(i=>!i.pass),
    full1229:{status:'unverifiable-locally',
      note:'1229权威清单与正式签收在主工程#168/#1148，本地仅逐项核查C329绑定+40卡+105路由，不冒充1229全核'}};
}
