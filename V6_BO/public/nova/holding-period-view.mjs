import {h,table,format} from './ui.js';
import {paperMetric} from './strategy-comparison-view.mjs';
const periods=[1,3,5,10,20],finite=x=>typeof x==='number'&&Number.isFinite(x);
const names={'no-buy-fills':'无买入成交','no-closed-trades':'尚无平仓','unsettled-paper-estimate':'含未平仓估值','closed-paper-estimate':'已平仓纸面估算'};
// Only the original returned daily ledger; indices are original session
// ordinals, not fabricated calendar dates. No synthetic baseline point.
export function projectHoldingEquityPath(period,initialCash){
 const report=period?.report,m=report?.metrics,rows=report?.equity;
 if(!['no-closed-trades','unsettled-paper-estimate','closed-paper-estimate'].includes(period?.status)||
  !Number.isSafeInteger(period.buyFills)||period.buyFills<=0||!finite(initialCash)||initialCash<=0||
  typeof period.evidenceFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(period.evidenceFingerprint)||
  !m||m.initialCash!==initialCash||!Array.isArray(rows)||rows.length<2||rows.length>40000||
  !Array.isArray(report.orders)||report.orders.filter(o=>o?.side==='buy'&&o.status==='filled').length!==period.buyFills||
  !Array.isArray(report.cashFlows)||!report.cashFlows.every(f=>['initial','buy','sell','corporate-action'].includes(f?.kind))||
  report.cashFlows.filter(f=>f.kind==='initial').length!==1)return null;
 if(rows.some((r,i)=>!Number.isSafeInteger(r?.day)||r.day<0||(i>0&&r.day!==rows[i-1].day+1)||
   !finite(r.value)||r.value<=0||!Array.isArray(r.unpriced)||r.unpriced.length||!finite(r.cash)||!finite(r.marketValue)||
   Math.abs(r.value-r.cash-r.marketValue)>.021))return null;
 if(m.finalEquity!==rows.at(-1).value||!finite(m.returnPct)||m.returnPct!==period.markedAccountReturnPct||
  !finite(m.maxDrawdownPct)||m.maxDrawdownPct!==period.drawdownPct)return null;
 let peak=initialCash,maxDrawdown=0,peakDay=null,episode=null;
 const points=rows.map(r=>{
  if(r.value>=peak){
   if(episode&&episode.recoveryDay===null)episode.recoveryDay=r.day;
   peak=r.value;peakDay=r.day;
  }
  const fraction=1-r.value/peak;
  if(fraction>maxDrawdown){
   maxDrawdown=fraction;
   episode={peakDay,troughDay:r.day,recoveryDay:null};
  }
  return {day:r.day,value:r.value,drawdownPct:fraction*100};
 });
 const ret=+(100*(points.at(-1).value/initialCash-1)).toFixed(4);
 if(!finite(ret)||Math.abs(ret-m.returnPct)>1e-7||Math.abs(+(maxDrawdown*100).toFixed(4)-m.maxDrawdownPct)>1e-7)return null;
 return {points,episode,initialCash,returnPct:m.returnPct,maxDrawdownPct:m.maxDrawdownPct};
}
export function describeEpisode(path,data){
 const e=path.episode;
 if(!e)return '账本期间未发生回撤';
 const ds=data.sessionDates,d=data.dataset;
 const dated=Array.isArray(ds)&&ds.length===d?.barsPerStock&&ds[0]===d.firstDate&&ds.at(-1)===d.lastDate&&
  ds.length>path.points.at(-1).day&&ds.every((v,i)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&(!i||v>ds[i-1]));
 const label=i=>dated?ds[i]:'日序 '+i;
 return '峰值 '+(e.peakDay===null?'初始资金':label(e.peakDay))+' · 谷底 '+label(e.troughDay)+' · '+
  (e.recoveryDay===null?'期末尚未收复':'收复 '+label(e.recoveryDay));
}

function coverageNote(report){
 const d=report?.signalExecution,c=d?.scanCoverage;
 if(!c||d.status!=='descriptive-only'||![c.sessions,c.observations,c.unusable,c.stale,d.rankedSignals].every(x=>Number.isSafeInteger(x)&&x>=0)||
  c.unusable+c.stale+d.rankedSignals>c.observations)return '扫描覆盖未核实';
 const usable=c.observations-c.unusable-c.stale;
 return '扫描 '+c.sessions+' 日 · 可评估 '+usable+'/'+c.observations+' 股日 · 质量拒绝 '+c.unusable+' · 过期 '+c.stale+
  (usable?' · 入围 '+d.rankedSignals:' · 未判定');
}

