// Read-only projection of the two receipts the original live-market research
// entry already returns (phenomena + breadthDaily). No fetch, no DOM, no new
// status enum, no score/threshold: invalid flags or fingerprints collapse the
// whole readout to an explicit unknown with its reason.
const PHENOMENA_MODE='same-capture-market-phenomena-v1';
const BREADTH_MODE='breadth-daily-accumulation-v1';
const HEX64=/^[0-9a-f]{64}$/;
const TYPES={
 'cross-section-divergence':'横截面分布背离','provider-flow-price-disagreement':'供应商估算与价格变化不一致',
 'same-sample-expansion':'同样本上涨范围变化','price-turnover-progression':'价格与成交额同批路径',
 'sector-transition':'冻结板块状态转移','leader-concentration':'板块领涨集中',
 'turnover-crowding':'成交额集中度'
};
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const count=x=>Number.isSafeInteger(x)&&x>=0?String(x):'未知';
const number=x=>finite(x)?x.toLocaleString('zh-CN',{maximumFractionDigits:3}):'未知';
const percent=x=>finite(x)&&x>=0&&x<=1?number(x*100)+'%':'未知';
const text=x=>typeof x==='string'&&x?x:'未知';
const joined=xs=>Array.isArray(xs)?xs.filter(v=>typeof v==='string'&&v).join('、')||'未列明':'未列明';
const clock=x=>Number.isSafeInteger(x)&&x>0&&Number.isFinite(new Date(x).getTime())
 ?new Date(x).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'未知';
const isObject=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const unknown=(reason)=>({status:'unknown',reason,title:'市场判断链待核验',
 description:'同源采样现象或日广度积累的标志、模式或指纹未通过核验，本次不产出指标。'+reason,
 metrics:[],sections:[]});
