(function(root){
 'use strict';
 const doc=root.document;if(!doc)return;
 const el=id=>doc.getElementById(id),button=el('riskCenterRead');if(!button)return;
 const token=el('token'),status=el('riskCenterStatus'),content=el('riskCenterContent');
 let generation=0;
 const labels={market:'市场与来源','manual-holdings':'手工持仓观察',news:'新闻证据','research-agent':'研究代理','strategy-decay':'策略衰减'};
 const agentLabels={unconfigured:'尚未配置',planning:'计划中',reflection:'已有研究记录',idle:'等待新证据',
  'needs-data':'等待有来源的数据','preview-ready':'研究预检就绪','research-cycle-completed-not-certified':'研究流程已完成，尚未认证',
  'blocked-invalid-agent-journal':'档案校验失败','failed-stop-and-audit-before-retry':'已暂停，需核查档案',unchanged:'证据尚无变化'};
 const clock=value=>Number.isSafeInteger(value)&&value>0&&value<=8e15?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+' 中国时间':'未知';
 const safeUrl=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
 function node(tag,value,parent){const n=doc.createElement(tag);if(value!==undefined)n.textContent=value;if(parent)parent.appendChild(n);return n;}
 function block(title){const n=node('article',undefined,content);n.className='card';node('h3',title,n);return n;}
 function list(parent,rows,empty){if(!rows?.length){node('p',empty,parent);return;}const ul=node('ul',undefined,parent);for(const row of rows)node('li',(labels[row.domain]||'证据')+'：'+row.message,ul);}
 const decayStates=['unknown','review-observed-unverified','stale-research'];
 const decayStateLabels={unknown:'未知','review-observed-unverified':'已观察研究复核线索，策略衰减未认证','stale-research':'已读研究证据超过24小时'};
 const decayMeanings={DATA_QUALITY_GAP:'当前研究来源质量存在缺项，需要核对原回执',
  INSUFFICIENT_MATCHED_SAMPLES:'缺少同范围、同定义且已成熟的独立窗口',
  FACTOR_DISTRIBUTION_SHIFT:'同定义因子分布发生变化，需要复核适用环境',
  FACTOR_IC_DETERIORATION:'独立窗口因子关联下降，需要核对样本和环境',
  COST_PRESSURE:'原结算样本未通过所列假设成本压力'};
 const lifecycleKeys=['displayed','queued','delivered','executionIntent','orderSubmitted','fillConfirmed'];
 const decayClock=value=>Number.isSafeInteger(value)&&value>0&&value<=8e15;
 const decayDigest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
 function decayReceipt(result){
  const d=result.strategyDecay;
  if(!d||!decayStates.includes(d.status))return {reason:'策略衰减状态不属于既有三态，只读回执未知。'};
  if(d.estimate!==null||d.verifiedDecay!==false)return {reason:'出现衰减估计或已认证衰减标记，只读回执未知。'};
  if(!decayClock(d.evidenceAsOf)||!decayClock(result.generatedAt)||d.evidenceAsOf>result.generatedAt)
   return {reason:'证据时点缺失、不合法或晚于本次读取时点，只读回执未知。'};
  if(!decayDigest(d.sourceFingerprint))return {reason:'来源摘要不是完整小写64位十六进制指纹，只读回执未知。'};
  if(!Array.isArray(d.observations))return {reason:'复核线索不是既有数组，只读回执未知。'};
  const meanings=[];
  for(const row of d.observations){
   if(!row||!Object.hasOwn(decayMeanings,row.code)||row.meaning!==decayMeanings[row.code])
    return {reason:'复核线索含非白名单码或含义与既定常量不一致，只读回执未知。'};
   meanings.push(row.code+' · '+row.meaning);
  }
  if(typeof d.reason!=='string'||!d.reason)return {reason:'原原因文本缺失，只读回执未知。'};
  return {ok:true,status:d.status,meanings,evidenceAsOf:d.evidenceAsOf,
   sourceFingerprint:d.sourceFingerprint,reason:d.reason};
 }
 function deepReceipt(result){
  const dr=result.deepResearch;
  if(!dr||!Array.isArray(dr.levels)||dr.levels.length!==4||
   !dr.levels.every(x=>x&&typeof x.level==='string'&&x.level&&typeof x.condition==='string'&&x.condition))
   return {reason:'深研四级级别与条件不合法，只读回执未知。'};
  if(!Array.isArray(dr.observations))return {reason:'深研渐进风险观察不是既有数组，只读回执未知。'};
  const levels=dr.levels.map(x=>x.level),rows=[];
  for(const row of dr.observations){
   if(!row||!['observed','resolved'].includes(row.status)||typeof row.uncertainty!=='string'||!row.uncertainty||
    !levels.includes(row.level)||row.researchOnly!==true||row.canTrade!==false||row.canNotify!==false||
    !row.lifecycle||Object.keys(row.lifecycle).length!==lifecycleKeys.length||
    lifecycleKeys.some(k=>!Object.hasOwn(row.lifecycle,k)||row.lifecycle[k]!==null))
    return {reason:'深研观察含未认证状态、动作或生命周期不为全未知，只读回执未知。'};
   rows.push({status:row.status,uncertainty:row.uncertainty,level:row.level});
  }
  return {ok:true,levels:dr.levels,rows};
 }
 function governanceBlock(result){
  const view=block('研究治理只读回执与深研渐进风险观察');
  const decay=decayReceipt(result),deep=deepReceipt(result);
  if(!decay.ok||!deep.ok){
   node('p','研究治理只读回执：未知。',view);
   node('p','未知原因：'+(decay.ok?deep.reason:decay.reason),view);
  }else{
   const d=node('section',undefined,view);node('h4','策略衰减治理只读回执',d);
   node('p','状态：'+decayStateLabels[decay.status]+'（'+decay.status+'）。',d);
   node('p','衰减估计：未知；已认证策略衰减：否。',d);
   for(const meaning of decay.meanings)
    node('p','复核线索 '+meaning+(decay.status==='stale-research'?'（历史线索，不代表当前风险）':'')+'。',d);
   if(!decay.meanings.length)node('p','复核线索：未知。',d);
   node('p','证据时点 '+clock(decay.evidenceAsOf)+'；仅为本次已读证据时点。',d);
   node('p','来源摘要 '+decay.sourceFingerprint+'；来源指纹仅原样展示，不推导来源内容。',d);
   node('p','原原因文本：'+decay.reason,d);
   if(decay.status==='stale-research')node('p','已读研究证据超过24小时，需重新读取研究中心；历史线索不代表当前风险。',d);
   const g=node('section',undefined,view);node('h4','深研渐进风险观察（只读描述）',g);
   for(const row of deep.levels)node('p','级别 '+row.level+' · 条件 '+row.condition+'。',g);
   for(const row of deep.rows){
    node('p','观察状态 '+row.status+' · 级别 '+row.level+' · 不确定性 '+row.uncertainty+'。',g);
    node('p','生命周期六态（展示、排队、送达、执行意图、委托提交、成交确认）：未知。',g);
   }
   if(!deep.rows.length)node('p','渐进风险观察：未知。',g);
   node('p','researchOnly：是（仅研究）；canTrade：否；canNotify：否。仅作描述，不生成可操作入口。',g);
  }
  node('p','研究复核线索未认证策略衰减，不构成概率或交易建议，不改变原风险门或正式权重。',view);
 }
 function render(result){
  if(result?.mode!=='research-risk-center-readonly'||result.canTrade!==false||result.canNotify!==false||
    !Array.isArray(result.supports)||!Array.isArray(result.contra)||!Array.isArray(result.missing)||
    !result.market||!result.manualHoldings||!result.news||!result.researchAgent||!['unknown','review-observed-unverified','stale-research'].includes(result.strategyDecay?.status))throw Error('shape');
  const market=block('市场与来源质量'),q=result.market.quotes;
  node('p',q?'逐票近期报价 '+q.recent+' / '+q.total+'；过期 '+q.stale+'；未来时点 '+q.future+'；未知 '+q.unknown+'。来源尚未认证。':'市场证据不可用，风险未知。',market);
  node('p','快照接收 '+clock(result.market.receivedAt)+'；接收时间不代替逐票原始报价时点。',market);
  const sourceStatus={unconfigured:'未配置','invalid-or-stale':'校验失败或过期','research-only':'已有未认证研究资料'};
  node('p','可选研究来源：'+(sourceStatus[result.market.optionalStatus]||'未知'),market);
  for(const s of result.market.sources||[]){const labels={observed:'已有来源声明',unavailable:'不可用',timeout:'超时','permission-pending':'等待许可'};node('p',s.provider+' · '+(labels[s.status]||'未知'),market);}
  const holdings=block('手工持仓浮亏与集中度'),h=result.manualHoldings;
  if(h.status!=='evaluated')node('p','持仓资料未配置或未通过校验，浮亏与集中度未知。',holdings);
  else{
   node('p','观察 '+h.positions.length+' 只手工申报持仓；报价不可用 '+h.counts.missingOrUnusableQuotes+' 只。未读取实际账户。',holdings);
   for(const p of h.positions)node('p',p.symbol+' · 成本涨跌 '+(p.drawdownFromCostPct===null?'未知':p.drawdownFromCostPct+'%')+' · 申报仓位 '+(p.weightPct===null?'未知':p.weightPct+'%'),holdings);
  }
  const news=block('新闻修订与撤稿'),n=result.news;
  if(!n.summary)node('p','新闻证据不可用，不能判断当前消息风险。',news);
  else{
   node('p','归档版本 '+n.summary.totalRevisions+'；当前事件 '+n.summary.currentEvents+'；撤稿 '+n.summary.retractedEvents+'；未知 '+n.summary.unknownEvents+'。仅展示最近50个版本。',news);
   if(!n.rows.length)node('p','暂无归档证据，不能据此判断没有风险。',news);
   for(const row of n.rows){
    const entry=node('div',undefined,news),kinds={original:'原始',revised:'修订',retracted:'撤稿'};
    node('h4',(kinds[row.kind]||'未知')+' · '+(row.title||'标题未知'),entry);
    node('p',(row.source||'来源未知')+' · '+(row.current?'当前版本':'已被后版替代')+' · 发布 '+clock(row.publishedAt),entry);
    const url=safeUrl(row.url);if(url){const a=node('a','查看原始来源',entry);a.href=url;a.target='_blank';a.rel='noopener noreferrer';}
   }
  }
  node('p','标题词、来源声明及既有利好利空分类不代表已确认消息。',news);
  const agent=block('研究状态');node('p','研究代理：'+(agentLabels[result.researchAgent.status]||'已有研究状态，尚待核验'),agent);
  node('p','资料日期 '+(result.researchAgent.sourceDay||'未知')+'；最近检查 '+clock(result.researchAgent.checkTime),agent);
  node('p','策略衰减：未知。'+result.strategyDecay.reason,agent);
  governanceBlock(result);
  const evidence=block('观察依据与缺失项');evidence.className='card risk-center-evidence';
  const columns=node('div',undefined,evidence);columns.className='risk-center-evidence-grid';
  for(const [title,rows,empty] of [['已有观察',result.supports,'尚无足够观察事项；风险保持未知。'],['冲突与限制',result.contra,'尚无可核验的相反证据。'],['缺失证据',result.missing,'没有列出的缺失项也不构成安全认证。']]){
   const column=node('section',undefined,columns);node('h4',title,column);list(column,rows,empty);
  }
 }
 function clear(message='尚未读取；风险未知。'){
  generation++;content.replaceChildren();status.textContent=message;button.disabled=false;
 }
 token?.addEventListener('input',()=>clear());token?.addEventListener('change',()=>clear());
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)clear('页面已隐藏，私有风险结果已清空。');});
 root.addEventListener?.('pagehide',()=>clear('页面已隐藏，私有风险结果已清空。'));
 root.addEventListener?.('offline',()=>clear('网络离线，私有风险结果已清空。'));
 button.addEventListener('click',async()=>{
  const current=++generation,secret=token?.value.trim()||'';
  content.replaceChildren();status.textContent='正在读取已有风险证据…';button.disabled=true;
  const active=()=>current===generation&&secret===(token?.value.trim()||'')&&!doc.hidden;
  try{
   const response=await root.fetch('/api/research/risk-center',{method:'GET',cache:'no-store',
    headers:secret?{Authorization:'Bearer '+secret}:{}});
   const data=await response.json();if(!active())return;
   if(!response.ok||!data.ok)throw Error('unavailable');
   render(data.result);status.textContent='研究观察 · '+clock(data.result.generatedAt)+'；不代表安全评级或交易建议。';
  }catch{if(active()){content.replaceChildren();status.textContent='读取失败：权限不足或证据不可用；风险未知。';}}
  finally{if(current===generation)button.disabled=false;}
 });
})(typeof window==='object'?window:globalThis);
