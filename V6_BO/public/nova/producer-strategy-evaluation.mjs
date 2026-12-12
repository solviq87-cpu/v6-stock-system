import {daySeriesChart} from './review-day-series.mjs';
import {h,dateTime,format} from './ui.js';
import {PRODUCER_LABELS,producerWindowStatusLabel} from './producer-review-contract.mjs';

const count=n=>Number.isSafeInteger(n)&&n>=0;
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s);
const horizons=[1,3,5,10,20];
const statuses={available:'原证据可读取',partial:'部分证据待核验','source-unavailable':'原档案部分不可读','calendar-unknown':'交易日历未知'};
const summaryKeys=['expectedDays','readDays','noFreezeDays','unavailableDays','selected','duplicateRows','missingIdentity'];

// Read the versioned result of the original worker. Never pool, rank or
// recalculate backend cohorts; a gross endpoint observation is not a return.
export function readProducerStrategyEvaluation(value,{asOf}={}){
 if(value?.mode!=='independent-producer-strategy-evidence-v1'||value.schemaVersion!==1||
  value.researchOnly!==true||['canTrade','canApprove','canNotify','changesWeights','changesProduction','rankingCertified'].some(k=>value[k]!==false)||
  value.independentEffect!==null||value.comparisonEffect!==null||
  value.scope!=='independent-published-selections-only; not the central pool or full scan denominator'||
  !Object.hasOwn(statuses,value.status)||!Number.isSafeInteger(value.asOf)||value.asOf<=0||
  !Number.isSafeInteger(asOf)||value.asOf!==asOf||!hash(value.evidenceFingerprint)||
  value.fingerprintVersion!=='frozen-review-members-v1'||!['available','unavailable'].includes(value.sourceStatus)||
  !summaryKeys.every(k=>count(value.summary?.[k]))||!count(value.invalidOriginalRows)||!count(value.sourceUnavailableDays)||
  !count(value.referenceCount)||!count(value.totalGroups)||!count(value.truncatedGroups)||
  !count(value.groupBudget)||value.groupBudget<1||value.groupBudget>200||!Array.isArray(value.groups)||
  value.groups.length>value.groupBudget||value.groups.length+value.truncatedGroups!==value.totalGroups||
  value.summary.expectedDays>0&&(!day(value.period?.from)||!day(value.period?.through)||value.period.from>value.period.through))return null;
 const seen=new Set();
 const groups=value.groups.map(g=>{
  const counts=['expectedSamples','observed','up','down','flat','pending','unknown','selectedDays','completeDays','incompleteDays','referenceCount'];
  const valid=g&&hash(g.id)&&!seen.has(g.id)&&horizons.includes(g.horizon)&&counts.every(k=>count(g[k]))&&
   g.up+g.down+g.flat===g.observed&&g.observed+g.pending+g.unknown===g.expectedSamples&&
   g.completeDays+g.incompleteDays===g.selectedDays&&g.completeDays<=g.observed&&g.referenceCount===g.expectedSamples&&
   g.netStrategyReturnPct===null&&g.registeredComparisonEffect===null&&g.independentEffect===null&&g.verifiedEffective===false;
  if(g?.id)seen.add(g.id);
  const identity=valid&&g.versionVerified===true&&Object.hasOwn(PRODUCER_LABELS,g.producer)&&g.strategy===g.producer&&
   typeof g.strategyVersion==='string'&&g.strategyVersion.trim().length>0&&g.strategyVersion.length<=160&&
   hash(g.originalRuleFingerprint)&&hash(g.ruleFingerprint)&&typeof g.source==='string'&&g.source.trim().length>0&&g.priceBasis==='unadjusted';
  const mean=identity&&value.sourceStatus==='available'&&g.completeDays>0&&
   typeof g.meanCompleteDayGrossPct==='number'&&Number.isFinite(g.meanCompleteDayGrossPct)&&g.meanCompleteDayGrossPct>=-100?g.meanCompleteDayGrossPct:null;
  return {raw:g,valid:!!valid,identity:!!identity,mean};
 });
 return {raw:value,groups};
}