// Descriptive values only; nested objects stay verbatim (bounded), never
// converted into a score, verdict or probability.
function valuesText(values){
 if(!isObject(values))return '未提供原始值';
 return Object.entries(values).map(([key,value])=>{
  if(value===null||value===undefined)return key+'=未知';
  if(Array.isArray(value)||isObject(value)){
   let raw;try{raw=JSON.stringify(value);}catch{raw=null;}
   return key+'='+(raw?raw.slice(0,180)+(raw.length>180?'…':''):'未知');
  }
  return key+'='+String(value);
 }).join(' · ')||'未提供原始值';
}
export function projectMarketJudgment(market){
 const p=market?.phenomena,b=market?.breadthDaily;
 if(!isObject(p))return unknown('缺少同源采样现象回执');
 if(!isObject(b))return unknown('缺少日广度积累回执');
 const problems=[];
 const gate=(ok,reason)=>{if(!ok)problems.push(reason);};
 // Phenomena receipt: the same-capture contract must be intact, including
 // the authority and certification flags from market-phenomenon-review.
 gate(p.schemaVersion===1,'phenomena.schemaVersion 不符');
 gate(p.mode===PHENOMENA_MODE,'phenomena.mode 不符');
 gate(p.status==='descriptive-unverified','phenomena.status 非描述性未验证回执');
 gate(HEX64.test(p.captureFingerprint||''),'phenomena.captureFingerprint 不是 64 位十六进制指纹');
 gate(p.canTrade===false,'phenomena.canTrade 不符');
 gate(p.canNotify===false,'phenomena.canNotify 不符');
 gate(p.researchOnly===true,'phenomena.researchOnly 不符');
 gate(p.statisticalAnomalyCertified===false,'phenomena.statisticalAnomalyCertified 不符');
 gate(p.exchangeCalendarVerified===false,'phenomena.exchangeCalendarVerified 不符');
 gate(Array.isArray(p.observations)&&Array.isArray(p.unknown)&&Array.isArray(p.hypotheses),'phenomena 观察/缺项/假设集合缺失');
 gate(!Array.isArray(p.observations)||!p.observations.length||
   p.observations.some(row=>isObject(row)&&row.captureFingerprint===p.captureFingerprint),
   'observations 与 base.captureFingerprint 无同源行');
 // Breadth receipt: missing days, conflicts and missing evidence stay unknown.
 gate(b.schemaVersion==='market-breadth-daily/v1','breadthDaily.schemaVersion 不符');
 gate(b.mode===BREADTH_MODE,'breadthDaily.mode 不符');
 gate(b.status!=='unknown','breadthDaily 回执为 unknown：'+text(b.reason));
 gate(b.forwardFilled===false,'breadthDaily.forwardFilled 不符');
 gate(b.researchOnly===true,'breadthDaily.researchOnly 不符');
 gate(b.canTrade===false,'breadthDaily.canTrade 不符');
 gate(b.canNotify===false,'breadthDaily.canNotify 不符');
 gate(b.promotionEligible===false,'breadthDaily.promotionEligible 不符');
 const seq=b.recoverySequence;
 gate(isObject(seq),'breadthDaily.recoverySequence 缺失');
 gate(seq?.gapBreaksRun===true,'recoverySequence.gapBreaksRun 不符');
 gate(seq?.interpolated===false,'recoverySequence.interpolated 不符');
 gate(seq?.canTrade===false,'recoverySequence.canTrade 不符');
 gate(seq?.canNotify===false,'recoverySequence.canNotify 不符');
 gate(seq?.researchOnly===true,'recoverySequence.researchOnly 不符');
 gate(['descriptive-sequence','insufficient-observed-days'].includes(seq?.status),'recoverySequence.status 不符');
 gate(Array.isArray(seq?.runs),'recoverySequence.runs 缺失');
 if(problems.length)return unknown(problems.join('；'));
 const fp=p.captureFingerprint,kept=[],excluded=[];
 for(const row of p.observations){
  if(!isObject(row)||row.captureFingerprint!==fp||row.status!=='descriptive-unverified'||
     row.canTrade!==false||row.canNotify!==false||row.canApprove!==false||row.autoPromotion!==false||
     row.causalInferenceVerified!==false||row.independentValueVerified!==false){
   excluded.push(text(row?.type));continue;
  }
  kept.push(row);
 }
 const unknownRows=p.unknown.map(row=>[text(row?.type),text(row?.reason)+' · 需补：'+joined(row?.required)]);
 for(const type of excluded)unknownRows.push([type+'（同源指纹或权限不符）','本行不计入观察，保留为未知']);
 const hypotheses=p.hypotheses.filter(row=>isObject(row)&&row.status==='unregistered-hypothesis'&&
  row.registered===false&&row.probability===null&&row.canTrade===false&&row.canNotify===false);
 const hypothesisRows=hypotheses.map(row=>['未注册假设 · '+text(row.observationId).slice(0,12),
  '替代解释：'+joined(row.alternatives)+' · 确认需：'+joined(row.confirmation)+
  ' · 失效依据：'+joined(row.invalidatedBy)+' · 待补：'+joined(row.required)]);
 if(!hypothesisRows.length)hypothesisRows.push(['未注册假设','本次没有可展示的未注册假设，未知不等于已排除']);
 const gaps=Array.isArray(b.notedGaps)?b.notedGaps:[];
 const day=b.day,persistence=b.persistence;
 const dayStatus=day?.status==='observed'?'已观察（原判断门禁 '+String(day.decisionUsable)+'）':
  day?.status==='conflict'?'未知（同日来源或指纹冲突）':'未知';
 unknownRows.push(['本次日广度记录 · '+text(day?.date),dayStatus+' · 原因：'+text(day?.reason)+' · 前向补齐：'+(day?.forwardFilled===false?'否':'未知')]);
 for(const gap of gaps)unknownRows.push(['已记录缺口 · '+text(gap?.date),'未知 · '+text(gap?.reason)+'（不补零、不跨缺口插值）']);
 unknownRows.push(['日广度未知日',count(b.unknownDays)+' 天；连续观察段未覆盖日 '+count(seq.unknownDays)+' 天（缺口断开序列）']);
 const runRows=(seq.runs||[]).filter(isObject).map(run=>[text(run.from)+' 至 '+text(run.to),
  '连续 '+count(run.length)+' 个已观察日 · 日期 '+joined(run.dates)+
  ' · 广度变化 '+(finite(run.breadthDelta)?number(run.breadthDelta):'未知（单段不计算变化）')]);
 if(!runRows.length)runRows.push(['连续观察段','观察日不足或缺口断开，未形成可展示的连续观察段']);
 const accumRows=[
  ['已观察日 / 未知日',count(b.observedDays)+' / '+count(b.unknownDays)],
  ['连续观察段 / 观察日',count(seq.runs.length)+' 段 / '+count(seq.observedDays)+' 日'],
  ['序列状态',seq.status==='descriptive-sequence'?'仅描述性先后顺序':'已观察日不足（insufficient-observed-days）'],
  ['缺口断开序列',seq.gapBreaksRun===true?'是（gapBreaksRun=true）':'未知'],
  ['跨缺口插值',seq.interpolated===false?'否（interpolated=false）':'未知'],
  ['前向补齐',b.forwardFilled===false?'否（forwardFilled=false）':'未知'],
  ['首个 / 末个已观察日',text(b.firstObservedDate)+' / '+text(b.lastObservedDate)],
  ['涨跌停结构完整日',count(b.limitStructureDays)],
  ['首次可知状态未知日',count(b.firstKnownUnknownDays)],
  ['已记录缺口',count(gaps.length)+' 项'],
  ['持久化模式 / 状态',text(persistence?.mode)+' / '+text(persistence?.status)],
  ['已存记录 / 已存缺口',count(persistence?.storedRecords)+' / '+count(persistence?.storedGaps)],
  ['重启可恢复',persistence?.restartSafe===false?'否':persistence?.restartSafe===true?'是':'未知'],
  ['持久化原因',persistence?.reason?text(persistence.reason):'无'],
  ['研究积累说明',text(b.note)]
 ];
 const title='同源采样现象与日广度积累观察';
 const description=text(p.source)+' · '+text(p.tradeDate)+' · 同源指纹 '+fp+
  ' · 证据时点 '+clock(p.asOf)+' · 合格报价覆盖 '+percent(p.coverage)+
  '。仅为描述性只读投影，未经统计异常认证与交易日历核验，不生成交易、通知或晋级结论。';
 const metrics=[
  ['同源采样观察',count(kept.length)+' 项'],
  ['同源采样指纹',fp],
  ['合格报价覆盖',percent(p.coverage)],
  ['供应商估算覆盖',percent(p.flowCoverage)],
  ['缺项原因',count(p.unknown.length)+' 项（保留未知）'],
  ['未注册假设',count(hypotheses.length)+' 项（无概率）'],
  ['日广度已观察 / 未知日',count(b.observedDays)+' / '+count(b.unknownDays)],
  ['日广度连续观察段',count(seq.runs.length)+' 段（仅描述）'],
  ['缺口断开序列','是（gapBreaksRun=true）'],
  ['跨缺口插值','否（interpolated=false）'],
  ['前向补齐','否（forwardFilled=false）'],
  ['已记录缺口',count(gaps.length)+' 项'],
  ['持久化',text(persistence?.status)+' · '+text(persistence?.mode)]
 ];
 const sections=[
  {title:'同源采样现象观察 · 逐项',note:'仅计入 captureFingerprint 与本回执同源、且权限标志一致的观察；不推断因果、异常认证或可交易结论。',
   rows:kept.length?kept.map(row=>[TYPES[row.type]||text(row.type),text(row.pattern)+' · 原始值：'+valuesText(row.values)+
     ' · 同源指纹 '+String(row.captureFingerprint).slice(0,12)+'… · '+text(row.tradeDate)]):
     [['同源采样观察','无可计入的同源观察，未知不等于未发生']]},
  {title:'缺项与未知原因',note:'未知、缺日、冲突与缺证保持未知，不补零、不跨缺口插值、不前向补齐。',rows:unknownRows},
  {title:'未注册假设',note:'仅为未注册假设（registered=false），不显示概率或成功率，不推断因果或可交易结论。',rows:hypothesisRows},
  {title:'日广度连续观察段（描述性）',note:text(seq.note)+' 缺口断开序列（gapBreaksRun=true），未插值（interpolated=false），前向补齐关闭（forwardFilled=false）；仅描述已观察广度的先后顺序，不推断恢复因果或可交易结论。',rows:runRows},
  {title:'日广度积累、缺口与持久化',note:'研究积累供自主发现、假设、验证与纠错消费；未验证不自动晋级（promotionEligible=false），不改正式策略、权重或阈值。',rows:accumRows}
 ];
 return {status:'descriptive-unverified',reason:null,title,description,metrics,sections};
}
