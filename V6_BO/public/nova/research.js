import {archiveMatches,emptyArchiveMatches} from './observation-archive.mjs';
import {checkLedgerReceipt,checkCachedLedgerReceipt} from './ledger-receipt.js';
import {createCommandSelection} from './command-selection.mjs';
import {labelUrl,labelFacts} from './close-labels.mjs';
import {checkSectorPage,sectorFacts,researchBreadthScope} from './close-scan-panel.mjs';
import {createResearchReplay,replayTime,createEvidenceGapPanel} from './evidence-workbench.mjs';
import {renderStrategyComparison,evidenceCoverageMeter,researchDisplayPhase} from './strategy-comparison-view.mjs';
import {projectSixPatternReadout} from './native-pattern-readout.mjs';
import {renderHoldingPeriodComparison} from './holding-period-view.mjs';
import {h as fyNode,button as fyAction,plainResearchMeaning} from './ui.js';
/* FAYO research workbenches. Native modules; no legacy DOM, styles or controllers. */
import {renderRecords,strategyParameters} from './research-records.js';
import {readCardArchive,projectCardArchive} from './research-card-archive.mjs';
import {quoteCrossCheckPanel,baseWindowClose} from './market.js';
import {sha256Hex} from './muse-p3bc21-authority.mjs';
import {renderManualLearning} from './operations.js';
import {renderKlineLearning} from './kline-learning-view.js';
import {researchCode,verifyLinkedStudy,readAutomatic,automaticSummary,onResearchRead,observationControls,validRuleReport} from './automatic-research.js';
import {appendResearchExtensions,referenceStrategyRoute,nativeSignalPages} from './research-extensions.js';
import {projectNewsPage,evidenceClock} from './event-research.mjs';
import {renderEvolution} from './evolution-view.js';
import {marketExpansionView} from './market-expansion-view.mjs';
import {turnoverCrowdingView} from './turnover-crowding-view.mjs';
import {projectMarketJudgment} from './market-judgment-view.mjs';
import {projectLearningProgress,projectLearningFusion,projectLearningRuntime,learningRuntimeRefusal} from './learning-readout.mjs';
import {learnHistoryDates,learnHistoryForDate,normalizeLearnDate} from './phoenix-business-readouts.mjs';
import {redactSensitive,isSensitiveKey,scrubSensitiveString} from './phoenix-sensitive.mjs';

