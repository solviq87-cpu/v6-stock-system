import {redactSensitive} from './phoenix-sensitive.mjs';
import {verifyArchiveView} from './research-card-archive.mjs';
import {forecastHorizonView} from './forecast-horizon-view.mjs';
import {createResearchReplay,createModelTools,renderComparableSamples} from './evidence-workbench.mjs';
import {questions,explainSealedResearch} from './research-review.mjs';
import {onResearchRead} from './automatic-research.js';
import {projectNativeExperimentSummary} from './native-experiment-summary.mjs';
import {researchCutoffInput} from './product-workspaces.mjs';
/* Native research archive: all writes keep the server's version and identity gates. */
const list = value => Array.isArray(value) ? value : [];
const validHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const names = {pass:'满足',fail:'未满足',unknown:'未知',selected:'已入选',rejected:'未入选',watch:'观望',completed:'已完成',failed:'未完成',pending:'待到期',partial:'部分完成',saved:'已封存',fourteen:'十四条',bazi:'八字口诀',gpt:'GPT 五策略',python:'Python 三轮','missing-outcome':'缺少后续行情','quote-unusable':'报价不可用','entry-evidence-missing':'入选依据未封存','first-observation':'首次观察','observed-change':'判断变化','data-revision':'数据修订','not-evaluated':'尚未评估','filtered-out':'被当前过滤条件隐藏','descriptive-only':'描述统计','insufficient-independent-samples':'独立样本不足'};
const value = x => x == null ? '未知' : typeof x === 'object' ? Array.isArray(x) ? x.map(value).join('、') : Object.entries(x).slice(0,12).map(([k,v])=>`${k}：${value(v)}`).join('；') : names[x] || String(x);
const clock = x => Number.isFinite(x) && x > 0 ? new Date(x).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}) : '未知';
const lineageActions=new Set(['home-account-read','daily-pick-read','daily-pick-freeze','daily-pick-update','evolution','evolution-preferences','evolution-diagnostics','shortline','capital-background','deep-research','deep-import','deep-freeze','intelligence-research','intelligence-history-collect','intelligence-history-pending','intelligence-feedback','shortline-web-notices','shortline-public-market','shortline-manual-ledger','manual-loop','evidence-workbench','view','review','forecast','research-problem','settings']);
const lineageFields={symbol:'证券代码',provider:'原数据来源',asOf:'研究截点',now:'请求时钟',day:'请求日期',tradeDate:'交易日期',historyDays:'历史长度（原参数日）',expectedRevision:'预期版本',revision:'指定版本',settingsAction:'设置动作',horizonDays:'研究窗口（原参数日）',maxPositionPct:'研究仓位限制（%）',excludedSymbolCount:'排除证券数量',avoidSectorCount:'排除板块数量',unresolvedCount:'未决事项数量',nativeEvidenceKinds:'原生证据类别',eventKind:'原事件种类',sourceRowCount:'原输入行数'};
function lineageParameter(key,v){
 if(key==='symbol')return typeof v==='string'&&/^\d{6}$/.test(v);
 if(key==='provider')return ['auto','tencent','eastmoney','sina'].includes(v);
 if(['day','tradeDate'].includes(key))return typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(key==='settingsAction')return ['preferences','restore-preferences','save-preset','restore-preset'].includes(v);
 if(key==='eventKind')return ['analysis','screen','preferences','preset','diagnostic','manual-loop','evolution-preferences','candidate-lifecycle'].includes(v);
 if(key==='nativeEvidenceKinds')return Array.isArray(v)&&v.length<=5&&new Set(v).size===v.length&&v.every(x=>['pythonEvidence','gptEvidence','fourteenEvidence','benchmarkEvidence','marketLinkageEvidence'].includes(x));
 if(key==='maxPositionPct')return typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=100;
 if(key==='horizonDays')return [1,5,20,60].includes(v);
 return Number.isSafeInteger(v)&&v>=(['asOf','now'].includes(key)?1:0)&&v<=(['asOf','now'].includes(key)?8e15:1000000);
}
// Display a fixed subset of the original verified receipt. Never enumerate a
// free request/worker object or interpret a source hash as deployed authority.
export function projectResearchLineage(lineage,{runId,asOf}={}){
 const l=lineage||{},e=l.execution||{},w=l.workerIdentity,p=l.parameters,source=e.source;
 const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<=asOf,trace=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v)?v:null;
 const bound=validHash(runId)&&l.runId===runId&&validHash(l.inputHash)&&l.output?.dataHash===l.inputHash&&l.output.recordHash===runId;
 const status=['unknown','not-known-by-cutoff','invalid-execution-receipt'].includes(e.status)?e.status:'unknown';
 const out={status,worker:null,parameters:{requested:[],effective:[],completeRequestRecorded:false,known:false},source:{status:'unknown',implementationFingerprint:null,modules:[]},
  output:{dataHash:bound?l.output.dataHash:null,recordHash:bound?runId:null},seed:null,runtimeReleaseSha:null};
 const known=bound&&e.status==='observed-local-worker'&&stamp(e.capturedAt)&&stamp(e.job?.startedAt)&&e.job.startedAt<=e.capturedAt&&validHash(e.fingerprint)&&validHash(e.job?.id)&&lineageActions.has(e.job?.action)&&
  w?.kind==='node-worker-thread'&&w.protocol==='research-workspace-job-v1'&&Number.isSafeInteger(w.threadId)&&w.threadId>0&&/^v\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/.test(w.nodeVersion||'')&&
  w.jobId===e.job.id&&w.action===e.job.action&&p?.scope==='allowlisted-actual-fields-only'&&p.completeRequestRecorded===false&&
  p.requested&&typeof p.requested==='object'&&!Array.isArray(p.requested)&&p.effective&&typeof p.effective==='object'&&!Array.isArray(p.effective)&&
  source?.runtimeReleaseSha===null&&source.runtimeReleaseStatus==='unknown-no-verified-runtime-release-receipt'&&e.randomness?.seed===null&&e.randomness.status==='no-seed-in-registered-job-contract';
 if(!known)return out;
 out.status='observed-local-worker';out.worker={kind:w.kind,protocol:w.protocol,threadId:w.threadId,nodeVersion:w.nodeVersion,traceId:trace(w.traceId),spanId:trace(w.spanId),jobId:w.jobId,action:w.action,startedAt:e.job.startedAt,capturedAt:e.capturedAt,fingerprint:e.fingerprint};
 out.parameters.known=true;
 for(const kind of ['requested','effective'])for(const [id,label]of Object.entries(lineageFields)){
  const v=p[kind]?.[id];if(lineageParameter(id,v))out.parameters[kind].push({id,label,value:Array.isArray(v)?[...v]:v});
 }
 const modules=list(source.modules);
 if(source.status==='observed-runtime-module-files'&&validHash(source.implementationFingerprint)&&modules.length===3&&new Set(modules.map(m=>m?.id)).size===3&&modules.every(m=>['worker','metadata','store'].includes(m?.id)&&validHash(m.sha256)))
  out.source={status:source.status,implementationFingerprint:source.implementationFingerprint,modules:modules.map(m=>({id:m.id,sha256:m.sha256}))};
 return out;
}
function lineageDetails(lineage,context){
 const p=projectResearchLineage(lineage,context),w=p.worker,status={'observed-local-worker':'已核对原本地工作器回执','not-known-by-cutoff':'本截点尚不可知','invalid-execution-receipt':'原执行回执未通过核验',unknown:'未知（旧记录或未取得执行回执）'}[p.status];
 const parameters=(kind,title)=>detail(title,n('p',p.parameters.known?'仅展示实际登记白名单子集，不是完整请求。':'未知；旧记录不补造请求参数。','muted'),
  p.parameters[kind].length?facts(Object.fromEntries(p.parameters[kind].map(x=>[x.label,['asOf','now'].includes(x.id)?clock(x.value):Array.isArray(x.value)?x.value.join('、'):x.value]))):n('p',p.parameters.known?'本次未记录可展示的登记字段。':'未知','muted'));
 const node=detail('实际工作器与参数',facts({'执行记录状态':status,'工作器身份':w?'Node本地工作器线程':'未知','原登记动作':w?.action,'线程ID':w?.threadId,'Node版本':w?.nodeVersion,'原工作器协议':w?.protocol,'原作业ID':w?.jobId,'原traceId':w?.traceId,'原spanId':w?.spanId,'作业开始':clock(w?.startedAt),'回执取得':clock(w?.capturedAt),'执行回执摘要':w?.fingerprint}),
  parameters('requested','白名单请求参数'),parameters('effective','白名单实际参数'),
  detail('本地源码与输出摘要',facts({'本地模块观察':p.source.status==='observed-runtime-module-files'?'原执行回执观察到的本地文件；不是发布认证':'未知','本地实现摘要':p.source.implementationFingerprint,'输出数据摘要':p.output.dataHash,'输出记录摘要':p.output.recordHash,'运行发布SHA':'未知：没有可信运行发布回执','随机种子':'未知：原登记作业合同没有种子字段'}),
   ...p.source.modules.map(m=>row(({worker:'原工作器模块',metadata:'原执行元数据模块',store:'原档案存储模块'})[m.id],m.sha256))),
  n('p','这些字段来自原不可变研究记录；不认证外部数据、完整请求、因果、全实验复现或生产部署。未取得的值保持未知。','muted'));
 node.dataset.researchLineage=p.status;return node;
}
const classMap={panel:'fy-panel',toolbar:'fy-toolbar',fields:'fy-grid',field:'fy-field',button:'fy-button','empty-state':'fy-empty',status:'fy-note',muted:'fy-muted','evidence-detail':'fy-details',facts:'fy-facts',fact:'fy-fact','record-layout':'fy-record-layout','record-deck':'fy-record-deck','record-detail':'fy-record-detail','record-choice':'fy-record-choice','record-tools':'fy-record-tools','detail-grid':'fy-grid',subnav:'fy-tabs','research-records':'fy-stack'};
const n = (tag, text, cls) => { const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls.split(' ').map(c=>classMap[c]||c).join(' ');return el; };
const append = (parent,...children) => { parent.append(...children.filter(Boolean));return parent; };
function row(label,val){return append(n('div',null,'fact'),n('dt',label),n('dd',value(val)));}
function facts(object){return append(n('dl',null,'facts'),...Object.entries(object).map(([k,v])=>row(k,v)));}
function forecastGroupFacts(g){
 const interval=g.intervalEvidence||{},bounds=list(interval.fullDueCoverageBoundsPct);
 const statuses={'not-provided':'未提供区间','not-yet-due':'尚未到期','missing-mature-outcomes':'缺成熟有效结果','complete-descriptive':'到期结果完整，仅描述统计','partial-descriptive':'到期结果不完整，仅描述统计'};
 // Read the evaluator's population and bounds; do not infer completeness from hits.
 return facts({'状态':g.status,'去重后已到期':g.dueUnique,'去重后未到期':g.notYetDueUnique,'到期时间无效记录':g.invalidDue,
  '有效结果 / 原待到期记录 / 缺价':`${value(g.matured)} / ${value(g.pending)} / ${value(g.missing)}`,
  '绝对误差 MAE':g.mae,'前值基线误差':g.naiveMae,'趋势基线误差':g.driftMae,'相对基线误差':g.relativeMae,'分位数损失':g.pinballLoss,
  '区间证据':statuses[interval.status]||'未知','有效区间子集覆盖 %':g.intervalCoveragePct,'到期区间有效结果覆盖 %':interval.outcomeCoveragePct,
  '全部到期覆盖下界 %':bounds.length===2?bounds[0]:null,'全部到期覆盖上界 %':bounds.length===2?bounds[1]:null,
  '模型声明目标覆盖 %':interval.nominalCoveragePct??g.nominalCoveragePct,'平均区间宽度（价格单位）':g.meanIntervalWidth,
  '平均区间宽度/初始价 %':interval.meanWidthPctOfOrigin,'独立校准证据':interval.independentlyCalibrated===false?'尚未认证':'未知',
  '独立信号日':g.signalDays,'后续修订':g.revisedOutcomes});
}
function button(label,fn,kind='secondary'){const el=n('button',label,`button ${kind}`);el.type='button';el.addEventListener('click',fn);return el;}
function input(type='text',defaultValue='',placeholder=''){const el=n('input');el.type=type;el.value=defaultValue;el.placeholder=placeholder;return el;}
function select(options){const el=n('select');for(const [v,label]of options){const option=n('option',label);option.value=v;el.append(option);}return el;}
function field(label,control){return append(n('label',null,'field'),n('span',label),control);}
function card(title,...children){return append(n('article',null,'panel'),n('h3',title),...children);}
export function strategyParameters(binding){
 if(!binding||!validHash(binding.configHash)||!list(binding.parameters).length)
  return n('p','本批未保留可核对的原策略参数。','muted');
 return detail('本批策略参数',facts({'原策略包版本':binding.version,'参数摘要':binding.configHash}),
  n('p','仅对应本批基础策略包，未包含行情、扩展因子和交易成本。','muted'),
  ...binding.parameters.map(s=>detail(value(s.name)+' · 门槛 '+value(s.minScore)+' · 权重 '+value(s.strategyWeight),
   ...list(s.rules).map(r=>row(r.label||r.id,value(r.field)+' '+value(r.op)+' '+value(r.value)+' · 权重 '+value(r.weight))))));
}
function detail(title,...children){return append(n('details',null,'evidence-detail'),n('summary',title),...children);}
function storageRecordDetail(runId,title,...children){const node=detail(title,...children);if(validHash(runId))node.dataset.storageRecord=runId;return node;}
function storageDisclosureKey(node,panel){
 const keys=[];
 for(let current=node;current&&panel.contains(current);current=current.parentElement)if(current.tagName==='DETAILS')
  keys.unshift(current.dataset.storageRecord||current.querySelector(':scope > summary')?.textContent||'');
 return JSON.stringify(keys);
}
function captureStorageReading(panel){
 if(!panel)return null;
 const nodes=[panel,...panel.querySelectorAll('details')],focused=document.activeElement;
 return {open:new Set(nodes.filter(node=>node.open).map(node=>storageDisclosureKey(node,panel))),
  focus:focused?.tagName==='SUMMARY'&&panel.contains(focused)?storageDisclosureKey(focused.parentElement,panel):null};
}
function restoreStorageReading(panel,reading){
 if(!reading)return;
 for(const node of [panel,...panel.querySelectorAll('details')]){
  const key=storageDisclosureKey(node,panel);if(reading.open.has(key))node.open=true;
  if(reading.focus===key)node.querySelector(':scope > summary')?.focus({preventScroll:true});
 }
}
function empty(title,description){return append(n('div',null,'empty-state'),n('strong',title),n('p',description));}
function grid(rows){return append(n('div',null,'detail-grid'),...rows);}
function download(name,data){const url=URL.createObjectURL(new Blob([JSON.stringify(redactSensitive(data),null,2)],{type:'application/json'}));const a=n('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),0);}
function link(url,label){try{const parsed=new URL(url);if(parsed.protocol!=='https:')return n('span','来源地址无效');const a=n('a',label);a.href=parsed.href;a.target='_blank';a.rel='noopener noreferrer';return a;}catch{return n('span','来源地址未知');}}
function jsonFile(control,max=60000){const f=control.files?.[0];if(!f)throw Error('请先选择 JSON 文件');if(f.size>max)throw Error(`文件超过 ${Math.floor(max/1000)}KB`);return f.text().then(text=>JSON.parse(text));}
const requestId=()=>globalThis.crypto?.randomUUID?.()||`fayo-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function originalBarsReceipt(run,reply){
 const {stock,observation:obs,history}=reply||{},bars=list(stock?.bars);
 const time=t=>Number.isSafeInteger(t)&&t>0&&t<=run.recordedAt;
 // This endpoint returns the immutable store projection, not a second
 // research assessment. Its protocol carries explicit original-source
 // fields even when the selected run predates those optional columns.
 const fields=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
 const rawFields=['date','open','high','low','close','volume','amount','source','provider','priceBasis',
  'knownAt','firstObservedAt','priceKnownAt','amountKnownAt','availableAt','complete','pct','suspended','tradable',
  'isST','market','ipoNoLimit','corporateAction','limitUpPrice','limitReferencePrice','noPriceLimit','limitPct',
  'statusKnownAt','corporateActionKnownAt','limitKnownAt','provenance','derivation'];
 const daily=(b,i)=>{
  if(!fields(b,rawFields)||typeof b.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||
     !Number.isFinite(Date.parse(b.date))||new Date(b.date).toISOString().slice(0,10)!==b.date||i>0&&b.date<=bars[i-1].date||
     b.provider!==run.provider||b.source!==run.provider||b.priceBasis!==run.priceBasis||
     !time(b.knownAt)||b.knownAt>obs.observedAt||b.firstObservedAt!==b.knownAt||
     b.complete!=null&&b.complete!==true||b.availableAt!=null&&b.availableAt!==b.knownAt)return false;
  const settled=Date.parse(b.date+'T15:10:00+08:00'),known=t=>time(t)&&t>=settled&&t<=b.knownAt;
  const p=b.provenance;
  if(p!=null&&(!fields(p,['symbol','code','source','provider','priceBasis','rawHash','sha256','endpoint','url','requestUrl',
      'firstObservedAt','retrievedAt','sourceTimestamp','firstKnownAt','receivedAt','recordedAt','capturedAt','revisedAt'])||
     ['source','provider'].some(k=>p[k]!=null&&p[k]!==run.provider)||['symbol','code'].some(k=>p[k]!=null&&p[k]!==run.symbol)||
     p.priceBasis!=null&&p.priceBasis!==run.priceBasis||
     ['firstObservedAt','retrievedAt','sourceTimestamp','firstKnownAt','receivedAt','recordedAt','capturedAt','revisedAt']
       .some(k=>p[k]!=null&&(!time(p[k])||p[k]>obs.observedAt))))return false;
  return known(b.priceKnownAt)&&(b.amount==null?b.amountKnownAt==null:
    Number.isFinite(b.amount)&&b.amount>=0&&(b.amountKnownAt==null&&b.provider==='sina'||known(b.amountKnownAt)))&&
    ['open','high','low','close'].every(k=>Number.isFinite(b[k])&&b[k]>0)&&b.high>=Math.max(b.open,b.close)&&
    b.low<=Math.min(b.open,b.close)&&Number.isSafeInteger(b.volume)&&b.volume>=0;
 };
 const days=new Map(bars.map(b=>[b?.date,b]));
 if(!validHash(run.observationHash)||run.observationHash!==obs?.observationHash||
    !fields(reply,['schemaVersion','status','scope','asOf','stock','history','observation','observationLimits',
      'researchOnly','canTrade','canNotify','verifiedLive','productionWeightsChanged','autoPromotion'])||
    reply.schemaVersion!==1||reply.status!=='captured'||reply.scope!=='archive-bars-only'||
    reply.asOf!==run.recordedAt||!time(run.recordedAt)||run.recordedAt>Date.now()||
    reply.canTrade!==false||reply.canNotify!==false||reply.researchOnly!==true||reply.verifiedLive!==false||
    reply.autoPromotion!==false||reply.productionWeightsChanged!==false||
    !fields(obs,['revision','observationHash','observationCount','recordedAt','observedAt'])||obs.revision!==obs.observationCount||
    !fields(stock,['symbol','name','source','provider','priceBasis','observedAt','bars'])||
    !fields(history,['status','source','provider','priceBasis','retrievedAt','sourceTimestamp','archiveReadOnly','tradeDate'])||
    history.status!=='stored-observation'||history.source!==run.provider||history.priceBasis!==run.priceBasis||
    history.retrievedAt!==obs.observedAt||history.sourceTimestamp!==null||stock.source!==run.provider||
    !['tencent','eastmoney','sina'].includes(run.provider)||!bars.every(daily)||
    stock?.symbol!==run.symbol||stock.provider!==run.provider||history?.provider!==run.provider||
    stock.priceBasis!=='unadjusted'||run.priceBasis!==stock.priceBasis||history.archiveReadOnly!==true||
    history.tradeDate!==run.tradeDate||bars.at(-1)?.date!==run.tradeDate||!bars.length||days.size!==bars.length||
    !time(run.asOf)||!time(obs.recordedAt)||!time(obs.observedAt)||obs.observedAt>obs.recordedAt||
    stock.observedAt!==obs.observedAt||obs.observedAt>run.asOf||!Number.isSafeInteger(obs.revision)||obs.revision<1||
    !list(run.bars).length||run.bars.at(-1).date!==run.tradeDate||
    run.bars.some((b,i)=>!days.has(b.date)||i>0&&b.date<=run.bars[i-1].date||
      !time(b.knownAt)||b.knownAt>run.asOf||!Number.isFinite(b.close)||b.close<=0||
      ['open','high','low','close','volume','amount','knownAt'].some(k=>days.get(b.date)[k]!==b[k])||
      ['source','provider','priceBasis','statusKnownAt','corporateActionKnownAt','limitKnownAt','suspended','isST',
       'tradable','corporateAction','limitUpPrice','limitReferencePrice','limitPct','noPriceLimit']
       .some(k=>Object.hasOwn(b,k)&&days.get(b.date)[k]!==b[k])))
  throw Error('观察版本、价格或可知时间与原研究不符');
 return {revision:obs.revision,count:run.bars.length,recordedAt:obs.recordedAt,last:bars.at(-1)};
}

// Read-only projection of the workspace's own cost-stress, paired-comparison
// and detection-intake receipts. No score is recomputed, no denominator is
// shared with the original groups and no missing value becomes zero.
const boundedScalar=x=>x===null||typeof x==='string'||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x);
const finiteOrNull=x=>x===null||typeof x==='number'&&Number.isFinite(x);
const stressTextFields=['system','version','regime','provider','evaluationMode','specificationHash'];
const stressNumberFields=['horizon','averagePriceReturnPct','averageNetReturnPct','excessReturnPct','total','passed','rejected','unknown','pending','missing','blocked'];
const strings=xs=>list(xs).filter(x=>typeof x==='string').join('；')||null;
function costStressProjection(view){
 const cutoff=view?.asOf,stress=view?.scorecard?.stress;
 const unknown=reason=>({known:false,reason});
 if(!Number.isSafeInteger(cutoff)||cutoff<=0)return unknown('本截点不可核');
 if(!Array.isArray(stress))return unknown('原回执未提供成本压力敏感性数组');
 const stamp=x=>x==null||(Number.isSafeInteger(x)&&x>0&&x<=cutoff);
 if(!stamp(view.scorecard?.scope?.asOf))return unknown('原成绩单时点晚于本截点或无效');
 const rows=[];
 for(const item of stress){
  if(!item||typeof item!=='object'||Array.isArray(item))return unknown('压力组条目不是对象');
  const a=item.assumptions;
  if(!a||typeof a!=='object'||Array.isArray(a)||!['feeBps','slippageBps','sellTaxBps'].every(k=>typeof a[k]==='number'&&Number.isFinite(a[k])&&a[k]>=0&&a[k]<=1000))
   return unknown('假设成本 bps 不是有限非负数或超过1000');
  if(!Array.isArray(item.groups)||item.groups.some(g=>!g||typeof g!=='object'||Array.isArray(g)))
   return unknown('压力 groups 不是数组或含非对象项');
  if(!stamp(item.asOf))return unknown('压力组时点晚于本截点或无效');
  for(const g of item.groups){
   if(!stamp(g.asOf))return unknown('压力分组时点晚于本截点或无效');
   if(typeof g.evaluationMode!=='string'||!g.evaluationMode||!validHash(g.specificationHash))
    return unknown('evaluationMode 或 specificationHash 非法');
   const keys=[...stressTextFields,...stressNumberFields];
   if(keys.some(k=>!Object.hasOwn(g,k)||!boundedScalar(g[k])))return unknown('压力分组存在缺失或非有限数值，不补零');
   if(stressTextFields.some(k=>g[k]!==null&&typeof g[k]!=='string')||
      stressNumberFields.some(k=>!finiteOrNull(g[k])))return unknown('压力分组字段类型非法');
  }
  rows.push({assumptions:a,groups:item.groups});
 }
 return {known:true,rows};
}
function pairedComparisonProjection(view){
 const p=view?.pairedComparison,unknown=reason=>({known:false,reason});
 if(!p||typeof p!=='object'||Array.isArray(p))return unknown('原回执未提供同口径配对比较');
 if(!['not-selected','unmatched-inputs','matched-frozen-input','unavailable'].includes(p.status))return unknown('同口径配对比较状态不可核');
 if(p.reason!=null&&typeof p.reason!=='string')return unknown('同口径配对比较原因不可核');
 if(p.changes!=null&&(typeof p.changes!=='object'||Array.isArray(p.changes)))return unknown('同口径变化结构不可核');
 if(p.systems!=null&&!Array.isArray(p.systems))return unknown('同口径体系对照结构不可核');
 return {known:true,comparison:p};
}
function detectionIntakeProjection(view){
 const d=view?.detectionSignalIntake,unknown=reason=>({known:false,reason});
 if(!d||typeof d!=='object'||Array.isArray(d))return unknown('原回执未提供检测信号摄入');
 if(d.schemaVersion!==1||d.kind!=='dtl-detection-signal-intake-readiness'||typeof d.status!=='string'||!d.status)
  return unknown('检测信号摄入身份或状态不可核');
 if(!['signals','rejected','retained'].every(k=>Array.isArray(d[k])))return unknown('检测信号摄入条目不是数组');
 if(d.asOf!=null&&!(Number.isSafeInteger(d.asOf)&&d.asOf>0&&d.asOf<=view.asOf))return unknown('检测信号摄入时点晚于本截点或无效');
 if(d.counts!=null&&(!d.counts||typeof d.counts!=='object'||Array.isArray(d.counts)))return unknown('检测信号摄入计数不可核');
 if(d.adoption!=null&&(!d.adoption||typeof d.adoption!=='object'||Array.isArray(d.adoption)))return unknown('检测信号摄入采纳清单不可核');
 if(d.counts&&Object.values(d.counts).some(x=>x!==null&&!(typeof x==='number'&&Number.isFinite(x))&&typeof x!=='object'))
  return unknown('检测信号摄入计数存在非有限数值，不补零');
 return {known:true,intake:d};
}
export function costStressReadout(view){
 const stress=costStressProjection(view),paired=pairedComparisonProjection(view),intake=detectionIntakeProjection(view);
 const assumptionDetail=(item,i)=>detail(`假设成本组 ${i+1} · 手续费 ${item.assumptions.feeBps}bps / 滑点 ${item.assumptions.slippageBps}bps / 卖出税 ${item.assumptions.sellTaxBps}bps`,
  facts({'假设手续费 bps':item.assumptions.feeBps,'假设滑点 bps':item.assumptions.slippageBps,'假设卖出税 bps':item.assumptions.sellTaxBps,'本假设分组数':item.groups.length}),
  ...item.groups.map(g=>detail(`${value(g.system)} · ${value(g.version)} · ${value(g.regime)} · ${value(g.horizon)}日 · ${value(g.provider)}`,
   facts({'评估模式':g.evaluationMode,'规格摘要':g.specificationHash,'平均价格变化 %':g.averagePriceReturnPct,'成本后估计 %':g.averageNetReturnPct,'同口径超额 %':g.excessReturnPct,
    '原始':g.total,'通过':g.passed,'拒绝':g.rejected,'未知':g.unknown,'待到期':g.pending,'缺少后续证据':g.missing,'受阻':g.blocked}))),
  ...(item.groups.length?[]:[n('p','未知：该假设组未返回分组。','muted')]));
 const p=paired.comparison,changes=p?.changes,intakeView=intake.intake,counts=intakeView?.counts,adoption=intakeView?.adoption;
 return card('成本压力敏感性与同口径配对比较（只读）',
  n('p',"假设成本压力敏感性（evaluationMode='sensitivity'），非真实成本、不与原 groups 相加或共分母、不改变正式权重或交易资格。",'muted'),
  detail('假设成本压力敏感性',...(stress.known?stress.rows.map(assumptionDetail):[n('p',`未知：${stress.reason}`,'muted')])),
  detail('同口径配对比较',...(paired.known?
   [facts({'状态':p.status,'可核原因':p.reason,'业绩归因':p.performanceAttribution,'比较状态':changes?.status,'同一目标日':changes?.sameTarget,
    '前一版本时点':clock(changes?.previousAsOf),'变化说明':changes?.meaning,
    '条件变化条目':list(changes?.changes).length,'体系变化条目':list(changes?.systemChanges).length,'评估变化条目':list(changes?.assessmentChanges).length,'体系对照条目':list(p.systems).length}),
    ...list(p.systems).filter(x=>x&&typeof x==='object').map(s=>row(value(s.system),`${value(s.before)} → ${value(s.after)} · ${value(s.version)}`)),
    ...list(changes?.changes).filter(x=>x&&typeof x==='object').map(c=>row(value(c.name||c.condition),`${value(c.kind)} · ${value(c.before?.status)} → ${value(c.after?.status)}`)),
    n('p',p.status==='unavailable'?'旧记录结构不完整，不能比较数值':'仅列举原回执的同口径比较字段；缺项保持未知，不推断增益。','muted')]:
   [n('p',`未知：${paired.reason}`,'muted')])),
  detail('检测信号摄入（描述性）',...(intake.known?
   [facts({'状态':intakeView.status,'来源状态':intakeView.sourceStatus,'摄入截点':clock(intakeView.asOf),
    '信号条目':intakeView.signals.length,'拒绝条目':intakeView.rejected.length,'保留条目':intakeView.retained.length,
    '计数 · 已接受':counts?.accepted,'计数 · 被拒绝':counts?.rejected,'计数 · 保留':counts?.retained,
    '计数 · 去重忽略':counts?.duplicateOccurrencesIgnored,'计数 · 草案优先':counts?.mergedDraftOverCase,'计数 · 身份冲突':counts?.conflictingIdentities,
    '计数 · 已按种类':counts?.acceptedByKind,'采纳状态':adoption?.status,'入口兼容':adoption?.intakeCompatible,'待裁定条目':list(adoption?.requiredRulings).length,
    '已登记预测问题数':intakeView.registeredForecastProblems,'登记问题读取状态':intakeView.registeredProblemsStatus,
    '已写入':intakeView.writesPerformed,'可训练':intakeView.canTrain,'自动晋级':intakeView.autoPromotion}),
    ...intakeView.signals.filter(x=>x&&typeof x==='object').map(s=>detail(`${value(s.signalKind)} · ${value(s.signalId)}`,
     facts({'状态':s.status,'申报目标':s.objectiveProposed,'学习资格':s.learningEligible,'已登记同假设':s.alreadyRegisteredHypothesis,
      '入口兼容':s.intakeCompatible,'可提交':s.submittable,'阻断原因':strings(s.blockers),'所需回执字段':strings(s.requiredReceiptFields)}))),
    ...intakeView.rejected.filter(x=>x&&typeof x==='object').map(x=>row(`拒绝 · ${value(x.signalKind)}`,x.reason)),
    ...intakeView.retained.filter(x=>x&&typeof x==='object').map(x=>row(`保留 · ${value(x.signalKind)}`,x.reason??x.status)),
    ...list(adoption?.requiredRulings).filter(x=>x&&typeof x==='object').map(r=>row(`${value(r.owner)} · ${value(r.field)}`,r.receiptRequired)),
    n('p','仅按原字段描述性列举检测信号摄入状态、计数与原因；不生成阈值、晋级、通知或交易入口。','muted')]:
   [n('p',`未知：${intake.reason}`,'muted')])),
  n('p','规格摘要只核对 64 位十六进制形态，未重算成本口径、未认证外部来源或增益；未取得的值保持未知。','muted'));
}

export function renderRecords(ctx){
 const root=n('div',null,'research-records');
 const status=n('p','选择股票或直接读取已有研究档案。读取不会采集行情。','status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const linked=ctx.role==='edit'&&ctx.researchLink?.target==='lab/records'?ctx.researchLink:null;
 const symbol=input('search',linked?.code||(typeof ctx.stock==='string'?ctx.stock:ctx.stock?.code||''),'六位代码，可留空');symbol.maxLength=6;
 const provider=select([['eastmoney','东方财富'],['tencent','腾讯']]);
 const at=input('datetime-local',linked?researchCutoffInput(linked):'');at.step='0.001';const state=select([['all','全部状态'],['selected','已入选'],['rejected','未入选'],['unknown','证据不足']]);
 const minScore=input('number','0');minScore.min='0';minScore.max='100';
 const batch=select([['','最新筛选批次']]),comparison=select([['','不对照其他版本']]);
 const filters=append(n('div',null,'fields'),field('股票',symbol),field('比较来源',provider),field('历史时点 · 北京时间',at),field('条件状态',state),field('最低评分',minScore),field('筛选批次',batch),field('版本对照',comparison));
 const deck=n('div',null,'record-deck'),body=n('div',null,'record-detail');
 const detailTabs=n('div',null,'subnav');detailTabs.setAttribute('role','tablist');detailTabs.setAttribute('aria-label','研究记录内容');
 const privateTools=n('div',null,'record-tools');
 const main=n('div',null,'record-layout');main.append(deck,body);
 let view=null,offset=0,experimentOffset=0,experimentPageAsOf=null,experimentPager=null,selectedId='',activeTab='evidence',generation=0,busy=false,nativeEvidence=null,prediction=null,undo=null;
 let evidenceSession=null,evidenceWarning='';
 let nativeTurn=0,forecastTurn=0,nativeParsing=false,forecastParsing=false;
 function stopFileReads(){
  nativeTurn++;forecastTurn++;
  if(nativeParsing){nativeFile.value='';nativeNote.textContent='档案操作已更新，未完成的补充证据读取已停止，请重新选择。';}
  if(forecastParsing){forecastFile.value='';forecastNote.textContent='档案操作已更新，未完成的模型报告读取已停止，请重新选择。';}
  nativeParsing=false;forecastParsing=false;
 }
 let preferenceRevision=null,preferenceDirty=false,preferenceConflict=false,knowledgeSearch='',knowledgeFilter='all',knowledgeButtons=[],knowledgeInputs=[];
 const canEdit=ctx.role==='edit';
 const tabs=[['evidence','封存证据'],['knowledge','知识与失效案例'],['replay','证据联动回放'],['timeline','判断轨迹'],['systems','体系分歧'],['screening','筛选去向'],['market','市场位置'],['scorecard','前向评测'],['defense','持仓防守'],['diagnostics','数据诊断']];
 const tabButtons=[];
 const historical=()=>Boolean(at.value)||experimentPageAsOf!==null;
 const alive=id=>id===generation&&!ctx.signal?.aborted;
 const notice=(message,tone='info')=>{status.textContent=message;status.dataset.tone=tone;};
 function clear(message,privacy=false){stopFileReads();knowledgeButtons=[];knowledgeInputs=[];if(privacy){knowledgeSearch='';knowledgeFilter='all';}evidenceSession?.cancel();evidenceWarning='';generation++;busy=false;view=null;experimentPager=null;selectedId='';deck.replaceChildren();body.replaceChildren();if(privacy){experimentOffset=0;experimentPageAsOf=null;nativeEvidence=null;prediction=null;nativeFile.value='';forecastFile.value='';preferenceRevision=null;preferenceDirty=false;preferenceConflict=false;for(const item of Object.values(pref))item.value='';}notice(message);sync();}
 async function evidenceContext(run,asOf,signal=ctx.signal,withComparableSamples=false){
  const response=await ctx.api('/api/research/evidence-workbench?'+new URLSearchParams({mode:'evidence-gaps',symbol:run.symbol,runId:run.id,asOf:String(asOf),
   ...(withComparableSamples?{include:'similar'}:{})}),{signal,timeoutMs:55000});
  const r=response.result,c=r?.evidenceContext;
  if(!response.ok||r?.researchOnly!==true||r.canTrade!==false||r.canNotify!==false||c?.protocol!=='sealed-research-context-v1'||c.schemaVersion!==1||
   c.runId!==run.id||c.symbol!==run.symbol||c.asOf!==asOf||!validHash(c.sourceFingerprint))throw Error('原来源修订身份未能核对');
  if(withComparableSamples&&c.decisionAt!==run.asOf)throw Error('原判断截点不一致');
  return withComparableSamples?{...c,comparableSamples:r.comparableSamples}:c;
 }
 function query(extra={}){
  if(symbol.value&&!/^\d{6}$/.test(symbol.value))throw Error('股票代码须为六位数字');
  const q=new URLSearchParams({offset:String(offset),limit:'20',status:state.value,minScore:minScore.value||'0'});
  if(symbol.value)q.set('symbol',symbol.value);if(selectedId)q.set('runId',selectedId);if(batch.value)q.set('screenId',batch.value);if(comparison.value)q.set('compareId',comparison.value);
  if(at.value){const stamp=Date.parse(at.value+(at.value.length===16?':00':'')+'+08:00');if(!Number.isFinite(stamp))throw Error('历史时点无效');q.set('asOf',String(stamp));}
  if(experimentOffset>0)q.set('experimentOffset',String(experimentOffset));
  if(experimentPageAsOf!==null)q.set('asOf',String(experimentPageAsOf));
  for(const[k,v]of Object.entries(extra))q.set(k,String(v));return q;
 }
 async function read(extra={}, {automatic=false}={}){
  if(!automatic)clearTimeout(filterTimer);
  // Ordinary background reads are not new user intent. In particular they
  // cannot silently cancel a previously requested, explicitly frozen export.
  stopFileReads();
  const id=automatic?generation:++generation;if(!automatic){evidenceSession?.cancel();evidenceWarning='';}busy=true;sync();notice('正在读取封存记录…');
  try{const requested=query(extra),result=await ctx.api('/api/research/workspace?'+requested,{signal:ctx.signal});if(!alive(id))return;
   if(!result.ok||!result.result)throw Error(result.error||'档案不可用');
   const next=verifyArchiveView(result.result,requested),session=evidenceSession;
   if(automatic&&session&&activeTab==='evidence'&&next.selectedRun?.id===session.run.id&&next.selectedRun?.symbol===session.run.symbol&&next.asOf>=session.asOf){
    // Keep fetching; preserve the original displayed cutoff only after an
    // actual original-source/revision/mature-outcome fingerprint comparison.
    let prior=null,current=null;
    try{prior=await session.ready;current=await evidenceContext(next.selectedRun,next.asOf);}
    catch(error){if([401,403].includes(error.status)||error.body?.locked||error.body?.needAuth)throw error;}
    if(!alive(id)||session!==evidenceSession)return;
    if(prior&&current?.sourceFingerprint===prior.sourceFingerprint){view=next;selectedId=view.selectedRun.id;settings();notice(`后台已核对同一原来源；保留本次说明截点 ${clock(session.asOf)}，可返回最新版本重新查看。`);return;}
   }
   if(evidenceSession)evidenceWarning='原来源、版本或身份已变化/无法核对，旧研究说明已失效；';
   // A response already in flight can arrive after focus enters a disclosure.
   // Rebuild the latest facts, retaining only passive reading state for the
   // same immutable record; manual queries and identity changes start afresh.
   const storageReading=automatic&&validHash(view?.selectedRun?.id)&&view.selectedRun.id===next.selectedRun?.id&&view.selectedRun.symbol===next.selectedRun.symbol
    ?captureStorageReading(body.querySelector('[data-storage-review]')):null;
   evidenceSession?.cancel();view=next;selectedId=view.selectedRun?.id||selectedId;render(storageReading);settings();notice(`${evidenceWarning}已读取 ${clock(view.asOf)} 的封存记录。`);
  }catch(error){if(alive(id)){if([401,403].includes(error.status)||error.body?.locked||error.body?.needAuth){clear('研究授权已失效，私有记录和偏好已清空。',true);}else{evidenceSession?.cancel();view=null;deck.replaceChildren();body.replaceChildren();notice(error.message||'研究记录读取失败','error');}}}
  finally{if(alive(id)){busy=false;sync();}}
 }
 async function write(payload,after){
  if(busy||ctx.signal?.aborted||ctx.role!=='edit')return null;
  // A pending filter refresh must not invalidate this write before its receipt arrives.
  clearTimeout(filterTimer);
  stopFileReads();
  if(historical()){notice('历史回放只读；清空历史时点后可保存。','error');return null;}
  if(!canEdit){notice('当前身份没有研究编辑权限。','error');return null;}
  const id=++generation;busy=true;sync();notice('正在保存研究操作…');
  try{const result=await ctx.api('/api/research/workspace',{method:'POST',body:{...payload,requestId:requestId()},signal:ctx.signal});if(!alive(id))return null;
   if(!result.ok)throw Error(result.error||'保存未完成');notice(result.reused?'已复用原封存记录。':'研究操作已保存。');if(after)after(result);return result;
  }catch(error){if(alive(id)){notice((error.message||'保存未完成')+'；输入草稿已保留，请重新读取核对版本。','error');if(payload.action==='preferences')preferenceConflict=true;}return null;}
  finally{if(alive(id)){busy=false;sync();}}
 }
 function knowledgePanel(){
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  knowledgeButtons=[];const k=view?.knowledgeIndex,panel=card('研究知识与失效案例');panel.dataset.knowledgeIndex='true';
  if(k?.mode!=='research-knowledge-v1'||k.status!=='available'||!Array.isArray(k.rows))return append(panel,empty('知识索引尚不可读取','原服务未回传可核对的索引，不能据此判断没有知识记录。'));
  const labels={'current-research':'有效期内研究记录',withdrawn:'已撤回，当前停用',expired:'已到期，当前停用',superseded:'已有后续版本','source-unavailable':'原来源变化或不可用，当前停用'};
  const rows=k.rows.filter(x=>object(x)&&validHash(x.recordId)&&Object.hasOwn(labels,x.status)),search=input('search',knowledgeSearch,'代码、结论、失败案例或来源哈希'),filter=select([['all','全部版本'],['current-research','有效期内研究记录'],['counterexample','成熟预测误差反例'],['withdrawn','已撤回'],['expired','已到期'],['source-unavailable','原来源不可用']]);filter.value=knowledgeFilter;
  filter.setAttribute('aria-label','知识状态');
  const countLabel=n('p','', 'muted'),results=n('div',null,'record-detail');
  function draw(){
   knowledgeSearch=search.value;knowledgeFilter=filter.value;
   const term=search.value.trim().toLowerCase(),matches=rows.filter(r=>(filter.value==='all'||filter.value==='counterexample'&&r.type==='counterexample'||r.status===filter.value)&&(!term||JSON.stringify([r.recordId,r.knowledgeKey,r.summary,r.references]).toLowerCase().includes(term)));
   countLabel.textContent=`本证券范围共 ${k.total} 个版本；匹配 ${matches.length} 个，本次展示 ${Math.min(matches.length,100)} 个。`;
   results.replaceChildren();knowledgeButtons=[];
   for(const r of matches.slice(0,100)){
    const name=r.type==='counterexample'?'成熟预测误差反例':`${r.summary?.symbol||'未知证券'} · 原研究结论`,item=detail(`${name} · 版本 ${r.version} · ${labels[r.status]}`,
     facts({'当前状态':labels[r.status],'可供本地研究':r.usableForResearch===true&&r.status==='current-research'?'可引用原记录；外部真实性未认证':'停用，保留历史证据',
      '知识版本':r.version,'登记时点':clock(r.recordedAt),'有效起点':clock(r.validFrom),'有效截止':clock(r.validUntil),'原来源时点':clock(r.sourceAsOf),
      '原结论':r.summary?.hypothesis||r.summary?.assessment,'含义':r.summary?.meaning,'撤回时点':r.withdrawal?clock(r.withdrawal.recordedAt):null}),
     ...list(r.summary?.opposition).map(x=>row(x.name||x.id,x.reason||'原条件未满足')),
     ...list(r.summary?.errors).map(x=>row(`${x.symbol} · ${x.targetDate}`,`原预测绝对误差 ${value(x.absoluteError)}；朴素参考误差 ${value(x.naiveError)}`)),
     detail('原档案与来源索引',facts({'知识记录':r.recordId,'前一版本':r.previousId,'原来源记录':r.sourceId,'原来源版本':r.sourceRevision,'原来源摘要':r.sourceFingerprint}),
      ...list(r.references).map(ref=>row(ref.source||ref.kind,ref.id))));
    item.dataset.knowledgeRecord=r.recordId;item.dataset.knowledgeStatus=r.status;
    if(r.currentVersion===true&&r.status!=='withdrawn'){
     const withdraw=button('撤回此知识版本',async()=>{if(busy)return;const result=await write({action:'withdraw-knowledge',expectedRevision:k.diagnosticRevision,value:{recordId:r.recordId}});if(result)read();});
     knowledgeButtons.push(withdraw);item.append(withdraw);
    }
    results.append(item);
   }
   if(!matches.length)results.append(empty('没有匹配的已登记版本','筛选只查当前读取范围；未登记、未知与失效状态不互相替代。'));
   sync();
  }
  search.addEventListener('input',draw);filter.addEventListener('change',draw);
  panel.append(n('p','结论与反例引用原不可变档案；撤回、到期或原来源变化后停止当前使用，原时点仍可回放。','muted'),append(n('div',null,'toolbar'),field('检索知识与来源',search),field('知识状态',filter)),countLabel,results);
  const sources=[...(view.selectedRun?[{id:view.selectedRun.id,label:`${view.selectedRun.symbol} · 所选原研究结论`}]:[]),...list(view.researchProblems?.rows).map(p=>({id:p.problemId,label:`成熟预测误差反例 · ${p.hypothesis}`}))];
  const choose=select(sources.map(x=>[x.id,x.label])),until=input('datetime-local');choose.setAttribute('aria-label','知识来源');until.step='1';knowledgeInputs=[choose,until];
  const save=button('登记所选知识来源',async()=>{
   if(busy)return;const validUntil=Date.parse(until.value+(until.value.length===16?':00':'')+'+08:00');
   if(!validHash(choose.value)||!Number.isSafeInteger(validUntil)||validUntil<=Date.now()){notice('请选择原档案并填写未来的有效截止时间。','error');return;}
   const sourceRow=rows.find(r=>r.sourceId===choose.value),sameFamily=sourceRow||rows.find(r=>r.type==='conclusion'&&r.summary?.symbol===view.selectedRun?.symbol&&r.summary?.provider===view.selectedRun?.provider&&choose.value===view.selectedRun.id);
   const latest=sameFamily?rows.find(r=>r.knowledgeKey===sameFamily.knowledgeKey&&r.currentVersion):null;
   const result=await write({action:'record-knowledge',expectedRevision:k.diagnosticRevision,value:{sourceId:choose.value,previousId:latest?.recordId??null,validUntil}});if(result)read();
  },'primary');
  // draw() resets per-row buttons; register the single writer after it.
  const originalDraw=draw;search.removeEventListener('input',draw);filter.removeEventListener('change',draw);
  const redraw=()=>{originalDraw();knowledgeButtons.push(save);sync();};search.addEventListener('input',redraw);filter.addEventListener('change',redraw);
  panel.append(detail('登记原档案为研究知识',n('p','仅接受所选原研究结论或已登记的成熟预测误差问题；有效期由编辑者明确填写，反例不得超过原问题有效期。','muted'),field('知识来源',choose),field('知识有效截止 · 北京时间',until),save));
  redraw();return panel;
 }
 const toolbar=n('div',null,'toolbar');
 const readButton=button('读取研究档案',()=>{offset=0;experimentOffset=0;experimentPageAsOf=null;read();},'primary');
 const latest=button('返回最新版本',()=>{selectedId='';offset=0;experimentOffset=0;experimentPageAsOf=null;read();});
 const review=button('比较已存股票',async()=>{if(nativeParsing||busy||ctx.signal?.aborted)return;if(!/^\d{6}$/.test(symbol.value)){notice('比较已存股票需要六位代码。','error');return;}const result=await write({action:'review',symbol:symbol.value,provider:provider.value,...(nativeEvidence?{nativeEvidence}:{})});if(result){selectedId=result.runId||'';offset=0;read();}});
 const exportButton=button('导出当前证据',async()=>{
  if(!view||busy)return;
  const id=++generation,snapshot=view;
  try{
   const q=query({export:'1',asOf:snapshot.asOf,...(snapshot.selectedRun?.id?{runId:snapshot.selectedRun.id}:{})});
   const result=await ctx.api('/api/research/workspace?'+q,{signal:ctx.signal});
   if(!alive(id))return;
   const data=result?.result,r=snapshot.selectedRun;
   if(!result?.ok||data?.mode!=='research-reproducible-export'||data.asOf!==snapshot.asOf||
      data.researchOnly!==true||data.canTrade!==false||data.canNotify!==false||data.productionWeightsChanged!==false||
      (data.run?.id??null)!==(r?.id??null)||data.run?.symbol!==r?.symbol||
      data.run?.observationHash!==r?.observationHash||data.timelineScope?.offset!==snapshot.runs?.offset||
      data.timelineScope?.limit!==snapshot.runs?.limit)
     throw Error('导出内容与选中版本或历史时点不一致，未生成文件。');
   download('fayo-research-evidence.json',data);
  }catch(error){if(alive(id))notice(error.message,'error');}
 });
 toolbar.append(readButton,latest,review,exportButton);
 for(const[key,label]of tabs){const tab=button(label,()=>{const paged=offset!==0;activeTab=key;offset=0;if(paged)read();else render();});tab.setAttribute('role','tab');tab.dataset.recordTab=key;tabButtons.push(tab);detailTabs.append(tab);}
 detailTabs.addEventListener('keydown',event=>{const i=tabButtons.indexOf(event.target);if(i<0)return;const j=event.key==='Home'?0:event.key==='End'?tabButtons.length-1:event.key==='ArrowRight'?(i+1)%tabButtons.length:event.key==='ArrowLeft'?(i+tabButtons.length-1)%tabButtons.length:null;if(j==null)return;event.preventDefault();tabButtons[j].focus();});
 const prev=button('上一页',()=>{if(!view||busy)return;offset=Math.max(0,offset-20);read({asOf:view.asOf});}),next=button('下一页',()=>{if(!view||busy)return;offset+=20;read({asOf:view.asOf});}),pageNote=n('span');
 const pagination=append(n('div',null,'toolbar'),prev,pageNote,next);
 function sync(){nativeFile.disabled=busy||!canEdit;forecastFile.disabled=busy||historical()||!view||!canEdit;for(const control of [...knowledgeButtons,...knowledgeInputs])control.disabled=busy||historical()||!view||!canEdit;readButton.disabled=busy||!canEdit;latest.disabled=busy||!canEdit;review.disabled=busy||nativeParsing||historical()||!canEdit;exportButton.disabled=busy||!view;prev.disabled=busy||!view||offset===0;const total=activeTab==='screening'?view?.screening?.total:activeTab==='timeline'?view?.timelineTotal:activeTab==='scorecard'?view?.forecastEvaluation?.total:view?.runs?.total;next.disabled=busy||offset+20>=(total||0);pageNote.textContent=total?`${offset+1}—${Math.min(offset+20,total)} / ${total}`:'暂无已读取分页';savePreferences.disabled=busy||historical()||!view||preferenceConflict||!canEdit;restorePreference.disabled=busy||historical()||!view||!canEdit;freeze.disabled=busy||forecastParsing||historical()||!view?.forecastEvaluation?.freezeAllowed||!prediction||!canEdit;forecastInput.disabled=!view?.forecastEvaluation?.input||busy;savePreset.disabled=busy||historical()||!view||!canEdit;restorePreset.disabled=busy||historical()||!view||!canEdit;if(experimentPager){experimentPager.earlier.disabled=busy||experimentPager.offset===0;experimentPager.later.disabled=busy||!experimentPager.hasMore;}}
 function render(storageReading=null){
  experimentPager=null;
  evidenceSession?.cancel();
  tabButtons.forEach((el,i)=>{const selected=tabs[i][0]===activeTab;el.setAttribute('aria-selected',String(selected));el.tabIndex=selected?0:-1;});
  deck.replaceChildren();body.replaceChildren();if(!view){body.append(empty('尚未读取档案','筛选条件只决定读取范围，不会重新扫描行情或改变生产规则。'));sync();return;}
  const versions=list(view.runs?.rows);
  deck.append(n('h3','版本书签'));
  if(!versions.length)deck.append(empty('暂无封存研究','可先在数据工作台采集真实股票，再比较已存资料。'));
  for(const run of versions){const item=button(`${run.name||run.symbol} · ${run.tradeDate||'日期未知'}`,()=>{selectedId=run.id;read({asOf:view.asOf});});item.className='fy-button fy-record-choice';item.setAttribute('aria-pressed',String(run.id===selectedId));item.append(n('small',`${clock(run.recordedAt)} · ${run.id?.slice(0,10)||'未知版本'}`));deck.append(item);}
  const r=view.selectedRun;
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x),count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
  const reasonLabels={'schemaVersion-missing':'原结构版本未登记','schemaVersion-unsupported':'原结构版本尚不支持','asOf-missing-or-invalid':'原可用时点缺失或矛盾',
   'symbol-missing-or-invalid':'证券身份缺失或无效','tradeDate-missing-or-invalid':'原交易日缺失或无效','provider-missing-or-unsupported':'来源缺失或尚不支持',
   'priceBasis-missing-or-unsupported':'复权口径缺失或尚不支持','systems-missing-or-incompatible':'策略体系字段缺失或结构不兼容',
   'conditions-missing-or-incompatible':'条件字段缺失或结构不兼容','evidence-missing-or-incompatible':'证据字段缺失或结构不兼容',
   'bars-missing-or-incompatible':'历史行情字段缺失或结构不兼容','tradeDates-missing-or-incompatible':'原交易日期范围缺失或不兼容'};
  const reasons=values=>list(values).filter(x=>typeof x==='string').map(x=>reasonLabels[x]||x);
  const storage=view.storageReview,storagePanel=detail('档案覆盖与读取范围');storagePanel.setAttribute('data-storage-review','true');
  if(storage?.schemaVersion===1&&storage.mode==='research-storage-review'&&storage.researchOnly===true&&storage.canTrade===false&&storage.canNotify===false){
   const counts=storage.counts||{},cost=storage.readCost||{},retention=storage.retention||{},coverage=storage.coverage||{};
   const consistent=['physicalCommitted','cutoffVisible','hiddenAfterCutoff','selected'].every(k=>count(counts[k])!==null)&&
    counts.physicalCommitted===counts.cutoffVisible+counts.hiddenAfterCutoff&&counts.selected<=counts.cutoffVisible;
   storagePanel.append(n('p',storage.availability==='not-present'?'尚无已提交档案；完整历史覆盖未知。':'最后稳定的已提交物理视图'+(cost.physicalPartitionRead===false?'：完整链核验后逻辑筛选，没有物理分区读取':'，物理分区范围尚未核验')+'；提交 JSON 体积不是累计读取量，也不代表历史时点的磁盘容量。','muted'),
    facts({'查询截点':clock(storage.asOf),'稳定视图观察时点':clock(storage.observedAt),'物理已提交':consistent?counts.physicalCommitted:null,
     '截点可见':consistent?counts.cutoffVisible:null,'截点后隐藏':consistent?counts.hiddenAfterCutoff:null,'本次选中':consistent?counts.selected:null,
     '稳定视图文件数':count(cost.verifiedFiles),'已提交 JSON 字节':count(cost.committedJsonBytes),'截点可见提交字节':count(cost.cutoffVisibleBytes),
     '读取尝试次数':count(cost.attempts),'累计完整缓冲读取次数':count(cost.completeBufferReads),'累计完整缓冲读取字节':count(cost.completeBufferBytes),
     '保护记录':count(retention.protectedCommittedRecords),'可删除记录':retention.automaticDeletionAuthorized===false&&retention.deletableCommittedRecords===0?0:null,
     '预期完整记录数':coverage.expectedRecords===null?'未知（无外部完整清单）':null,'完整历史覆盖':coverage.completeHistoryCertified===false?'完整历史覆盖未知':'认证状态待核验',
     '外部引用闭环':coverage.externalReferenceClosureCertified===false?'外部引用未认证':'认证状态待核验','结构隔离分析':count(view.readCompatibility?.quarantinedAnalysisCount)}),
    n('p','累计读耗仅统计该次原读取回执的完整缓冲读取（含有界重读），不是所有底层 I/O；旧回执缺失时保持未知。原记录保护状态见上方，本页没有自动清理、恢复账户或删除操作。','muted'),
    detail('写入日增长（不是交易日）',n('p','按北京时间实际 recordedAt 写入日，不是交易日或每日行情增长率。','muted'),
     ...list(storage.growth?.byRecordedDay).filter(object).map(x=>row(x.recordedDay||'写入日未知',`${value(count(x.records))} 条 · ${value(count(x.bytes))} 字节`))),
    detail('本页原记录与血缘',facts({'本范围记录':count(storage.records?.total),'分页偏移':count(storage.records?.offset),'本页上限':count(storage.records?.limit)}),
     ...list(storage.records?.rows).filter(object).map(x=>storageRecordDetail(x.runId,`${x.symbol||'身份未知'} · ${x.kind||'类型未知'} · ${(x.runId||'').slice(0,12)}`,
      facts({'原记录':x.runId,'原序号':x.sequence,'实际写入':clock(x.recordedAt),'原证据时点':clock(x.evidenceAsOf),'原交易日':x.tradeDate,'原文件字节':count(x.bytes),
       '结构状态':x.compatibility?.status==='legacy-partial'?'旧记录结构不完整':'结构读回不等于证据验收','原条件条目（非通过数）':count(x.compatibility?.conditionCount),
       '原证据条目':count(x.compatibility?.evidenceCount),'原来源引用条目':count(x.compatibility?.sourceReferenceCount),
       '数值评估':x.compatibility?.analysisRead?.numericalEvaluation==='unavailable'?'未知':x.compatibility?.analysisRead?.numericalEvaluation==='available'?'原结构可读取（未证明有效）':'未知'}),
      facts({'父记录':x.lineage?.parent?.runId,'父引用状态':x.lineage?.parent?.status==='resolved-in-visible-chain'?'本可见链中已找到':x.lineage?.parent?.status==='not-found-in-visible-chain'?'本可见链中未找到':'未知',
       '输入摘要':x.lineage?.inputHash,'源码提交':x.lineage?.code?.commit,'源码指纹':x.lineage?.code?.fingerprint}),
      lineageDetails(x.lineage,{runId:x.runId,asOf:view.asOf}),
      n('p','哈希与声明引用不等于已重验外部对象、因果或完整可复现认证。','muted')))));
  }else storagePanel.append(n('p','此响应尚无可核对的档案读取范围回执，覆盖和存储成本未知。','muted'));
  body.append(storagePanel);
  restoreStorageReading(storagePanel,storageReading);
  const compatibility=view.readCompatibility?.selected,localMissing=r&&['systems','conditions','evidence'].some(k=>!Array.isArray(r[k])||r[k].some(x=>!object(x)));
  if(r&&['evidence','systems','market'].includes(activeTab)&&(compatibility?.numericalEvaluation==='unavailable'||localMissing)){
   body.append(card('原记录结构待核验',facts({'原记录身份':r.id,'股票':r.symbol,'名称':r.name,'原交易日':r.tradeDate,'来源':r.provider,'原判断时点':clock(r.asOf),'原封存时点':clock(r.recordedAt)}),
    n('p','原记录与字段保留；当前条件、体系及市场数值判断未知，不用此前可读结果替代，也不调用模型补造。','muted'),
    ...reasons(compatibility?.reasons).map(x=>n('p',x)),localMissing?n('p','原显示所需的字段结构缺失或不兼容，尚不能安全评估。','muted'):null));sync();return;
  }
  if((activeTab==='evidence'||activeTab==='market')&&view.dailyConclusion){
   const daily=view.dailyConclusion;
   const matchingScreen=Boolean(daily.sourceScreenId)&&daily.sourceScreenId===view.screening?.runId;
   const inputTotal=matchingScreen?view.screening.inputTotal:null;
   const hasInput=Number.isSafeInteger(inputTotal)&&inputTotal>=0;
   const missingInput=matchingScreen?'历史筛选缺少原输入清单':'缺少当时的筛选回执';
   const candidate=c=>detail(`${c.symbol} ${c.name||''}`,
    facts({'所属板块':c.sector?.name,'策略版本':c.strategyVersion,'适用期限':c.horizon,'原判断时点':clock(c.sourceAsOf),'有效期':clock(c.expiresAt),'原信号':c.signalId,
     '入选依据':list(c.satisfied).map(x=>x.name||x.id).join('；'),'等待条件':list(c.waiting).join('；'),'反面证据与风险':list(c.counterEvidence).join('；'),'失效条件':list(c.invalidation).join('；'),'资料缺口':list(c.reasons).join('；')}));
   body.append(card('日常研究结论',n('p',daily.market?.conclusion||'市场状态未知'),
    facts({'查看日期':daily.viewDate,'市场证据日':daily.market?.tradeDate,'原扫描范围':hasInput?inputTotal:missingInput,'优先 / 观察':hasInput?`${daily.priority.length} / ${daily.watch.length}`:null,'筛选来源':daily.sourceScreenId}),
    detail('关注方向与风险',...list(daily.directions).map(x=>row(x.name,`${value(x.relativeReturn)} · 成员覆盖 ${value(x.breadth?.coverage)}`)),...list(daily.risks?.rows).map(x=>n('p',x))),
    detail('优先候选与依据',...(daily.priority.length?daily.priority.map(candidate):[n('p',hasInput?daily.noOpportunityReason:missingInput)])),
    detail('观察名单与等待条件',...daily.watch.map(candidate)),
    detail('相较上一版的变化',facts({'筛选变化':daily.changes?.screen?.status==='compared'?daily.changes.screen.total:null,'原筛选版本':daily.changes?.screen?.previousScreenId,'原研究版本':daily.changes?.analysis?.previousRunId}),
     ...list(daily.changes?.screen?.rows).map(x=>row(x.symbol,`${value(x.before)} → ${value(x.after)} · ${x.reason}`))),
    n('p','完整依据、拒绝与截取原因保留在原档案。没有合格机会时优先名单为空；研究顺序不代表上涨概率。','muted')));
  }
  if(activeTab==='evidence'){
   if(!r){body.append(empty('选择一条研究记录','每次判断保留原始来源、条件和失效依据。'));sync();return;}
   body.append(card(`${r.name||''} ${r.symbol}`,facts({'数据截止日':r.tradeDate,'来源':r.provider,'封存时间':clock(r.recordedAt),'研究版本':r.id})));
   const evidence=new Map(list(r.evidence).map(e=>[e.id,e]));
   const checks=list(r.conditions).map(c=>{const d=detail(`${c.name||c.field} · ${value(c.status)}`,facts({'条件':`${value(c.field)} ${value(c.op)} ${value(c.threshold)}`,'观察值':c.value,'判断理由':c.reason,'失效条件':c.invalidation}));
    for(const id of list(c.evidenceIds)){const e=evidence.get(id);if(e)d.append(facts({'证据来源':e.source,'来源原始时点':clock(e.sourceTimestamp),'覆盖期终点':clock(e.periodEnd),'首次可用':clock(e.availableAt),'接收时点':clock(e.receivedAt),'缺失原因':e.missingReason,'封存引用':e.evidenceRef}));}return d;});body.append(card('判断依据',...checks));
   const answers=n('div',null,'detail-grid');answers.setAttribute('aria-live','polite');
   const detailAsOf=view.asOf;let question=null,questionTurn=0;
   const model=createModelTools(ctx,{run:r,asOf:detailAsOf,question:()=>question,alive:()=>answers.isConnected&&view?.selectedRun?.id===r.id,
    onContext:c=>{const s=evidenceSession;if(s?.run.id===r.id&&c?.runId===r.id&&c.symbol===r.symbol&&c?.asOf===s.asOf&&
     c.protocol==='sealed-research-context-v1'&&c.schemaVersion===1&&validHash(c?.sourceFingerprint))s.ready=Promise.resolve(c);}});
   const ask=append(n('div',null,'toolbar'),...questions.map(([key,label])=>button(label,async()=>{
     if(ctx.role!=='edit'||ctx.signal?.aborted)return;
     evidenceSession?.cancel();question=key;const turn=++questionTurn;model.reset();
     const request=new AbortController(),cutoff=detailAsOf,session={run:{id:r.id,symbol:r.symbol},asOf:cutoff,ready:null,cancel(){request.abort();model.reset();questionTurn++;if(evidenceSession===session)evidenceSession=null;}};
     const active=()=>evidenceSession===session&&turn===questionTurn&&!request.signal.aborted&&!ctx.signal?.aborted&&ctx.role==='edit'&&answers.isConnected&&
      view?.selectedRun?.id===r.id&&view.selectedRun.symbol===r.symbol;
     evidenceSession=session;const evidence=evidenceContext(r,cutoff,request.signal,key==='history');session.ready=evidence.catch(()=>null);
     const a=explainSealedResearch({...view,selectedRun:r,asOf:detailAsOf},key),intro=n('p',a.reason,'muted');
     answers.replaceChildren(intro,facts({'研究引用':a.runId,'原判断截点':clock(a.decisionAt),'查看截点':clock(a.asOf)}));
     for(const row of a.rows)answers.append(detail(row.name+' · '+value(row.status),facts({'原策略体系':row.system,'原策略版本':row.version,'原条件':`${value(row.field)} ${value(row.op)} ${value(row.threshold)}`,'原观察值':row.value,'原条件状态':row.archivedStatus,'原判断理由':row.reason,'原失效条件':row.invalidation,'当前是否失效':row.currentValidity,'证据缺口':row.missing,'原引用':row.refs}),...row.evidence.map(e=>facts({'证据引用':e.evidenceRef,'证据节点':e.id,'来源':e.source,'原字段':e.field,'原字段值':e.value,'原始时点':clock(e.sourceTimestamp),'覆盖期终点':clock(e.periodEnd),'首次可用':clock(e.availableAt),'实际接收':clock(e.receivedAt)}))));
     if(key==='history')try{
      const c=await evidence;if(!active())return;
      const result=renderComparableSamples(c.comparableSamples,{run:r,asOf:cutoff});intro.remove();answers.append(result);
     }catch(error){
      if(!active())return;
      if([401,403].includes(error.status)||error.body?.locked||error.body?.needAuth){clear('研究授权已失效，私有记录和偏好已清空。',true);return;}
      intro.textContent='同条件历史样本未就绪：'+(error.message||'原样本回执不可核对');
     }
   })));
   body.append(card('研究证据五问',n('p','规则解释与实际模型调用严格分开。只读原封存档案，不改变策略或交易。','muted'),ask,answers,model.node));
   const refs=detail('原始来源与版本',facts({'原件版本':r.id,'行情来源':r.provider,'写入时间':clock(r.recordedAt)}));if(!list(r.sourceRefs).length)refs.append(n('p','原件未附可核对的外部来源引用。','muted'));for(const ref of list(r.sourceRefs)){if(!object(ref)){refs.append(n('p','原来源字段无效，待核验。','muted'));continue;}refs.append(facts({'来源':ref.source,'内容指纹':ref.hash}),ref.url?link(ref.url,'打开原始来源'):n('span','来源地址未知'));}
   if(validHash(r.observationHash)&&Number.isSafeInteger(r.recordedAt)&&r.recordedAt<=detailAsOf){
    const output=n('div');output.setAttribute('role','status');
    const verify=button('核对原版日线',async()=>{
     if(verify.disabled||ctx.signal?.aborted)return;
     const current=()=>refs.isConnected&&!ctx.signal?.aborted&&view?.selectedRun?.id===r.id;
     verify.disabled=true;output.textContent='正在核对原始行情版本…';
     try{
      const query=new URLSearchParams({symbol:r.symbol,provider:r.provider,view:'bars',asOf:String(r.recordedAt),observationHash:r.observationHash});
      const reply=await ctx.api('/api/research/stock-observations?'+query,{signal:ctx.signal});
      if(!current())return;
      if(!reply?.ok)throw Error();
      const checked=originalBarsReceipt(r,reply.result);
      output.replaceChildren(facts({'原行情版本':checked.revision,'逐根核对':checked.count+' 根未复权日线',
       '末日收盘价（元）':checked.last.close,'末日行情首次可知':clock(checked.last.knownAt),
       '行情入档':clock(checked.recordedAt),'观察摘要':r.observationHash}));
     }catch{if(current())output.textContent='原版日线缺失或回执不一致，未使用当前行情替代。';}
     finally{if(current())verify.disabled=false;}
    });
    refs.append(verify,output);
   }
   body.append(refs);
  }else if(activeTab==='knowledge'){
   body.append(knowledgePanel());
  }else if(activeTab==='replay'){
   body.append(createResearchReplay(ctx,{symbol:r?.symbol||symbol.value,runId:r?.id,asOf:view.asOf,memory:ctx.viewMemory}));
  }else if(activeTab==='timeline'){
   body.append(card('判断轨迹',...list(view.timeline).map(item=>detail(`${item.tradeDate||'日期未知'} · ${clock(item.asOf)}`,facts({'来源':item.provider,'目标日':item.targetDate,'比较状态':item.changes?.status}),...list(item.changes?.systemChanges).map(c=>row(value(c.system),`${value(c.before)} → ${value(c.after)}`)),...list(item.changes?.changes).map(c=>row(c.name||c.condition,`${value(c.kind)} · ${value(c.before)} → ${value(c.after)}`))))));
  }else if(activeTab==='systems'){
   body.append(card('四套体系独立判断',...list(r?.systems).map(s=>detail(`${s.label} · ${value(s.verdict)}`,facts({'已知 / 全部条件':`${value(s.known)} / ${value(s.total)}`,'证据覆盖':s.coverageOnly?'仅表示可读取评分证据，体系结论仍由原生评估器给出':'原体系判断'}),...['support','opposition','missing'].map(key=>detail(({support:'支持',opposition:'反对',missing:'缺失'})[key],...list(s[key]).map(x=>row(x.name||x.field,`${value(x.value)} · ${value(x.reason)}`))))))));
  }else if(activeTab==='screening'){
   const screen=view.screening||{};body.append(card('筛选流向',screen.runId&&strategyParameters(screen.strategyBinding),facts({'查询状态':screen.lookupStatus,'原始输入股票数':screen.inputTotal,'资料性质':screen.provenance}),...list(screen.funnel?.steps).map(s=>row(s.label,`${s.before} → ${s.after} · 移出 ${s.removed} · 未知 ${s.unknown}`)),...list(screen.rows).map(item=>detail(`${item.symbol} ${item.name||''} · ${value(item.status)}`,button('查看该股票',()=>{symbol.value=item.symbol;selectedId='';offset=0;read();}),facts({'首次淘汰原因':item.firstReason}),...list(item.reasons).map(x=>row(value(x.stage),`${value(x.status)} · ${value(x.reason)}`))))));
  }else if(activeTab==='market'){
   body.append(card('市场与题材位置',facts({'市场环境':r?.regime,'环境含义':r?.regimeMeaning,'范围与缺口':view.marketPosition?.reason}),...list(view.marketPosition?.boards).map(b=>detail(`${b.name} · ${value(b.phase)}`,facts({'角色':b.role,'数据日':b.tradeDate,'成员覆盖':`${value(b.observedMembers)} / ${value(b.memberCount)}`,'已观测成员名次':b.rankRange?b.rankRange.best+'–'+b.rankRange.worst:b.rank,'计入缺报价成员的可能名次':b.fullMembershipRankBounds?b.fullMembershipRankBounds.best+'–'+b.fullMembershipRankBounds.worst:null,'成员涨跌幅四分位距（百分点）':b.returnDispersion?.returnIqrPctPoints,'阶段依据':b.phaseBasis,'角色依据':b.roleBasis}),...list(b.history).map(x=>row(x.date,`${value(x.changePct)}%`))))));
   const market=view.marketLinkage;if(market)body.append(card('大盘—板块—个股证据',facts({'状态':market.status,'交易日':market.tradeDate,'相同市场日':market.sameMarketTradeDate,'限制':market.limitation||market.reason}),...list(market.boards||market.industryBoards).map(x=>detail(x.name||x.code,facts({'板块类型':x.category,'相对收益':x.return,'证据时点':clock(x.knownAt)})))));
  }else if(activeTab==='scorecard'){
   body.append(card('策略前向成绩',...list(view.scorecard?.groups).map(g=>detail(`${value(g.system)} · ${value(g.regime)} · ${g.horizon}日`,facts({'状态':g.status,'策略版本':g.version,'原始 / 通过 / 拒绝 / 未知':`${g.total} / ${g.passed} / ${g.rejected} / ${g.unknown}`,'待到期':g.pending,'缺少后续证据':g.missing,'可观察价格样本':g.observedPriceCount,'成本化样本':g.modeledCount,'独立股票数':g.distinctSymbols,'独立信号日':g.independentSignalDays,'非重叠窗口':g.nonOverlappingWindows,'平均价格变化 %':g.averagePriceReturnPct,'成本后估计 %':g.averageNetReturnPct,'同口径超额 %':g.excessReturnPct}))),...list(view.scorecard?.limitations).map(text=>n('p',text,'muted'))));
   body.append(costStressReadout(view));
   const f=view.forecastEvaluation||{};body.append(card('模型前向评测',facts({'状态':f.status,'输入比较口径':f.inputComparison,'配置组数':f.groupTotal,'记录总数':f.total}),...list(f.groups).map(g=>detail(`${g.model?.id||'未知模型'} / ${g.model?.revision||'未知版本'} · ${g.horizon}日`,forecastGroupFacts(g))),...list(f.pairs?.rows).map(p=>detail(`${p.modelA?.id} ↔ ${p.modelB?.id} · ${p.horizon}日`,facts({'同输入配对样本':p.samples,'A 已观察 / 已冻结':p.coverageA?String(p.coverageA.observed)+' / '+p.coverageA.frozen:null,'B 已观察 / 已冻结':p.coverageB?String(p.coverageB.observed)+' / '+p.coverageB.frozen:null,'MAE A':p.maeA,'MAE B':p.maeB,'误差差值 A−B':p.deltaMaeAminusB}))),...list(f.rows).map(x=>row(`${x.symbol} ${x.targetDate}`,`${value(x.status)} · 预测 ${value(x.point)} / 实际 ${value(x.actual)} · 误差 ${value(x.absoluteError)}`)),n('p','子集覆盖只统计有效区间结果；缺失结果须结合全部到期覆盖边界查看。模型声明的价格区间目标不等于盈利概率或独立校准认证。','muted'),...list(f.limitations).map(text=>n('p',text,'muted'))));
   body.append(forecastHorizonView(f.horizonContexts));
  }else if(activeTab==='defense'){
   body.append(card('持仓研究防守',...list(view.defense?.rows).filter(object).map(p=>detail(`${p.name||p.symbol} · ${p.status==='research-structure-unavailable'?'当前研究未知（结构不完整）':value(p.status)}`,facts({'账户':p.accountId,'原报价年龄 ms':p.quoteAgeMs,'判断数据日':p.currentTradeDate,'封存时间':clock(p.currentEvidenceAt),'成本变化 %':p.costChangePct,'集中度 %':p.weightPct,'锁仓':p.locked,'静默':p.muted,'原入选依据':p.entryRunId,'当前原记录':p.currentRunId,'此前可读记录':p.latestReadableRunId,'条件评估':p.conditionsEvaluation==='unavailable'?'未知，不回退此前正常结论':null,'结构缺口':reasons(p.researchReadCompatibility?.reasons).join('；')||null,'缺失证据':p.missing,'回避板块':p.avoidedBoards}),...list(p.invalidated).filter(object).map(x=>row('原条件失效',x.name)))),facts({'说明':view.defense?.reason||view.defense?.meaning||'没有可读取的原账户资料，不能据此判断券商账户为空。'})));
  }else if(activeTab==='diagnostics'){
   const archive=projectNativeExperimentSummary(view.nativeExperiments,view.asOf);
   const experiments=card('历史实验摘要');experiments.classList.add('fy-native-experiments');experiments.dataset.nativeExperiments=archive.status;
   experiments.append(n('p','仅回看原存档，不重新运行；历史研究不代表真实成交、排名或策略晋级。','muted'));
   if(archive.status==='unavailable')experiments.append(empty('实验目录待核验',archive.storageAvailability==='not-present'?'当前读取未发现原私有档案；不能把缺失当作已验证零记录。':'当前响应缺少可核对的原实验摘要。'));
   else{
    experiments.append(facts({'研究截点 · 北京时间':clock(archive.asOf),'原登记范围':archive.requestedSymbol||'全部已登记证券',
     '原档案读取':archive.storageAvailability==='verified'?'已校验原档案链':'旧服务未回传档案校验状态',
     '可见登记总数':archive.total,'本次展示':archive.rows.length,'孤立结果记录':archive.orphanTerminalCount,
     '未知协议记录':archive.unsupportedRecordCount,'证券范围未知记录':archive.unresolvedScopeCount}));
    if(!archive.rows.length)experiments.append(archive.status==='unresolved'?empty('实验记录尚待关联','原记录有未决事项，不能据此推断实验结果。'):empty('当前范围未见实验登记','未生成替代实验、收益或排行榜。'));
    for(const item of archive.rows)experiments.append(detail(`${item.experimentId||'未知实验'} · ${item.label}`,
     facts({'状态':item.label,'登记时点 · 北京时间':clock(item.recordedAt),'虚拟初始资金（元）':item.initialCash,
      '原完成记录':item.completedCount,'原失败记录':item.failedCount}),n('p',item.reason,'muted'),
     detail('原记录引用',facts({'登记记录':item.registrationId,'归档结果':item.resultId,'源码观察指纹':item.programFingerprint}))));
    if(archive.hasMore||archive.offset>0)experiments.append(n('p',archive.rows.length?`当前展示第 ${archive.offset+1}—${archive.offset+archive.rows.length} 条，可见登记共 ${archive.total} 条。`:`当前页无记录，可见登记共 ${archive.total} 条。`,'muted'));
    if(archive.canPage){
     const movePage=target=>{if(busy)return;experimentOffset=target;experimentPageAsOf=view.asOf;earlier.disabled=later.disabled=true;read();};
     const earlier=button('实验上一页',()=>movePage(Math.max(0,archive.offset-20))),later=button('实验下一页',()=>movePage(archive.offset+20));
     experimentPager={earlier,later,offset:archive.offset,hasMore:archive.hasMore};
     earlier.disabled=busy||archive.offset===0;later.disabled=busy||!archive.hasMore;
     experiments.append(append(n('div',null,'toolbar'),earlier,later));
    }else if(archive.hasMore)experiments.append(n('p','更多已存记录暂不可读取。','muted'));
   }
   body.append(experiments);
   body.append(card('分析诊断',...list(view.quality?.sources).map(x=>row(x.source,`已知 ${x.known}/${x.total} · 缺失 ${x.missing}`)),...list(view.quality?.gaps).map(x=>row(x.field,`${x.affectedStrategies} 个体系 · ${value(x.reason)}`)),...list(view.diagnostics).map(d=>detail(`${clock(d.asOf)} · ${value(d.status)}`,...list(d.stages).map(x=>row(x.stage,`${value(x.status)}${x.durationMs!=null?' · '+x.durationMs+'ms':''}`)),row('继续条件',d.retry))),facts({'指标预热':view.inputAudit?.warmupStatus,'历史可得性':view.inputAudit?.pointInTime?.meaning}),...list(view.drift?.reports).map(d=>detail(`${d.before} → ${d.after}`,facts({'同股':d.matched,'新增':d.added,'移出':d.removed,'未知比例变化':`${value(d.beforeUnknownRate)} → ${value(d.afterUnknownRate)}`,'归因':d.attribution})))));
  }
  if(!body.childElementCount)body.append(empty('该分类尚无证据','当前已存档案没有此类结果，未生成替代数据。'));sync();
 }
 function fillOptions(el,options,emptyLabel){const chosen=el.value,prior=el.selectedOptions?.[0]?.textContent;el.replaceChildren();const first=n('option',emptyLabel);first.value='';el.append(first);for(const item of options){const opt=n('option',item.label);opt.value=item.value;el.append(opt);}if(chosen&&!options.some(x=>x.value===chosen)&&prior){const retained=n('option',prior.endsWith('（保留所选）')?prior:prior+'（保留所选）');retained.value=chosen;el.append(retained);}if(chosen)el.value=chosen;}
 const pref={objective:input('text','','研究目标'),horizonDays:select([['1','1 日'],['5','5 日'],['20','20 日'],['60','60 日']]),maxPositionPct:input('number','30'),avoidSectors:input('text','','逗号分隔'),excludedSymbols:input('text','','六位代码，逗号分隔'),unresolved:n('textarea')};pref.horizonDays.value='5';pref.maxPositionPct.min='1';pref.maxPositionPct.max='100';
 for(const control of Object.values(pref))control.addEventListener('input',()=>{preferenceDirty=true;});
 const preferenceNotice=n('p','读取档案后可编辑研究偏好，不改变生产交易配置。','muted');
 const preferenceHistory=select([]),presets=select([]),presetHistory=select([]),presetName=input('text','','筛选模板名称');
 function settings(){
  const p=view?.preferences;if(p){if(preferenceDirty&&preferenceRevision!==null&&preferenceRevision!==p.revision){preferenceConflict=true;preferenceNotice.textContent='服务端偏好已有新版本；本地草稿已保留。请选择保留草稿并重基，或载入服务端版本。';}else if(!preferenceDirty)loadPreference(p.value);preferenceRevision=p.revision;fillOptions(preferenceHistory,list(p.history).map(x=>({value:String(x.revision),label:`版本 ${x.revision} · ${clock(x.recordedAt)}`})),'选择历史偏好');}
  fillOptions(batch,list(view?.screenRuns).map(x=>({value:x.id,label:`${clock(x.asOf)} · ${x.total}只`})),'最新筛选批次');fillOptions(comparison,list(view?.runs?.rows).map(x=>({value:x.id,label:`${x.symbol} · ${clock(x.recordedAt)} · ${x.id.slice(0,8)}`})),'不对照其他版本');fillOptions(presets,list(view?.presets).map(x=>({value:x.name,label:`${x.name} · 版本${x.revision}`})),'选择筛选模板');presetVersions();
  if(prediction&&prediction.inputFingerprint!==view?.forecastEvaluation?.input?.inputFingerprint){prediction=null;forecastFile.value='';forecastNote.textContent='研究输入发生变化，已清除未封存预测。';}sync();
 }
 function loadPreference(p={}){pref.objective.value=p.objective||'';pref.horizonDays.value=String(p.horizonDays??5);pref.maxPositionPct.value=p.maxPositionPct==null?'':String(p.maxPositionPct);pref.avoidSectors.value=list(p.avoidSectors).join('、');pref.excludedSymbols.value=list(p.excludedSymbols).join('、');pref.unresolved.value=list(p.unresolved).join('\n');preferenceDirty=false;preferenceConflict=false;preferenceNotice.textContent='偏好只作用于研究视图，版本冲突时不会覆盖其他设备的修改。';}
 function preferenceValue(){return {objective:pref.objective.value,horizonDays:Number(pref.horizonDays.value),maxPositionPct:pref.maxPositionPct.value===''?null:Number(pref.maxPositionPct.value),avoidSectors:pref.avoidSectors.value.split(/[,，、]/).map(x=>x.trim()).filter(Boolean),excludedSymbols:pref.excludedSymbols.value.split(/[,，、]/).map(x=>x.trim()).filter(Boolean),unresolved:pref.unresolved.value.split('\n').map(x=>x.trim()).filter(Boolean)};}
 const savePreferences=button('保存偏好',async()=>{if(preferenceConflict||preferenceRevision===null)return;const r=await write({action:'preferences',expectedRevision:preferenceRevision,value:preferenceValue()});if(r){preferenceDirty=false;preferenceConflict=false;read();}},'primary');
 const restorePreference=button('恢复所选历史版本',async()=>{if(!preferenceHistory.value)return;const r=await write({action:'restore-preferences',expectedRevision:view.preferences.revision,revision:Number(preferenceHistory.value)});if(r){preferenceDirty=false;read();}});
 const keepDraft=button('保留草稿并重基',()=>{if(!view)return;preferenceRevision=view.preferences.revision;preferenceConflict=false;preferenceNotice.textContent='已保留当前草稿，下一次保存将基于刚读取的服务端版本。';sync();});
 const discardDraft=button('载入服务端偏好',()=>{if(view?.preferences)loadPreference(view.preferences.value);sync();});
 const preferencePanel=detail('研究偏好与版本',append(n('div',null,'fields'),...Object.entries(pref).map(([key,el])=>field(({objective:'研究目标',horizonDays:'观察周期 / 日',maxPositionPct:'集中度关注线 %',avoidSectors:'回避板块',excludedSymbols:'排除股票',unresolved:'未完成事项'})[key],el))),preferenceNotice,append(n('div',null,'toolbar'),savePreferences,keepDraft,discardDraft),field('偏好历史',preferenceHistory),restorePreference);
 function presetVersions(){const p=list(view?.presets).find(x=>x.name===presets.value);fillOptions(presetHistory,list(p?.history).map(x=>({value:String(x.revision),label:`版本 ${x.revision} · ${clock(x.recordedAt)}`})),'选择模板历史');}
 presets.addEventListener('change',presetVersions);
 const savePreset=button('保存当前筛选为模板',async()=>{if(!presetName.value.trim())return notice('请输入模板名称。','error');const prior=list(view?.presets).find(x=>x.name===presetName.value);const r=await write({action:'preset',expectedRevision:prior?.revision||0,value:{name:presetName.value,...(symbol.value?{symbol:symbol.value}:{}),status:state.value,minScore:Number(minScore.value),horizon:Number(pref.horizonDays.value)}});if(r)read();});
 const restorePreset=button('恢复模板历史',async()=>{const p=list(view?.presets).find(x=>x.name===presets.value);if(!p||!presetHistory.value)return;const r=await write({action:'restore-preset',name:p.name,revision:Number(presetHistory.value),expectedRevision:p.revision});if(r)read();});
 const applyPreset=button('应用模板到筛选',()=>{const p=list(view?.presets).find(x=>x.name===presets.value);if(!p)return;undo=[symbol.value,state.value,minScore.value,pref.horizonDays.value];symbol.value=p.symbol||'';state.value=p.status;minScore.value=String(p.minScore);pref.horizonDays.value=String(p.horizon);clear('已应用筛选模板；点击读取查看结果。');});
 const undoPreset=button('撤销模板应用',()=>{if(!undo)return;[symbol.value,state.value,minScore.value,pref.horizonDays.value]=undo;undo=null;clear('已恢复应用模板之前的筛选。');});
 const presetPanel=detail('筛选模板',append(n('div',null,'fields'),field('模板名称',presetName),field('已有模板',presets),field('历史版本',presetHistory)),append(n('div',null,'toolbar'),savePreset,applyPreset,undoPreset,restorePreset));
 const nativeFile=input('file');nativeFile.accept='.json,application/json';const nativeNote=n('p','可补充 Python、GPT、十四条、基准或市场联动的真实评估证据。','muted');
 nativeFile.addEventListener('change',async()=>{
  if(busy||ctx.signal?.aborted||ctx.role!=='edit'){nativeFile.value='';return;}
  nativeEvidence=null;nativeParsing=true;const turn=++nativeTurn,id=generation;
  const current=()=>alive(id)&&turn===nativeTurn&&ctx.role==='edit';sync();
  try{const x=await jsonFile(nativeFile);if(!current())return;if(!x||Array.isArray(x)||Object.keys(x).some(k=>!['pythonEvidence','gptEvidence','fourteenEvidence','benchmarkEvidence','marketLinkageEvidence'].includes(k)))throw Error('补充证据格式无效');nativeEvidence=x;nativeNote.textContent='已载入 '+Object.keys(x).join('、')+'，比较时由服务端核验身份与时点。';}
  catch(error){if(current())nativeNote.textContent=error.message;}
  finally{if(current()){nativeParsing=false;sync();}}
 });
 const nativePanel=detail('补充外部策略报告（可选）',field('证据 JSON · 最多60KB',nativeFile),nativeNote,button('清除补充证据',()=>{nativeTurn++;nativeParsing=false;nativeEvidence=null;nativeFile.value='';nativeNote.textContent='未选择补充证据。';sync();}),button('导出市场联动空模板',()=>{const r=view?.selectedRun;download('fayo-linkage-evidence-template.json',{marketLinkageEvidence:{provider:r?.provider||provider.value,symbol:r?.symbol||symbol.value,tradeDate:r?.tradeDate||'',knownAt:null,window:{start:null,end:null},returnBasis:'price',benchmark:{provider:r?.provider||provider.value,code:'',name:'',methodologyVersion:'',return:null,startValue:null,knownAt:null},classification:{provider:'',version:'',knownAt:null,effectiveAt:null},methodology:{weightsKnownAt:null,weightsEffectiveAt:null,noCorporateActions:null,completeConstituents:null},boards:[],stocks:[{symbol:r?.symbol||symbol.value,return:null,weight:null,indexMember:null,primaryIndustry:null,turnover:null,knownAt:null}]}});}));
 const forecastFile=input('file');forecastFile.accept='.json,application/json';const forecastNote=n('p','选择研究版本后导出输入，再导入实际运行生成的预测结果。','muted');
 const forecastInput=button('导出固定输入与空模板',()=>{const f=view?.forecastEvaluation;if(f?.input)download('fayo-forecast-input.json',{input:f.input,outputTemplate:f.outputTemplate});});
 forecastFile.addEventListener('change',async()=>{
  if(busy||historical()||ctx.signal?.aborted||ctx.role!=='edit'){forecastFile.value='';return;}
  prediction=null;forecastParsing=true;const turn=++forecastTurn,id=generation,fingerprint=view?.forecastEvaluation?.input?.inputFingerprint;
  const current=()=>alive(id)&&turn===forecastTurn&&ctx.role==='edit';sync();
  try{if(!fingerprint)throw Error('请先读取研究版本');const p=await jsonFile(forecastFile);if(!current())return;if(p?.inputFingerprint!==fingerprint||!Array.isArray(p.forecasts))throw Error('输入指纹不匹配或预测结果无效');prediction=p;forecastNote.textContent=`已载入 ${p.model?.id||'未知模型'} / ${p.model?.revision||'未知版本'} · ${p.forecasts.length}个周期；封存时核验。`;}
  catch(error){if(current())forecastNote.textContent=error.message;}
  finally{if(current()){forecastParsing=false;sync();}}
 });
 const freeze=button('封存这份预测',async()=>{if(!prediction||!view?.selectedRun)return;const runId=view.selectedRun.id;const r=await write({action:'freeze-forecast',runId,prediction});if(r){prediction=null;forecastFile.value='';selectedId=runId;activeTab='scorecard';read();}},'primary');
 const forecastPanel=detail('封存自己的模型报告（可选）',forecastInput,field('实际模型输出 · 最多60KB',forecastFile),forecastNote,append(n('div',null,'toolbar'),freeze,button('清除未封存预测',()=>{forecastTurn++;forecastParsing=false;prediction=null;forecastFile.value='';forecastNote.textContent='未封存预测已清除，历史档案保留。';sync();})));
 privateTools.append(preferencePanel,presetPanel,nativePanel,forecastPanel);
 let filterTimer;
 for(const control of [symbol,provider,at,state,minScore])control.addEventListener('input',()=>{
  clearTimeout(filterTimer);offset=0;experimentOffset=0;experimentPageAsOf=null;prediction=null;forecastFile.value='';clear('正在按新条件查询档案…');
  if(canEdit&&(!symbol.value||/^\d{6}$/.test(symbol.value)))filterTimer=setTimeout(()=>{if(!ctx.signal?.aborted)void read();},350);
 });
 ctx.signal?.addEventListener('abort',()=>clearTimeout(filterTimer),{once:true});
 for(const control of [batch,comparison])control.addEventListener('change',()=>{offset=0;experimentOffset=0;experimentPageAsOf=null;selectedId='';read();});
 const offline=()=>clear('连接已断开，私有研究视图已清空。',true);
 if(ctx.signal){globalThis.addEventListener('offline',offline,{signal:ctx.signal});ctx.signal.addEventListener('abort',()=>clear('工作区已关闭，私有资料已清空。',true),{once:true});}
 root.append(card('研究档案柜',n('p','从一次判断出发，追溯原始证据、版本差异与后续表现。','muted'),
  linked?n('p','来自同股研究入口 · '+linked.code+' · '+linked.day+'；已预填日期查询上限（非原判断时点），仅查询封存资料。','fy-signal-research-link'):null,filters,toolbar,status),detailTabs,main,pagination,privateTools);
 render();if(canEdit)onResearchRead(ctx,()=>{if(!busy&&!nativeParsing&&!forecastParsing&&!historical()&&activeTab!=='replay'&&!preferenceDirty&&!prediction&&!nativeEvidence&&!root.matches(':focus-within'))return read({}, {automatic:true});});if(linked)queueMicrotask(()=>{if(!ctx.signal?.aborted&&ctx.role==='edit'&&symbol.value===linked.code&&at.value)void read();});if(!canEdit)notice('当前身份可浏览公开市场，私有研究档案需要编辑权限。');return root;
}