function equityFigure(path,metric){
 const points=path.points,isDD=metric==='drawdownPct',values=points.map(p=>p[metric]);
 let lo=Infinity,hi=-Infinity;for(const v of values){lo=Math.min(lo,v);hi=Math.max(hi,v);}
 if(isDD)lo=0;
 const w=320,hgt=120,ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 320 120');svg.setAttribute('role','img');svg.setAttribute('aria-label',isDD?'原日净值推导的账面回撤':'原研究账本净值');
 const line=document.createElementNS(ns,'polyline');
 const span=hi-lo;
 line.setAttribute('points',values.map((v,i)=>{
  const x=5+(w-10)*i/(values.length-1),ratio=span?(v-lo)/span:0;
  const y=span?(isDD?5+ratio*(hgt-10):hgt-5-ratio*(hgt-10)):(isDD?5:hgt/2);
  return x.toFixed(3)+','+y.toFixed(3);
 }).join(' '));
 line.setAttribute('fill','none');line.setAttribute('stroke','currentColor');line.setAttribute('stroke-width','1.7');line.setAttribute('vector-effect','non-scaling-stroke');svg.append(line);
 return h('figure',{class:'fy-research-equity-figure','data-equity-metric':metric},
  h('figcaption',{},isDD?'回撤 · 由原净值及初始研究资金按原公式绘制':'净值 · 原逐日账本（元）'),
  h('div',{class:'fy-research-equity-axis'},h('span',{},isDD?'0.00%':format(hi)+' 元'),h('span',{},isDD?format(hi)+'%':format(lo)+' 元')),
  svg,h('small',{},'原日序 '+points[0].day+' 至 '+points.at(-1).day+' · '+points.length+' 个原观测点；纵轴仅本图范围，不同图斜率不可直接比较。'));
}
function holdingEquityDisclosure(data,initialCash){
 const choice=h('select',{'aria-label':'选择原回测期限'},data.periods.map(p=>h('option',{value:p.holdDays},p.holdDays+' 日 · '+names[p.status])));
 const output=h('div',{class:'fy-stack','aria-live':'polite'});
 const details=h('details',{class:'fy-details fy-research-equity-workbench'},
  h('summary',{},'原逐日研究净值与回撤'),h('p',{class:'fy-muted'},'只读取本报告随附的账本；日序不冒充实际日期，不补点、不重跑、不选择最佳期限。'),choice,output);
 let last=null;
 const paint=()=>{if(!details.open)return;const p=data.periods.find(r=>String(r.holdDays)===choice.value);if(last===p)return;last=p;
  const path=projectHoldingEquityPath(p,initialCash);
  output.replaceChildren(path?h('div',{class:'fy-stack'},h('p',{class:'fy-muted'},'原研究资金 '+format(path.initialCash)+' 元 · 期末 '+format(path.points.at(-1).value)+' 元 · 估值变化 '+format(path.returnPct)+'% · 最大回撤 '+format(path.maxDrawdownPct)+'%'),
   h('p',{class:'fy-muted'},describeEpisode(path,data)),equityFigure(path,'value'),equityFigure(path,'drawdownPct'),
   h('p',{class:'fy-note'},'历史纸面账本估值，可能含未平仓，不代表实际成交、可实现净收益或独立样本外结果。')):
   h('p',{class:'fy-note'},'该期限未取得完整且口径一致的逐日净值，或没有原买入成交；不绘制替代曲线。'));
 };
 details.addEventListener('toggle',paint);choice.addEventListener('change',paint);
 return details;
}
export function renderHoldingPeriodComparison(data){
 const host=h('section',{class:'fy-section fy-panel','aria-label':'多期限原回测'},h('header',{class:'fy-section-head'},h('h2',{},'多期限原回测')));
 if(data?.schemaVersion!==1||data.mode!=='holding-period-research-comparison'||['canTrade','canTrain','canNotify','verifiedLive','eligibleForPromotion','weightsChanged'].some(k=>data[k]!==false)||data.status!=='descriptive-only'||!Array.isArray(data.periods)||data.periods.length!==periods.length||data.periods.some((p,i)=>!p||p.holdDays!==periods[i]||!Object.hasOwn(names,p.status))){
  host.append(h('p',{class:'fy-note',role:'status'},'多期限研究未完成 · '+String(data?.reason||'缺少可核对的固定期限协议')));return host;
 }
 const p=data.protocol,c=p?.configuration||{},value=x=>finite(x)?String(x):'未知';
 host.append(h('p',{class:'fy-note',role:'status'},'同一数据与研究设定，分别运行原回测器；固定展示1、3、5、10、20日参数，不选择最佳期限。'),
  h('p',{class:'fy-muted'},'研究资金 '+value(c.initialCash)+'；佣金 '+value(c.feeBps)+'bp、滑点 '+value(c.slippageBps)+'bp、卖出税费 '+value(c.sellTaxBps)+'bp。估值截至 '+String(data.asOf||'未知')+'。'),
  h('div',{class:'fy-signal-period-grid','aria-label':'固定期限原回测状态'},data.periods.map(r=>{
   const marked=paperMetric(r.markedAccountReturnPct,r.status!=='no-buy-fills');
   const closed=paperMetric(r.closedAccountReturnPct,r.status==='closed-paper-estimate');
   return h('article',{class:'fy-signal-comparison-card','data-research-status':r.status==='closed-paper-estimate'?'paper':r.status==='no-buy-fills'?'empty':'pending'},
    h('header',{},h('h3',{},r.holdDays+' 日'),h('small',{class:'fy-signal-state'},names[r.status])),
    h('dl',{class:'fy-signal-comparison-values'},h('div',{},h('dt',{},'估值变化'),h('dd',{},marked===null?'不评价':format(marked)+'%')),
     h('div',{},h('dt',{},'全部平仓净值变化'),h('dd',{},closed===null?'未形成结果':format(closed)+'%')),
     h('div',{},h('dt',{},'纸面最大回撤'),h('dd',{},r.status!=='no-buy-fills'&&finite(r.drawdownPct)&&r.drawdownPct>=0&&r.drawdownPct<=100?format(r.drawdownPct)+'%':'未知 / 不评价')),
     h('div',{},h('dt',{},'平仓 / 仍持有'),h('dd',{},value(r.closedTrades)+' / '+value(r.openPositions)))),
    h('p',{class:'fy-muted'},coverageNote(r.report)),
    h('small',{class:'fy-muted'},'固定参数 · 不选最佳期限'));
  })),
  table([{label:'计划持有参数',value:r=>r.holdDays+'日'},{label:'结果状态',value:r=>names[r.status]},
   {label:'已平仓 / 仍持有',value:r=>r.closedTrades+' / '+r.openPositions},
   {label:'账户估值变化',value:r=>r.status!=='no-buy-fills'&&finite(r.markedAccountReturnPct)?format(r.markedAccountReturnPct)+'%':'无买入成交，不评价'},
   {label:'全部平仓后净值变化',value:r=>r.status==='closed-paper-estimate'&&finite(r.closedAccountReturnPct)?format(r.closedAccountReturnPct)+'%':'未形成全部平仓结果'},
   {label:'受阻订单',value:r=>r.blockedOrders}],data.periods),
  holdingEquityDisclosure(data,c.initialCash),
  h('p',{class:'fy-note'},'账户轨迹会随持有期限改变，入场信号集合可能不同。止损可提前退出，停牌、跌停或容量限制可延后；未平仓估值不是成熟策略收益。'),
  h('details',{class:'fy-details','data-fy-professional':'true'},h('summary',{},'期限协议与完整证据'),
   h('p',{},'仅比较原研究扫描器，不是原四体系或全部策略的竞技。各期限原委托、成交、未平仓、净值、现金流及原分割指标随本次证据完整导出。'),
   h('p',{},'原默认期限 '+value(p?.baselinePeriod)+'日结果直接复用；本次协议在计算前形成，但未认证独立预注册、试验额度或样本外。'),
   h('h3',{},'原信号、开盘成交与净收益核对'),
   h('p',{class:'fy-note'},'按原前一交易日收盘信号、纸面开盘买卖、分摊入场费用、退出费用与滑点逐笔核对；未成交和未平仓不补收益。任一结算行无法核对时不发布全部结算金额。'),
   h('ul',{},data.periods.map(row=>{
    const d=row.settledCosts||{};
    return h('li',{},row.holdDays+'日：可核对结算 '+value(d.usableRecords)+' / '+value(d.totalSettledRecords)+
     '；已计划但未成交 '+value(d.unfilledScheduledBuySignals)+'；仍持有 '+value(d.openPositions)+
     '；已结算毛损益 / 费用 / 净损益（元） '+[d.aggregateGrossPnl,d.aggregateFees,d.aggregateNetPnl].map(x=>finite(x)?format(x):'未知').join(' / '));
   })),
   h('h3',{},'已结算份额净收益经验分布'),
   h('p',{class:'fy-note'},'只统计原回测已结算份额的净损益/分摊成本；公司行为证券保守排除，未平仓不补零。部分退出不等于独立样本，分位数不是预测区间或胜率。'),
   h('ul',{},data.periods.map(row=>{const d=row.settledNetDistribution||{},pct=x=>finite(x)?format(x)+'%':'未知';
    return h('li',{},row.holdDays+'日：可用/结算记录 '+value(d.usableRecords)+'/'+value(d.totalSettledRecords)+
     '；覆盖 '+pct(d.coveragePct)+'；P10 / P50 / P90 '+[d.p10Pct,d.p50Pct,d.p90Pct].map(pct).join(' / ')+'；宽度 '+pct(d.empiricalWidthPct));
   })),
   h('h3',{},'已结算份额 · 入场后价格路径'),
   h('p',{class:'fy-note'},'在原开盘成交模型下计算日K价格最大有利/不利变动；退出日仅用开盘价，不借用退出后的高低点。停牌缺价及公司行为保持未知。同一日高低点先后不可知，不是净收益、可成交价格或训练标签。'),
   h('ul',{},data.periods.map(row=>{const d=row.settledExcursions||{},pct=x=>finite(x)?format(x)+'%':'未知';
    return h('li',{},row.holdDays+'日：可用路径 '+value(d.usableRecords)+'/'+value(d.totalSettledRecords)+
     '；平均最大有利 '+pct(d.meanMfePct)+'；平均最大不利 '+pct(d.meanMaePct));
   })),
   h('h3',{},'固定参考路径与收益敏感性'),
   h('p',{class:'fy-note'},'固定±3%价格触及仅为研究参考，不是原买卖阈值。同日双触及标记歧义，缺价停牌删失；入场日触及不代表T+1可卖。按5个交易日区块重采样原账户净值，非独立置信区间或DSR。'),
   h('ul',{},data.periods.map(row=>{
    const labels=row.settledExcursions?.pathLabelCounts||{},u=row.returnUncertainty||{};
    return h('li',{},row.holdDays+'日：双触及歧义 '+value(labels['ambiguous-same-bar'])+'；删失 '+value(labels.censored)+
      '；净值日收益样本 '+value(u.sessions)+'；重采样均值范围 '+(Array.isArray(u.resampledMeanRangePct)?u.resampledMeanRangePct.map(x=>finite(x)?format(x)+'%':'未知').join(' / '):'未知')+
      '；最大绝对收益日占比 '+(finite(u.largestAbsoluteDayShare)?format(u.largestAbsoluteDayShare*100)+'%':'未知')+'；DSR 未验证');
   })),
   h('h3',{},'候选信号与联合纸面成交'),
   h('p',{class:'fy-note'},'全信号分母为原扫描器每个已扫描日去重后的候选，含持仓、资格或仓位限制；条件分母为实际纸面买入批次。部分买入按开盘可负担整手股数和流动性上限区分，部分退出、仍持有和公司行为未知单列。不是全市场信号或真实成交概率。'),
   h('ul',{},data.periods.map(row=>{
    const d=row.report?.signalExecution;
    if(d?.status!=='descriptive-only')return h('li',{},row.holdDays+'日：原信号统计不可核对');
    const pct=x=>finite(x)?format(x)+'%':'未知';
    return h('li',{},row.holdDays+'日：候选 '+value(d.rankedSignals)+'；进入 '+value(d.enteredCohorts)+'（部分 '+value(d.partialEntryCohorts)+
     '）；曾部分退出 '+value(d.ordinaryPartialExitCohorts)+'；完整退出 '+value(d.fullyExitedCohorts)+'；仍持有 / 退出未知 '+value(d.openEntryCohorts)+' / '+value(d.unknownExitCohorts)+
     '；全候选联合完成 '+pct(d.allRankedEntryAndFullExitPct)+'；已入场条件完成 '+pct(d.enteredFullExitPct));
   })),
   h('ul',{},(data.limitations||[]).map(text=>h('li',{},text))),
   h('p',{class:'fy-muted'},'数据指纹 '+String(data.datasetFingerprint||'未知')),
   h('p',{class:'fy-muted'},'协议指纹 '+String(data.protocolFingerprint||'未知'))));
 return host;
}
