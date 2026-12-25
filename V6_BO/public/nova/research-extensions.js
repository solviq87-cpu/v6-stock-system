import {ruleCoverage,ruleGapLines,sectorArchiveText} from './fourteen-receipt.mjs';
import {riskCloseCoverageFacts} from './risk-audit.mjs';
import {bindScan,matchedCloseMarket} from './close-scan-panel.mjs';
import {scanScoreLines} from './scan-score-readout.mjs';
import {readAutomatic,automaticSummary,observationControls} from './automatic-research.js';
import { tacticsCenter } from './tactics-view.js';
import {renderDeepResearch,renderDeepRiskObservations} from './deep-research.js';
import {renderAdvancedAccountRisk} from './advanced-risk-view.js';
/* Additional native research paths. Every action is explicit and uses the
   existing service contract; no legacy page/controller is loaded. */
import {h,button,section,field,note,empty,table,format,dateTime,safeLink} from './ui.js';
import {renderWorkbookImport} from './workbook-view.js';
const arr=value=>Array.isArray(value)?value:[];
const val=value=>value==null||value===''?'未知':String(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const editor=ctx=>ctx.role==='edit'||ctx.canEdit===true;
const facts=rows=>h('dl',{class:'fy-facts'},rows.map(([label,value])=>h('div',{class:'fy-fact'},h('dt',{},label),h('dd',{},val(value)))));
const metric=rows=>h('div',{class:'fy-grid'},rows.map(([label,value])=>h('article',{class:'fy-metric'},h('small',{},label),h('strong',{},val(value)))));
function exportResult(result,name='fayo-research.json'){const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'})),a=h('a',{href:url,download:name});a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function evidence(title,value){
 const root=h('details',{class:'fy-details'},h('summary',{},title));
 if(value==null){root.append(h('p',{},'尚无证据。'));return root;}
 if(Array.isArray(value)){for(const row of value){if(row&&typeof row==='object')root.append(facts(Object.entries(row).filter(([key,v])=>!/secret|password|webhook|otp|authorization|bearer|apiKey|cookie|credential|authCode|token|machineKey/i.test(key)&&(v==null||typeof v!=='object'))));else root.append(h('p',{},val(row)));}}
 else if(typeof value==='object')for(const [key,item]of Object.entries(value)){if(/secret|password|webhook|otp|authorization|bearer|apiKey|cookie|credential|authCode|token|machineKey/i.test(key))continue;root.append(item&&typeof item==='object'?evidence(key,item):h('p',{},key+'：'+val(item)));}
 else root.append(h('p',{},val(value)));return root;
}
function pane(ctx,title,description){
 const status=note('尚未读取；不会自动启动任务。'),output=h('div',{class:'fy-stack'}),actions=h('div',{class:'fy-toolbar'}),root=section(title,description,actions,status,output);let revision=0;
 const alive=id=>id===revision&&!ctx.signal?.aborted;
 function invalidate(message='研究输入已变化，请重新读取。'){revision++;output.replaceChildren();status.textContent=message;}
 for(const event of ['input','change'])root.addEventListener(event,event=>{if(event.target.matches('input,select,textarea'))invalidate();});
 ctx.signal?.addEventListener('abort',()=>{revision++;output.replaceChildren();},{once:true});
 function action(label,run,render,{needEdit=false,kind='secondary',readOnOpen=false}={}){
  const control=button(label,async()=>{const turn=++revision;control.disabled=true;status.textContent='正在读取…';output.replaceChildren();try{const data=await run({current:()=>alive(turn)});if(!alive(turn))return;output.replaceChildren(render(data));status.textContent=['unconfigured','unavailable','unknown'].includes(data?.result?.status)?(data.result.reason||'证据不足，本次无法判定。'):'已读取服务端证据，请核对来源与原始时点。';}catch(error){if(alive(turn))status.textContent=error.message||'请求未完成。';}finally{if(!ctx.signal?.aborted)control.disabled=needEdit&&!editor(ctx);}},kind);
  if(needEdit&&!editor(ctx)){control.disabled=true;control.title='需要编辑身份才能读取私有研究或运行任务';}actions.append(control);
  if(readOnOpen)queueMicrotask(()=>{if(!ctx.signal?.aborted&&!control.disabled&&revision===0)control.click();});
  return control;
 }
 return {root,status,output,actions,action,invalidate};
}
function reviewedFourteen(ctx,r){
 if(!r||ctx.role!=='edit'||!ctx.state)return null;
 const scan=matchedCloseMarket(ctx.state);
 const bad=()=>note('收盘复核范围已变化，请重新读取独立归属。');
 const counts=r.counts,n=v=>Number.isSafeInteger(v)&&v>=0;
 if(!scan||scan.day!==r.day||r.snapshotId!==scan.snapshotId||r.total!==scan.counts.scored||
    r.scope!=='close-score-fourteen'||r.historicalOnly!==true||
    !['decisionUsable','completeForScope','canTrade','canNotify','canTrain'].every(k=>r[k]===false)||
    !n(r.reviewed)||!r.reviewed||r.reviewed>r.total||!n(r.evaluatedAt)||r.evaluatedAt<scan.knownAt||r.evaluatedAt>Date.now()||
    !['pass','fail','unknown','unavailable'].every(k=>n(counts?.[k]))||
    counts.pass+counts.fail+counts.unknown+counts.unavailable!==r.reviewed||
    r.reviewed>counts.unavailable&&(!n(r.minHits)||!r.minHits||r.minHits>14||!r.evaluatorVersion)||
    !Array.isArray(r.examples)||r.examples.length!==Math.min(counts.pass,12)||
    new Set(r.examples.map(x=>x.code)).size!==r.examples.length||
    r.examples.some((x,i)=>!/^\d{6}$/.test(x.code)||!n(x.rank)||x.rank<1||x.rank>r.total||i&&x.rank<=r.examples[i-1].rank))return bad();
 return h('section',{'data-reviewed-fourteen':r.snapshotId,class:'fy-stack'},
   h('h3',{},r.day+' · 十四条件收盘复核'),
   note('仅统计本次服务运行期间已复核的历史候选，不计入原始选股归属、胜率或学习样本。'),
   facts([['已复核',r.reviewed+' / '+r.total],['符合',counts.pass],['未通过',counts.fail],
     ['未判定',counts.unknown],['缺少原档',counts.unavailable],['尚未复核',r.total-r.reviewed],
     ['判据版本',r.evaluatorVersion],['最低满足项数',r.minHits],['最近复核',dateTime(r.evaluatedAt)]]),
   ...r.examples.map(x=>h('a',{href:'/nova/muse-live.html#'+new URLSearchParams({code:x.code,scan:r.snapshotId})},
     x.code+' · 候选第 '+x.rank+' 位 · 核对原始判据')),
   h('a',{href:'/nova/index.html#/opportunities/conditions'},'查看十四条件逐股证据'));
}
export function referenceStats(ctx){
 const p=pane(ctx,'四套策略的独立归属','只统计明确标注的来源。未归属不等于零命中；数量不是绩效或收益。');
 p.action('读取独立归属',()=>ctx.api('/api/reference-strategy-stats',{signal:ctx.signal}),data=>{
  return referenceStatsReadout(ctx,data);
 },{readOnOpen:true});
 return p.root;
}
function publishedFourteen(r,readAt){
 if(r==null)return null;
 const coverage=ruleCoverage({...r,count:r.reported});
 const unresolved=r.unresolved;
 const count=x=>Number.isSafeInteger(x)&&x>=0;
 if(r.source!=='myrules'||r.strategy!=='rule14'||r.evaluatorVersion!=='v6-fourteen-native-2'||
    r.canTrade!==false||r.canNotify!==false||r.canTrain!==false||
    ![r.evaluatedAt,readAt,r.candidates,r.evaluated,r.withoutInputs,r.reported,r.retained,r.undecided,r.minHits].every(count)||
    r.minHits<1||r.minHits>14||r.evaluatedAt>readAt||readAt>Date.now()||r.evaluatedAt>=8e15||
    new Date(r.evaluatedAt+28800000).toISOString().slice(0,10)!==r.day||
    !coverage||
    !r.retained||r.retained>Math.min(120,r.evaluated)||!Array.isArray(r.passed)||
    r.passed.length>Math.min(r.retained,r.reported)||r.reported-r.passed.length>r.evaluated-r.retained||
    r.passed.some(x=>typeof x?.code!=='string'||!/^\d{6}$/.test(x.code)||!count(x.hits)||!count(x.known)||
      x.hits<r.minHits||x.hits>x.known||x.known>14)||new Set(r.passed.map(x=>x.code)).size!==r.passed.length)
   return note('十四条件原批次无法核对，已隐藏该批统计。');
 if(unresolved!=null&&(!Array.isArray(unresolved)||unresolved.length>r.undecided||
    unresolved.length+r.passed.length>r.retained||r.retained-unresolved.length-r.passed.length>coverage.excluded||
    unresolved.some(x=>typeof x?.code!=='string'||!/^\d{6}$/.test(x.code)||!Array.isArray(x.missing)||
      !x.missing.length||x.missing.some((v,i)=>!count(v)||v<1||v>14||i>0&&v<=x.missing[i-1]))||
    new Set([...unresolved,...r.passed].map(x=>x.code)).size!==unresolved.length+r.passed.length))
   return note('十四条件未判定明细与原批次不一致，已隐藏该批统计。');
 const archive=sectorArchiveText(r.sectorArchive,r.day,r.evaluatedAt,dateTime);
 if(archive===null)return note('板块归档时点或来源不一致，已隐藏该批统计。');
 const gaps=ruleGapLines(r.inputGaps,r.withoutInputs,[...r.passed,...(unresolved||[])].map(x=>x.code));
 if(!gaps)return note('十四条件缺输入明细与原批次不一致，已隐藏该批统计。');
 return h('details',{class:'fy-details','data-rule-publication':r.day},
  h('summary',{},'十四条件独立研究批次 · '+r.day+' · 逐股核对通过 '+r.passed.length+' 只 · 待核 '+coverage.pending+' 只'),
  facts([['原始计算',dateTime(r.evaluatedAt)],['原始候选',r.candidates],['缺输入',r.withoutInputs],
   ['已评估',r.evaluated],['原判通过',r.reported],['原判排除',coverage.excluded],['未判定',r.undecided],['留存明细',r.retained],
   ['未留存明细',r.evaluated-r.retained],['最低命中项数',r.minHits],['计算版本',r.evaluatorVersion]]),
  note('此批独立于精选池。缺输入和评估未判定均不计入排除。仅列保留明细，不用于即时确认、收益或训练。'),
  archive?h('p',{'data-rule-archive':'true'},archive):null,
  ...gaps.map(line=>h('p',{'data-rule-gap':'true'},line)),
  ...(unresolved||[]).map(x=>h('p',{'data-rule-unresolved':x.code},x.code+' · 未判定 · 缺条件 '+x.missing.join('、'))),
  ...r.passed.map(x=>h('p',{'data-rule-pass':x.code},x.code+' · 命中 '+x.hits+' / 可判 '+x.known)),
  h('a',{href:'/nova/index.html#/opportunities/conditions'},'打开十四条件，按计算时间核对原始判据'));
}
export function referenceStatsReadout(ctx,data){
  const strategies=[['rule14','十四条'],['bazi','八字口诀'],['gpt','GPT 五策略'],['python','Python 三轮']];
  const count=value=>Number.isSafeInteger(value)&&value>=0;
  if(data.ok!==true||data.source!=='candidatePool-explicit-strategy-attribution'||
     !count(data.candidatePoolSize)||!count(data.unresolvedRows)||data.unresolvedRows>data.candidatePoolSize||
     (data.explicitUnique!==null&&(!count(data.explicitUnique)||data.explicitUnique>data.candidatePoolSize-data.unresolvedRows))||
     (data.candidatePoolSize===data.unresolvedRows)!==(data.explicitUnique===null)||
     strategies.some(([key])=>{
      const row=data.items?.[key];
      return !row||!count(row.attributedRows)||row.attributedRows>data.candidatePoolSize||
       !(row.status==='unavailable'&&row.count===null||
       row.status==='attributed'&&count(row.count)&&row.count>0&&row.count<=row.attributedRows&&row.count<=data.explicitUnique);
     }))throw Error('策略归属统计与候选池范围不一致');
  const missing=strategies.filter(([key])=>data.items[key].status==='unavailable').length;
  return h('div',{class:'fy-stack'},metric(strategies.map(([key,label])=>
    [label,data.items[key].count??'待独立归属'])),
    facts([['归属批次',data.attributionBinding==='matched'?'已核对原始证券与策略标注':
      data.attributionBinding==='unverified'?'原始标注无法核对，暂停计数':'没有可核对的原批次标注'],
      ['原始交易日',data.day],['候选扫描完成',dateTime(data.scanFinishedAt)],
      ['统计读取',dateTime(data.asOf)],['取样行数',data.candidatePoolSize],['候选池原行数',data.sourceRows],
      ['抽取范围',data.truncated?'仅前6000行':data.sourceRows==null?'未知':'全部候选记录'],
      ['已归属去重证券',data.explicitUnique],['未归属或身份无效',data.unresolvedRows],['来源','候选池的原策略标注']]),
    missing?note(missing===4?'暂无四套策略的可核验独立归属。':'仍有 '+missing+' 套策略缺少可核验归属。'):null,publishedFourteen(data.rulePublication,data.asOf),reviewedFourteen(ctx,data.closeReview));
}
function strategyDashboard(ctx){
 const p=pane(ctx,'策略引擎分解','查看现有评分引擎的市场状态、逐票贡献与命中原因。原始分数和硬过滤分别保留。');
 bindScan(p.root,ctx,'/api/strategy/dashboard');
 p.action('读取策略引擎',async()=>{
  try{return await ctx.api('/api/strategy/dashboard',{signal:ctx.signal});}
  catch(error){if(error.body?.code==='MARKET_INPUTS_INCOMPLETE')return error.body;throw error;}
 },data=>{
  return strategyDashboardReadout(data);
 },{readOnOpen:true});return p.root;
}
/* Read-only projection of the per-strategy criteria already returned by
   /api/strategy/dashboard. Values are never inferred, defaulted to zero or
   turned into an approval, a review conclusion or a new request. */
const readoutText=value=>typeof value==='string'&&value.trim()?value:'未知';
const readoutNumber=value=>finite(value)?format(value,2):'未知';
const readoutDecision=value=>value===true?'通过':value===false?'未通过':'未知';
const ruleObservations=Object.freeze({'negative-weight-match':'负权命中','condition-not-met':'未满足','input-unavailable':'缺少输入'});
function strategyRulesReadout(row,incomplete=false){
 const object=row&&typeof row==='object'&&!Array.isArray(row)?row:null;
 const rawRules=object&&Array.isArray(object.rulesByStrategy)?object.rulesByStrategy:null;
 const number=value=>incomplete?'未知':readoutNumber(value);
 const text=value=>incomplete?'未知':readoutText(value);
 const decision=value=>incomplete?'未知':readoutDecision(value);
 const reasons=[];
 if(incomplete)reasons.push('市场输入不全或评分未完成，服务端评分分量一律保持未知。');
 if(!object)reasons.push('逐策略判据来源不是对象，保持未知。');
 if(!rawRules)reasons.push('逐策略判据缺失或格式不符，保持未知，不补零、不推导评分。');
 const finalScore=object?number(object.finalScore):'未知',riskPenalty=object?number(object.riskPenalty):'未知';
 if(object&&!finite(object.finalScore))reasons.push('服务端总分非有限或缺失，保持未知。');
 if(object&&!finite(object.riskPenalty))reasons.push('风险扣分非有限或缺失，保持未知。');
 const rules=rawRules?rawRules.map(rule=>rule&&typeof rule==='object'&&!Array.isArray(rule)?rule:{}):[];
 if(rawRules?.some(rule=>!rule||typeof rule!=='object'||Array.isArray(rule)))
  reasons.push('存在非对象的逐策略条目，该条目分量保持未知。');
 if(rules.some(rule=>['score','minScore','weight','multiplier','adjusted'].some(key=>!finite(rule[key]))))
  reasons.push('存在非有限或缺失的逐策略评分分量，一律保持未知，不补零。');
 const regimeParts=[],regime=object?object.regimeEvidence:null;
 if(incomplete||regime==null)regimeParts.push(note('环境证据：未知（缺失或市场输入不全，不推导环境判定）。'));
 else if(typeof regime==='string')regimeParts.push(facts([['环境证据',text(regime)]]));
 else if(typeof regime==='object'&&!Array.isArray(regime)){
  const entries=Object.entries(regime),flat=entries.filter(([,value])=>value==null||typeof value!=='object');
  if(flat.length)regimeParts.push(facts(flat.map(([key,value])=>['环境证据 · '+key,
   typeof value==='number'?number(value):val(value)])));
  for(const [key,value]of entries)if(value!==null&&typeof value==='object')
   regimeParts.push(note('环境证据 · '+key+'：子项不展开推算，保持未知。'));
  if(!entries.length)regimeParts.push(note('环境证据：未知（无逐项字段）。'));
 }else regimeParts.push(note('环境证据：未知（格式不符，不推导环境判定）。'));
 const invalid=rules.some(rule=>rule.valid===false);
 const columns=rawRules&&rules.length?table([{label:'策略',value:r=>text(r.name)},
  {label:'判定',value:r=>decision(r.pass)},
  {label:'配置',value:r=>r.valid===true?'有效':r.valid===false?'配置无效':'未知'},
  {label:'规则分',value:r=>number(r.score)},{label:'门槛',value:r=>number(r.minScore)},
  {label:'权重',value:r=>number(r.weight)},{label:'环境倍数',value:r=>number(r.multiplier)},
  {label:'调整分',value:r=>number(r.adjusted)}],rules):
  note('缺逐策略判据：逐项保持未知，不补零、不推导评分。');
 const details=rawRules?rules.map((rule,index)=>{
  const hits=incomplete?[]:arr(rule.hits),counter=incomplete?[]:arr(rule.counterEvidence),lines=[facts([
   ['策略序号',index+1],['策略',text(rule.name)],['判定',decision(rule.pass)],
   ['配置',rule.valid===false?'配置无效':rule.valid===true?'有效':'未知']])];
  if(rule.valid===false)lines.push(note('配置无效：该策略的服务端配置无效提示，仅作只读核对。'));
  for(const hit of hits){const entry=hit&&typeof hit==='object'&&!Array.isArray(hit)?hit:{};
   lines.push(note('命中 · '+text(entry.label)+' · '+text(entry.id)+' · 权重 '+number(entry.weight)));}
  for(const item of counter){const entry=item&&typeof item==='object'&&!Array.isArray(item)?item:{};
   const label=Object.hasOwn(ruleObservations,entry.status)?ruleObservations[entry.status]:'待核对';
   lines.push(note('反面或待核验条件 · '+label+' · '+text(entry.label)+' · 字段 '+text(entry.field)+' · 观测 '+number(entry.observedValue)));
   if(label==='待核对')lines.push(note('反面条件状态未识别，保持未知，不补零、不推导。'));}
  if(!hits.length&&!counter.length)lines.push(note('命中与反面或待核验条件：未知（服务端未提供可核条目）。'));
  return section('策略 '+(index+1)+' · '+text(rule.name)+' · 命中与反面或待核验条件（只读）','',...lines);
 }):[];
 return section('逐策略判据（只读）','服务端评分分量仅作只读展示，未校准分值不代表胜率，不改变通过/拦截判定、不生成交易或通知入口。',
  facts([['服务端总分',finalScore],['风险扣分',riskPenalty],['聚合状态',object?text(object.aggregationStatus):'未知']]),
  ...regimeParts,
  invalid?note('配置无效：存在 valid===false 的策略；仅作服务端配置无效提示，不改变通过/拦截判定，不作为已认证增益或复核结论。'):null,
  columns,...details,...reasons.map(reason=>note(reason)));
}
export function strategyDashboardReadout(data){
  if(!data||!Array.isArray(data.items)||!Array.isArray(data.evidence?.missing)||
     (data.ok!==true&&(data.code!=='MARKET_INPUTS_INCOMPLETE'||!data.evidence.missing.length||data.items.length))||
     (data.evidence.missing.length&&data.items.length))throw Error('策略样本或市场输入状态冲突，未展示评分');
  const details=h('div',{class:'fy-stack'}),items=arr(data.items),choose=row=>{
   const incomplete=arr(data.evidence?.missing).length>0||data.code==='MARKET_INPUTS_INCOMPLETE'||data.ok!==true;
   details.replaceChildren(section(row.name+' / '+row.code,'各分量来自本次服务端评分。',metric(['trend','momentum','breakout','quality','reversal'].map((key,index)=>[['趋势','动量','突破','质量','反转'][index],finite(row.contributions?.[key])?format(row.contributions[key],2):'未知'])),facts([['策略版本',row.strategyVersion],['配置摘要',row.strategyConfigHash],['硬过滤',row.blocked===true?'已触发':row.blocked===false?'未触发':'未知'],['策略状态',row.regime],['命中原因',arr(row.reasons).join('；')||'尚无已提供原因']]),evidence('风险条件',row.risk)),strategyRulesReadout(row,incomplete));
  };
  const deck=table([{label:'股票',value:row=>button(row.name+' '+row.code,()=>choose(row),'quiet')},{label:'服务端总分',value:row=>format(row.finalScore,2)},{label:'条件',value:row=>row.pass===true?'通过':row.pass===false?'观察':'未知'},{label:'硬过滤',value:row=>row.blocked===true?'已触发':row.blocked===false?'未触发':'未知'}],items);
  if(items.length)choose(items[0]);
  const labels={breadthScore:'市场广度',indexTrendScore:'指数趋势',marketVolumeScore:'成交量',sentimentScore:'情绪',volatilityScore:'波动',riskScore:'市场风险'};
  const missing=arr(data.evidence?.missing).map(key=>labels[key]||key);
  return h('div',{class:'fy-stack'},facts([['读取时点',dateTime(data.updatedAt)],['原始指标时点',data.evidence?.sourceAt?dateTime(data.evidence.sourceAt):'未知'],
   ['市场状态',data.regime],['原始行数',data.evidence?.sourceRows],['读取候选数',data.evidence?.candidateRows],['本页展示',items.length],['缺失输入',missing.join('、')||'本次未报告缺项']]),
   missing.length?note('市场输入不全，评分未知'):items.length?deck:note('暂无可比较的候选样本'),details,
   ...scanScoreLines(data.closeReview,data.closeReview?.day).map(line=>note(line)));
}
export function riskCenter(ctx){
 const p=pane(ctx,'交叉风险观察','市场来源、手工持仓、新闻修订与研究状态共同核对。缺失项保持未知。');
 p.action('读取交叉风险证据',()=>ctx.api('/api/research/risk-center?advanced=1',{signal:ctx.signal,timeoutMs:15000}),data=>{
  const r=data.result;if(r?.mode!=='research-risk-center-readonly'||r.canTrade!==false||r.canNotify!==false||!Array.isArray(r.supports)||!Array.isArray(r.contra)||!Array.isArray(r.missing))throw Error('风险证据格式无效，不能判断当前风险。');
  // 部分子接口失败必须在主视图逐项列示，不能只藏在折叠证据或以空结果冒充安全。
  const partialErrors=[...arr(data.partialErrors),...arr(r.partialErrors)]
   .map(item=>typeof item==='string'?item:item?.message||item?.reason||'子接口失败，原因未提供');
  const partialView=partialErrors.length?section('部分子接口未接通','以下缺项未纳入本次风险判断，结论按证据不足处理。',
   h('ul',{},partialErrors.map(message=>h('li',{},message)))):null;
  const q=r.market?.quotes,summary=metric([['近期原始报价',q?q.recent+' / '+q.total:'未知'],['过期报价',q?.stale??'未知'],['未来时点',q?.future??'未知'],['时点或证据未知',q?.unknown??'未知']]);
  const holdings=r.manualHoldings||{},news=r.news||{};
  const items=h('div',{class:'fy-grid'},...[[r.supports,'已有观察'],[r.contra,'冲突与限制'],[r.missing,'缺失证据']].map(([rows,title])=>section(title,'',rows.length?h('ul',{},rows.map(row=>h('li',{},row.message||'证据说明未知'))):empty('尚无充分证据'))));
  return h('div',{class:'fy-stack'},partialView,summary,...riskCloseCoverageFacts(r.historicalQuoteCoverage,r.generatedAt).map(text=>note(text)),items,renderDeepRiskObservations(r.deepResearch),renderAdvancedAccountRisk(ctx,r.advancedAccounts,{onChanged:message=>p.invalidate(message)}),section('手工持仓观察','成本和权重来自手工申报，不表示已读取真实账户。',table([{label:'代码',value:x=>x.symbol},{label:'成本涨跌',value:x=>finite(x.drawdownFromCostPct)?format(x.drawdownFromCostPct)+'%':'未知'},{label:'申报仓位',value:x=>finite(x.weightPct)?format(x.weightPct)+'%':'未知'}],arr(holdings.positions))),section('新闻证据修订','撤稿和已替代版本不能继续作为支持依据。',facts([['当前事件',news.summary?.currentEvents],['已撤稿',news.summary?.retractedEvents],['未知事件',news.summary?.unknownEvents]]),...arr(news.rows).map(row=>h('article',{class:'fy-item'},h('strong',{},row.title||'标题未知'),h('p',{},val(row.source)+' · '+(row.current?'当前版本':'已被后续替代')+' · '+dateTime(row.publishedAt)),row.url&&safeLink(row.url,'原始来源')))),facts([['研究代理',r.researchAgent?.status],['代理资料日',r.researchAgent?.sourceDay],['策略衰减',r.strategyDecay?.reason||'证据不足，保持未知'],['生成',dateTime(r.generatedAt)],['本页读取完成',dateTime(Date.now())]]));
 },{needEdit:true});return p.root;
}
// The latest saved result and the job currently consuming the worker
// are separate identities. A cancelled HTTP wait does not stop that job.
const scoreJobId=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);
function scoreJobStatus(r){
 const invalid=()=>{throw Error('回测任务编号或结果归属无法核对，请重新读取。');};
 if(!r||r.ok===false||typeof r.pending!=='boolean'||
    (r.pending?!scoreJobId(r.pendingRunId):r.pendingRunId!==null))invalid();
 if(r.error){
  if(r.pending||r.runId!=null||r.failedRunId!=null&&!scoreJobId(r.failedRunId))invalid();
  throw Error((r.failedRunId?'失败任务 '+r.failedRunId+' · ':'')+r.error);
 }
 if(r.failedRunId!=null)invalid();
 if(r.empty===true){
  if(r.runId!==null||r.recordedAt!=null||r.inputQuality!=null)invalid();
 }else if(!scoreJobId(r.runId)||r.runId===r.pendingRunId||!Number.isSafeInteger(r.recordedAt)||
          !Number.isSafeInteger(r.inputQuality?.asOf)||r.inputQuality.asOf<=0||r.recordedAt<r.inputQuality.asOf||
          !/^([a-f0-9]{64})$/.test(r.inputQuality.scoreVersion)||r.kind!=='historical-event-frequency'||!Number.isSafeInteger(r.总样本)||r.总样本<0)invalid();
 return r.pending?'后台运行中 · '+r.pendingRunId:'';
}
export function legacyBacktest(ctx){
 const root=section('全市场历史评分检验','沿用已有日K与评分后端，明确区分保存结果和本次任务。只读身份可以读取已存结果。'),status=note('尚未读取结果。'),output=h('div',{class:'fy-stack'});let generation=0,controller=null,running=false,waitingId=null;
 function stop(message){generation++;controller?.abort();controller=null;running=false;waitingId=null;read.disabled=false;start.disabled=!editor(ctx)||ctx.readOnlyPreview===true;cancel.disabled=true;if(message)status.textContent=message;}
 ctx.signal?.addEventListener('abort',()=>{stop();output.replaceChildren();},{once:true});
 function display(r,label){
  output.replaceChildren(section(label,'统计下一根日K收盘涨停或涨幅≥5%的历史频率，不是可成交收益。',metric([['当前股票',r.股票数??'未知'],['观测交易日',r.交易日数??'未知'],['有效样本',r.总样本??'未知'],['后续涨幅未知',r.unknownOutcomeCount??'未知'],['高分样本',r.高分样本数??'未知'],...(r.inputQuality?[['排除的未合格日线观察',r.inputQuality.excludedBars??'未知']]:[])]),table([{label:'评分段',value:x=>x.band},{label:'样本数',value:x=>x.样本数},{label:'事件数',value:x=>x.事件数??'未知'},{label:'历史事件频率',value:x=>x.历史事件频率??x.次日涨停或涨5pct概率??'未知'}],Object.entries(r.分数段命中率||{}).map(([band,row])=>({band,...row}))),facts([['高分段历史频率（≥70分）',r.高分事件频率??r.高分胜率??'未知'],['结果生成时间',Number.isFinite(r.recordedAt)?dateTime(r.recordedAt):'历史时间未知'],['任务身份', r.runId||'旧结果缺少运行编号'],...(r.inputQuality?[['输入截止',dateTime(r.inputQuality.asOf)],['评分版本',r.inputQuality.scoreVersion],['日线完成性','仅按原始采集时点筛选，未认证供应商最终值']]:[])]),button('导出此结果',()=>exportResult(r,'fayo-score-backtest.json'))));
  const archive=r.inputQuality?.archive;
  if(archive)output.append(section('收盘日线覆盖',archive.day+' · '+archive.snapshotId,
    metric([['当日名册',archive.roster],['未取得行情',archive.roster-archive.observed],
      ['未核实实报日线',archive.observed-archive.verifiedHistories],['合格日线不足45根',archive.insufficient],['实际入样',r.股票数]]),
    ...(archive.sessionCloses?[note(archive.sessionCloses+' 只末根为同花顺盘后快照，腾讯核对，仅供研究。')]:[]),
    note('按收盘日可核实名册回看，历史成分变化和退市样本未复原。')));
  for(const message of arr(r.limitations))output.append(note(message));
  const rows=arr(r.明细样本);
  if(rows.length){
   const detail=h('details',{class:'fy-details','data-score-samples':true},h('summary',{},'评分明细与依据 · 服务端返回 '+rows.length+' 条'));
   for(const row of rows){
    const entry=h('details',{class:'fy-details'},h('summary',{},[row.date,row.code,row.name||'名称未知',val(row.score)+' 分'].join(' · ')),
      facts([['下一根日K收盘涨幅',finite(row.nextPct)?row.nextPct+'%':'未知'],['符合事件条件',row.hit===true?'是':row.hit===false?'否':'未知']]));
    const basis=row.scoreBasis;
    entry.append(facts([['后续观察日',row.nextDate],['行情来源',row.source],['复权口径',row.adjust],
      ['缓存采集时点',finite(row.observedAt)?dateTime(row.observedAt):'未知'],
      ['历史日线数',basis?.rows],['已评估项满分',basis?.avail],
      ['缺失项',Array.isArray(basis?.missing)?basis.missing.join('、')||'无':'未知'],
      ['窗口不足',Array.isArray(basis?.partial)?basis.partial.join('、')||'无':'未知']]),
      evidence('评分依据',row.scoreDetail));detail.append(entry);
   }
   output.append(detail);
  }

 }
 const wait=(ms,signal)=>new Promise((resolve,reject)=>{if(signal.aborted)return reject(new DOMException('Aborted','AbortError'));const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);const abort=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));};signal.addEventListener('abort',abort,{once:true});});
 const read=button('读取已保存结果',async()=>{
  stop();const turn=generation,local=new AbortController();controller=local;
  read.disabled=true;cancel.disabled=false;output.replaceChildren();status.textContent='正在读取已保存结果…';
  try{
   const result=await ctx.api('/api/backtest/result',{signal:local.signal});
   if(turn!==generation||ctx.signal?.aborted)return;
   const pending=scoreJobStatus(result);
   if(result.empty){status.textContent=pending||'服务端本次未返回已保存结果。';return;}
   display(result,'服务端已保存的评分研究');
   status.textContent=pending?'显示上一次结果。'+pending:'已读取服务端最近结果。';
  }catch(error){if(turn===generation&&!ctx.signal?.aborted)status.textContent=error.message;}
  finally{if(turn===generation&&!ctx.signal?.aborted)stop();}
 },'quiet');
 const start=button('启动历史评分检验',async()=>{
  if(!editor(ctx)||running)return;stop();running=true;start.disabled=true;cancel.disabled=false;const turn=generation,local=new AbortController();controller=local;output.replaceChildren();
  try{
   status.textContent='正在提交评分研究…';
   const receipt=await ctx.api('/api/backtest',{method:'POST',body:{},signal:local.signal});
   if(turn!==generation||ctx.signal?.aborted)return;
   const id=receipt?.runId;
   if(!scoreJobId(id)||receipt.ok===false||receipt.error||receipt.pending!==true||typeof receipt.reused!=='boolean')
     throw Error('未取得有效任务编号，请读取服务端已保存结果。');
   waitingId=id;
   const label=receipt.reused?'已接续正在运行的任务':'已启动评分任务';
   for(let attempt=1;attempt<=30;attempt++){
    if(turn!==generation||ctx.signal?.aborted)return;
    status.textContent=label+' '+id+' · '+attempt+' / 30';await wait(3000,local.signal);
    const result=await ctx.api('/api/backtest/result',{signal:local.signal});
    if(turn!==generation||ctx.signal?.aborted)return;
    const pending=scoreJobStatus(result);
    if(result?.runId===id&&!result.empty&&!result.error){
      display(result,receipt.reused?'接续任务的评分结果':'本次任务的评分结果');
      status.textContent='已核对任务编号 '+id+(pending?' · '+pending:'');return;
    }
    if(result?.pending!==true||result.pendingRunId!==id)
      throw Error('未找到编号 '+id+' 对应的结果。请单独核对已保存结果。');
   }
   status.textContent='已结束等待 '+id+'，可重新读取已保存结果。';
  }catch(error){if(turn===generation&&!ctx.signal?.aborted)status.textContent=error.name==='AbortError'?'已停止等待，服务端任务可能仍在运行。':error.message;}
  finally{if(turn===generation&&!ctx.signal?.aborted)stop();}
 },'primary');
 start.disabled=!editor(ctx)||ctx.readOnlyPreview===true;if(ctx.readOnlyPreview===true)start.title='只读联调已禁用：启动历史评分检验。请到编辑工作区操作。';const cancel=button('停止等待结果',()=>stop('已停止本页等待。后台任务状态需另行查询。'+(waitingId?' · 任务 '+waitingId:'')),'quiet');cancel.disabled=true;
 root.append(h('div',{class:'fy-toolbar'},read,start,cancel),status,output);
 queueMicrotask(()=>{if(!ctx.signal?.aborted&&generation===0)read.click();});return root;
}
export const referenceStrategyRoute='/api/reference-strategy-research';
export function nativeSignalPages(result){
 const signals=arr(result.signals),details=arr(result.details);
 const names={fourteen:'十四条件',bazi:'八字战法',gpt:'GPT 策略',python:'Python 三轮'};
 const rows=new Map(details.map(d=>[d.symbol+'/'+d.date,d.results]));
 function reason(signal){
  if(signal.verdict!=='unknown')return '—';
  const r=rows.get(signal.symbol+'/'+signal.date)?.[signal.system];
  if(r?.verdict!=='unknown')return '缺少对应明细';
  if(r.reason)return r.reason;
  const gaps=[...new Set([...arr(r.criticalMissing),...arr(r.insufficient),...arr(r.rejectedDataInputs)])];
  if(gaps.length)return '缺少或拒用：'+gaps.join('、');
  if(signal.system==='fourteen'&&Number.isInteger(r.known))
   return '已知 '+r.known+' 项'+(r.exclusionPending?'，排除条件待核':'，证据未齐');
  return r.nativeVerdict||'未提供原因';
 }
 const host=h('div',{class:'fy-stack','data-native-pages':''});
 const size=100;
 function show(start){
  const end=Math.min(start+size,signals.length);
  const prev=button('上一页',()=>show(start-size)),next=button('下一页',()=>show(end));
  prev.disabled=start===0;next.disabled=end===signals.length;
  host.replaceChildren(h('div',{class:'fy-toolbar'},prev,note(signals.length?
   '第 '+(start+1)+'–'+end+' 条，共 '+signals.length+' 条':'无逐日记录'),next),
   table([{label:'代码',value:x=>x.symbol},{label:'交易日',value:x=>x.date},{label:'体系',value:x=>names[x.system]||x.system},
    {label:'结果',value:x=>({unknown:'未判定',pass:'命中',fail:'未命中'})[x.verdict]||'未判定'},
    {label:'未判定依据',value:reason},{label:'原始归属',value:x=>x.provenance}],signals.slice(start,end)));
 }
 show(0);
 return host;
}
function nativeReplay(ctx){
 const history=h('input',{type:'file',accept:'.json,application/json','aria-label':'原生逐日历史证据'}),snapshots=h('input',{type:'file',accept:'.json,application/json','aria-label':'同日因子与竞价快照'}),python=h('input',{type:'file',accept:'.json,application/json','aria-label':'Python原生执行证据'}),split=h('input',{type:'number',min:1,step:1,placeholder:'使用服务端默认划分','aria-label':'样本内外分割日序号'});
 const p=pane(ctx,'原生策略逐日回放','按股票与交易日自动读取 V6 历史，检查四套规则在当时可知的证据。');
 p.root.insertBefore(h('details',{class:'fy-details'},h('summary',{},'补充自己的历史回放资料（可选）'),field('历史数据 JSON',history),field('同日快照 JSON（可选）',snapshots),field('Python 证据 JSON（可选）',python),field('分割日序号（可选）',split)),p.actions);
 const parse=async(file,required=false)=>{if(!file){if(required)throw Error('请选择真实历史证据文件。');return undefined;}if(file.size>8*1024*1024)throw Error('单个证据文件不能超过8MiB。');const data=JSON.parse(await file.text());if(!data||typeof data!=='object'||Array.isArray(data))throw Error('历史与同日证据必须为JSON对象。');return data;};
 p.action('逐日运行四套原生策略',async turn=>{const plan={history:history.files?.[0],snapshots:snapshots.files?.[0],python:python.files?.[0],split:split.value};let source=await parse(plan.history);if(!source){const x=await readAutomatic(ctx);if(!x.history)return {automatic:automaticSummary(x)};source={history:x.history};}const data={history:source.history||source,...(source.snapshots?{snapshots:source.snapshots}:{}),...(source.pythonEvidence?{pythonEvidence:source.pythonEvidence}:{}),...(source.splitDay!==undefined?{splitDay:source.splitDay}:{})};const optionalSnapshots=await parse(plan.snapshots),optionalPython=await parse(plan.python);if(optionalSnapshots)data.snapshots=optionalSnapshots;if(optionalPython)data.pythonEvidence=optionalPython;if(plan.split!==''){const value=Number(plan.split);if(!Number.isSafeInteger(value)||value<1)throw Error('分割日序号须为正整数。');data.splitDay=value;}if(new Blob([JSON.stringify(data)]).size>8*1024*1024)throw Error('组合后的研究证据不能超过8MiB。');if(!turn.current())throw new DOMException('研究输入已变化','AbortError');return ctx.api(referenceStrategyRoute,{method:'POST',body:data,signal:ctx.signal,timeoutMs:60000});},data=>{
  if(data.automatic){const x=data.automatic;return section(x.name+' '+x.symbol,x.tradeDate+' · '+x.note,metric(x.observations.map(o=>[o.name,o.value+' '+o.unit])),note('正在积累具备当日接收凭据的历史序列。'));}
  const result=data.research;if(result?.mode!=='native-daily-research'||result.canTrade!==false)throw Error('原生逐日研究返回格式无效。');
  const coverage=result.coverage||{},names={fourteen:'十四条',bazi:'八字口诀',gpt:'GPT 五策略',python:'Python 三轮'};
  return h('div',{class:'fy-stack'},metric(Object.entries(names).map(([key,label])=>[label+' · 已评价 / 未知',val(coverage[key]?.evaluated)+' / '+val(coverage[key]?.unknown)])),nativeSignalPages(result),evidence('历史评测账本',result.replay),h('ul',{},arr(result.limitations).map(x=>h('li',{},x))),button('导出全部逐日证据',()=>exportResult(result,'fayo-native-daily-research.json')));
 },{needEdit:true,kind:'primary'});
 if(ctx.readOnlyPreview===true)for(const control of p.actions.querySelectorAll('button')){control.disabled=true;control.title='只读联调已禁用：逐日回放为 POST，请到编辑工作区操作。';}
 return p.root;
}
// Match every displayed sector to the same frozen selection and observation.
// A missing capture can document a gap, but cannot establish a relationship.
export function sectorRelationReadout(r,ids){
 const report=r?.report,p=r?.provenance,c=p?.selectionCoverage;
 const mismatch=()=>{throw Error('冻结板块回执与本次选择或采集时点不一致，请重新分析。');};
 if(!report||report.mode!=='research-only'||report.canTrade!==false||report.canNotify!==false||
    report.verifiedLive!==false||report.rankingModified!==false||report.weightsChanged!==false||report.autoPromotion!==false||
    !['descriptive-unverified','unknown'].includes(r.status)||report.status!==r.status||
    !Array.isArray(report.nodes)||!Array.isArray(report.edges)||!Array.isArray(report.tradeDates)||
    !Array.isArray(p?.requestedSectorIds)||p.requestedSectorIds.length!==ids.length||
    [...ids].sort().some((id,i)=>id!==p.requestedSectorIds[i])||c?.requested!==ids.length||
    c.observed!==report.nodes.length||!Array.isArray(c.missing)||c.tradeDate!==report.tradeDates.at(-1)||
    !/^\d{4}-\d{2}-\d{2}$/.test(c.tradeDate)||!Number.isSafeInteger(report.asOf))mismatch();
 const byId=new Map(),remaining=new Set(ids);
 const capture=p.dailyEvidence?.find(row=>row.tradeDate===c.tradeDate);
 for(const node of report.nodes){
  const key=node.category+'|'+node.code;
  if(!remaining.delete(key)||node.tradeDate!==c.tradeDate||!capture?.selectedSectorIds?.includes(key)||
     node.source!==capture.quoteProvider||node.classificationVersion!==capture.classificationVersion||
     !Number.isSafeInteger(node.observedAt)||node.observedAt!==capture.observedAt||node.observedAt>report.asOf||
     node.id!==JSON.stringify([node.source,node.classificationVersion,node.category,node.code]))mismatch();
  byId.set(node.id,key);
 }
 if(remaining.size!==c.missing.length||c.missing.some(key=>!remaining.delete(key))||
    c.status!==(c.observed?c.missing.length?'partial':'complete':'unknown')||
    (r.status==='unknown')!==(c.observed===0))mismatch();
 const pairs=report.edges.map(edge=>{
  if(!byId.has(edge.from)||!byId.has(edge.to)||edge.from===edge.to||
     edge.observedAt!==capture.observedAt||edge.source!==capture.quoteProvider||
     edge.classificationVersion!==capture.classificationVersion)mismatch();
  const overlap=edge.membershipOverlap,correlation=edge.sameDayCorrelation;
  return {pair:byId.get(edge.from)+' / '+byId.get(edge.to),
   shared:overlap?.status==='descriptive-unverified'&&Array.isArray(overlap.sharedMembers)?overlap.sharedMembers.length:null,
   matched:correlation?.knownMatchedCount,
   reason:({'insufficient-matched-sessions':'不足20个同日样本','classification-version-changed':'分类版本变化',
    'membership-changed':'成员变化','missing-contiguous-session':'交易日证据不连续',
    'missing-sector-session':'板块记录缺失','constant-return-series':'收益无变化'})[correlation?.reason]||'证据不足',
   coefficient:correlation?.status==='descriptive-unverified'&&finite(correlation.coefficient)?correlation.coefficient:null};
 });
 return {coverage:c,pairs};
}
function sectorRelations(ctx){
 const category=h('select',{},h('option',{value:'industry'},'行业'),h('option',{value:'concept'},'概念')),code=h('input',{placeholder:'BK代码或已冻结目录ID',maxlength:30,'aria-label':'冻结板块代码'}),selection=h('div',{class:'fy-toolbar'});let ids=[];
 const p=pane(ctx,'冻结板块关系实验','只分析明确选择的冻结板块成员和行情。当前成员归属不回填历史，重叠与同日相关分别核对。');
 // 冻结目录与关系分析均为 POST-only：GET-only 联调页整组只读禁用，不发起请求。
 const readOnly=ctx.readOnlyPreview===true;
 if(readOnly)p.root.insertBefore(note('只读联调：冻结板块目录与关系分析已禁用，请到编辑工作区操作。'),p.actions);
 function render(){selection.replaceChildren(...ids.map(id=>button('移除 '+id,()=>{ids=ids.filter(x=>x!==id);render();p.invalidate('所选冻结板块已变化，请重新分析。');},'quiet')));}
 const add=button('加入关系实验',()=>{const id=category.value+'|'+code.value.trim();if(!/^(?:industry|concept)\|[A-Za-z0-9_-]{2,30}$/.test(id)){p.status.textContent='请选择类别并输入2至30位目录代码。';return;}if(ids.includes(id))return;if(ids.length>=30){p.status.textContent='最多选择30个冻结板块。';return;}ids.push(id);code.value='';render();p.invalidate('所选冻结板块已变化，请重新分析。');},'quiet');
 p.root.insertBefore(h('div',{class:'fy-toolbar'},field('类别',category),field('冻结目录代码',code),add),p.actions);p.root.insertBefore(selection,p.actions);
 if(readOnly)for(const control of [category,code,add]){control.disabled=true;control.title='只读联调已禁用，请到编辑工作区操作。';}
 const controls=observationControls(ctx);
 const directory=h('div',{class:'fy-stack'});
 p.root.insertBefore(directory,p.actions);
 let frozen=null;
 controls.bind(p.action('读取冻结目录',()=>controls.run(()=>{
  directory.replaceChildren();
  frozen=null;
  return ctx.api('/api/research/sector-capture-relations',{method:'POST',body:{directoryOnly:true},signal:ctx.signal,timeoutMs:60000});
 }),data=>{
  const r=data.result;
  if(!r||r.researchOnly!==true||r.canTrade!==false||r.canNotify!==false||r.verifiedLive!==false)
   throw Error('冻结目录用途不符。');
  if(['unconfigured','unavailable','unknown'].includes(r.status))return note(r.reason);
  if(r.status!=='directory'||!Array.isArray(r.choices)||!r.choices.length||
     !Number.isSafeInteger(r.observedAt)||!r.classificationVersion||!/^[a-f0-9]{64}$/.test(r.membershipSha256)||
     r.choices.some(x=>!/^(industry|concept)\|[A-Za-z0-9_-]{2,30}$/.test(x.id)||!x.name))
   throw Error('冻结目录身份或时间缺失。');
  frozen=r;
  const picker=h('select',{'aria-label':'选择冻结板块'},h('option',{value:''},'请选择冻结板块'),
    ...r.choices.map(x=>h('option',{value:x.id},x.name+' · '+x.id)));
  picker.addEventListener('change',()=>{
   if(!picker.value)return;
   [category.value,code.value]=picker.value.split('|');
   picker.value='';
   add.click();
  });
  directory.append(facts([['冻结交易日',r.tradeDate],['分类版本',r.classificationVersion]]),picker);
  return note('共 '+r.choices.length+' 个冻结板块。选择后加入实验，分析仅使用已加入的代码。');
 },{needEdit:true}));
 controls.bind(p.action('分析所选冻结板块',()=>controls.run(()=>{if(!ids.length)throw Error('请先明确选择至少一个冻结板块。');return ctx.api('/api/research/sector-capture-relations',{method:'POST',body:{sectorIds:[...ids]},signal:ctx.signal,timeoutMs:60000});}),data=>{
  const r=data.result;
  if(!r||r.researchOnly!==true||r.canTrade!==false||r.canNotify!==false||r.verifiedLive!==false)
    throw Error('冻结板块回执用途不符。');
  if(['unconfigured','unavailable'].includes(r.status)){
    directory.replaceChildren();
    return facts([['所选冻结目录',ids.join('、')],['说明',r.reason]]);
  }
  const {coverage:c,pairs}=sectorRelationReadout(r,ids);
  if(frozen&&ids.some(id=>frozen.choices.some(x=>x.id===id))){
   const row=r.provenance.dailyEvidence.find(x=>x.tradeDate===c.tradeDate);
   if(c.tradeDate!==frozen.tradeDate||row?.observedAt!==frozen.observedAt||
      row.classificationVersion!==frozen.classificationVersion||row.inputSha256?.membership!==frozen.membershipSha256){
    directory.replaceChildren();
    throw Error('冻结档案已变化或无法核对，请重新读取冻结目录。');
   }
  }
  const summary=facts([['所选冻结目录',ids.join('、')],['核对交易日',c.tradeDate],
    ['当日覆盖',c.observed+' / '+c.requested],['缺少冻结记录',c.missing.join('、')||'无']]);
  if(!c.observed)return h('div',{class:'fy-stack'},summary,
    note('当日无可核对的成员与行情快照，未计算板块关系。'),evidence('数据来源与覆盖',r.provenance));
  const pairTable=pairs.length?table([{label:'板块对',value:x=>x.pair},{label:'共同成员',value:x=>val(x.shared)},
    {label:'同日有值天数',value:x=>val(x.matched)},{label:'同日相关系数',value:x=>finite(x.coefficient)?format(x.coefficient,4):'未判定（'+x.reason+'）'}],pairs):
    note('未取得两个可比较的板块，不能判断相关性。');
  return h('div',{class:'fy-stack'},summary,pairTable,note('仅描述已归档成员，不代表官方指数或资金转移。'),
    evidence('同日关系与成员重叠',r.report),evidence('数据来源与覆盖',r.provenance),
    button('导出板块关系证据',()=>exportResult(r,'fayo-sector-relations.json')));
 },{needEdit:true,kind:'primary'}));
 if(readOnly)for(const control of p.actions.querySelectorAll('button')){control.disabled=true;control.title='只读联调已禁用：冻结板块为 POST-only，请到编辑工作区操作。';}
 return p.root;
}

export function appendResearchExtensions(root,route,ctx){
 if(!root||ctx.signal?.aborted)return root;
 if(route.sub==='strategies')root.append(tacticsCenter(ctx),referenceStats(ctx),strategyDashboard(ctx));
 if(route.sub==='backtest')root.append(legacyBacktest(ctx),nativeReplay(ctx));
 if(route.sub==='sources')root.append(renderWorkbookImport(ctx),sectorRelations(ctx));
 if((route.sub==='desk'||route.sub==='evidence')&&!ctx.readOnlyPreview&&ctx.canEdit)root.append(renderDeepResearch(ctx));
 if(route.sub==='desk')root.append(riskCenter(ctx));
 return root;
}
