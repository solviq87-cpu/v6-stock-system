import {h,table,format,dateTime} from './ui.js';
const labels={fourteen:'十四条原体系',bazi:'八字原体系',gpt:'GPT原体系',python:'Python原体系'};
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const value=x=>finite(x)?String(x):'未知';
// Read-only projections. Never infer approval, a winner or profit from counts.
export function evidenceCoverage(known,total){
 const count=value=>Number.isSafeInteger(value)&&value>=0;
 if(!count(known)||!count(total)||known>total)return {kind:'unknown',label:'覆盖口径待核验',percent:null};
 if(total===0)return {kind:'empty',label:'0 / 0 · 无有效分母',percent:null};
 return {kind:'observed',label:known+' / '+total+' 项有记录',percent:100*(known/total)};
}

export function paperMetric(value,eligible){
 return eligible===true&&typeof value==='number'&&Number.isFinite(value)?value:null;
}

export function researchDisplayPhase({archive=false,explicit=false,missing=false,empty=false,archiveHash=false}={}){
 if(missing)return {state:'missing',label:'本范围缺少封存记录'};
 if(empty)return {state:'empty',label:'本次返回空记录；不代表全市场零结果'};
 if((archive&&!explicit)||archiveHash)return {state:'archive',label:'封存资料 · 保留原始研究时点'};
 return {state:'read',label:explicit?'本次请求返回 · 以原证据时点为准':'已读取资料 · 以原证据时点为准'};
}

export function evidenceCoverageMeter(known,total,label='原证据覆盖'){
 const result=evidenceCoverage(known,total);
 return h('div',{class:'fy-signal-coverage','data-coverage-state':result.kind},h('div',{class:'fy-signal-coverage-label'},h('span',{},label),h('strong',{},result.label)),
  result.percent===null?null:h('div',{class:'fy-signal-coverage-track','aria-hidden':'true'},h('i',{style:'width:'+result.percent.toFixed(3)+'%'})));
}

export function strategyReplayStatus(status){return status==='not-evaluated'?'未评估':status==='no-buy-fills'?'无买入成交':status==='paper-estimate'?'纸面估算':'原状态待核验';}

// Read-only, same-response paper metrics; never reorder systems or elect a winner.
export function projectPaperComparisonBars(systems,comparable){
 if(comparable!==true||!Array.isArray(systems)||systems.length!==4||systems.some(r=>!r||!Object.hasOwn(labels,r.id))||new Set(systems.map(r=>r.id)).size!==4)return null;
 const rows=systems.map(r=>({id:r.id,ret:paperMetric(r.paperReturnPct,r.status==='paper-estimate'),
  dd:r.status==='paper-estimate'&&finite(r.paperDrawdownPct)&&r.paperDrawdownPct>=0&&r.paperDrawdownPct<=100?r.paperDrawdownPct:null}));
 const returns=rows.filter(r=>r.ret!==null).map(r=>Math.abs(r.ret)),drawdowns=rows.filter(r=>r.dd!==null).map(r=>r.dd);
 const maxReturn=returns.length?Math.max(...returns):null;
 const maxDrawdown=drawdowns.length?Math.max(...drawdowns):null;
 const percent=(n,max)=>n===null?null:max===0?0:Math.abs(n)/max*100;
 return {maxReturn,maxDrawdown,rows:rows.map(r=>({...r,returnWidth:percent(r.ret,maxReturn),drawdownWidth:percent(r.dd,maxDrawdown)}))};
}
function paperComparisonBars(data,comparable){
 const chart=projectPaperComparisonBars(data.systems,comparable);
 if(!chart)return h('p',{class:'fy-muted'},'对比图暂不绘制：共同评估范围或原实验条件身份尚未核验。');
 const signed=r=>r.ret===null?h('span',{class:'fy-muted'},'未知 / 不评价'):
  h('div',{class:'fy-research-signed-track','aria-hidden':'true'},
   ...['negative','positive'].map(side=>h('span',{'data-side':side},
    (side==='negative'?r.ret<0:r.ret>0)?h('i',{style:'width:'+r.returnWidth.toFixed(3)+'%'}):null)));
 const drawdown=r=>r.dd===null?h('span',{class:'fy-muted'},'未知'):
  h('div',{class:'fy-research-drawdown-track','aria-hidden':'true'},r.dd>0?h('i',{style:'width:'+r.drawdownWidth.toFixed(3)+'%'}):null);
 return h('section',{class:'fy-research-metric-compare','aria-label':'同报告纸面指标对照'},
  h('h3',{},'同报告纸面指标对照'),
  h('p',{class:'fy-muted'},'固定原体系顺序；收益左负右正，回撤独立尺度，合法零值不补条形。仅本报告描述，不作排名或真实收益认证。'),
  h('p',{class:'fy-muted'},'净值变动半轴 '+(chart.maxReturn===null?'未知':format(chart.maxReturn)+'%')+'；回撤全轴 '+(chart.maxDrawdown===null?'未知':format(chart.maxDrawdown)+'%')+'。两个尺度不能互比。'),
  chart.rows.map(r=>h('article',{class:'fy-research-metric-row'},h('h4',{},labels[r.id]),
   h('div',{class:'fy-research-metric-cell'},h('span',{},'纸面净值变动'),h('strong',{},r.ret===null?'未知 / 不评价':format(r.ret)+'%'),signed(r)),
   h('div',{class:'fy-research-metric-cell'},h('span',{},'纸面最大回撤'),h('strong',{},r.dd===null?'未知':format(r.dd)+'%'),drawdown(r)))));
}
 // Read-only consumption of the original #794 paper receipt, never recompute an account.