// Keep the same complete-day denominator as the original equal-day mean.
// Legacy receipts carry no spread and must not silently display zero.
export function completeDaySpread(group,mean){
 const d=group?.completeDayDistribution;
 if(!Number.isFinite(mean)||!d||d.method!=='gross-change-type7-v1'||!count(d.n)||d.n!==group.completeDays||!d.n||
    ![d.minPct,d.medianPct,d.maxPct].every(Number.isFinite)||d.minPct< -100||d.minPct>d.medianPct||d.medianPct>d.maxPct||
    mean<d.minPct-1e-8||mean>d.maxPct+1e-8)return '';
 if(d.n===1)return d.minPct===d.maxPct?'仅 1 个完整日，无法判断波动。':'';
 const spread=[d.returnIqrPctPoints,d.returnPopulationSdPctPoints];
 if(!spread.every(v=>Number.isFinite(v)&&v>=0&&v<=d.maxPct-d.minPct+1e-8))return '';
 return '完整日中位数 '+format(d.medianPct,2)+'% · 最低 '+format(d.minPct,2)+'% · 最高 '+format(d.maxPct,2)+
  '% · 中间一半跨度 '+format(d.returnIqrPctPoints,2)+' 个百分点 · 标准差 '+format(d.returnPopulationSdPctPoints,2)+' 个百分点';
}