const arr=value=>Array.isArray(value)?value:[];
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const val=value=>value===null||value===undefined||value===''?'未知':typeof value==='boolean'?(value?'是':'否'):String(value);
const number=value=>finite(value)?value.toLocaleString('zh-CN',{maximumFractionDigits:3}):'未知';
const clock=value=>{
  if(value===null||value===undefined||value==='')return '原始时间未知';
  if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))return value+'（仅日期）';
  const at=typeof value==='number'?value:typeof value==='string'?Date.parse(value):NaN;
  return Number.isFinite(at)&&at>0?new Date(at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'原始时间未知';
};
function n(tag,text,classes){const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(classes)node.className=classes;return node;}
function append(parent,...children){for(const child of children.flat(Infinity))if(child!==null&&child!==undefined)parent.append(child instanceof Node?child:document.createTextNode(String(child)));return parent;}
function box(title,description,...children){const el=n('section',undefined,'fy-panel fy-stack');if(title)el.append(n('h2',title));if(description)el.append(n('p',description,'fy-muted'));return append(el,...children);}
function toolbar(...children){return append(n('div',undefined,'fy-toolbar'),...children);}
function field(label,input){const el=n('label',undefined,'fy-field');el.append(n('span',label),input);return el;}
function input(type='text',value='',attrs={}){const el=n('input');el.type=type;el.value=value;for(const [key,v]of Object.entries(attrs))el.setAttribute(key,String(v));return el;}
function select(options,selected=''){const el=n('select');for(const [value,label]of options){const option=n('option',label);option.value=value;el.append(option);}if(options.some(([value])=>value===selected))el.value=selected;return el;}
function btn(label,action,kind='secondary'){const el=n('button',label,'fy-button '+kind);el.type='button';if(action)el.addEventListener('click',action);return el;}
function detail(label,...children){const el=n('details',undefined,'fy-details');el.append(n('summary',label));return append(el,...children);}
function professionalDetail(label,...children){const el=detail(label,...children);el.setAttribute('data-fy-professional','true');return el;}
function readingLayer(node,layer){node.setAttribute('data-fy-layer',layer);return node;}
function facts(values){const dl=n('dl',undefined,'fy-facts fy-research-facts');for(const [label,value]of values){dl.append(n('dt',label),n('dd',val(value)));}return dl;}
function metrics(rows){const grid=n('div',undefined,'fy-grid');for(const [label,value]of rows){const card=n('article',undefined,'fy-metric');card.append(n('small',label),n('strong',val(value)));grid.append(card);}return grid;}
function empty(title='等待研究证据',description='选择对象或导入真实历史，再执行所需的研究操作。'){return box(title,description);}
function linked(label,url){try{const parsed=new URL(url);if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password)throw Error();const a=n('a',label);a.href=parsed.href;a.target='_blank';a.rel='noopener noreferrer';return a;}catch{return n('span',label);}}
function dataTable(columns,rows){const wrap=n('div',undefined,'fy-table-wrap'),table=n('table',undefined,'fy-table'),head=n('thead'),tr=n('tr'),body=n('tbody');for(const [label]of columns)tr.append(n('th',label));head.append(tr);for(const row of arr(rows)){const line=n('tr');for(const [,get]of columns){const td=n('td'),value=get(row);append(td,value instanceof Node?value:val(value));line.append(td);}body.append(line);}if(!arr(rows).length){const line=n('tr'),cell=n('td','本次没有可展示的记录，缺失不等于未命中。');cell.colSpan=columns.length;line.append(cell);body.append(line);}table.append(head,body);wrap.append(table);return wrap;}
function download(name,data){const blob=new Blob([JSON.stringify(redactSensitive(data),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=n('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const labels={relativeStrengthResearch:'同样本多周期强度研究',horizon:'历史观察根数',cohortCount:'同日期样本数量',rankImprovement:'较前一根排名上升',percentile:'样本内强度分位',benchmarkExcessPct:'指数超额',sectorExcessPct:'行业超额',calendarContinuityCertified:'交易日连续性已核验',status:'状态',source:'来源',provider:'数据源',version:'版本',asOf:'证据时点',tradeDate:'交易日',date:'日期',checkedAt:'核对时间',recordedAt:'归档时间',generatedAt:'生成时间',symbol:'证券代码',code:'证券代码',name:'名称',reason:'依据',note:'说明',warning:'限制',missing:'缺失证据',errors:'错误',warnings:'待核查',coverage:'覆盖率',riskStatus:'风险状态',invalidReason:'失效原因',nextAction:'下一步',objective:'研究目标',current:'当前状态',lastRun:'上次记录',model:'模型条件',configuration:'配置',counts:'数量',conditions:'逐项条件',support:'支持',opposition:'反对',evidence:'证据',revisions:'历史版本',forwardValidation:'后续验证',newProtocolForwardValidation:'新协议验证',legacyForwardValidation:'旧协议验证',researchFollowups:'研究复访',priceEventResearch:'价格事件研究',systems:'独立策略体系',historical:'历史检验',releaseGate:'发布门禁',backtest:'回测',metrics:'研究指标',reconciliation:'核对',selectionEvidence:'选股证据',eightPointFlow:'研究闭环',publicRuleForwardAudit:'战法后续验证',total:'总数',evaluated:'已评价',matched:'已命中',independentTargetDays:'独立目标日',brier:'Brier评分',memory:'个股记忆',strategies:'策略',history:'历史',stock:'个股',hypothesis:'冻结判断',sectorRelations:'板块关联',market:'市场',sectors:'板块',summary:'摘要'};
function evidenceTree(data,depth=0){
  if(data===null||data===undefined)return n('p','尚未提供该项证据。','fy-muted');
  if(typeof data!=='object')return n('p',typeof data==='string'?scrubSensitiveString(data):val(data));
  if(depth>7)return n('p','证据层级较深，可导出本次结果查看完整记录。','fy-muted');
  if(Array.isArray(data)){
    const list=n('div',undefined,'fy-stack');
    if(!data.length)return n('p','暂无记录。','fy-muted');
    // An archived run can contain tens of thousands of per-day decisions.
    // Keep the original result for export, materialize only opened records.
    let offset=0;
    function more(){
      const end=Math.min(offset+100,data.length);
      for(;offset<end;offset++){
        const row=data[offset];
        if(!row||typeof row!=='object'){list.append(n('p',val(row)));continue;}
        const item=detail(val(row.name||row.label||row.title||row.symbol||row.code||row.id||('记录 '+(offset+1))));
        const show=()=>{
          if(!item.open)return;
          item.removeEventListener('toggle',show);
          item.append(evidenceTree(row,depth+1));
        };
        item.addEventListener('toggle',show);
        list.append(item);
      }
      if(offset<data.length){
        const next=btn('继续查看证据（已显示 '+offset+' / '+data.length+'）',()=>{next.remove();more();});
        list.append(next);
      }
    }
    more();
    return list;
  }
  const el=n('div',undefined,'fy-stack'),primitive=[],complex=[];
  for(const [key,value]of Object.entries(data)){
    if(isSensitiveKey(key))continue;
    if(value&&typeof value==='object')complex.push([key,value]);else primitive.push([labels[key]||key,/At$|Timestamp$|decisionAt$/.test(key)?clock(value):typeof value==='string'?scrubSensitiveString(value):value]);
  }
  if(primitive.length)el.append(facts(primitive));
  for(const [key,value]of complex)el.append(detail(labels[key]||key,evidenceTree(value,depth+1)));
  return el;
}
function hasPatternBasis(row){
  return !!row.symbol&&row.patterns?.symbol===row.symbol&&row.quality?.usable===true&&
    !!row.patternDate&&row.patternDate===row.quality.barDate;
}
function stockRows(rows,ctx){return dataTable([
  ['研究对象',row=>btn((row.name||'')+' '+(row.symbol||row.code||''),()=>ctx.selectStock?.(row.symbol||row.code))],
  ['原始评分',row=>row.originalScore??row.score??row.candidateScore],['状态',row=>row.riskStatus||row.status||(row.tradable?'候选':'待核查')],
  ['依据',row=>row.reason||arr(row.hit).map(x=>x.text||x).join(' · ')||arr(row.signals).join(' · ')||arr(row.patterns?(hasPatternBasis(row)?row.patterns.matched:[]):row.matched).map(x=>typeof x==='string'?x:x?.label).filter(Boolean).join(' · ')],
  ['来源日',row=>row.tradeDate||row.quoteDate||row.quality?.barDate||(row.quoteAt?clock(row.quoteAt):'未知')]
],rows);}
// Bind the readout to the active receipt. Never derive verdicts from displayed
// prices, sum related conditions, or treat an archived observation as live.
import {issuerNote} from './news-risk-receipt.mjs';
function synthesisPanel(r){
  const s=r.synthesis,a=s?.assessment,p=r.patternReadout;
  if(s?.scope!=='automatic-close-evidence'||s.symbol!==r.symbol||s.provider!==r.provider||
     s.tradeDate!==r.tradeDate||s.asOf!==r.asOf||p?.asOf!==s.asOf||p.symbol!==s.symbol||
     p.provider!==s.provider||p.tradeDate!==s.tradeDate||s.priceBasis!=='unadjusted'||
     s.researchOnly!==true||s.canTrade!==false||s.canNotify!==false||s.verifiedLive!==false||
     a?.agreementIsIndependent!==false||a.probability!==null||a.canTrade!==false||
     !Number.isSafeInteger(s.asOf)||s.asOf>Date.now()||!Number.isSafeInteger(s.knownAt)||s.knownAt>s.asOf||
     s.inputHash!==r.inputHash||s.configHash!==r.configHash)return null;
  const shown=arr(s.representatives),b=s.basis,join=xs=>arr(xs).join('、')||'无明确结论';
  const status=({'strategy-disagreement':'原策略存在分歧','opposition-present':'有策略未通过',
    'insufficient-evidence':'交叉确认依据不足','aligned-research-only':'四套策略同向，限研究观察'})[a.status];
  const risk=shown.map(v=>v.name+' · '+v.invalidation);
  const fields=arr(s.disclosures).map(d=>[d.label,number(d.value)+d.displayUnit+' · '+d.reportDate+' 报表，披露 '+d.publicationDate+'，接收 '+clock(d.recordedAt)+' · '+d.source]);
  const title=s.symbol+' · '+s.tradeDate+(s.tradeDate!==s.requestedDay?'，未取得 '+s.requestedDay+' 收盘记录':'');
  return box('收盘研究解释 · '+title,s.provider+' 未复权日线，收盘 '+number(s.close)+' 元，记录 '+clock(s.knownAt)+'，研究 '+clock(s.asOf),
    readingLayer(n('p',(status||'未判定')+'。'+(shown.length?
      '满足研究条件的代表策略为'+shown.map(x=>x.label+'中的「'+x.name+'」').join('、')+'。':
      '本批没有可列出的代表策略，证据不足的规则仍待核验。')+'同类仅列一项，不据此认定独立票数、成功率或正式入选。'),'conclusion'),
    facts([['均线位置',b?'收盘相对 MA20（'+number(b.ma20)+' 元）偏离 '+number(b.distancePct)+'%，MA5 为 '+number(b.ma5)+' 元，MA10 为 '+number(b.ma10)+' 元。':'连续日线或交易状态不足，未判定'],
      ['支持体系',join(s.support)],['未通过体系',join(s.opposition)],['需核实或观察',join(s.unresolved)],
      ['判断限制',join(a.blockers)],['失效依据',risk.join('。')||'无已满足的代表策略可复查'],
      ['确认条件','突破后需站稳压力上方，或回踩守住后重新抬起。未取得后续承接证据前保持待确认，均线不作目标价。']]),
    fields.length?detail('财报观察 · 具体规则另核时效',facts(fields)):n('p','缺少同股且披露日可核对的财报，基本面支持程度未判定。'),
    detail('核对原规则与证据时点',facts([['未满足的规则',join(arr(s.unmet).map(v=>v.name))],
      ['输入不足的规则',join(arr(s.insufficient).map(v=>v.name))]]),
      evidenceTree({代表策略:s.representatives,财报:s.disclosures,条件证据:s.evidence,行情摘要:s.observationHash,输入摘要:s.inputHash,配置摘要:s.configHash})));
}
function comparisonCoverage(report){
  const evaluation=report.finalEvaluation80,history=evaluation?.historicalEvaluation80e;
  const scope=history?.evidenceScope,rows=history?.leafEvaluations;
  const fingerprint=evaluation?.dataFingerprint;
  if(!scope||!Array.isArray(rows)||!rows.length||rows.length!==history.declaredLeafCount||
     new Set(rows.map(row=>row?.declaredKey)).size!==rows.length||
     !Array.isArray(scope.commonFullyEvaluatedDates)||!Array.isArray(scope.suppliedSessionDates)||
     !/^[0-9a-f]{64}$/.test(fingerprint)||evaluation.canTrade!==false||evaluation.autoPromotion!==false||
     rows.some(row=>!row?.declaredKey||![row.evaluated,row.unknown,row.pass,row.fail].every(x=>Number.isSafeInteger(x)&&x>=0)||
       row.pass+row.fail!==row.evaluated||row.evaluated+row.unknown!==scope.evaluatedCells))
    return box('策略可比性','评价原件不完整，无法核对共同样本。');
  const common=scope.commonFullyEvaluatedDates,dates=scope.suppliedSessionDates;
  const count=rows.filter(row=>row.evaluated>0).length;
  return box('策略可比性','仅核对原评价器覆盖。缺少共同基准和可成交证据，不作收益排名。',
    facts([['数据指纹',fingerprint],['历史窗口',scope.windowStart+' 至 '+scope.windowEnd],
      ['可判策略',count+' / '+rows.length],['共同完整评价日',common.length+' / '+dates.length],
      ['未采样记录',scope.skippedCells]]),
    n('p','未判定不计为未通过。五日收盘变动不能替代可成交收益，导入的比较条件只供核对。','fy-note'),
    detail('逐策略核对',dataTable([['原策略标识',row=>row.declaredKey],
      ['可判',row=>row.evaluated],['通过',row=>row.evaluated?row.pass:'未判定'],
      ['未通过',row=>row.evaluated?row.fail:'未判定'],['未知',row=>row.unknown]],rows)));
}
function renderReport(result,ctx,includeRules=true){
  let r=result?.result??result?.analysis??result?.research??result;
  // Only unwrap a rules-only envelope. A captured stock observation also
  // carries history, provenance and readiness; discarding it hides evidence
  // that the original worker has successfully archived.
  if(r?.research36&&Object.keys(r).length===1)r=r.research36;
  const el=n('div',undefined,'fy-stack fy-signal-research-report');
  if(!r||typeof r!=='object')return empty('尚无完整研究结果','本次服务未返回可核验的结果。');
  const overview=['status','tradeDate','date','source','provider','asOf','totalScanned','accepted','selected','note','reason','warning'].filter(key=>r[key]!==undefined&&r[key]!==null&&typeof r[key]!=='object').map(key=>[key==='asOf'&&r.screeningFunnel?'扫描计算时间':labels[key]||key,key==='asOf'?clock(r[key]):r[key]]);
  if(r.mode==='native-daily-research'){
    const systems={fourteen:'十四条件',bazi:'八字战法',gpt:'GPT策略',python:'Python策略'};
    el.append(box('原策略逐日覆盖','按证券和交易日计数。缺少当时可用的证据时保留未判定。',
      dataTable([['策略',s=>systems[s]],['已判定',s=>r.coverage?.[s]?.evaluated],['未判定',s=>r.coverage?.[s]?.unknown]],Object.keys(systems)),
      facts([['历史输入指纹',r.dataFingerprint]]),
      ...arr(r.limitations).map(message=>n('p',message,'fy-note')),nativeSignalPages(r)));
  }
  if(r.mode==='adaptive-market-research'){
    const latest=r.latest;
    const reasons={AVOID_DEFENSIVE_SECTOR:'回避防御板块',AVOID_INDEX_HEAVYWEIGHT:'回避指数权重股',CONFLICTING_INDEX_WEIGHT_EVIDENCE:'指数权重冲突',
     HISTORY_NOT_KNOWN_AT_DECISION:'当时尚未取得该历史证据',INSUFFICIENT_MARKET_FORECAST_SAMPLES:'市场预测样本不足',
     MARKET_FORECAST_WEAK:'市场预测未过门槛',MARKET_RISK_OFF:'市场风险限制',MISSING_FOUR_INDEX_CONTEXT:'缺少四指数证据',
     MISSING_INDEX_WEIGHT_EVIDENCE:'缺指数权重',MISSING_OR_CONFLICTING_SECTOR_EVIDENCE:'板块证据缺失或冲突',
     MISSING_SECTOR_EVIDENCE:'缺板块归属',MISSING_TRADABILITY_EVIDENCE:'缺交易状态',ST_OR_UNTRADABLE:'风险警示或不可交易'};
    el.append(box('自适应研究 · '+val(r.asOf),'历史研究，不产生交易指令。',
      facts([['实际决策截点',clock(r.decisionAt)],['末次有记录日期',latest?.date],['原始输入指纹',r.datasetFingerprint],
       ['学习版本',latest?.version],['市场证据',r.market?.usable===true?'已提供':'不足']]),
      arr(latest?.ranking).length?dataTable([['证券',x=>x.symbol],['形态规则',x=>arr(x.rules).join('、')||'未提供命中'],
       ['原评分',x=>number(x.score)],['符合研究条件',x=>val(x.eligible)],['原排除依据',x=>arr(x.gate?.reasons).map(id=>reasons[id]||id).join('、')||'未提供排除项']],latest.ranking):
       n('p','没有可用的逐股判定，不能判作零命中。')));
  }
  if(overview.length)el.append(readingLayer(facts(overview),'conclusion'));
  // Keep the actual release gate ahead of charts/metrics; never derive an approval from an empty blocker list.
  if(r.releaseGate)el.append(readingLayer(box('研究门禁',arr(r.releaseGate.blockers).join('；')||'研究检查结果不等于交易授权。',evidenceTree(r.releaseGate)),'risk'));
  if(r.tradeDate && r.publicReview?.day===r.tradeDate && r.publicReview.facts){
    const proof=r.publicReview,f=proof.facts,items=[f.tier,f.status,f.performance,f.history,...(f.patterns||[]),...(f.risks||[]),...(f.themes||[])].filter(Boolean);
    if(items.length)el.append(box('同日复盘依据',proof.day+' · '+proof.source+' · 取得 '+clock(proof.knownAt),n('p',[...new Set(items)].join(' · '))));
  }
  const observations=arr(r.observations);
  if(observations.length){
    const scalar=row=>typeof row?.name==='string'&&Object.hasOwn(row,'value');
    const values=observations.filter(scalar);
    if(values.length)el.append(metrics(values.map(o=>[o.name,val(o.value)+(typeof o.unit==='string'&&o.unit?' '+o.unit:'')])));
    const structured=observations.filter(row=>!scalar(row));
    const factors=structured.flatMap(row=>arr(row.factors).map(f=>({symbol:row.symbol,asOf:row.asOf,f,
      reasons:arr(f.reasons).length?f.reasons:f.status==='available'?[]:arr(row.reasons)})));
    const factorReasons={ADJUSTMENT_OR_VOLUME_UNIT_UNVERIFIED:'价格复权、成交量调整或单位未核实',
      SOURCE_METADATA_REQUIRED:'缺少来源或数据版本',ADJUSTMENT_VINTAGE_UNAVAILABLE:'无法确认当时可用的调整版本',
      CONTEXT_NOT_AVAILABLE_AT_CUTOFF:'批次或个股数据在截止时点不可用，请核对接收、修订或撤回记录',
      MIXED_BAR_METADATA:'价格复权、成交量调整或单位声明不一致',MIXED_AMOUNT_METADATA:'成交额单位或口径声明不一致',
      ACTUAL_CNY_AMOUNT_REQUIRED:'需要人民币实报成交额，不能使用估算值',MISSING_OR_INVALID_AMOUNT:'缺少有效成交额',
      INVALID_TRADING_CALENDAR:'缺少有效交易日历',MISSING_TRADING_SESSION:'缺少交易日日线'};
    if(factors.length)el.append(box('因子计算核对','按股票与日期核对。数值缺失时保留拒绝原因。',
      dataTable([['证券',x=>x.symbol],['日期',x=>x.asOf],['因子',x=>x.f.id],['值',x=>x.f.value??'未知'],
        ['状态',x=>x.f.status],['原因',x=>x.reasons.map(reason=>factorReasons[reason]||reason).join('、')||x.f.reason||'—']],factors)));
    if(structured.length)el.append(box('逐股因子观察','按原字段展示；缺失值保持未知，不补成零。',evidenceTree(structured)));
  }
  if(r.mode==='independent-research'&&r.systems?.fourteen?.coverage){
    const {fourteen,bazi,python,gpt}=r.systems,c=fourteen.coverage;
    el.append(box('四套规则独立核对','不合并评分，不改变原排名。未知条件不按失败计。',
      facts([['导入证券',r.identity?.symbol??'未提供'],['交易日',r.identity?.date??'未提供'],
        ['身份未齐的输入',r.identity?.unbound?.join('、')||'仍需核对独立来源'],['十四条件已知',val(c.known)+' / '+val(c.total)],['满足',c.passed],['未满足',c.failed],['未知',c.unknown],
        ['八字',bazi?.reason??bazi?.verdict],['Python',python?.reason??python?.verdict]]),
      dataTable([['原条件',x=>x.label],['状态',x=>({pass:'满足',fail:'未满足',unknown:'未知'})[x.status]??x.status],
        ['观测值',x=>x.observed&&typeof x.observed==='object'?evidenceTree(x.observed):x.observed??'未知'],
        ['原阈值',x=>x.threshold&&typeof x.threshold==='object'?evidenceTree(x.threshold):x.threshold??'未提供'],['依据',x=>x.reason]],fourteen.rules),
      detail('GPT 各策略规则',evidenceTree(gpt)),detail('原始四体系证据',evidenceTree(r.systems))));
  }
  if(r.synthesis){
    const panel=synthesisPanel(r);
    if(panel){append(el,panel);if(ctx?.api&&r.symbol===r.synthesis.symbol)el.append(issuerNote(ctx.api,r.symbol,{day:r.tradeDate}));}
  }
  if(Array.isArray(r.systems))for(const sys of r.systems){
    const support=arr(sys.support).map(v=>v?.label||v?.reason).filter(Boolean),opposition=arr(sys.opposition).map(v=>v?.label||v?.reason).filter(Boolean);
    const known=Number.isSafeInteger(sys.known)&&sys.known>=0?sys.known:'未知',total=Number.isSafeInteger(sys.total)&&sys.total>=0?sys.total:'未知';
    const conclusion=[sys.conclusion,sys.verdict,sys.status].find(value=>typeof value==='string'&&value.trim());
    el.append(box(sys.label,known+' / '+total+' 项有证据',evidenceCoverageMeter(sys.known,sys.total),readingLayer(n('p','原结论：'+(conclusion||'服务端未返回明确结论')),'conclusion'),readingLayer(n('p','支持：'+(support.slice(0,3).join('；')||'未返回具体支持依据')),'basis'),readingLayer(n('p','反对及风险：'+(opposition.slice(0,3).join('；')||'未返回具体反对依据，不代表无风险')),'risk'),readingLayer(professionalDetail('查看全部支持、反对及逐项依据',evidenceTree(sys)),'evidence')));
  }
  if(r.stock&&typeof r.stock==='object'){
    const stock=r.stock,bars=arr(stock.bars),last=bars.at(-1);
    el.append(box((stock.name||'研究股票')+' '+(stock.symbol||stock.code||''),'来源、价格基准与覆盖日期独立核对。',facts([['数据源',stock.provider||stock.source],['价格基准',stock.priceBasis],['日K数量',bars.length||'未返回'],['最后交易日',last?.date||r.history?.lastDate],['档案时点',clock(stock.observedAt||r.asOf)]])));
  }
  const breadth=r.breadth||r.market?.breadth;
  if(breadth&&finite(breadth.qualifiedObserved)){
    const b=breadth;
    el.append(box('市场宽度核对',val(b.source)+' · '+val(b.date)+' · 原始记录仅供回看，不能代表实时覆盖。',
      facts([['判断合格数',val(b.qualifiedObserved)+' / '+val(b.universeSize)],['判断覆盖率',finite(b.decisionCoverage)?number(b.decisionCoverage*100)+'%':'未知'],
        ['剔除证券',b.rejectedDecisionSymbols],['宽度门禁',b.decisionUsable===true?'仅满足宽度条件':'未通过，暂停判断']])));
  }
  if(breadth)el.append(metrics([['记录覆盖率',finite(breadth.coverage)?number(breadth.coverage*100)+'%':'未知'],['平盘',val(breadth.flat)],['名册未覆盖',Number.isSafeInteger(breadth.universeSize)&&Number.isSafeInteger(breadth.observed)&&breadth.observed<=breadth.universeSize?val(breadth.universeSize-breadth.observed):'未知'],[r.historicalOnly?'未纳入统计的记录':'无效记录',val(breadth.invalid)],['上涨 / 下跌',val(breadth.up)+' / '+val(breadth.down)],['上涨占比',finite(breadth.breadthScore)?number(breadth.breadthScore)+'%':'未知'],['市场环境',typeof r.regime==='string'?r.regime:r.regime?.regime||r.market?.regime?.regime||'待证据']]));
  if(breadth?.usable&&Number.isSafeInteger(breadth.limitUpFlagObserved)){
    const tally=(key)=>{
      const flags=breadth[key+'FlagObserved'];
      if(breadth.limitFlagConflict)return '标记冲突，未判定';
      return flags===breadth.observed&&Number.isSafeInteger(breadth[key])?breadth[key]+' 只':
        '未判定（标记 '+flags+' / '+breadth.observed+'）';
    };
    el.append(metrics([['样本涨停',tally('limitUp')],['样本跌停',tally('limitDown')]]));
  }
  if(r.historicalOnly&&breadth?.outsideRange?.length){
    el.append(n('p','超出统计区间（−100% 至 100%），保留原值，最多列出 10 条：'+
      breadth.outsideRange.map(x=>x.code+' '+x.pctChange+'%').join('、'),'fy-note'));
  }
  const dist=breadth?.distribution;
  if(dist&&breadth.usable&&breadth.observed>0){
    const pct=x=>finite(x)?number(x)+'%':'未知';
    el.append(box(r.historicalOnly?'导入历史样本涨跌分布':'同批涨跌分布','按实收 '+breadth.observed+' 只等权统计。名册下跌占比范围分别假定未覆盖证券全部不跌或全部下跌，仅供研究。',metrics([
      ['实收下跌占比',pct(dist.downShare*100)],
      ['名册下跌占比范围',pct(dist.minimumDownShare*100)+' 至 '+pct(dist.maximumDownShare*100)],
      ['下跌股平均涨跌幅',breadth.down===0?'无下跌样本':pct(dist.declinerMeanPct)],
      ['等权平均涨跌幅',pct(dist.meanPct)],['涨跌幅中位数',pct(dist.medianPct)],
      ['涨跌幅四分位距',finite(dist.returnIqrPctPoints)?number(dist.returnIqrPctPoints)+' 个百分点':'样本不足']
    ])));
  }
  const structure=r.recentStructure||r.market?.recentStructure;
  if(structure){
    const sample=val(structure.observed)+' / '+val(structure.universeSize)+' 只 · '+val(structure.source)+' · 采样截至 '+clock(structure.asOf);
    if(structure.status==='observed-unverified'){
      el.append(box('近期报价股票结构',sample,metrics([
        ['涨跌幅中位数',number(structure.medianReturnPct)+'%'],
        ['样本等权涨跌幅',number(structure.equalWeightReturnPct)+'%'],
        ['近期样本上涨占比',number(structure.upShare*100)+'%'],
        ['样本涨跌幅四分位距',finite(structure.returnIqrPctPoints)?number(structure.returnIqrPctPoints)+' 个百分点':'样本不足'],
        ['样本涨跌幅标准差',finite(structure.returnPopulationSdPctPoints)?number(structure.returnPopulationSdPctPoints)+' 个百分点':'样本不足'],
        ['全池成交集中度（HHI）',finite(structure.turnoverHHI)?number(structure.turnoverHHI):'分母不足'],
        ...(finite(structure.observedAmountHHI)&&structure.amountObserved<structure.universeSize?[['已知成交额样本 HHI（'+structure.amountObserved+' 只）',number(structure.observedAmountHHI)]]:[])
      ]),n('p',plainResearchMeaning('成交集中度（HHI）'),'fy-muted')));
    }else el.append(box('近期报价覆盖不足',sample));
  }
  const expansion=marketExpansionView(r.marketExpansion||r.market?.marketExpansion);
  if(expansion)el.append(box(expansion.title,expansion.description,expansion.metrics.length?metrics(expansion.metrics):null));
  const crowding=turnoverCrowdingView(r.turnoverCrowding||r.market?.turnoverCrowding);
  if(crowding)el.append(box(crowding.title,crowding.description,crowding.metrics.length?metrics(crowding.metrics):null));
  // Both receipts are already returned by /api/research/live-market and
  // /api/research/decision-pipeline; no extra request, card or threshold.
  const judgment=typeof projectMarketJudgment==='function'?projectMarketJudgment({
    phenomena:r.phenomena||r.market?.phenomena,breadthDaily:r.breadthDaily||r.market?.breadthDaily}):null;
  if(judgment)el.append(box(judgment.title,judgment.description,
    judgment.metrics.length?metrics(judgment.metrics):null,
    ...judgment.sections.map(section=>box(section.title,section.note,facts(section.rows)))));
  const density=r.opportunityDensity;
  if(density?.mode==='original-candidate-opportunity-density-v1'){
    const ready=['descriptive-unverified','partial-scope'].includes(density.status);
    const count=k=>ready&&Number.isSafeInteger(density[k])&&density[k]>=0?density[k]:null;
    const share=density.status==='descriptive-unverified'&&finite(density.descriptiveDensity)&&density.descriptiveDensity>=0&&density.descriptiveDensity<=1?
      number(density.descriptiveDensity*100)+'%':'未知';
    el.append(box('候选池证据覆盖',ready?'范围为本次提交的候选池，同一证券仅计一次。':'候选范围或风险回执待核验。',
      metrics([['去重证券',count('uniqueSymbols')],['近期报价且有研究证据',count('recentResearchEvidence')],
        ['风险阻断',count('blocked')],['风险未知',count('unknownRisk')]]),
      facts([['证据覆盖占比',share],['评价时点',clock(density.asOf)],['可成交机会数',val(density.tradableOpportunityCount)]])));
  }
  if(r.systems&&!Array.isArray(r.systems)&&typeof r.systems==='object')el.append(append(n('div',undefined,'fy-grid'),...Object.entries(r.systems).map(([key,system])=>box(system?.name||({fourteen:'十四条',bazi:'八字口诀',gpt:'GPT 五策略',python:'Python 三轮'}[key]||key),val(system?.status||system?.verdict),evidenceTree(system)))));
  const patternReadout=projectSixPatternReadout(r);
  if(patternReadout)el.append(patternReadout.status==='available'?
    box('六类形态 · 原因子实值与条件阈值',patternReadout.symbol+' · '+(patternReadout.inputEndDate||'输入末日未知')+' · '+(patternReadout.provider?'原日线来源 '+patternReadout.provider+' · 回执 '+clock(patternReadout.asOf):'导入输入，来源和收盘终态未认证'),
      dataTable([['形态 / 原口径',x=>append(n('div'),n('strong',x.title),n('p',x.origin+' · '+x.rule,'fy-muted'))],['原条件状态',x=>x.statusText],['输入窗口',x=>x.window],['原观测值',x=>x.observed],['原条件阈值',x=>x.threshold]],patternReadout.rows),
      n('p','通用N字与老鸭头是独立实验定义；WEB箱体是收盘公式重放。强势趋势仅为原形态条件。均线粘合子项不代表十四条第3条整体通过。未知不算未命中；这些条件不增加评分，不认证实时信号、收益、可交易性或策略共振。','fy-note')):
    box('六类形态 · 待核验',patternReadout.reason));
  if(result.window?.sessions)el.append(box('共同研究区间',result.window.from+' 至 '+result.window.to+' · '+result.window.sessions+' 个交易日',
    ...arr(result.window.inputs).map(x=>n('p',x.symbol+' · 原始起点 '+x.from))));
  if(result.warning)el.append(n('p',result.warning,'fy-muted'));
  if(result.cacheEvidence&&r.strategyBinding)el.append(strategyParameters(r.strategyBinding));
  if(result.archiveScan)el.append(box('收盘形态复核',result.archiveScan.provider+' · '+result.archiveScan.symbol+' · '+result.archiveScan.day+' · 原档接收 '+clock(result.archiveScan.observedAt)+'。仅按收到时可见的价格复核，不代表历史当日已知或可成交。'));
  if(Array.isArray(result.cacheEvidence))el.append(box(result.provenance==='user-uploaded-unverified'?'导入日线输入':'日线输入','来源、接收时间按原输入声明列示，未认证实时性和历史首次可知时间。前复权和后复权日线可研究形态，不能作为模拟成交价。',
    dataTable([['证券',x=>x.symbol],['原来源',x=>x.observationHash?x.provider+' · 自动研究原档 '+x.observationHash:x.provider],['复权口径',x=>x.priceBasis==='qfq'?'前复权 (qfq)':x.priceBasis??'未声明'],['接收时间',x=>clock(x.observedAt)],['起止日',x=>x.from+' 至 '+x.to],['根数',x=>x.bars],['末日成交量（股）',x=>x.lastVolumeShares??'待核验'],['末日成交额',historicalAmount],['逐日首次观测声明',observationSummary]],result.cacheEvidence)));
  if(result.cacheEvidence&&r.screeningFunnel)el.append(box('形态筛选','只统计本次进入扫描的历史样本',
    facts([['输入证券',r.screeningFunnel.total],['最终保留',r.screeningFunnel.remaining]]),
    dataTable([['环节',x=>x.label],['进入',x=>x.before],['保留',x=>x.after],['排除',x=>x.removed],['未知',x=>x.unknown]],r.screeningFunnel.steps)));
  const m=r.metrics||r.backtest?.metrics||r.report?.metrics;
  if(r.researchOnly===true&&Array.isArray(r.orders)&&!r.orders.length&&m?.closedTrades===0)
    el.append(n('p','本次未产生订单，无已平仓样本，不能评价胜率或策略有效性。'));
  if(m){const panel=box('历史研究指标','只展示原研究账本返回的数值；不代表实盘收益。',metrics([['期末研究资产',number(m.finalEquity)],['研究收益率',finite(m.returnPct)?number(m.returnPct)+'%':'未知'],['最大回撤',finite(m.maxDrawdownPct)?number(m.maxDrawdownPct)+'%':'未知'],['已平仓笔数',m.closedTrades??'未知']]));panel.classList.add('fy-signal-backtest-metrics');el.append(panel);}
  const linked=r.mode==='linked-market-intelligence'?r:r.linkage;
  if(linked?.mode==='linked-market-intelligence')for(const row of arr(linked.stocks)){
    const forecast=row.forecast;
    if(!forecast||forecast.symbol!==row.symbol||forecast.asOf!==linked.asOf){
      el.append(n('p','联动证据的证券或截点不一致，本条不可判定。'));continue;
    }
    el.append(box(row.symbol+' · 逐项联动依据','仅供研究 · 证据不足不等于未命中',
      facts([['日线截止',forecast.lastBarDate],['历史来源',forecast.source],['价格口径',forecast.priceBasis],
        ['研究截点',clock(linked.asOf)],['形态证据可知时间',clock(forecast.currentFormation?.availableAt)],
        ['有效收盘记录',forecast.coverage?.closedKnown],['提供记录',forecast.coverage?.provided],
        ['记忆归档',row.memory?.status==='saved'?(row.memory.reused?'复用已保存版本 ':'已保存版本 ')+row.memory.revision:row.memory?.status==='not-requested'?'未请求保存':'未确认保存']]),
      dataTable([['原条件',c=>c.label],['判定',c=>({met:'满足',not_met:'未满足'})[c.status]||'待判'],['依据或缺项',c=>c.detail]],arr(row.conditions))));
  }
  const rows=r.ranked||r.items||r.candidateIntersection?.items||r.stocks;
  if(Array.isArray(rows))el.append(box('逐票研究结果','评分沿用服务端定义，缺失来源与证据不会补造。',stockRows(rows,ctx)));
  if(Array.isArray(r.ranked)&&r.ranked.some(x=>x?.opportunityReview)){
    const quote=x=>x?.opportunityReview?.quote;
    const resultText=x=>({ 'stale-for-15s-gate':'超过15秒，拒绝实时判断','recent-source-unverified':'当时未超15秒，来源未认证' })[x?.opportunityReview?.quoteStatus]||'暂无有效报价';
    el.append(box('逐票报价与风险判定','判断时点 '+clock(r.market?.snapshotTiming?.decisionAt)+' · 以下为当时的研究记录，不代表当前报价或交易指令。',
      dataTable([['证券',x=>x.code],['来源',x=>quote(x)?.source??'未知'],['源时点',x=>clock(quote(x)?.quoteAt)],
        ['判断时已过（毫秒）',x=>quote(x)?.ageMs??'未知'],['报价判定',resultText],
        ['风险状态',x=>({blocked:'已阻断','research-only':'仅供研究'})[x.riskStatus]||'待核对'],['依据',x=>x.reason||'证据不足']],r.ranked)));
  }
  if(Array.isArray(rows))for(const row of rows){
    if(!row?.symbol||row.patterns?.symbol!==row.symbol||!row.strategy)continue;
    if(!hasPatternBasis(row)){
      el.append(n('p',row.symbol+' · 形态日期与日线末日无法核对，暂不显示判断'));continue;
    }
    const rule=row.strategy,inputs=row.patterns.inputs;
    const proof=inputs&&inputs.end===row.patternDate?facts([
      ['末日收盘',number(inputs.close)],['前20日',val(inputs.prior20)],['前20日收盘',number(inputs.close20)],
      ['MA50',number(inputs.ma50)],['MA5',number(inputs.ma5)],['MA20',number(inputs.ma20)],
      ['前一日 MA5',number(inputs.ma5Prev)],['前一日 MA20',number(inputs.ma20Prev)],
      ['ATR14',number(inputs.atr14)],['RSI14',number(inputs.rsi14)]
    ]):n('p','原始指标未归档或时点不符，不能重建数值。');
    el.append(detail(row.symbol+' · '+row.patternDate+' · 形态与策略依据',
      n('p','策略版本 '+val(rule.version)+' · 策略通过 '+val(rule.pass)+(result.cacheEvidence?' · 仅供研究，未授权交易':' · 可交易 '+val(row.tradable))),
      n('p','参数摘要 '+val(rule.configHash),'fy-muted'),n('p','采集时间 '+clock(row.quality.timestamp)+' · 计算时间 '+clock(r.asOf)),
      n('p','成交额依据 '+(rule.riskFilter?.liquidity?.status==='missing'?'缺少原始成交额，不用估算金额替代':val(rule.riskFilter?.liquidity?.status))),
      n('p','形态命中与策略通过分别判断。'),
      ...arr(row.patterns.matched).map(hit=>n('p',hit.label+' · '+hit.detail+' · 需 '+val(hit.requiredBars)+' 根日线')),
      proof,detail('逐项查看形态条件与缺项',dataTable([
        ['形态',x=>x.label],['判定',x=>({matched:'命中',not_matched:'未命中',insufficient_data:'数据不足'})[x.status]||'未知'],
        ['判据',x=>x.detail],['最少日线',x=>x.requiredBars]],arr(row.patterns.checks))),
      evidenceTree(rule)));
  }
  if(Array.isArray(r.evaluations)&&r.catalogVersion){
    const candidates=r.evaluations.filter(x=>x.status==='research_candidate').length;
    const insufficient=r.evaluations.filter(x=>x.status==='insufficient_data').length;
    const decided=r.evaluations.filter(x=>x.status==='research_candidate'||x.status==='not_matched').length;
    const disabled=r.evaluations.filter(x=>x.status==='disabled').length;
    if(['szse-turnover','bse-turnover'].includes(r.scope)&&r.evidence?.capital){
      const e=r.evidence,c=e.capital,bse=r.scope==='bse-turnover';
      const exchange=bse?'北交所':'深交所',market=bse?'北交所':'深市';
      el.append(box(r.code+' · '+r.tradeDate+' '+market+'换手复核',r.limitation,
        facts([[exchange+'流通 A 股',String(c.floatShares)+' 股'],['腾讯成交量',String(c.volumeShares)+' 股'],
          ['腾讯换手率',String(e.turnoverPct)+'%'],['股本复算',String(c.recomputedTurnover)+'%'],
          ['腾讯未复权收盘价',e.price],['前收盘价',e.preClose],['最高价',e.high],['最低价',e.low],
          ['源报价时间',clock(e.observedAt)],['报价接收',clock(e.receivedAt)],['股本接收',clock(c.receivedAt)],
          ['快照发布',clock(e.publishedAt)],['研究复核',clock(r.asOf)],
          ['发布时距源报价',((e.publishedAt-e.observedAt)/1000).toFixed(3)+' 秒'],
          ['仅供收盘复核',e.publication?.instantAtPublication==='stale'?'发布时已超 15 秒，未超基础 10 分钟。禁止即时判断。':'发布时在 15 秒内，单源未认证。禁止即时判断。']]),
        detail('查看'+market+'换手核对依据',n('p','换手率 = 成交股数 ÷ 当日流通 A 股股数 × 100%，按百分数保留两位。涨幅以未复权前收为分母，收盘位置为收盘价与最低价之差除以当日高低价差。'),
          facts([['报价记录',r.quoteRecordId],['原始快照',e.snapshotVersion],[exchange+(bse?'名册分页面摘要':'名册摘要'),c.sourceHash],['证据最早可得',clock(e.availableAt)]]))));
    }
    if(r.scope==='market-close'&&r.evidence){
      const e=r.evidence,v=e.dailyVolume;
      el.append(box(r.code+' · '+r.tradeDate+' 收盘复核',r.limitation,
        facts([['来源',e.source],['价格口径','未复权 · 人民币'],['收盘价',e.price],['前收盘价',e.preClose],
          ['最高价',e.high],['最低价',e.low],['换手率',finite(e.turnoverPct)?number(e.turnoverPct)+'%':'未核实'],
          ['换手核对',({consistent:'一致',different:'存在差异，未用于判定'})[e.turnoverStatus]||'证据不足'],
          ...(e.turnoverStatus==='different'&&finite(e.reportedTurnoverPct)&&finite(e.impliedTurnoverPct)?
            [['报价换手率',String(e.reportedTurnoverPct)+'%'],['流通市值推算',e.impliedTurnoverPct.toFixed(6)+'%']]:[]),
          ['收盘日量比',v?String(v.value)+' 倍':'未判定，缺少可核对的连续六日成交量'],
          ['快照发布',clock(e.publishedAt)],['发布时距源报价',(e.publication.ageMs/1000).toFixed(3)+' 秒'],
          ['仅供收盘复核',e.publication.instantAtPublication==='stale'?'发布时已超 15 秒，未超基础 10 分钟。禁止即时判断。':'发布时在 15 秒内，单源未认证。禁止即时判断。'],
          ['源报价时间',clock(e.observedAt)],['收到报价',clock(e.receivedAt)],['原日线接收',clock(e.historyReceivedAt)],
          ['最早可得',clock(e.availableAt)],['复核时间',clock(r.asOf)],['报价记录',r.quoteRecordId]]),
        detail('查看计算口径',n('p','当日涨幅 =（收盘价 ÷ 前收盘价 − 1）× 100%。收盘位置 =（收盘价 − 最低价）÷（最高价 − 最低价），最高等于最低时未判定。换手率仅取通过同日核对的原始百分比。'),
          facts([['原始快照',e.snapshotVersion],['复核记录时间',clock(e.recordedAt)]]))));
      if(v)el.append(detail('核对六日成交量',
        n('p','收盘日量比 = 当日成交股数 ÷ 此前五个完整交易日的平均成交股数。仅用于收盘研究，按四位小数核对。'),
        facts([...v.observations.map(o=>[o.date,String(o.volumeShares)+' 股']),
          ['前五日均量',String(v.observations.slice(0,5).reduce((sum,o)=>sum+o.volumeShares,0)/5)+' 股'],
          ['收盘日量比',String(v.value)+' 倍'],['日线来源',v.source],['日线接收',clock(v.historyReceivedAt)],
          ['计算口径',v.formula],['量比证据编号',v.evidenceId]])));
    }
    el.append(box('战法研究 · '+val(r.code),'命中只表示满足研究条件。正式选股另行核验，缺证据的规则保持未知。',
      facts([['研究时点',clock(r.asOf)],['规则版本',r.catalogVersion],['规则总数',r.evaluations.length],
        ['可判定',decided],['满足研究条件',decided?candidates:'未判定'],['未满足',decided?decided-candidates:'未判定'],
        ['证据不足',insufficient],['已停用',disabled]]),
      detail('核对本次输入及参数',facts([['输入摘要',r.inputHash],['配置摘要',r.configHash]]))));
  }
  if(r.evaluations)for(const row of r.evaluations)el.append(box(row.name||row.id,({insufficient_data:'证据不足',disabled:'已停用',not_matched:'未满足',research_candidate:'满足研究条件'})[row.status]||val(row.status),metrics([['条件分',row.score??'未知'],['支持',arr(row.support).length],['反对',arr(row.opposition).length],['缺失',arr(row.missing).length]]),facts([['规则编号',row.id],['规则版本',row.version],['失效条件',row.invalidation]]),detail('逐项证据',...arr(row.checks).map(c=>detail(val(c.field)+' · '+(c.pass===true?'满足':c.pass===false?'不满足':'未知'),
    facts([['判断条件',({gt:'大于',gte:'大于等于',lt:'小于',lte:'小于等于',eq:'等于',between:'闭区间'})[c.op]+' '+val(c.threshold)],['实际值',c.value],['单位',c.unit],['缺项原因',c.missing??'无'],['证券',c.evidence?.code],['来源',c.evidence?.source],['原始时间',clock(c.evidence?.observedAt)],['可得时间',clock(c.evidence?.availableAt)],['记录时间',clock(c.evidence?.recordedAt)],['证据编号',c.evidence?.evidenceId]]))),
    professionalDetail('原始分组',evidenceTree({support:row.support,opposition:row.opposition,missing:row.missing})))));
  if(r.patternPools)el.append(box('形态研究分池','同一只股票可命中多项研究条件。',...Object.entries(r.patternPools).map(([name,list])=>detail(name+' · '+arr(list).length+'只',stockRows(list,ctx)))));
  if(r.mode==='integrated-research')el.append(comparisonCoverage(r));
  // DTL 80.j / 80.p final-evaluation readout, bound to the original
  // integrated-research report. Read-only: no request, timer, control or
  // derived verdict; missing/invalid fields collapse the whole segment to
  // unknown with a checkable reason instead of being filled with zero.
  function dataFactorIncrementReadout(report){
    const unknown=reason=>box('80.j 数据与因子增量评价 · 整段未知',
      '最终评价回执未通过形状核验，本次整段保持未知；不补零、不显示概率，不生成交易、通知或晋级入口。',
      facts([['可核原因',reason],['80.j 形成状态','未知'],['增量研究状态','未知'],
        ['缺失数据种类','未知'],['交易资格（canTrade）','未知'],['自动晋级（autoPromotion）','未知'],
        ['正式权重已改（productionWeightsChanged）','未知'],['80.p 运行证据状态','未知']]),
      n('p','未知不等于零或未通过；未取得可核验原件时不列原件、配对数值或结论。','fy-note'));
    const e=report?.finalEvaluation80,j=e?.dataFactorIncrement80j,study=j?.incrementalStudy,trace=e?.runEvidence80p;
    const problems=[],gate=(ok,reason)=>{if(!ok)problems.push(reason);};
    const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
    const hex64=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
    const text=x=>typeof x==='string'&&x.length>0&&x.length<=400;
    const count=x=>Number.isSafeInteger(x)&&x>=0;
    const strings=x=>Array.isArray(x)&&x.every(v=>typeof v==='string'&&v.length>0);
    gate(report?.mode==='integrated-research','结果 mode 非 integrated-research');
    gate(object(e),'缺少 finalEvaluation80 回执');
    gate(e?.mode==='dtl-final-evaluation-80dej','最终评价 mode 不符');
    gate(e?.schemaVersion===1,'最终评价 schemaVersion 不符');
    gate(hex64(e?.dataFingerprint),'最终评价 dataFingerprint 不是 64 位十六进制指纹');
    gate(e?.canTrade===false,'最终评价 canTrade 不为 false');
    gate(e?.autoPromotion===false,'最终评价 autoPromotion 不为 false');
    gate(e?.contributionVerified===false,'最终评价 contributionVerified 不为 false');
    gate(object(j),'缺少 dataFactorIncrement80j 回执');
    gate(['formed-with-gaps','unknown'].includes(j?.status),'80.j status 非原枚举');
    gate(text(j?.reason),'80.j reason 缺失或类型不符');
    gate(text(j?.nextAction),'80.j nextAction 缺失或类型不符');
    gate(j?.contributionVerified===false,'80.j contributionVerified 不为 false');
    gate(j?.independentContribution==='unknown-not-proved','80.j independentContribution 非 unknown-not-proved');
    gate(['not-supplied','caller-supplied-paired-originals-not-source-authenticated'].includes(j?.incrementalStudySupply),
      '增量研究原件供给声明不符');
    gate(Array.isArray(j?.rejectedRefs),'80.j rejectedRefs 缺失');
    gate(Array.isArray(j?.artifacts),'80.j artifacts 缺失');
    gate(j?.ablationSummary===null||object(j?.ablationSummary),'80.j ablationSummary 类型不符');
    const artifacts=arr(j?.artifacts);
    gate(artifacts.length>0,'80.j 没有可列原件');
    for(const a of artifacts){
      gate(object(a),'artifact 非对象');
      if(!object(a))continue;
      gate(text(a.id),'artifact.id 缺失或类型不符');
      gate(typeof a.verified==='boolean','artifact.verified 非布尔');
      gate(hex64(a.sha256),'artifact.sha256 不是 64 位十六进制指纹');
      gate(text(a.scope),'artifact.scope 缺失或类型不符');
      gate(text(a.path),'artifact.path 缺失或类型不符');
      gate(a.summary===null||object(a.summary),'artifact.summary 类型不符');
      gate(a.bytes===undefined||count(a.bytes),'artifact.bytes 非有限计数');
      gate(a.reason===undefined||text(a.reason),'artifact.reason 类型不符');
    }
    if(j?.status==='formed-with-gaps'){
      gate(artifacts.every(a=>a?.verified===true),'formed-with-gaps 但原件未全部核验');
      gate(arr(j.rejectedRefs).length===0,'formed-with-gaps 但存在被拒引用');
      gate(object(j.ablationSummary),'formed-with-gaps 缺少 ablationSummary');
    }
    gate(Array.isArray(j?.dataKinds),'80.j dataKinds 缺失');
    for(const d of arr(j?.dataKinds))
      gate(object(d)&&text(d.kind)&&d.independentContribution==='unknown-not-proved','dataKinds 独立贡献裁定不符');
    gate(object(study),'缺少 incrementalStudy 回执');
    gate(study?.kind==='dtl-data-factor-incremental-study','incrementalStudy kind 不符');
    gate(study?.schemaVersion===1,'incrementalStudy schemaVersion 不符');
    gate(['unknown','descriptive-only'].includes(study?.status),'incrementalStudy status 非原枚举');
    gate(study?.formed===true,'incrementalStudy formed 不为 true');
    gate(study?.independentContributionVerified===false,'incrementalStudy independentContributionVerified 不为 false');
    gate(study?.acceptanceRegistered===false,'incrementalStudy acceptanceRegistered 不为 false');
    gate(study?.canTrade===false,'incrementalStudy canTrade 不为 false');
    gate(study?.autoPromotion===false,'incrementalStudy autoPromotion 不为 false');
    gate(study?.productionWeightsChanged===false,'incrementalStudy productionWeightsChanged 不为 false');
    gate(strings(study?.originalConditions)&&study.originalConditions.includes('80.j'),'incrementalStudy originalConditions 不符');
    gate(Array.isArray(study?.missingKinds)&&study.missingKinds.every(x=>typeof x==='string'),'incrementalStudy missingKinds 不符');
    gate(Array.isArray(study?.kinds),'incrementalStudy kinds 缺失');
    gate(study?.unknownKinds===undefined||Array.isArray(study.unknownKinds),'incrementalStudy unknownKinds 类型不符');
    if(study?.status==='unknown')gate(text(study.reason),'增量研究 unknown 缺少可核 reason');
    else gate(study?.reason===undefined||study?.reason===null||text(study.reason),'增量研究 reason 类型不符');
    if(study?.status==='descriptive-only')gate(strings(study.limitations),'增量研究 limitations 缺失');
    for(const k of arr(study?.kinds)){
      gate(object(k),'增量研究 kind 非对象');
      if(!object(k))continue;
      gate(text(k.dataKind),'kind.dataKind 缺失或类型不符');
      gate(k.originalCondition===null||text(k.originalCondition),'kind.originalCondition 类型不符');
      gate(['unknown','descriptive-only'].includes(k.status),'kind.status 非原枚举');
      gate(['unknown','descriptive-only'].includes(k.verdict),'kind.verdict 非原枚举');
      gate(count(k.pairedSamples),'kind.pairedSamples 非有限计数');
      gate(k.meanPairedDifferencePct===null||finite(k.meanPairedDifferencePct),'kind.meanPairedDifferencePct 非有限数值');
      gate(k.reason===undefined||k.reason===null||text(k.reason),'kind.reason 类型不符');
    }
    gate(object(trace),'缺少 runEvidence80p 回执');
    gate(trace?.kind==='dtl-run-evidence-traceability','runEvidence80p kind 不符');
    gate(trace?.schemaVersion===1,'runEvidence80p schemaVersion 不符');
    gate(['unknown','descriptive-only'].includes(trace?.status),'runEvidence80p status 非原枚举');
    gate(trace?.canTrade===false,'runEvidence80p canTrade 不为 false');
    gate(trace?.acceptanceRegistered===false,'runEvidence80p acceptanceRegistered 不为 false');
    gate(trace?.autoModified===false,'runEvidence80p autoModified 不为 false');
    gate(['unknown-denominator-not-declared','incomplete','all-declared-traceable-descriptive'].includes(trace?.completeness),
      '80.p completeness 非原枚举');
    gate(trace?.denominator===null||count(trace?.denominator),'80.p denominator 非有限计数');
    gate(count(trace?.traceable)&&count(trace?.notTraceable)&&count(trace?.invalidEvidenceRows),'80.p 计数非有限数值');
    gate(strings(trace?.originalConditions)&&trace.originalConditions.includes('80.p'),'80.p originalConditions 不符');
    gate(Array.isArray(trace?.rows),'80.p rows 缺失');
    gate(strings(trace?.limitations),'80.p limitations 缺失');
    gate(Array.isArray(trace?.undeclaredEvidence),'80.p undeclaredEvidence 缺失');
    const traceStatuses=['unknown-not-supplied','not-traceable','traceable-descriptive','unknown-duplicate-evidence'];
    for(const row of arr(trace?.rows)){
      gate(object(row),'80.p row 非对象');
      if(!object(row))continue;
      gate(text(row.conditionId),'80.p conditionId 缺失或类型不符');
      gate(traceStatuses.includes(row.status),'80.p row.status 非原枚举');
      gate(row.evidenceHash===undefined||hex64(row.evidenceHash),'80.p evidenceHash 不是 64 位十六进制指纹');
      gate(row.runId===undefined||text(row.runId),'80.p runId 类型不符');
      gate(row.scope===undefined||text(row.scope),'80.p scope 类型不符');
      gate(row.entryPoint===undefined||text(row.entryPoint),'80.p entryPoint 类型不符');
      gate(row.artifactVerified===undefined||typeof row.artifactVerified==='boolean','80.p artifactVerified 类型不符');
      gate(row.missing===undefined||Array.isArray(row.missing),'80.p missing 类型不符');
    }
    gate(arr(trace?.rows).filter(x=>x?.status==='traceable-descriptive').length===trace?.traceable,
      '80.p 可追溯计数与逐条状态不一致');
    gate(arr(trace?.rows).length===trace?.traceable+trace?.notTraceable,'80.p 分母与逐条状态不一致');
    if(problems.length)return unknown(problems.join('；'));
    const kinds=arr(study.kinds),missing=arr(study.missingKinds).join('、')||'未列明';
    return box('80.j 数据与因子增量评价 · 只读回执',
      '按最终评价原件回显，不认证独立贡献、不补零、不显示概率，不生成交易、通知或晋级入口。',
      facts([['最终评价模式',e.mode],['数据指纹',e.dataFingerprint],
        ['80.j 形成状态',j.status],['80.j 可核原因',j.reason],['80.j 下一步',j.nextAction],
        ['增量研究状态',study.status],['增量研究 kind',study.kind],
        ['增量研究原因',study.status==='unknown'?study.reason:(study.reason??'描述性对照，不构成独立贡献裁定')],
        ['缺失数据种类',missing],['配对原件供给',j.incrementalStudySupply],
        ['独立贡献',j.independentContribution],['贡献已认证',val(j.contributionVerified)],
        ['交易资格（canTrade）',val(study.canTrade)],['自动晋级（autoPromotion）',val(study.autoPromotion)],
        ['正式权重已改（productionWeightsChanged）',val(study.productionWeightsChanged)],
        ['80.p 运行证据状态',trace.status],['80.p 完整性',trace.completeness],
        ['80.p 可追溯 / 未可追溯',trace.status==='unknown'?'未知 / 未知':val(trace.traceable)+' / '+val(trace.notTraceable)]]),
      detail('80.j 已核验原件 · '+artifacts.length+' 项（原样列示）',
        dataTable([['原件标识',a=>a.id],['已核验',a=>val(a.verified)],['sha256',a=>a.sha256],
          ['范围',a=>a.scope],['字节',a=>a.bytes===undefined?'未知':number(a.bytes)],
          ['原件摘要',a=>a.summary?evidenceTree(a.summary):n('span','未知')]],artifacts)),
      detail('数据种类独立贡献裁定 · 原样列示',
        dataTable([['数据种类',d=>d.kind],['独立贡献',d=>d.independentContribution]],arr(j.dataKinds))),
      study.status==='descriptive-only'
        ? detail('增量研究 · 描述性配对对照',
            dataTable([['数据种类',k=>k.dataKind],['原条件',k=>k.originalCondition??'未知'],
              ['配对样本',k=>k.status==='descriptive-only'?val(k.pairedSamples):'未知'],
              ['平均配对差（%）',k=>k.status==='descriptive-only'?number(k.meanPairedDifferencePct):'未知'],
              ['判定',k=>k.verdict],['原因',k=>k.reason??'未列明']],kinds),
            ...arr(study.limitations).map(x=>n('p',x,'fy-note')))
        : n('p','增量研究未取得配对原件：'+study.reason+'；缺项 '+missing+'。未知不等于零或未通过。','fy-note'),
      detail('80.p 逐条件运行证据可追溯性 · '+trace.rows.length+' 项',
        dataTable([['条件',row=>row.conditionId],['状态',row=>row.status],
          ['运行身份',row=>row.runId??'未知'],['证据指纹',row=>row.evidenceHash??'未知'],
          ['缺项',row=>Array.isArray(row.missing)?row.missing.join('、')||'未列明':'未列明']],trace.rows),
        ...arr(trace.limitations).map(x=>n('p',x,'fy-note'))),
      n('p','只读回执：未知保留可核原因与缺项，不显示概率，不提供交易、通知或晋级入口。','fy-note'));
  }
  if(r.mode==='integrated-research')el.append(dataFactorIncrementReadout(r));
  // WB-90: 80.d environment matrix, existing research paths and proofLimit,
  // bound to the original integrated-research report. Read-only: no request,
  // timer, control or derived verdict; invalid/missing fields collapse the
  // whole segment to unknown with a checkable reason instead of being filled
  // with zero. pending-owner-ruling is never written as a completed ruling.
  function environmentMatrixReadout(report){
    const unknown=reason=>box('80.d 环境矩阵与研究路径覆盖 · 整段未知',
      '最终评价回执未通过形状核验，本次整段保持未知；不补零、不列公平排名，不生成交易、通知或晋级入口，注册清单完整性仍待归属方裁定。',
      facts([['可核原因',reason],['80.d 形成状态','未知'],['注册清单完整性','未知'],
        ['环境格观测','未知'],['公平排名门（rankingAllowed）','未知'],
        ['公开规则审计状态','未知'],['自适应研究路径状态','未知'],['证明边界（proofLimit）','未知']]),
      n('p','未知不等于零或未通过；未取得可核验原件时不列环境格原件、逐格数值或排名结论。','fy-note'));
    const e=report?.finalEvaluation80,m=e?.environmentMatrix80d,paths=e?.existingResearchPaths,limit=e?.proofLimit;
    const problems=[],gate=(ok,reason)=>{if(!ok)problems.push(reason);};
    const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
    const hex64=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
    const text=x=>typeof x==='string'&&x.length>0&&x.length<=400;
    const count=x=>Number.isSafeInteger(x)&&x>=0;
    const strings=x=>Array.isArray(x)&&x.every(v=>typeof v==='string'&&v.length>0);
    gate(report?.mode==='integrated-research','结果 mode 非 integrated-research');
    gate(object(e),'缺少 finalEvaluation80 回执');
    gate(e?.mode==='dtl-final-evaluation-80dej','最终评价 mode 不符');
    gate(e?.schemaVersion===1,'最终评价 schemaVersion 不符');
    gate(hex64(e?.dataFingerprint),'最终评价 dataFingerprint 不是 64 位十六进制指纹');
    gate(e?.canTrade===false,'最终评价 canTrade 不为 false');
    gate(e?.autoPromotion===false,'最终评价 autoPromotion 不为 false');
    gate(e?.contributionVerified===false,'最终评价 contributionVerified 不为 false');
    gate(object(m),'缺少 environmentMatrix80d 回执');
    gate(['unknown','observed-descriptive'].includes(m?.status),'80.d status 非原枚举');
    gate(m?.completeness==='pending-owner-ruling','80.d completeness 非 pending-owner-ruling');
    gate(m?.registryScope==='source-enumerable-native-only','80.d registryScope 非 source-enumerable-native-only');
    gate(m?.reason===null||text(m?.reason),'80.d reason 类型不符');
    gate(['review-observed-cells','supply-observed-environment-cells'].includes(m?.nextAction),'80.d nextAction 非原枚举');
    gate(strings(m?.environments)&&m.environments.length>0&&m.environments.length<=32&&
      new Set(m.environments).size===m.environments.length,'80.d environments 不符');
    const envs=arr(m?.environments);
    gate(count(m?.leafCount)&&count(m?.cellCount)&&count(m?.observedCells),'80.d 计数非有限数值');
    gate(m?.cellCount===m?.leafCount*envs.length&&m?.observedCells<=m?.cellCount,'80.d 计数与声明分母不一致');
    gate(text(m?.suppliedCellIdentity),'80.d suppliedCellIdentity 缺失或类型不符');
    const def=m?.environmentDefinition;
    gate(object(def)&&text(def.version)&&def.declaredBeforeRun===true&&text(def.definition)&&
      count(def.horizonSessions)&&text(def.label)&&text(def.outcomePolicy),'80.d environmentDefinition 不符');
    const rankingGate=m?.rankingGate;
    gate(object(rankingGate),'缺少 80.d rankingGate 回执');
    const cellStatuses=['observed','unknown','unsupported','unknown-not-supplied','unsupported-not-wired'];
    for(const env of envs){
      const g=object(rankingGate)?rankingGate[env]:null;
      gate(object(g),'rankingGate 缺少环境门 '+env);
      if(!object(g))continue;
      gate(g.rankingAllowed===false,'rankingGate.rankingAllowed 不为 false');
      gate(strings(g.observedLeaves)&&strings(g.unknownLeaves)&&strings(g.unsupportedLeaves)&&
        strings(g.missingMetricLeaves),'rankingGate 逐叶名单不符');
      gate(Array.isArray(g.comparableGroups)&&g.comparableGroups.every(strings),'rankingGate comparableGroups 不符');
      gate(g.allDeclaredLeavesComparable===false,'rankingGate allDeclaredLeavesComparable 非 false');
      gate(g.allStrategiesCertified===false,'rankingGate allStrategiesCertified 非 false');
      gate(g.reason===null||text(g.reason),'rankingGate reason 类型不符');
      gate(text(g.scopeNote),'rankingGate scopeNote 缺失或类型不符');
      gate(typeof g.declaredBasisMatches==='boolean','rankingGate declaredBasisMatches 非布尔');
      gate(Array.isArray(g.basisGroups),'rankingGate basisGroups 缺失');
      for(const b of arr(g.basisGroups))
        gate(object(b)&&text(b.windowStart)&&text(b.windowEnd)&&text(b.benchmarkId)&&
          text(b.executionBasis)&&hex64(b.dataFingerprint)&&strings(b.leaves),'rankingGate basisGroups 逐项不符');
    }
    gate(Array.isArray(m?.rows)&&m.rows.length===m?.leafCount,'80.d rows 缺失或与叶数不一致');
    for(const row of arr(m?.rows)){
      gate(object(row),'80.d row 非对象');
      if(!object(row))continue;
      gate(text(row.declaredKey),'80.d row.declaredKey 缺失或类型不符');
      gate(row.classification===null||text(row.classification),'80.d row.classification 类型不符');
      gate(row.supportStatus===null||text(row.supportStatus),'80.d row.supportStatus 类型不符');
      gate(object(row.cells),'80.d row.cells 非对象');
      if(!object(row.cells))continue;
      for(const env of envs){
        const cell=row.cells[env];
        gate(object(cell)&&cellStatuses.includes(cell.status),'80.d 环境格状态非原枚举');
        if(!object(cell))continue;
        gate(cell.sampleCount===null||count(cell.sampleCount),'80.d sampleCount 非有限计数');
        gate(cell.metric===null||finite(cell.metric),'80.d metric 非有限数值');
        for(const f of ['windowStart','windowEnd','benchmarkId','executionBasis'])
          gate(cell[f]===undefined||cell[f]===null||text(cell[f]),'80.d 环境格 '+f+' 类型不符');
        gate(cell.dataFingerprint===undefined||cell.dataFingerprint===null||hex64(cell.dataFingerprint),
          '80.d 环境格 dataFingerprint 不是 64 位十六进制指纹');
      }
    }
    gate(Array.isArray(m?.rejectedCells),'80.d rejectedCells 缺失');
    for(const c of arr(m?.rejectedCells)){
      gate(object(c),'80.d rejectedCell 非对象');
      if(!object(c))continue;
      gate(c.declaredKey===null||text(c.declaredKey),'80.d rejectedCell.declaredKey 类型不符');
      gate(c.environment===null||text(c.environment),'80.d rejectedCell.environment 类型不符');
      gate(strings(c.reasons),'80.d rejectedCell.reasons 不符');
    }
    const observed=m?.observedEvidence;
    gate(object(observed),'缺少 80.d observedEvidence 回执');
    gate(strings(observed?.environments),'observedEvidence environments 不符');
    gate(count(observed?.leafCount)&&count(observed?.cellCount)&&count(observed?.observedCells)&&
      count(observed?.unknownCells),'observedEvidence 计数非有限数值');
    gate(Array.isArray(observed?.rows),'observedEvidence rows 缺失');
    const obsCounts=['expected','sampled','skipped','unknown','evaluated','pass','fail','immaturePass',
      'unavailablePass','passH5n','negativeH5n'];
    for(const row of arr(observed?.rows)){
      gate(object(row)&&text(row.declaredKey)&&object(row.cells),'observedEvidence row 不符');
      if(!object(row?.cells))continue;
      for(const cell of Object.values(row.cells))
        gate(object(cell)&&['observed','unknown-not-supplied'].includes(cell.status)&&
          obsCounts.every(f=>count(cell[f]))&&(cell.passMeanH5Pct===null||finite(cell.passMeanH5Pct))&&
          (cell.worstChange===null||finite(cell.worstChange)),'observedEvidence 逐格计数或状态不符');
    }
    gate(object(paths),'缺少 existingResearchPaths 回执');
    gate(strings(paths?.originalConditions),'existingResearchPaths originalConditions 不符');
    gate(paths?.fairComparisonVerified===false,'existingResearchPaths fairComparisonVerified 非 false');
    gate(paths?.canTrade===false,'existingResearchPaths canTrade 非 false');
    gate(paths?.addedToLeafMatrices===false,'existingResearchPaths addedToLeafMatrices 非 false');
    const audit=paths?.publicAudit;
    gate(object(audit),'缺少 existingResearchPaths.publicAudit 回执');
    gate(object(audit)&&text(audit.entry)&&text(audit.enable)&&text(audit.window)&&text(audit.execution),
      'publicAudit 口径字段不符');
    gate(audit?.benchmark===null,'publicAudit benchmark 非 null');
    gate(['audited','unavailable','not-run'].includes(audit?.status),'publicAudit status 非原枚举');
    gate(audit?.source===null||text(audit?.source),'publicAudit source 类型不符');
    gate(audit?.datasetFingerprint===null||hex64(audit?.datasetFingerprint),
      'publicAudit datasetFingerprint 不是 64 位十六进制指纹');
    gate(audit?.configuration===null||object(audit?.configuration),'publicAudit configuration 类型不符');
    gate(audit?.folds===null||Array.isArray(audit?.folds),'publicAudit folds 类型不符');
    gate(Array.isArray(audit?.rules),'publicAudit rules 缺失');
    for(const rule of arr(audit?.rules)){
      gate(object(rule)&&text(rule.sourceId)&&text(rule.label)&&text(rule.sourceRef),'publicAudit rule 标识不符');
      if(!object(rule))continue;
      gate(rule.alias===null||text(rule.alias),'publicAudit rule.alias 类型不符');
      gate(rule.option===null||text(rule.option),'publicAudit rule.option 类型不符');
      gate(['audited','unavailable','not-run'].includes(rule.status),'publicAudit rule.status 非原枚举');
      gate(['modeled','unknown'].includes(rule.outcomeStatus),'publicAudit rule.outcomeStatus 非原枚举');
      gate(rule.inputDiagnostics===null||object(rule.inputDiagnostics),'publicAudit rule.inputDiagnostics 类型不符');
      gate(rule.byHorizon===null||object(rule.byHorizon),'publicAudit rule.byHorizon 类型不符');
      gate(rule.byMarketRegime===null||object(rule.byMarketRegime),'publicAudit rule.byMarketRegime 类型不符');
    }
    const adaptive=paths?.adaptive;
    gate(object(adaptive),'缺少 existingResearchPaths.adaptive 回执');
    gate(object(adaptive)&&text(adaptive.entry)&&text(adaptive.enable)&&text(adaptive.window)&&text(adaptive.execution),
      'adaptive 口径字段不符');
    gate(adaptive?.status==='not-run','adaptive status 非 not-run');
    gate(adaptive?.benchmark===null,'adaptive benchmark 非 null');
    gate(Array.isArray(adaptive?.rules)&&adaptive.rules.every(r=>object(r)&&text(r.sourceId)&&
      text(r.label)&&text(r.declaredKey)),'adaptive rules 不符');
    gate(text(limit),'proofLimit 缺失或类型不符');
    if(problems.length)return unknown(problems.join('；'));
    const rows=arr(m.rows),rejected=arr(m.rejectedCells),observedRows=arr(observed.rows);
    const gateRows=envs.map(env=>[env,rankingGate[env]]);
    return box('80.d 环境矩阵与研究路径覆盖 · 只读回执',
      '按最终评价原件回显 80.d 环境矩阵、既有研究路径与证明边界；不补零、不列收益排名，不生成交易、通知或晋级入口，注册清单完整性待归属方裁定。',
      facts([['最终评价模式',e.mode],['数据指纹',e.dataFingerprint],
        ['80.d 形成状态',m.status],
        ['80.d 可核原因',m.status==='unknown'?m.reason:'已观测环境格为描述性，不构成独立贡献或公平可比裁定'],
        ['注册清单完整性',m.completeness+'（待归属方裁定，未裁定）'],['注册清单范围',m.registryScope],
        ['环境清单',envs.join('、')],['声明叶数 / 环境格数',val(m.leafCount)+' / '+val(m.cellCount)],
        ['已观测环境格',m.status==='unknown'?'未知（未取得可核验观测，不等于零）':val(m.observedCells)],
        ['所供格身份',m.suppliedCellIdentity],['下一步',m.nextAction],
        ['公平排名门（rankingAllowed）','否（逐环境均为 false，不产出排名）'],
        ['公开规则审计状态',audit.status],['自适应研究路径状态',adaptive.status],
        ['公平比较已验证',val(paths.fairComparisonVerified)],['交易资格（canTrade）',val(paths.canTrade)],
        ['已并入叶矩阵',val(paths.addedToLeafMatrices)],['证明边界（proofLimit）',limit]]),
      detail('逐环境公平排名门 · '+gateRows.length+' 项',
        dataTable([['环境',([env])=>env],['rankingAllowed',([,g])=>val(g.rankingAllowed)],
          ['已观测叶',([,g])=>val(g.observedLeaves.length)],['未知叶',([,g])=>val(g.unknownLeaves.length)],
          ['不支持叶',([,g])=>val(g.unsupportedLeaves.length)],
          ['可比组（仅描述）',([,g])=>val(g.comparableGroups.length)],
          ['门原因',([,g])=>g.reason??'未列明'],['范围说明',([,g])=>g.scopeNote]],gateRows)),
      detail('逐叶环境格状态 · '+rows.length+' 叶 × '+envs.length+' 环境（原样列示）',
        dataTable([['叶标识',row=>row.declaredKey],['分类',row=>row.classification??'未知'],
          ['支持状态',row=>row.supportStatus??'未知'],
          ...envs.map(env=>[env,row=>row.cells?.[env]?.status??'未知'])],rows)),
      detail('被拒环境格 · '+rejected.length+' 项',
        dataTable([['叶标识',c=>c.declaredKey??'未知'],['环境',c=>c.environment??'未知'],
          ['可核原因',c=>arr(c.reasons).join('、')||'未列明']],rejected)),
      detail('观测证据逐叶 · '+observedRows.length+' 项（原样列示）',
        dataTable([['叶标识',row=>row.declaredKey],
          ...arr(observed.environments).map(env=>[env,row=>row.cells?.[env]?.status??'未知'])],observedRows),
        ...arr(observed.environments).map(env=>n('p',env+' 环境：逐格已评价 / 通过 / 未知按原件回显，不构成排名。','fy-note'))),
      detail('环境定义 · 原样列示',evidenceTree(def)),
      detail('既有研究路径 · 公开规则审计（'+audit.status+'）',
        facts([['入口',audit.entry],['启用',audit.enable],['窗口',audit.window],['执行',audit.execution],
          ['基准',audit.benchmark??'未取得，不设基准'],['来源',audit.source??'未知'],
          ['数据集指纹',audit.datasetFingerprint??'未知']]),
        dataTable([['规则',rule=>rule.sourceId],['名称',rule=>rule.label],['别名',rule=>rule.alias??'未知'],
          ['来源',rule=>rule.sourceRef],['开关',rule=>rule.option??'无'],
          ['状态',rule=>rule.status],['结果状态',rule=>rule.outcomeStatus]],arr(audit.rules))),
      detail('既有研究路径 · 自适应研究（'+adaptive.status+'）',
        facts([['入口',adaptive.entry],['启用',adaptive.enable],['窗口',adaptive.window],['执行',adaptive.execution],
          ['基准',adaptive.benchmark??'未取得，不设基准']]),
        dataTable([['规则',rule=>rule.sourceId],['名称',rule=>rule.label],['声明键',rule=>rule.declaredKey]],arr(adaptive.rules))),
      n('p','只读回执：pending-owner-ruling 保持待裁定，未知环境格保留可核原因与缺项；不显示概率、收益排名或交易、通知、晋级入口。','fy-note'));
  }
  // WB-96: the two 80.d/80.e registry projections already formed by
  // finalEvaluation80 now have a consumer on the original integrated-research
  // report. Read-only: no request, timer, control or derived verdict. A failed
  // contract gate collapses THAT field's whole segment to unknown with a
  // checkable reason instead of zero-filling or claiming an evaluation.
  function environmentStrategyRegistryReadout(report){
    const e=report?.finalEvaluation80,m=e?.environmentStrategyMatrix80d,a=e?.allStrategyEvaluation80e;
    const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
    const hex64=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
    const text=(x,max=400)=>typeof x==='string'&&x.length>0&&x.length<=max;
    const count=x=>Number.isSafeInteger(x)&&x>=0;
    const strings=x=>Array.isArray(x)&&x.every(v=>typeof v==='string'&&v.length>0);
    const conditions=(x,c)=>Array.isArray(x)&&x.length===1&&x[0]===c;
    const fixed=()=>n('p','固定标注：形成矩阵/评价汇编不等于内容成熟或全部策略已独立验证；缺格为 unknown-not-supplied；completeness 仍 pending-owner-ruling（待归属方裁定，未裁定）；cell/证据 hash 与 scope 由上游产物供给，本层不认证来源；不产出排名/晋级/交易或通知结论。','fy-note');
    const unknown=(title,fields)=>reason=>box(title+' · 整段未知',
      '最终评价回执未通过形状核验，本次整段保持未知；不补零、不把 unknown 写成 0 或已评价，不列 matrix/rows，不生成交易、通知或晋级入口，注册清单完整性仍待归属方裁定。',
      facts([['可核原因',reason],...fields.map(label=>[label,'未知'])]),
      n('p','未知不等于零或未通过；未取得可核验原件时不列逐格/逐叶明细或排名结论。','fy-note'),fixed());
    const matrixUnknown=unknown('80.d 注册策略环境矩阵',['80.d 形成状态','80.d kind','注册清单完整性','环境格观测','所供格（suppliedCells）','矩阵指纹','逐格明细']);
    const evaluationUnknown=unknown('80.e 全策略评价汇编',['80.e 形成状态','80.e kind','注册清单完整性','已评价策略','逐叶明细']);
    const shared=[],sharedGate=(ok,reason)=>{if(!ok)shared.push(reason);};
    sharedGate(report?.mode==='integrated-research','结果 mode 非 integrated-research');
    sharedGate(object(e),'缺少 finalEvaluation80 回执');
    sharedGate(e?.mode==='dtl-final-evaluation-80dej','最终评价 mode 不符');
    sharedGate(e?.schemaVersion===1,'最终评价 schemaVersion 不符');
    sharedGate(hex64(e?.dataFingerprint),'最终评价 dataFingerprint 不是 64 位十六进制指纹');
    sharedGate(e?.canTrade===false,'最终评价 canTrade 不为 false');
    sharedGate(e?.autoPromotion===false,'最终评价 autoPromotion 不为 false');
    sharedGate(e?.contributionVerified===false,'最终评价 contributionVerified 不为 false');
    const cellStatuses=['supplied-descriptive','unknown-not-supplied','unknown-duplicate-cell'];
    const rowStatuses=['evaluated-descriptive','pending-owner-ruling','unknown-not-supplied','unknown-duplicate-evaluation'];
    const maxRows=60;
    function matrixPart(){
      const problems=shared.slice(),gate=(ok,reason)=>{if(!ok)problems.push(reason);};
      gate(object(m),'缺少 environmentStrategyMatrix80d 回执');
      gate(m?.schemaVersion===1,'80.d schemaVersion 不符');
      gate(['dtl-environment-strategy-matrix','dtl-environment-strategy-matrix-readout'].includes(m?.kind),'80.d kind 非原枚举');
      gate(conditions(m?.originalConditions,'80.d'),'80.d originalConditions 不符');
      gate(m?.formed===true||m?.formed===false,'80.d formed 非原布尔');
      gate(m?.canTrade===false,'80.d canTrade 不为 false');
      gate(m?.contentMature===false,'80.d contentMature 不为 false');
      gate(m?.allStrategiesEvaluated===false,'80.d allStrategiesEvaluated 不为 false');
      gate(m?.acceptanceRegistered===false,'80.d acceptanceRegistered 不为 false');
      gate(m?.completeness==='pending-owner-ruling','80.d completeness 非 pending-owner-ruling');
      if(m?.formed===false){
        gate(m.kind==='dtl-environment-strategy-matrix-readout','80.d readout kind 不符');
        gate(m.status==='unknown','80.d readout status 非 unknown');
        gate(text(m.reason,180),'80.d readout 缺少可核 reason');
        gate(m.matrix===undefined&&m.rows===undefined&&m.registryScope===undefined,'80.d readout 携带矩阵或范围字段');
        return problems.length?matrixUnknown(problems.join('；')):matrixUnknown(m.reason);
      }
      gate(m?.kind==='dtl-environment-strategy-matrix','80.d kind 不符');
      gate(['unknown','descriptive-only'].includes(m?.status),'80.d status 非原枚举');
      gate(m?.registryScope==='source-enumerable-native-only','80.d registryScope 非 source-enumerable-native-only');
      gate(strings(m?.environments)&&m.environments.length<=50&&
        new Set(m.environments).size===m.environments.length,'80.d environments 不符');
      const envs=arr(m?.environments),rows=arr(m?.matrix);
      gate(count(m?.strategies)&&m.strategies>0,'80.d strategies 非有限计数');
      gate(count(m?.suppliedCells)&&count(m?.unknownCells),'80.d 计数非有限数值');
      gate(Array.isArray(m?.matrix),'80.d matrix 缺失');
      gate(rows.length===(envs.length?m?.strategies:0),'80.d matrix 与 strategies 不一致');
      if(!envs.length){
        gate(m?.status==='unknown'&&m?.reason==='environments-not-declared','80.d 空环境清单缺少可核原因');
        gate(m?.suppliedCells===0&&m?.unknownCells===0,'80.d 空环境清单计数不符');
        for(const key of ['totalCells','invalidCells','unregisteredCells','duplicateCells','matrixFingerprint','limitations'])
          gate(m?.[key]===undefined,'80.d 空环境清单形状不符：'+key);
      }else{
        gate(hex64(m?.matrixFingerprint),'80.d matrixFingerprint 不是 64 位十六进制指纹');
        gate(count(m?.totalCells)&&count(m?.invalidCells)&&count(m?.unregisteredCells)&&count(m?.duplicateCells),
          '80.d 计数非有限数值');
        gate(m.totalCells===m.strategies*envs.length,'80.d totalCells 与声明分母不一致');
        gate(m.suppliedCells+m.unknownCells===m.totalCells,'80.d 所供/未知格计数不自洽');
        gate(m?.status==='descriptive-only'?m.suppliedCells>0:m?.suppliedCells===0,'80.d status 与所供格数不一致');
        gate(m.reason===undefined,'80.d formed 态携带未知 reason');
        gate(strings(m?.limitations)&&m.limitations.length>0,'80.d limitations 缺失');
        let supplied=0,cells=0,duplicates=0;
        const keys=new Set();
        for(const row of rows){
          gate(object(row),'80.d matrix 行非对象');
          if(!object(row))continue;
          gate(text(row.declaredKey),'80.d matrix 行 declaredKey 缺失或类型不符');
          gate(!keys.has(row.declaredKey),'80.d matrix 行 declaredKey 重复');
          keys.add(row.declaredKey);
          gate(row.sourceId===null||text(row.sourceId),'80.d matrix 行 sourceId 类型不符');
          gate(text(row.supportStatus),'80.d matrix 行 supportStatus 类型不符');
          gate(object(row.cells),'80.d matrix 行 cells 非对象');
          if(!object(row.cells))continue;
          const cellKeys=Object.keys(row.cells);
          gate(cellKeys.length===envs.length&&cellKeys.every(env=>envs.includes(env)),'80.d 逐格环境清单不符');
          for(const env of envs){
            const c=row.cells[env];
            gate(object(c)&&cellStatuses.includes(c.status),'80.d 格状态非原枚举');
            if(!object(c))continue;
            cells++;
            if(c.status==='unknown-duplicate-cell')duplicates++;
            if(c.status==='supplied-descriptive'){
              supplied++;
              gate(hex64(c.evidenceHash),'80.d 所供格 evidenceHash 不是 64 位十六进制指纹');
              gate(text(c.scope)&&!!c.scope.trim(),'80.d 所供格 scope 为空');
              gate(c.samples===null||count(c.samples),'80.d 所供格 samples 非有限计数');
              gate(c.meanNetReturnPct===null||finite(c.meanNetReturnPct),'80.d 所供格 meanNetReturnPct 非有限数值');
            }else gate(c.evidenceHash===undefined&&c.scope===undefined,'80.d 未知格携带证据');
          }
        }
        gate(cells===m.totalCells,'80.d 逐格数与 totalCells 不一致');
        gate(supplied===m.suppliedCells,'80.d 所供格数与逐格状态不一致');
        gate(m.unknownCells===m.totalCells-supplied,'80.d 未知格数与逐格状态不一致');
        gate(m.duplicateCells===duplicates,'80.d duplicateCells 与逐格状态不一致');
      }
      if(problems.length)return matrixUnknown(problems.join('；'));
      const basis=facts([['最终评价模式',e.mode],['数据指纹',e.dataFingerprint],
        ['80.d kind',m.kind],['80.d 原条件',arr(m.originalConditions).join('、')],
        ['80.d 形成状态',m.status],['注册清单完整性',m.completeness+'（待归属方裁定，未裁定）'],
        ['注册清单范围',m.registryScope],['内容成熟（contentMature）',val(m.contentMature)],
        ['全部策略已评价',val(m.allStrategiesEvaluated)],['验收已注册',val(m.acceptanceRegistered)],
        ['交易资格（canTrade）',val(m.canTrade)]]);
      if(m.status!=='descriptive-only')return box('80.d 注册策略环境矩阵 · 只读回执',
        '按最终评价原件回显形成状态；未取得可核验所供格，不列计数、逐格数值或排名，缺格保持 unknown-not-supplied。',
        basis,
        n('p','本次仅形成矩阵，不是内容成熟或全部策略已评价：'+(m.reason??'无可核验所供格，逐格明细不列示')+'。','fy-note'),
        ...arr(m.limitations).map(x=>n('p',x,'fy-note')),fixed());
      return box('80.d 注册策略环境矩阵 · 只读回执',
        '按最终评价原件回显计数与逐格状态；描述性所供格不构成独立贡献、内容成熟或公平可比裁定。',
        basis,
        facts([['环境清单',envs.join('、')],['声明策略 / 环境格',val(m.strategies)+' / '+val(m.totalCells)],
          ['所供格（suppliedCells）',m.suppliedCells],['未知格（unknownCells）',m.unknownCells],
          ['无效格 / 未注册格 / 重复格',val(m.invalidCells)+' / '+val(m.unregisteredCells)+' / '+val(m.duplicateCells)],
          ['矩阵指纹',m.matrixFingerprint]]),
        ...envs.map(env=>detail('逐格明细 · '+env+' 环境（按 environments 分组，最多 '+maxRows+' 叶）',
          dataTable([['叶标识',row=>row.declaredKey],['来源标识',row=>row.sourceId??'未知'],
            ['支持状态',row=>row.supportStatus],['格状态',row=>row.cells[env].status],
            ['证据指纹',row=>row.cells[env].evidenceHash??'未知'],
            ['范围',row=>row.cells[env].scope??'未知'],
            ['样本',row=>row.cells[env].samples===null?'未知':number(row.cells[env].samples)],
            ['平均净收益（%）',row=>row.cells[env].meanNetReturnPct===null?'未知':number(row.cells[env].meanNetReturnPct)]],
            rows.slice(0,maxRows)),
          n('p','该环境缺格为 unknown-not-supplied，不补零、不换算为已评价；cell 证据 hash 与 scope 仅为上游产物原样回显。','fy-note'))),
        ...arr(m.limitations).map(x=>n('p',x,'fy-note')),fixed());
    }
    function evaluationPart(){
      const problems=shared.slice(),gate=(ok,reason)=>{if(!ok)problems.push(reason);};
      gate(object(a),'缺少 allStrategyEvaluation80e 回执');
      gate(a?.schemaVersion===1,'80.e schemaVersion 不符');
      gate(['dtl-all-strategy-evaluation','dtl-all-strategy-evaluation-readout'].includes(a?.kind),'80.e kind 非原枚举');
      gate(conditions(a?.originalConditions,'80.e'),'80.e originalConditions 不符');
      gate(a?.formed===true||a?.formed===false,'80.e formed 非原布尔');
      gate(a?.canTrade===false,'80.e canTrade 不为 false');
      gate(a?.acceptanceRegistered===false,'80.e acceptanceRegistered 不为 false');
      gate(a?.completeness==='pending-owner-ruling','80.e completeness 非 pending-owner-ruling');
      if(a?.formed===false){
        gate(a.kind==='dtl-all-strategy-evaluation-readout','80.e readout kind 不符');
        gate(a.status==='unknown','80.e readout status 非 unknown');
        gate(text(a.reason,180),'80.e readout 缺少可核 reason');
        gate(a.allStrategiesEvaluated===false,'80.e readout allStrategiesEvaluated 不为 false');
        gate(a.rows===undefined&&a.registryScope===undefined,'80.e readout 携带逐叶或范围字段');
        return problems.length?evaluationUnknown(problems.join('；')):evaluationUnknown(a.reason);
      }
      gate(a?.kind==='dtl-all-strategy-evaluation','80.e kind 不符');
      gate(['unknown','descriptive-only'].includes(a?.status),'80.e status 非原枚举');
      gate(a?.registryScope==='source-enumerable-native-only','80.e registryScope 非 source-enumerable-native-only');
      gate(a?.allStrategiesIndependentlyVerified===false,'80.e allStrategiesIndependentlyVerified 不为 false');
      gate(a?.reason===undefined,'80.e formed 态携带未知 reason');
      gate(strings(a?.limitations)&&a.limitations.length>0,'80.e limitations 缺失');
      for(const key of ['declaredLeaves','evaluated','pendingOwnerRuling','unknownNotSupplied','invalidEvaluations','unregisteredEvaluations'])
        gate(count(a?.[key]),'80.e 计数非有限数值：'+key);
      gate(Array.isArray(a?.rows),'80.e rows 缺失');
      const rows=arr(a?.rows);
      gate(rows.length===a?.declaredLeaves,'80.e rows 与 declaredLeaves 不一致');
      gate(a?.evaluated+a?.pendingOwnerRuling+a?.unknownNotSupplied===a?.declaredLeaves,'80.e 计数与声明分母不一致');
      gate(a?.evaluated<a?.declaredLeaves,'80.e 声称全部策略已评价');
      gate(a?.status==='descriptive-only'?a.evaluated>0:a?.evaluated===0,'80.e status 与已评价数不一致');
      let evaluated=0,pending=0,unknownRows=0;
      const keys=new Set();
      for(const row of rows){
        gate(object(row)&&rowStatuses.includes(row.status),'80.e 行状态非原枚举');
        if(!object(row))continue;
        gate(text(row.declaredKey),'80.e 行 declaredKey 缺失或类型不符');
        gate(!keys.has(row.declaredKey),'80.e 行 declaredKey 重复');
        keys.add(row.declaredKey);
        gate(row.sourceId===null||text(row.sourceId),'80.e 行 sourceId 类型不符');
        gate(text(row.supportStatus),'80.e 行 supportStatus 类型不符');
        if(row.status==='evaluated-descriptive'){
          evaluated++;
          gate(hex64(row.evidenceHash),'80.e 已评价行 evidenceHash 不是 64 位十六进制指纹');
          gate(text(row.scope)&&!!row.scope.trim(),'80.e 已评价行 scope 为空');
          gate(row.samples===null||count(row.samples),'80.e 已评价行 samples 非有限计数');
        }else{
          if(row.status==='pending-owner-ruling')pending++;else unknownRows++;
          gate(row.evidenceHash===undefined&&row.scope===undefined,'80.e 未评价行携带证据');
        }
      }
      gate(evaluated===a?.evaluated,'80.e 已评价数与逐行状态不一致');
      gate(pending===a?.pendingOwnerRuling,'80.e 待裁定数与逐行状态不一致');
      gate(unknownRows===a?.unknownNotSupplied,'80.e 未知数与逐行状态不一致');
      if(problems.length)return evaluationUnknown(problems.join('；'));
      const basis=facts([['最终评价模式',e.mode],['数据指纹',e.dataFingerprint],
        ['80.e kind',a.kind],['80.e 原条件',arr(a.originalConditions).join('、')],
        ['80.e 形成状态',a.status],['注册清单完整性',a.completeness+'（待归属方裁定，未裁定）'],
        ['注册清单范围',a.registryScope],['全部策略已独立验证',val(a.allStrategiesIndependentlyVerified)],
        ['验收已注册',val(a.acceptanceRegistered)],['交易资格（canTrade）',val(a.canTrade)]]);
      if(a.status!=='descriptive-only')return box('80.e 全策略评价汇编 · 只读回执',
        '按最终评价原件回显形成状态；未取得可核验已评价行，不列计数、逐叶明细或晋级结论，未覆盖叶保持 pending-owner-ruling / unknown-not-supplied。',
        basis,n('p','本次仅形成评价汇编，不等于全部策略已独立验证；未知不写成 0 或已评价。','fy-note'),
        ...arr(a.limitations).map(x=>n('p',x,'fy-note')),fixed());
      return box('80.e 全策略评价汇编 · 只读回执',
        '按最终评价原件回显计数与逐叶状态；描述性评价不构成独立验证、内容成熟或晋级裁定。',
        basis,
        facts([['声明叶 / 已评价',val(a.declaredLeaves)+' / '+val(a.evaluated)],
          ['待归属方裁定 / 未供给',val(a.pendingOwnerRuling)+' / '+val(a.unknownNotSupplied)],
          ['无效 / 未注册评价',val(a.invalidEvaluations)+' / '+val(a.unregisteredEvaluations)]]),
        detail('逐叶评价明细 · 按 declaredKey（最多 '+maxRows+' 叶）',
          dataTable([['叶标识',row=>row.declaredKey],['来源标识',row=>row.sourceId??'未知'],
            ['支持状态',row=>row.supportStatus],['行状态',row=>row.status],
            ['证据指纹',row=>row.evidenceHash??'未知'],['范围',row=>row.scope??'未知'],
            ['样本',row=>row.samples===null||row.samples===undefined?'未知':number(row.samples)]],rows.slice(0,maxRows)),
          n('p','pending-owner-ruling 与 unknown-not-supplied 逐叶明列，不补零、不改写为已评价；证据 hash 与 scope 由上游产物供给，本层不认证来源。','fy-note')),
        ...arr(a.limitations).map(x=>n('p',x,'fy-note')),fixed());
    }
    return box('80.d/80.e 注册策略矩阵与全策略评价 · 只读回执',
      '按最终评价原件逐字段只读展示 80.d 注册策略环境矩阵与 80.e 全策略评价汇编；两段各自独立过门，任一不符仅该段退回未知，不相互补零。',
      matrixPart(),evaluationPart());
  }
  if(r.mode==='integrated-research')el.append(environmentMatrixReadout(r));
  if(r.mode==='integrated-research')el.append(environmentStrategyRegistryReadout(r));
  // WB-112: finalEvaluation80.ledgerDiffReadout (80 ledger remaining diff)
  // had zero literal consumer under public/. Bind the existing strict
  // read-only receipt to the original integrated-research report: pure display
  // of the archived original, no request, timer, control or derived verdict.
  // The shape gate is the independently testable projectLedgerDiffReadout pure
  // projection below renderReport; any mismatch collapses the whole segment to
  // unknown with a checkable reason instead of zero-filling counters.
  function ledgerDiffReadout(report){
    const unknown=reason=>box('80 台账剩余差集 · 整段未知',
      '最终评价台账差集回执未通过形状核验，本次整段保持未知；不补零、不伪造差集一致，不生成交易、通知或晋级入口。',
      facts([['可核原因',reason],['条件总数（totalConditions）','未知'],
        ['未验收条件（unacceptedConditions）','未知'],['剩余行（remainingRows）','未知'],
        ['缺失于剩余（missingFromRemaining）','未知'],['多出于剩余（extraInRemaining）','未知'],
        ['issues 代码','未知'],['差集一致（consistent）','未知'],
        ['自动修改台账（autoModified）','未知'],['交易资格（canTrade）','未知'],
        ['状态（status）','unknown']]),
      n('p','未知不等于零或差集一致；未取得可核验原件时不列两差集、issues 或结论。','fy-note'),
      n('p',LEDGER_DIFF_ANNOTATION,'fy-note'));
    const projected=projectLedgerDiffReadout(report);
    if(projected.gate!=='legal')return unknown(projected.reason);
    const d=projected.readout;
    const list=(label,rows)=>detail(label+' · '+rows.length+' 项（原样列示）',
      dataTable([[label,x=>x]],rows));
    return box('80 台账剩余差集 · 只读回执',
      '按最终评价原件回显台账剩余差集；仅作只读描述性核对，不补零、不改写台账、不生成交易、通知或晋级入口。',
      facts([['回执 kind',d.kind],['schemaVersion',d.schemaVersion],
        ['状态（status）',d.status],['差集一致（consistent）',val(d.consistent)],
        ['条件总数（totalConditions）',d.totalConditions],
        ['未验收条件（unacceptedConditions）',d.unacceptedConditions],
        ['剩余行（remainingRows）',d.remainingRows],
        ['缺失于剩余项数',d.missingFromRemaining.length],
        ['多出于剩余项数',d.extraInRemaining.length],['issues 项数',d.issues.length],
        ['自动修改台账（autoModified）',val(d.autoModified)],
        ['交易资格（canTrade）',val(d.canTrade)],['只读（readOnly）',val(d.readOnly)],
        ['范围（scope）',d.scope]]),
      list('缺失于剩余（missingFromRemaining）',d.missingFromRemaining),
      list('多出于剩余（extraInRemaining）',d.extraInRemaining),
      list('issues 代码',d.issues),
      detail('固定限制标注 · 原样列示',...d.limitations.map(x=>n('p',x,'fy-note'))),
      n('p',LEDGER_DIFF_ANNOTATION,'fy-note'),
      n('p','只读回执：差集一致仅描述两份原件的对应关系，不补零、不列正式验收、交易、通知或晋级结论。','fy-note'));
  }
  if(r.mode==='integrated-research')el.append(ledgerDiffReadout(r));
  // WB-100 C3: the five-key evidence projection formed by
  // projectStrategyRegistryEvidence (strategy-registry-coverage.js:318) and
  // spread onto strategies by complete-workbench.js:157 now has a read-only
  // consumer on the original integrated-research report. Pure display of the
  // archived original: no request, timer, control or derived verdict. A
  // failed contract gate collapses the WHOLE segment to unknown with a
  // checkable reason; unknown is never zero-filled or read as an evaluation.
  function strategyRegistryEvidenceReadout(report){
    const s=report?.strategies;
    const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
    const hex64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
    const count=x=>Number.isSafeInteger(x)&&x>=0;
    const text=(x,max=400)=>typeof x==='string'&&x.length>0&&x.length<=max;
    const projectionKeys=['strategyRegistry','subStrategyCoverage','subStrategyEvidenceFingerprint','subStrategyCellCount','subStrategyRowCount'];
    const strategiesKeys=['coverage','details','replay','subStrategyDetails',...projectionKeys];
    const conditions=['27.a','27.b','28.a','31.a','31.b','51.a','51.b','51.c','51.d'];
    const leafStatuses=['wired','engine-wired','not-wired'];
    const verdicts=['pass','fail','unknown'];
    const basis='declared-key-not-formal-strategy-id';
    const maxRows=60;
    const fixed=()=>n('p','固定标注：注册清单仅枚举源码可无歧义导出的原生叶与 GPT 子策略；completeness 仍 pending-owner-ruling（待 C/QS 裁定，未裁定），不签内容成熟、独立验证完成或验收完成；共同分母基准状态待 QS 裁定、排名状态受公平基准门控，本层只逐身份回显已判定/未知/通过/未通过，不列收益排名；unknown 不补零、不换算为已判定；指纹与 scope 由上游产物供给，本层不认证来源；不产出晋级、交易或通知结论。','fy-note');
    const unknown=reason=>box('策略注册清单与子策略证据 · 整段未知',
      '五键投影未通过形状核验，本次整段保持未知；不补零、不把 unknown 写成 0 或已判定，不列逐身份/逐叶明细，不生成交易、通知或晋级入口，注册清单完整性仍待 C/QS 裁定。',
      facts([['可核原因',reason],['注册清单 kind','未知'],['原条件（9 项）','未知'],['注册清单完整性','未知'],
        ['声明叶 / 接入 / 引擎接入 / 未接入','未知'],['重复身份','未知'],['子策略证据指纹','未知'],
        ['逐日格 / 逐身份行','未知'],['逐身份覆盖','未知'],['基准状态 / 排名状态','未知']]),
      n('p','未知不等于零或未通过；未取得可核验原件时不列逐身份明细或收益排名结论。','fy-note'),fixed());
    const problems=[],gate=(ok,reason)=>{if(!ok)problems.push(reason);};
    gate(report?.mode==='integrated-research','结果 mode 非 integrated-research');
    gate(object(s),'缺少 strategies 回执');
    const keys=object(s)?Object.keys(s):[];
    gate(keys.every(key=>strategiesKeys.includes(key)),'strategies 携带多余键');
    gate(strategiesKeys.every(key=>keys.includes(key)),'strategies 白名单键缺项');
    const evidence=object(s)?Object.fromEntries(projectionKeys.map(key=>[key,s[key]])):{};
    const registry=evidence.strategyRegistry,coverage=evidence.subStrategyCoverage;
    const fingerprint=evidence.subStrategyEvidenceFingerprint;
    const cellCount=evidence.subStrategyCellCount,rowCount=evidence.subStrategyRowCount;
    gate(object(registry),'缺少 strategyRegistry 回执');
    gate(registry?.schemaVersion===1,'strategyRegistry schemaVersion 不符');
    gate(registry?.kind==='dtl-strategy-registry-coverage-contract','strategyRegistry kind 不符');
    gate(Array.isArray(registry?.originalConditions)&&registry.originalConditions.length===conditions.length&&
      conditions.every((c,i)=>registry.originalConditions[i]===c),'strategyRegistry originalConditions 不符');
    gate(registry?.registryScope==='source-enumerable-native-only','strategyRegistry registryScope 不符');
    gate(registry?.completeness==='pending-owner-ruling','strategyRegistry completeness 非 pending-owner-ruling');
    gate(registry?.canTrade===false,'strategyRegistry canTrade 不为 false');
    gate(Array.isArray(registry?.duplicateIdentities)&&registry.duplicateIdentities.length===0,'strategyRegistry duplicateIdentities 非空或缺失');
    gate(Array.isArray(registry?.entries)&&registry.entries.length>0,'strategyRegistry entries 缺失');
    gate(Array.isArray(registry?.gptSubStrategies)&&registry.gptSubStrategies.length>0,'strategyRegistry gptSubStrategies 缺失');
    const subs=arr(registry?.gptSubStrategies),entries=arr(registry?.entries);
    const identities=subs.map(sub=>sub?.identity);
    gate(identities.every(id=>text(id))&&new Set(identities).size===identities.length,'strategyRegistry 子策略身份重复或缺失');
    gate(subs.every(sub=>object(sub)&&text(sub.name)&&(sub.strategyId===null||text(sub.strategyId))),'strategyRegistry 子策略条目形状不符');
    const declaredKeys=entries.map(e=>e?.declaredKey);
    gate(entries.every(e=>object(e)&&text(e.declaredKey)&&e.identityBasis===basis&&
      !Object.hasOwn(e,'strategyId')&&leafStatuses.includes(e.supportStatus)),'strategyRegistry 声明叶条目形状不符');
    gate(new Set(declaredKeys).size===declaredKeys.length,'strategyRegistry 声明叶 declaredKey 重复');
    for(const key of ['declaredLeafCount','wiredLeafCount','engineWiredLeafCount','notWiredLeafCount'])
      gate(count(registry?.[key]),'strategyRegistry 计数非有限数值：'+key);
    gate(registry?.declaredLeafCount===entries.length,'strategyRegistry 算术与 entries.length 不一致');
    gate(registry?.wiredLeafCount+registry?.engineWiredLeafCount+registry?.notWiredLeafCount===registry?.declaredLeafCount,
      'strategyRegistry 算术不自洽');
    gate(registry?.wiredLeafCount===entries.filter(e=>e?.supportStatus==='wired').length,'strategyRegistry wiredLeafCount 与逐叶不符');
    gate(registry?.engineWiredLeafCount===entries.filter(e=>e?.supportStatus==='engine-wired').length,'strategyRegistry engineWiredLeafCount 与逐叶不符');
    gate(registry?.notWiredLeafCount===entries.filter(e=>e?.supportStatus==='not-wired').length,'strategyRegistry notWiredLeafCount 与逐叶不符');
    gate(object(registry?.commonDenominator),'strategyRegistry commonDenominator 缺失');
    gate(registry?.commonDenominator?.benchmarkStatus==='unknown-pending-qs','commonDenominator benchmarkStatus 不符');
    gate(registry?.commonDenominator?.rankingStatus==='descriptive-only-fair-basis-gated','commonDenominator rankingStatus 不符');
    gate(object(coverage),'缺少 subStrategyCoverage 回执');
    gate(coverage?.completeness==='pending-owner-ruling','subStrategyCoverage completeness 非 pending-owner-ruling');
    gate(coverage?.registered===subs.length,'subStrategyCoverage registered 与注册身份数不符');
    gate(coverage?.declaredLeafCount===entries.length,'subStrategyCoverage declaredLeafCount 与声明叶不符');
    gate(coverage?.wiredLeafCount===registry?.wiredLeafCount,'subStrategyCoverage wiredLeafCount 与注册清单不符');
    gate(coverage?.engineWiredLeafCount===registry?.engineWiredLeafCount,'subStrategyCoverage engineWiredLeafCount 与注册清单不符');
    gate(count(coverage?.unregisteredRows)&&coverage?.unregisteredRows===0,'subStrategyCoverage unregisteredRows 不为零');
    gate(object(coverage?.byIdentity),'subStrategyCoverage byIdentity 缺失');
    const byIdentity=object(coverage?.byIdentity)?coverage.byIdentity:{};
    const slotKeys=Object.keys(byIdentity);
    gate(slotKeys.length===identities.length&&identities.every(id=>Object.hasOwn(byIdentity,id)),'subStrategyCoverage byIdentity 身份集不符');
    gate(Array.isArray(coverage?.notWired),'subStrategyCoverage notWired 缺失');
    const notWired=arr(coverage?.notWired);
    gate(JSON.stringify(entries.filter(e=>e?.supportStatus==='not-wired').map(e=>e.declaredKey).sort())===
      JSON.stringify(notWired.map(x=>x?.declaredKey).sort()),'subStrategyCoverage notWired 与逐叶不符');
    gate(notWired.every(x=>object(x)&&x.verdict==='unknown'&&x.supportStatus==='not-wired'),'subStrategyCoverage notWired 条目形状不符');
    gate(hex64(fingerprint),'subStrategyEvidenceFingerprint 不是 64 位十六进制指纹');
    gate(count(cellCount),'subStrategyCellCount 非负安全整数不符');
    gate(count(rowCount),'subStrategyRowCount 非负安全整数不符');
    gate(rowCount===cellCount*subs.length,'逐身份行与逐日格/注册身份数不自洽');
    for(const sub of subs){
      if(!object(sub))continue;
      const slot=byIdentity[sub.identity];
      gate(object(slot)&&slot.identity===sub.identity&&slot.name===sub.name,'byIdentity 身份或名称不符：'+sub.identity);
      if(!object(slot))continue;
      gate(['evaluated','unknown','pass','fail'].every(k=>count(slot[k])),'byIdentity 计数非有限数值：'+sub.identity);
      gate(slot.evaluated===slot.pass+slot.fail,'byIdentity evaluated 不等于 pass+fail：'+sub.identity);
      gate(slot.evaluated+slot.unknown===cellCount,'byIdentity 未知与已判定不覆盖逐日格：'+sub.identity);
    }
    gate(Array.isArray(s?.details)&&s.details.length===cellCount,'strategies details 与逐日格数不一致');
    gate(Array.isArray(s?.subStrategyDetails)&&s.subStrategyDetails.length===cellCount,'subStrategyDetails 与逐日格数不一致');
    const again=Object.fromEntries(identities.filter(id=>typeof id==='string'&&id).map(id=>[id,{evaluated:0,unknown:0,pass:0,fail:0}]));
    let rows=0;
    for(const cell of arr(s?.subStrategyDetails)){
      gate(object(cell)&&Array.isArray(cell?.subStrategies),'逐日格形状不符');
      if(!object(cell)||!Array.isArray(cell.subStrategies))continue;
      const seen=new Set();
      gate(cell.subStrategies.length===subs.length,'逐日格身份集不完整');
      for(const sub of cell.subStrategies){
        gate(object(sub)&&typeof sub.identity==='string'&&!!sub.identity&&verdicts.includes(sub.verdict),'逐日格子策略身份或结论不符');
        if(!object(sub))continue;
        gate(!seen.has(sub.identity),'同一逐日格子策略身份重复');
        seen.add(sub.identity);
        const slot=again[sub.identity];
        gate(!!slot,'逐日格出现未注册身份');
        if(!slot)continue;
        rows++;
        if(sub.verdict==='unknown')slot.unknown++;else{slot.evaluated++;slot[sub.verdict]++;}
      }
    }
    gate(rows===rowCount,'逐身份行与逐日格重算不一致');
    for(const sub of subs){
      if(!object(sub))continue;
      const slot=byIdentity[sub.identity],recomputed=again[sub.identity];
      if(!object(slot)||!recomputed)continue;
      gate(['evaluated','unknown','pass','fail'].every(k=>slot[k]===recomputed[k]),'byIdentity 与逐日格证据不一致：'+sub.identity);
    }
    if(problems.length)return unknown(problems.join('；'));
    const denominator=registry.commonDenominator;
    return box('策略注册清单与子策略证据 · 只读回执',
      '按 strategies 上五键投影原件逐字段只读展示注册清单、逐身份覆盖与证据计数；不列收益排名，不产出晋级、交易或通知结论。',
      facts([['结果模式',report.mode],['注册清单 kind',registry.kind],
        ['原条件（9 项）',arr(registry.originalConditions).join('、')],['注册清单范围',registry.registryScope],
        ['注册清单完整性',registry.completeness+'（待 C/QS 裁定，未裁定）'],
        ['共同分母依据',denominator.basis],['基准状态',denominator.benchmarkStatus],['排名状态',denominator.rankingStatus],
        ['交易资格（canTrade）',val(registry.canTrade)]]),
      facts([['声明叶 / 接入 / 引擎接入 / 未接入',
          registry.declaredLeafCount+' / '+registry.wiredLeafCount+' / '+registry.engineWiredLeafCount+' / '+registry.notWiredLeafCount],
        ['重复身份（duplicateIdentities）',registry.duplicateIdentities.length],
        ['未注册行（unregisteredRows）',coverage.unregisteredRows],
        ['子策略证据指纹',fingerprint],['逐日格 / 逐身份行',val(cellCount)+' / '+val(rowCount)]]),
      detail('逐身份覆盖明细 · 按 identity',
        dataTable([['身份',sub=>sub.identity],['名称',sub=>sub.name],['已判定',sub=>byIdentity[sub.identity].evaluated],
          ['未知',sub=>byIdentity[sub.identity].unknown],['通过',sub=>byIdentity[sub.identity].pass],
          ['未通过',sub=>byIdentity[sub.identity].fail]],subs)),
      detail('声明叶接入明细 · 按 declaredKey（最多 '+maxRows+' 叶）',
        dataTable([['叶标识',entry=>entry.declaredKey],['来源标识',entry=>entry.sourceId??'未知'],
          ['身份基准',entry=>entry.identityBasis],['接入状态',entry=>entry.supportStatus]],entries.slice(0,maxRows)),
        n('p','not-wired 逐叶保持未知，不补零、不改写为已判定；接入状态仅是源码可枚举性，不是验收或策略编号。','fy-note')),
      ...arr(registry.pendingRatification).map(x=>n('p',x,'fy-note')),
      n('p','逐身份 unknown 为未判定，不写成 0 或通过/未通过；逐格状态不构成收益排名或公平可比裁定。','fy-note'),
      fixed());
  }
  if(r.mode==='integrated-research')el.append(strategyRegistryEvidenceReadout(r));
  if(r.strategyComparison){
    el.append(renderStrategyComparison(r.strategyComparison));
    if(r.strategyComparison.scopeReview?.mode==='native-backtest-scope-review')
      el.append(renderBacktestScopeReview(r.strategyComparison.scopeReview));
  }
  if(r.holdingPeriodComparison)el.append(renderHoldingPeriodComparison(r.holdingPeriodComparison));
  if(includeRules&&r.research36)el.append(box('36项规则观察','沿用本次证据的原规则结果，未补齐的条件仍保持未知。',renderReport({result:r.research36},ctx,false)));
  const used=new Set(['synthesis','ranked','items','stocks','stock','systems','evaluations','releaseGate','patternPools','metrics','strategyComparison','holdingPeriodComparison','patternReadout']);
  if(includeRules&&r.research36)used.add('research36');
  if(observations.length)used.add('observations');
  const summary=Object.fromEntries(Object.entries(r).filter(([key])=>!used.has(key)));
  el.append(professionalDetail('完整证据与检验链',evidenceTree(summary)));
  if(includeRules)el.append(toolbar(btn('导出本次证据',()=>download('fayo-research-evidence.json',r))));
  return el;
}
/* WB-112: strictly allowlisted, independently testable pure projection of the
   existing finalEvaluation80.ledgerDiffReadout receipt. No DOM, request, timer,
   control or derived verdict: it only re-shapes the archived original, and
   reproduces the producer's LEGAL_KEYS / UNKNOWN_KEYS shapes item by item. */
const LEDGER_DIFF_ANNOTATION='差集一致仅为只读描述性回执，不等于正式验收通过或台账可改；不自动修改 accepted、不构成交易或通知依据';
const LEDGER_DIFF_SCOPE='dtl-80-ledger-remaining-diff-readonly';
const LEDGER_DIFF_LEGAL_KEYS=['schemaVersion','kind','totalConditions','unacceptedConditions','remainingRows',
  'missingFromRemaining','extraInRemaining','issues','consistent','autoModified','canTrade',
  'readOnly','status','scope','limitations'];
const LEDGER_DIFF_UNKNOWN_KEYS=['schemaVersion','kind','status','reason','readOnly','autoModified',
  'canTrade','acceptanceRegistered','scope','limitations'];
function projectLedgerDiffReadout(report){
  const problems=[],gate=(ok,reason)=>{if(!ok)problems.push(reason);};
  const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
  const hex64=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
  const text=x=>typeof x==='string'&&x.length>0&&x.length<=400;
  const count=x=>Number.isSafeInteger(x)&&x>=0;
  const idArray=x=>Array.isArray(x)&&x.every(v=>typeof v==='string'&&v.trim().length>0)&&new Set(x).size===x.length;
  const issueCode=/^(?:ledger-items-missing-or-empty|ledger-item-\d+-conditions-missing-or-empty|ledger-condition-malformed:\S+|ledger-condition-duplicate-id:\S+|ledger-conditions-empty|remaining-rows-missing|remaining-row-malformed|remaining-row-duplicate-id:\S+|ledger-file-unreadable:[A-Za-z0-9_.-]+)$/;
  const e=report?.finalEvaluation80,d=e?.ledgerDiffReadout;
  gate(report?.mode==='integrated-research','结果 mode 非 integrated-research');
  gate(object(e),'缺少 finalEvaluation80 回执');
  gate(e?.mode==='dtl-final-evaluation-80dej','最终评价 mode 不符');
  gate(e?.schemaVersion===1,'最终评价 schemaVersion 不符');
  gate(hex64(e?.dataFingerprint),'最终评价 dataFingerprint 不是 64 位十六进制指纹');
  gate(e?.canTrade===false,'最终评价 canTrade 不为 false');
  gate(e?.autoPromotion===false,'最终评价 autoPromotion 不为 false');
  gate(e?.contributionVerified===false,'最终评价 contributionVerified 不为 false');
  gate(object(d),'缺少 ledgerDiffReadout 回执');
  if(!object(d))return {gate:'unknown',reason:problems.join('；')};
  const keys=Object.keys(d);
  const shape=keys.length===LEDGER_DIFF_LEGAL_KEYS.length&&LEDGER_DIFF_LEGAL_KEYS.every(k=>keys.includes(k));
  const unknownShape=keys.length===LEDGER_DIFF_UNKNOWN_KEYS.length&&LEDGER_DIFF_UNKNOWN_KEYS.every(k=>keys.includes(k));
  const fixedLimitations=Array.isArray(d.limitations)&&d.limitations.length===1&&d.limitations[0]===LEDGER_DIFF_ANNOTATION;
  if(!shape&&!unknownShape)gate(false,'ledgerDiffReadout 键白名单不符');
  if(shape){
    gate(d.schemaVersion===1,'回执 schemaVersion 不符');
    gate(d.kind==='dtl-remaining-ledger-diff','回执 kind 不符');
    for(const k of ['totalConditions','unacceptedConditions','remainingRows'])
      gate(count(d[k]),k+' 非负安全整数不符');
    gate(idArray(d.missingFromRemaining),'missingFromRemaining 数组形状不符');
    gate(idArray(d.extraInRemaining),'extraInRemaining 数组形状不符');
    const issues=Array.isArray(d.issues)?d.issues:[];
    gate(Array.isArray(d.issues)&&d.issues.every(x=>typeof x==='string'&&issueCode.test(x)),'issues 数组形状不符');
    gate(typeof d.consistent==='boolean','consistent 非布尔');
    const missing=Array.isArray(d.missingFromRemaining)?d.missingFromRemaining:[];
    const extra=Array.isArray(d.extraInRemaining)?d.extraInRemaining:[];
    gate(d.consistent===(issues.length===0&&missing.length===0&&extra.length===0),'consistent 与逐项证据矛盾');
    if(d.consistent===true)gate(d.totalConditions!==0&&d.remainingRows!==0,'空输入却声称差集一致');
    gate(d.autoModified===false,'autoModified 不为 false');
    gate(d.canTrade===false,'canTrade 不为 false');
    gate(d.readOnly===true,'readOnly 不为 true');
    gate(['consistent-descriptive','unknown'].includes(d.status),'status 非原枚举');
    gate(d.status===(d.consistent?'consistent-descriptive':'unknown'),'status 与 consistent 不符');
    gate(d.scope===LEDGER_DIFF_SCOPE,'scope 不符');
    gate(fixedLimitations,'固定 limitations 标注不符');
    if(problems.length)return {gate:'unknown',reason:problems.join('；')};
    return {gate:'legal',readout:Object.fromEntries(LEDGER_DIFF_LEGAL_KEYS.map(k=>[k,Array.isArray(d[k])?[...d[k]]:d[k]]))};
  }
  if(unknownShape){
    gate(d.schemaVersion===1,'unknown 回执 schemaVersion 不符');
    gate(d.kind==='dtl-remaining-ledger-diff-readout','unknown 回执 kind 不符');
    gate(d.status==='unknown','unknown 回执 status 不符');
    gate(text(d.reason),'unknown 回执可核原因不符');
    gate(d.readOnly===true,'unknown 回执 readOnly 不为 true');
    gate(d.autoModified===false,'unknown 回执 autoModified 不为 false');
    gate(d.canTrade===false,'unknown 回执 canTrade 不为 false');
    gate(d.acceptanceRegistered===false,'unknown 回执 acceptanceRegistered 不为 false');
    gate(d.scope===LEDGER_DIFF_SCOPE,'unknown 回执 scope 不符');
    gate(fixedLimitations,'unknown 回执固定 limitations 标注不符');
    if(problems.length)return {gate:'unknown',reason:problems.join('；')};
    return {gate:'unknown',reason:d.reason};
  }
  return {gate:'unknown',reason:problems.join('；')};
}
function workbench(ctx,title,description,inputs=[]){
  const status=n('output','可查看已归档数据或运行本项研究。','fy-note');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const actions=toolbar(),output=n('div',undefined,'fy-stack fy-signal-research-output'),scope=n('p','尚未取得本工作台结果','fy-signal-result-scope'),body=box(title,description,append(n('div',undefined,'fy-grid'),...inputs),actions,status,scope,output);
  body.classList.add('fy-signal-research-bench');
  function setScope(state,label){scope.setAttribute('data-research-state',state);scope.textContent=label;}
  setScope('idle','尚未取得本工作台结果');
  let revision=0,edited=false,hasArchivePreview=false,displayedAction=null,explicitPending=0,independentInput=false;
  const current=turn=>!ctx.signal?.aborted&&turn===revision;
  let query=null,stopQuery=null,manualScope=null;
  function stopWaiting(){
    if(!query)return;
    query.controller.abort();query.button.disabled=ctx.signal?.aborted||ctx.canEdit===false;
    query=null;stopQuery.disabled=true;
  }
  function invalidate(){stopWaiting();revision++;edited=true;manualScope=null;independentInput=false;output.replaceChildren();displayedAction=null;status.textContent='已保留自定义输入，原结果已失效，请重新运行本次研究。';setScope('invalid','输入变化 · 原结果已清除');}
  body.addEventListener('input',event=>{if(!output.contains(event.target)&&event.target.matches('input,select,textarea'))invalidate();});
  body.addEventListener('change',event=>{if(!output.contains(event.target)&&event.target.matches('input,select,textarea'))invalidate();});
  ctx.signal?.addEventListener('abort',()=>{stopWaiting();revision++;output.replaceChildren();setScope('invalid','工作区已关闭 · 原结果已清除');},{once:true});
  function action(label,handler,options={}){
    if(options.archive)hasArchivePreview=true;
    let fingerprint='',previewPending=false,buttonTurn=0;
    async function run(read,explicit){
      if(!explicit&&previewPending)return;
      if(!explicit)previewPending=true;
      if(explicit){
        stopWaiting();
        if(options.freezeAuto||hasArchivePreview)edited=true;
        independentInput=options.isIndependentInput?.()===true;
        manualScope=!independentInput&&options.scopeKey?{read:options.scopeKey,key:options.scopeKey()}:null;
      }
      if(options.clearOnRead)output.replaceChildren();
      const turn=++revision,controller=explicit&&options.query?new AbortController():null;
      if(explicit){explicitPending++;buttonTurn=turn;button.disabled=true;}
      if(controller){query={turn,controller,button};stopQuery.disabled=false;}
      if(!output.firstChild)status.textContent='研究数据加载中…';
      setScope('loading',output.firstChild?'读取中 · 下方保留此前结果，不是本次回执':'读取中 · 尚未取得本次结果');
      try{const data=await read({current:()=>current(turn),signal:controller?.signal??ctx.signal});if(!current(turn))return;const next=JSON.stringify(data);
        if(displayedAction!==button||!(options.auto||options.archive)||next!==fingerprint||!output.firstChild){output.replaceChildren(options.render?options.render(data):renderReport(data,ctx));fingerprint=next;displayedAction=button;}
        const issue=options.resultIssue?.(data);
        if(issue){setScope('insufficient','本次证据待补');status.textContent=issue;return;}
        const result=data?.result??data,rows=Array.isArray(result)?result:result?.items??result?.ranked??result?.rows;
        const rules=result?.research36??result;
        if(rules?.catalogVersion&&arr(rules.evaluations).length&&rules.evaluations.every(r=>['disabled','insufficient_data'].includes(r.status))){
          setScope('insufficient','无可判定规则 · 请查看各项证据');status.textContent='规则已停用或缺少有效证据，不能判断是否命中。';return;
        }
        if(Array.isArray(result?.rejected)&&result.rejected.length&&Array.isArray(result.accepted)&&result.verifiedLive===false){
          setScope('insufficient','历史更新有缺项，请逐股核对');status.textContent='未更新 '+result.rejected.length+' 只。';return;
        }
        if(result?.catalogue&&(result.catalogue.complete===false||!arr(result.catalogue.records??result.catalogue).length||result.status==='unknown')){
          setScope('insufficient','目录取证不足 · 无法确认当前板块范围');
          status.textContent='未核实行业及概念目录，不能据此认定没有板块。请查看来源和采集异常。';return;
        }
        if(data?.missingFlows?.length){
          setScope('insufficient','公开上下文仅部分可用 · 缺项不能视为零');
          status.textContent=data.missingFlows.join('、')+'缺少当日资金证据，请核对实际日期和原始来源。';return;
        }
        if(result?.status==='unavailable'){
          setScope('insufficient','本次数据不可用 · 未取得可核验结果');
          status.textContent='请核对来源、采集时点和下方缺项后重试。';return;
        }
        if(data?.notRun===true){
          setScope('insufficient','连续可回放记录不足，未执行本次实验');
          status.textContent='未取得当时已知的连续历史，未运行。';return;
        }
        const emptyResult=result==null||result?.status==='empty'||Array.isArray(rows)&&!rows.length;
        const phase=researchDisplayPhase({archive:!!options.archive,explicit,missing:data?.archiveMissing===true,empty:emptyResult,archiveHash:typeof result?.archiveHash==='string'&&!!result.archiveHash});
        setScope(phase.state,phase.label);
        status.textContent=data?.archiveMissing?result.status:emptyResult?'已读取，本期没有符合条件的记录。':options.message||'已读取研究结果';}
      catch(error){if(current(turn)){
        if(!explicit||error?.status===401||error?.status===403)output.replaceChildren();
        const refusal=[422,503].includes(error?.status)?options.renderRefusal?.(error.body):null;
        if(refusal)output.replaceChildren(refusal);
        status.textContent=error?.name==='AbortError'?'请求已停止。':(error?.message||'请求未完成。');
        setScope('error',refusal?'本次未完成 · 下方为本次拒绝回执':output.firstChild?'本次未完成 · 下方仅保留此前结果':'本次未完成 · 无可展示的本次结果');
      }}
      finally{
        if(query?.turn===turn){query=null;stopQuery.disabled=true;}
        if(!explicit)previewPending=false;
        else{explicitPending--;if(buttonTurn===turn&&!ctx.signal?.aborted)button.disabled=false;}
        if(current(turn))options.onSettled?.();
      }
    }
    const button=btn(label,()=>run(handler,true),options.kind||'secondary');
    if(options.editor!==false&&!['dev','developer','editor','edit','admin'].includes(ctx.role)){button.disabled=true;button.title='需要研究编辑权限，请从账户入口验证身份';}
    actions.append(button);
    if(options.query&&!stopQuery){
      stopQuery=btn('停止等待本次查询',()=>{
        if(!query)return;
        stopWaiting();revision++;output.replaceChildren();displayedAction=null;
        status.textContent='已停止等待查询。后台计算状态未确认。';
        setScope('invalid','已停止等待 · 本次结果未显示');
      },'quiet');
      stopQuery.disabled=true;actions.append(stopQuery);
    }
    if(options.archive||options.auto)onResearchRead(ctx,meta=>{
      if(!meta.initial&&!body.isConnected)return false;
      if(explicitPending)return false;
      if(edited||button.disabled||body.matches(':focus-within')||output.querySelector('details[open]'))return;
      const read=options.archive?async()=>projectCardArchive(await readCardArchive(ctx,ctx.stock),options.archive):handler;
      return run(read,false);
    },meta=>{
      const preserveManual=(meta?.receiptOnlyResearchChange===true||Array.isArray(meta?.domains)&&!meta.domains.includes('evidence'))&&(edited||explicitPending);
      // This opt-in is for a workbench with its own immutable file input.
      // File changes and identity/route cancellation still invalidate the result.
      if(manualScope){
        // An editor can query a provider without a local archive (undefined).
        // A receipt-only update is unrelated. A denied scope (null) is never stable.
        if((manualScope.key || (manualScope.key===undefined && preserveManual)) &&
           manualScope.key===manualScope.read())return;
        manualScope=null;
      }else if(preserveManual||independentInput)return;
      stopWaiting();revision++;
      if(edited||explicitPending){output.replaceChildren();displayedAction=null;status.textContent='证据或权威状态已变化，原结果已失效，请重新核验。';setScope('invalid','证据变化 · 原结果已清除');}
    });
    return button;
  }
  return {body,output,status,actions,action,invalidate,current};
}
function importEvidence(label='选择历史证据 JSON',max=7*1024*1024){
  const file=input('file','',{accept:'.json,application/json'}),text=n('textarea');text.rows=7;text.placeholder='可粘贴完整的历史证据 JSON，保留来源和原始时间。';
  const notes=n('p','尚未导入证据。','fy-muted');
  file.addEventListener('change',()=>{notes.textContent=file.files?.[0]?file.files[0].name+' · '+Math.round(file.files[0].size/1024)+' KiB':'尚未导入证据。';});
  const element=detail('补充自己的历史资料（可选）',field(label,file),notes,detail('或粘贴完整证据',text));
  async function read(){const selected=file.files?.[0];if(selected&&selected.size>max)throw Error('证据文件超过 '+Math.round(max/1024)+' KiB，请缩小范围。');const raw=selected?await selected.text():text.value;if(!raw.trim())throw Error('请先导入实际历史证据；系统不会生成示例数据代替真实输入。');const data=JSON.parse(raw);if(!data||typeof data!=='object'||Array.isArray(data))throw Error('证据必须为 JSON 对象。');return data;}
  return {element,read,file,text,chosen:()=>!!(file.files?.length||text.value.trim())};
}
function symbolInput(ctx){return input('text',researchCode(ctx),{inputmode:'numeric',maxlength:'6',pattern:'[0-9]{6}',placeholder:'六位证券代码'});}
function symbolValue(el,optional=false){const value=el.value.trim();if(optional&&!value)return '';if(!/^\d{6}$/.test(value))throw Error('请输入六位证券代码。');return value;}
function request(ctx,path,body,signal=ctx.signal){return ctx.api(path,body===undefined?{signal}:{method:'POST',body,signal});}

function publishedScope(state){
 const a=state?.marketAcquisition,d=state?.dashboard,l=a?.listings;
 if(!state?.marketClock?.trading||state.closeSession||!l||a.captureSession?.status!=='continuous'||
    !/^[a-f0-9]{64}$/.test(a.rosterSha256)||!a.snapshotVersion||!Number.isSafeInteger(a.publishedAt)||
    d?.snapshotVersion!==a.snapshotVersion||d.observedAt!==a.stockSnapshotAt)return null;
 const {snapshotVersion,rosterSha256,publishedAt}=a;
 return {key:[snapshotVersion,rosterSha256,publishedAt].join('/'),marketReceipt:{snapshotVersion,rosterSha256,publishedAt},l};
}
async function automaticMarket(ctx,signal){
 if(ctx.state?.marketClock?.trading){
  const live=publishedScope(ctx.state);
  if(!live)throw Error('等待本时段行情批次与名册对齐');
  const {marketReceipt,l}=live;
  const data=await request(ctx,'/api/research/observed-regime',{marketReceipt},signal);
  const b=data.analysis?.breadth;
  if(publishedScope(ctx.state)?.key!==live.key||Object.keys(marketReceipt).some(k=>marketReceipt[k]!==data.marketReceipt?.[k])||
     [data.verifiedLive,data.canTrade,data.canNotify,data.canTrain,data.analysis?.usable].some(x=>x!==false)||
     !b||b.universeSize!==l.expected||b.date!==l.day||data.matched+data.missing!==l.expected||
     b.observed>data.matched||data.asOf<marketReceipt.publishedAt)throw Error('盘中观测已变化，请刷新后再核对');
  return data;
 }
 const scope=researchBreadthScope(ctx.state);
 if(scope){
  const closeReceipt=Object.fromEntries(['day','quoteAt','knownAt','total','observed','adv','dec','flat'].map(k=>[k,scope.close[k]]));
  const data=await request(ctx,'/api/research/observed-regime',{closeReceipt},signal);
  const b=data.analysis?.breadth;
  if(researchBreadthScope(ctx.state)?.key!==scope.key||data.historicalOnly!==true||data.verifiedLive!==false||
    data.analysis?.usable!==false||b?.decisionUsable!==false||b.date!==closeReceipt.day||
    Object.keys(closeReceipt).some(k=>data.closeReceipt?.[k]!==closeReceipt[k])||
    b.universeSize!==closeReceipt.total||b.observed!==closeReceipt.observed||b.up!==closeReceipt.adv||
    b.down!==closeReceipt.dec||b.flat!==closeReceipt.flat)throw Error('收盘观测已变化，请刷新后再核对');
  return data;
 }
 const recovery=ctx.state?.marketRecovery,day=recovery?.referenceDay,points=recovery?.metrics||{};
 const values=[['adv','上涨家数','家'],['dec','下跌家数','家'],['upLimit','涨停','家'],['downLimit','跌停','家'],['breakRate','炸板率','%']];
 const observations=values.flatMap(([key,name,unit])=>day&&points[key]?.date===day&&Number.isFinite(points[key].value)?[{name,value:points[key].value,unit}]:[]);
 if(observations.length)return {result:{tradeDate:day,source:'V6 收盘盘面',observations}};
 return request(ctx,'/api/research/live-market',{},signal);
}
function desk(ctx){
  const root=n('div',undefined,'fy-stack');
  const flow=n('div',undefined,'fy-grid lab-flow');
  for(const [index,title,note,sub]of [['01','采集','保留来源和原始时点','sources'],['02','研判','独立对照四套规则','strategies'],['03','封存','保留研究版本与依据','records'],['04','验证','用未来目标日复访','learning']])flow.append(box(index+' / '+title,note,btn('进入工作台',()=>ctx.navigate('lab',sub))));
  root.append(flow);
  const coverage=input('number','',{min:'1',max:'100',step:'1',placeholder:'使用服务端默认值'}),scores=importEvidence('可选：独立市场评分证据',1024*1024);
  const w=workbench(ctx,'从市场到候选，一次串联','读取现有候选池，保留原排名；按行情、策略、风险与历史检验展开证据。',[field('最小覆盖率 %',coverage),detail('独立评分输入',scores.element)]);
  async function decisionPayload(){
    const payload=scores.chosen()?await scores.read():{};
    // An unrelated file must not silently become an empty live-market request.
    if(scores.chosen()&&(!Object.keys(payload).length||
       Object.keys(payload).some(key=>!['scores','scoreSource','scoreDate','minCoverage'].includes(key))))
      throw Error('评分资料仅接受 scores、scoreSource、scoreDate 和 minCoverage，未请求行情。');
    if(coverage.value!=='')payload.minCoverage=Number(coverage.value)/100;
    return payload;
  }
  function marketRead(path,status,source){
    return async({signal,current})=>{
      const initial=researchBreadthScope(ctx.state)?.key;
      const payload=path==='/api/research/eastmoney-breadth'?{}:await decisionPayload();
      if(!current())throw Error('输入已变化，请重新运行。');
      try{return await request(ctx,path,payload,signal);}
      catch(error){
        const meta=researchBreadthScope(ctx.state);
        if(error?.body?.sourceFailed!==source||error.status!==status||error.body.ok!==false||
           !ctx.canEdit||!initial||meta?.key!==initial)throw error;
        return {archiveFallback:true,issue:error.message,close:meta.close,snapshotId:meta.snapshotId};
      }
    };
  }
  const marketOptions={clearOnRead:true,scopeKey:()=>ctx.canEdit?researchBreadthScope(ctx.state)?.key:null,
    resultIssue:r=>r.archiveFallback?r.issue:null,render:r=>{
    if(!r.archiveFallback)return renderReport(r,ctx);
    const b=r.close;
    return append(n('div',undefined,'fy-stack'),n('h4','历史收盘宽度 · '+b.day),
      n('p','仅供历史核对，未取得本次东方财富快照，不参与盘中判断。','fy-note'),
      facts([['来源',b.source],['范围',b.scope],['名册',b.total],['有量样本',b.observed],['名册未覆盖',b.total-b.observed],
        ['上涨',b.adv],['平盘',b.flat],['下跌',b.dec],['行情时间',clock(b.quoteAt)],
        ['证据可知时间',clock(b.knownAt)],['收盘批次',r.snapshotId??'尚无策略扫描批次']]));
  }};
  w.action('运行决策链',marketRead('/api/research/decision-pipeline',503,'eastmoney-market-snapshot'),{...marketOptions,kind:'primary',archive:'decision'});
  w.action('只看公开市场交集',marketRead('/api/research/live-market',200,'eastmoney-market-snapshot'),marketOptions);
  w.action('读取市场宽度',marketRead('/api/research/eastmoney-breadth',200,'eastmoney-breadth'),marketOptions);
  root.append(w.body);
  const observed=importEvidence('市场观测证据',1024*1024);
  const o=workbench(ctx,'观测市场环境','自动读取盘面宽度，核对交易日、覆盖范围及来源。',[observed.element]);
  o.action('验证市场观测',async({signal})=>observed.chosen()?request(ctx,'/api/research/observed-regime',await observed.read(),signal):automaticMarket(ctx,signal),{
    archive:'market',clearOnRead:true,isIndependentInput:()=>observed.chosen(),
    scopeKey:()=>observed.chosen()?null:publishedScope(ctx.state)?.key??researchBreadthScope(ctx.state)?.key??null,
    resultIssue:data=>data.analysis?.usable===false?data.analysis.reason:null,
    render:data=>{
      const report=renderReport(data,ctx);
      if(data.marketReceipt){
        const b=data.analysis.breadth;
        report.prepend(n('p',clock(data.asOf)+' · 盘中批次 '+clock(data.marketReceipt.publishedAt)+' · 名册 '+b.universeSize+
          ' 家 · 收到 '+data.matched+' 家 · 缺失 '+data.missing+' 家 · 当时 15 秒内有效观测 '+b.observed+
          ' 家 · 决策合格 '+b.qualifiedObserved+' 家 · '+(data.providers.join('、')||'无有效来源')+' · 仅供研究','fy-note'));
      }
      const history=data.analysis?.identities;
      if(data.analysis?.historicalOnly===true&&history){
        const query=input('search','',{'aria-label':'查找历史证券',placeholder:'证券代码、主档名或行业'});
        const list=n('div',undefined,'fy-stack');
        const boards={'sh-main':'沪市主板','sz-main':'深市主板',star:'科创板',chinext:'创业板',bse:'北交所'};
        function filter(){
          const key=query.value.trim();
          const hits=history.rows.filter(r=>[r.securityId,r.masterName,r.industry].some(x=>x?.includes(key)));
          list.replaceChildren(n('p','匹配 '+hits.length+' 条，最多显示 30 条 · 身份隔离 '+history.excluded+' 条'),
            ...hits.slice(0,30).map(r=>n('p',r.securityId+' · '+r.masterName+(r.sameName?'（同名，按代码区分）':'')+
              ' · '+boards[r.board]+' · '+(r.industry||'当日行业未核实'))));
        }
        query.addEventListener('input',filter);filter();
        report.prepend(detail('历史证券与行业归属',n('p',history.date+' · '+history.source),
          n('p','仅核对导入样本。主档名不代表当日简称。行业只取同日记录，不参与评分。','fy-note'),query,list));
      }
      if(data.historicalOnly&&data.closeReceipt)report.prepend(n('p','腾讯收盘行情 · 行情时间 '+clock(data.closeReceipt.quoteAt)+' · 证据可知时间 '+clock(data.closeReceipt.knownAt),'fy-note'));
      return report;
    }
  });root.append(o.body);
  return root;
}
// A requested close is a separate observation. Never show a catalog, the
// previous ticker or an automatic research run as its evidence.
function validateRuleClose(data,symbol,date,scope='market-close'){
  const bse=scope==='bse-turnover',turnover=bse||scope==='szse-turnover';
  const r=data?.result,e=r?.evidence,rows=r?.evaluations;
  const v=e?.dailyVolume;
  function validVolume(){
    const days=v.observations;
    if(v.code!==symbol||v.tradeDate!==date||v.source!==e.source||v.unit!=='shares'||v.quoteRecordId!==r.quoteRecordId||
       v.formula!=='fayo.volume-ratio.prior5.v1'||!/^volume-prior5:[a-f0-9]{64}$/.test(v.evidenceId)||
       !Number.isSafeInteger(v.historyReceivedAt)||v.historyReceivedAt!==e.historyReceivedAt||
       v.historyReceivedAt<Date.parse(date+'T15:10:00+08:00')||v.historyReceivedAt>e.availableAt||
       !Array.isArray(days)||days.length!==6||days[5]?.date!==date||
       days.some((o,i)=>!/^\d{4}-\d{2}-\d{2}$/.test(o?.date)||!Number.isFinite(Date.parse(o.date))||
         new Date(o.date).toISOString().slice(0,10)!==o.date||i>0&&o.date<=days[i-1].date||
         !Number.isSafeInteger(o.volumeShares)||o.volumeShares<=0))return false;
    const total=days.slice(0,5).reduce((sum,o)=>sum+o.volumeShares,0);
    return Number.isSafeInteger(total)&&v.value===+(days[5].volumeShares/(total/5)).toFixed(4);
  }
  function validPublication(){
    const window=e?.publication,age=e?.publishedAt-e?.observedAt;
    // Only the legacy exchange proof predates publication metadata.
    if(!window)return scope==='szse-turnover'&&window==null&&age>=0&&age<=15000;
    if(!Number.isSafeInteger(e.publishedAt)||e.publishedAt<e.receivedAt||e.publishedAt>e.availableAt||
       e.publishedAt>Date.parse(date+'T23:59:59.999+08:00')||e.observedAt<Date.parse(date+'T15:10:00+08:00')||
       !/^[a-f0-9]{64}$/.test(e.snapshotVersion)||
       window.scope!=='close-publication'||window.publishedAt!==e.publishedAt||
       window.retrospective!==true||window.canTrade!==false||window.canNotify!==false||window.canTrain!==false||
       window.maxAgeMs!==600000||window.ageMs!==age||age>window.maxAgeMs||
       window.instantAtPublication!==(age>15000?'stale':'recent-unverified'))return false;
    return turnover||e.source==='tencent'&&Number.isSafeInteger(e.historyReceivedAt)&&
      e.historyReceivedAt>=Date.parse(date+'T15:10:00+08:00')&&e.historyReceivedAt<=Date.parse(date+'T23:59:59.999+08:00')&&
      e.availableAt===Math.max(e.publishedAt,e.historyReceivedAt);
  }
  function validCapital(){
    const c=e?.capital,window=e?.publication;
    if(!c||v!=null||e.historyReceivedAt!=null||e.source!=='tencent'||
       !(bse?/^92\d{4}$/.test(symbol):/^[03]\d{5}$/.test(symbol))||
       c.code!==symbol||c.tradeDate!==date||c.source!==(bse?'bse':'szse')||
       c.scope!==(bse?'bse-listed-company':'szse-a-share-list')||bse&&!window||
       c.comparison!=='consistent'||e.turnoverStatus!=='consistent'||!Number.isFinite(e.turnoverPct)||e.turnoverPct<0||
       c.canTrade!==false||c.canNotify!==false||c.canTrain!==false||!(/^[a-f0-9]{64}$/.test(c.sourceHash))||
       !/^[a-f0-9]{64}$/.test(e.snapshotVersion)||![c.volumeShares,c.floatShares,c.receivedAt,e.publishedAt].every(n=>Number.isSafeInteger(n)&&n>0)||
       c.receivedAt<Date.parse(date+'T00:00:00+08:00')||c.receivedAt>e.publishedAt||e.publishedAt>Date.parse(date+'T23:59:59.999+08:00')||
       e.observedAt<Date.parse(date+'T15:10:00+08:00')||e.publishedAt<e.receivedAt||
       e.publishedAt!==e.availableAt||c.availableAt!==e.availableAt||r.asOf>Date.now())return false;
    const den=BigInt(c.floatShares);
    const hundredths=Number((BigInt(c.volumeShares)*10000n+den/2n)/den);
    return Number.isSafeInteger(hundredths)&&hundredths/100===c.recomputedTurnover&&Math.round(e.turnoverPct*100)===hundredths;
  }
  function checkMatches({op,threshold:t,value:x,pass}){
    if(op==='between')return Array.isArray(t)&&t.length===2&&t.every(Number.isFinite)&&t[0]<=t[1]&&pass===(x>=t[0]&&x<=t[1]);
    if(!Number.isFinite(t))return false;
    const results={gt:x>t,gte:x>=t,lt:x<t,lte:x<=t,eq:x===t};
    return Object.hasOwn(results,op)&&pass===results[op];
  }
  function mismatched(c){
    if(!c.missing){
      if(!checkMatches(c))return true;
      const expected={dailyReturnPct:(e.price/e.preClose-1)*100};
      if(e.turnoverStatus==='consistent'&&Number.isFinite(e.turnoverPct)&&e.turnoverPct>=0)expected.turnoverPct=e.turnoverPct;
      if(e.high>e.low)expected.closeLocation=(e.price-e.low)/(e.high-e.low);
      if(v)expected.volumeRatio=v.value;
      if(!Object.hasOwn(expected,c.field)||c.unit!==(['closeLocation','volumeRatio'].includes(c.field)?'ratio':'percent')||c.evidence?.unit!==c.unit||!Number.isFinite(c.value)||c.value!==expected[c.field])return true;
    }
    const ratio=c.field==='volumeRatio';
    // The six historical observations remain reviewable even when a
    // particular rule has already rejected them on its own age limit.
    if(ratio&&(v==null?!c.missing||!!c.evidence:!c.evidence||c.unit!=='ratio'||!c.missing&&c.value!==v.value))return true;
    return c.evidence&&(c.evidence.evidenceId!==(ratio?v?.evidenceId:e.evidenceId)||
      ['code','source','observedAt','availableAt','recordedAt'].some(k=>c.evidence[k]!==e[k]));
  }
  if(data?.ok!==true||!['market-close','szse-turnover','bse-turnover'].includes(scope)||r?.scope!==scope||
     !validPublication()||(turnover?!validCapital():e?.capital!=null)||r.retrospective!==true||r.researchOnly!==true||
     r.canTrade!==false||r.canTrain!==false||r.canNotify!==false||r.code!==symbol||r.tradeDate!==date||
     !r.catalogVersion||!r.quoteRecordId||e?.code!==symbol||e.observedThrough!==date||
     e.evidenceId!==r.quoteRecordId||e.priceBasis!=='unadjusted'||
     ![e.observedAt,e.receivedAt,e.availableAt,e.recordedAt,r.asOf].every(t=>Number.isSafeInteger(t)&&t>0)||
     e.observedAt<Date.parse(date+'T15:00:00+08:00')||e.observedAt>Date.parse(date+'T23:59:59.999+08:00')||
     e.observedAt>e.receivedAt||e.receivedAt>e.availableAt||e.availableAt>e.recordedAt||e.recordedAt>r.asOf||
     !e.source||![e.price,e.preClose,e.low,e.high].every(t=>Number.isFinite(t)&&t>0)||e.low>e.price||e.high<e.price||
     v!=null&&!validVolume()||!Array.isArray(rows)||rows.length!==36||new Set(rows.map(x=>x?.id)).size!==36||
     r.matched!==rows.filter(x=>x?.status==='research_candidate').length||
     rows.some(x=>!x?.id||x.canTrade!==false||x.productionEnabled!==false||
       !['insufficient_data','disabled','research_candidate','not_matched'].includes(x.status)||
       !Array.isArray(x.checks)||!x.checks.length||
       (x.status!=='disabled'&&x.checks.some(c=>c?.missing)!==(x.status==='insufficient_data'))||
       (['research_candidate','not_matched'].includes(x.status)&&
         x.checks.every(c=>c?.pass===true)!==(x.status==='research_candidate'))||
       x.checks.some(c=>!c?.field||
         mismatched(c)||
         (c.missing?c.pass!==null||c.value!==null:!c.evidence||typeof c.pass!=='boolean'))))
    throw Error('原始证据与所选证券、交易日或规则不一致，未展示本次结果。');
  return data;
}
function strategies(ctx){
  const root=n('div',undefined,'fy-stack fy-strategy-workbenches'),imported=importEvidence('四套策略的独立输入',256*1024);
  const code=symbolInput(ctx),readSelected=()=>readAutomatic(ctx,symbolValue(code,true)||undefined);
  function selection(x){
    const summary=automaticSummary(x);
    if(x.stock.observedAt)summary.note+=' · 采集 '+clock(x.stock.observedAt);
    if(x.stock.priceBasis==='unadjusted')summary.note+=' · 未复权';
    if(x.observationHash)summary.note+=' · 观测 '+x.observationHash.slice(0,16);
    return summary;
  }
  const four=workbench(ctx,'规则交叉检验','默认读取最近封存的依据。重新对照使用战法实验台的研究股票，导入时使用文件内标的。',[imported.element]);
  four.action('对照四套规则',async({signal,current})=>{
    if(imported.chosen()){
      const payload=await imported.read();
      if(!current())throw Error('输入已变化，请重新对照。');
      const receipt=await request(ctx,'/api/research/rule-comparison',payload,signal);
      const r=receipt.analysis;
      if(receipt.verifiedLive!==false||r?.mode!=='independent-research'||r.rankingModified!==false||
         !r.identity||[payload.symbol,payload.code].some(v=>v!=null&&v!==r.identity.symbol)||
         [payload.date,payload.tradeDate].some(v=>v!=null&&v!==r.identity.date))
        throw Error('对照回执与导入标的、交易日或独立研究范围不符。');
      return receipt;
    }
    const x=await readSelected();
    return {result:{...selection(x),systems:x.systems,asOf:x.asOf,synthesis:x.synthesis,inputHash:x.research36?.inputHash,configHash:x.research36?.configHash}};
  },{kind:'primary',archive:'systems',query:true,clearOnRead:true,isIndependentInput:()=>imported.chosen()});
  root.append(four.body);
  const file=importEvidence('可选：36 项规则证据',256*1024),catalog=n('div',undefined,'fy-grid');let config={};
  const closeDate=ctx.readOnlyPreview&&ctx.canEdit?input('date',String(ctx.state?.snapshotDay||'').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')):null;
  const inputs=[field('研究股票',code)];
  if(closeDate)inputs.push(field('收盘复核日期',closeDate));
  if(!ctx.readOnlyPreview)inputs.push(file.element);
  const study=workbench(ctx,'战法实验台',ctx.readOnlyPreview?
    '按原规则只读核对。需导入证据或自定义参数时，请在编辑工作区重新选择标的和资料。':
    '修改本次研究阈值与权重，保留生产参数。缺少证据的条件保持未知。',inputs);
  study.body.insertBefore(catalog,study.actions);
  // Offline the automatic refresh is paused. Keep the original local archive
  // available without starting a current capture or substituting live data.
  study.action('读取封存规则',async()=>{
    const symbol=symbolValue(code,true)||ctx.stock;
    return projectCardArchive(await readCardArchive(ctx,symbol),'rules36');
  },{clearOnRead:true});
  study.action('当前标的规则结果',async()=>{
    const x=await readSelected();
    if(!x.research36)throw Error(x.ruleObservationIssue?'原规则回执无法核对，未显示命中结论。':'此标的缺少本次规则运行结果。');
    return {result:{...x.research36,note:selection(x).note,symbol:x.symbol,provider:x.provider,
      tradeDate:x.tradeDate,patternReadout:x.patternReadout,synthesis:x.synthesis}};
  },{archive:'rules36',clearOnRead:true});
  if(closeDate)study.action('核对收盘规则',async()=>{
    const symbol=symbolValue(code),date=closeDate.value;
    if(!date)throw Error('请选择已收盘的交易日。');
    const data=await request(ctx,'/api/research/strategy36?'+new URLSearchParams({symbol,date,basis:'market-close'}));
    return validateRuleClose(data,symbol,date);
  },{clearOnRead:true,message:'已读取选定交易日的原规则复核。未采用自定义参数，不用于选股、训练或通知。'});
  if(closeDate)for(const [market,basis,prefix] of [['深市','szse-turnover',/^[03]/],['北交所','bse-turnover',/^92/]])
   study.action('核对'+market+'换手证据',async()=>{
    const symbol=symbolValue(code),date=closeDate.value;
    if(!prefix.test(symbol)||!date)throw Error('请选择'+market+' A 股和已收盘交易日。');
    const data=await request(ctx,'/api/research/strategy36?'+new URLSearchParams({symbol,date,basis,view:'exchange'}));
    return validateRuleClose(data,symbol,date,basis);
  },{clearOnRead:true,message:'按原规则核对'+market+'收盘快照与流通股本。只读研究，不写入股票池。'});
  study.action('载入规则目录',()=>request(ctx,'/api/research/strategy36'),{isIndependentInput:()=>true,render:data=>{
    catalog.replaceChildren();config={};
    for(const s of arr(data.catalog?.strategies)){
      const settings=config[s.id]={enabled:s.enabled===true,weight:1,thresholds:{}},enabled=input('checkbox'),weight=input('number','1',{min:'0',max:'100',step:'0.1'});enabled.checked=settings.enabled;
      enabled.addEventListener('change',()=>settings.enabled=enabled.checked);weight.addEventListener('input',()=>settings.weight=weight.value===''?null:Number(weight.value));
      const card=detail(s.name,toolbar(field('纳入研究',enabled),field('研究权重',weight)));
      for(const rule of arr(s.rules)){
        const group=n('div',undefined,'fy-toolbar');group.append(n('span',rule.field+' '+rule.op+' · '+val(rule.unit)));
        if(rule.type==='number'){
          const items=(Array.isArray(rule.value)?rule.value:[rule.value]).map(value=>input('number',value,{step:'any'}));
          for(const item of items){item.setAttribute('aria-label',s.name+' '+rule.field+' 阈值');item.addEventListener('input',()=>{const values=items.map(i=>i.value===''?null:Number(i.value));settings.thresholds[rule.field]=rule.op==='between'?values:values[0];});group.append(item);}
        }else group.append(n('span',val(rule.value)));card.append(group);
      }
      card.append(n('p','失效条件：'+val(s.invalidation),'fy-muted'));catalog.append(card);
    }
    if(ctx.readOnlyPreview)for(const control of catalog.querySelectorAll('input'))control.disabled=true;
    return n('p',ctx.readOnlyPreview?'已读取规则目录。此处仅供核对。':'规则目录已载入。修改仅用于这次实验。','fy-note');
  }});
  if(closeDate){
    // The preview stays GET-only. Do not transfer credentials, files,
    // selection, custom thresholds or a job across the permission boundary.
    const link=n('a','前往编辑工作区检验导入证据','btn ghost sm');
    link.href='/nova/index.html#/lab/strategies?focus=strategy36';
    link.referrerPolicy='no-referrer';
    study.actions.append(link);
  }
  if(!ctx.readOnlyPreview){
    if(ctx.canEdit&&globalThis.location?.hash==='#/lab/strategies?focus=strategy36'){
      file.element.open=true;
      requestAnimationFrame(()=>{
        if(!ctx.signal?.aborted&&study.body.isConnected)study.body.scrollIntoView({block:'start'});
      });
    }
    const captureStock=study.action('采集并检验所选股票',async({current})=>{
    const symbol=symbolValue(code,true)||(await readAutomatic(ctx)).symbol;
    if(!current())throw Error('标的已变化，未采集。');
    let response;
    try{
      response=await request(ctx,'/api/research/strategy36/observe',{symbol,config});
    }catch(error){
      if(!current()||error?.name==='AbortError'||error?.status>=400&&error.status<500)throw error;
      throw Error(symbol+' 采集回执未确认。请先在数据采集页核对原始历史和采集时间，避免重复采集。');
    }
    const result=response.result;
    if(response.requestedSymbol===symbol&&result?.status==='unavailable'&&result?.stock==null)
      throw Error(symbol+' 未取得可归档的日线，36 项规则未运行。');
    if(response.requestedSymbol!=null&&response.requestedSymbol!==symbol||
       result?.stock?.symbol!==symbol||result?.research36?.code!==symbol||result?.research36?.asOf!==result?.asOf||
       !validRuleReport(result.research36,{symbol,asOf:result.asOf,observationHash:result.observation?.observationHash}))
      throw Error('采集结果与规则的证券或时点不一致，未展示。');
    return response;
  },{clearOnRead:true});
  // The initial authority read can invalidate the card before a slow POST
  // completes. Do not queue writes or retry them on a later role change.
  if(ctx.onState&&ctx.state===null){
    captureStock.disabled=true;
    captureStock.title='首次账户状态核对中';
    ctx.onState(()=>{
      if(!ctx.signal?.aborted&&ctx.state&&ctx.canEdit&&captureStock.title==='首次账户状态核对中'){
        captureStock.disabled=false;captureStock.title='';
      }
    });
  }
  file.element.append(study.action('检验导入证据',async({current})=>{
    const selected=symbolValue(code,true),payload=await file.read();
    if(!current())throw Error('研究输入已变化，请重新检验。');
    const imported=payload.stock?.code;
    if(typeof imported!=='string'||!/^\d{6}$/.test(imported))throw Error('证据缺少六位证券代码。');
    if(selected&&selected!==imported)throw Error('证据属于 '+imported+'，与所选 '+selected+' 不一致，未执行。');
    if(Object.hasOwn(payload,'config')&&Object.keys(config).length)throw Error('文件配置与页面配置同时存在，请只保留一套研究参数。');
    const response=await request(ctx,'/api/research/strategy36',Object.hasOwn(payload,'config')?payload:{...payload,config});
    if(!validRuleReport(response.result,{symbol:imported,asOf:payload.asOf}))throw Error('回执证券、时点或规则依据不一致，未展示。');
    return response;
  },{clearOnRead:true}));
  }
  root.append(study.body);
  const factors=importEvidence('公开因子输入'),factor=workbench(ctx,'因子与研究代理','读取战法实验台的研究股票。导入计算时使用文件内标的。',[factors.element]);
  factor.action('读取代理状态',()=>request(ctx,'/api/research/agent-status'),agentStatusOptions(ctx));
  // Switching into this workspace only reads the existing server observation.
  // Explicit factor calculations, including imported evidence, remain available
  // on the original button and use the original bounded research endpoint.
  for(const event of ['input','change'])code.addEventListener(event,()=>{
    four.invalidate();
    factor.invalidate();
  });
  factor.action('读取当前因子依据',async()=>({result:selection(await readSelected())}),{archive:'factors',clearOnRead:true});
  factor.action('计算公开因子',async({signal,current})=>{
    const imported=factors.chosen(),x=imported?null:await readSelected();
    const payload=imported?await factors.read():{schemaVersion:1,asOf:x.tradeDate,observedAt:x.asOf,tradingDates:x.tradeDates,stocks:[x.stock]};
    const {schemaVersion,asOf,observedAt,tradingDates,stocks,...parentEvidence}=payload;
    const bytes=new TextEncoder().encode(JSON.stringify({schemaVersion,asOf,observedAt,tradingDates,stocks,...parentEvidence}));
    if(bytes.length>2*1024*1024)throw Error('研究数据超过2MiB');
    const digest=globalThis.crypto?.subtle?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
      b=>b.toString(16).padStart(2,'0')).join(''):null;
    if(!current())throw Error('输入已变化，请重新计算。');
    const response=await request(ctx,'/api/research/public-factors',payload,signal);
    const r=response.result;
    if(!response.ok||r?.mode!=='public-factor-research-batch'||r.canTrade!==false||r.autoPromotion!==false||r.productionWeightsChanged!==false||
       !/^[a-f0-9]{64}$/.test(r.batchSha256)||digest&&digest!==r.batchSha256||
       !Array.isArray(stocks)||!Array.isArray(r.observations)||r.observations.length!==stocks.length||
       !Array.isArray(r.catalog)||r.catalog.length!==4||new Set(r.catalog.map(entry=>entry.id)).size!==4||
       r.observations.some((row,i)=>row.symbol!==(stocks[i].symbol||stocks[i].code)||row.asOf!==(asOf??null)||
         row.observedAt!==(typeof observedAt==='string'?Date.parse(observedAt):observedAt??null)||
         row.canTrade!==false||row.verifiedLive!==false||row.factors?.length!==r.catalog.length||
         row.factors.some((f,j)=>f.id!==r.catalog[j].id||f.value!==row.values?.[f.id]||
           !(f.status==='available'?Number.isFinite(f.value):f.status==='unavailable'&&f.value===null&&f.reasons?.length))))
      throw Error('因子回执与本次证券、日期或输入不符，已停止展示。');
    const original=x?selection(x):{};
    if(x&&r.observations.some(row=>row.status!=='available')){
      if(x.stock.priceBasis==='unadjusted')original.note+='。需提供截至研究时点的复权价格、调整后成交量及其版本。';
      if(x.stock.bars.slice(-20).every(bar=>bar.amount==null))original.note+='近20根日线缺少实报成交额，不用收盘价乘成交量估算。';
    }
    // Bind the preflight to this explicit calculation. It is not proof of
    // inference or out-of-sample validation and cannot change factor values.
    let runtime=null;
    try{
      const state=await request(ctx,'/api/research/learning-runtime',undefined,signal);
      const check=projectLearningRuntime(state,clock),model=state.result.model;
      runtime={status:model.status,summary:check.evidence.slice(0,3),name:model.modelName};
    }catch(error){
      if(signal?.aborted||!current())throw error;
    }
    const missing=r.observations.flatMap(row=>row.factors.filter(f=>f.status==='unavailable')
      .map(f=>row.symbol+' · '+f.id));
    return {runtime,missing,result:{...original,...r,observations:[...arr(original.observations),...r.observations]}};
  },{clearOnRead:true,query:true,freezeAuto:true,isIndependentInput:()=>factors.chosen(),
    render:data=>{
      const {runtime,missing}=data;
      const summary=box('模型与因子核对','本次计算仅用于研究。',
        facts([['当前本地模型',runtime?.status==='disabled'?'未启用':runtime?.name||'未知'],
          ['样本外验证','未取得与本次输入和模型对应的验证报告'],
          ['缺失因子',missing.length?missing.join('、'):'本次计算无缺失'],
          ['未启用功能','本次禁止自动晋级和交易']]),
        ...(runtime?.summary??['运行预检回执不可用，当前模型状态未知。']).map(line=>n('p',line)));
      summary.dataset.factorScope='research';
      return append(n('div',undefined,'fy-stack'),summary,renderReport(data,ctx));
    },
    resultIssue:data=>!data.runtime?'运行预检不可用，因子结果独立展示。':data.result.observations.some(row=>row.factors&&row.status!=='available')?
      '因子证据不完整，请核对逐项缺失原因。':null});
  root.append(factor.body);
  if(ctx.canEdit&&!ctx.readOnlyPreview&&globalThis.location?.hash==='#/lab/strategies?focus=factors'){
    requestAnimationFrame(()=>{
      if(!ctx.signal?.aborted&&factor.body.isConnected)factor.body.scrollIntoView({block:'start'});
    });
  }
  root.append(adaptiveStudy(ctx));
  return root;
}
export function runMonitor(ctx,path,title){
  const output=n('output','正在核对任务状态','fy-note');
  output.setAttribute('role','status');
  let timer,turn=0,bound=null,stopping=null;
  output.dataset.researchRun=path;
  const labels={running:'运行中',stopping:'正在释放资源',failed:'运行失败',cancelled:'已取消',completed:'计算结束',timeout:'已超时'};
  const cancel=fyAction('取消本次计算',async()=>{
    const id=bound;
    if(!id||ctx.signal?.aborted||!confirm('停止当前会话的这次计算？已归档结果不会删除。'))return;
    clearTimeout(timer);turn++;bound=null;cancel.disabled=true;
    stopping=id;
    output.textContent='正在等待任务退出';
    try{
      const r=await request(ctx,path+'?job=cancel',{id});
      if(r?.ok!==true||r.cancelled!==true||r.id!==id)throw Error();
      if(!ctx.signal?.aborted)await read(id);
    }catch{
      if(!ctx.signal?.aborted)output.textContent='未能确认取消，请重新查询任务状态。';
      return;
    }finally{stopping=null;}
  });
  cancel.disabled=true;
  async function read(cancelledId=null){
    clearTimeout(timer);
    // The original POST also finishes when the worker exits. Its refresh must
    // not supersede the pending cancellation's readback.
    if(ctx.signal?.aborted||stopping&&stopping!==cancelledId)return;
    const current=++turn;
    bound=null;cancel.disabled=true;
    try{
      const data=await request(ctx,path+'?job=status');
      if(ctx.signal?.aborted||turn!==current)return;
      const r=data?.result?.run;
      if(data?.ok!==true)throw Error();
      if(typeof cancelledId==='string'&&(r?.id!==cancelledId||r.state!=='cancelled')){
        output.textContent='任务状态已变化，无法复核原任务的取消结果，请重新查询。';
        return;
      }
      if(r===null){output.textContent='当前会话没有可核对的在途或最近任务。';return;}
      const active=r?.state==='running'||r?.state==='stopping';
      if(!Object.hasOwn(labels,r?.state)||typeof r.id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(r.id)||
        !Number.isSafeInteger(r.startedAt)||r.startedAt<=0||r.startedAt>8e15||
        (active&&r.finishedAt!==null)||
        (!active&&(!Number.isSafeInteger(r.finishedAt)||r.finishedAt>8e15||r.finishedAt<r.startedAt)))throw Error();
      output.textContent=labels[r.state]+' · '+r.id.slice(0,8)+' · 开始 '+clock(r.startedAt)+
        (active?' · 后台未提供完成百分比':' · 结束 '+clock(r.finishedAt)+' · 耗时 '+number(r.finishedAt-r.startedAt)+' 毫秒');
      if(active)timer=setTimeout(read,1500);
      if(r.state==='running'&&!ctx.readOnlyPreview){bound=r.id;cancel.disabled=false;}
    }catch{if(!ctx.signal?.aborted&&turn===current)output.textContent='任务回执未确认，不能推断完成或取消。';}
  }
  ctx.signal?.addEventListener('abort',()=>{turn++;clearTimeout(timer);},{once:true});
  const node=box(title,'只显示本次服务启动后当前编辑会话可核对的最近任务。离开页面不会取消计算，计算结束不代表已归档。',output,
    toolbar(fyAction('查询任务状态',read),ctx.readOnlyPreview?n('span','只读联调不启动或取消任务'):cancel));
  queueMicrotask(read);
  return {node,read};
}

function experimentWorkspace(ctx){
  const code=symbolInput(ctx),result=n('div',undefined,'fy-stack');
  result.setAttribute('role','status');
  const studies=n('div',undefined,'fy-stack');
  let epoch=0,scope;
  const dispose=()=>{scope?.abort();studies.replaceChildren();};
  const mount=symbol=>{
    dispose();
    scope=new AbortController();
    const scoped={...ctx,signal:scope.signal,stock:symbol};
    studies.append(adaptiveStudy(scoped),backtest(scoped,true));
  };
  ctx.signal?.addEventListener('abort',()=>{epoch++;dispose();},{once:true});
  code.addEventListener('input',()=>{
    epoch++;dispose();result.replaceChildren(n('p','证券已更改，请核对新标的后再查看实验。'));
  });
  async function inspect(){
    const turn=++epoch;
    let symbol;
    try{symbol=symbolValue(code);}catch(e){result.textContent=e.message;return;}
    if(!studies.childElementCount)mount(symbol);
    const chart=n('p','核对前复权图表…'),archive=n('p','核对不复权研究档案…');
    result.replaceChildren(chart,archive);
    const current=()=>turn===epoch&&!ctx.signal?.aborted;
    await Promise.all([
      request(ctx,'/api/kline?code='+symbol+'&period=day&n=240').then(r=>{
        if(!current())return;
        if(r.code!==symbol||r.priceBasis!=='qfq'||r.period!=='day'||!r.rows?.length||r.rows.at(-1).date!==r.asOf||
           r.dataQuality?.priceBasis!=='qfq'||!r.dataQuality?.source||!r.dataQuality?.receivedAt)throw Error();
        chart.textContent=symbol+' · '+r.dataQuality.source+' · 前复权 '+r.rows.length+' 根 · 截至 '+r.asOf+' · 接收 '+clock(r.dataQuality.receivedAt)+
          '。图表记录不能代替当时已知的不复权研究证据。';
      }).catch(()=>{if(current())chart.textContent=symbol+' · 缺可核对的前复权日线。';}),
      readAutomatic(ctx,symbol).then(x=>{
        if(!current())return;
        const series=x.history?.stocks?.find(s=>s.symbol===symbol);
        archive.textContent=symbol+' · '+x.provider+' · 不复权截至 '+x.tradeDate+' · 核对 '+clock(x.asOf)+
          ' · 观察 '+x.stock.bars.length+' 根 · '+(series?.bars?.length?'通过首次可知时间检查 '+series.bars.length+' 根，尚未运行实验。':'没有满足首次可知时间要求的连续历史，未运行实验。');
      }).catch(()=>{if(current())archive.textContent=symbol+' · 未取得可核实的不复权研究档案，无法进行同口径回测。需补足原始日线、来源、首次可知时点与交易日历。';})
    ]);
  }
  mount(code.value);
  return append(n('div',undefined,'fy-stack'),box('实验输入核查','更换证券将清除本页实验输入，不取消已启动任务。',toolbar(field('实验证券',code),fyAction('核对实验输入',inspect)),result),studies);
}

function monitoredStudy(ctx,path,title,study){
  const monitor=runMonitor(ctx,path,title);
  const original=ctx.api;
  const scoped={...ctx,api:async(url,options)=>{
    if(url!==path||options?.method!=='POST')return original(url,options);
    if(ctx.readOnlyPreview)throw Error('只读联调不启动计算。');
    if(!confirm('确认启动'+title+'？仅执行研究，不触发交易或通知。'))throw Error('已取消启动');
    const check=setTimeout(monitor.read,350);
    try{return await original(url,options);}
    finally{clearTimeout(check);monitor.read();}
  }};
  return append(n('div',undefined,'fy-stack'),monitor.node,study(scoped));
}

function adaptiveStudy(ctx){
  return monitoredStudy(ctx,'/api/research/adaptive-market','自适应研究任务',adaptiveBench);
}
function adaptiveBench(ctx){
  const adaptive=importEvidence('带来源与可用时点的自适应证据',1800*1024),ad=workbench(ctx,'自适应研究','比较不同市场状态下的研究表现，缺失原生证据不补造。',[adaptive.element]);
  ad.action('读取最新归档',async()=>{
    const a=await request(ctx,'/api/research/adaptive-latest');
    if(a.status==='unconfigured')return {archiveMissing:true,result:{status:'自适应归档目录未配置，无法核验是否已有报告。'}};
    const r=a.result;
    if(a.status!=='verified'||r?.mode!=='adaptive-market-research'||r.canTrade!==false||r.verifiedLive!==false||
       r.brokerConnected!==false||a.asOf!==r.asOf||!Number.isSafeInteger(a.revision)||a.revision<1||
       !Number.isSafeInteger(a.ageDays)||a.ageDays<0||!Number.isSafeInteger(a.maxAgeDays)||a.maxAgeDays<1||
       a.stale!==(a.ageDays>a.maxAgeDays)||!(/^[a-f0-9]{64}$/).test(a.reportFingerprint)||
       !(/^[a-f0-9]{64}$/).test(r.datasetFingerprint)||!['configured','simulated','unknown'].includes(a.sourceStatus))
      throw Error('自适应归档证据不完整，无法确认报告。');
    return a;
  },{auto:true,clearOnRead:true,render:a=>{
    if(a.archiveMissing)return box('原归档核验',a.result.status);
    const report=renderReport(a,ctx),r=a.result;
    const indices=[['shanghai','上证'],['shenzhen','深证'],['chinext','创业板'],['a50','A50']].map(([key,label])=>{
      const model=r.indexModels?.[key],p=model?.latest?.upProbability;
      return [label+'上涨经验概率',model?.usable===true&&model.forecastReady===true&&finite(p)&&p>=0&&p<=1?
        number(p*100)+'%':model?.reason==='MISSING_INDEX_HISTORY'?'缺少指数历史':'证据不足'];
    });
    report.prepend(box('原归档核验',a.asOf+' · 版本 '+a.revision+' · '+(a.stale?'已过期，仅供历史查看':'在归档观察期限内')+
      ' · '+({configured:'来源已配置，未经供应商认证',simulated:'模拟研究，不能用于正式判断'}[a.sourceStatus]||'来源尚未确认'),
      facts([['归档来源',r.provider],['输入版本',r.inputVersion],['数据年龄 / 期限',a.ageDays+' / '+a.maxAgeDays+' 个自然日'],...indices]),
      n('code',a.reportFingerprint)));
    return report;
  }});
  ad.action('运行自适应研究',async()=>{if(adaptive.chosen())return request(ctx,'/api/research/adaptive-market',await adaptive.read());const x=await readAutomatic(ctx);return request(ctx,'/api/research/adaptive-market',{schemaVersion:1,source:'imported',version:'v6-observation-1',provider:x.provider,asOf:x.tradeDate,decisionAt:new Date(x.asOf).toISOString(),stocks:[{...x.stock,bars:x.stock.bars.map(b=>({...b,knownAt:new Date(b.knownAt).toISOString()}))}]});},{freezeAuto:true,isIndependentInput:()=>adaptive.chosen()});
  return ad.body;
}
function renderBacktestScopeReview(report){
  if(report.status==='unavailable')return box('回测样本与适用范围',report.reason);
  const labels={inSample:'样本内',outOfSample:'样本外',unassigned:'未划入内外样本',
    'index-up':'上证上涨日','index-down':'上证下跌日','index-flat':'上证持平日',unknown:'市场环境未知',
    fourteen:'十四条件',bazi:'八字战法',gpt:'GPT策略',python:'Python策略'};
  const percent=v=>finite(v)?number(v)+'%':'未计算';
  const roster=report.roster;
  const archive=roster.listedSample;
  const result=box('回测样本与适用范围',null,
    n('p',roster.note),
    facts([['输入交易日',roster.requestedDates],['名册缺失日',arr(roster.missingDates).length],['晚到记录',roster.lateKnownRows],
      ['无法解释的进入',roster.unexplainedEntryCount],['无法解释的退出',roster.unexplainedExitCount],
      ['收盘名册凭据',archive?archive.day+' · '+archive.source+' · 名册 '+archive.rosterCount+' 只 · 成功核价 '+archive.quotedCount+' 只':'无可核对的同日名册']]));
  if(arr(roster.knownDates).length)result.append(detail('查看逐日名册',
    dataTable([['交易日',r=>r.date],['覆盖',r=>r.rosterCount],['停牌',r=>r.suspended],
      ['退市',r=>r.delistings],['缺主数据',r=>r.masterMissing],['晚到',r=>r.lateKnown]],roster.knownDates)));
  const split=report.splitReview;
  if(split){
    result.append(n('h3','原策略样本外分界'),
      n('p','信号日后第一个交易日开盘进入，第二个交易日开盘退出。跨界记录从两侧剔除。各体系按股日分别计数，缺后续交易日与结论未知可能重叠。'),
      facts([['验证起日',split.splitDate],['样本内最晚退出日',split.lastTrainingExit||'无完整窗口'],
        ['样本外最早评估日',split.firstValidationSignal||'无评估']]),
      dataTable([['区间',r=>r.name],['评估数',r=>r.evaluations],['未知',r=>r.unknown],
        ['缺后续交易日',r=>r.incompleteWindow],['通过',r=>r.passed],['纸面估算',r=>r.estimated],
        ['扣费后亏损',r=>r.estimated?r.losses:'未计算']],
        Object.entries(split.groups).map(([key,row])=>({...row,name:key==='unassigned'?'跨界剔除':labels[key]}))));
    for(const key of ['inSample','outOfSample']){
      const loss=split.groups[key].worstLoss;
      if(!loss)continue;
      const cost=loss.costAssumptions;
      result.append(n('p',labels[key]+'最大亏损样本 · '+labels[loss.system]+' '+loss.symbol+' · 信号日 '+loss.signalDate+
        ' · '+loss.entryDate+' 至 '+loss.exitDate+' · 纸面净收益 '+percent(loss.netReturnPct)+
        ' · 费率 '+cost.feeBps+'、滑点 '+cost.slippageBps+'、卖出税 '+cost.sellTaxBps+'（基点）'));
    }
  }
  for(const [window,review] of Object.entries(report.windows)){
    const {market,resonance}=review, index=market.index;
    if(!market.environments.some(group=>group.signals)&&!resonance.counts.opportunities)continue;
    const marketRows=market.environments.flatMap(group=>Object.entries(group.systems)
      .filter(([,row])=>row.signals).map(([id,row])=>({...row,name:labels[group.name],system:labels[id]})));
    const c=resonance.counts;
    const sample=detail(labels[window]||window,
      n('h3','市场环境与收益'),n('p',market.note),
      n('p',index?index.source+' '+index.symbol+' · '+index.from+' 至 '+index.through+' · 接收 '+clock(index.receivedAt):
        '缺少同日上证指数回执，市场环境保持未知。'),
      facts(market.environments.map(group=>[labels[group.name],group.dates+' 个交易日'])),
      marketRows.length?dataTable([['市场',r=>r.name],['策略',r=>r.system],['信号',r=>r.signals],['收益样本',r=>r.matured],
        ['成交受阻',r=>r.blocked],['净均值',r=>percent(r.meanNetReturnPct)],['胜率',r=>percent(r.winRatePct)],
        ['最大样本亏损',r=>r.worstLoss?percent(r.worstLoss.netReturnPct)+' · '+r.worstLoss.symbol+' '+r.worstLoss.signalDate:'—']],marketRows):
        n('p','原策略暂无可用于本窗口分层的通过信号。'),
      n('h3','多策略共振对照'),n('p',resonance.note),
      facts([['共同证券日',c.opportunities],['同条件可比较',c.comparable],['独立判断缺失',c.unknownDecisions],
        ['事前回执不足',c.receiptUnavailable],['执行证据不足',c.executionUnavailable],['执行证据冲突',c.conflictingExecution]]),
      resonance.comparisons.some(r=>r.pairedDates)?dataTable([['策略',r=>labels[r.system]],['配对日',r=>r.pairedDates],
        ['共振净均值',r=>percent(r.coMean)],['单策略净均值',r=>percent(r.singleMean)],
        ['差值百分点',r=>number(r.differencePctPoints)],['剔除重叠窗口',r=>r.overlappingWindowsSkipped]],
        resonance.comparisons):n('p','尚无同日、同费用且双方都有样本的比较窗口。'));
    sample.open=window==='outOfSample'||window==='unassigned';
    result.append(sample);
  }
  return result;
}
function backtest(ctx,experimentsOnly=false){
  return monitoredStudy(ctx,'/api/research/complete-run','完整实验任务',scoped=>backtestBench(scoped,experimentsOnly));
}
function historicalAmount(input){
  const a=input.lastAmount;
  if(a?.status==='reported'&&a.method==='reported'&&Number.isFinite(a.yuan)&&a.yuan>=0&&
     Number.isSafeInteger(input.lastVolumeShares)&&input.lastVolumeShares>=0&&
     (a.yuan===0)===(input.lastVolumeShares===0))return a.yuan+' 元（实报）';
  if(a?.status==='estimate'&&a.yuan===null&&a.method==='close-times-volume-estimate')
    return '收盘价乘股数估算，非实报';
  return a?.status==='conflict'?'口径冲突，未采用':'待核验';
}
function observationSummary(input){
  const c=input?.firstObservations;
  if(!c||![c.sameDay,c.late,c.missing].every(n=>Number.isSafeInteger(n)&&n>=0)||
     c.sameDay+c.late+c.missing!==input.bars)return '待核验';
  return '当日收盘后 '+c.sameDay+' 根 · 后补 '+c.late+' 根 · 缺失 '+c.missing+' 根';
}
function checkScanReceipt(data,provenance,codes,upload=null){
  const stocks=upload?.stocks;
  const inputs=data?.cacheEvidence,items=data?.result?.items;
  const symbols=arr(inputs).map(row=>row?.symbol);
  const skipped=stocks?[]:data?.skipped;
  const returned=[...symbols,...arr(skipped).map(row=>row?.code)];
  const sameSymbols=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&a.every(code=>b.includes(code));
  if(data?.ok!==true||data.verifiedLive!==false||data.provenance!==provenance||
     !Array.isArray(inputs)||!Array.isArray(items)||!Array.isArray(skipped)||
     returned.some(code=>!/^\d{6}$/.test(code||''))||new Set(returned).size!==returned.length||
     codes.length&&!sameSymbols(returned,codes)||
     !stocks&&(data.accepted!==inputs.length||data.selected!==returned.length)||
     !sameSymbols(items.map(row=>row?.symbol),symbols)||data.result.screeningFunnel?.total!==symbols.length)
    throw Error('扫描回执与本次来源或股票范围不符，请重新核对。');
  if(inputs.some(x=>x.firstObservations!==undefined&&observationSummary(x)==='待核验'))
    throw Error('逐日首次观测统计与日线根数不符，请重新读取。');
  if(!stocks&&inputs.some(x=>x.lastVolumeShares!=null&&(!Number.isSafeInteger(x.lastVolumeShares)||x.lastVolumeShares<0)))throw Error('末日成交量股数无效，请重新读取。');
  if(!stocks&&items.some(row=>{
    const source=inputs.find(item=>item.symbol===row.symbol);
    return !Number.isSafeInteger(source.observedAt)||source.observedAt<=0||
      !Number.isSafeInteger(data.result.asOf)||source.observedAt>data.result.asOf||
      row.quality?.timestamp!==source.observedAt||row.quality?.barDate!==source.to||
      row.patternDate!=null&&row.patternDate!==source.to;
  }))throw Error('扫描结果与原日线的接收时间或末日不符，请重新读取。');
  const binding=data.result.strategyBinding;
  if(binding&&(!Array.isArray(binding.parameters)||!/^[a-f0-9]{64}$/.test(binding.configHash)||
    items.some(({strategy:s})=>s&&(s.configHash!==binding.configHash||s.version!==binding.version))))
    throw Error('扫描回执混用了不同策略版本或参数，请重新读取。');
  if(stocks&&stocks.some(stock=>{
    const symbol=stock.symbol||stock.code,last=stock.bars.at(-1);
    const item=inputs.find(row=>row.symbol===symbol),row=items.find(r=>r.symbol===symbol);
    const basis=[...new Set([stock,upload,...stock.bars].flatMap(r=>
      [r.priceBasis,r.adjust,r.adjustment,r.priceAdjustment?.mode]).filter(v=>typeof v==='string')
      .map(v=>['qfq','hfq','unadjusted'].includes(v)?v:'未知'))].join(' / ')||null;
    const proof=row?.patterns?.inputs;
    return !item||!row||item.provider!==stock.feed?.source||item.observedAt!==stock.feed?.timestamp||
       item.bars!==stock.bars.length||item.from!==(stock.bars[0].date??'未知')||
       item.to!==(last.date??'未知')||item.priceBasis!==basis||
       !Number.isSafeInteger(data.result.asOf)||item.observedAt>data.result.asOf||
       row.quality?.timestamp!==item.observedAt||row.quality.source!==item.provider||
       (row.quality.barDate??null)!==(last.date??null)||(row.patternDate??null)!==(last.date??null)||
       row.patterns!=null&&(row.patterns.symbol!==symbol||!proof||
         (proof.end??null)!==(last.date??null)||proof.close!==last.close);
  }))throw Error('导入扫描回执与原始日线不符，请核对来源、日期、接收时间、复权口径和收盘价。');
  return data;
}

// A late download is usable as a single observation at receipt. Never
// project its current status, factors or prices into earlier decisions.
function observationScan(x){
  const {symbol,stock,provider,tradeDate,asOf}=x,at=stock.observedAt;
  if(!Number.isSafeInteger(at)||!Number.isSafeInteger(asOf)||at>asOf||stock.priceBasis!=='unadjusted'||
     stock.provider!==provider||!['tencent','eastmoney','sina'].includes(provider)||tradeDate!==x.requestedDay||
     stock.bars.some(b=>b.priceBasis!=='unadjusted'||b.provider!==provider||
       [b.knownAt,b.priceKnownAt??b.knownAt].some(t=>!Number.isSafeInteger(t)||t>at||t<Date.parse(b.date+'T15:10:00+08:00'))))
    throw Error('收盘档案的日期、来源、未复权口径或接收时间不一致。');
  // Preserve the archive's own per-bar clocks. A later download cannot
  // supply the time at which an earlier price was first observed.
  const bars=stock.bars.map(({date,open,high,low,close,volume,priceBasis,knownAt,priceKnownAt,firstObservedAt})=>
    ({date,open,high,low,close,volume,priceBasis,knownAt,priceKnownAt,firstObservedAt}));
  return {stocks:[{symbol,name:stock.name,priceBasis:stock.priceBasis,feed:{source:'imported',timestamp:at},bars}]};
}
function backtestBench(ctx,experimentsOnly){
  const target=symbolInput(ctx),readTarget=()=>readAutomatic(ctx,symbolValue(target,true)||undefined);
  const root=n('div',undefined,'fy-stack'),imported=importEvidence('导入历史研究数据'),codes=input('text','',{placeholder:'600519,000001'}),validate=input('checkbox'),linkedRules=input('checkbox'),quality=input('checkbox');
  const w=workbench(ctx,'历史实验','将选股、账本、收益、回撤和规则检验放在同一条证据链。回测不等于实际收益。',[imported.element,toolbar(field('验证公开规则',validate),field('加入联动规则',linkedRules),field('加入质量规则',quality))]);
  imported.element.append(field('档案证券代码（导入文件优先）',target));
  function historySummary(x){
    const summary=automaticSummary(x),a=x.historyAudit;
    if(a)summary.note+='；当日已知 '+a.onTime+' 根，事后取得 '+a.late+' 根，待核验 '+a.unverified+' 根，连续可回放 '+a.replay+' 根'+(a.replay?'':'（需连续至少 32 个交易日）');
    return summary;
  }
  async function historyInput(){if(imported.chosen())return imported.read();const x=await readTarget();return x.history?{history:x.history}:{observation:historySummary(x)};}
  const preview=input=>({notRun:true,result:{...input.observation,note:input.observation.note+'；较晚取得的行情供查看，逐日回测使用当时已经归档的连续交易日。'}});
  w.action('查看本期历史数据',async()=>{const x=await readTarget();return {result:{...historySummary(x),causalBars:x.history?.stocks[0].bars.length||0}};},{archive:'history'});
  w.action('运行完整实验',async()=>{
    const input=await historyInput();if(input.observation)return preview(input);const payload=input.history?{...input}:{history:input};
    if(validate.checked||linkedRules.checked||quality.checked)payload.validatePublicRules=true;
    if(linkedRules.checked||quality.checked)payload.publicRuleAuditOptions={...(payload.publicRuleAuditOptions||{}),...(linkedRules.checked?{includeLinkedRules:true}:{}),...(quality.checked?{includeQualityRules:true}:{})};
    return request(ctx,'/api/research/complete-run',payload);
  },{kind:'primary',freezeAuto:true,isIndependentInput:()=>imported.chosen()});
  w.action('仅扫描形态与条件',async turn=>{
    const archive=imported.chosen()?null:await readTarget();
    if(!turn.current())return;
    const i=archive?observationScan(archive):await imported.read();
    if(!turn.current())return;
    const payload=i.history||i;
    const data=await request(ctx,'/api/research/scan',payload,turn.signal);
    checkScanReceipt(data,'user-uploaded-unverified',payload.stocks.map(stock=>stock.symbol||stock.code),payload);
    if(archive){
      const counts=data.cacheEvidence[0]?.firstObservations;
      let missing=0,sameDay=0;
      for(const bar of archive.stock.bars){
        if(bar.firstObservedAt==null)missing++;
        else if(new Date(bar.firstObservedAt+28800000).toISOString().slice(0,10)===bar.date)sameDay++;
      }
      if(!counts||counts.sameDay!==sameDay||counts.missing!==missing||counts.late!==archive.stock.bars.length-sameDay-missing)
        throw Error('首次观测统计与原始档案不符，未使用本次扫描结果。');
      const row=data.result.items[0],proof=row?.patterns?.inputs;
      if(data.cacheEvidence[0]?.priceBasis!=='unadjusted'||!hasPatternBasis(row)||row.patternDate!==archive.tradeDate||
         row.quality.timestamp!==archive.stock.observedAt||proof?.end!==archive.tradeDate||proof.close!==archive.stock.bars.at(-1).close)
        throw Error('扫描回执的形态日期、收盘价、接收时间或未复权口径不符。');
      data.archiveScan={provider:archive.provider,symbol:archive.symbol,day:archive.tradeDate,observedAt:archive.stock.observedAt};
    }
    return data;
  },{query:true,clearOnRead:true,freezeAuto:true,isIndependentInput:()=>imported.chosen()});
  w.action('仅重建研究账本',async turn=>{
    const i=await historyInput();
    if(!turn.current())return;
    if(i.observation)return preview(i);
    const payload={...(i.history||i),strictHistoricalStatus:true,strictLedgerEvidence:true};
    const data=await request(ctx,'/api/research/ledger',payload,turn.signal);
    if(data.strictLedgerEvidence!==true)throw Error('未取得严格历史校验回执。');
    return checkLedgerReceipt(data,payload);
  },{query:true,clearOnRead:true,freezeAuto:true,isIndependentInput:()=>imported.chosen()});
  w.action('原策略历史对照',async()=>{const i=await historyInput();return i.observation?preview(i):request(ctx,referenceStrategyRoute,(i.history?i:{history:i}));},{freezeAuto:true,isIndependentInput:()=>imported.chosen()});
  w.action('原策略同条件回放',async()=>{const i=await historyInput();return i.observation?preview(i):request(ctx,'/api/research/complete-run',{...(i.history?i:{history:i}),includeStrategyComparison:true});},{freezeAuto:true,isIndependentInput:()=>imported.chosen()});
  w.action('多期限原回测',async()=>{const i=await historyInput();return i.observation?preview(i):request(ctx,'/api/research/complete-run',{...(i.history?i:{history:i}),includeHoldingPeriodComparison:true});},{freezeAuto:true,isIndependentInput:()=>imported.chosen()});
  root.append(w.body);
  if(experimentsOnly)return root;
  const common=input('checkbox');
  const cache=workbench(ctx,'服务端历史库','内存和磁盘均按指定代码研究，留空读取各自缓存前50只。指定代码缺图表缓存时，形态扫描和保存可复用刚读取的同日自动研究不复权原档，仅供研究。保存和更新必须指定代码。每个来源的缺失、陈旧与拒绝原因分别保留。',[field('股票代码（逗号分隔）',codes),field('磁盘账本按共同交易日回测（仅裁前段，缺日拒绝）',common)]);
  const codesValue=()=>codes.value.split(/[\s,，]+/).map(x=>x.trim()).filter(Boolean);
  const cacheScope=required=>{
    const values=codesValue();
    if(values.length>100||values.some(x=>!/^\d{6}$/.test(x))||!values.length&&(required||codes.value.trim()))
      throw Error('请指定1至100个六位代码。');
    return [...new Set(values)];
  };
  for(const [label,path]of [['内存形态扫描','cache-scan'],['内存账本实验','cache-ledger'],['磁盘形态扫描','disk-scan'],['磁盘账本实验','disk-ledger']]){
    const scan=path.endsWith('-scan');
    cache.action(label,turn=>{
      const values=cacheScope(false);
      const scope=values.length?{codes:values}:path.startsWith('cache')?{limit:50}:{};
      if(path==='disk-ledger'&&common.checked)scope.commonWindow=true;
      return request(ctx,'/api/research/'+path,scope,turn.signal).then(data=>{
        if(scan)return checkScanReceipt(data,path==='disk-scan'?'persisted-unverified-cache':'server-memory-cache-unverified',values);
        return checkCachedLedgerReceipt(data,path,scope);
      });
    },{query:true,clearOnRead:true,freezeAuto:true});
  }
  cache.action('保存指定历史到磁盘',async turn=>{
    const codes=cacheScope(true);
    if(!confirm('确认将内存中的历史行情写入研究磁盘？共 '+codes.length+' 只：'+codes.join('、')+'。已存在的较新记录将保留。'))
      throw Error('已取消，未写入磁盘。');
    if(!turn.current())throw Error('研究范围已变化，未写入。');
    const data=await request(ctx,'/api/research/disk-save',{codes});
    const received=[...arr(data.saved),...arr(data.skipped)].map(x=>x.code);
    if(data.ok!==true||data.verifiedLive!==false||!Array.isArray(data.saved)||data.readbackCount!==data.saved.length||received.length!==codes.length||!codes.every(c=>received.includes(c))||
       arr(data.saved).some(x=>!Number.isSafeInteger(x.cachedAt)||!Number.isSafeInteger(x.observedAt)||
          x.observedAt<=0||x.observedAt>x.cachedAt||!Number.isInteger(x.bars)||x.bars<27||x.bars>500||
          ![x.from,x.to].every(day=>/^\d{4}-\d{2}-\d{2}$/.test(day))||x.from>=x.to||!(/^[a-f0-9]{64}$/).test(x.hash)))
      throw Error('存档回执或证券范围不符，请检查原件。');
    return data;
  },{
    clearOnRead:true,
    resultIssue:data=>data.skipped.length?'未保存 '+data.skipped.length+' 只，请核对逐股原因。':null,
    render:data=>{
      const report=renderReport(data,ctx);
      if(!Array.isArray(data.saved)||!Array.isArray(data.skipped))throw Error('未取得保存明细，不能确认已落盘。');
      if(data.saved.length)report.prepend(dataTable([['证券',x=>x.code],['来源',x=>x.origin==='simulated'?'模拟':x.provider??'未声明'],
        ['复权口径',x=>x.priceBasis==='qfq'?'前复权 (qfq)':x.priceBasis??'未声明'],
        ['日线区间',x=>x.from+' 至 '+x.to+' · '+x.bars+' 根'],['接收时间',x=>clock(x.observedAt)],
        ['缓存时间',x=>clock(x.cachedAt)],['存档摘要',x=>x.hash]],data.saved),
        n('p','接收时间只对应这批历史数据，不能证明每个交易日当时已知。'));
      report.prepend(n('p','已保存 '+data.saved.length+' 只 · 未保存 '+data.skipped.length+' 只 · 磁盘原件回读一致 '+data.readbackCount+' 只'),
        ...data.skipped.map(x=>n('p',x.code+' · '+x.reason)));
      return report;
    }
  });
  cache.action('明确更新历史K线',async turn=>{
    const values=[...new Set(codesValue())];
    if(!values.length||values.length>20||values.some(x=>!/^\d{6}$/.test(x)))throw Error('请指定1至20个不同的六位代码。');
    const data=await request(ctx,'/api/research/history-refresh',{codes:values},turn.signal);
    const codes=[...arr(data.accepted),...arr(data.rejected)].map(x=>x.code);
    if(!Array.isArray(data.accepted)||!Array.isArray(data.rejected)||data.verifiedLive!==false||
       data.requested!==values.length||data.reused!==data.accepted.filter(r=>r.reusedCache===true).length||
       data.success!==data.accepted.length-data.reused||data.accepted.some(r=>r.memoryReady!==true||
        !Number.isSafeInteger(r.sourceReceivedAt)||r.sourceReceivedAt<=0||r.sourceReceivedAt>data.retrievedAt)||
       codes.length!==values.length||new Set(codes).size!==values.length||values.some(x=>!codes.includes(x)))
      throw Error('历史回执与请求范围或采集时点不符，请重查。');
    return data;
  },{clearOnRead:true,freezeAuto:true,render:data=>box('历史日线 · 新取 '+data.success+' · 复用 '+data.reused+' · 未更新 '+data.rejected.length,'不作实时行情，不代表已保存至磁盘。',
    facts([['批次开始',clock(data.startedAt)],['批次完成',clock(data.retrievedAt)]]),
    ...data.accepted.map(r=>box(r.code+' · '+r.lastBarDate,r.memoryReady?(r.promotedFromDisk?'磁盘历史已载入内存':'内存历史可供扫描'):'仅核对本次历史输入',facts([
      ['实际来源',r.provider==='tx'?'腾讯（tx）':r.provider],['价格口径',r.priceBasis==='qfq'?'前复权（qfq）':r.priceBasis],['根数',r.rows],['成交量单位',r.volumeUnit==='lots'?'手（lots）':r.volumeUnit],['成交额口径',r.amountMethod==='close-times-volume-estimate'?'按收盘价和成交量估算，非实报':r.amountMethod],
      ['末日不复权核对',r.originalClose?.matched===true&&r.originalClose.day===r.lastBarDate?
        (r.originalClose.provider==='sina'?'新浪':'东方财富')+'原档开高低收及成交量一致 · '+r.originalClose.shares+' 股 · '+clock(r.originalClose.receivedAt):'未核实'],
      ['开始',clock(r.startedAt)],['接收',clock(r.receivedAt)],['原始采集',clock(r.sourceReceivedAt)]]))),
    ...data.rejected.map(r=>n('p',r.code+' · 未更新 · '+r.reason)),n('p',data.warning,'fy-note'))});
  cache.action('读取数据能力',()=>request(ctx,'/api/research/capabilities'),{
    auto:true,
    resultIssue:data=>data.diskError?'研究磁盘目录不可读，请检查存储后重新读取。':null,
    render:data=>{
      const {memoryKlineCount:memory,diskKlineCountAtMost100:disk,capabilities:c}=data;
      if(!Number.isSafeInteger(memory)||memory<0||(!data.diskError&&(!Number.isSafeInteger(disk)||disk<0||disk>100))||!c)
        throw Error('研究容量回执不完整，请重新读取。');
      return box('研究容量','磁盘按证券文件计数，最多列出 100 份。文件数量不能证明历史数据有效或实时。',
        facts([['内存 K 线条目',memory],['磁盘证券文件',data.diskError?'未知':disk===100?'至少 100':disk],
          ['导入扫描',c.uploadScan],['导入账本',c.uploadLedger],['内存扫描',c.memoryCacheScan],
          ['磁盘扫描',c.diskCacheScan],['磁盘账本',c.diskCacheLedger],
          ['实时供应商已验证',c.liveProviderVerified],['远程认证已实测',c.remoteHttpAuthTested]]),
        n('p',data.note,'fy-note'));
    }
  });root.append(cache.body);
  if(location.hash==='#/lab/backtest?focus=cache'){
    requestAnimationFrame(()=>{
      if(!ctx.signal?.aborted&&cache.body.isConnected)cache.body.scrollIntoView({block:'start'});
    });
  }
  const account=input('text','research',{maxlength:'40'}),paper=workbench(ctx,'研究模拟账本','独立历史研究账户，保留日历、费用、冲突与重复记账检查。',[field('研究账户ID',account)]);
  const ledgerPath='/api/research/paper-account';
  const readLedger=(id,signal)=>request(ctx,ledgerPath+'?accountId='+encodeURIComponent(id),undefined,signal);
  function checked(data,id){
    const a=data?.account,r=data?.report,last=r?.equity?.at(-1);
    if(data?.ok===true&&data.accountId===id){
      if(data.empty===true&&a===null&&r===null)return data;
      if(!data.empty&&a?.mode==='offline-paper-session'&&r?.mode==='offline-paper-replay'&&
         [a,r].every(x=>x.canTrade===false&&x.verifiedLive===false)&&Number.isSafeInteger(a.revision)&&a.revision>0&&
         [a.historyHash,a.reportHash].every(h=>/^[a-f0-9]{64}$/.test(h))&&r.fingerprint===a.historyHash&&
         last?.date===a.lastDate&&r.dataset?.lastDate===a.lastDate&&Number.isFinite(last?.equity)&&
         last.equity===r.metrics?.finalEquity&&last.equity===a.metrics?.finalEquity&&Number.isFinite(last.cash)&&
         (data.reconciliation===null&&!r.cashFlows||data.reconciliation?.balanced===true&&
          Math.abs(data.reconciliation.finalCash-last.cash)<=0.011))return data;
    }
    throw Error('研究账户归属、回放或对账证据不一致，请恢复账本核对。');
  }
  function ledgerView(data){
    if(data.notRun)return renderReport(data,ctx);
    if(data.empty)return empty('模拟账本尚无记录','研究账户 '+data.accountId+' 尚未追加历史。');
    const {account:a,report:r,reconciliation:c}=data,ds=r.dataset,coverage=ds.historicalCoverage;
    const scanned=arr(r.signals).filter(s=>s.inputQuality?.scannedStocks>0).length;
    return box(data.updated===false?'相同历史，未重复记账':data.updated?'已追加并回读核对':'已恢复历史账本',
      '仅限离线研究，无法交易。'+(c?'现金账已对平。':'旧版本缺少现金流水，暂无法对账。'),
      facts([['研究账户',data.accountId],['版本',a.revision],['来源',data.provider||a.source],
        ['价格口径',data.priceBasis==='unadjusted'?'未复权':data.priceBasis],['期间',ds.firstDate+' 至 '+a.lastDate],
        ['样本',ds.stocks+' 只 · 每只 '+ds.barsPerStock+' 根'],['期末现金',r.equity.at(-1).cash],
        ['期末权益',r.metrics.finalEquity],['持仓数',r.metrics.openPositions],['成交笔数',arr(r.orders).filter(o=>o.status==='filled').length],
        ['有可扫描证券的信号日',scanned+' / '+arr(r.signals).length]]),
      !scanned?n('p','缺少可用于当时决策的行情窗口，策略未判定。','fy-note'):null,
      !coverage?.complete?n('p','历史覆盖待核实。'+arr(coverage?.missing).join('。'),'fy-note'):null,
      detail('账本证据',facts([['历史摘要',a.historyHash],['报告摘要',a.reportHash]]),renderReport(data,ctx)));
  }
  const ledgerOptions={freezeAuto:true,clearOnRead:true,render:ledgerView};
  for(const el of [imported.file,imported.text,target])for(const event of ['input','change'])el.addEventListener(event,paper.invalidate);
  paper.action('恢复账本',async turn=>{
    const id=account.value.trim();
    return checked(await readLedger(id,turn.signal),id);
  },{...ledgerOptions,auto:true});
  if(!ctx.readOnlyPreview)paper.action('追加历史至模拟账本',async turn=>{
    const id=account.value.trim();
    if(!/^[a-zA-Z0-9_-]{1,40}$/.test(id))throw Error('研究账户 ID 无效。');
    const input=await historyInput();
    if(!turn.current())return;
    if(input.observation)return preview(input);
    const history=input.history||input,stocks=arr(history.stocks),bars=arr(stocks[0]?.bars);
    if(!bars.length)throw Error('缺少历史行情，未追加。');
    if(!confirm('确认向历史研究账户 '+id+' 追加 '+stocks.length+' 只证券的历史？首只 '+bars.length+' 根，'+bars[0].date+' 至 '+bars.at(-1).date+'。仅作离线回放。'))throw Error('已取消，未提交。');
    if(!turn.current())return;
    const ack=checked(await request(ctx,ledgerPath,{accountId:id,action:'append',history,...('paperConfig' in input?{config:input.paperConfig}:{})},turn.signal),id);
    if(!turn.current())return;
    const saved=checked(await readLedger(id,turn.signal),id);
    if(ack.empty||saved.empty||typeof ack.updated!=='boolean'||['revision','historyHash','reportHash'].some(k=>ack.account[k]!==saved.account[k]))
      throw Error('提交与回读版本不一致，请恢复账本核对，勿重复提交。');
    return {...saved,updated:ack.updated};
  },{...ledgerOptions,isIndependentInput:()=>imported.chosen()});
  if(location.hash==='#/lab/backtest?focus=paper')requestAnimationFrame(()=>{
    if(!ctx.signal?.aborted&&paper.body.isConnected)paper.body.scrollIntoView({block:'start'});
  });
  root.append(paper.body);return root;
}
function agentStatusOptions(ctx){
  // Keep the legacy workbench's status vocabulary and expose the recorded
  // research scope directly. An absent journal cannot certify a zero count.
  const names={unconfigured:'尚未配置研究数据',planning:'正在制定研究计划',reflection:'已记录研究结果',idle:'等待新的数据或候选',
 'needs-data':'等待有来源的数据','preview-ready':'研究预检就绪',
 'blocked-invalid-agent-journal':'研究记忆校验未通过',unchanged:'数据与研究血缘未变化',
 'research-cycle-completed-not-certified':'研究流程已完成，尚未认证','failed-stop-and-audit-before-retry':'已暂停，需核查研究档案'};
const actions={'run-capture-research-cycle':'封存今天的研究信号','run-observe-research-cycle':'观察已冻结信号的后续表现','provide-current-day-authorized-source':'等待今天收盘后带来源的数据','provide-causal-current-day-picks-and-factor-evidence':'补齐选股当时的因子证据','configure-private-research-agent':'配置研究数据与独立存储',
 'provide-sealed-prior-research-or-explicit-preregistration':'准备封存研究报告或事前候选',
 'await-preregistered-prefix-h5-maturity':'等待已冻结样本成熟','await-signals-frozen-after-preregistration':'等待候选登记之后的新信号',
 'await-independent-matured-h5-days':'等待新的独立验证日','await-global-trial-budget':'等待研究试验额度恢复',
 'await-next-source-or-research-lineage':'等待新数据或候选','audit-private-research-artifacts-before-retry':'核查研究档案后再继续'};
  const phases={perception:'读取证据',planning:'研究计划',reflection:'研究反馈',idle:'等待更新',unconfigured:'未启动'};
  const issue=a=>a.status==='unconfigured'?'尚未配置研究代理。':
    !a.eventFingerprint?'未取得完整研究记录，请核对档案。':
    ['needs-data','failed-stop-and-audit-before-retry'].includes(a.status)?actions[a.nextAction]:null;
  // This is a read-only journal snapshot, independent of the selected stock
  // and its archive subscription. Route/session abort still clears it.
  return {clearOnRead:true,freezeAuto:true,isIndependentInput:()=>true,resultIssue:data=>issue(data.agent),render:data=>{
    const a=data.agent;
    const digest=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
    if(data.ok!==true||a?.researchOnly!==true||a.canTrade!==false||a.productionWeightsChanged!==false||
      a.canNotify!==false||a.autoPromotion!==false||a.eligibleForPromotion!==false||
      !Object.hasOwn(names,a.status)||!Object.hasOwn(phases,a.stage)||!Object.hasOwn(actions,a.nextAction)||
      !Number.isSafeInteger(a.captureDays)||a.captureDays<0||
      (a.eventFingerprint!==null&&(!digest(a.eventFingerprint)||!Number.isSafeInteger(a.checkTime)||a.checkTime<=0))||
      (a.modelName!=null||a.modelDigest!=null)&&(!a.modelName||!digest(a.modelDigest))||
      !Array.isArray(data.catalog)||!data.catalog.length||data.catalog.some(f=>!f?.id||!f.label||!f.formula||!Number.isSafeInteger(f.minBars)))
      throw Error('研究代理状态回执无效。');
    const confirmed=!!a.eventFingerprint;
    const shadow=a.shadowStatus;
    const outcome=!shadow?'尚无影子研究结果':
      shadow==='candidate-auto-preregistered'?'候选已预登记，等待新信号':
      shadow==='shadow-updated'?'仅影子模型已更新':
      shadow==='shadow-retained'?'保留原影子模型':
      shadow==='shadow-recovered'?'影子模型已恢复':
      shadow.startsWith('paused-')?'影子研究暂停':'本轮未更新影子模型';
    return append(n('div',undefined,'fy-stack'),
      facts([['状态',names[a.status]],['下一步',actions[a.nextAction]],['步骤',phases[a.stage]],
        ['原数据日期',a.sourceDay??'未取得'],['采集天数',confirmed?a.captureDays:'待核验'],['状态检查',clock(a.checkTime)],
        ['研究版本',a.version??'未记录'],['记录中的模型',a.modelName??'未记录'],['模型摘要',a.modelDigest??'未记录'],
        ['影子研究',outcome],['自动晋级','禁止'],['研究记录摘要',a.eventFingerprint??'未确认']]),
      n('p','仅供研究，未改变生产权重。记录中的模型与因子目录不能证明当前已启用或通过样本外验证。','fy-note'),
      // C21 公开因子注册表（agent-status.catalog 只读下发）：与显式 POST 计算分开，
      // 注册表存在不等于已计算因子值。
      dataTable([['因子',f=>f.label],['id',f=>f.id],['版本',f=>f.version],
        ['最少日线',f=>f.minBars],['所需字段',f=>Array.isArray(f.requiredFields)?f.requiredFields.join('、'):null],
        ['单位',f=>f.unit],['方向',f=>f.orientation],['许可',f=>f.sourceLicense],
        ['计算口径',f=>f.formula]],data.catalog),
      n('p','公开因子计算为显式 POST（/api/research/public-factors），读取代理状态不自动触发计算；上方为注册表，不是因子值。','fy-note'),
      renderReport(data,ctx));
  }};
}
function learningStatus(ctx){
  const root=n('div',undefined,'fy-stack'),limit=input('number','30',{min:'1',max:'60',step:'1'}),progress=workbench(ctx,'学习进度与复访','只把具备独立目标日证据的研究计入完成；历史匹配频率与实际收益分开。',[field('本次最多处理',limit)]);
  const render=(data,run=false)=>{
    const {status,counts:c,receipt,operation}=projectLearningProgress(data,run);
    return append(n('div',undefined,'fy-stack'),metrics([['总记录',c.total],['待回验',c.pending],['已成熟记录',c.matured],['无效证据',c.invalid]]),
      n('p','无效证据不是预测错误。成熟记录数不等于独立成熟样本数。样本外效果须核对原验证报告。','fy-note'),
      status.quality&&append(n('div',undefined,'fy-stack'),
        n('h4','样本可靠性'),
        facts([['归档重复记录',status.quality.duplicates],['隔离冲突组',status.quality.conflicts],['目标或证据不足',status.quality.missing]]),
        ...status.quality.cohorts.map(g=>append(n('div',undefined,'fy-stack'),
          n('p',[(g.category==='backtest'?'历史回测':'成熟标签'),g.type,g.event].join(' · ')),
          facts([['样本',g.count],['命中',g.hits],['未命中',g.misses],['交易日',g.days],['证券',g.stocks],
            ['同股最多',g.maxPerStock],['同日最多',g.maxPerDay],['日等权频率',g.dailyMeanPct==null?'不足':g.dailyMeanPct+'%'],
            ['按日聚类 95% 区间',g.dayCluster95Pct?g.dayCluster95Pct.join('% 至 ')+'%':'依据不足']]))),
        n('p','同一证券或交易日的记录可能相关。至少五个交易日才估算日均值，单股或无日间波动时不展示区间。跨日独立性未经验证。仅统计事件频率，未扣交易成本，不能推算收益。','fy-note')),
      receipt&&facts([['处理前待补证',receipt.pending],['尝试补采代码',receipt.attempted],
        ['成功补采代码',receipt.fetched],['结果更新次数',receipt.resolved],['新增去重成熟标签',operation.newOutcomes]]),
      professionalDetail('完整学习记录、验证依据与限制',evidenceTree(status)));
  };
  const close=ctx.state?.closeScan,url=labelUrl(close);
  if(url&&ctx.canEdit)progress.action('核对收盘样本标签',()=>request(ctx,url),{
   render:r=>append(n('div',undefined,'fy-stack'),...labelFacts(r,close).map(line=>n('p',line)))});
  // A lost reply does not cancel an accepted job. Only read back its state and
  // never present an unrelated concurrent job as this request's receipt.
  let needsRead=false,submitting=false;
  const readProgress=async({current})=>{
    const data=await request(ctx,'/api/learn-status');
    const {operation}=projectLearningProgress(data);
    if(current()&&!submitting)needsRead=operation.state==='running';
    return data;
  };
  progress.action('读取学习进度',readProgress,{
    render,clearOnRead:true,resultIssue:data=>projectLearningProgress(data).operation.state==='running'?
      '学习任务仍在运行，请稍后读取学习进度。':projectLearningProgress(data).issue,auto:true});
  progress.action('处理已到期证据',async({current})=>{
    if(needsRead||submitting)throw Error('请先读取学习进度，确认后台任务已结束。');
    const value=Number(limit.value);
    if(!Number.isInteger(value)||value<1||value>60)throw Error('每次处理数量需要在1到60之间。');
    if(!confirm('确认检查已到期证据？缺少的目标日历史K线会尝试补采。'))throw Error('本次未提交学习处理。');
    submitting=needsRead=true;
    try{
      const data=await request(ctx,'/api/learn-status',{force:true,limit:value});
      projectLearningProgress(data,true);
      needsRead=false;
      return {data,confirmed:true};
    }catch(error){
      if(!current()||[401,403].includes(error?.status)||error?.name==='AbortError')throw error;
      submitting=false;
      try{return {data:await readProgress({current}),confirmed:false};}
      catch(readError){
        if([401,403].includes(readError?.status))throw readError;
        throw Error('未能确认学习处理结果，请恢复连接后先读取学习进度。');
      }
    }finally{submitting=false;}
  },{clearOnRead:true,render:({data,confirmed})=>render(data,confirmed),
    resultIssue:({data,confirmed})=>confirmed?projectLearningProgress(data,true).issue:
      '本次处理回执未确认，已重新读取后台进度，未自动重试。'});
  root.append(progress.body);
  const fusion=workbench(ctx,'融合学习历史校验','按历史信号档位呈现记录数与命中频率。独立样本外校验尚未提供。');
  fusion.action('读取融合学习校验',()=>request(ctx,'/api/learn-fused'),{
    resultIssue:data=>projectLearningFusion(data).issue,
    render:data=>{
      const {report}=projectLearningFusion(data);
      const a=report.audit;
      return box('历史事件统计','目标事件 · '+(report.target==='up3Next'?'次日最高涨幅至少 3%':report.target),
        a?facts([['统计读取',clock(report.asOf)],['登记记录',a.total],['进入融合统计',a.included],
          ['历史回测',a.historical],['事后记录',a.posthoc],['其他目标或未归属',a.otherTarget],
          ['待到期或待回验',a.pending],['无效证据',a.invalid],['作废',a.voided],['退役刻度',a.retired],
          ['缺有效融合值',a.noFusion]]):null,dataTable([
        ['档位',r=>r.bucket],['原值记录',r=>r.rawN],['原值命中率',r=>r.rawRate==null?'未知':r.rawRate+'%'],
        ['融合记录',r=>r.fusedN],['融合命中率',r=>r.fusedRate==null?'未知':r.fusedRate+'%']
      ],report.rows));
    }
  });
  root.append(fusion.body);
  const runtime=workbench(ctx,'本地研究运行条件','当前预检、模型摘要与上次运行记录分别呈现，不把历史成功当作后台仍在运行。');
  const runtimeOptions=probe=>({
    clearOnRead:true,
    render:data=>box('运行预检',null,...projectLearningRuntime(data,clock,probe).evidence.map(line=>n('p',line))),
    resultIssue:data=>projectLearningRuntime(data,clock,probe).issue,
    renderRefusal:data=>{
      const receipt=learningRuntimeRefusal(data,clock);
      return receipt?box('研究运行检查暂未完成',null,...receipt.map(line=>n('p',line))):null;
    }
  });
  runtime.action('检查当前运行条件',()=>request(ctx,'/api/research/learning-runtime'),runtimeOptions(false));
  runtime.action('核对本地模型摘要',()=>request(ctx,'/api/research/learning-runtime',{probeModel:true}),runtimeOptions(true));
  runtime.action('读取研究代理状态',()=>request(ctx,'/api/research/agent-status'),agentStatusOptions(ctx));
  root.append(runtime.body);
  // 学习日报日期切换：只复用 state.learnHistory 已有流水按日过滤，
  // 不新增请求；按日日报存档实体仍待后台，缺失明示不编。
  const history=Array.isArray(ctx.state?.learnHistory)?ctx.state.learnHistory:[];
  const dates=learnHistoryDates(history);
  const dailyBody=n('div',undefined,'fy-stack');
  const paintDaily=day=>{
    const rows=day?learnHistoryForDate(history,day):[];
    dailyBody.replaceChildren(
      n('p',dates.length?'可切换日期仅列 learnHistory 已有记录的日期；按日学习日报存档实体待后台补齐，此处为流水回看，不是日报本体。'
        :'当前状态未下发可识别日期的 learnHistory 记录，未判定，不把空流水冒充无学习。','fy-note'),
      ...(day?[facts([['选定日期',day],['当日记录',rows.length+' 条']]),
        ...(rows.length?rows.slice(0,20).map(row=>n('p',
          [normalizeLearnDate(row.date)||'',row.time||'',row.kind||'',row.item||'']
            .filter(Boolean).join(' · ')))
          :[n('p','该日暂无 learnHistory 记录。','fy-muted')])]:[]));
  };
  const dailySelect=select(dates.map(day=>[day,day]),dates[0]||'');
  dailySelect.setAttribute('aria-label','学习日报日期切换');
  dailySelect.disabled=!dates.length;
  dailySelect.addEventListener('change',()=>paintDaily(dailySelect.value||null));
  paintDaily(dates[0]||null);
  root.append(box('学习日报 · 日期切换','按日回看 learnHistory 学习流水。',
    field('日期',dailySelect),dailyBody));
  return root;
}
function learning(ctx){
  const root=n('div',undefined,'fy-stack'),tabs=n('nav',undefined,'fy-tabs'),content=n('div',undefined,'fy-stack');
  root.setAttribute('data-learning-reading','true');
  tabs.setAttribute('aria-label','智能学习中心分区');
  const sections=[
    ['history','历史K线样本'],['manual','人工交易样本'],['verify','战法校验与回测'],['progress','已有学习进度']
  ];
  const buttons=new Map(),panes=new Map();
  const verification=()=>{
    const strategyPane=strategies(ctx),backtestPane=backtest(ctx);
    appendResearchExtensions(strategyPane,{sub:'strategies'},ctx);
    appendResearchExtensions(backtestPane,{sub:'backtest'},ctx);
    return append(n('div',undefined,'fy-stack'),strategyPane,backtestPane);
  };
  const choose=key=>{
    if(ctx.signal?.aborted)return;
    for(const [name,control] of buttons){control.classList.toggle('active',name===key);control.setAttribute('aria-current',name===key?'page':'false');}
    if(!panes.has(key))panes.set(key,key==='history'?renderKlineLearning(ctx):key==='manual'?renderManualLearning(ctx):key==='verify'?verification():learningStatus(ctx));
    content.replaceChildren(panes.get(key));
  };
  for(const [key,label] of sections){const control=btn(label,()=>choose(key),'secondary');buttons.set(key,control);tabs.append(control);}
  root.append(box('战法验证与智能学习中心','授权后自动读取 V6 同步行情。已核对的人工成交回流到短线样本和复盘；本地 CSV 可在当前浏览器分析。',
    n('p','先选择要看的内容：历史行情用于回放，人工成交用于复盘，战法校验用于验证，学习进度用于核对到期和证据状态。','fy-note'),
    n('p','历史观察结果、模拟研究及未来真实验证独立呈现；未验证的效果不作为模型晋级或交易依据。','fy-note')),tabs,content);
  choose(globalThis.location?.hash==='#/lab/learning?focus=progress'?'progress':'history');return root;
}
// Directory selection status only; no new collection or provider request.
export function directoryScopeReadout(rows,chosen){
 const visible=new Set((Array.isArray(rows)?rows:[]).map(row=>row.category+':'+row.code));
 const selected=chosen instanceof Set?[...chosen]:[];
 return {visible:selected.filter(key=>visible.has(key)).length,hidden:selected.filter(key=>!visible.has(key)).length,total:selected.length};
}

function closeSectorArchive(ctx){
  const panel=workbench(ctx,'收盘行业归属','仅列同批收盘的封板与炸板池证券及行业。');
  panel.action('读取收盘行业摘录',async turn=>{
    const scan=ctx.state?.closeScan;
    if(!sectorFacts(scan))throw Error('尚无可核对的收盘行业批次。');
    const response=await request(ctx,'/api/research/public-sectors?'+new URLSearchParams({scope:'close',day:scan.day}));
    if(!turn.current()||ctx.state?.closeScan?.snapshotId!==scan.snapshotId)
      throw Error('收盘批次已变化，请重新读取。');
    checkSectorPage(scan,response);
    return response;
  },{clearOnRead:true,render:data=>{
    const r=data.result,industries=[...new Set(r.members.map(row=>row.sector))].sort();
    const selector=select([['','所有行业'],...industries.map(name=>[name,name])]);
    selector.setAttribute('aria-label','筛选摘录行业');
    const rows=n('div'),count=n('p','', 'fy-muted');
    function paint(){
      const visible=r.members.filter(row=>!selector.value||row.sector===selector.value);
      rows.replaceChildren(dataTable([['代码',m=>m.code],['证券',m=>m.name],['行业',m=>m.sector],
        ['原池',m=>m.kind==='sealed'?'封板':'炸板']],visible));
      count.textContent='当前摘录 '+visible.length+' / '+r.members.length+' 只';
    }
    selector.addEventListener('change',paint);paint();
    return box(r.day+' · 收盘行业摘录',null,
      facts([['来源','东财封板与炸板池、腾讯收盘行情'],['原始时点',clock(r.knownAt)],
        ['封板池',r.sealed],['炸板池',r.broken],['收盘批次',data.snapshotId]]),
      field('筛选摘录行业',selector),count,rows);
  }});
  return panel.body;
}

function checkSectorReceipt(r){
  if(r?.provider!=='eastmoney-current-board-members'||r.researchOnly!==true||r.canTrade!==false||
     r.canNotify!==false||!Array.isArray(r.catalogue?.records)||!Array.isArray(r.selection)||
     !Number.isSafeInteger(r.archiveUsage?.observations)||r.archiveUsage.observations<0||
     r.historyCoverage?.observedVersions!==r.archiveUsage.observations)
    throw Error('板块档案来源或版本无法核对，请重新读取。');
  if(r.canTrain!==false||r.verifiedLive!==false||r.weightsChanged!==false||r.rankingModified!==false)
    throw Error('板块资料用途不符，请重新读取。');
}

// The archived membership identifies the board. A name, a leader or a
// similarly sized sector is not evidence of the same constituent set.
function sectorEvidenceCurrent(value,cutoff){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 return [value,value.quality,value.feed].every(v=>!v||(
   ['retracted','withdrawn','invalidated','revoked','expired','superseded','synthetic','simulated','mock',
    'sourceConflict','quoteSourceConflict','conflict','heldRecord','stale','delayed'].every(k=>v[k]==null||v[k]===false)&&
   ['revokedAt','retractedAt','withdrawnAt','expiredAt','supersededAt','invalidatedAt'].every(k=>v[k]==null)&&
   ['validUntil','expiresAt'].every(k=>{
    if(v[k]==null)return true;
    const at=typeof v[k]==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(v[k])?Date.parse(v[k]):v[k];
    return Number.isSafeInteger(at)&&at>=cutoff;
   })&&['status','state','evidenceStatus','quoteStatus'].every(k=>
    !/^(?:unavailable|withdrawn|invalid|expired|revoked|retracted|delayed|stale|conflict|held)$/i.test(v[k]))));
}
export function sectorSessionSummary(data,now=Date.now()){
 const l=data?.sessionLinkage,c=data?.result?.current;
 const missing=reason=>({status:'unknown',reason});
 if(!l||!c)return null;
 const invalid=missing('成员版本、交易日或统计股数无法核对，暂停联动判断。');
 const time=at=>Number.isSafeInteger(at)&&at>0&&at<=8e15&&at<=l.asOf&&
   new Date(at+28800000).toISOString().slice(0,10)===l.day;
 const percent=n=>Number.isFinite(n)&&Math.abs(n)<=100;
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 if(l.researchOnly!==true||['canTrade','canNotify','canTrain','weightsChanged','verifiedLive','rankingModified',
      'fullMarketCertified'].some(k=>l[k]!==false)||!time(l.asOf)||l.asOf>now)return invalid;
 if(l.status==='unknown')return missing(typeof l.reason==='string'&&l.reason||'同日板块数据不完整。');
 if(!['observed','partial'].includes(l.status)||l.day!==c.tradeDate||l.sectorSnapshotHash!==c.snapshotHash||
    l.classificationVersion!==c.classificationVersion||!Array.isArray(l.boards)||!l.boards.length||
    !Array.isArray(c.boards)||l.boards.length!==c.boards.length||!Array.isArray(l.indices)||l.indices.length!==4||
    !/^[a-f0-9]{64}$/.test(l.stockSnapshotVersion)||![l.indexSnapshotAt,l.stockSnapshotAt,l.limitReceiptAt].every(time)||
    !count(l.limitPoolCount)||!l.limitPoolCount)return invalid;
 const windowEnd=baseWindowClose(l.asOf);
 const cutoff=windowEnd&&baseWindowClose(now)===windowEnd?now:l.asOf;
 const active=v=>sectorEvidenceCurrent(v,cutoff),derived=c.sectorCurrent;
 const refs=data.result.rawRefs;
 if(![data.result,c,derived,l].every(active)||c.requestedDate!==l.day||
    derived.classificationVersion!==l.classificationVersion||derived.tradeDate!==l.day||
    derived.observedAt!==c.retrievedAt||!time(c.retrievedAt)||!time(c.recordedAt)||c.retrievedAt>c.recordedAt||
    !Array.isArray(derived.sectors)||derived.sectors.length!==l.boards.length||
    !Array.isArray(refs)||!refs.length||!refs.every(r=>!['members','catalogue'].includes(r?.kind)||
      active(r)&&time(r.observedAt)&&r.observedAt<=c.retrievedAt))return invalid;
 const originalRef=(kind,key,hash)=>refs.some(r=>r.kind===kind&&r.code===key&&r.source==='eastmoney'&&
   /^[a-f0-9]{64}$/.test(hash)&&r.rawHash===hash);
 const latestIndex=Math.max(...l.indices.map(r=>r?.quoteAt)),indexCutoff=windowEnd?cutoff:latestIndex;
 const indexCodes=['1.000001','0.399001','0.399006','1.000688'];
 const names=[['上证指数','上证综指','上证'],['深证成指','深成指','深成'],['创业板指','创业板指数','创业板'],['科创50','科创50指数']];
 if(l.indices.some((r,i)=>!active(r)||indexCutoff-r.quoteAt>15000||r?.code!==indexCodes[i]||!names[i].includes(r.name)||!percent(r.pct)||!time(r.quoteAt)||!time(r.receivedAt)||
    r.quoteAt>r.receivedAt||r.receivedAt>l.indexSnapshotAt||!['tencent-index','sina-index'].includes(r.quoteSource)))return invalid;
 let observed=0;
 for(const [i,row] of l.boards.entries()){
  const original=c.boards[i],projection=derived.sectors[i],p=original?.provenance,m=p?.membership;
  if(![original,row,projection,p,m].every(active)||!Array.isArray(original.members)||
     !Array.isArray(m.rawHashes)||!m.rawHashes.length||!m.rawHashes.every(h=>originalRef('members',original.code,h))||
     !Array.isArray(p.catalogueRawHashes)||!p.catalogueRawHashes.length||
     !p.catalogueRawHashes.every(h=>originalRef('catalogue',original.category,h))||
     ['code','name','category','quoteDate','quoteAt','changePct','membersObservedAt','mainNetInflow','amountCny']
       .some(k=>original[k]!==projection[k])||!Array.isArray(projection.members)||
     sha256Hex(JSON.stringify(original.members))!==original.membershipFingerprint||
     sha256Hex(JSON.stringify(projection.members))!==original.membershipFingerprint||
     row.code!==original.code||row.category!==original.category||row.name!==original.name||
     row.memberSetHash!==original.membershipFingerprint||row.membersObservedAt!==original.membersObservedAt||
     row.boardQuoteAt!==original.quoteAt||row.reportedPct!==original.changePct||!percent(row.reportedPct)||
     !time(row.membersObservedAt)||!time(row.boardQuoteAt)||!count(row.memberCount)||!row.memberCount||
     row.memberCount!==original.members?.length||!count(row.quotedCount)||row.quotedCount>row.memberCount)return invalid;
  if(row.status==='unknown'&&row.quotedCount<row.memberCount)continue;
  const flow=row.catalogueFunds;
  if(flow!=null&&(!active(flow)||flow.mainNetInflow!==original.mainNetInflow||!Number.isFinite(flow.mainNetInflow)||
     flow.units!==p.units||flow.units!=='vendor-CNY-unverified'||flow.fundsMethod!==p.fundsMethod||
     flow.fundsMethod!=='vendor-order-size-estimate'||flow.quoteAt!==original.quoteAt||
     Math.abs(latestIndex-flow.quoteAt)>15000||!time(flow.receivedAt)||flow.receivedAt<flow.quoteAt||
     flow.receivedAt!==p.quoteObservedAt||JSON.stringify(flow.rawHashes)!==JSON.stringify(p.catalogueRawHashes)))return invalid;
  if(row.status!=='observed'||row.quotedCount!==row.memberCount||!percent(row.sectorAvgPct)||
     row.lastQuoteAt-latestIndex>15000||
     !count(row.limitUpCount)||row.limitUpCount>Math.min(row.memberCount,l.limitPoolCount)||
     !count(row.upCount)||row.upCount>row.memberCount||row.breadthPct!==100*row.upCount/row.memberCount||
     row.limitUpRatePct!==100*row.limitUpCount/row.memberCount||![row.firstQuoteAt,row.lastQuoteAt,row.lastReceiptAt].every(time)||
     row.firstQuoteAt>row.lastQuoteAt||row.lastQuoteAt>row.lastReceiptAt||row.lastReceiptAt>l.stockSnapshotAt||
     !Array.isArray(row.comparisons)||row.comparisons.length!==4||l.indices.some((r,i)=>
      row.comparisons[i]?.code!==r.code||row.comparisons[i].direction!==(row.sectorAvgPct===0||r.pct===0?'flat':
       Math.sign(row.sectorAvgPct)===Math.sign(r.pct)?'same':'opposite')))return invalid;
  observed++;
 }
 return observed&&((observed===l.boards.length)===(l.status==='observed'))?l:invalid;
}
function renderSectorSession(data){
 const l=sectorSessionSummary(data);
 if(!l)return null;
 if(l.status==='unknown')return n('p','同日板块联动暂缺。'+l.reason,'fy-note');
 const ratio=v=>number(v)+'%',direction={same:'同向',opposite:'反向',flat:'一方持平'};
 const items=l.boards.map(b=>{
  const node=n('article',undefined,'fy-stack');
  node.append(n('h3',(b.category==='industry'?'行业':'概念')+' · '+b.name+' '+b.code));
  if(b.status!=='observed')return append(node,n('p','同日行情可核对 '+b.quotedCount+' / '+b.memberCount+
    ' 只，成分不足，暂停计算。','fy-note'));
  const same=l.indices.map((r,i)=>r.name+' '+direction[b.comparisons[i].direction]).join('、');
  return append(node,facts([['成分等权涨跌',ratio(b.sectorAvgPct)],['板块原报涨跌',ratio(b.reportedPct)],
    ['上涨家数',b.upCount+' / '+b.memberCount+' · '+ratio(b.breadthPct)],
    ['东财涨停池命中',b.limitUpCount+' / '+b.memberCount+' · '+ratio(b.limitUpRatePct)],['等权走势对比',same]]),
    detail('查看成员和报价时点',facts([['成员观测',clock(b.membersObservedAt)],['板块报价',clock(b.boardQuoteAt)],
      ['东财板块主力净额',b.catalogueFunds?number(b.catalogueFunds.mainNetInflow)+' 元（供应商估算）':'缺少同刻原行'],
      ['板块资金收件',b.catalogueFunds?clock(b.catalogueFunds.receivedAt):'待核对'],
      ['最早成分报价',clock(b.firstQuoteAt)],['最晚成分报价',clock(b.lastQuoteAt)],['最晚收件',clock(b.lastReceiptAt)]])));
 });
 return box('板块、指数与涨停观察',l.day+' · 按已存成分逐股核对，同日各来源的报价时点可能不同。概念可能重叠，家数不相加。',items,
   detail('查看四个指数和涨停池来源',facts(l.indices.map(r=>[
     r.name+' · '+(r.quoteSource==='sina-index'?'新浪':'腾讯'),ratio(r.pct)+' · '+clock(r.quoteAt)])),
     facts([['东财涨停池原始条数',l.limitPoolCount],['涨停池收件',clock(l.limitReceiptAt)],
       ['逐股行情批次',clock(l.stockSnapshotAt)],['核对时点',clock(l.asOf)]])),
   n('p','涨停占比的分母为该板块全部已存成员，分子只计东财原池命中。指数只作走势参考。','fy-note'));
}

function sectorFailureText(r){
  const failures=arr(r.catalogueFailures);
  const receipt=r.directoryObservation??r.current;
  const names={industry:'行业',concept:'概念'};
  const details=failures.map(f=>names[f.category]+'目录 · '+(Number.isInteger(f.httpStatus)?
    'HTTP '+f.httpStatus:({timeout:'超时','rate-limited':'限流',restricted:'访问受限'}[f.reason]||'回执不完整')));
  return '东方财富 · '+clock(receipt?.retrievedAt)+' · '+details.join(' ｜ ')+
    '。未核实完整范围，稍后可手动重新获取目录。';
}

export function savedSectorSummary(r){
  checkSectorReceipt(r);
  const count=r.archiveUsage.observations;
  if(count===0||r.status==='not-observed'){
    if(r.status!=='not-observed'||count!==0||r.catalogue.records.length||r.current!==null||
       r.directoryObservation!=null||r.selection.length)throw Error('板块空档与已存内容不一致，请重新读取。');
    return {empty:true,rows:[['板块目录','本机尚未保存东方财富行业或概念目录。']]};
  }
  const receipt=r.directoryObservation??r.current;
  const valid=e=>/^[a-f0-9]{64}$/.test(e?.snapshotHash||'')&&Number.isSafeInteger(e.retrievedAt)&&
    e.retrievedAt>0&&Number.isSafeInteger(e.recordedAt)&&e.recordedAt>=e.retrievedAt&&e.recordedAt<=Date.now();
  if(!valid(receipt)||r.current&&(!valid(r.current)||r.current.recordedAt>receipt.recordedAt)||
     r.selection.length&&!r.current)throw Error('板块档案缺少有效时点或版本凭据。');
  const failure=arr(r.catalogueFailures).length?sectorFailureText(r):
    r.catalogue.complete===true?null:'板块目录完整性未核实';
  return {failure,rows:[['板块目录','东方财富 · '+clock(receipt.retrievedAt)+' · 已存观察 '+count+' 版'],
    ['目录记录',r.catalogue.records.length+' 条 · '+(failure?'范围未核实':'完整目录')],
    ['目录版本',receipt.snapshotHash],['归档选择',r.selection.map(b=>b.code).join('、')||'暂无'],
    ...(r.current&&r.directoryObservation?[['成员观察时点',clock(r.current.retrievedAt)],['成员版本',r.current.snapshotHash]]:[])]};
}

export function stockObservationPanel(ctx){
  const stock=sources(ctx,true);
  return sectorFacts(ctx.state?.closeScan)?
    append(n('div',undefined,'fy-stack'),stock,closeSectorArchive(ctx)):stock;
}
function sources(ctx,stockOnly=false){
  const root=n('div',undefined,'fy-stack'),code=symbolInput(ctx);
  const providers=[['eastmoney','东方财富'],['tencent','腾讯公开行情'],['sina','新浪（只读档案）']];
  const provider=select(stockOnly?providers:[['auto','自动选择'],...providers]),days=input('number','120',{min:'30',max:'500',step:'1'});
  if(!stockOnly){
    const quoteCode=symbolInput(ctx);
    if(ctx.role==='edit')root.append(box('先核对缺口，再补证','使用原运行证据与采集入口，不另建任务。',btn('查看全域证据缺口',()=>{if(!ctx.signal?.aborted)ctx.navigate('lab','evidence');})));
    root.append(box(null,null,field('核对股票代码',quoteCode),quoteCrossCheckPanel(ctx,()=>quoteCode.value.trim(),ctx.signal,quoteCode)));
  }
  const capture=workbench(ctx,'建立逐股证据包',stockOnly?
    '核对原始历史只读所选来源。采集会保存未复权日线、原始响应和研究记录，可能加入复访。此处不采集市场上下文。':
    '保留日K、原始来源、市场同日匹配、冻结判断与后续复访。',[field('证券代码',code),field('采集来源',provider),field('历史天数',days)]);
  const controls=observationControls(ctx);
  function observe(panel,label,read,options){
    return controls.bind(panel.action(label,turn=>controls.run(()=>read(turn)),options));
  }
  function receiptView(data){
    if(data.cancelled)return n('p','已取消，未发送采集请求。');
    const report=renderReport(data,ctx),r=data?.result,record=r?.observation,last=r?.stock?.bars?.at(-1);
    if(data.archiveFallback)report.prepend(box('采集来源未返回有效日线',null,
      facts([['本次来源错误',arr(data.unavailable?.errors).map(e=>e.code).join('、')||'未知']])));
    if(r?.stock&&record?.observationHash){
      const limits=r.observationLimits;
      const usage=limits&&Number.isSafeInteger(limits.bars)&&limits.bars>=r.stock.bars.length&&
        Number.isSafeInteger(limits.revisions)&&limits.revisions>=record.revision?
        [['本证券同源同口径观察档',r.stock.bars.length+' / '+limits.bars+' 根 · '+record.revision+' / '+limits.revisions+' 版'],
         ...(r.stock.bars.length===limits.bars||record.revision===limits.revisions?
           [['容量提醒','已达数量上限，超限新增将被拒绝，已有版本保留。']]:[])]:[];
      report.prepend(box(data.rechecked?'采集后已核对原档':'只读观察档案',
        '历史行情按实际接收时间归档，不能证明当日盘中已知。',facts([
          ['来源',r.stock.provider],['日线根数',r.stock.bars.length],...usage,['档案版本',record.revision],['档案摘要',record.observationHash],
          ['收盘价（元）',last?.close],['成交量（股）',last?.volume],
          ['首次观察',clock(last?.firstObservedAt??last?.knownAt)],
          ...(data.rechecked?[['本次原始响应摘要',r.history.rawHash],['工作区封存',r.workspace?.status==='saved'?'已保存':'待核对']]:[])
        ])));
    }
    return report;
  }
  if(!ctx.readOnlyPreview)observe(capture,'采集并研究',async turn=>{
    const symbol=symbolValue(code),requested=provider.value,historyDays=Number(days.value);
    if(requested==='sina')throw Error('新浪只读，请使用核对原始历史。');
    if(!Number.isInteger(historyDays)||historyDays<30||historyDays>500)throw Error('历史天数须为30至500之间的整数。');
    let data;
    if(stockOnly&&!window.confirm('确认从'+provider.selectedOptions[0].textContent+'采集 '+symbol+' 最近 '+historyDays+' 根未复权日线并保存研究记录？'))return {cancelled:true};
    try{data=await request(ctx,'/api/research/observe-stock',{symbol,provider:requested,historyDays,includeContext:!stockOnly});}
    catch(error){
      if(error?.status>=400&&error.status<500)throw error;
      throw Error('未确认采集结果。请先选定来源并核对原始历史，避免重复采集。');
    }
    if(!turn.current())return;
    const r=data?.result,st=r?.stock,src=st?.provider,h=r?.history,obs=r?.observation;
    if(r?.status==='unavailable'&&st===null){
      if(requested==='auto')return data;
      const previous=await readObservation(symbol,requested);
      if(previous.archiveMissing)return data;
      return {...previous,archiveFallback:true,unavailable:data.result.history};
    }
    if(st?.symbol!==symbol||!['eastmoney','tencent'].includes(src)||requested!=='auto'&&src!==requested||
       h?.provider!==src||st.priceBasis!=='unadjusted'||h.priceBasis!=='unadjusted'||!h.tradeDate||
       h.tradeDate!==st.bars?.at(-1)?.date||!Number.isSafeInteger(obs?.revision)||obs.revision<1||
       !/^[a-f0-9]{64}$/.test(obs.observationHash)||!/^[a-f0-9]{64}$/.test(h.rawHash)||
       r.canNotify!==false||r.canTrade!==false||r.verifiedLive!==false)
      throw Error('采集回执与证券、来源或原档口径不符，请核对原始历史。');
    let saved;
    try{saved=(await request(ctx,'/api/research/stock-observations?'+new URLSearchParams({symbol,provider:src,view:'bars'}))).result;}
    catch{throw Error('已收到采集回执，原档回读失败。请核对原始历史，无需再次采集。');}
    if(!archiveMatches(saved,symbol,src,r))
      throw Error('回读档案已变更，请重新核对原始历史。');
    return {...data,rechecked:true};
  },{kind:'primary',clearOnRead:true,render:receiptView,
    resultIssue:data=>data.cancelled?'已取消采集。':data.archiveFallback?'本次采集未取得行情。下方仅显示同一来源的历史档案。':
      data.rechecked&&data.result.workspace?.status!=='saved'?'已核对行情原档，工作区尚未确认封存。':null});
  async function readObservation(symbol,source){
    if(source==='auto')throw Error('读取已存档案需要明确选择来源。');
    const data=await request(ctx,'/api/research/stock-observations?'+new URLSearchParams({symbol,provider:source,...(source==='sina'?{view:'bars'}:{})}));
    const r=data.result;
    if(emptyArchiveMatches(r,symbol,source))
      return {...data,archiveMissing:true,result:{...r,status:symbol+' · '+source+' 尚无已存档案'}};
    if(!archiveMatches(r,symbol,source))
      throw Error('原始档案的证券、来源、口径或日期与本次查询不一致。');
    return data;
  }
  observe(capture,'核对原始历史',()=>readObservation(symbolValue(code),provider.value),
    {clearOnRead:true,render:receiptView,onSettled:()=>{workloadButton.hidden=false;}});
  const workloadButton=observe(capture,'核对队列计数',()=>request(ctx,'/api/research/stock-observation-status?view=workload'),{
    clearOnRead:true,render:data=>{
      const f=data.followups;
      if(data.ok!==true||data.scope!=='local-archive-counts'||data.triggerCertified!==false||data.exactlyOnce!==false||
         data.researchOnly!==true||data.canNotify!==false||data.canTrade!==false||
         !Number.isSafeInteger(data.asOf)||data.asOf<=0||data.due>data.queued||
         ![data.queued,data.running,data.done,data.failed,data.due,f?.pending,f?.completed,f?.unresolved,f?.due].every(x=>Number.isSafeInteger(x)&&x>=0)||
         data.total!==data.queued+data.running+data.done+data.failed||f.total!==f.pending+f.completed+f.unresolved||f.due>f.pending)
        throw Error('采集和复访计数未对齐');
      const block=n('div',undefined,'fy-stack');
      block.append(n('p',`采集待办 ${data.queued} · 已到期 ${data.due} · 运行 ${data.running} · 完成 ${data.done} · 失败 ${data.failed}`),
        n('p',`复访待办 ${f.pending} · 已到期 ${f.due} · 完成 ${f.completed} · 未知 ${f.unresolved}`),
        n('p',`截至 ${new Date(data.asOf).toLocaleString('zh-CN')} · 仅本实例归档，触发来源未认证，不保证仅执行一次。监控${data.monitorRunning?'运行中':'未运行'}`));
      return block;
    }});
  // Only the stock-specific view waits for its initial archive read. The
  // sources workbench has no initial selection and can read counts immediately.
  workloadButton.hidden=stockOnly;
  capture.body.addEventListener('input',()=>{workloadButton.hidden=false;},{once:true});
  observe(capture,'读取采集和复访队列',()=>request(ctx,'/api/research/stock-observation-status'),{clearOnRead:true});root.append(capture.body);
  if(stockOnly)return capture.body;
  let catalogue=[],chosen=new Set();const category=select([['industry','行业'],['concept','概念']]),search=input('search','',{placeholder:'名称或BK代码'}),choices=n('div',undefined,'fy-grid fy-signal-source-directory'),selected=n('p','已选 0 / 6','fy-signal-collection-receipt');selected.setAttribute('role','status');
  const sectors=workbench(ctx,'行业与概念取证','先读取板块目录，再明确选择最多六个板块。成员归属只属于本次观测，不回填历史。',[field('目录类别',category),field('搜索目录',search)]);
  const clearBoards=btn('清除已选板块',()=>{if(!chosen.size)return;chosen.clear();sectors.invalidate();renderChoices();},'quiet');
  sectors.body.insertBefore(choices,sectors.actions);sectors.body.insertBefore(selected,sectors.actions);sectors.body.insertBefore(clearBoards,sectors.actions);
  let shownBoards=[],matchingCount=0;
  function paintDirectoryScope(){const scope=directoryScopeReadout(shownBoards,chosen);selected.textContent='原目录 '+catalogue.length+' 条 · 当前匹配 '+matchingCount+' 条 · 展示 '+shownBoards.length+' 条（最多100） · 已选 '+scope.total+' / 6，当前未显示 '+scope.hidden+' 项';clearBoards.disabled=scope.total===0;}
  function renderChoices(){choices.replaceChildren();const matching=catalogue.filter(b=>b.category===category.value&&(!search.value||(b.name+' '+b.code).includes(search.value)));matchingCount=matching.length;shownBoards=matching.slice(0,100);for(const board of shownBoards){
    const key=board.category+':'+board.code,check=input('checkbox');check.checked=chosen.has(key);check.addEventListener('change',()=>{if(check.checked&&chosen.size>=6){check.checked=false;sectors.status.textContent='最多同时选择六个板块。';return;}if(check.checked)chosen.add(key);else chosen.delete(key);paintDirectoryScope();});choices.append(field(board.name+' · '+board.code,check));
  }paintDirectoryScope();}
  category.addEventListener('change',renderChoices);search.addEventListener('input',renderChoices);renderChoices();
  function sectorRender(data){
    const r=data.result||data,rows=Array.isArray(r.catalogue)?r.catalogue:arr(r.catalogue?.records);
    if(Object.hasOwn(r,'catalogue')){
      catalogue=rows.filter(b=>['industry','concept'].includes(b.category)&&/^BK\d{4}$/.test(b.code));
      const keys=new Set(catalogue.map(b=>b.category+':'+b.code));
      chosen=new Set([...chosen].filter(key=>keys.has(key)));renderChoices();
    }
    const failures=arr(r.catalogueFailures),session=renderSectorSession(data);
    if(!failures.length)return session?append(n('div',undefined,'fy-stack'),session,evidenceTree(r)):evidenceTree(r);
    const notice=n('p',sectorFailureText(r),'fy-note');
    notice.dataset.directoryFailure='true';
    return append(n('div',undefined,'fy-stack'),notice,session,evidenceTree(r));
  }
  async function captureDirectory(turn,body){
    try{
      const data=await request(ctx,'/api/research/public-sectors',body,turn.signal);
      const r=data?.result;
      checkSectorReceipt(r);
      const keys=rows=>rows.map(b=>b.category+'|'+b.code).sort().join(',');
      if(!r.archiveUsage.observations||!((r.changed===true&&r.reused===false)||(r.changed===false&&r.reused===true))||
         (body.directoryOnly?!r.directoryObservation:!r.current||keys(body.boards)!==keys(r.selection)))
        throw Error('采集回执与本次板块范围不符，请重新读取归档。');
      return data;
    }
    catch(error){if(turn.current())resetDirectory();throw error;}
  }
  // The original observation worker rejects concurrent capture. Do not queue
  // or replay writes. The user's click must follow this lane's release.
  const reading=n('p','正在读取已存板块，读取结束后可采集个股。','fy-note');
  reading.hidden=true;reading.setAttribute('role','status');capture.actions.append(reading);
  function resetDirectory(){
    catalogue=[];chosen.clear();renderChoices();
  }
  observe(sectors,'读取服务端已存板块',async turn=>{
    reading.hidden=false;
    try{
      const data=await request(ctx,'/api/research/public-sectors'),r=data?.result;
      const summary=savedSectorSummary(r);
      if(summary.empty)return {result:{status:'empty'},emptyDirectory:true};
      return data;
    }catch(error){
      if(turn.current())resetDirectory();
      throw error;
    }finally{reading.hidden=true;}
  },{clearOnRead:true,auto:true,render:data=>{
    if(data.emptyDirectory){
      resetDirectory();
      return n('p','本机尚未保存东方财富行业或概念目录。收盘行业摘录单独展示，不代替完整目录。','fy-note');
    }
    const r=data.result;
    return append(n('div',undefined,'fy-stack'),
      n('p','已存观察 '+r.archiveUsage.observations+' 版 · 归档选择 '+(r.selection.map(b=>b.code).join('、')||'暂无')+
        ' · 已封存 '+r.historyCoverage.frozenDailyCount+' 个交易日','fy-note'),sectorRender(data));
  }});
  if(!ctx.readOnlyPreview)observe(sectors,'联网获取板块目录',turn=>captureDirectory(turn,{directoryOnly:true}),{render:sectorRender,clearOnRead:true});
  if(!ctx.readOnlyPreview)observe(sectors,'采集已选板块',turn=>{if(!chosen.size)throw Error('请先从目录选择板块。');return captureDirectory(turn,{boards:[...chosen].map(value=>{const [category,code]=value.split(':');return {category,code};})});},{render:sectorRender,clearOnRead:true});root.append(sectors.body,closeSectorArchive(ctx));return root;
}
function memory(ctx){
  const root=n('div',undefined,'fy-stack'),code=symbolInput(ctx),sector=input('text','',{placeholder:'BK1234',maxlength:'6'}),day=input('date'),memory=workbench(ctx,'个股研究记忆','读取原判断和版本记录。公开上下文需向东财采集所选日期的资料。',[field('证券代码',code),field('板块代码（可选）',sector),field('证据日期（可选）',day)]);
  let publicContext=null;
  memory.action('读取已归档记忆',()=>request(ctx,'/api/research/stock-memory?symbol='+symbolValue(code)),{render:data=>{
    const r=data.result||data;if(r.symbol!==code.value.trim())throw Error('返回股票与所选对象不一致。');return evidenceTree(r);
  },kind:'primary'});
  const imported=importEvidence('带来源和原始时点的联动证据',2*1024*1024),persist=input('checkbox'),linkedStudy=workbench(ctx,'市场、板块与个股联动','独立证据共同支持研究；不改变原始生产排名。保存研究需要显式选择。',[imported.element,field('保存本次研究版本',persist)]);
  root.append(memory.body);
  if(ctx.readOnlyPreview)return root;
  root.append(linkedStudy.body);
  function clearContext(){publicContext=null;linkedStudy.invalidate();}
  for(const el of [code,sector,day])for(const event of ['input','change'])el.addEventListener(event,clearContext);
  function selection(){
    const symbol=symbolValue(code,true),sectorCode=sector.value.trim(),date=day.value;
    if(sectorCode&&!/^BK\d{4}$/.test(sectorCode))throw Error('板块代码需要BK加四位数字。');
    return {symbol,sectorCode,date};
  }
  function checkContext(c,{symbol,sectorCode,date}){
    if(symbol&&c?.stockFlow?.symbol!=null&&c.stockFlow.symbol!==symbol)throw Error('资金证据不是当前股票。');
    if(sectorCode&&c?.sectorFlow?.sectorCode!==sectorCode)throw Error('缺少所选板块的同源证据，请重新读取公开上下文。');
    if(date&&c&&c.tradeDate!==date)throw Error('公开上下文实际日期与所选日期不一致。');
  }
  memory.action('读取公开上下文',async turn=>{
    clearContext();
    const selected=selection(),{symbol,sectorCode,date}=selected;
    const data=await request(ctx,'/api/research/public-context',{...(symbol?{symbol}:{}),...(sectorCode?{sectorCode}:{}),...(date?{date}:{})});
    if(!turn.current())throw Error('研究对象已变化，请重新读取。');
    const context=data.result||data;
    checkContext(context,selected);
    if(context?.source!=='eastmoney'||context.researchOnly!==true||context.canTrade!==false||
      context.canNotify!==false||symbol&&context.stockFlow?.symbol!==symbol||
      sectorCode&&context.sectorFlow?.sectorCode!==sectorCode)
      throw Error('公开上下文与所选证券、板块或来源不一致。');
    if(!context.tradeDate||!Number.isSafeInteger(context.retrievedAt)||context.retrievedAt<=0||context.retrievedAt>Date.now())throw Error('公开上下文缺少实际交易日或采集时点，未用于联动。');
    const flows=[['市场',context.marketFlow],...(symbol?[[symbol,context.stockFlow]]:[]),...(sectorCode?[[sectorCode,context.sectorFlow]]:[])];
    const missingFlows=flows.filter(([,flow])=>!arr(flow?.records).some(r=>r.tradeDate===context.tradeDate&&Number.isFinite(r.mainNetInflow))).map(([name])=>name);
    linkedStudy.invalidate();publicContext=context;
    return {result:context,archive:data.archive,missingFlows};
  },{clearOnRead:true,render:data=>{
    const c=data.result;
    return box('公开资金核对 · '+c.tradeDate,'东财按订单大小估算，采集时间不代表源发布时间。',
      facts([['采集时点',clock(c.retrievedAt)],['同日主力净额缺项',data.missingFlows.join('、')||'未见缺项'],['归档指纹',data.archive?.hash]]),
      dataTable([['范围',r=>r[0]],['来源末日',r=>r[1]?.lastTradeDate||'未知'],['同日净额（元）',r=>arr(r[1]?.records).find(v=>v.tradeDate===c.tradeDate)?.mainNetInflow??'待核对']],
        [['市场',c.marketFlow],...(c.stockFlow?.symbol?[[c.stockFlow.symbol,c.stockFlow]]:[]),...(c.sectorFlow?.sectorCode?[[c.sectorFlow.sectorCode,c.sectorFlow]]:[])]),
      detail('原始记录和采集异常',evidenceTree(c)));
  }});
  async function analyze(turn,observe){
    const selected=selection(),useFile=!observe&&imported.chosen();
    if(!useFile&&!selected.symbol)selected.symbol=researchCode(ctx);
    const x=useFile?null:await readAutomatic(ctx,selected.symbol,publicContext?.retrievedAt);
    const payload=x?{schemaVersion:1,asOf:x.asOf,tradeDates:x.tradeDates,stocks:[x.stock]}:await imported.read();
    if(!turn.current())throw Error('研究对象已变化，请重新读取。');
    if(payload.schemaVersion!==1||!Number.isSafeInteger(payload.asOf)||!Array.isArray(payload.tradeDates)||!Array.isArray(payload.stocks))throw Error('需要schemaVersion:1、asOf、tradeDates和stocks原始字段。');
    const symbols=payload.stocks.map(s=>s?.symbol??s?.code);
    if(selected.symbol&&!symbols.includes(selected.symbol))throw Error('联动证据不含当前股票，请核对代码或重新导入。');
    if(selected.date&&payload.stocks.some(s=>s?.bars?.at(-1)?.date!==selected.date))throw Error('日线截止日与所选日期不一致，请导入对应日期的证据。');
    if(!Object.hasOwn(payload,'publicContext'))payload.publicContext=publicContext??x?.publicContext;
    const context=payload.publicContext;
    checkContext(context,selected);
    if(context?.stockFlow?.symbol&&!symbols.includes(context.stockFlow.symbol))throw Error('资金证据与研究范围不一致。');
    if(context&&(!Number.isSafeInteger(context.retrievedAt)||context.retrievedAt>payload.asOf))throw Error('公开上下文在研究截点尚不可知，请使用当时已取得的证据。');
    payload.persist=!observe&&persist.checked;
    if(selected.date)payload.selectedDay=selected.date;
    else delete payload.selectedDay;
    let r;
    try{r=await request(ctx,'/api/research/linked-intelligence',payload);}
    catch(error){
      if(error.name==='TimeoutError'||error.body?.code==='LINKED_TIMEOUT'||/超过时限|超时/.test(error.message))
        throw Error(payload.persist?'联动研究超时，保存状态未知，请先读取已归档记忆。':'联动研究超时，尚未取得本次结果。');
      throw error;
    }
    const failed=verifyLinkedStudy(r.result,payload);
    if(observe)return {result:{...automaticSummary(x),linkage:r.result}};
    return {...r,failed};
  }
  linkedStudy.action('分析联动证据',turn=>analyze(turn,false),{kind:'primary',clearOnRead:true,
    resultIssue:data=>data.failed.length?'未确认保存 '+data.failed.join('、')+'，请先核对已归档记忆。':''});
  linkedStudy.action('查看当前联动观察',turn=>analyze(turn,true),{archive:'linkage',clearOnRead:true});
  return root;
}
// Consume the existing bounded source attempts separately from event evidence.
function newsRetrievalView(c,asOf,now){
 const unknown=()=>n('p','原快讯抓取范围未知；没有诊断不能解释为没有新闻或风险。','fy-note');
 if(c?.schemaVersion!==1||c.sourceId!=='eastmoney-fast-news'||c.scope!=='two-configured-fast-news-columns-only'||c.asOf!==asOf||
  !Number.isSafeInteger(c.observedAt)||c.observedAt>now||c.completeWebsiteCoverage!==false||c.completeMarketCoverage!==false||
  c.historicalCoverageCertified!==false||c.absenceClaim!==null||c.researchOnly!==true||c.canTrade!==false||c.canNotify!==false||
  !Array.isArray(c.attempts)||c.attempts.length>32||c.attempts.some(a=>!a||![101,104].includes(a.column)||!Number.isSafeInteger(a.requestedAt)||!Number.isSafeInteger(a.finishedAt)||a.requestedAt<=0||a.finishedAt<a.requestedAt||a.finishedAt>asOf))return unknown();
 const count=v=>Number.isSafeInteger(v)&&v>=0?v:'未知';
 const states={'recent-attempts':'已有保留尝试',unknown:'历史诊断未知','invalid-snapshot':'旧诊断快照未通过核验'};
 const statuses={'returned-rows':'返回原行','returned-empty-array':'本次返回空数组','schema-unavailable':'结构不可用','transport-failed':'传输失败','provider-restricted':'供应商受限','budget-rejected':'预算拒绝'};
 const output=detail('原快讯抓取范围及失败',n('p','仅原101/104两个快讯栏目；逻辑页尝试不是物理HTTP次数、受理凭据、全站或全市场覆盖。','fy-note'),
  facts([['诊断状态',states[c.status]||'未知'],['截点内逻辑尝试',count(c.counts?.visible)],['返回原行（含重复）',count(c.counts?.returnedRows)],['失败逻辑页',count(c.counts?.failedPages)],
   ['持久化状态',c.persistence?.status==='snapshot-confirmed'?'有界快照写入确认，非不可变历史证明':c.persistence?.status==='memory-not-confirmed'?'内存观察，落盘未确认':'未知'],['原最大保留条数',32],['完整历史认证','否；旧缺失及裁剪范围未知']]));
 output.dataset.newsRetrieval='true';
 for(const a of c.attempts)output.append(facts([['原栏目 / 页序',String(a.column)+' / '+String(a.pageOrdinal)],['原开始',clock(a.requestedAt)],['原结束',clock(a.finishedAt)],
  ['本次结果',statuses[a.status]||'未知'],['本次返回原行',count(a.returnedRows)],['原错误分类',a.errorCode||'无分类，不等于独立成功证明']]));
 return output;
}
function evidence(ctx){
  const code=symbolInput(ctx),cutoff=input('datetime-local',''),w=workbench(ctx,'原文证据室','发布、接收、修订与撤稿分别留痕；来源摘要与完整原文不混淆。',[field('证券代码（留空查看全部）',code),field('历史截点（北京时间，留空查看当前）',cutoff)]);
  cutoff.step='0.001';let offset=0,anchor=null,anchorHead,requestedAsOf=null,replayController=null;
  const clear=()=>{offset=0;anchor=null;anchorHead=undefined;requestedAsOf=null;replayController?.abort();w.output.replaceChildren();};
  for(const control of [code,cutoff])control.addEventListener('input',clear);
  function fetchPage(){const now=Date.now(),asOf=anchor??replayTime(cutoff.value,now);
    if(!Number.isSafeInteger(asOf)||asOf<=0||asOf>now)throw Error('历史截点无效');
    requestedAsOf=asOf;replayController?.abort();
    const q=new URLSearchParams({asOf:String(asOf),offset:String(offset),limit:'50'});
    if(code.value.trim())q.set('symbol',symbolValue(code));w.output.replaceChildren();return request(ctx,'/api/research/news-evidence?'+q);
  }
  const read=w.action('读取新闻与公告证据',fetchPage,{kind:'primary',render:data=>{
    const r=data.result||data,root=n('div',undefined,'fy-stack'),s=r.summary||{};
    const now=Date.now(),asOf=r.asOf;
    const symbol=code.value.trim()||null;
    if(ctx.role!=='edit'||ctx.canEdit===false||data.ok!==true)throw Error('未能核对原文证据访问权限或读取回执。');
    const projection=projectNewsPage(r,{asOf:requestedAsOf,now,symbol,offset,limit:50,expectedHead:anchorHead});
    anchor=asOf;anchorHead=r.headHash;
    if(cutoff.value)root.append(n('p','历史研究截点 '+evidenceClock(asOf)+'；仅显示当时已归档的返回范围内版本。不是完整历史，不能用于下单。','fy-note'));
    else root.append(metrics([['最新归档版本',s.currentEvents??'未知'],['已撤稿',s.retractedEvents??'未知'],['来源完整（未独立核实）',s.eligibleForResearchSupport??'未知'],['未知证据',s.unknownEvents??'未知']]));
    root.append(newsRetrievalView(r.retrievalCoverage,asOf,now));
    root.append(n('p',projection.missing.join('；'),'fy-muted'));
    if(projection.status==='unknown')return root;
    for(const event of projection.rows){
      const row=event.row;
      const e=row.evidence||{},card=box(e.title||'无标题',val(e.source)+' · '+event.revisionStatus,facts([['正文范围',e.bodyScope==='provider-summary'?'摘要或节选':'导入原文，未独立核实'],['发布',e.publishedAt%1000?evidenceClock(e.publishedAt):clock(e.publishedAt)],['接收',evidenceClock(e.receivedAt)],['归档可知时间',evidenceClock(event.knownAt)],['原文凭证',typeof row.eventHash==='string'&&/^[0-9a-f]{64}$/.test(row.eventHash)?row.eventHash.slice(0,12):'待核验'],['修订/撤稿',event.revisionAt%1000?evidenceClock(event.revisionAt):clock(event.revisionAt)],['证券主体',event.subjects.join('、')],['正式披露',event.formalDisclosure],...(!event.indexAdjustment?[['生效日期（原文声明，非核验时点）',event.effectiveDate?event.effectiveDate+' · '+event.effectiveQuote:'未知']]:[]),...(!event.capitalActivity?[['原文金额字样（非核定金额）',event.amounts.join('、')||'未知']]:[]),['修订链',event.chainComplete?'返回范围内连续':'不完整']]));
      if(arr(event.missing).length)card.append(n('p','待核验事项：'+arr(event.missing).join('；')+'。影响：本条仍需原证据核对，不能据此确认买卖依据。','fy-note'));
      const financial=row.financialReview,flow=financial?.freeCashflow;
      if(flow&&financial.symbol===e.securities[0]&&flow.code===financial.symbol&&flow.recordedAt===event.knownAt&&flow.recordedAt<=asOf){
        card.append(detail('披露口径自由现金流',facts([
          ['合并报表期间',flow.accountingPeriod.start+' 至 '+flow.accountingPeriod.end],
          ['经营活动现金净额（元）',flow.operatingCashCny],['购建长期资产支付的现金（元）',flow.capexCashCny],
          ['两项相减（元）',flow.valueCnyDecimal],['原表页码',flow.cellLocations.map(c=>c.page).join('、')],
          ['归档时点',evidenceClock(flow.recordedAt)],['行业与资本开支质量','需结合同业及季节性核验']
        ])));
      }
      const comparable=financial?.statementComparability;
      if(comparable&&financial.symbol===e.securities[0]&&comparable.knownAt===event.knownAt&&comparable.knownAt<=asOf&&arr(comparable.pairs).length){
        const names={'net-profit':'净利润','parent-net-profit':'归母净利润','operating-cash-flow':'经营现金流净额','long-lived-asset-cash-purchases':'购建长期资产支付现金',revenue:'营业收入'};
        const missing={entityId:'主体连续性',consolidationScopeId:'合并范围',basisVersion:'会计基础版本',restated:'重述状态',declaredPublicationDay:'来源披露日',exactNumericValue:'可精确比较的数值'};
        const panel=detail('两期财报可比性 · 未认证',n('p',comparable.note,'fy-note'));
        for(const pair of arr(comparable.pairs)){
          const a=pair.left||{},b=pair.right||{};
          panel.append(detail((names[pair.metric]||pair.metric)+' · 两列原值',facts([
            ['原表前期',a.periodStart+' 至 '+a.periodEnd],['前期列金额（元）',a.valueCnyDecimal],['前期列原报单位',a.reportedUnit],['前期列原表页码',a.cellLocation?.page],
            ['原表本期',b.periodStart+' 至 '+b.periodEnd],['本期列金额（元）',b.valueCnyDecimal],['本期列原报单位',b.reportedUnit],['本期列原表页码',b.cellLocation?.page],
            ['同比与单季衍生值','未知；不以同一 PDF 上期列推定可比'],['待补证',arr(pair.missing).map(k=>missing[k]||k).join('、')],['这些列的首次本地可知时间',clock(comparable.knownAt)]])));
        }
        card.append(panel);
      }
      const disclosure=financial?.disclosureReview;
      if(disclosure&&disclosure.symbol===e.securities[0]&&disclosure.knownAt===event.knownAt&&disclosure.knownAt<=asOf&&
        disclosure.sourceRevisionId===e.sourceRevisionId&&disclosure.sourceUrl===e.url&&disclosure.claimVerified===false){
        const coverage=disclosure.coverage||{},pages=typeof e.body==='string'?e.body.split('\f'):[];
        const bound=ref=>Number.isInteger(ref?.page)&&ref.page>0&&ref.page<=pages.length&&Number.isInteger(ref.start)&&Number.isInteger(ref.end)&&
          ref.start>=0&&ref.end>ref.start&&ref.end<=pages[ref.page-1].length&&pages[ref.page-1].slice(ref.start,ref.end)===ref.excerpt;
        const reading=box('财报与公告原文核对','仅已归档 PDF 文本层的阅读定位；不构成已核实财务结论',facts([
          ['已取得 PDF 页数',coverage.importedPdfPages],['可知时间',clock(disclosure.knownAt)],
          ['视觉与扫描区域','完整性未知；本次未执行 OCR'],
          ['正文与附件',coverage.attachments==='referenced-not-resolved'?'发现附件引用，尚未核验附件是否齐全':'附件完整性未知'],
          ['未检索到段落','不代表未披露、无风险或网络检索完整']]),n('p',arr(disclosure.limitations).join('；'),'fy-note'));
        if(coverage.excerptsTruncated)reading.append(n('p','本次原文片段达到展示上限，请打开完整来源继续核对。','fy-note'));
        const chain=disclosure.forecastChain;
        if(chain&&Number.isSafeInteger(chain.knownAt)&&chain.knownAt<=asOf){
          const states={'root-source':'原始预告材料，原文未指向其他版本','source-reference-linked':'按原文明示编号关联，未经独立认证',
            'incomplete-source-chain':'原件、期间或明确关联缺失','conflicting-source-chain':'编号、期间或时间顺序冲突，停止采信','budget-exceeded':'本次关联范围超出预算，未给结论'};
          const types={forecast:'业绩预告','revised-forecast':'预告修正',flash:'业绩快报','financial-report':'正式报告字样'};
          const links=box('业绩预告原文关联',states[chain.status]||'关联未核实',facts([
            ['本材料公告编号',chain.announcementNumber||'未知'],['材料阶段',types[chain.documentStage]||'未知'],
            ['原文明确期间',chain.accountingPeriod?chain.accountingPeriod.start+' 至 '+chain.accountingPeriod.end:'未知，不由季度标题推定单季或累计'],
            ['全部所需材料可知时间',clock(chain.knownAt)],['跨版本兑现与预期差','未计算，关联不代表口径可比或业绩兑现']]));
          for(const ref of arr(chain.periodLocations))if(bound(ref))links.append(detail('第 '+ref.page+' 页 · 期间原文',n('p',ref.excerpt)));
          for(const [field,label]of [['forecastValue','本次预告原文金额（元）'],['flashValue','快报原文金额（元，未经审计认证）'],['realizedProfit','正式报表披露金额（元，未经独立认证）']]){
            const value=chain[field],period=chain.accountingPeriod;
            if(!value||value.claimVerified!==false||value.metric!=='parent-net-profit'||value.unit!=='CNY'||value.knownAt>asOf||
              !period||value.accountingPeriod?.start!==period.start||value.accountingPeriod?.end!==period.end||
              !arr(value.locations).length||!arr(value.locations).every(bound))continue;
            const amount=value.valueKind==='range'?value.lowerCnyDecimal+' 至 '+value.upperCnyDecimal:value.exactValueCnyDecimal;
            links.append(detail(label,facts([['归母净利润原文值',amount],['数值类型',value.valueKind==='range'?'原文范围，不取中位数':'原文精确值，含明确零值'],
              ['明确会计期间',period.start+' 至 '+period.end],['来源页码',value.locations.map(ref=>ref.page).join('、')],
              ['独立认证与收益','未认证，不等于模拟或实盘收益'],['预期差与中位数','未计算，不把披露变化称为真正预期差']]),
              ...value.locations.map(ref=>detail('第 '+ref.page+' 页 · 金额原文',n('p',ref.excerpt)))));
          }
          for(const ref of arr(chain.references)){
            if(!bound(ref.location))continue;
            const one=detail('原文引用 '+ref.number,n('p',ref.location.excerpt),facts([
              ['页码',ref.location.page],['本地对应版本',ref.eventHash||'未关联'],['关联状态',ref.status==='source-linked'?'同股、明确期间和唯一编号匹配；仍未核实':'缺失或冲突，不采信'],
              ['对应材料可知时间',ref.knownAt?clock(ref.knownAt):'未知']]));
            if(ref.eventHash&&ref.sourceUrl)one.append(linked('查看对应原文',ref.sourceUrl));links.append(one);
          }
          reading.append(links);
        }
        const stages={plan:'计划字样',intention:'意向字样','not-executed':'未实施字样','in-progress':'尚未实施完毕字样','conflicting-source-words':'原文声明冲突或更正，待核','reported-execution':'已披露执行字样',cancelled:'取消或终止字样',
          'contract-signed':'合同签订字样','revenue-recognized':'收入确认字样','cash-received':'现金回收字样','context-only':'上下文，进展未知',
          'reported-audit-opinion':'审计意见原文声明，未认证','reported-going-concern-statement':'持续经营原文声明，未认证','reported-emphasis-statement':'强调事项原文声明，未认证',
          'reported-concentration-ratio':'集中比例原文声明，未认证','reported-impairment-statement':'减值原文声明，未认证',
          'reported-commitment-statement':'承诺完成情况原文声明，未认证','reported-estimate-statement':'估计变更原文声明，未认证'};
        const subjects={'issuer-declared':'公司自述，主体待核','related-party':'涉及子公司或关联方，不能归属发行人',unknown:'主体未知'};
        for(const section of arr(disclosure.sections)){
          if(!bound(section.heading)||!arr(section.excerpts).every(bound))continue;
          const excerpts=arr(section.excerpts).map((ref,i)=>{
            const statement=section.statements?.[i]||{},auditTypes={unqualified:'无保留意见字样',qualified:'保留意见字样',adverse:'否定意见字样',disclaimer:'无法表示意见字样'};
            const declared=value=>value===true?'原文明确提及，未认证':value===false?'原文明确否认，不代表无风险':'未知';
            const audit=section.taskId==='C01'?[['原文声明的意见类型',auditTypes[statement.auditOpinionType]||'未知'],
              ['该段明示期间',statement.auditPeriod?statement.auditPeriod.year+'年度':'未知'],['强调事项段声明',declared(statement.emphasisMatter)],
              ['持续经营重大不确定性声明',declared(statement.goingConcernUncertainty)],['审计结论认证','未知；完整审计件及外部核验未完成']]:[];
            const c=section.taskId==='C04'&&statement.concentrationStatement;
            const ratio=c?[['原文声明的集中比例',c.ratioPctDecimal+'%（百分比，非金额）'],['该段明示年度',c.period.year+'年度'],
              ['分子口径（材料声明）',c.numerator],['分母口径（材料声明）',c.denominator],['关联方比例与名单核实','未知；未提及不等于零'],
              ['主体及会计范围认证','未认证；不自动形成集中风险结论']]:[];
            const loss=section.taskId==='C06'&&statement.impairmentStatement,commitment=section.taskId==='C06'&&statement.commitmentStatement,
              estimate=section.taskId==='C06'&&statement.estimateChangeStatement;
            const c06=loss?[['减值类别（原文字样）',{'goodwill-impairment':'商誉减值','asset-impairment':'资产减值','credit-impairment':'信用减值'}[loss.metric]||'未知'],
              ['该段明示年度',loss.period.year+'年度'],['原文动作',{'recognition-declared':'计提声明','reversal-declared':'资产冲回或转回声明','nonrecognition-declared':'明确未计提，金额未知'}[loss.operation]||'未知'],
              ['减值原文金额（元）',loss.amountCnyDecimal??'未知；未计提不等于零金额'],['原文金额符号','按来源保留；不据负号推定冲回'],
              ['净额、损益影响与会计认证','未知，不计算净额或风险分，不据此认定财务异常']]:commitment?[['业绩承诺原文状态',commitment.status==='completed-declared'?'已完成字样，未认证':'未完成字样，未认证'],
              ['该段明示年度',commitment.period.year+'年度'],['承诺合同、责任主体与审计结论','未知，不由完成字样补齐']]:estimate?[['重大会计估计变更声明',estimate.occurred===true?'发生字样，未认证':estimate.occurred===false?'未发生字样，未认证':'未知'],
              ['该段明示年度',estimate.period.year+'年度'],['生效时点、损益影响与审计结论','未知，不从年度或措辞推算']]:[];
            return detail('第 '+ref.page+' 页 · 原文片段 '+(i+1),n('p',ref.excerpt),facts([
              ['来源页码',ref.page],['提取字符区间',ref.start+'–'+ref.end],['本页文本指纹',ref.pageTextHash],
              ['主体范围',subjects[statement.subjectRole]||'未知'],['原文进展',stages[statement.stage]||'未知'],...audit,...ratio,...c06,
              ['金额、比例及经营结论','未核实，不由段落自动认定']]));
          });
          const sectionDetail=detail(section.label+' · 原文待核',n('p','原文标题：'+section.heading.excerpt+'（第 '+section.heading.page+' 页）','fy-muted'),
            ...(excerpts.length?excerpts:[n('p','未取得可展示的对应段落，不代表没有披露。','fy-note')]));
          const segment=section.taskId==='C03'&&section.segmentTable;
          if(segment?.status==='reported-table-clues'&&segment.unit==='CNY'&&segment.claimVerified===false&&arr(segment.headerLocations).length===4&&segment.headerLocations.every(bound)){
            const table=detail('同页分部表 · 原文金额，未认证',facts([
              ['表内明确年度',segment.period.year+'年度'],['表内声明会计范围',segment.scope==='consolidated'?'合并口径，未独立核实':'母公司口径，未独立核实'],
              ['原单位与展示单位',segment.reportedUnit+' → 人民币元'],['分部加总、增长与贡献','未计算；抵销、合计和业务行分别保留']]),
              n('p','原始金额不等于经核实的业务事实；差额毛利仅为收入减成本，不能当净利润。','fy-note'));
            for(const row of arr(segment.rows)){
              if(!row.locations||!Object.values(row.locations).every(bound))continue;
              const roles={segment:'业务披露行',elimination:'内部抵销披露行','reported-total':'报告合计行（不自动加总）'},computed=row.computedGrossProfit,
                gross=computed?.kind==='program-computed-difference'&&computed.formula==='revenue-minus-cost'&&arr(computed.inputLocations).length===2&&computed.inputLocations.every(bound)?computed.valueCnyDecimal:'未知';
              table.append(detail(row.label+' · '+(roles[row.role]||'口径未知'),facts([
                ['营业收入原文值（元）',row.revenueCnyDecimal??'未知'],['营业成本原文值（元）',row.costCnyDecimal??'未知'],['程序差额毛利（元，非净利润）',gross],
                ['来源页码',row.locations.label.page]]),...Object.entries(row.locations).map(([key,ref])=>n('p',({label:'原行名',revenue:'收入原列',cost:'成本原列'}[key]||'原列')+'：'+ref.excerpt+'（第 '+ref.page+' 页，字符 '+ref.start+'–'+ref.end+'）'))));
            }
            sectionDetail.append(table);
          }else if(section.taskId==='C03')sectionDetail.append(n('p','同页分部表口径未知；需要本表主体、年度、币种单位和唯一列对应，未从其他报表补齐。','fy-note'));
          reading.append(sectionDetail);
        }
        if(!arr(disclosure.sections).length)reading.append(n('p','本次没有受支持的章节；请核对原文和检索范围。','fy-note'));
        if(e.url)reading.append(linked('打开 PDF 原文逐页核对',e.url));
        card.append(reading);
      }
      const adjustment=event.indexAdjustment;
      if(adjustment){
        const states={'future-date':'计划日期未到','date-reached-unverified':'已到计划日期，实施未核实','date-passed-unverified':'已过计划日期，实施未核实','unknown-date':'计划日期不明确','manual-review':'存在澄清或计划变更，待复核',inactive:'该截点不作为有效计划'};
        const panel=box('指数调样计划',states[adjustment.status]||'未知',facts([
          ['公告日期（材料声明）',adjustment.announcementDate||'未知；不补发布时间'],
          ['计划生效',adjustment.plannedDate?adjustment.plannedDate+' · '+(adjustment.phase==='after-close'?'收市后，未提供具体时分':'仅日期，时分未知'):'未知或冲突'],
          ['本页研究截点',evidenceClock(asOf)],['实际实施与成交','未核实'],['权重、跟踪规模与配置金额','未知']]),n('p',adjustment.note,'fy-note'));
        if(adjustment.status==='inactive')panel.append(n('p',arr(event.securityIdentity?.inactiveReasons).map(x=>x.label).join('；'),'fy-note'));
        for(const table of adjustment.tables)panel.append(box(table.indexName+' · 名单节选',table.status==='source-excerpt'?'材料列头方向，未核实完整名单':'列头、行或关联不完整，方向未知',
          facts([['计划调出',table.removals.map(x=>x.symbol+' '+x.name).join('、')||'未知'],['计划调入',table.additions.map(x=>x.symbol+' '+x.name).join('、')||'未知']])));
        card.append(panel);
      }
      const capital=event.capitalActivity;
      if(capital){
        const actions={buyback:'回购',increase:'增持',disposal:'减持',unlock:'解禁'};
        const states={'source-claims':'材料声明，未独立核实','ambiguous-subject':'证券或事项主体不明确','manual-review':'日期、状态或材料存在冲突，待复核',inactive:'该截点已停用，仅供历史核对'};
        const roles={plan:'计划条件',cumulative:'累计执行声明',period:'本期执行声明',reported:'已披露执行（本期口径未确认）','not-executed':'未实施声明（不计作执行）','mixed-or-unknown':'同段混合或口径未知'};
        const measures={money:'资金字样',price:'每股价格',shares:'股份数量',ratio:'比例',duration:'期限字样'};
        const completion={completed:'材料称已实施完毕','in-progress':'材料称尚未实施完毕',conflict:'材料状态冲突',unknown:'未知'};
        const panel=box('股份与资金事项',val(actions[capital.action])+' · '+(states[capital.status]||'未知'),facts([
          ['材料证券',capital.issuerSymbol||'未绑定'],['材料落款日（非发布时刻）',capital.documentDate||(capital.documentDateStatus==='conflict'?'日期冲突，待核对':'未知')],
          ['已披露执行区间（仅日期）',capital.executionPeriod?capital.executionPeriod.start+' 至 '+capital.executionPeriod.end:capital.executionPeriodStatus==='conflict'?'区间冲突，待核对':'未知，未由其他日期补全'],
          ['报告截止日（材料声明）',capital.reportedThrough||'未知或冲突'],
          ['方案状态（未独立核实）',completion[capital.sourceCompletion]||'未知'],['本期增量推算','未计算，不能对累计值直接相加或差分'],['当日市场净流量','未知']]),n('p',capital.note,'fy-note'));
        if(capital.status==='inactive')panel.append(n('p',arr(event.securityIdentity?.inactiveReasons).map(x=>x.label).join('；'),'fy-note'));
        if(capital.timeWarnings?.length)panel.append(n('p',capital.timeWarnings.join('；'),'fy-note'));
        if(capital.truncated)panel.append(n('p','本次展示范围受限，请核对正文；未提取部分不视为零。','fy-note'));
        for(const row of capital.rows)panel.append(box(roles[row.role]||'口径未知',row.feeBasis==='excludes-fees'?'材料金额不含费用':'费用口径未知',
          facts(row.quantities.map(x=>[(x.bound==='lower'?'下限 · ':x.bound==='upper'?'上限 · ':'')+(measures[x.measure]||'数量字样'),x.text+' '+x.unit+(x.measure==='money'||x.measure==='price'?' · '+({CNY:'人民币',HKD:'港币'}[x.currency]||'币种未核实'):'')])),detail('查看材料口径片段',n('p',row.quote))));
        card.append(panel);
      }
      const identity=event.securityIdentity;
      const inactiveLabel=arr(identity?.inactiveReasons).map(x=>x.label).filter(x=>typeof x==='string'&&x).join('；')||'使用条件未确认，待核对';
      if(identity?.rows.some(x=>x.type||x.typeConflict||x.status==='conflict'))card.append(box('证券类型线索','原文声明，正式证券身份未核实',
        facts(identity.rows.map(x=>[x.symbol,x.label+' · '+(x.status==='inactive'?inactiveLabel:({conflict:'冲突待核对','manual-review':'需人工复核','source-claim':'原文字样',unknown:'未知'}[x.status]||'未知'))])),
        n('p',identity.note,'fy-note'),detail('查看类型原文片段',...identity.rows.filter(x=>x.quotes.length).map(x=>n('p',x.symbol+' · '+x.quotes.join('；'))))));
      card.append(detail('分析线索与待核实事项',facts(event.clues.map(x=>[x.label,x.quote])),n('p',event.missing.join('；'),'fy-muted'),n('p','关键词仅供核对，不代表利好、利空或执行资格。','fy-note')));
      if(e.url)card.append(linked('查看原始来源',e.url));
      card.append(detail('正文与版本链',n('p',e.body||'正文缺失'),facts([['版本',row.sequence],['原文指纹',e.bodyHash],['前版',e.supersedes],['不确定性',arr(e.uncertainty).join('；')]]),
        ...event.versions.slice(0,-1).reverse().map(prior=>detail('前版 '+prior.sequence+' · '+clock(prior.recordedAt),n('p',prior.evidence.title),n('p',prior.evidence.body||'正文缺失'),facts([['发布',clock(prior.evidence.publishedAt)],['接收',clock(prior.evidence.receivedAt)],['修订',clock(prior.evidence.firstObservedEditionRevisedAt??prior.evidence.revisedAt)],['原文指纹',prior.evidence.bodyHash],['原始来源',prior.evidence.source]]),prior.evidence.url?linked('前版原始来源',prior.evidence.url):null))));root.append(card);
    }
    if(!projection.rows.length)root.append(empty('尚无该截点可展示的归档事件','没有新闻证据不代表没有风险。'));
    root.append(toolbar(btn('刷新至最新',()=>{cutoff.value='';clear();read.click();}),...(offset>0?[btn('上一页',()=>{offset=Math.max(0,offset-50);read.click();})]:[]),
      ...(Number.isSafeInteger(r.nextOffset)?[btn('更早版本',()=>{offset=r.nextOffset;read.click();})]:[]),n('p','截点 '+evidenceClock(asOf)+' · 版本 '+(r.total??'未知')+' 条','fy-muted')));
    if(/^\d{6}$/.test(code.value)){replayController=new AbortController();root.append(createResearchReplay(ctx,{symbol:code.value,asOf,memory:ctx.viewMemory,signal:replayController.signal}));}
    return root;
  }});
  if(ctx.signal){ctx.signal.addEventListener('abort',clear,{once:true});globalThis.addEventListener('offline',()=>{w.invalidate();clear();w.status.textContent='连接已离线，私有新闻及回放已清空，请重新读取。';},{signal:ctx.signal});}
  if(ctx.role!=='edit')return w.body;
  const templates=createCommandSelection(ctx,{templatesOnly:true});
  if(ctx.canEdit&&!ctx.readOnlyPreview&&globalThis.location?.hash==='#/lab/evidence?focus=templates'){
    templates.open=true;
    requestAnimationFrame(()=>{if(templates.isConnected)templates.scrollIntoView({block:'center'});});
  }
  return fyNode('div',{class:'fy-stack'},createEvidenceGapPanel(ctx),w.body,templates);
}
function models(ctx){
  const root=n('div',undefined,'fy-stack'),search=input('search','',{placeholder:'名称、任务、许可或运行条件'}),category=select([['','所有任务']]),adoption=select([['','所有状态'],['implemented','已采用设计'],['candidate','待实测'],['reference-only','参考']]),cards=n('div',undefined,'fy-grid fy-signal-model-cards'),comparison=n('div',undefined,'fy-grid fy-signal-model-compare'),status=n('output','正在读取公开资料目录…','fy-note');status.setAttribute('role','status');
  let catalogue=null,selected=new Set(),initialContext=true;
  const names={language:'推理与语言',forecast:'时序预测','finance-text':'金融文本',workflow:'研究流程',interface:'交互设计',runtime:'运行调度',evaluation:'验证评测',data:'数据证据'};
  const summary=n('div',undefined,'fy-grid fy-signal-model-summary');
  const compareCount=n('p','已选 0 / 3 项 · 未运行模型','fy-signal-result-scope');
  const compareJump=btn('查看已选对照',()=>{comparison.scrollIntoView?.({block:'start'});comparison.focus?.({preventScroll:true});},'quiet');compareJump.disabled=true;
  comparison.setAttribute('tabindex','-1');comparison.setAttribute('aria-label','已选公开资料对照');
  const exportButton=btn('导出已选对照',()=>{if(catalogue)download('fayo-public-model-comparison.json',{mode:'public-source-comparison',reviewDate:catalogue.reviewDate,entries:catalogue.entries.filter(e=>selected.has(e.id))});});exportButton.disabled=true;
  const clear=btn('清除对照',()=>{selected.clear();render();});clear.disabled=true;
  const shared=input('url');shared.readOnly=true;shared.hidden=true;
  function publicURL(){const url=new URL(location.origin);url.pathname=location.pathname;url.hash=location.hash;const ids=[...selected];if(ids.length)url.searchParams.set('modelIds',ids.join(','));if(category.value)url.searchParams.set('modelCategory',category.value);if(adoption.value)url.searchParams.set('modelState',adoption.value);return url.href;}
  const share=btn('复制公开对照链接',async()=>{const url=publicURL();shared.value=url;shared.hidden=false;try{await navigator.clipboard.writeText(url);status.textContent='公开对照链接已复制；链接不包含身份或私有研究数据。';}catch{shared.focus();shared.select();status.textContent='公开链接已准备好，可复制上方地址。';}});share.disabled=true;
  function renderCompare(){comparison.replaceChildren();const entries=catalogue?catalogue.entries.filter(e=>selected.has(e.id)):[];exportButton.disabled=!entries.length;clear.disabled=!entries.length;share.disabled=!catalogue;compareJump.disabled=!entries.length;compareCount.textContent='已选 '+entries.length+' / 3 项 · 筛选不清空对照 · 未运行模型';
    if([...new URL(location.href).searchParams.keys()].some(key=>key.startsWith('model')))history.replaceState(history.state,'',publicURL());
    for(const entry of entries)comparison.append(box(entry.name,entry.kind,facts([['任务',names[entry.category]||entry.category],['采用状态',entry.adoption],['源码许可',entry.license],['权重许可',entry.weightsLicense],['运行方式',arr(entry.runMode).join('；')],['运行条件',entry.runtimeNotes],['固定版本',entry.commit||'文档快照'],['系统实测准确率',entry.v6MeasuredAccuracy??'未测'],['系统实测时延',entry.v6MeasuredLatencyMs??'未测'],['限制',entry.limit]]),btn('移除',()=>{selected.delete(entry.id);render();})));
  }
  function render(){cards.replaceChildren();summary.replaceChildren();if(!catalogue)return;
    for(const [key,label]of [['','公开目录'],['implemented','已采用'],['candidate','待实测'],['reference-only','参考']]){const count=key?catalogue.entries.filter(e=>e.adoption===key).length:catalogue.entries.length;const filterButton=btn(label+' / '+count,()=>{search.value='';category.value='';adoption.value=key;render();});filterButton.setAttribute('aria-pressed',String(!search.value.trim()&&!category.value&&adoption.value===key));summary.append(filterButton);}
    const query=search.value.trim().toLowerCase(),rows=catalogue.entries.filter(e=>(!category.value||e.category===category.value)&&(!adoption.value||e.adoption===adoption.value)&&(!query||[e.name,e.kind,e.repository,e.license,e.weightsLicense,...arr(e.borrow),e.limit,...arr(e.runMode)].join(' ').toLowerCase().includes(query)));
    for(const entry of rows){const choose=input('checkbox');choose.checked=selected.has(entry.id);choose.addEventListener('change',()=>{if(choose.checked&&selected.size>=3){choose.checked=false;status.textContent='一次最多对照三项，请先移除已有选择。';return;}if(choose.checked)selected.add(entry.id);else selected.delete(entry.id);renderCompare();status.textContent='已选 '+selected.size+' / 3；筛选不会清空对照。';});
      const card=box(entry.name,entry.kind,n('span',names[entry.category]||entry.category,'fy-pill'),n('p',({implemented:'已采用设计，不代表实测有效',candidate:'待实测', 'reference-only':'仅供参考'})[entry.adoption]||'采用状态未知','fy-note'),n('p','系统实测准确率：'+val(entry.v6MeasuredAccuracy??'未测')+'；实测时延：'+val(entry.v6MeasuredLatencyMs??'未测'),'fy-muted'),field('加入对照',choose));
      card.setAttribute('data-model-selected',String(choose.checked));choose.addEventListener('change',()=>card.setAttribute('data-model-selected',String(choose.checked)));
      const borrow=n('ul');for(const item of arr(entry.borrow))borrow.append(n('li',item));card.append(professionalDetail('借鉴的方法',borrow));
      const details=professionalDetail('来源、许可与运行条件',facts([['源码许可',entry.license],['权重许可',entry.weightsLicense],['运行方式',arr(entry.runMode).join('；')],['运行条件',entry.runtimeNotes],['限制',entry.limit],['实际状态',entry.status],['固定版本',entry.commit||'未固定Git版本']]));
      if(entry.repository)details.append(linked(entry.repository,'https://github.com/'+entry.repository));for(const source of arr(entry.reads))details.append(linked(source.path||'原始文档',source.url));for(const impl of arr(entry.implementation))details.append(n('p','已落实位置：'+val(impl.label)+' · '+val(impl.path),'fy-muted'));card.append(details);cards.append(card);
    }
    if(!rows.length)cards.append(empty('没有符合筛选的资料','可以清除关键词，或切换任务类别。'));renderCompare();status.textContent='显示 '+rows.length+' / '+catalogue.entries.length+' 项 · 核对日期 '+catalogue.reviewDate+' · 未执行模型。';
  }
  for(const element of [search,category,adoption])element.addEventListener(element===search?'input':'change',render);
  root.setAttribute('data-model-reading','true');
  root.append(box('模型与方法资料库','比较任务、来源、许可和运行条件，不把不同任务合成为收益榜。',n('p','已采用设计不等于已通过实测；待实测与仅供参考不是已验证的预测能力。对照可查看原许可、固定版本和运行条件，导出保留目录原字段。','fy-note'),summary,toolbar(field('搜索',search),field('任务',category),field('采用状态',adoption)),status,toolbar(compareCount,compareJump)),cards,box('并列对照','最多三项；筛选后仍保留当前对照。',toolbar(exportButton,clear,share),shared,comparison));
  const reload=btn('重新读取目录',load);root.firstChild.append(reload);
  async function load(){status.textContent='正在读取公开目录…';reload.disabled=true;try{
    const response=await fetch('/assets/model-library-catalog.json',{credentials:'omit',cache:'no-store',redirect:'error',signal:ctx.signal});if(!response.ok)throw Error('目录读取失败。');const value=await response.json();if(ctx.signal?.aborted)return;
    if(value.schemaVersion!==1||!Array.isArray(value.entries)||value.entries.length>256)throw Error('目录格式无效。');const ids=new Set();for(const entry of value.entries){if(!entry||typeof entry.id!=='string'||ids.has(entry.id)||typeof entry.name!=='string'||!names[entry.category]||!Array.isArray(entry.borrow)||!Array.isArray(entry.reads))throw Error('目录条目无效。');ids.add(entry.id);}
    catalogue=value;selected.clear();category.replaceChildren(n('option','所有任务'));category.firstChild.value='';for(const key of Object.keys(names))if(value.entries.some(e=>e.category===key)){const option=n('option',names[key]);option.value=key;category.append(option);}if(initialContext){initialContext=false;const query=new URL(location.href).searchParams;selected=new Set((query.get('modelIds')||'').split(',').filter(id=>ids.has(id)).slice(0,3));const requestedCategory=query.get('modelCategory'),requestedState=query.get('modelState');if([...category.options].some(o=>o.value===requestedCategory))category.value=requestedCategory;if([...adoption.options].some(o=>o.value===requestedState))adoption.value=requestedState;}render();
  }catch(error){if(!ctx.signal?.aborted){catalogue=null;selected.clear();cards.replaceChildren();comparison.replaceChildren();summary.replaceChildren();exportButton.disabled=clear.disabled=share.disabled=compareJump.disabled=true;compareCount.textContent='目录不可用 · 已选对照已清除';status.textContent=error.message||'公开目录不可用。';}}finally{if(!ctx.signal?.aborted)reload.disabled=false;}}
  queueMicrotask(load);return root;
}

export function renderResearch(route,ctx){
  if(route.sub==='experiments'&&!ctx.canEdit)return empty('需要研究编辑权限','请使用已获批的编辑设备登录。');
  if(route.sub.startsWith('shortline-')){
    if(!ctx.canEdit)return empty('需要研究编辑权限','请使用已获批的编辑设备登录。');
    return import('./shortline-host.mjs').then(({renderShortline})=>renderShortline(route,ctx));
  }
  const renders={desk,experiments:experimentWorkspace,records:renderRecords,strategies,backtest,learning,models,sources,memory,evidence,evolution:renderEvolution};
  const active=Object.hasOwn(renders,route.sub)?route.sub:'desk';
  const choices=[['desk','研究决策'],['records','研究档案'],['strategies','策略与因子'],['backtest','回测验证'],...(ctx.canEdit?[['evolution','研究进化工作台']]:[]),['learning','战法验证与学习'],['models','模型资料'],['sources','数据采集'],['memory','市场记忆'],['evidence','新闻证据']];
  const nav=fyNode('nav',{class:'fy-subnav','aria-label':'实验室工作区'},choices.map(([key,label])=>{const control=fyAction(label,()=>ctx.navigate('lab',key),key===active?'primary':'quiet');control.setAttribute('aria-current',key===active?'page':'false');return control;}));
  const previewLinks={
    records:[['records','打开研究档案编辑工作台']],
    sources:[['sources','打开数据采集工作台']],
    strategies:[['strategies','打开策略与因子工作台']],
    learning:[['learning','打开战法验证与学习工作台']],
    memory:[['memory','打开个股研究记忆工作台']],
    evidence:[['memory','打开个股联动研究工作台'],['evidence','打开证据与深度研究工作台']]
  };
  const links=ctx.readOnlyPreview&&ctx.canEdit&&previewLinks[active]
    ?toolbar(...previewLinks[active].map(([sub,label])=>fyNode('a',{class:'fy-button secondary',href:'/nova/index.html#/lab/'+sub},label)))
    :null;
  return fyNode('div',{class:'fy-stack fy-signal-lab','data-research-workspace':active},ctx.workspaceNavigation?null:nav,links,renders[active](ctx));
}
export {projectLedgerDiffReadout,LEDGER_DIFF_LEGAL_KEYS,LEDGER_DIFF_UNKNOWN_KEYS,LEDGER_DIFF_ANNOTATION,LEDGER_DIFF_SCOPE};