export function projectExecutionSummary(row,groupBound){
 const s=row?.executionSummary;
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const number=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
 if(groupBound!==true||!row||!['paper-estimate','no-buy-fills'].includes(row.status)||
  !/^[a-f0-9]{64}$/.test(row.accountEvidenceFingerprint||'')||
  !s||s.schemaVersion!==1||s.basis!=='recorded-rounded-ordinary-paper-fills-and-close-valuations'||
  s.verifiedLive!==false||s.rankingAuthorized!==false||s.canTrade!==false)return null;
 const {ordinaryFillCount,buyFillCount,sellFillCount,settlementExitCount,valuationSessions,investedCloseSessions}=s;
 if(![ordinaryFillCount,buyFillCount,sellFillCount,settlementExitCount,valuationSessions,investedCloseSessions].every(count)||
  buyFillCount+sellFillCount!==ordinaryFillCount||!Number.isSafeInteger(buyFillCount+sellFillCount)||
  row.buyFills!==buyFillCount||(row.status==='paper-estimate')!==(buyFillCount>0)||
  s.status!==(ordinaryFillCount?'paper-receipts-observed':'no-ordinary-fills')||
  valuationSessions===0||investedCloseSessions>valuationSessions)return null;
 // Provider settlements can credit shares without an ordinary buy. Only
 // ordinary notional/fees, not holdings or exits, follow ordinary fill counts.
 const fields=['grossRecordedNotionalCny','recordedOrdinaryFeesCny','grossNotionalToInitialCashPct','maxMarkedInvestedPct'];
 if(fields.some(k=>s[k]!==null&&!number(s[k]))||
  (s.maxMarkedInvestedPct!==null&&s.maxMarkedInvestedPct>100)||
  (!ordinaryFillCount&&fields.slice(0,3).some(k=>s[k]!==null&&s[k]!==0)))return null;
 return {ordinaryFillCount,buyFillCount,sellFillCount,settlementExitCount,valuationSessions,investedCloseSessions,
  grossRecordedNotionalCny:s.grossRecordedNotionalCny,recordedOrdinaryFeesCny:s.recordedOrdinaryFeesCny,
  grossNotionalToInitialCashPct:s.grossNotionalToInitialCashPct,maxMarkedInvestedPct:s.maxMarkedInvestedPct};
}
// The original paper account counts sell/settlement fragments, not winning stocks.
export function projectAccountComparisonMetrics(row,groupBound){
 const receipt=projectExecutionSummary(row,groupBound),m=row?.accountMetrics;
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 if(!receipt||!m||![m.closedTrades,m.openPositions,m.blockedOrders].every(count)||
  !count(receipt.sellFillCount+receipt.settlementExitCount)||
  m.closedTrades!==receipt.sellFillCount+receipt.settlementExitCount||
  m.openPositions!==row.openPositions||m.blockedOrders!==row.blockedOrders||
  typeof m.halted!=='boolean')return null;
 const winRatePct=m.closedTrades>0&&finite(m.winRatePct)&&m.winRatePct>=0&&m.winRatePct<=100?m.winRatePct:null;
 if(m.closedTrades===0&&m.winRatePct!==null&&m.winRatePct!==undefined)return null;
 return {closedTrades:m.closedTrades,winRatePct,openPositions:m.openPositions,blockedOrders:m.blockedOrders,halted:m.halted};
}
function executionReceiptTable(systems,groupBound){
 const rows=systems.map(r=>({id:r.id,receipt:projectExecutionSummary(r,groupBound),metrics:projectAccountComparisonMetrics(r,groupBound)}));
 const amount=(r,k,suffix='')=>r.receipt?.[k]==null?'未知':String(r.receipt[k])+suffix;
 return h('details',{class:'fy-details','data-fy-professional':'true','data-arena-execution-receipt':'true'},
  h('summary',{},'普通纸面成交、记录费用与收盘仓位'),
  h('p',{class:'fy-note'},'仅原研究账户回执；缺档、身份不符或未评估为未知。无普通买入成交仍可能有权益结算形成的持仓或退出。累计成交额/初始资金不是年化换手；不含权益结算费用或独立滑点分解，收盘仓位不代表日内占用。'),
  table([{label:'原体系',value:r=>labels[r.id]},
   {label:'普通成交（买/卖）',value:r=>r.receipt?String(r.receipt.ordinaryFillCount)+'（'+r.receipt.buyFillCount+'/'+r.receipt.sellFillCount+'）':'未知'},
   {label:'权益结算退出',value:r=>amount(r,'settlementExitCount')},
   {label:'纸面成交额（元）',value:r=>amount(r,'grossRecordedNotionalCny')},
   {label:'记录费用（元）',value:r=>amount(r,'recordedOrdinaryFeesCny')},
   {label:'累计成交额/初始资金',value:r=>amount(r,'grossNotionalToInitialCashPct','%')},
   {label:'持仓收盘日/估值日',value:r=>r.receipt?String(r.receipt.investedCloseSessions)+' / '+r.receipt.valuationSessions:'未知'},
   {label:'最大收盘仓位占用',value:r=>amount(r,'maxMarkedInvestedPct','%')},
   {label:'已平仓成交片段',value:r=>value(r.metrics?.closedTrades)},
   {label:'片段胜率',value:r=>finite(r.metrics?.winRatePct)?format(r.metrics.winRatePct)+'%':'未知 / 无已平仓片段'},
   {label:'期末未平仓持仓数',value:r=>value(r.metrics?.openPositions)},
   {label:'受限委托数',value:r=>value(r.metrics?.blockedOrders)},
   {label:'回放风险暂停',value:r=>r.metrics?r.metrics.halted?'已触发':'未触发':'未知'}],rows),
  h('p',{class:'fy-muted'},'胜率按已平仓成交片段计算，不按股票或完整交易次数推算；没有已平仓片段时胜率未知。固定原体系顺序；仅描述记录，不新增排名、交易或生产认证。'));
}
export function renderStrategyComparison(data){
 const host=h('section',{class:'fy-section fy-panel','aria-label':'原策略同条件回放'},h('header',{class:'fy-section-head'},h('h2',{},'原策略同条件回放')));
 if(data?.schemaVersion!==1||data.mode!=='native-strategy-protocol-comparison'||['canTrade','canTrain','canNotify','verifiedLive','eligibleForPromotion','weightsChanged'].some(k=>data[k]!==false)||data.status==='unavailable'||!Array.isArray(data.systems)||data.systems.length!==4||new Set(data.systems.map(r=>r?.id)).size!==4||data.systems.some(r=>!r||!Object.hasOwn(labels,r.id))){
  host.append(h('p',{class:'fy-note',role:'status'},'同条件回放未完成 · '+(data?.reason||'缺少可核对的研究协议')));return host;
 }
 const group=data.fairComparisonGroup,hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 const groupBound=group?.schemaVersion===1&&group.status==='input-identity-bound-not-certified'&&group.productionCertified===false&&group.rankingAuthorized===false&&hash(group.fingerprint)&&group.inputs?.datasetFingerprint===data.datasetFingerprint&&group.inputs?.protocolFingerprint===data.protocolFingerprint&&[group.inputs?.datasetFingerprint,group.inputs?.protocolFingerprint,group.inputs?.snapshotsFingerprint,group.inputs?.pythonEvidenceFingerprint].every(hash)&&['native-paper-prior-liquidity-v1','native-paper-prior-liquidity-open-limits-v2','native-paper-prior-liquidity-daily-state-v3','native-paper-prior-liquidity-dated-limits-v4'].includes(group.inputs?.executionModelVersion);
 const p=data.protocol||{},status=r=>strategyReplayStatus(r.status);
 host.append(h('p',{class:'fy-note',role:'status'},'共同可评估信号 '+value(data.commonEvaluatedSignals)+' / '+value(data.totalCandidateSignals)+' · '+(data.commonEvaluatedSignals>0?'仅为同协议描述，未选出赢家。':'覆盖不足，不能判定策略优劣。')),
  h('p',{class:'fy-muted'},'同一导入样本 · '+String(data.source||'来源未知')+' · '+String(data.dataset?.stocks??'未知')+'只证券；信号 '+String(p.signalStart||'未知')+' 至 '+String(p.signalEnd||'未知')),
  h('p',{class:'fy-muted'},'各体系独立使用相同研究资金 '+value(p.initialCash)+'；佣金 '+value(p.feeBps)+'bp、滑点 '+value(p.slippageBps)+'bp、卖出税费 '+value(p.sellTaxBps)+'bp、最低佣金 '+value(p.minCommission)+'（均为研究设定）。'),
  h('p',{class:'fy-note','data-fair-comparison-group':groupBound?'identity-bound':'unverified'},groupBound?'已记录实验条件身份；跨报告比较仍需核验同一分组及原始证据。':'实验条件身份待核验；跨报告比较条件尚未满足。'),
  h('div',{class:'fy-signal-comparison-grid','aria-label':'四体系原覆盖与回放状态'},data.systems.map(r=>{
   const eligible=r.status==='paper-estimate',ret=paperMetric(r.paperReturnPct,eligible),drawdown=paperMetric(r.paperDrawdownPct,eligible);
   return h('article',{class:'fy-signal-comparison-card','data-research-status':eligible?'paper':r.status==='no-buy-fills'?'empty':'unknown'},
    h('header',{},h('h3',{},labels[r.id]),h('small',{class:'fy-signal-state'},status(r))),
    evidenceCoverageMeter(r.coverage?.evaluated,r.coverage?.total,'原信号评估覆盖'),
    h('dl',{class:'fy-signal-comparison-values'},h('div',{},h('dt',{},'未知信号'),h('dd',{},value(r.coverage?.unknown))),
     h('div',{},h('dt',{},'纸面净值变动'),h('dd',{},ret===null?'未知 / 不评价':format(ret)+'%')),
     h('div',{},h('dt',{},'纸面回撤'),h('dd',{},drawdown===null?'未知':format(drawdown)+'%'))),
    h('small',{class:'fy-muted'},'仅比较原回放记录，不是实际成交或策略胜负。'));
  })),
  paperComparisonBars(data,groupBound&&Number.isSafeInteger(data.commonEvaluatedSignals)&&data.commonEvaluatedSignals>0&&Number.isSafeInteger(data.totalCandidateSignals)&&data.commonEvaluatedSignals<=data.totalCandidateSignals),
  table([{label:'体系',value:r=>labels[r.id]},{label:'状态',value:status},
   {label:'已评估 / 总信号',value:r=>value(r.coverage?.evaluated)+' / '+value(r.coverage?.total)},
   {label:'未知',value:r=>value(r.coverage?.unknown)},
   {label:'纸面净值变动',value:r=>r.status==='paper-estimate'&&finite(r.paperReturnPct)?format(r.paperReturnPct)+'%':'未评估或无买入成交'},
   {label:'纸面回撤',value:r=>r.status==='paper-estimate'&&finite(r.paperDrawdownPct)?format(r.paperDrawdownPct)+'%':'未知'}],data.systems),
  executionReceiptTable(data.systems,groupBound),
  h('p',{class:'fy-note'},'零交易不表示策略胜出；纸面估算含成本和可能未平仓估值，不等于真实成交、独立收益验证或启用批准。'),
  ...(Array.isArray(data.complementarity?.pairs)&&data.complementarity.pairs.length===6?
   [h('details',{class:'fy-details'},h('summary',{},'策略互补性 · 重复候选与覆盖'),
    h('p',{class:'fy-note'},data.complementarity.note),
    table([{label:'原体系对',value:r=>(labels[r.a]||'未知')+' / '+(labels[r.b]||'未知')},
     {label:'共同已评估 / 全部',value:r=>value(r.commonEvaluated)+' / '+value(r.total)},
     {label:'共同通过 / 各自独有',value:r=>[r.bothPass,r.onlyAPass,r.onlyBPass].map(value).join(' / ')},
     {label:'未知 / 缺记录',value:r=>value(r.unknownEither)+' / '+value(r.missingEither)},
     {label:'通过候选重叠率',value:r=>finite(r.passOverlap)?format(r.passOverlap*100)+'%':'未知'},
     {label:'共同通过且两账户买入',value:r=>value(r.sharedPassBothBought)},
     {label:'版本',value:r=>r.mixedVersions?'混合版本 · 仅描述':'未认证独立性'}],data.complementarity.pairs),
    h('p',{},'不调整原策略权重、不新增候选或订单。没有真实消融和成熟结果前，不宣称重复信号能增加收益。'))]:[]),
  h('p',{class:'fy-muted'},'本表仅比较原四体系；页面其他回测和混合策略指标分别保留，不能直接合并排名。'),
  h('details',{class:'fy-details','data-fy-professional':'true'},h('summary',{},'研究协议与限制'),
   h('p',{},'原退出模型：入场后下一可执行交易日开盘研究退出，保留T+1、停牌和涨跌停限制；不能退出时仍保留持仓。估值截至 '+String(p.valuationThrough||'未知')+'。'),
   h('p',{},'最多持仓 '+value(p.maxPositions)+'，单笔研究资金比例 '+(finite(p.allocationPct)?format(p.allocationPct*100)+'%':'未知')+'；账面回撤暂停阈值 '+value(p.maxDrawdownPct)+'%。这些设定不改变正式账户风险预算。'),
   h('p',{},'输入记录的取得时点 '+(data.retrievedAt?dateTime(data.retrievedAt):'未知')+'（未独立核验）；不代表每个历史日当时已知的信息。'),
   h('ul',{},(data.limitations||[]).map(text=>h('li',{},text))),
   h('p',{class:'fy-muted'},'执行模型版本 '+(groupBound?group.inputs.executionModelVersion:'未知')),
   h('p',{class:'fy-muted'},'实验条件身份 '+(groupBound?group.fingerprint:'未知')),
   h('p',{class:'fy-muted'},'数据指纹 '+String(data.datasetFingerprint||'未知')),
   h('p',{class:'fy-muted'},'信号指纹 '+String(data.signalsFingerprint||'未知')),
   h('p',{class:'fy-muted'},'协议指纹 '+String(data.protocolFingerprint||'未知'))));
 return host;
}