export function createProducerStrategyEvaluation(ctx){
 const producer=h('select',{'aria-label':'复盘评价策略'},h('option',{value:'all'},'全部独立策略'),
  ...Object.entries(PRODUCER_LABELS).map(([id,label])=>h('option',{value:id},label)));
 const horizon=h('select',{'aria-label':'复盘评价期限'},h('option',{value:'all'},'全部五期限'),
  ...horizons.map(n=>h('option',{value:String(n)},'T+'+n)));
 horizon.value='1';
 const status=h('p',{role:'status'}),summary=h('p'),range=h('p',{class:'fy-muted'}),rows=h('div',{class:'fy-producer-evaluation-groups'});
 const receipt=h('details',{class:'fy-details'}),filters=h('div',{class:'fy-review-filter-bar'},
  h('label',{class:'fy-field'},h('span',{},'原策略'),producer),h('label',{class:'fy-field'},h('span',{},'原期限'),horizon));
 const node=h('section',{class:'fy-producer-review fy-producer-evaluation','data-producer-strategy-evaluation':true},
  h('h3',{},'独立策略 · 成熟证据'),
  h('p',{},'仅含实际发布的原信号，不代表全市场扫描覆盖。各原规则、版本、来源及期限分别保留；不作策略排名。'),
  status,summary,filters,range,rows,receipt);
 let data=null,limit=15;
 const live=()=>ctx.role==='edit'&&!ctx.signal?.aborted;
 const groupNode=entry=>{
  const g=entry.raw;
  if(!entry.valid)return h('article',{class:'fy-producer-row','data-evaluation-invalid':true},h('p',{},'本组原计数或合同无法核对，保留未知；未纳入页面比较。'));
  const label=PRODUCER_LABELS[g.producer]||PRODUCER_LABELS[g.strategy]||'身份待核验';
  const detail=h('details',{class:'fy-details'},h('summary',{},'规则、来源与成员凭据'));
  let rendered=false;
  detail.addEventListener('toggle',()=>{
   if(!detail.open||rendered||!live())return;rendered=true;
   detail.append(h('p',{},'原规则指纹 '+(hash(g.originalRuleFingerprint)?g.originalRuleFingerprint:'未知')),
    h('p',{},'版本分组指纹 '+(hash(g.ruleFingerprint)?g.ruleFingerprint:'未知')),
    h('p',{},'原来源 '+(g.source||'未知')+' · '+(g.priceBasis==='unadjusted'?'未复权':'价格口径未知')),
    h('p',{},'原成员引用 '+g.referenceCount+' 条 · 本次预览 '+(Array.isArray(g.references)?g.references.length:0)+' 条'+(g.referencesTruncated?'（预览截断，原档案保留）':'')));
   for(const r of (Array.isArray(g.references)?g.references:[]).slice(0,20)){
    const open=h('button',{type:'button',class:'fy-button quiet',onClick:e=>{if(live()&&/^\d{6}$/.test(r?.code||''))ctx.selectStock?.(r.code,ctx.findStock?.(r.code),e.currentTarget);}},/^\d{6}$/.test(r?.code||'')?r.code+' · 查看当前证券':'证券身份未知');
    open.disabled=!/^\d{6}$/.test(r?.code||'');
    const observed=entry.identity&&r?.status==='observed'&&Number.isFinite(r.changePct)&&Number.isSafeInteger(r.receivedAt)&&r.receivedAt<=data.raw.asOf&&hash(r.archiveHash);
    detail.append(h('div',{class:'fy-evaluation-reference'},open,
     h('p',{},(day(r?.day)?r.day:'原日期未知')+' → '+(day(r?.target)?r.target:'目标日期未知')+' · '+(observed?'原窗口已回验':r?.status==='observed'?'原窗口依据待核验':producerWindowStatusLabel(r?.status))+' · 原接收 '+dateTime(r?.receivedAt)),
     h('small',{},'冻结 '+(hash(r?.freezeHash)?r.freezeHash:'未知')+' · 行情归档 '+(hash(r?.archiveHash)?r.archiveHash:'未知'))));
   }
  });
  const spread=completeDaySpread(g,entry.mean);
  return h('article',{class:'fy-producer-row','data-producer-evaluation-group':g.id},
   h('header',{},h('strong',{},label+' · T+'+g.horizon),h('span',{class:'fy-tag'},entry.identity?'原版本 '+g.strategyVersion:'原版本待核验')),
   h('p',{},'样本 '+g.expectedSamples+' · 已回验 '+g.observed+'（收高 '+g.up+' / 收低 '+g.down+' / 持平 '+g.flat+'） · 待收盘 '+g.pending+' · 未知 '+g.unknown),
   h('p',{},'完整日 '+g.completeDays+' / '+g.selectedDays+' · 不完整日 '+g.incompleteDays),
   h('p',{'data-evaluation-gross':true},'完整日平均原价变动 '+(entry.mean===null?'未知':format(entry.mean,2)+'%')+'（未扣费用）'),
   spread?h('p',{'data-complete-day-spread':true},spread):null,
   entry.identity?daySeriesChart(ctx,g,data.raw):null,detail);
 };
 function paint(){
  if(!live()||!data){rows.replaceChildren();return;}
  const matches=data.groups.filter(({raw:g})=>(producer.value==='all'||g?.producer===producer.value||g?.strategy===producer.value)&&(horizon.value==='all'||g?.horizon===Number(horizon.value)));
  range.textContent='当前匹配 '+matches.length+' 组 · 显示 '+Math.min(limit,matches.length)+' 组；筛选不改变原统计分母。';
  rows.replaceChildren(...matches.slice(0,limit).map(groupNode));
  if(matches.length>limit)rows.append(h('button',{type:'button',class:'fy-button quiet',onClick:()=>{if(live()){limit+=15;paint();}}},'显示更多原分组'));
  if(!matches.length)rows.append(h('p',{},'此范围未取得分组证据；不推断策略停止、零入选或已认证收益。'));
 }
 for(const c of [producer,horizon])c.addEventListener('change',()=>{limit=15;paint();});
 function clear(){data=null;node.hidden=true;rows.replaceChildren();summary.textContent='';range.textContent='';receipt.replaceChildren();}
 ctx.signal?.addEventListener('abort',clear,{once:true});
 return {node,update(value,options){
  if(!live()){clear();return;}node.hidden=false;data=readProducerStrategyEvaluation(value,options);limit=15;
  receipt.replaceChildren();filters.hidden=!data;
  if(!data){status.textContent='该版本尚未提供可核对的独立策略评价，原价变动及效果未知。';summary.textContent='';range.textContent='';rows.replaceChildren();return;}
  const v=data.raw,s=v.summary;
  status.textContent=statuses[v.status]+' · 查阅截止 '+dateTime(v.asOf);
  summary.textContent=(v.period?.from||'日期未知')+' 至 '+(v.period?.through||'日期未知')+' · 独立发布样本 '+s.selected+' · 已读 '+s.readDays+' / '+s.expectedDays+' 日 · 无发布冻结 '+s.noFreezeDays+' 日 · 不可读 '+s.unavailableDays+' 日 · 原身份缺失 '+s.missingIdentity+' · 重复 '+s.duplicateRows;
  receipt.append(h('summary',{},'范围、限制与完整成员摘要'),
   h('p',{},'独立原记录无效 '+v.invalidOriginalRows+' 条 · 原来源不可用 '+v.sourceUnavailableDays+' 日 · 分组 '+v.groups.length+' / '+v.totalGroups+(v.truncatedGroups?'（另有 '+v.truncatedGroups+' 组未返回，原档案保留）':'')),
   h('p',{},'完整成员摘要 '+v.evidenceFingerprint+' · 引用 '+v.referenceCount+' 条'),
   h('p',{},'均值仅使用完整日的原价窗口；不完整日仍在分母。净收益、独立效果与排名未认证，不改变正式策略、权重或推送。'));
  paint();
 }};
}
