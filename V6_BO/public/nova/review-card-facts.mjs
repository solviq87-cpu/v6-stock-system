import {radarCardCheck} from './radar-card-check.mjs';
import {projectLearningFusion} from './learning-readout.mjs';
import {archiveMatches} from './observation-archive.mjs';
import {archivePriceMetadataValid,archivePriceValid} from './research-card-archive.mjs';
import {checkedIndexClose} from './reference-index-read.mjs';
import {labelFacts} from './close-labels.mjs';
import {monthlyFacts} from './etf-monthly-facts.mjs';
import {scanFacts,digestFacts,sectorFacts} from './close-scan-panel.mjs';
import {scanScoreLines} from './scan-score-readout.mjs';
import {payloadRejection,simulatedMarker,isStrictDateString} from './muse-wiring-state.mjs';

// Scoped diagnostics never supply a rejected route to the contract checker.
// Only explicit native fields are shown. Unknown records and secret values
// are never copied into the UI or exported evidence.
const count=n=>Number.isSafeInteger(n)&&n>=0;
function result(raw,path){
 const payload=raw[path];
 if(payload?.ok!==true||!payload.result)return null;
 const {result,...envelope}=payload;
 return payloadRejection(envelope)||simulatedMarker(envelope)||result.canTrade===true||
  result.locked||result.error||result.denied||Object.is(result.ok,false)||result.simulated?null:result;
}
export function verifyArchiveReceipt(raw,code){
 const a=raw?.result,b=a?.lastBar;
 const {recordedAt,...observation}=a||{};
 if(a?.status==='empty'){
  if(raw.ok!==true||a.schemaVersion!==1||a.mode!=='research-workspace'||a.view!=='archive'||
     a.symbol!==code||!/^\d{6}$/.test(code)||a.total!==0||a.researchOnly!==true||a.canTrade!==false||
     a.canNotify!==false||a.productionWeightsChanged!==false||!Number.isSafeInteger(a.asOf)||a.asOf<=0||
     a.asOf>Date.now()||!['not-present','verified'].includes(a.availability)||
     ['lastBar','runId','tradeDate','observationHash','recordedAt','deliveryStage'].some(k=>k in a))
   throw Error('研究档案空状态与请求不一致');
  return a;
 }
 if(raw?.ok!==true||a?.schemaVersion!==1||a.mode!=='research-workspace'||a.view!=='archive'||a.symbol!==code||
    a.researchOnly!==true||a.canTrade!==false||a.canNotify!==false||a.productionWeightsChanged!==false||
    ![a.runId,a.version,a.observationHash].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v))||
    ![a.total,a.bars,a.analysisAt,a.recordedAt,a.asOf,b?.knownAt].every(v=>count(v)&&v>0)||
    b.knownAt>a.analysisAt||a.analysisAt>a.recordedAt||a.recordedAt>a.asOf||a.asOf>Date.now()||
    !isStrictDateString(a.tradeDate)||b.date!==a.tradeDate||b.provider!==a.provider||!archivePriceValid(b,a,a.analysisAt)||
    !archivePriceMetadataValid(observation,a,a.analysisAt)||
    !['eastmoney','tencent'].includes(a.provider)||b.priceBasis!==a.priceBasis||
    a.priceBasis!=='unadjusted'||!Number.isFinite(b.close)||b.close<=0||
    typeof a.deliveryStage!=='string'||!a.deliveryStage||typeof a.receiverConfirmed!=='boolean'||
    (a.receiverConfirmed&&a.gatewayAccepted!==true))throw Error('研究档案来源、版本或原始时点未通过核对');
 return a;
}
// The fiscal date and the first time we could read the filing are distinct.
// Keep the statement and cash-flow document identities visible together.
export function statementFacts(s,code,day,snapshotId,asOf){
 if(!s||s.symbol!==code||s.day!==day||s.snapshotId!==snapshotId||!/^[a-f0-9]{24}$/.test(snapshotId)||
    !Number.isSafeInteger(asOf)||asOf>Date.now()||!Number.isSafeInteger(s.knownAt)||s.knownAt>asOf||
    s.canTrade!==false||s.canNotify!==false||s.researchOnly!==true)return [];
 const roe=s.fields?.roePct,debt=s.fields?.debtAssetsPct,cash=s.fields?.freeCashflow;
 const valid=x=>x?.code===code&&Number.isFinite(x.value)&&x.verifiedExternal===false&&
  isStrictDateString(x.reportDate)&&isStrictDateString(x.publicationDate)&&x.reportDate<=x.publicationDate&&
  x.publicationDate<=day&&Number.isSafeInteger(x.availableAt)&&x.availableAt<=s.knownAt&&
  x.availableAt>=Date.parse(x.publicationDate+'T00:00:00+08:00')&&x.recordedAt===x.availableAt;
 const hash=roe?.evidenceId?.split?.(':')?.[0];
 if(!/^[a-f0-9]{64}$/.test(hash)||![roe,debt].every((x,i)=>valid(x)&&x.periodKind==='period'&&
    x.source==='eastmoney-financials'&&x.unit==='percent'&&x.reportDate===roe.reportDate&&
    x.publicationDate===roe.publicationDate&&x.evidenceId===hash+'::'+x.reportDate+':'+(i?'debtAssetsPct':'roePct')))return [];
 const rows=['东方财富 · '+code+' · 报告期 '+roe.reportDate+' · 披露 '+roe.publicationDate+
  ' · 加权净资产收益率 '+roe.value+'% · 资产负债率 '+debt.value+'% · 原件 '+hash.slice(0,12)];
 if(valid(cash)&&cash.unit==='CNY'&&cash.source==='eastmoney-cashflow'&&cash.reportDate===roe.reportDate&&
   cash.publicationDate===roe.publicationDate&&/^[a-f0-9]{64}$/.test(cash.rawHash)&&
   cash.evidenceId===cash.rawHash+':'+hash+':'+roe.reportDate+':freeCashflow'&&
   Number.isFinite(cash.operatingCashCny)&&Number.isFinite(cash.capexCashCny)&&cash.capexCashCny>=0&&
   Math.round(cash.operatingCashCny*100)-Math.round(cash.capexCashCny*100)===Math.round(cash.value*100))
  rows.push('自由现金流 '+cash.value+' 元 · 经营现金净额 '+cash.operatingCashCny+
   ' 元减购建支出 '+cash.capexCashCny+' 元 · 原件 '+cash.rawHash.slice(0,12));
 rows.push('批次 '+snapshotId+' · 证据截至北京时间 '+new Date(s.knownAt+28800000).toISOString().slice(0,19).replace('T',' ')+
  ' · 仅供当前研究，不证明历史决策时已取得。');
 return rows;
}
export function reviewCardFacts(id,table,raw,{code,date,scan}){
 const facts=[];
 if(id==='C01'||id==='C12'){
  const diag=table['/api/diag'],f=diag?.financial;
  if(diag?.ok===true&&f?.source==='eastmoney'&&f.stale===false&&count(f.total)&&f.total>0&&f.total<=40&&
     isStrictDateString(f.season)&&/-(03-31|06-30|09-30|12-31)$/.test(f.season)&&
     isStrictDateString(f.updated)&&f.updated>=f.season&&Number.isSafeInteger(f.receivedAt)&&
     f.receivedAt>=Date.parse(f.updated+'T00:00:00+08:00')&&f.receivedAt<=Date.now())
   facts.push('东方财富财报 · 报告期 '+f.season+' · 最新披露页沪深同季 '+f.total+' 家 · 更新 '+f.updated+' · 仅为该页样本');
 }
 if(table['/api/mobile-digest']?.source==='dated-close-digest')facts.push(digestFacts(table['/api/state'],table['/api/mobile-digest']));
 if(['C01','C02','C17','C38'].includes(id)){
  const indices=checkedIndexClose(table['/api/state'],date);
  if(indices)for(const r of indices)facts.push(date+' · '+r.name+' '+r.price+' 点 · 昨收 '+r.previousClose+
    ' · '+r.changePct+'% · 腾讯收盘参考 '+new Date(r.quoteAt).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai'})+
    '，仅历史观察，不可交易。');
  const pair=table['/api/state']?.external?.items?.margin;
  if(pair?.source==='sse+eastmoney-szse'&&pair.partial===false&&pair.date<=date&&pair.canTrade===false&&
     pair.canNotify===false&&typeof pair.note==='string'&&pair.rzBalance+pair.rqBalance===pair.totalBalance)
   facts.push(pair.note);
  const m=table['/api/state']?.singleExchangeMargin;
  if(m?.day===date&&m?.canTrade===false&&m.canNotify===false&&['sse','szse'].includes(m.exchange)&&
     [m.rzBalance,m.rqBalance].every(v=>Number.isFinite(v)&&v>=0)){
   facts.push(date+' · '+(m.exchange==='sse'?'沪市':'深市')+'融资余额 '+(m.rzBalance/1e8).toFixed(2)+
     ' 亿元 · 融券余额 '+(m.rqBalance/1e8).toFixed(2)+' 亿元 · 缺另一交易所同日披露，未计算合计。');
  }
 }
 if(id==='C02'){
  const b=table['/api/state']?.localCloseBreadth;
  if(b?.day===date&&b.kind==='local-close-breadth'&&b.canTrade===false&&b.canNotify===false&&
     [b.adv,b.dec,b.flat,b.observed,b.total].every(count)&&b.observed>0&&b.observed<=b.total&&
     b.adv+b.dec+b.flat===b.observed)
   facts.push(date+' '+b.source+' · 有量 '+b.observed+'/'+b.total+' · 涨 '+b.adv+' 跌 '+b.dec+' 平 '+b.flat+' · 不作实时信号');
 }
 if(id==='C05'){
  const items=table['/api/search']?.items;
  const found=Array.isArray(items)?items.filter(r=>r?.code===code):[];
  if(found.length===1&&Number.isFinite(found[0].price)&&found[0].price>0)
   facts.push('搜索代码与回包一致 · '+code+' · 报价 '+found[0].price+' 元，请核对原时点');
 }
 if(id==='C11'||id==='C39'){
  const history=table['/api/investment-assistant/history'];
  if(history?.ok===true&&history.readOnly===true&&history.canTrade===false&&Array.isArray(history.rows)&&count(history.capturedTransitions)){
   facts.push('已归档状态变化 '+history.capturedTransitions+' 条，本页 '+history.rows.length+' 条。'+
    (history.wholeHistoryComplete===true?'':'归档起点之前的历史未知。')+'不能据此认定收件。');
  }
 }
 if(id==='C17'){
  const index=table['/api/reference-indexes'];
  if(!checkedIndexClose(table['/api/state'],date)&&index?.historicalOnly===true&&index.closeDay===date&&index.canTrade===false&&index.canNotify===false){
   for(const row of Object.values(index.items))
    facts.push(row.name+' · 收盘 '+row.price+' · 涨跌 '+row.changePct+'% · 原时点 '+
      new Date(row.quoteAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+' · 腾讯单源，仅供复盘');
  }
 }
 if(id==='C19'){
  const news=table['/api/research/news-evidence']?.result;
  if(news?.readonly===true&&count(news.total)&&Array.isArray(news.rows)&&news.rows.length<=news.total)
   facts.push('新闻档案 '+news.total+' 条 · 本页 '+news.rows.length+' 条，未检出不代表没有风险。');
 }
 if(id==='C03'||id==='C20'){
  const path=id==='C03'?'/api/v6/matches':'/api/strategy/dashboard';
  if(table[path]?.source==='dated-close-scan'&&table[path].scan?.day===date)facts.push(scanFacts(table[path].scan));
  const review=raw[path]?.closeReview;
  if(review?.kind==='local-close-review'&&review.day===date&&review.canTrade===false&&review.canNotify===false&&
    review.fullMarketVerified===false&&review.decisionUsable===false&&review.completeForScope===false&&
    [review.adv,review.dec,review.flat,review.total,review.observed].every(count)&&
    review.adv+review.dec+review.flat===review.observed&&review.observed>0&&review.observed<=review.total&&
    Array.isArray(review.rows)&&review.rows.length===review.reviewed&&review.reviewed<=review.observed&&
    count(review.knownAt)&&review.knownAt<=Date.now()&&!payloadRejection(review)&&!simulatedMarker(review)){
   facts.push(date+' 收盘样本 '+review.observed+'/'+review.total+' · 已复核日线 '+review.reviewed+
    ' 只，仅展示历史计算，正式扫描和策略评分仍待核实。');
   facts.push(...scanScoreLines(review,date));
   const selected=review.rows.filter(r=>r.code===code);
   if(selected.length===1){
    const row=selected[0];
    if([row.price,row.ma5,row.ma10,row.ma20].every(v=>Number.isFinite(v)&&v>0))
     facts.push(code+' · 收盘 '+row.price+' 元 · 五日、十日、二十日均线 '+
       [row.ma5,row.ma10,row.ma20].map(n=>n.toFixed(3)).join(' / '));
    if(Array.isArray(row.rules)&&row.rules.length===6&&new Set(row.rules.map(r=>r.id)).size===6){
     const counts=['hit','miss','unknown'].map(state=>row.rules.filter(r=>r.state===state).length);
     if(counts.reduce((a,b)=>a+b,0)===6)
      facts.push('六项历史条件 · 符合 '+counts[0]+' 项 · 不符合 '+counts[1]+' 项 · 缺证据 '+counts[2]+' 项');
    }
   }
  }
 }
 if(id==='C21'||id==='C32'){
  const agent=table['/api/research/agent-status']?.agent;
  if(agent?.researchOnly===true&&agent.status==='unconfigured')facts.push('私有研究服务未配置。');
  const runtime=result(raw,'/api/research/learning-runtime');
  if(runtime?.mode==='v6-learning-runtime-preflight'&&runtime.readOnly===true&&runtime.model?.status==='disabled')
   facts.push('运行检查显示模型已停用，未验证推理。');
 }
 if(id==='C22'){
  const r=table['/api/backtest/result'];
  if(r?.empty===true&&r.pending===false&&!r.error)facts.push('没有已保存的回测报告，收益和胜率未知。');
 }
 if(id==='C23'){
  // Same dated GET and selected cohort as C37. Never borrow strategy publications
  // or raw learning rows to fill missing central freezes.
  if(raw['/api/decision-center/pick-review'])facts.push(...radarCardCheck('C37',raw,{code,date}));
  const fusion=table['/api/learn-fused'];
  if(fusion?.report?.audit){
   try{
    const {report,issue}=projectLearningFusion(fusion);
    const a=report.audit;
    facts.push('次日最高涨幅至少 3% · 全部记录 '+a.total+' 条 · 融合入样 '+a.included+
     ' 条 · 已回验但无融合值 '+a.noFusion+' 条 · 待回验 '+a.pending+' 条');
    facts.push('历史 '+a.historical+' · 事后 '+a.posthoc+' · 其他目标 '+a.otherTarget+
     ' · 作废、无效或旧量表 '+(a.voided+a.invalid+a.retired)+' · '+(issue||'历史频率，不代表独立样本外效果'));
   }catch{facts.push('融合统计的目标、时点或样本分母无法核对。');}
  }
  const labels=table['/api/learnall-status'];
  if(labels?.source==='dated-close-labels')facts.push(...labelFacts(labels,scan));
  const l=table['/api/learn-status'];
  if(l?.ok===true&&[l.samples,l.hits,l.pending].every(count)&&l.hits<=l.samples)
   facts.push('样本 '+l.samples+' · 待结算 '+l.pending+' · '+(l.samples?'命中 '+l.hits:'没有可复算的命中率'));
 }
 if(id==='C18'){
  const comparisons=monthlyFacts(table['/api/research/deep/capital-policy']?.result);
  if(comparisons.length)facts.push('深交所月报 · 二级市场成交额，净申赎未知',...comparisons);
 }
 if(id==='C40'){
  const measured=table['/api/research/automatic-evidence']?.result;
  if(measured?.scope==='closing-measurements'&&measured.day===date&&measured.symbol===code&&
     measured.canTrade===false&&measured.canNotify===false&&measured.researchOnly===true){
   facts.push(...statementFacts(measured.statements,code,date,scan?.snapshotId,measured.asOf));
   const {matched,research_candidate:candidates=[],not_matched:miss,insufficient_data:gap}=measured.byRule;
   facts.push(date+' '+code+' · '+measured.provider+' 未复权日线 '+measured.barCount+' 根 · '+
     measured.observations.map(x=>x.name+' '+x.value+x.unit).join(' · '),
     '36 条规则研究候选 '+candidates.length+'，命中 '+matched.length+'，未命中 '+miss.length+'，资料不足 '+gap.length+' · 未纳入知识库，非生产决策');
  }
  const r=table['/api/close-review-evidence']?.result;
  if(r?.day===date&&r.source==='eastmoney+tencent'&&r.historicalOnly===true&&r.canTrade===false&&r.canNotify===false&&
     r.items?.length===r.sealed+r.broken&&r.sealRate===r.sealed/r.items.length)
   facts.push(date+' 东财两池逐股核对腾讯收盘价与涨幅 · 封板 '+r.sealed+' · 炸板 '+r.broken+
    ' · 封板率 '+(100*r.sealRate).toFixed(2)+'% · 盘中封板时刻未核验');
 }
 if(id==='C24'&&table['/api/research/workspace']){
  const a=verifyArchiveReceipt(table['/api/research/workspace'],code);
  if(a.status==='empty')facts.push(a.symbol+' 暂无已封存的研究记录，未生成价格或通知凭证。');
  else {
  facts.push(a.symbol+' · '+(a.provider==='tencent'?'腾讯':'东方财富')+' · '+a.tradeDate+' 未复权收盘 '+a.lastBar.close+' 元 · '+a.bars+
    ' 根日线 · 已封存 '+a.total+' 版 · 版本 '+a.runId.slice(0,12)+' · 原始证据 '+a.observationHash.slice(0,12));
  const stateLabel=x=>!x||x==='unknown'?'证据不足':x==='available'?'可核对':x;
  facts.push('行业归因 '+stateLabel(a.attributionState)+' · 主线对照 '+stateLabel(a.comparisonState)+
    ' · 通知 '+(a.deliveryStage==='awaiting-original-admission'?'等待原规则准入':a.deliveryStage)+' · '+(a.receiverConfirmed?'已确认实收':'未确认实收'));
  }
 }
 if(id==='C24'||id==='C40'){
  const t=table['/api/research/evidence-workbench']?.result;
  if(t?.researchOnly===true&&t.accountMutated===false&&Array.isArray(t.templates))
   facts.push('可用研究模板 '+t.templates.length+' 个，读取未写入账户。');
 }
 if((id==='C17'||id==='C26'&&table['/api/research/public-sectors']?.source==='dated-close-sectors')&&
    scan?.day===date&&sectorFacts(scan))facts.push(sectorFacts(scan));
 if(id==='C26'){
  const r=result(raw,'/api/research/stock-observations');
  const bars=r?.stock?.bars;
  const source=r?.history?.provider;
  if(archiveMatches(r,code,source)&&r.history.tradeDate===date)
   facts.push(({sina:'新浪',eastmoney:'东方财富',tencent:'腾讯'})[source]+'未复权日线 · '+code+' · '+bars.length+' 根 · '+date+' 收盘 '+bars.at(-1).close+' 元 · 只读归档，不证明形态命中。');
  const sectors=result(raw,'/api/research/public-sectors');
  if(sectors?.status==='not-observed'&&sectors.selectionRequired===true)facts.push('未选择板块，无对应观察记录。');
 }
 if(id==='C30'&&table['/api/research/adaptive-latest']?.status==='unconfigured')facts.push('自适应实验未配置，无验证结果。');
 if(id==='C33'){
  const r=result(raw,'/api/system/readiness'),rows=r?.components;
  if(r?.kind!=='runtime-coverage'&&r?.readOnly===true&&Array.isArray(rows)&&rows.length&&rows.every(row=>typeof row?.id==='string')&&new Set(rows.map(row=>row.id)).size===rows.length)
   facts.push('组件 '+rows.length+' 项 · 未核实 '+rows.filter(row=>row.status==='unverified').length+
    ' 项 · 未配置 '+rows.filter(row=>row.status==='unconfigured').length+' 项，不能推断系统全部就绪。');
 }
 if(id==='C35'){
  const data=table['/api/release/requests'];
  if(data?.ok===true&&Array.isArray(data.requests)&&data.requests.length===data.count)facts.push('发布收件箱 '+data.count+' 条，未执行发布。');
 }
 return facts;
}
