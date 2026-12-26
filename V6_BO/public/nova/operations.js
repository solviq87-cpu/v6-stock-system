import {isSensitiveKey,scrubSensitiveString} from './phoenix-sensitive.mjs';
import {deviceTiming} from './device-timing.mjs';
import {paperMaintenanceMatches} from './paper-maintenance.mjs';
import {accountReadbackRoute,writeAccount,holdingCheckLine} from './account-write.mjs';
import {createStateRefreshQueue} from './client.js';
import {privateChallenge,createLocalRenderQueue,createThemePreference} from './ui.js';
import {paperAuthorityResult,riskCoverageReadout,checkedSettlement,bindDeclarationSummary,declarationValuation,declarationTerms,declaredBookForReview,accountRows,ledgerReadout,accountOverview,authorityPositionReadout,authorityAvailability,authorityRuleReadout,authorityReconciliationReadout,accountCollectionReadout,holdingSelectionReadout,accountValueDirection,accountScopeLabel,paperTrackingConfirmed} from './account-readout.mjs';
import {channelReceiptMatches,checkedNoticeReview,projectPushLogReadout,channelReadout,channelStatusFor,channelFlag,channelReplica,channelRuntime,watchChannelStatus,createChannelStatusReader,PUSH_READING_GROUPS,projectPushContent,validateFeishuDraft,createPushHistoryReader,summarizePushDisplay,createPushHistoryFilter} from './push-log-readout.mjs';
import {focusReceipt,comparisonReceipt} from './focus-receipt.mjs';
import {projectReadinessDiagnostics,summarizeReadinessDisplay,marketTransportMetrics} from './readiness-diagnostics.mjs';
import {createDisciplineWorkbench} from './evidence-workbench.mjs';
import {projectDiscipline} from './research-review.mjs';
import {priceLine} from './stock-timeline.js';
import {newsRows} from './market-evidence.js';
import {renderDailyReview} from './market.js';
import {createDailyPickReview} from './daily-pick-review.mjs';
import {renderManualLoop} from './manual-loop.js';
import {renderParticipationLifecycle} from './participation-lifecycle.js';
import {executionDay,paperDayEvidence,paperEvidenceDay,readExecutionChecklist,readExecutionReport,readExecutionReportHistory} from './execution-evidence.mjs';
import {renderRiskWorkbench,createRiskSummary} from './risk-workbench-view.mjs';
import {renderInvestmentAssistant} from './investment-assistant-view.mjs';
/* FAYO operations: independent presentation over the existing account authority.
   No old page, controller, stylesheet or account replica is embedded here. */
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const text = value => value === null || value === undefined || value === '' ? '—' : String(value);
const fmt = (value, digits = 2) => number(value) === null ? '—' : value.toLocaleString('zh-CN', {minimumFractionDigits:digits, maximumFractionDigits:digits});
const yuan = value => number(value) === null ? '—' : '¥ ' + fmt(value);
const pct = value => number(value) === null ? '—' : (value > 0 ? '+' : '') + fmt(value) + '%';
const arr = value => Array.isArray(value) ? value.filter(Boolean) : [];
const date = value => { if (!value) return '时间未知'; const d = new Date(value); return Number.isFinite(d.getTime()) ? d.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}) : String(value); };
const editor = ctx => ctx.role === 'edit';
function pushSecurityLinks(ctx,codes,active){
 const host=el('div',{class:'fy-push-related','aria-label':'通知关联证券'});let offset=0;
 function paint(){
  const controls=codes.slice(offset,offset+8).map(code=>el('button',{type:'button',class:'fy-button quiet','data-push-security':code,
   onClick:event=>{if(active())ctx.selectStock?.(code,ctx.findStock?.(code),event.currentTarget);}},'查看 '+code));
  const page=(next,label)=>el('button',{type:'button',class:'fy-button quiet',onClick:()=>{if(!active())return;offset=next;paint();host.querySelector('[data-push-security]')?.focus();}},label);
  host.replaceChildren(el('small',{},'相关证券 '+(offset+1)+'–'+Math.min(offset+8,codes.length)+' / '+codes.length),...controls,
   ...(offset>0?[page(Math.max(0,offset-8),'上一组关联证券')]:[]),...(offset+8<codes.length?[page(offset+8,'下一组关联证券')]:[]));
 }
 paint();return host;
}
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'checked' || key === 'disabled' || key === 'hidden' || key === 'value') node[key] = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  const append = child => { if (Array.isArray(child)) child.forEach(append); else if (child instanceof Node) node.append(child); else if (child !== null && child !== undefined && child !== false) node.append(document.createTextNode(String(child))); };
  children.forEach(append);
  return node;
}
// These readouts have no data-bound mutations. Keep identical DOM and focus
// instead of replacing the subtree on every unrelated shared-state tick.
function replacePassiveReadout(host,...nodes){
 if(host.childNodes.length===nodes.length&&nodes.every((node,i)=>host.childNodes[i].isEqualNode?.(node)))return;
 host.replaceChildren(...nodes);
}
const action = (label, run, kind='secondary', attrs={}) => el('button',{type:'button',class:'fy-button '+kind,...attrs,onclick:run},label);
const empty = (title, detail='') => el('div',{class:'fy-empty'},el('strong',{},title),detail && el('p',{},detail));
const panel = (title, description, ...children) => el('section',{class:'fy-panel'},el('div',{class:'fy-section-heading'},el('h2',{},title),description&&el('p',{},description)),...children);
const metric = (label, value, note='') => el('div',{class:'fy-metric'},el('span',{},label),el('strong',{},value),note&&el('small',{},note));
const notice = message => el('p',{class:'fy-status',role:'status'},message);
const field = (label, input, hint='') => el('label',{class:'fy-field'},el('span',{},label),input,hint&&el('small',{},hint));
const input = (name, value='', type='text', attrs={}) => el('input',{class:'fy-input',name,type,value:value??'',...attrs});
function select(name, options, value) { const node=el('select',{class:'fy-input',name},options.map(([v,label])=>el('option',{value:v},label))); if (value!==undefined) node.value=String(value); return node; }
const toggle = (name,label,checked=false) => el('label',{class:'fy-check'},input(name,'','checkbox',{checked}),el('span',{},label));
function table(columns, rows) {
  if (!rows.length) return empty('当前没有记录','已有结果保留在服务端，切换筛选或稍后重新读取。');
  return el('div',{class:'fy-table-wrap'},el('table',{class:'fy-table'},el('thead',{},el('tr',{},columns.map(([label])=>el('th',{},label)))),el('tbody',{},rows.map((row,index)=>el('tr',{},columns.map(([,get])=>el('td',{},get(row,index))))))));
}
function link(url,label) { try { const parsed=new URL(url,location.origin); if (!['https:','http:'].includes(parsed.protocol)) return el('span',{},label); return el('a',{href:parsed.href,target:'_blank',rel:'noopener noreferrer'},label); } catch { return el('span',{},label); } }
const privateView = () => empty('这是你的私人工作区','持仓、账户和配置只向已认证的编辑身份开放。可从右上角切换身份后继续。');
function subnav(ctx,view,items,active) { return el('nav',{class:'fy-subnav','aria-label':'工作区分区'},items.map(([value,label])=>action(label,()=>ctx.navigate(view,value),value===active?'active':'secondary',{'aria-current':value===active?'page':undefined}))); }
async function request(ctx,path,options) { const data=await ctx.api(path,{...options,signal:ctx.signal}); if(data?.ok===false) throw Error(data.error||data.message||'请求未完成'); return data; }
function failure(container,error, retry) { container.replaceChildren(empty('暂时无法读取',error?.message||'请稍后重试'),retry&&action('重新读取',retry)); }
function asyncRegion(ctx, read, render, {protectPaperPreview=false}={}) {
  const box=el('div',{class:'fy-region'},notice('正在读取服务端记录…'));
  let generation=0,loading=false,dirty=false;
  box.addEventListener('input',()=>{dirty=true;});box.addEventListener('change',event=>{if(event.target.closest('form'))dirty=true;});
  // Touch may not set :active. Keep the pressed target mounted even if the
  // response arrives between pointerdown and the eventual synthesized click.
  let pressRevision=0;
  const pressed=new Set();
  if(protectPaperPreview){
    const view=box.ownerDocument.defaultView;
    box.addEventListener('pointerdown',event=>{
      if(!event.target.closest?.('[data-paper-maintenance] button'))return;
      pressed.add(event.pointerId);pressRevision++;
    },true);
    const finish=event=>{if(pressed.delete(event.pointerId))pressRevision++;};
    const options={capture:true,signal:ctx.signal};
    view.addEventListener('pointerup',finish,options);
    view.addEventListener('pointercancel',finish,options);
    view.addEventListener('blur',()=>{if(pressed.size){pressed.clear();pressRevision++;}},options);
  }
  const load=async()=>{
    const turn=++generation,priorPress=pressRevision;
    const reviewAtStart=protectPaperPreview&&box.parentElement?.querySelector('[data-operation-review]');
    const canRender=()=>{
      if(turn!==generation||ctx.signal?.aborted||dirty)return false;
      if(!protectPaperPreview)return true;
      // A poll can start before the user presses a maintenance button and
      // finish during the press or after preview. Never unmount that interaction.
      // A readback started by the current confirmation still has to run.
      const current=box.parentElement?.querySelector('[data-operation-review]');
      if(current&&current!==reviewAtStart)return false;
      return priorPress===pressRevision&&pressed.size===0;
    };
    loading=true;dirty=false;
    if(protectPaperPreview)box.setAttribute('aria-busy','true');
    try{
      const data=await read();
      if(canRender()){box.replaceChildren(render(data,load));return data;}
    }catch(error){
      if(canRender()&&error?.name!=='AbortError')failure(box,error,load);
    }finally{
      if(turn===generation){
        loading=false;
        if(protectPaperPreview)box.setAttribute('aria-busy','false');
      }
    }
  };
  ctx.onState?.(()=>{if(!loading&&!dirty&&!box.parentElement?.querySelector('[data-operation-review]'))load();});
  queueMicrotask(()=>{const parent=box.parentElement;if(parent){parent.addEventListener('input',()=>{dirty=true;},ctx.signal?{signal:ctx.signal}:undefined);parent.addEventListener('change',event=>{if(event.target.closest('form'))dirty=true;},ctx.signal?{signal:ctx.signal}:undefined);}load();});return box;
}
function download(name,content,type='text/plain;charset=utf-8') { const url=URL.createObjectURL(new Blob([content],{type})); const a=el('a',{href:url,download:name}); a.click();setTimeout(()=>URL.revokeObjectURL(url),0); }
function review(ctx,host,title,description,run,handoff=null) {
  host.querySelector('[data-operation-review]')?.remove();
  const box=el('section',{class:'fy-review',role:'alertdialog','aria-label':title,'data-operation-review':true,tabindex:'-1'},el('h3',{},title),el('p',{},description));
  const cancel=action('取消',()=>box.remove());
  if(ctx.readOnlyPreview&&handoff){
    box.append(el('div',{class:'fy-toolbar'},cancel,handoff));host.prepend(box);box.focus();return box;
  }
  const confirm=action('确认执行',async()=>{confirm.disabled=true;cancel.disabled=true;try{const response=await run();if(ctx.signal?.aborted)return;box.remove();ctx.notify(response?.msg||response?.note||'操作已完成',response?.tone||'success');}catch(error){if(ctx.signal?.aborted)return;confirm.disabled=false;cancel.disabled=false;box.append(notice(error.message));}},'danger');
  box.append(el('div',{class:'fy-toolbar'},cancel,confirm));host.prepend(box);box.focus();return box;
}
async function mutation(ctx,path,body,reload) {
  const data = accountReadbackRoute(path,body?.action)
    ? await writeAccount(ctx,path,body,request)
    : await request(ctx,path,{method:'POST',body});
  if(reload&&!ctx.signal?.aborted)await reload();
  return data;
}
function form(title, description, fields, submitLabel, submit) {
  const node=el('form',{class:'fy-form'},el('h3',{},title),description&&el('p',{class:'fy-muted'},description),el('div',{class:'fy-form-grid'},fields));
  const result=notice('');result.hidden=true;
  const button=el('button',{type:'submit',class:'fy-button primary'},submitLabel);
  node.append(el('div',{class:'fy-toolbar'},button),result);
  let busy=false;
  node.addEventListener('submit',async event=>{event.preventDefault();if(busy||!node.reportValidity())return;busy=true;button.disabled=true;result.hidden=false;result.textContent='正在保存…';try{const data=await submit(new FormData(node),node);result.textContent=data?.msg||data?.note||'服务端已确认';}catch(error){result.textContent=error.message;}finally{busy=false;button.disabled=false;}});
  return node;
}
function holdingForm(ctx,host,reload,item) {
  const editing=!!item;
  const fields=[field('股票代码',input('code',item?.code||'','text',{required:true,pattern:'[0-9]{6}',maxlength:6,inputmode:'numeric',readonly:editing})),field('股票名称',input('name',item?.name||'')),field('成本价',input('cost',item?.cost??'','number',{required:true,min:'0.001',step:'0.001'})),field('股数',input('shares',item?.shares??'','number',{required:true,min:1,step:1})),field('标签',input('tags',arr(item?.tags).join('，')),'用逗号分隔，可同时属于多个分组'),field('备注',input('note',item?.note||'')),toggle('locked','锁定仓位',!!item?.locked),toggle('mute','暂停该股推送',!!item?.muted)];
  const node=form(editing?'调整持仓':'记录一笔持仓','这里保留原手工申报资产。逐笔成交确认请使用上方“登记成交与复盘”；申报不会自动进入确认成交持仓。',fields,editing?'保存调整':'加入资产簿',async data=>{
    const entry={code:String(data.get('code')),name:String(data.get('name')),cost:Number(data.get('cost')),shares:Number(data.get('shares')),tags:String(data.get('tags')).split(/[,，、\s]+/).filter(Boolean),note:String(data.get('note')),locked:data.has('locked'),mute:data.has('mute')};
    const response=await mutation(ctx,'/api/holdings',editing?{action:'update',code:item.code,data:entry}:{action:'add',item:entry},reload);
    if(!ctx.signal?.aborted){node.remove();ctx.notify(response.msg||'持仓已保存','success');}return response;
  });
  node.append(action('收起',()=>node.remove()));host.prepend(node);node.querySelector('input').focus();return node;
}
function holdingCards(ctx,host,items,reload,selected,onSelectionChange=()=>{}) {
  return el('div',{class:'fy-holding-grid'},items.map(item=>{
    const card=el('article',{class:'fy-holding-card fy-signal-declared-card','data-holding-code':item.code,'data-holding-alert':item.level==='danger'?'danger':item.level==='warn'?'warn':'unverified'});
    const choose=input('pick-'+item.code,'','checkbox',{'aria-label':'选择'+text(item.name||item.code)});choose.checked=selected.has(item.code);choose.addEventListener('change',()=>{if(choose.checked)selected.add(item.code);else selected.delete(item.code);onSelectionChange();});
    card.append(el('div',{class:'fy-item-head'},choose,action(text(item.name||item.code),()=>ctx.selectStock(item.code,item),'text'),el('code',{},item.code),el('strong',{class:number(item.floatPct)>0?'fy-up':number(item.floatPct)<0?'fy-down':''},pct(item.floatPct))),el('div',{class:'fy-tagline'},arr(item.tags).map(tag=>el('span',{class:'fy-tag'},tag)),item.locked&&el('span',{class:'fy-tag'},'锁定'),item.muted&&el('span',{class:'fy-tag'},'静音'),item.valuationOnly&&el('span',{class:'fy-tag'},'仅估值')));
    const funds=item.fundsQuality;
    const activeBasis=item.proxy===true||item.fundsSource==='ths'||funds?.source==='ths'||
      item.fundsMethod==='vendor-active-order-estimate'||funds?.mode==='vendor-active-order-estimate';
    const mainUnknown=activeBasis||number(item.mainIn)===null||
      ['conflicting-funds-evidence','invalidated-funds-evidence','declared-funds-unavailable'].includes(funds?.missingReason);
    const factRows=[['申报资产估值',yuan(item.price)],['申报成本价',yuan(item.cost)],['申报股数',fmt(item.shares,0)],['申报仓位比例',pct(item.weight)],['申报估算盈亏',yuan(item.profitAmt)],['申报当日估算',yuan(item.dayPnl)],['主力净额',mainUnknown?'未知':yuan(item.mainIn)],['行情近高回撤',pct(item.drawdown)]];
    const facts=rows=>el('dl',{class:'fy-detail-grid'},rows.map(([label,value])=>el('div',{},el('dt',{},label),el('dd',{},value))));
    card.append(el('p',{class:'fy-signal-account-scope'},'手工申报记录 · 非确认成交持仓'),el('p',{},item.level==='danger'?'原提醒：需要重点核对风险':item.level==='warn'?'原提醒：需要关注':item.valuationOnly?'仅估值，不是实时可执行报价':'本条风险以原提醒和证据为准'),facts(factRows.slice(0,6)),el('details',{class:'fy-details'},el('summary',{},'完整专业数据'),facts(factRows.slice(6))));
    const active=item.activeOrderObservation;
    const hasEstimate=active?.code===item.code&&active?.source==='ths'&&
      active.fundsMethod==='vendor-active-order-estimate'&&active.sourceTimestamp===null&&
      active.canTrade===false&&active.canNotify===false&&
      (number(active.netAmt)!==null||number(active.activePct)!==null);
    const observedTime=(value,precision)=>Number.isSafeInteger(value)&&value>0&&value<=8.64e15?
      new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false,
        year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',
        ...(precision==='second'?{second:'2-digit'}:{})}):'未知';
    card.append(el('div',{'data-holding-active-orders':true},
      el('strong',{},'同花顺主动买卖估算'),
      hasEstimate?el('p',{},'主动净买额 '+(number(active.netAmt)===null?'未知':yuan(active.netAmt))+
        ' · 主动净买占比 '+(number(active.activePct)===null?'未知':pct(active.activePct))):el('p',{},'暂无可核对的估算'),
      hasEstimate&&el('p',{class:'fy-muted'},'仅供观察 · 交易日 '+(active.providerTradeDate||'未知')+
        ' · 来源更新 '+observedTime(active.providerUpdatedAt,active.providerTimePrecision)+
        ' · 系统接收 '+observedTime(active.retrievedAt,'second'))));
    const basis=item.costObservation;
    if(basis?.code===item.code&&basis.priceBasis==='unadjusted')card.append(el('p',{class:'fy-muted'},'锁仓时申报成本依据 · '+basis.quoteSource+' · 未复权 '+basis.price+' 元 · 原始时间 '+date(basis.quoteAt)+' · 接收 '+date(basis.receivedAt)+' · 记录 '+date(basis.observedAt)+' · 非成交回执'));
    if(item.note)card.append(el('p',{class:'fy-muted'},item.note));
    const acts=item.valuationOnly===true&&item.acts?.length===0?null:accountRows(item.acts);
    card.append(el('div',{class:'fy-action-reasons'},acts?.length?acts.map(a=>el('p',{},el('strong',{},a.type||'观察'),a.text&&' · '+a.text,el('small',{},a.why||''))):el('p',{class:'fy-status',role:'status'},el('strong',{},acts!==null?'未触发持仓处理条件':'持仓处理条件待核验'),acts!==null?'；本次未触发，不代表无风险。':'；原处理条件尚未返回或格式异常，风险不能确认。')));
    card.append(el('div',{class:'fy-toolbar'},action('编辑',()=>holdingForm(ctx,host,reload,item)),action(item.muted?'恢复提醒':'暂停提醒',async()=>{try{await mutation(ctx,'/api/holdings',{action:'mute',code:item.code,muted:!item.muted},reload);}catch(e){ctx.notify(e.message,'error');}}),action(item.locked?'解除锁定':'锁定仓位',async()=>{try{await mutation(ctx,'/api/holdings',{action:'setlocked',code:item.code,locked:!item.locked},reload);}catch(e){ctx.notify(e.message,'error');}}),action('移除',()=>review(ctx,host,'移除 '+text(item.name||item.code),'只移除资产簿记录，不会向券商卖出股票。',()=>mutation(ctx,'/api/holdings',{action:'remove',code:item.code},reload)),'danger')));
    return card;
  }));
}
// A manual check belongs to one authenticated editor session. Never persist
// it in browser storage or replay the action when opening another card.
const manualChecks=new WeakMap();
function manualCheckLine(ctx){
  const line=el('p',{role:'status','data-holding-check':true});
  const last=editor(ctx)&&!ctx.sessionSignal?.aborted&&manualChecks.get(ctx.sessionSignal);
  line.hidden=!last;
  if(last)line.textContent=last;
  return line;
}
function valuationLine(book){
  const view=declarationValuation(book);
  if(!view)return notice('申报估值待核验');
  const summary=el('summary');
  bindDeclarationSummary(summary,view);
  return el('details',{'data-declared-marks':true},summary,
    ...view.rows.map(line=>el('p',{},line)));
}
function holdings(ctx,risk=false) {
  const host=el('div',{class:'fy-stack'});if(!editor(ctx))return privateView();
  const receipt=manualCheckLine(ctx);
  host.append(receipt);
  if(!risk)host.append(renderParticipationLifecycle(ctx,{scope:'positions'}));
  const owner=ctx;
  host.append(asyncRegion(ctx,()=>request(ctx,'/api/holdings?view=declared'),(data,reload)=>{
    if(!/^[a-f0-9]{64}$/.test(data?.declarationRevision||''))
      return panel('申报资产簿待核对','未取得账户版本，暂不能修改。',action('重新读取资产簿',reload));
    const ctx=Object.create(owner,{declarationRevision:{value:data.declarationRevision}});
    const maintenanceOpen=host.querySelector('details[data-holdings-maintenance]')?.open===true;
    const items=accountRows(data?.items),summary=data?.summary||{},cfg=data?.cfg||{},selected=new Set();
    const wrap=el('div',{class:'fy-stack fy-signal-declared-book','data-signal-account-scope':'declared'},notice('原手工申报资产簿：保留既有录入与偏好。以下估值和盈亏按申报计算，不计入上方逐笔确认成交持仓；行情近高也不是本次持仓高点。'),el('div',{class:'fy-metrics'},metric('申报资产估值',yuan(summary.market)),metric('申报估算盈亏',yuan(summary.profit),pct(summary.floatPct)),metric('申报仓位',pct(summary.positionPct)),metric('申报总资金',yuan(summary.capital))));
    wrap.append(el('p',{'data-declaration-terms':true},declarationTerms(data)),valuationLine(data));
    wrap.append(el('p',{class:'fy-signal-account-scope'},'手工申报 · '+accountCollectionReadout(items).label+'；不计入确认成交或模拟账户。'));
    if(data.valuationStatus==='empty'&&items?.length===0)wrap.append(notice('暂无手工申报持仓。添加持仓后再核对估值和风险。'));
    if(data.valuationStatus==='pending')wrap.append(notice('已读回申报记录，行情估值与风险仍待核验。'));
    if(data.valuationStatus==='incomplete')wrap.append(notice('部分申报持仓缺少有效价格，总估值与盈亏待核验。'));
    if(items===null){wrap.append(panel('资产簿状态待核验','持仓集合未返回或格式异常；不代表空仓。',action('重新读取资产簿',reload)));return wrap;}
    const list=el('div');const search=input('holding-search','','search',{placeholder:'搜索股票、代码或标签','aria-label':'筛选资产'});const tags=select('holding-tag',[['','全部标签'],...arr(data.allTags).map(tag=>[tag,tag]),['__locked','只看锁仓'],['__muted','只看静音']]);
    let visibleRows=[];
    const selectionStatus=el('p',{class:'fy-signal-selection-status',role:'status','aria-live':'polite'});
    const refreshSelection=()=>{const counts=holdingSelectionReadout(visibleRows,selected);selectionStatus.textContent='当前筛选 '+visibleRows.length+' / '+items.length+' 条 · 已选 '+counts.total+' 条（其中隐藏 '+counts.hidden+' 条）';selectionStatus.setAttribute('data-hidden-selection',String(counts.hidden>0));clearSelection.disabled=counts.total===0;};
    const render=()=>{const q=search.value.trim().toLowerCase(),tag=tags.value;visibleRows=items.filter(item=>(!q||[item.name,item.code,...arr(item.tags)].join(' ').toLowerCase().includes(q))&&(!tag||tag==='__locked'?(!tag||item.locked):tag==='__muted'?item.muted:arr(item.tags).includes(tag)));list.replaceChildren(visibleRows.length?holdingCards(ctx,host,visibleRows,reload,selected,refreshSelection):empty('当前分组没有资产','调整筛选，或记录第一笔持仓。'));refreshSelection();};
    const clearSelection=action('清除全部选择',()=>{selected.clear();render();},'quiet');
    search.addEventListener('input',render);tags.addEventListener('change',render);
    const tools=el('div',{class:'fy-toolbar fy-signal-asset-tools'},search,tags,clearSelection,action('记录持仓',()=>holdingForm(ctx,host,reload),'primary'),action('锁定一笔仓位',()=>{
      const code=input('code','','text',{required:true,pattern:'[0-9]{6}',maxlength:6}),shares=input('shares','','number',{required:true,min:1,step:1});const node=form('快速锁仓','已有记录将以输入股数替换原股数，保留原成本。新增记录按有效未复权现价申报，不代表真实成交。',[field('股票代码',code),field('股数',shares)],'确认锁仓',data=>mutation(ctx,'/api/holdings',{action:'lock',item:{code:String(data.get('code')),shares:Number(data.get('shares'))}},reload));host.prepend(node);
    }),action('移除所选',()=>{if(!selected.size)return ctx.notify('先选择要移除的资产','info');const codes=[...selected],counts=holdingSelectionReadout(visibleRows,selected);review(ctx,host,'移除 '+codes.length+' 条持仓记录','其中当前筛选隐藏 '+counts.hidden+' 条；确认后这些记录会从资产簿移除，不会执行证券交易。',()=>mutation(ctx,'/api/holdings',{action:'removeMany',codes},reload));},'danger'),action('刷新',reload));
    if(risk){
      const thresholds=form('风险边界','所有阈值由服务端按原有规则判定，保存不会直接执行买卖。',[field('总资金（元）',input('capital',summary.capital??'','number',{min:0,step:0.01})),field('止损幅度 %',input('stopPct',cfg.stopPct==null?'':Math.abs(cfg.stopPct),'number',{min:0,step:0.1,required:true})),field('减仓预警 %',input('reducePct',cfg.reducePct==null?'':Math.abs(cfg.reducePct),'number',{min:0,step:0.1,required:true})),field('止盈幅度 %',input('takePct',cfg.takePct??'','number',{min:0,step:0.1,required:true})),field('仓位上限 %',input('maxPosPct',cfg.maxPosPct??'','number',{min:0,max:100,step:0.1,required:true}))],'保存边界',async values=>{
        // Submit only edited fields: an older tab must not undo another device's risk changes.
        const settings={};
        for(const key of ['stopPct','reducePct','takePct','maxPosPct']){
          const value=Number(values.get(key));
          if(cfg[key]==null||value!==Math.abs(cfg[key]))settings[key]=value;
        }
        const capital=values.get('capital');
        if(capital!==''&&Number(capital)!==summary.capital){
          if(!Object.keys(settings).length)return mutation(ctx,'/api/holdings',{action:'capital',capital:Number(capital)},reload);
          settings.capital=Number(capital);
        }
        if(!Object.keys(settings).length)return {note:'未修改资金或风控参数'};

        return mutation(ctx,'/api/holdings',{action:'cfg',cfg:settings},reload);
      });
      const urgent=items.filter(item=>item.level==='danger'||item.level==='warn');
      const other=items.filter(item=>item.level!=='danger'&&item.level!=='warn');
      wrap.append(thresholds,panel('需要关注的资产','风险、暂停、锁定和估值状态均沿用服务端证据。',el('div',{class:'fy-toolbar'},action('立即巡检',()=>review(ctx,host,'立即巡检持仓','巡检会按现有策略检查持仓；符合条件时会向已配置的私密通道发送提醒。',async()=>{receipt.hidden=false;
        const session=ctx.sessionSignal;
        manualChecks.delete(session);
        receipt.textContent='正在巡检申报持仓…';
        try {
          const response=await mutation(ctx,'/api/holdings',{action:'check'},reload);
          if(ctx.signal?.aborted||session?.aborted||!editor(ctx))return;
          receipt.textContent=holdingCheckLine(response);
          if(session)manualChecks.set(session,receipt.textContent);
          return {msg:'巡检完成 · 触发 '+response.fired+' 项'};
        } catch(error) {
          receipt.textContent='巡检结果未确认，请先核对投递追踪再决定是否重试。';
          throw error;
        }}),'primary')),urgent.length?holdingCards(ctx,host,urgent,reload,selected):
          empty(!items.length?'暂无手工申报持仓':data.valuationStatus==='valued'?'当前未返回需要处理的资产':'行情估值完整后可核对风险',
            '这不代表行情或风险已完成实时认证。'),
        other.length?el('details',{class:'fy-details','data-other-declarations':true},
          el('summary',{},'其余申报记录 · '+other.length+' 只（含待核验）'),
          holdingCards(ctx,host,other,reload,selected)):null));
    }else wrap.append(panel('资产簿',data.time?'服务端更新时间 '+date(data.time):'同一服务端账户',tools,selectionStatus,list));
    wrap.append(el('details',{class:'fy-advanced','data-holdings-maintenance':true,open:maintenanceOpen},el('summary',{},'资产簿维护'),el('p',{},'清空仅影响资产簿，保留总资金和风险边界。'),action('清空资产簿',()=>review(ctx,host,'清空全部持仓记录','将移除 '+items.length+' 条持仓记录。建议先在变更历史中确认可用快照；不会执行券商交易。',()=>mutation(ctx,'/api/holdings',{action:'clear'},reload)),'danger')));render();return wrap;
  }));return host;
}
async function restoreBook(ctx,file,expectedDeclaration,reload) {
  if(!/^[a-f0-9]{64}$/.test(expectedDeclaration||''))throw Error('请刷新后重新确认资产簿版本');
  const receipt=await request(ctx,'/api/holdings/restore',{method:'POST',body:{file,expectedDeclaration}});
  const current=await reload();
  if(!current || current.declarationRevision!==receipt.declarationRevision || current.count!==receipt.count)
    throw Error('恢复后资产簿未核实，请刷新核对，勿重复提交');
  return receipt;
}
function holdingHistory(ctx) {if(!editor(ctx))return privateView();const host=el('div',{class:'fy-stack'});host.append(asyncRegion(ctx,()=>request(ctx,'/api/holdings/ops?n=100'),(data,reload)=>el('div',{class:'fy-stack'},panel('资产变更轨迹','服务端留存的变更与备份，恢复前可先核对时间。',table([['发生时间',row=>date(row.t||row.at||row.ts||row.time)],['操作',row=>text(row.act||row.action||row.type||row.op)],['资产',row=>text(row.code||[...arr(row.codes),...arr(row.added),...arr(row.removed)].join('、'))],['记录',row=>text(Number.isInteger(row.beforeCount)&&Number.isInteger(row.afterCount)?row.beforeCount+' → '+row.afterCount+' 条':row.note||row.msg||row.detail)]],arr(data.ops))),panel('可恢复快照','恢复会替换当前资产簿，操作前需要确认。',arr(data.snapshots).length?el('div',{class:'fy-list'},arr(data.snapshots).map(snapshot=>{const file=typeof snapshot==='string'?snapshot:snapshot.file||snapshot.name;return el('article',{class:'fy-item'},el('strong',{},text(file)),el('span',{},date(snapshot.at||snapshot.ts||snapshot.time)),el('span',{},arr(snapshot.brief).join('、')),action('恢复这一份',()=>review(ctx,host,'恢复资产簿快照',text(file)+' 将替换当前资产簿，请核对快照日期与账户。',()=>restoreBook(ctx,file,data.declarationRevision,reload)),'danger'));})):empty('当前没有可恢复快照')))));return host;}
function paperPlanDraft(ctx,host,onExecuted) {
  const box=el('section',{class:'fy-panel fy-paper-plan','aria-label':'条件计划预填','data-paper-plan':true});
  let signature='',frozen=null,queueRequestId=null;
  const back=()=>typeof ctx.returnToDecision==='function'?ctx.returnToDecision():ctx.navigate('pulse','overview');
  const keyOf=selection=>JSON.stringify([selection?.code,selection?.day,selection?.decisionId,selection?.plan]);
  const current=key=>!ctx.signal?.aborted&&keyOf(ctx.decisionSelection)===key;
  function paint(){
    const selection=ctx.decisionSelection,plan=selection?.plan,key=keyOf(selection);
    if(key===signature)return;
    signature=key;frozen=null;queueRequestId=null;host.querySelector('[data-operation-review]')?.remove();
    if(!selection?.code||!plan){
      box.replaceChildren(el('h2',{},'条件计划预填'),notice('在今日作战台选择标的，即可在这里核对同股、同日计划。'),
        action('回到今日作战台',back));return;
    }
    box.dataset.code=selection.code;box.dataset.day=selection.day;
    const good=/^\d{6}$/.test(selection.code)&&/^\d{4}-\d{2}-\d{2}$/.test(selection.day||'')&&
      selection.authority==='fayo-decision-center'&&/^[a-f0-9]{64}$/.test(selection.decisionId||'')&&
      [plan.buyLow,plan.buyHigh,plan.stop,plan.target,plan.positionPct].every(v=>number(v)!==null)&&
      plan.stop>0&&plan.stop<plan.buyLow&&plan.buyLow<=plan.buyHigh&&plan.buyHigh<plan.target&&plan.positionPct>0&&plan.positionPct<=100;
    const fields=el('div',{class:'fy-form-grid'},
      field('股票',input('planStock',selection.code+' '+(selection.row?.name||''),'text',{readonly:true})),
      field('计划交易日',input('planDay',selection.day,'text',{readonly:true})),
      field('买入下限（元）',input('buyLow',plan.buyLow,'number',{readonly:true})),
      field('买入上限（元）',input('buyHigh',plan.buyHigh,'number',{readonly:true})),
      field('计划止损（元）',input('stop',plan.stop,'number',{readonly:true})),
      field('计划目标（元）',input('target',plan.target,'number',{readonly:true})),
      field('仓位上限 %',input('positionPct',plan.positionPct,'number',{readonly:true}),plan.positionBasis||'沿用原模拟账户等权预算，费用及整手仍由原门禁核对'));
    const submit=action('核对并确认模拟买入',()=>{
      if(!current(key))return ctx.notify('已切换标的，请核对当前计划','info');
      review(ctx,host,'确认 '+(selection.row?.name||selection.code)+' 的条件计划',
        `${selection.day} · ${selection.code} · 买入 ${plan.buyLow}–${plan.buyHigh} 元，仓位上限 ${fmt(plan.positionPct)}%。确认后先冻结计划，再检查当前报价；条件不符不成交，也不排入后台队列。计划止损 ${plan.stop} 元用于复盘核对，实际退出继续采用原账户 ATR / 移动止损。`,async()=>{
        if(!current(key))throw Error('页面或所选标的已变化，请重新核对');
        if(!frozen){
          const saved=await mutation(ctx,'/api/paper',{action:'preparePlan',account:'pool',code:selection.code,
            day:selection.day,decisionId:selection.decisionId});
          frozen=saved.plan;
        }
        if(!current(key)||!frozen?.id)throw Error('计划已保留，请重新核对当前标的；本次未提交买入');
        const response=await mutation(ctx,'/api/paper',{action:'executePlan',account:'pool',planId:frozen.id});
        if(current(key))await onExecuted?.();
        return response;
      });
    },'primary',{disabled:!good||ctx.state?.paper?.mirror===true});
    const queue=action('创建当日模拟条件单',()=>{
      if(!current(key))return ctx.notify('已切换标的，请核对当前计划','info');
      // Keep the same identifier across transport failures and confirmation
      // retries. A lost reply must not create a second durable intent.
      if(!queueRequestId){
        if(!globalThis.crypto?.randomUUID)return ctx.notify('当前连接无法生成安全请求编号，请使用 HTTPS 后重试','error');
        queueRequestId=globalThis.crypto.randomUUID();
      }
      review(ctx,host,'创建 '+(selection.row?.name||selection.code)+' 的当日模拟条件单',
        `${selection.day} · ${selection.code} · 冻结买入区间 ${plan.buyLow}–${plan.buyHigh} 元，仓位上限 ${fmt(plan.positionPct)}%。确认后由主实例后台等待条件，关闭页面也继续核验；午休暂停，14:57未成交意图到期，可撤销。条件单不冻结资金，不保证成交。计划止损和目标仅作预警，实际退出仍遵守原账户规则及T+1。`,async()=>{
        if(!current(key))throw Error('页面或所选标的已变化，请重新核对');
        if(!frozen){
          const saved=await mutation(ctx,'/api/paper',{action:'preparePlan',account:'pool',code:selection.code,day:selection.day,decisionId:selection.decisionId});
          frozen=saved.plan;
        }
        if(!current(key)||!frozen?.id)throw Error('冻结计划已保留，本次尚未创建条件单；请核对当前标的');
        const response=await mutation(ctx,'/api/paper',{action:'queuePlan',account:'pool',planId:frozen.id,requestId:queueRequestId});
        if(current(key)){queue.disabled=true;queue.textContent='当日条件单已创建';await onExecuted?.();}
        return response;
      });
    },'secondary',{disabled:!good||ctx.state?.paper?.mirror===true,'data-create-conditional':true});
    box.replaceChildren(el('h2',{},'条件计划预填 · 待确认'),fields,
      notice('计划止损用于事后核对；实际自动退出仍按原账户 ATR / 移动止损。'),
      ...(!good?[notice('计划条件不完整，请回到作战台等待完整信号。')]:[]),
      el('div',{class:'fy-toolbar'},submit,queue,action('返回今日作战台',back)));
  }
  ctx.onDecisionSelection?.(paint);paint();return box;
}
function conditionalOrdersRegion(ctx,host,onReload){
 const labels={pending:'等待条件',executed:'已按原门禁模拟成交',cancelled:'已撤销',expired:'已到期',unauthorized:'原授权已失效'};
 const alertLabels={pending:'已记录，待投递',delegated:'已交由计划观察统一处理',queued:'已进入原私密通道队列',sent:'私密通道接口已确认接收',unconfigured:'私密通道未配置',failed:'投递失败',unknown:'投递结果未知'};
 return asyncRegion(ctx,()=>request(ctx,'/api/paper/conditional-orders'),(data,reload)=>{
  onReload?.(reload);
  const engine=data.engine||{},orders=arr(data.orders),head=panel('后台模拟条件单',
   data.replica?'副本只读，创建、撤销与执行由原主实例处理':engine.enabled?'主实例后台独立核验；关闭页面不会停止条件等待':'处理中心已暂停，已保存意图保留');
  head.dataset.conditionalOrders='true';
  const channel=channelStatusFor(ctx,'private',channelFlag(engine.privateChannel));
  head.append(notice('私密飞书 · '+channel.label+'；'+channel.reason+'；条件意图不冻结资金。'),
   ...((data.notificationOwner||engine.notificationOwner)==='plan-observer'?[notice('预警由计划观察统一处理；实际投递回执见原私密推送流水。')]:[]),
   el('div',{class:'fy-toolbar'},action('刷新条件单',reload)));
  if(!orders.length){head.append(empty('暂无后台条件单','从今日作战台选择完整计划后，可创建当日模拟条件单。'));return head;}
  for(const order of orders){
   const card=el('article',{class:'fy-item','data-conditional-id':order.id,'data-conditional-status':order.status},
    el('header',{class:'fy-item-head'},el('strong',{},(order.name||order.code)+' '+order.code),el('span',{class:'fy-tag'},labels[order.status]||'状态未识别')),
    el('p',{},order.lastReason||'尚无后台核验回执'),
    el('small',{},order.day+' · 创建 '+date(order.createdAt)+' · 当日意图到期 '+date(order.expiresAt)),
    order.monitoringActive?notice('原持仓仍在跟踪计划止损与目标；实际退出采用原账户规则。'):null,
    order.fill?notice('原成交引用 '+text(order.fill.eventId)+' · '+yuan(order.fill.price)+' × '+fmt(order.fill.shares,0)+' 股'):null);
   if(order.canCancel===true&&!data.replica)card.append(action('撤销此条件单',()=>review(ctx,host,'撤销 '+(order.name||order.code)+' 的条件单',
    '停止这一笔尚未成交的条件意图。已发生的模拟成交及账本保持。',async()=>{
      const latest=await request(ctx,'/api/paper/conditional-orders'),live=arr(latest.orders).find(item=>item.id===order.id);
      if(!live||live.canCancel!==true||latest.replica){await reload();throw Error('条件单状态已变化，请查看最新结果；未强行撤销已成交记录');}
      const result=await mutation(ctx,'/api/paper',{action:'cancelConditionalOrder',account:'pool',orderId:order.id,expectedRevision:latest.revision});
      await reload();return {...result,msg:'该条件意图已撤销，原账户与流水保留'};
    }),'secondary',{'data-cancel-conditional':order.id}));
   if(arr(order.alerts).length)card.append(el('details',{class:'fy-details'},el('summary',{},'计划预警与私密通道回执'),
    table([['触发',a=>a.kind==='stop'?'计划止损':a.kind==='target'?'计划目标':'计划观察'],['日期',a=>a.day],
     ['投递状态',a=>alertLabels[a.status]||'投递结果未知'],['记录时点',a=>date(a.recordedAt)]],arr(order.alerts))));
   if(arr(order.observations).length)card.append(el('details',{class:'fy-details'},el('summary',{},'原始触发依据'),
    table([['日期',o=>o.day],['条件',o=>({entry:'买入区间',stop:'计划止损',target:'计划目标'})[o.kind]||'观察'],
     ['原始价',o=>yuan(o.price)],['来源',o=>o.source],['源端时点',o=>date(o.quoteAt)],['执行依据',o=>o.reason]],arr(order.observations).slice(-20))));
   head.append(card);
  }
  return head;
 });
}
function executionScorePanel(score,error,ctx,observer,title='当前证据核对 · 尚未归档',showDay=true){
  if(!score)return panel(title,'与原模拟账户收益同时核对',notice(error||'执行证据尚未返回，保留未知。'));
  return panel(title+(showDay?' · '+score.day:''),showDay?score.note:'',
    !showDay&&score.note?notice(score.note):null,
    el('div',{class:'fy-metrics'},metric('执行评分',score.score==null?score.status:score.score+' 分'),
      metric('已核验项目',score.assessed),metric('证据待补齐',score.unknown)),
    score.closed===false?notice('收盘后生成评分，盘中结果不作为当日最终成绩。'):null,
    observer?notice('计划条件记录 '+(Number.isSafeInteger(observer.recordCount)&&observer.recordCount>=0?observer.recordCount+' 条':'数量未知')+' · 私密飞书 '+
      channelStatusFor(ctx,'private',channelFlag(observer.privateChannel)).label+
      '，原提醒额度继续生效。按原始报价采样；断线缺口和无法核对的可成交窗口保留未知。'):null,
    arr(observer?.history?.coverage?.excludedSymbols).length?notice('历史日线来源仅覆盖沪深；以下标的尚未覆盖：'+observer.history.coverage.excludedSymbols.join('、')):null,
    observer?.lastError?notice(observer.lastError):null,
    arr(observer?.alerts).length?el('details',{class:'fy-advanced'},el('summary',{},'计划触发与原始时点'),
      table([['标的',r=>(r.name||r.code)+' '+r.code],['条件',r=>({entry:'买入区间',stop:'止损位',target:'目标价'})[r.kind]||r.kind],
        ['报价',r=>yuan(r.price)],['原始时点',r=>date(r.quoteAt)],['来源',r=>text(r.source)],['依据',r=>text(r.reason)]],arr(observer.alerts))):null,
    arr(score.rows).length?table([['标的',r=>action((r.name||r.code)+' '+r.code,()=>ctx.selectStock(r.code,{code:r.code,name:r.name,tradeDate:score.day}),'text')],
      ['核验项',r=>r.fact.rule],['结论',r=>r.fact.status],['依据',r=>r.fact.evidence]],arr(score.rows).flatMap(r=>arr(r.facts).map(fact=>({...r,fact})))):
      notice('该日期没有可核对的事前冻结计划，不能据此生成满分。'));
}
function executionEvidencePanel(payload,ctx,selectedDay,archiveOnly=false){
  if(!editor(ctx))return privateView();
  const day=selectedDay??paperEvidenceDay(ctx),aligned=executionDay(payload?.day)===day;
  const data=aligned?payload||{}:{error:payload?.error||payload?.note||'执行回执与所选日期尚未对应'};
  const saved=readExecutionReport(data.dailyReport,{day,role:ctx.role});
  const versions=readExecutionReportHistory(data.reportHistory,{day,role:ctx.role});
  const currentChecklist=data.checklist||saved.checklist||saved.report?.checklist;
  const checklist=readExecutionChecklist(currentChecklist,{day,role:ctx.role,persisted:!data.checklist});
  const box=panel('持久执行日报 · '+(day||'日期待核验'),'收盘证据与原模拟账户收益一起核对');
  box.dataset.executionEvidence='true';box.dataset.day=day||'';box.dataset.reportStatus=saved.status;
  if(saved.report){
    box.dataset.reportVersion=String(saved.reportVersion);box.dataset.reportHash=saved.reportHash;
    box.append(notice('已保存日报 v'+saved.reportVersion+' · 生成于 '+date(saved.recordedAt)),
      executionScorePanel(saved.report.score,null,ctx,null,'执行评分',false),notice(saved.reason));
    const discipline=projectDiscipline(saved);
    box.append(el('details',{class:'fy-advanced','data-discipline-review':true},el('summary',{},'个人执行纪律复盘'),
      notice(discipline.reason),...discipline.rows.map(row=>el('article',{class:'fy-item'},el('strong',{},row.code+' · '+row.rule+' · '+row.classification),
        el('p',{},'原计划 '+row.planId+' / '+row.planVersion+' · 日报 v'+row.reportVersion),
        el('p',{},row.evidence),el('p',{},'原证据引用：'+(row.refs.join('、')||'未提供具体引用；保留原日报指纹')+' · '+row.reportHash),
        row.nextCheck?el('p',{},'下次核对：'+row.nextCheck):null,el('p',{},'后续落实：'+row.followup)))));
    const labels={ledger:'原持久账本',plans:'事前冻结计划',observations:'原始报价观察',conditionalOrders:'原条件意图'};
    box.append(el('details',{class:'fy-advanced',id:'fy-execution-report-sources-'+day},el('summary',{},'日报版本与数据来源'),
      el('dl',{class:'fy-facts'},el('div',{},el('dt',{},'日报核验指纹'),el('dd',{},saved.reportHash)),
       el('div',{},el('dt',{},'原始计算时点'),el('dd',{},date(saved.report.calculatedAt)))),
      ...Object.entries(saved.report.sources||{}).map(([key,source])=>el('p',{},(labels[key]||key)+' · '+text(source.source)+
        (Number.isSafeInteger(source.revision)?' · 版本 '+source.revision:'')+(Number.isSafeInteger(source.count)?' · '+source.count+' 条':'')+
        (source.receivedAt?' · 读取 '+date(source.receivedAt):''))),
      versions.status==='observed'?notice('该日已保存 '+versions.total+' 个版本；迟到或新增证据以新版本记录，既有版本保留。'):notice(versions.reason),
      versions.versions.length?table([['版本',row=>'v'+row.reportVersion],['保存时点',row=>date(row.recordedAt)],
       ['证据状态',row=>text(row.status)],['执行评分',row=>row.score==null?'证据未齐':fmt(row.score,1)+' 分']],versions.versions):null));
  }else box.append(notice(data.error||saved.reason),notice('尚未取得所选日期的持久日报版本；当前读取结果不代表已归档。'));
  const runtime=data.reportRuntime;
  if(runtime){
    const status={'waiting-close':'等待收盘后核对','disabled-or-replica':'需在已启用的原主实例生成','missing-session':'市场时钟待核对',
      'missing-calendar':'交易日历待核对',backoff:'等待下一轮证据核对',reading:'正在读取原始证据',saved:'已保存新的日报版本',
      unchanged:'证据未变化，沿用已存版本','evidence-unavailable':'原始证据未齐','daily-limit':'本轮核对次数已达原上限',
      'target-daily-limit':'该日核对次数已达原上限'}[runtime.status]||'后台状态尚未明确';
    box.append(notice('日报后台 · '+status+(runtime.lastResult?.day?' · 最近处理 '+runtime.lastResult.day:'')));
    if(runtime.lastError)box.append(notice(runtime.lastError));
  }
  const states=el('section',{'data-execution-checklist':true,'data-day':day||''},el('h3',{},'计划执行状态'),
    notice(checklist.reason),checklist.generatedAt?el('small',{},'后台核对 '+date(checklist.generatedAt)):null);
  for(const item of checklist.items)states.append(el('article',{class:'fy-item','data-execution-code':item.code,'data-execution-state':item.state,'data-day':item.day},
    el('strong',{},item.name+' '+item.code+' · '+item.label),el('p',{},item.reason),
    item.entry?el('p',{},'原账本成交 · '+date(item.entry.executionAt)+' · '+yuan(item.entry.price)+' × '+fmt(item.entry.quantity,0)+' 股'):null,
    item.intent?el('p',{},'条件意图 · '+({pending:'等待条件',executed:'已有成交引用',cancelled:'已撤销',expired:'已到期',unauthorized:'授权已失效'}[item.intent.status]||'未知')+
      ' · '+(item.intent.reason||'尚无新的核验说明')):null,
    ...item.risk.map(r=>el('p',{},(r.kind==='stop'?'计划止损':'计划目标')+' · '+yuan(r.price)+' · '+text(r.source)+' · '+date(r.quoteAt)+' · '+text(r.reason))),
    item.review?el('p',{},'对应持久日报 v'+item.review.reportVersion+' · '+date(item.review.recordedAt)):null,
    item.missing.length?el('ul',{},item.missing.map(reason=>el('li',{},reason))):null));
  box.append(states);
  if(archiveOnly)return box;
  const preview=executionDay(data.paper?.pool?.day)===day?data.paper.pool:null;
  box.append(el('details',{class:'fy-advanced',id:'fy-execution-current-'+day},el('summary',{},'查看当前核对结果与观察记录'),
    executionScorePanel(preview,data.error||'当前证据核对尚未返回',ctx,data.observer)));
  return box;
}
// Isolated pool-account review. A historical lookup replaces only its
// evidence, never the account valuation or the selected decision plan.
function paperEvidencePicker(ctx,initial,accountId,account){
  const day=input('execution-day',paperEvidenceDay(ctx),'date',{'data-paper-evidence-day':true});
  function render(data,selected,archive){
    if(archive)return executionEvidencePanel(data,ctx,selected,true);
    const e=paperDayEvidence(data,account,accountId,selected);
    if(!e)return notice(data?.error||data?.note||'账户版本、原交易日或明细未核平，请刷新账户后重查。');
    const r=e.rejected;
    const detail=el('details',{class:'fy-advanced'},el('summary',{},'查看原交易日明细 · 各类最多显示前 100 条'),
      el('h3',{},'委托'),table([['原交易日',x=>x.tradeDate],['委托',x=>text(x.orderId)],['证券',x=>text(x.symbol)],
        ['委托限价',x=>yuan(x.limitPrice)],['当前状态',x=>text(x.status)]],e.orderRows),
      el('h3',{},'成交'),table([['原交易日',x=>x.tradeDate],['委托',x=>text(x.orderId)],['成交编号',x=>text(x.eventId)],
        ['证券',x=>text(x.symbol)],['成交价',x=>yuan(x.price)],['股数',x=>fmt(x.quantity,0)]],e.fillRows),
      el('h3',{},'拒绝记录'),r?table([['原交易日',x=>x.tradeDate],['序号',x=>x.sequence],['证券',x=>text(x.symbol)],
        ['委托',x=>text(x.orderId)],['原因',x=>x.reasonCodes.join(' · ')]],r.rows):notice(e.rejectionError));
    return el('div',{'data-paper-receipt':accountId,'data-day':selected},
      notice(accountScopeLabel(accountId)+' · '+selected+' · 版本 '+e.revision+' · 原账本委托 '+e.orders+' · 成交 '+e.fills+
        ' · 拒绝 '+(r?r.count:'待核验')),
      r?.undated?notice('另有 '+r.undated+' 条拒绝记录缺原交易日，未分配到当天。'):null,
      e.legacyOpening?notice('期初导入的 '+e.legacyOpening+' 条历史流水单列，不推断原始委托。'):null,detail,
      el('a',{class:'btn ghost sm',href:'/nova/index.html#/assets/authority?focus=orders-'+accountId},'核对完整委托和拒单审计'),
      accountId==='pool'?executionEvidencePanel(data,ctx,selected,false):
        executionScorePanel(data.paper.pre,null,ctx,null,'机会预选账户执行核对'));
  }
  const output=el('div',{'aria-live':'polite'},render(initial,paperEvidenceDay(ctx),false));
  let revision=0;
  const buttons=[...(accountId==='pool'?[action('读取归档日报',()=>load(true))]:[]),action('核对该日执行',()=>load(false))];
  const busy=value=>buttons.forEach(b=>{b.disabled=value;});
  day.addEventListener('input',()=>{
    revision++;busy(false);
    output.replaceChildren(notice('已清除上次结果，请按选定交易日重新核对。'));
  });
  async function load(archive){
    const key=++revision,selected=executionDay(day.value);
    if(!selected||!editor(ctx)||ctx.signal?.aborted){
      output.replaceChildren(notice('请用编辑身份选择有效交易日。'));return;
    }
    const active=()=>key===revision&&output.isConnected&&!ctx.signal?.aborted&&editor(ctx)&&day.value===selected;
    busy(true);output.replaceChildren(notice('正在核对 '+selected+' 的原始记录…'));
    try{
      const path=archive?'/api/paper/execution-report':'/api/paper/execution-score';
      const response=await request(ctx,path+'?'+new URLSearchParams({date:selected}));
      if(!active())return;
      if(response.replica)throw Error('副本不能核对原主实例执行记录。');
      if(response.ok!==true||response.day!==selected||response.dailyReport?.day!==selected||
         (!archive&&response.paper?.[accountId]?.day!==selected))
        throw Error('执行记录与所选交易日不一致，请重新核对。');
      output.replaceChildren(render(response,selected,archive));
    }catch(error){if(active())output.replaceChildren(notice(error.message||'读取失败，请重试。'));}
    finally{if(active())busy(false);}
  }
  return el('div',{class:'fy-stack'},field('模拟执行交易日',day,accountScopeLabel(accountId)+' · 账面资产仍为当前快照。'),
    el('div',{class:'fy-toolbar'},...buttons),output);
}
function markSignalAccount(node,key,kind='paper') {
  node.classList.add('fy-signal-account-panel');node.setAttribute('data-signal-account-scope',key);node.setAttribute('data-signal-account-kind',kind);
  node.prepend(el('p',{class:'fy-signal-account-scope'},accountScopeLabel(key,kind)+' · 独立记录，不是实盘账户'));
  return node;
}
function paperCashDetail(account,key,name){
  const funding=account.cashEvidence;
  if(funding?.status!=='reconciled')return notice(funding?.reason||'缺少原始委托账本，无法核对可用资金。');
  return el('details',{class:'fy-advanced','data-cash-proof':key},
    el('summary',{},'核对可用资金'),
    notice('可用资金 = 账面现金 − 待买冻结。冻结金额包含未完成买单的剩余委托金额及相应费用。条件意图不冻结资金。'),
    el('p',{},name+' · 账本版本 '+funding.revision+' · 核对时间 '+date(funding.checkedAt)),
    el('p',{style:'overflow-wrap:anywhere'},'原账本指纹 '+funding.fingerprint));
}
function paperTrackingControl(ctx,host,key,account,reload){
  if(typeof account.enabled!=='boolean')return notice('自动跟踪状态未知，重新读取后操作。');
  const label=account.enabled?'暂停策略跟踪':'恢复策略跟踪';
  const title=accountScopeLabel(key)+' · '+label;
  const description=account.enabled?'暂停后，该模拟账户停止自动跟踪。':'恢复后仍须通过策略、交易和风控门禁。';
  return action(label,()=>{
    if(ctx.readOnlyPreview){
      const link=el('a',{href:'/nova/index.html#/assets/paper?focus='+key,referrerpolicy:'no-referrer',class:'btn ghost sm'},
        '前往编辑工作区核对模拟盘 '+(key==='pool'?'A':'B'));
      return review(ctx,host,title,'只读预览未修改账户。进入编辑工作区后请核对当前状态并重新确认。',null,link);
    }
    const replica=account.audit?.replica===true||ctx.auth?.pushRole==='replica';
    const revision=account.trackingRevision,fp=account.trackingFingerprint;
    if(account.accountId!==key||(!replica&&(!Number.isSafeInteger(revision)||revision<1||typeof fp!=='string'||!/^[a-f0-9]{64}$/.test(fp))))
      return ctx.notify('缺少匹配的模拟账本版本，请刷新账户后重试。','error');
    const body={account:key,action:'toggle',expectedEnabled:account.enabled};
    if(!replica)Object.assign(body,{expectedRevision:revision,expectedFingerprint:fp});
    let sent=false;
    return review(ctx,host,title,description+(replica?'当前为副本，主实例的结果须另行核实。':' 当前账本版本 '+revision+'。'),async()=>{
      if(sent||ctx.signal?.aborted)throw Error('请刷新账户并重新确认，未重复提交。');
      sent=true;
      let ack;
      try{ack=await request(ctx,'/api/paper',{method:'POST',body});}
      catch(error){
        if(!ctx.signal?.aborted)await reload();
        throw Error((error.message||'提交回执不可用')+'。请先核对账户最新状态，勿重复提交。');
      }
      const read=ctx.signal?.aborted?null:await reload();
      if(!paperTrackingConfirmed(account,ack,read,key))
        throw Error(replica?'副本回执不能确认主实例的跟踪状态，请核对主实例。':'未读回同一账户的本次版本，请刷新核对，勿重复提交。');
      return {msg:accountScopeLabel(key)+(ack.enabled?'已恢复跟踪':'已暂停跟踪')+' · 已核对账本版本 '+ack.revision};
    });
  },'primary');
}
function paperMaintenance(ctx,host,key,account,reload,focusMaintenance){
  const scope=accountScopeLabel(key);
  const initial=input('amount',account.initial??'','number',{min:10000,max:1e9,step:1,required:true});
  const maintenanceFocus='#/assets/paper?focus=maintenance-'+key;
  const replica=account.audit?.replica===true||ctx.auth?.pushRole==='replica';
  const primaryOnly=replica?{disabled:true}:{};
  if(focusMaintenance){
    requestAnimationFrame(()=>{
      if(!ctx.signal?.aborted&&initial.isConnected){
        initial.closest('details').open=true;
        initial.scrollIntoView({block:'center'});initial.focus({preventScroll:true});
      }
    });
  }
  const preview=(kind,title,description,amount)=>{
    if(amount!==undefined&&(!Number.isSafeInteger(amount)||amount<10000||amount>1e9))
      throw Error('本金需为1万至10亿之间的整数元');
    const binding=scope+' · '+description;
    if(ctx.readOnlyPreview){
      const handoff=el('a',{href:'/nova/index.html'+maintenanceFocus,referrerpolicy:'no-referrer',class:'btn ghost sm'},'前往编辑工作区核对'+scope);
      return review(ctx,host,title,binding+' 进入编辑工作区后重新输入和确认。',null,handoff);
    }
    let sent=false;
    return review(ctx,host,title,binding,async()=>{
      if(sent||ctx.signal?.aborted)throw Error('请重新读取账户并确认，避免重复提交。');
      if(amount!==undefined&&Number(initial.value)!==amount)throw Error('本金已修改，请重新预览。');
      const before=(await request(ctx,'/api/paper')).paper?.[key];
      if(before?.accountId!==key||before.initial!==account.initial||before.enabled!==account.enabled||
         before.trackingRevision!==account.trackingRevision||before.trackingFingerprint!==account.trackingFingerprint)
        throw Error('模拟账户已变化，请刷新账户后重新确认。');
      if(!Number.isSafeInteger(before.trackingRevision)||before.trackingRevision<1||
         !/^[a-f0-9]{64}$/.test(before.trackingFingerprint||'')||typeof before.enabled!=='boolean')
        throw Error('无法核对原模拟账本版本，请在主实例重新读取。');
      sent=true;
      const body={account:key,action:kind,expectedRevision:before.trackingRevision,
        expectedFingerprint:before.trackingFingerprint,expectedEnabled:before.enabled,
        ...(amount===undefined?{}:{amount})};
      let receipt;
      try{receipt=await request(ctx,'/api/paper',{method:'POST',body});}
      catch(error){
        // Any maintenance action may already have committed before transport failed.
        if(!ctx.signal?.aborted)await reload();
        // Account readback remounts the tab and removes its review dialog.
        return {tone:'error',msg:scope+' · '+(error.message||'未取得维护回执')+'。请核对最新账本，勿重复提交。'};
      }
      const latest=ctx.signal?.aborted?null:await reload();
      if(!paperMaintenanceMatches(kind,key,amount,before,receipt,latest?.paper?.[key]))
        return {tone:'error',msg:scope+' · 未能确认同一账户的最新账务，请重新读取核对，避免重复提交。'};
      return {msg:receipt.msg+' · '+scope+'已回读核对'};
    });
  };
  const amountPreview=(kind,title,description)=>{
    const value=Number(initial.value);
    return preview(kind,title,description(value),value);
  };
  const maintain=form('账户维护','调整本金或修复记录前，请核对将影响的账户。',[field('新本金（元）',initial)],'预览本金调整',async()=>{
    amountPreview('setInitialKeep','调整模拟账户本金',amount=>'本金改为 '+yuan(amount)+'，保留现金、持仓与流水。');
    return {note:'请核对账户和本金。'};
  });
  maintain.append(el('div',{class:'fy-toolbar'},
    action('重新开始账户',()=>preview('reset','重置模拟账户','清空持仓与交易记录，现金回到 '+yuan(account.initial)+'，保留当前跟踪开关。'),'danger'),
    action('改本金并清空记录',()=>{
      if(!initial.reportValidity())return;
      amountPreview('setInitial','改本金并重新开始',amount=>'本金改为 '+yuan(amount)+'，同时清空本账户持仓与交易记录。');
    },'danger'),
    action('核对并修复仓位',()=>preview('repairPositions','按完整流水修复仓位','以本账户完整流水修复持仓。'),'secondary',primaryOnly),
    action('归档多余流水',()=>preview('archivePhantomTrades','归档未匹配的流水','以本账户仓位为依据，将未匹配的流水移入归档。'),'secondary',primaryOnly)));
  if(replica)maintain.append(notice('副本不能修复仓位或归档流水，请在主实例核对。'));
  return maintain;
}
function paper(ctx,ledger=false) {
  if(!editor(ctx))return privateView();const host=el('div',{class:'fy-stack'});
  if(!ledger)host.append(createDisciplineWorkbench(ctx,{symbol:ctx.decisionSelection?.code||'',memory:ctx.viewMemory}));
  let focused=false,maintenanceFocused=false;
  let reloadAccounts=null,reloadConditions=null,scoreCache=null,scoreAt=0,scoreDay='',selectedBook=ctx.readOnlyPreview?'pool':'both';
  const focusBook=globalThis.location?.hash?.match(/^#\/assets\/paper\?focus=(pool|pre)$/);
  if(!ledger&&!ctx.readOnlyPreview&&focusBook)selectedBook=focusBook[1];
  if(!ledger)host.append(paperPlanDraft(ctx,host,async()=>{scoreCache=null;scoreAt=0;await reloadAccounts?.();await reloadConditions?.();ctx.refresh?.();}));
  if(!ledger)host.append(conditionalOrdersRegion(ctx,host,reload=>{reloadConditions=reload;}));
  const load=async()=>{
    const data=await request(ctx,ledger?'/api/paper/ledger':'/api/paper');
    if(ledger)return data;
    const day=paperEvidenceDay(ctx);
    if(!day)return {...data,executionScore:{error:'模拟计划日期无效，未借用其他交易日的日报'}};
    if(!scoreCache||scoreDay!==day||Date.now()-scoreAt>30000||
       (!scoreCache.error&&!scoreCache.replica&&['pool','pre'].some(key=>scoreCache.paper?.[key]?.fingerprint!==data.paper?.[key]?.trackingFingerprint))){
      try{
        const response=await request(ctx,'/api/paper/execution-score?'+new URLSearchParams({date:day}));
        if(executionDay(response.day)!==day&&!response.replica)throw Error('执行评分回执日期与本次请求不一致');
        scoreCache=response;
      }
      catch(error){scoreCache={day,error:error.message};}
      scoreAt=Date.now();scoreDay=day;
    }
    return {...data,executionScore:scoreCache};
  };
  host.append(asyncRegion(ctx,load,(data,reload)=>{
    const firstProjection=reloadAccounts===null;
    reloadAccounts=reload;
    const opened=new Set([...host.querySelectorAll('[data-execution-evidence] details[open][id], details[data-paper-maintenance][open][id]')].map(node=>node.id));
    const records=data?.paper||{};if(records.hidden===true)return privateView();
    const accountPanel=key=>{
      const account=records[key];if(!account||typeof account!=='object'||Array.isArray(account))return panel(key==='pool'?'策略跟踪账户':'机会预选账户','',empty('账户数据尚未返回'));
      if(account.accountId!=null&&account.accountId!==key)return empty('模拟账户身份不一致，请重新读取');
      if(ledger)return renderLedgerAccount(account,key,ctx);
      const funding=account.cashEvidence;
      if(funding?.status==='reconciled'&&funding.accountId!==key)return empty('可用资金与当前模拟账户不一致，请重新读取');
      const card=markSignalAccount(panel(account.name||(key==='pool'?'策略跟踪账户':'机会预选账户'),account.enabled===false?'自动跟踪已暂停':account.enabled===true?'保留策略、T+1与报价门禁':'自动跟踪状态待核验'),key);
      const quote=account.pxBasis;card.append(el('div',{class:'fy-metrics'},metric('账面参考权益',yuan(account.equity)),metric('账面现金',yuan(account.cash)),metric('可用资金',yuan(account.availableCash)),metric('参考累计盈亏',yuan(account.totalPnl),pct(account.totalPct)),metric('初始资金',yuan(account.initial))));
      if(ctx.readOnlyPreview){
        card.append(el('div',{class:'fy-metrics'},metric('持仓市值',yuan(account.marketValue)),
          metric('已实现盈亏',yuan(account.realized)),metric('待买冻结',yuan(account.reservedCash))));
        card.append(paperCashDetail(account,key,account.name));
      }
      card.append(notice('报价缺失时以上估值可能沿用历史时点；风险中心分别展示核验时点权益、已结算与持仓浮盈亏。'),action('查看权益与风险证据',()=>ctx.navigate('assets','risk')));
      if(quote)card.append(notice(quote.note||quote.label||'账户估值沿用原始行情快照'));
      const tracking=paperTrackingControl(ctx,host,key,account,reload);
      card.append(el('div',{class:'fy-toolbar'},tracking,action('刷新账户',()=>{scoreCache=null;scoreAt=0;return reload();})));
      if(!ctx.readOnlyPreview&&!focused&&globalThis.location?.hash==='#/assets/paper?focus='+key)
        requestAnimationFrame(()=>{
          if(!focused&&!ctx.signal?.aborted&&tracking.isConnected){
            focused=true;tracking.scrollIntoView({block:'center'});tracking.focus({preventScroll:true});
          }
        });
      const curve=arr(account.realizedSeries).map(x=>({at:Date.parse(x.day+'T00:00:00+08:00'),value:x.value,day:x.day}));
      card.append(el('section',{class:'fy-signal-settled-curve'},el('h3',{},'已实现收益曲线 · 非账户权益'),el('small',{},'仅本模拟账户按成交日累计，单位为元，未计持仓浮盈；不用于计算账户净值或连续回撤。'),
        curve.length?priceLine(curve,'模拟账户已实现收益曲线',{timeLabel:p=>p.day}):empty('暂无可核实的成交流水'),action('查看原权益与分段回撤',()=>ctx.navigate('assets','risk'),'quiet')));
      {
        const evidence=paperEvidencePicker(ctx,data.executionScore,key,account);
        for(const details of evidence.querySelectorAll('details[id]'))if(opened.has(details.id))details.open=true;
        card.append(evidence);
      }
      const positions=accountRows(account.positions),trades=accountRows(account.trades);
      card.append(el('h3',{},'当前仓位'),el('p',{class:'fy-signal-collection-receipt'},accountCollectionReadout(positions).label),positions===null?empty('模拟持仓待核验','缺少有效持仓集合，不代表空仓。'):table([['资产',row=>action(text(row.name||row.code),()=>ctx.selectStock(row.code,row),'text')],['股数',row=>fmt(row.shares,0)],['买入价',row=>yuan(row.buyPrice)],['估值价',row=>yuan(row.lastPrice)],['盈亏',row=>el('span',{class:accountValueDirection(row.pnl)},yuan(row.pnl))],['交易日',row=>fmt(row.days,0)],['报价状态',row=>text(row.valuationQuote?.status||row.valuationQuote?.note||'原始时点待核验') ]],positions));
      card.append(el('h3',{},'最近成交 · '+text(trades===null?null:account.tradesShown??trades.length)+' / '+text(account.tradesTotal)),el('p',{class:'fy-signal-collection-receipt'},accountCollectionReadout(trades).label+'；模拟成交流水'),trades===null?empty('模拟成交记录待核验','缺少有效成交集合，不代表零成交。'):table([['成交时间',row=>date(row.t||row.ts||row.time||row.tradeDate||row.date)],['报价时点',row=>date(row.quoteAt||row.fillEvidence?.quoteAt)],['方向',row=>text(row.side||row.action||row.type)],['资产',row=>action(text(row.name||row.code),()=>ctx.selectStock(row.code,row),'text')],['成交价',row=>yuan(row.price)],['股数',row=>fmt(row.shares,0)],['依据',row=>text(row.reason||row.note||row.source) ]],trades));
      const audit=account.audit||{};card.append(notice(audit.replica===true?'当前是副本视图，账户以主实例为准。':audit.incomplete===true?'对账证据不完整，保留未知。':audit.ok===true?'账户与流水核对通过':audit.note||'账户对账状态待核验'));
      const focusMaintenance=!maintenanceFocused&&!ctx.readOnlyPreview&&globalThis.location?.hash==='#/assets/paper?focus=maintenance-'+key;
      if(focusMaintenance)maintenanceFocused=true;
      const maintain=paperMaintenance(ctx,host,key,account,reload,focusMaintenance);
      const maintenanceId='fy-paper-maintenance-'+key;
      const maintenance=el('details',{class:'fy-advanced',id:maintenanceId,'data-paper-maintenance':key},el('summary',{},'维护与校验'),maintain);
      maintenance.open=opened.has(maintenanceId);card.append(maintenance);return card;
    };
    // Switch only the scoped account projection. Separate plan and research
    // panels cannot certify a fill in either simulation account.
    const tabs=el('div',{class:ctx.readOnlyPreview?'tabs':'fy-toolbar',role:'group','aria-label':'模拟盘账户切换'});
    const current=el('div',{class:'fy-stack','aria-live':'polite'});
    function activate(key,initial=false){
      if(ctx.signal?.aborted)return;
      // A slow account/score read may finish after the user has opened
      // a conditional-order review. A tab switch or subsequent reload still cancels it.
      if(!initial)host.querySelector('[data-operation-review]')?.remove();
      selectedBook=key;
      current.replaceChildren();
      for(const btn of tabs.querySelectorAll('button')){
        const active=btn.dataset.book===key;
        btn.classList.toggle(ctx.readOnlyPreview?'on':'active',active);btn.setAttribute('aria-pressed',String(active));
      }
      current.append(...(key==='both'?['pool','pre']:[key]).map(accountPanel));
    }
    const choices=[['pool','模拟盘 A'],['pre','模拟盘 B']];
    if(!ctx.readOnlyPreview)choices.push(['both','两账户并列']);
    for(const [key,label]of choices){
      tabs.append(action(label,()=>activate(key),'secondary',{'data-book':key,...(ctx.readOnlyPreview?{class:'chip'}:{})}));
    }
    activate(selectedBook,firstProjection);
    return el('div',{class:'fy-stack'},tabs,
      notice(ledger?'按所选模拟账户读取账务证据。':'仅切换下方模拟账户。条件计划与研究记录单独列示。缺少原委托编号和限价时，不能凭成交价反推委托价。'),current);
  },{protectPaperPreview:!ledger}));return host;
}
function renderLedgerAccount(account,key,ctx) {
  const {totals,positions,events,audit}=ledgerReadout(account);const metrics=el('div',{class:'fy-metrics'},metric('账面现金',yuan(totals.cash)),metric('可用现金',yuan(totals.availableCash)),metric('初始资金',yuan(totals.initialCash)),metric('已实现盈亏',yuan(totals.realizedPnl??totals.realized)),metric('对账状态',audit));
  if(totals.cashEvidence?.status==='reconciled'&&totals.cashEvidence.accountId!==key)return empty('可用资金与当前模拟账本不一致，请重新读取');
  const name=account.name||(key==='pool'?'策略跟踪账本':'机会预选账本');
  metrics.append(metric('待买冻结',yuan(totals.reservedCash)));
  const count=totals.audit?.settlementCount;
  if(Number.isSafeInteger(count)&&count>=0)metrics.append(metric('权益结算',count+' 条'));
  const link=editor(ctx)&&!ctx.readOnlyPreview&&account.accountId===key&&account.paperOnly===true&&
    account.brokerConnected===false&&account.authoritative===true?
    el('a',{href:'/nova/index.html#/assets/authority?focus=settlement-'+key,class:'btn ghost sm'},'核对'+name+'权益结算'):null;
  return markSignalAccount(panel(name,'账务投影来自账户权威，不创建第二本账。',metrics,
    paperCashDetail(totals,key,name),link,
    el('p',{class:'fy-signal-collection-receipt'},'持仓 · '+accountCollectionReadout(positions).label),positions===null?empty('账本持仓待核验','原持仓集合缺失或格式异常，不代表空仓。'):table([['资产',r=>action(text(r.name||r.code||r.symbol),()=>ctx.selectStock(r.code||r.symbol,{...r,code:r.code||r.symbol}),'text')],['持有股数',r=>fmt(r.shares??r.quantity,0)],['可售股数',r=>fmt(r.sellableShares??r.sellable,0)],['账面成本',r=>yuan(r.cost??r.basis)],['估值',r=>yuan(r.marketValue??r.market)]],positions),el('h3',{},'账务事件'),el('p',{class:'fy-signal-collection-receipt'},accountCollectionReadout(events).label),events===null?empty('账务事件待核验','原事件集合缺失或格式异常，不代表无成交。'):table([['事件时间',r=>date(r.t||r.at||r.ts||r.time||r.tradeDate)],['报价时点',r=>date(r.quoteAt)],['类型',r=>text(r.type||r.side)],['资产',r=>text(r.code||r.symbol)],['金额',r=>yuan(r.amount??r.value)],['说明',r=>text(r.reason||r.note)]],events)),key,'ledger');
}
function newsFeed(ctx,kind) {
  let displayed='',pending=false;
  const host=el('div',{class:'fy-stack'});const search=input('news-search','','search',{placeholder:'搜索标题、股票或板块','aria-label':'筛选资讯'});const feed=el('div',{class:'fy-news-feed'}),scope=el('p',{class:'fy-signal-collection-receipt',role:'status','aria-live':'polite'});
  const related=row=>arr(row.related?.indirect).filter(stock=>/^\d{6}$/.test(stock.code||'')&&stock.via);
  const recordKey=row=>JSON.stringify([row.id||row.eventId,row.url||row.sourceUrl,row.title||row.name||row.text,row.publishedAt||row.quoteAt||row.t||row.time,row.source,row.code]);
  const render=()=>{
   const q=search.value.trim().toLowerCase(),sourceRows=newsRows(ctx.state||{},kind),rows=sourceRows.filter(row=>[row.title,row.name,row.code,row.text,...arr(row.codes),...arr(row.sectors),...related(row).flatMap(stock=>[stock.code,stock.name,stock.via])].join(' ').toLowerCase().includes(q));
   const content=JSON.stringify([sourceRows.length,rows.map(row=>[recordKey(row),row.text,row.reason,row.direction||row.type,row.codes,row.sectors,
    related(row).map(stock=>[stock.code,stock.name,stock.via])])]);
   if(content===displayed){pending=false;return;}
   if(feed.contains(document.activeElement)){pending=true;scope.textContent='有新的资讯范围，保留当前阅读；离开记录后更新。';return;}
   const expanded=new Set([...feed.querySelectorAll('details[open][data-news-record]')].map(node=>node.dataset.newsRecord));
   displayed=content;pending=false;
   scope.textContent='当前展示 '+rows.length+' / '+sourceRows.length+' 条本机已读取资讯；不是全量新闻统计。';
   feed.replaceChildren(rows.length?el('div',{class:'fy-timeline'},rows.map(row=>{
    const title=row.title||row.name||row.text||'信号记录',url=row.url||row.sourceUrl;
    const direct=new Set([...arr(row.codes),row.code].filter(code=>/^\d{6}$/.test(code||'')));
    const indirect=related(row).filter(stock=>!direct.has(stock.code));
    const rawDirection=row.direction||row.type;
    const label=({good:'利好线索',bad:'利空线索',neutral:'中性资讯','risk-clue':'风险线索','strength-clue':'利好线索'})[rawDirection]||rawDirection||'资讯';
    return el('article',{class:'fy-news-item fy-signal-news-item'},el('div',{class:'fy-item-head'},el('time',{},date(row.publishedAt||row.quoteAt||row.t||row.time)),el('span',{class:'fy-tag'},label)),el('h3',{},url?link(url,title):title),row.text&&row.text!==title&&el('p',{},row.text),row.reason&&el('p',{class:'fy-muted'},row.reason),
      direct.size>0&&el('div',{class:'fy-tagline'},el('small',{},kind==='signals'?'信号个股':'直接关联'),[...direct].map(code=>action(code,()=>ctx.selectStock(code),'text'))),
      arr(row.sectors).length>0&&el('div',{class:'fy-tagline'},arr(row.sectors).map(sector=>el('span',{class:'fy-tag'},sector))),
      indirect.length>0&&el('details',{class:'fy-details','data-news-record':recordKey(row),open:expanded.has(recordKey(row))},el('summary',{},'板块间接关联（'+indirect.length+' 只）'),el('div',{class:'fy-tagline'},indirect.map(stock=>action((stock.name||stock.code)+' · '+stock.via,()=>ctx.selectStock(stock.code),'text')))),
      el('small',{class:'fy-signal-news-source'},'原来源 '+(row.source||'待核验')+' · 线索不等于买卖依据'));})):empty('当前没有匹配的资讯','休市期间资讯仍独立更新；行情快照与新闻发布时间分别展示。'));
  };
  search.addEventListener('input',render);
  feed.addEventListener('focusout',()=>queueMicrotask(()=>{if(pending)render();}));
  render();
  host.append(panel(kind==='alerts'?'风险线索':kind==='signals'?'信号轨迹':'资讯时间线','公告、新闻与行情分别核验，不把标题线索直接当作买卖指令。',el('div',{class:'fy-toolbar'},search,action('刷新资讯',()=>ctx.refresh())),scope,feed));
  if(editor(ctx)&&kind==='all'){
    const route=el('div',{'aria-live':'polite'});
    const update=()=>{const v=channelStatusFor(ctx,'private');route.textContent='私密飞书 · '+v.label+'。'+v.reason+'。封板前哨和异动预警按原推送规则投递。';};
    watchChannelStatus(ctx,update);
    host.prepend(panel('行情提醒','',route,action('通知设置',()=>ctx.navigate('settings','channels')),action('查看投递记录',()=>ctx.navigate('inbox','push'))));
  }
  if(editor(ctx))host.append(el('div',{class:'fy-toolbar'},action('补发新闻摘要',()=>review(ctx,host,'发送新闻摘要','这会向当前配置的通知通道发送一份新闻汇总。',()=>mutation(ctx,'/api/news-digest',{holiday:ctx.state?.trading===false})))));
  ctx.onState?.(render);return host;
}
function planNoticeDetails(ctx,row) {
  const id=row.extra?.planNotice?.deliveryId;
  if(!/^[a-f0-9]{64}$/.test(id||'')) {
    const legacy=arr(row.extra?.signalRefs).some(r=>['plan-entry','plan-stop','plan-target'].includes(r?.type));
    return legacy?el('p',{class:'fy-muted'},'历史通知缺少原计划投递凭据，当前条件待核验。'):null;
  }
  const body=el('div',{'aria-live':'polite'});
  const details=el('details',{class:'fy-details'},el('summary',{},'核对原计划与查看时状态'),body);
  let version=0,timer;
  async function refresh() {
    const attempt=++version,start=performance.now();
    clearTimeout(timer);
    if(!details.open || ctx.signal?.aborted || !editor(ctx))return;
    body.replaceChildren(notice('正在读取原始触发和本次计划复核…'));
    const active=()=>attempt===version && details.open && details.isConnected && !ctx.signal?.aborted && editor(ctx);
    try {
      const result=checkedNoticeReview(await request(ctx,'/api/push-log?planNotice='+encodeURIComponent(id)),row);
      if(!active())return;
      const old=result.original,point=result.current;
      const status=el('p',{},result.reason);
      body.replaceChildren(...[
        old && el('p',{},'原触发 · '+old.code+' · '+old.price+' 元 · '+date(old.quoteAt)+' · '+old.source),
        old && el('p',{},old.kind==='entry'?'原买入观察区间 '+old.entryMin+' 至 '+old.entryMax+' 元':
          old.kind==='stop'?'原止损观察价 '+old.stop+' 元':'原目标观察价 '+old.target+' 元'),
        old && el('p',{},'原预检 · '+old.reason),
        old && old.intendedDate && el('p',{},'原计划入场交易日 '+old.intendedDate+'；'+(old.actionWindow==='original-entry-trading-day-only'?'入场只在原交易日复核':'退出只针对原仍持有的批次，不以入场日当退出期限')),
        old && old.frozenAt && el('p',{},'计划冻结 '+date(old.frozenAt)+'；原观察 '+date(old.observedAt)+'；原报价收到 '+date(old.receivedAt)),
        old && old.originalQuoteValidUntil && el('p',{},'原报价有效期上界 '+date(old.originalQuoteValidUntil)+'（历史，不代表当前可成交）'),
        old && old.kind!=='entry' && Number.isSafeInteger(old.remainingQuantity) && el('p',{},'原观察剩余 '+old.remainingQuantity+' 股'),
        old && el('small',{},'决策 ID '+old.decisionId),
        old && old.planVersion && el('details',{class:'fy-details'},el('summary',{},'原计划证据指纹'),
          el('p',{},'计划 ID '+old.planId),el('p',{},'计划版本 '+old.planVersion),
          el('p',{},'观察 ID '+old.observationId),el('p',{},'触发 ID '+old.alertId),
          el('p',{},'输入指纹 '+old.inputProvenanceFingerprint)),
        old?.sampledPath&&el('details',{class:'fy-details'},el('summary',{},'原触发前已观察价格路径'),
          el('p',{},old.sampledPath.reason),
          old.sampledPath.status==='descriptive-only'&&el('p',{},'采样 '+old.sampledPath.sampleCount+
            ' 次；首笔 '+old.sampledPath.first.price+' 元；已观察最高 '+old.sampledPath.peak.price+
            ' 元；已观察最低 '+old.sampledPath.trough.price+' 元；原触发 '+old.sampledPath.last.price+' 元'),
          old.sampledPath.observedPattern&&el('p',{},({
            'sampled-rise-then-below-entry-range':'采样冲高后跌破原买入区间，不能视作回踩支撑',
            'sampled-rise-then-entry-range':'采样冲高后回到原买入区间，仍需重新核对风险',
            'sampled-retreat-above-entry-range':'采样回落但仍高于原买入区间'
          })[old.sampledPath.observedPattern]||'路径待核对'),
          el('small',{},'实际高低开未知；历史采样不是当前报价或成交保证')),
        status, point && el('p',{},'本次报价 · '+point.price+' 元 · '+date(point.quoteAt)+' · '+point.source),
        point && el('p',{},'模拟预检 · '+point.reason),
        point && old?.kind!=='entry' && Number.isSafeInteger(point.remainingQuantity) && el('p',{},'当前同一原批次剩余 '+point.remainingQuantity+' 股；未保证成交'),
        el('small',{},'查看时点 '+date(result.checkedAt)+(point?' · 报价有效至 '+date(point.validUntil):'')),
        action('重新核对',refresh,'text')
      ].filter(Boolean));
      if(point){
        const expire=()=>{if(active())status.textContent='本次报价已到复核时间，重新核对后查看新状态。';};
        const left=point.validUntil-result.checkedAt-(performance.now()-start);
        if(left>0)timer=setTimeout(expire,left);else expire();
      }
    } catch(error){if(active())failure(body,error,refresh);}
  }
  details.addEventListener('toggle',refresh);
  return details;
}
function pushLog(ctx) {
  if(!editor(ctx))return privateView();
  const host=el('div',{class:'fy-stack'}),channelHost=el('div',{class:'fy-stack'}),container=el('div');
  const filter=select('push-delivery',[['','全部状态'],['sent','外发记录（含回执未知）'],['accepted','服务商已接收'],['queued','已排队'],['blocked','已拦截'],['not-sent','未发送'],['failed','发送失败'],['unknown','状态未知'],['released','占位已退回'],['internal','仅内部记录']],'');
  const dayFilter=input('push-day','','date');
  const groupFilter=select('push-reading-group',[['','全部用户消息'],...PUSH_READING_GROUPS,['internal','后台运行记录']],'');
  const search=input('push-local-search','','search',{'aria-label':'搜索已读取通知',placeholder:'标题、证券代码或正文'});
  let lastSlice=null,limit=30;
  const active=()=>editor(ctx)&&!ctx.signal?.aborted;
  const historyRender=createLocalRenderQueue(renderHistory,{signal:ctx.signal});
  const reader=ctx.channelReader||createChannelStatusReader({read:options=>ctx.api('/api/settings/feishu',options),active});
  let generation=0,pendingHistory=false;
  const historyHint=notice('');historyHint.setAttribute('aria-live','polite');
  const historyReader=createPushHistoryReader({read:path=>request(ctx,path),active,onChange:paintChannels});
  function paintChannels(){
    if(!active()){channelHost.replaceChildren(privateView());return;}
    const {status:historyState,data}=historyReader.snapshot();
    const historyRows=arr(data?.log),historyReplica=typeof data?.replica==='boolean'?data.replica:null;
    const roleReplica=channelReplica(ctx),replica=roleReplica??historyReplica;
    const cards=['public','private'].map(kind=>{
      const v=channelReadout(reader.snapshot(),channelRuntime(ctx),kind,replica,historyRows);
      return el('section',{class:'fy-push-channel-summary','data-channel-kind':kind,'data-channel-health':v.status},
       el('h3',{},(kind==='private'?'私密推送':'主推送')+' · '+v.label),
       el('small',{},v.read+' · '+v.source+' · '+v.instance),el('p',{},v.reason),
       el('dl',{class:'fy-push-times'},
        [['当前连接',v.connection],['最近自检受理流水',date(v.lastProbeLogAt)],['最近服务商受理流水',date(v.lastAcceptedLogAt)],['最近原始发送时间',date(v.lastSentAt)],['最近失败流水',date(v.lastFailureLogAt)],['手机实际送达','未取得设备回执'],['配置持久化',v.persistence],['配置迁移',v.migration]].map(([key,value])=>[el('dt',{},key),el('dd',{},value)])));
    });
    replacePassiveReadout(channelHost,el('section',{class:'fy-stack','aria-label':'当前双通道状态'},
      el('div',{class:'fy-channel-health-grid'},cards),
      roleReplica!==null&&historyReplica!==null&&roleReplica!==historyReplica?notice('身份接口与流水实例角色不一致，请核对实例。'):null,
      notice(historyState==='ready'?'历史受理和失败仅来自本次读取的流水范围，不代表当前通道健康。':historyState==='loading'?'历史流水正在独立读取。':'历史流水暂不可用，不影响当前配置读取。'),
      action('查看通道设置与安全测试',()=>{if(active())ctx.navigate('settings','channels');},'secondary')));
  }
  async function loadHistory(force=false,current=()=>true){
    if(!active())return;
    const turn=++generation,category=filter.value;
    historyRender.cancel();lastSlice=null;limit=30;container.replaceChildren(notice('正在读取投递轨迹…'));
    try{
      const data=await historyReader.list(category,force);
      if(!active()||turn!==generation||!current())return;
      const match=createPushHistoryFilter(data?.log);
      if(!match)throw Error('流水接口未返回有效记录集合');
      lastSlice={data,match,sentOnly:category==='sent'};historyRender.flush();
    }catch(error){if(active()&&turn===generation&&current()){lastSlice=null;failure(container,Error('历史流水读取失败或字段缺失，请重新读取。'),()=>loadHistory(true));}}
  }
  function renderHistory(){
    if(!active()||!lastSlice)return;
    const category=filter.value,day=dayFilter.value,group=groupFilter.value;
    if((category==='sent')!==lastSlice.sentOnly)return;
    const data=lastSlice.data;
      const listReplica=typeof data.replica==='boolean'?data.replica:null;
      const instance=listReplica===true?'副本':listReplica===false?'主实例':'待核验';
      const metrics=el('div',{class:'fy-metrics'},metric('今日外发记录',fmt(data.sentToday,0),'含回执未知'),metric('流水总数',fmt(data.count,0)),metric('本次读取',fmt(data.shown,0)),metric('实例身份',instance));
      const rows=lastSlice.match({category,day,group,query:search.value});
      if(rows===null){lastSlice=null;failure(container,Error('原流水结构待核验'),()=>loadHistory(true));return;}
      const receiptSummary=summarizePushDisplay(rows.map(row=>row.view));
      const receiptGrid=el('div',{class:'fy-signal-delivery-grid','aria-label':'当前筛选流水状态数量'},[['accepted','网关受理'],['queued','排队'],['blocked','拦截'],['not-sent','未外发'],['failed','失败'],['unknown','未知'],['released','退回占位'],['internal','内部记录']].map(([key,label])=>el('div',{class:'fy-signal-delivery-count','data-receipt-category':key},el('small',{},label),el('strong',{},receiptSummary.counts[key]))));
      const timeline=rows.length?el('div',{class:'fy-push-history'},rows.slice(0,limit).map(({row,view,content})=>el('article',{class:'fy-push-record','data-delivery-category':view.category,'data-reading-group':content.group},
       el('div',{class:'fy-push-record-head'},el('h3',{},row.title||'通知记录'),el('span',{class:'fy-push-status'},view.label)),
       el('small',{},(Number.isSafeInteger(row.n)&&row.n>1?'首次记录 ':'流水时间 ')+date(view.recordedAt)+(row.channel?' · '+row.channel:'')),
       Number.isSafeInteger(row.n)&&row.n>1?el('small',{'data-push-occurrences':row.n},
         '同日同状态与标题合计 '+row.n+' 次 · 最后记录 '+date(Number.isSafeInteger(row.lastTs)&&row.lastTs>=row.ts?row.lastTs:null)+' · 不代表发送次数'):null,
       el('small',{},PUSH_READING_GROUPS.find(([key])=>key===content.group)?.[1]||'后台运行记录'),
       content.codes.length?pushSecurityLinks(ctx,content.codes,active):null,
       el('div',{class:'fy-signal-push-outline','aria-label':'消息阅读摘要'},
        el('div',{class:'fy-signal-push-part','data-push-part':'summary'},el('strong',{},'摘要'),el('p',{},content.summary)),
        content.basis?el('div',{class:'fy-signal-push-part'},el('strong',{},'依据'),el('p',{},content.basis)):null,
        content.conditions?el('div',{class:'fy-signal-push-part'},el('strong',{},'条件'),el('p',{},content.conditions)):null,
        content.risk?el('div',{class:'fy-signal-push-part','data-push-part':'risk'},el('strong',{},'风险'),el('p',{},content.risk)):null),
       content.validUntil?el('small',{},'原有效期限 '+date(content.validUntil)+'（历史记录不代表仍有效）'):null,
       view.category==='failed'||view.category==='blocked'?el('p',{class:'fy-note'},'原失败或拦截原因：'+(row.error||row.note||'未返回具体原因')):null,
       el('details',{class:'fy-details'},el('summary',{},'完整记录及时间依据'),
        el('dl',{class:'fy-push-times'},
         [['原始状态',row.status||'未知'],['消息生成时间',date(view.generatedAt)],['实际事件时间',date(view.eventAt)],['发送时间',date(view.sentAt)],['回执时间',date(view.receiptAt)],['手机实际送达','未取得设备回执']].map(([label,value])=>[el('dt',{},label),el('dd',{},value)])),
        row.deliveryBasis&&el('p',{},row.deliveryBasis),row.error&&el('p',{},'原失败原因：'+row.error),row.note&&el('p',{},'原记录说明：'+row.note),typeof row.text==='string'?el('pre',{class:'fy-signal-push-original','aria-label':'完整原始消息正文'},content.original):null),
       planNoticeDetails(ctx,row)))):empty('本次筛选没有匹配记录','仅筛选服务器本次返回的流水，不代表历史记录不存在。');
      container.replaceChildren(el('div',{class:'fy-stack'},listReplica===true?notice('当前是副本，自动飞书推送已停用。'):null,metrics,
       el('p',{class:'fy-muted'},'已读取 '+data.log.length+' 条 · 匹配 '+rows.length+' 条 · 显示 '+Math.min(rows.length,limit)+' 条。日期按北京时间流水时间筛选，最多读取最近 200 条；搜索仅在本页进行，未删除历史记录。'),receiptGrid,notice('上方统计全部当前匹配原流水（不受分页影响）；网关受理不是设备送达。'),timeline,
       rows.length>limit?action('显示更多原记录',()=>{limit+=30;historyRender.flush();},'quiet'):null));
  }
  const historyRefresh=createStateRefreshQueue({signal:ctx.signal,visible:()=>!document.hidden&&active(),read:(_job,current)=>loadHistory(true,current)});
  const synchronizeHistory=()=>{
    if(!active())return;
    if([search,filter,dayFilter,groupFilter].includes(document.activeElement)||container.matches(':focus-within')||container.querySelector('details[open]')){pendingHistory=true;historyHint.textContent='有新的投递记录；当前阅读或筛选操作保留，结束操作后自动更新。';return;}
    pendingHistory=false;historyHint.textContent='';void historyRefresh.request({invalidate:true}).catch(()=>{});
  };
  container.addEventListener('toggle',()=>{if(pendingHistory)synchronizeHistory();},true);
  container.addEventListener('focusout',()=>queueMicrotask(()=>{if(pendingHistory)synchronizeHistory();}));
  const reload=()=>{pendingHistory=false;historyHint.textContent='';void reader.refresh(true);void loadHistory(true);};
  const filterChanged=()=>{limit=30;if(lastSlice&&lastSlice.sentOnly===(filter.value==='sent'))historyRender.flush();else void loadHistory();};
  // Changing the dated sent slice must revalidate the original protected list.
  // Other local filters retain the accepted snapshot; diagnostic reads stay independent.
  filter.addEventListener('change',filterChanged);dayFilter.addEventListener('change',()=>{if(filter.value==='sent')void loadHistory();else filterChanged();});groupFilter.addEventListener('change',filterChanged);
  search.addEventListener('input',()=>{limit=30;historyRender.schedule();});
  for(const control of [search,filter,dayFilter,groupFilter])control.addEventListener('focusout',()=>queueMicrotask(()=>{if(pendingHistory)synchronizeHistory();}));
  ctx.signal?.addEventListener('abort',()=>{lastSlice=null;generation++;container.replaceChildren();},{once:true});
  host.append(channelHost,panel('投递追踪','查看通道回执和各道推送门槛的处理结果。网关受理≠手机送达，未取得设备回执不称已送达。',
   el('div',{class:'fy-toolbar fy-push-filters'},field('消息分类',groupFilter),field('投递状态',filter),field('流水日期',dayFilter),field('本页搜索',search),action('重新读取',reload)),historyHint,container));
  reader.subscribe(paintChannels,ctx.signal);ctx.onState?.((_state,meta)=>{paintChannels();if(meta?.manual||meta?.invalidate&&(!meta.domains||meta.domains.includes('push')))synchronizeHistory();});
  queueMicrotask(()=>loadHistory(true));return host;
}
function messageComposer(ctx) {
  if(!editor(ctx))return privateView();const host=el('div',{class:'fy-stack'});const title=input('title','','text',{required:true,maxlength:40});const content=el('textarea',{class:'fy-input',name:'text',required:true,maxlength:4000,rows:7});const channel=select('channel',[['private','个人私密通道']],'private');
  host.append(form('写一条通知','发送前会展示内容与目标通道。',[field('标题',title),field('正文',content),field('送达范围',channel),toggle('force','允许穿过静默时段',false)],'预览通知',async data=>{const body={title:String(data.get('title')),text:String(data.get('text')),private:true,force:data.has('force')};review(ctx,host,'发送到'+(body.private?'私密通道':'公共通道'),body.title+'\n\n'+body.text+(body.force?'\n将穿过静默时段。':''),async()=>{
    // A lost HTTP response cannot prove that the private queue rejected this
    // request. Close this confirmation without offering an automatic resend.
    let result;try{result=await ctx.api('/api/push-note',{method:'POST',body,signal:ctx.signal});}catch{}
    if(result?.ok===false||result?.status==='blocked')throw Error(result.error||'本条通知已阻断，未发送。');
    if(result?.status==='queued'&&result.gatewayAccepted===null&&result.receiverConfirmed===false)
      return{msg:'通知已排队，尚未确认网关受理；请查看投递追踪。'};
    if(result?.status==='accepted'&&result.gatewayAccepted===true&&result.receiverConfirmed===false)
      return{msg:'网关已受理；手机实际接收仍待确认，请查看投递追踪。'};
    return{msg:'通知状态待核对，请查看投递追踪，勿重复发送。'};
  });return{note:'请在上方预览中确认发送。'};}));return host;
}
// Load editor-only state once per visit so polling cannot overwrite a draft.
function settingsRead(ctx,read,render,sync=false) {
  if(!editor(ctx))return privateView();
  const box=el('div',{class:'fy-stack'},notice('正在读取设置…'));
  let generation=0,activity=0,loading=false,pending=false,scheduled=false,retryAt=0;
  const blocked=()=>!!box.querySelector('[data-setting-read="true"],[data-setting-form][data-dirty="true"],[data-setting-form] fieldset:disabled,[data-setting-form] [role="alertdialog"]:not([hidden])')||
    (box.contains(document.activeElement)&&/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName||''));
  const warn=message=>{
    let status=box.querySelector('[data-config-sync-status]');
    if(!status){status=notice('');status.setAttribute('data-config-sync-status','true');box.prepend(status);}
    status.textContent=message;
  };
  const active=()=>editor(ctx)&&!ctx.signal?.aborted;
  function drain(){
    if(scheduled||!pending)return;scheduled=true;
    queueMicrotask(()=>{
      scheduled=false;
      if(!active()||loading||!pending||blocked()||performance.now()<retryAt)return;
      pending=false;void load(true);
    });
  }
  const load=async(automatic=false)=>{
    const auto=automatic===true;
    if(!active())return;
    if(auto&&(blocked()||loading||performance.now()<retryAt)){
      pending=true;
      if(blocked())warn('其他设备的设置可能已更新。当前草稿已保留，请完成或取消后重新读取。');
      return;
    }
    pending=false;retryAt=0;
    const turn=++generation,startedActivity=activity;loading=true;
    try {
      const data=await read();
      if(active()&&turn===generation){
        // A completed local action or a newer invalidation can make an older
        // response obsolete even after the replacement form becomes clean.
        if(auto&&(blocked()||startedActivity!==activity)){
          pending=true;
          if(blocked())warn('设置已变化，当前草稿已保留，请重新读取后核对。');
          return;
        }
        box.replaceChildren(render(data,load));
      }
    }catch(error){
      if(active()&&turn===generation){
        if(auto){
          pending=true;retryAt=performance.now()+15000;
          warn('暂未核对到最新设置，保留上次已读取的状态，请稍后重新读取。');
        }else failure(box,error,load);
      }
    }finally{
      if(turn===generation){loading=false;drain();}
    }
  };
  if(sync){
    ctx.onConfigChange?.(()=>{activity++;void load(true);});
    ctx.onState?.(drain);
    for(const event of ['input','change','submit','reset','fayo-settings-receipt','fayo-settings-unlocked'])
      box.addEventListener(event,()=>{activity++;});
    // Reset is dispatched before the form marks itself clean. Microtask
    // deferral checks the completed reset/unlock, never the earlier draft.
    for(const event of ['focusout','reset','fayo-settings-unlocked'])box.addEventListener(event,drain);
  }
  load();return box;
}

function settingForm(ctx,{title,description,controls,save,secondary,cancel,confirmText,requireChange=true}) {
  const set=el('fieldset',{class:'fy-form-grid'},controls);
  for(const element of set.querySelectorAll('input,textarea,select')){
    if(element.tagName==='SELECT')for(const option of element.options)option.defaultSelected=option.selected;
    else if(element.type==='checkbox')element.defaultChecked=element.checked;
    else element.defaultValue=element.value;
  }
  const status=notice(''),confirm=el('div',{class:'fy-toolbar',role:'alertdialog','aria-label':title,hidden:true});
  const submit=el('button',{type:'submit',class:'fy-button primary'},'保存');
  const discard=action('取消修改',()=>reset('已取消修改。'));
  const node=el('form',{class:'fy-form','data-setting-form':'true'},el('h3',{},title),
    description&&notice(description),set,el('div',{class:'fy-toolbar'},submit,discard),confirm,status);
  let busy=false;
  function changed(){
    if(busy)return;
    node.dataset.dirty='true';submit.disabled=false;discard.disabled=false;
    status.textContent='有未保存的修改';confirm.hidden=true;
  }
  function reset(message){
    node.reset();cancel?.();node.dataset.dirty='false';confirm.hidden=true;
    submit.disabled=requireChange;discard.disabled=true;status.textContent=message;
  }
  function lock(value){
    busy=value;set.disabled=value;submit.disabled=value||(requireChange&&node.dataset.dirty!=='true');
    discard.disabled=value||node.dataset.dirty!=='true';
    for(const b of confirm.querySelectorAll('button'))b.disabled=value;
    if(extra)extra.disabled=value;
    if(!value)node.dispatchEvent(new Event('fayo-settings-unlocked',{bubbles:true}));
  }
  async function run(operation,clear){
    if(busy||ctx.signal?.aborted)return;
    const values=new FormData(node);
    lock(true);status.textContent='等待服务端回执…';
    try{
      const message=await operation(values);
      if(ctx.signal?.aborted)return;
      if(clear)reset(message);else{confirm.hidden=true;status.textContent=message;}
    }catch(error){
      if(!ctx.signal?.aborted){confirm.hidden=true;status.textContent=error.message||'操作失败，可重试';}
    }finally{if(!ctx.signal?.aborted)lock(false);}
  }
  const extra=secondary?action(secondary.label,()=>run(secondary.run,false)):null;
  if(extra)submit.parentElement.append(extra);
  confirm.append(notice(confirmText||'确认保存本次修改？'),action('确认保存',()=>run(save,true),'primary'),
    action('返回修改',()=>{confirm.hidden=true;status.textContent='等待确认';}));
  node.addEventListener('submit',e=>{
    e.preventDefault();if(!busy&&node.reportValidity()){confirm.hidden=false;status.textContent='等待确认';}
  });
  node.addEventListener('input',changed);node.addEventListener('change',changed);
  ctx.signal?.addEventListener('abort',()=>{node.reset();cancel?.();},{once:true});
  reset('');return node;
}

function configSnapshot(data) {
  if(data?.ok!==true||!Number.isSafeInteger(data.revision)||data.revision<0)throw Error('当前入口无法读取服务端配置。请连接已登录的完整后台。');
  return data;
}
function verifyConfigSave(previous,receipt,current,patch){
  // Compare each submitted control to both the write and the subsequent read.
  // A valid read alone cannot establish which revision the write acknowledged.
  for(const snapshot of [receipt,current]){
    if(snapshot.revision!==previous.revision+1||snapshot.writable!==true)
      throw Error('保存回执待核对，请重新读取配置版本和编辑权限。');
    if(!patch){
      if(snapshot.mailReady!==true)throw Error('邮件路由保存回执待核对，请重新读取。');
      continue;
    }
    for(const [key,value] of Object.entries(patch)){
      const match=Object.hasOwn(previous.cfgSet||{},key)
        ?snapshot.cfgSet?.[key]?.value===value
        :snapshot.cfgRange?.[key]?.cur===value&&snapshot.cfgRange[key].using===value;
      if(!match)throw Error('自动化偏好保存回执待核对，请重新读取并核对修改值。');
    }
  }
}
function investmentAssistant(ctx) {
  return renderInvestmentAssistant(ctx,{el,action,empty,panel,metric,notice,field,input,select,toggle,table,date,
    privateView,request,asyncRegion,settingForm});
}
// 设置页补齐入口（只读/深链，不新增后端）：缓存与磁盘深链既有
// lab/backtest?focus=cache 并回显 capabilities 计数（有字段才显数值）；
// 外观复用顶栏 createThemePreference 本机逻辑；模型容量只读声明值口径。
export const SETTINGS_UNJUDGED='未判定 · 待补';
export function settingsCacheReadout(reply){
  const caps=reply&&typeof reply==='object'&&reply.capabilities&&typeof reply.capabilities==='object'?reply.capabilities:null;
  if(!reply||reply.ok!==true||!caps)return [['缓存与磁盘',SETTINGS_UNJUDGED+'（capabilities 回包未核平）']];
  const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  const flag=v=>v===true?'可用':v===false?'不可用':SETTINGS_UNJUDGED;
  const memory=count(reply.memoryKlineCount);
  const disk=count(reply.diskKlineCountAtMost100);
  return [
    ['内存 K 线条目',memory===null?SETTINGS_UNJUDGED:String(memory)],
    ['磁盘证券文件',typeof reply.diskError==='string'&&reply.diskError?'未知 · '+reply.diskError:
      disk===null||disk>100?SETTINGS_UNJUDGED:(disk===100?'至少 100':String(disk))+'（按证券文件计数，最多列 100 份）'],
    ['导入扫描 / 导入账本',flag(caps.uploadScan)+' / '+flag(caps.uploadLedger)],
    ['内存扫描能力',flag(caps.memoryCacheScan)],
    ['磁盘扫描 / 磁盘账本能力',flag(caps.diskCacheScan)+' / '+flag(caps.diskCacheLedger)],
    ['实时供应商已验证',caps.liveProviderVerified===true?'是':caps.liveProviderVerified===false?'否 · 数据来源未经供应商认证':SETTINGS_UNJUDGED]
  ];
}
export function modelCapacityReadout(reply){
  const capacity=reply?.result?.capacity??reply?.capacity;
  const active=Number.isSafeInteger(capacity?.active)&&capacity.active>=0?capacity.active:null;
  const max=Number.isSafeInteger(capacity?.maxWorkers)&&capacity.maxWorkers>=0?capacity.maxWorkers:null;
  if(active===null||max===null)return '模型容量（声明值 · 只读口径）：'+SETTINGS_UNJUDGED+
    '，声明值未返回；不代表实际主机容量、进程内存或负载实测，本页不启动模型、不改容量。';
  return '模型容量（声明值 · 只读口径）：工作进程 '+active+' / '+max+
    (capacity.paused===true?' · 已暂停准入':capacity.paused===false?'':' · 准入状态'+SETTINGS_UNJUDGED)+
    '；为后端声明值，非实际主机容量/负载实测，本页不启动模型、不改容量。';
}
export const DEVICE_PHONE_NOTE='设备管理说明：已授权设备可撤销、新设备只读申请须编辑者明确放行、另一台设备可用五分钟一次性授权码登录。无短信验证：本系统不向手机号发送短信验证码，手机绑定仅作找回身份匹配（验证码如需经已配置的私密飞书投递），无法验证号码所有权；绑定/换绑在「访问安全」页操作。';
function settingsExtras(ctx){
  const theme=createThemePreference(document.documentElement,{signal:ctx.signal});
  const themeSelect=select('appearance-theme',[['system','跟随系统'],['light','浅色'],['dark','深色']],theme.mode);
  themeSelect.setAttribute('aria-label','外观主题');
  themeSelect.addEventListener('change',()=>{
    if(theme.setMode(themeSelect.value)){
      const top=document.querySelector('.fy-theme-select');
      if(top)top.value=theme.mode;
    }
  });
  const cacheStatus=notice('尚未读取缓存计数。');
  const cacheTable=el('div');
  const loadCache=async()=>{
    if(ctx.signal?.aborted)return;
    cacheStatus.textContent='正在读取 capabilities 计数…';
    try{
      const reply=await request(ctx,'/api/research/capabilities');
      if(ctx.signal?.aborted)return;
      cacheStatus.textContent='计数来自 GET /api/research/capabilities 回包，有字段才显数值；扫描/保存/刷新在缓存分区内按原门禁操作，本页不自动触发。';
      cacheTable.replaceChildren(table([['项目',r=>r[0]],['回包值',r=>r[1]]],settingsCacheReadout(reply)));
    }catch(error){
      if(!ctx.signal?.aborted){cacheStatus.textContent='缓存计数'+SETTINGS_UNJUDGED+'：'+error.message;cacheTable.replaceChildren();}
    }
  };
  const capacityStatus=notice(modelCapacityReadout(null));
  const loadCapacity=async()=>{
    if(ctx.signal?.aborted)return;
    try{
      const reply=await request(ctx,'/api/research/learning-runtime');
      if(!ctx.signal?.aborted)capacityStatus.textContent=modelCapacityReadout(reply);
    }catch(error){
      if(!ctx.signal?.aborted)capacityStatus.textContent=modelCapacityReadout(error?.body);
    }
  };
  queueMicrotask(()=>{void loadCache();void loadCapacity();});
  return el('div',{class:'fy-stack','data-settings-extras':true},
    panel('外观偏好','复用顶栏主题逻辑，仅保存本机外观（fayo-ui-theme-v2），不修改账户配置。',
      field('外观主题',themeSelect,'跟随系统 / 浅色 / 深色，与顶栏选择同步本机保存。')),
    panel('缓存与磁盘','深链既有缓存分区；计数只读回显，不在本页扫描、保存或写磁盘。',
      cacheStatus,cacheTable,
      el('div',{class:'fy-toolbar'},
        action('打开缓存与磁盘分区',()=>ctx.navigate('lab','backtest?focus=cache'),'primary'),
        action('重新读取缓存计数',loadCache))),
    panel('模型容量','只读口径，标注声明值。',capacityStatus,
      action('重新读取模型容量（只读）',loadCapacity)));
}
function preferences(ctx) {
  if(!editor(ctx))return privateView();
  const controlsPanel=settingsRead(ctx,async()=>configSnapshot(await request(ctx,'/api/config')),(data,reload)=>{
    if(data.writable!==true)return empty('此实例只读','请从有写入权限的主实例修改设置。');
    const controls=[],values=[];
    for(const [key,item] of Object.entries(data.cfgSet||{})){
      const bool=item.kind==='bool',time=item.kind==='hhmm';
      const node=bool?input(key,'','checkbox',{checked:item.value===true}):input(key,item.value??'',time?'time':'number',{step:time?undefined:'any',required:true});
      const get=()=>bool?node.checked:time?node.value:Number(node.value);
      controls.push(field(item.label||key,node,item.note||''));values.push([key,get,get()]);
    }
    for(const [key,item] of Object.entries(data.cfgRange||{})){
      const node=input(key,item.cur??item.using??'','number',{required:true,min:item.min,max:item.max,step:'any'});
      const get=()=>Number(node.value);
      controls.push(field(item.label||key,node,item.hint||''));values.push([key,get,get()]);
    }
    if(!controls.length)return empty('服务端没有可调整的自动化偏好');
    const form=settingForm(ctx,{title:'自动化偏好',controls,save:async()=>{
      const patch=Object.fromEntries(values.filter(([,get,original])=>!Object.is(get(),original)).map(([key,get])=>[key,get()]));
      if(!Object.keys(patch).length)return '没有修改。';
      const result=configSnapshot(await mutation(ctx,'/api/config',{...patch,expectedRevision:data.revision}));
      const current=configSnapshot(await request(ctx,'/api/config'));
      verifyConfigSave(data,result,current,patch);
      ctx.notify('自动化偏好已保存并读回。','success');await reload();return '已保存并读回。';
    }});
    return el('div',{class:'fy-stack'},action('投资助理推送管理',()=>ctx.navigate('inbox','assistant')),
      form,action('放弃草稿并重新读取',reload));
  },true);
  // Keep the read-only per-stock scope independent of the editable config
  // revision. A missing portfolio response must not discard a settings draft.
  const scope=settingsRead(ctx,async()=>{
    const raw=await request(ctx,'/api/holdings?view=declared');
    if(raw.hidden||raw.locked||raw.denied||raw.partial)throw Error('申报持仓提醒范围待核验');
    return {rows:declaredBookForReview(raw).items,terms:declarationTerms(raw),marks:valuationLine(raw)};
  },({rows,terms,marks},reload)=>{
    const muted=rows.filter(x=>x.muted);
    return el('details',{class:'fy-details','data-declared-notices':true},
      el('summary',{},rows.length?'手工申报持仓提醒 · '+rows.length+' 只，暂停 '+muted.length+' 只':'暂无手工申报持仓'),
      manualCheckLine(ctx),
      el('p',{'data-declaration-terms':true},terms),marks,
      notice('未单独静音的股票仍受原通知通道和风控规则约束。'),
      ...rows.map(item=>el('p',{},item.code+(item.muted?' · 已暂停提醒':' · 未单独静音'))),
      el('div',{class:'fy-toolbar'},action('核对申报提醒范围',reload),action('管理持仓提醒',()=>ctx.navigate('assets','holdings'))));
  });
  return el('div',{class:'fy-stack'},controlsPanel,settingsExtras(ctx),scope);
}

function confirmPassword() {
  return field('当前编辑口令',input('password','','password',{required:true,autocomplete:'current-password',maxlength:200}));
}
function challengeFor(ctx,purpose) {
  return privateChallenge({api:ctx.api,purpose,signal:ctx.signal});
}
function channelCard(ctx,kind,initial,receipts,onReadback,areaActivity=()=>0) {
  const label=kind==='private'?'私密飞书':'公共飞书';
  const card=el('div',{class:'fy-stack','data-channel-config-kind':kind});
  let clearHook=()=>{};
  card.disposeDraft=()=>clearHook();
  let localActivity=0,manualLoading=false;
  const activeCard=()=>editor(ctx)&&!ctx.signal?.aborted&&card.isConnected;
  const formBusy=()=>!!card.querySelector('[data-setting-form] fieldset:disabled,[data-setting-form] [role="alertdialog"]:not([hidden])');
  for(const event of ['input','change','submit','reset','fayo-settings-receipt','fayo-settings-unlocked'])
    card.addEventListener(event,()=>{localActivity++;});
  function readback(fresh,message){
    if(!activeCard())return;
    if(fresh?.ok!==true||!Number.isSafeInteger(fresh.revision)||fresh.revision<0||typeof fresh[kind]?.configured!=='boolean')
      throw Error('缺少飞书配置回执，请重新读取。');
    if(onReadback){onReadback(fresh,message,kind);return;}
    if(message!==undefined){if(message)receipts.set(kind,message);else receipts.delete(kind);}
    paint(fresh);
    card.dispatchEvent(new Event('fayo-settings-receipt',{bubbles:true}));
  }
  function paint(data){
    if(data?.ok!==true||!Number.isSafeInteger(data.revision)||data.revision<0||typeof data[kind]?.configured!=='boolean'){
      const status=notice(label+' · 配置状态待核验');
      card.replaceChildren(status,action('重新读取通道状态',async()=>{
        try{readback(await request(ctx,'/api/settings/feishu'));}
        catch{if(!ctx.signal?.aborted)status.textContent=label+' · 配置读取失败，状态待核验';}
      }));return;
    }
    card.setAttribute('data-setting-revision',String(data.revision));
    const channel=data[kind];
    const state=notice(label+' · '+(channel.status==='invalid'?'配置待核对':channel.configured?'已配置 '+(channel.masked||''):'未配置')+
      ' · 签名密钥'+(channel.hasSecret===true?'已设置':channel.hasSecret===false?'未设置':'状态待核验'));
    const mode=select('mode',[['save','保存路由'],...(channel.configured?[['disable','停用路由']]:[])],'save');
    const hook=input('webhook','','password',{id:'fy-webhook-'+kind,placeholder:channel.configured?'留空沿用已保存地址':'输入机器人 Webhook',autocomplete:'off',autocapitalize:'off',autocorrect:'off',spellcheck:'false','aria-label':'机器人地址'});
    const reveal=el('button',{type:'button',class:'fy-button','aria-controls':hook.id,'aria-pressed':'false','aria-label':'显示地址'},'👁 显示地址');
    function showHook(show){hook.type=show?'text':'password';reveal.setAttribute('aria-pressed',String(show));reveal.setAttribute('aria-label',show?'隐藏地址':'显示地址');reveal.textContent=show?'隐藏地址':'👁 显示地址';}
    reveal.addEventListener('click',()=>showHook(hook.type==='password'));
    let rejectedPaste=false;
    const formatError='请填写完整的飞书机器人 HTTPS 地址；请核对原始链接，不得包含空格或换行。';
    hook.addEventListener('paste',e=>{
      const raw=e.clipboardData?.getData('text');
      if(typeof raw!=='string'||!/[\r\n]/.test(raw))return;
      e.preventDefault();
      rejectedPaste=true;
      hook.setCustomValidity(formatError);
      // A prevented paste emits no input event. Preserve this invalid draft
      // across automatic reads so it cannot turn into a probe of the saved route.
      hook.dispatchEvent(new Event('change',{bubbles:true}));
      hook.reportValidity();
    });
    hook.addEventListener('input',()=>{rejectedPaste=false;hook.setCustomValidity('');});
    const clearDraft=()=>{hook.value='';rejectedPaste=false;hook.setCustomValidity('');showHook(false);};clearHook=clearDraft;
    const secret=input('secret','','password',{autocomplete:'new-password',placeholder:'留空沿用当前签名设置'});
    const otp=challengeFor(ctx,'change-feishu');
    const recovery=input('recoveryCode','','password',{autocomplete:'off',maxlength:256});
    const emergency=el('details',{class:'fy-details'},el('summary',{},'旧私密通道不可用'),
      field('部署方签发的一次性飞书配置恢复凭证',recovery));
    emergency.addEventListener('toggle',()=>{if(!emergency.open)recovery.value='';});
    const fields=[field('操作',mode),el('div',{class:'fy-stack'},field('机器人地址',hook),reveal,el('small',{},'直接粘贴原始链接；请逐字符核对。格式正确不代表网关受理。')),field('签名密钥',secret),confirmPassword(),
      data.requiresOtp?otp.element:null,data.requiresOtp?emergency:null];
    // A disconnected POST may already have committed. Retire the draft and
    // the old revision together. Recovery must be a read, never another POST.
    function uncertain(message){
      if(activeCard()){
        clearHook();
        receipts.set(kind,message);
        card.removeAttribute('data-setting-revision');
        card.replaceChildren(notice(label+' · '+message),reload);
      }
      throw Error(message);
    }
    async function writeChannel(body){
      const message='保存结果未确认，请重新读取通道状态后再操作。';
      let result;
      try{result=await mutation(ctx,'/api/settings/feishu',body);}
      catch(error){
        if(ctx.signal?.aborted||error?.body?.ok===false)throw error;
        return uncertain(message);
      }
      if(result?.ok!==true)return uncertain(message);
      return result;
    }
    async function readAfterWrite(){
      try{return await request(ctx,'/api/settings/feishu');}
      catch{return uncertain('已收到写入回执，当前状态未确认，请重新读取。');}
    }
    const invoke=async(action,values)=>{
      const body={channel:kind,action,expectedRevision:data.revision};
      if(action!=='disable'){
        const raw=values.get('webhook');
        if(rejectedPaste||typeof raw==='string'&&raw!==''&&(/\s/.test(raw)||!/^https:\/\/open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/[\w-]{8,128}\/?$/.test(raw)))throw Error(formatError);
        if(raw)body.webhook=raw;
        if(values.get('secret')?.trim())body.secret=values.get('secret').trim();
        const issue=validateFeishuDraft(body.webhook,body.secret,channel.configured);if(issue)throw Error(issue);
      }
      if(action!=='test'){
        body.oldPassword=String(values.get('password')||'');
        if(data.requiresOtp){
          if(emergency.open&&recovery.value.trim()){body.recoveryCode=recovery.value.trim();recovery.value='';}
          else{body.otpToken=otp.take();if(!body.otpToken)throw Error('请先完成飞书配置变更的验证码核验。');}
        }
      }
      showHook(false);
      return action==='test'?mutation(ctx,'/api/settings/feishu',body):writeChannel(body);
    };
    const form=settingForm(ctx,{title:label+'配置',description:'地址从飞书机器人设置完整复制。签名与地址属于同一机器人；留空沿用已保存值。测试仅在明确操作后发送，停用将清除该路由凭据。',controls:fields,cancel:()=>{clearDraft();otp.clear();},confirmText:'请逐字符核对机器人地址与原始链接完全一致，再确认保存。',
      secondary:{label:'发送测试消息',run:async values=>{
        const r=await invoke('test',values);
        if(!channelReceiptMatches(data,kind,'test',r))throw Error('测试消息未取得网关受理回执。');
        return '测试消息已获网关受理，终端接收待确认。';
      }},
      save:async values=>{
        const action=values.get('mode');
        const r=await invoke(action,values);
        // Even if the readback fails after a successful write, do not retain draft secrets.
        form.reset();otp.clear();clearDraft();
        const fresh=await readAfterWrite();
        if(!channelReceiptMatches(data,kind,action,r,fresh))
          return uncertain('已有写入回执，但当前配置版本或状态已变化。请重新读取。');
        if(r.stage==='awaiting_confirmation'){
          readback(fresh,'候选通道已收到网关受理回执，请输入候选机器人中的确认码。');
          return '等待候选通道确认。';
        }
        readback(fresh,'已保存并读回当前路由。');return '已保存并读回。';
      }});
    mode.addEventListener('change',()=>{hook.disabled=secret.disabled=reveal.disabled=mode.value==='disable';if(hook.disabled)clearDraft();});
    form.addEventListener('reset',()=>{hook.disabled=secret.disabled=reveal.disabled=false;clearDraft();});
    const pending=kind==='private'&&data.pending?.ticket?settingForm(ctx,{
      title:'确认新的私密接收通道',
      description:'候选机器人 '+data.pending.masked+' · 确认有效至 '+date(data.pending.expiresAt)+'。确认生效前继续使用既有路由。',
      controls:[field('候选机器人中的六位确认码',input('candidateCode','','password',{required:true,
        autocomplete:'one-time-code',inputmode:'numeric',pattern:'[0-9]{6}',maxlength:6}))],
      confirmText:'确认将私密通知切换到已核对的候选机器人？',
      save:async values=>{
        let r;
        try{
          r=await writeChannel({action:'confirm',channel:'private',ticket:data.pending.ticket,
            code:values.get('candidateCode'),expectedRevision:data.revision});
        }catch(error){
          if(error.body?.code==='FEISHU_CONFIRMATION_FAILED'&&activeCard()){
            // Preserve the explicit rejection even if its follow-up read fails.
            // The current form still reports the original rejection; no route
            // or candidate state is invented from that rejection.
            receipts.set(kind,error.message);
            card.dispatchEvent(new Event('fayo-settings-receipt',{bubbles:true}));
            try{
              const latest=await request(ctx,'/api/settings/feishu');
              readback(latest,error.message);
            }catch{
              if(activeCard())ctx.notify('确认未成功，候选通道最新状态暂未核对，请重新读取。','error');
            }
          }
          throw error;
        }
        const fresh=await readAfterWrite();
        if(!channelReceiptMatches(data,kind,'confirm',r,fresh))
          return uncertain('未能读回新私密通道，请刷新状态核对。');
        readback(fresh,'已确认并读回新的私密通道。');
        return '已保存并读回。';
      }
    }):null;
    // Explicit action receipts live only in this mounted settings view, not
    // in persistent storage or a shared account. Automatic reads must not
    // silently remove a failed candidate-confirmation or saved receipt.
    clearHook=()=>{form.reset();otp.clear();pending?.reset();clearDraft();};
    const feedback=receipts.get(kind);
    const reload=action('放弃草稿并重新读取',async()=>{
      if(!activeCard()||manualLoading||formBusy())return;
      // Only discard the draft that existed when the user chose to reload.
      // A newer edit or mutation must win over this asynchronous readback.
      manualLoading=true;card.setAttribute('data-setting-read','true');reload.disabled=true;
      const startedActivity=localActivity,startedAreaActivity=areaActivity();
      try{
        const fresh=await request(ctx,'/api/settings/feishu');
        if(activeCard()){
          if(startedActivity===localActivity&&startedAreaActivity===areaActivity()&&!formBusy())readback(fresh,'');
          else ctx.notify('读取期间已有新的操作，已保留当前表单，请重新核对。','error');
        }
      }catch(error){
        if(activeCard())ctx.notify('暂未读到最新通道配置，已保留当前表单。','error');
      }finally{
        manualLoading=false;card.removeAttribute('data-setting-read');reload.disabled=false;
        if(activeCard())card.dispatchEvent(new Event('fayo-settings-unlocked',{bubbles:true}));
      }
    });
    card.replaceChildren(state,...(feedback?[el('div',{class:'fy-stack'},notice('上次本机操作回执（不代表当前通道状态）'),notice(feedback))]:[]),...(pending?[pending]:[]),form,reload);
  }
  paint(initial);return card;
}
function channels(ctx) {
  if(!editor(ctx))return privateView();
  const receipts=new Map();let revision=-1,discardedOtherDraft=false;
  ctx.signal?.addEventListener('abort',()=>receipts.clear(),{once:true});
  const feishu=settingsRead(ctx,()=>request(ctx,'/api/settings/feishu'),data=>{
    // One authoritative readback for both cards. A public write also changes
    // the global revision used by private writes (and vice versa).
    const area=el('div',{class:'fy-stack'});let cards=[],activity=0;
    for(const event of ['input','change','submit','reset','fayo-settings-receipt','fayo-settings-unlocked'])
      area.addEventListener(event,()=>{activity++;});
    function apply(fresh,message,sourceKind=null){
      if(ctx.signal?.aborted||!editor(ctx))return;
      const next=Number.isSafeInteger(fresh?.revision)&&fresh.revision>=0?fresh.revision:null;
      const shared=ctx.channelReader?.snapshot()?.settings?.revision;
      if(next!==null&&(next<revision||Number.isSafeInteger(shared)&&next<shared))throw Error('配置读取版本低于已确认修订，请重新读取。');
      if(sourceKind&&message!==undefined){
        if(message)receipts.set(sourceKind,message);else receipts.delete(sourceKind);
        area.dispatchEvent(new Event('fayo-settings-receipt',{bubbles:true}));
      }
      const discarded=cards.some(card=>card.dataset.channelConfigKind!==sourceKind&&card.querySelector('[data-setting-form][data-dirty="true"]'));
      if(sourceKind)discardedOtherDraft=discarded;
      for(const card of cards)card.disposeDraft();cards=[];
      if(next!==null)revision=next;
      const notes=discardedOtherDraft?[notice('双通道已重新读取，另一通道未保存的安全输入已清除，请重新核对。')]:[];
      if(fresh?.writable===false||ctx.auth?.pushRole==='replica'){
        area.replaceChildren(...notes,panel('飞书配置只读','请在有写入权限的主实例维护通知通道。',notice(ctx.auth?.pushRole==='replica'?'当前是副本，自动飞书推送已停用。':'当前配置接口未授予写入权限。')));return;
      }
      cards=['public','private'].map(kind=>channelCard(ctx,kind,fresh,receipts,apply,()=>activity));
      area.replaceChildren(...notes,...cards);
    }
    apply(data);return area;
  },true);
  const mail=settingsRead(ctx,async()=>configSnapshot(await request(ctx,'/api/config')),(data,reload)=>{
    if(data.writable!==true)return empty('邮件配置只读');
    const otp=challengeFor(ctx,'sensitive-settings');otp.element.hidden=!ctx.state?.feishuSecReady||ctx.auth?.local===true;
    return el('div',{class:'fy-stack'},settingForm(ctx,{title:'邮件路由',description:data.mailReady?'已配置邮件通道':'邮件通道未配置',
      controls:[field('邮箱账户',input('user','','email',{required:true,autocomplete:'off'})),
        field('邮件授权码',input('authCode','','password',{required:true,autocomplete:'new-password'})),
        field('收件邮箱',input('to','','email',{required:true})),confirmPassword(),otp.element],cancel:otp.clear,save:async values=>{
        const grant=otp.take();
        const qqMail={user:values.get('user'),authCode:values.get('authCode'),to:values.get('to')};
        let r;
        try{r=configSnapshot(await mutation(ctx,'/api/config',{expectedRevision:data.revision,qqMail,password:values.get('password'),...(grant?{otpToken:grant}:{})}));}
        catch(error){if(error.body?.code==='OTP_REQUIRED')otp.element.hidden=false;throw error;}
        const fresh=configSnapshot(await request(ctx,'/api/config'));
        verifyConfigSave(data,r,fresh,null);
        ctx.notify('邮件路由已保存并读回。','success');await reload();return '邮件路由已保存。';
      }}),action('放弃邮件草稿并重新读取',reload));
  },true);
  const channelStatus=el('div',{'aria-live':'polite'});
  watchChannelStatus(ctx,()=>{if(!editor(ctx)||ctx.signal?.aborted){channelStatus.replaceChildren();return;}const pub=channelStatusFor(ctx,'public'),priv=channelStatusFor(ctx,'private');replacePassiveReadout(channelStatus,el('div',{class:'fy-channel-health-grid'},[['public','公共 / 主推送',pub],['private','私密推送',priv]].map(([kind,label,v])=>el('section',{class:'fy-push-channel-summary','data-channel-kind':kind,'data-channel-health':v.status},el('h3',{},label),el('strong',{},v.label),el('p',{},v.reason),el('small',{},'网关受理≠设备送达 · 未取得设备回执')))));});
  const host=el('div',{class:'fy-stack'},panel('当前双通道状态','原配置表单与实时状态分离，读取失败不代表未配置。',channelStatus),feishu,mail);
  if(!ctx.readOnlyPreview&&ctx.auth?.pushRole!=='replica'){
    const receipt=el('p',{role:'status','data-private-probe':true});
    receipt.hidden=true;
    host.append(action('发送通道自检',()=>review(ctx,host,'发送一条私密通道自检消息',
      '将向当前已配置的私密机器人发送一条自检消息。',async()=>{
        receipt.hidden=false;
        receipt.textContent='正在等待私密通道回执，请勿重复发送。';
        let r;
        try { r=await mutation(ctx,'/api/test-push',{}); }
        catch(error) {
          if(ctx.signal?.aborted||!editor(ctx)){receipt.textContent='';throw error;}
          if(!error.body?.gatewayStatus){
            receipt.textContent='未取得自检回执，请先核对通道配置和投递记录，勿重复发送。';
            throw error;
          }
          r=error.body;
        }
        if(ctx.signal?.aborted||!editor(ctx)){receipt.textContent='';return;}
        const status=r?.gatewayStatus;
        const valid=r?.channel==='飞书·私密'&&/^[\w-]{2,4}\*{4}(?:[\w-]{4})?$/.test(r.mask)&&
          typeof r.time==='string'&&/^[0-9年月日/: .-]{8,32}$/.test(r.time);
        const accepted=valid&&status==='accepted'&&r.ok===true;
        const rejected=valid&&status==='rejected'&&r.ok===false;
        const hint=rejected&&typeof r.tip==='string'&&!/飞书返回|https?:|hook|token|secret/i.test(r.tip)?r.tip.slice(0,140):'';
        const msg=accepted?'私密网关已受理，设备接收待确认。':rejected?'网关已拒绝，未发送。'+hint:'送达结果未知，请先核对飞书和投递记录，勿重复发送。';
        receipt.textContent=(valid?[r.time,r.channel,r.mask].join(' · ')+' · ':'')+msg;
        return {msg,tone:accepted?'success':rejected?'error':'info'};
      })),receipt);
  }
  return host;
}
function devices(ctx) {
  if(!editor(ctx))return privateView();
  const host=el('div',{class:'fy-stack'}),locked=!!ctx.readOnlyPreview;
  const stats={pending:'待处理',allowed:'已允许',denied:'已拒绝',superseded:'已替代'};
  let pendingShown=false;
  const listPending=passive=>request(ctx,'/api/lock/pending-list',locked||passive?{}:{method:'POST',body:{}});
  host.append(panel('设备管理与手机绑定说明','说明态，不在此页绑定手机号。',notice(DEVICE_PHONE_NOTE),
    action('去访问安全绑定 / 换绑手机号',()=>ctx.navigate('settings','security'))));
  host.append(asyncRegion(ctx,async()=>{
    // A direct entry can render before the current device registers its event stream.
    const readOnline=async()=>{
      await ctx.waitForDeviceStream?.();
      if(ctx.signal?.aborted)return;
      return request(ctx,'/api/devices');
    };
    const results=await Promise.allSettled([request(ctx,'/api/lock/devices'),readOnline()]);
    return {authorized:results[0].value,online:results[1].value,errors:results.filter(r=>r.status==='rejected').map(r=>r.reason.message)};
  },(data,reload)=>{
    const all=arr(data.authorized?.items),online=arr(data.online?.items);
    const sampledAt=Date.now();
    const {limit}=deviceTiming(null,data.authorized,sampledAt);
    const times=new Map(),frequencies=new Map();
    for(const d of all){
      times.set(d,deviceTiming(d,data.authorized,sampledAt));
      frequencies.set(d.id,(frequencies.get(d.id)||0)+1);
    }
    const timing=d=>times.get(d);
    const unique=d=>typeof d.id==='string'&&/^[a-f0-9]{8}(?:[a-f0-9]{8})?$/.test(d.id)&&frequencies.get(d.id)===1;
    const idleLabel=d=>{
      const {valid,left}=timing(d);
      if(!valid)return '待核对';
      if(d.role==='edit')return '不适用';
      return left===0?'0 小时 · 已到期，撤权待核':'约 '+left+' 小时';
    };
    const grantLabel=d=>{
      if(d.revoked===true)return '已撤销';
      const {valid,left}=timing(d);
      return valid&&unique(d)&&left!==0?'已授权':'待核对';
    };
    const pending=el('div');
    const revoke=d=>review(ctx,host,'撤销设备访问',text(d.name||d.dev)+' · '+text(d.id)+' 将失去当前访问授权。',async()=>{
      const result=await mutation(ctx,'/api/lock/revoke',{id:d.id});
      if(result?.revoked!==1)throw Error('未确认唯一设备撤销，请刷新列表');
      let confirmed=false;
      try{
        const fresh=await request(ctx,'/api/lock/devices');
        confirmed=Array.isArray(fresh.items)&&!fresh.items.some(x=>x.id===d.id);
      }catch{}
      await reload();
      return {msg:confirmed?'已撤销 1 台并回读设备列表':'服务端报告撤销 1 台，列表回读待核对'};
    });
    const prune=()=>review(ctx,host,'清理历史授权','将按服务端规则合并重复设备，清理30天未活跃的授权。',async()=>{
      const r=await mutation(ctx,'/api/lock/devices',{action:'prune',days:30});
      if(ctx.signal?.aborted)return;
      const fresh=(await reload())?.authorized;
      const remaining=fresh?.items;
      // Never repeat a write to resolve a missing receipt. A concurrent grant
      // or changed short identifier also requires a fresh review.
      if(r?.ok!==true||!Number.isSafeInteger(r.removed)||r.removed<0||
         data.authorized?.ok!==true||!Array.isArray(data.authorized.items)||!all.every(unique)||
         fresh?.ok!==true||!Array.isArray(remaining)||all.length-remaining.length!==r.removed||
         new Set(remaining.map(d=>d.id)).size!==remaining.length||
         !remaining.every(d=>all.some(prior=>prior.id===d.id&&prior.role===d.role)))
        return {tone:'error',msg:'清理结果待核对，请刷新设备列表后再操作'};
      return {msg:'本次清理 '+r.removed+' 条设备授权'};
    });
    const wrap=el('div',{class:'fy-stack'},data.errors.length?notice(data.errors.join('；')):null,
      panel('已授权设备','撤销后，该设备需要重新认证。',
        metric('只读空闲期限',limit===null?'待核对':limit+' 小时','含周末和休市日，剩余小时向上取整，以读取时为准。'),
        !Array.isArray(data.authorized?.items)?notice('未能核对授权设备'):table([
          ['设备',d=>text(d.name||d.dev)],['设备标识',d=>unique(d)?d.id:'标识待核对'],['身份',d=>d.role==='edit'?'编辑':d.role==='view'?'只读':'待核对'],
          ['最近活跃',d=>date(timing(d).ts)],['网络',d=>text(d.ip)],['空闲剩余',idleLabel],['状态',grantLabel],
          ['操作',d=>locked?'只读':!unique(d)?'标识待核对':action('撤销',()=>revoke(d),'danger')]
        ],all),
        el('div',{class:'fy-toolbar'},action('刷新设备',reload),locked?null:action('清理30天未活跃授权',prune))),
      panel('正在访问','来自当前服务端的在线设备台账。',!Array.isArray(data.online?.items)?notice('在线记录暂不可读'):
        table([['设备',d=>text(d.name||d.dev)],['身份',d=>text(d.role)],['活跃时刻',d=>date(d.at||d.ts)],['设备ID',d=>text(d.id)]],online)));
    const decide=(d,allow)=>review(ctx,host,allow?'允许只读访问':'拒绝访问申请',
      text(d.name||d.ip)+' · '+date(d.ts)+(allow?' 将可访问公开行情与研究结果，不能查看私人资产或修改配置。':' 的本次访问申请将被拒绝。'),async()=>{
        const r=await mutation(ctx,'/api/lock/pending-approve',{req:d.req,allow,expectedTs:d.ts,expectedName:d.name});
        if(r?.state!==(allow?'allowed':'denied')||r.name!==d.name)throw Error('审批结果与请求不符，请重新读取');
        const verified=await loadPending(d.req);
        if(!ctx.signal?.aborted)await reload();
        return {msg:(allow?'已允许只读访问':'已拒绝申请')+(verified?'，已回读待处理列表':'，待核对申请列表')};
      });
    const pendingButton=action('读取访问申请',()=>loadPending());
    async function loadPending(previous,passive=false){
      pendingShown=true;pendingButton.disabled=true;
      try{
        const r=await listPending(passive);if(ctx.signal?.aborted)return false;
        if(!Array.isArray(r.list)||!Array.isArray(r.recent)||r.stats?.pending!==r.list.length||
           new Set(r.list.map(d=>d?.req)).size!==r.list.length||
           r.list.some(d=>typeof d?.req!=='string'||!/^[a-f0-9]{24}$/.test(d.req)||typeof d.name!=='string'||!d.name||
             !Number.isSafeInteger(d.ts)||d.ts<=0||!Number.isFinite(new Date(d.ts).getTime()))||
           Object.keys(stats).some(k=>!Number.isSafeInteger(r.stats[k])||r.stats[k]<0)||
           r.recent.some(d=>!d||!Object.hasOwn(stats,d.state)||d.state==='pending'||
             typeof d.name!=='string'||!d.name||typeof d.at!=='string'||!d.at.trim()))throw Error('申请统计与清单未能核对');
        pending.replaceChildren(
          notice(Object.entries(stats).map(([k,name])=>name+' '+(Number.isSafeInteger(r.stats[k])?r.stats[k]:'未知')).join(' · ')),
          r.list.length?el('div',{class:'fy-list'},r.list.map(d=>el('article',{class:'fy-item'},el('strong',{},d.name||'新设备'),
            el('span',{},text(d.ip)+' · '+date(d.ts)),
            locked?null:el('div',{class:'fy-toolbar'},action('允许',()=>decide(d,true),'primary'),action('拒绝',()=>decide(d,false),'danger'))))):empty('没有待处理的访问申请'),
          el('h3',{},'最近处理'),table([['设备',d=>text(d.name)],['结果',d=>stats[d.state]||'未知'],['处理时间',d=>text(d.at)]],r.recent));
        return !r.list.some(x=>x.req===previous);
      }catch(e){failure(pending,e);return false;}finally{pendingButton.disabled=false;}
    }
    if(pendingShown)void loadPending(undefined,true);
    wrap.append(panel('新设备申请','只读设备输入正确口令后，仍需要你明确放行。',pendingButton,pending));
    return wrap;
  }));return host;
}
// Only render an already masked identifier. Snapshot disagreement is
// neither proof of removal nor permission to show a raw identifier.
function recoveryReadout(phone,status){
  if(phone?.ok!==true||typeof phone.bound!=='boolean'||phone.ownershipVerified!==false)return null;
  if(status&&(phone.bound!==status.hasBoundPhone||phone.masked!==status.boundPhone))return null;
  if(!phone.bound)return phone.masked===null?'未绑定':null;
  if(typeof phone.masked!=='string'||!/^\d{3}\*{2,10}\d{2}$/.test(phone.masked))return null;
  return phone.masked;
}
function security(ctx,preview=ctx.readOnlyPreview) {
  if(!editor(ctx))return privateView();
  return settingsRead(ctx,async()=>{
    const [status,phone]=await Promise.all([request(ctx,'/api/lock/status'),request(ctx,'/api/lock/phone')]);
    if(status?.role!=='edit'||phone?.ok!==true)throw Error('需要当前设备的编辑授权才能读取访问安全设置。');
    return {status,phone};
  },({status,phone})=>{
    const host=el('div',{class:'fy-stack'});
    const recovery=recoveryReadout(phone,status);
    const masked=metric('找回标识',recovery??'找回标识待核对',
      phone.ownershipVerified===false?'未验证号码归属 · 无短信验证':'号码归属待核对 · 无短信验证');
    masked.setAttribute('data-recovery-phone-status','true');
    const viewSet=metric('只读口令',status.hasViewPassword===true?'已设置':status.hasViewPassword===false?'未设置':'待核对');
    host.append(el('div',{class:'fy-metrics'},metric('当前身份','编辑'),metric('编辑口令',status.hasPassword===true?'已设置':status.hasPassword===false?'未设置':'待核对'),viewSet,masked));
    if(preview)return host;
    const secret=(name,attrs={})=>input(name,'','password',{required:true,minlength:4,maxlength:200,autocomplete:'new-password',...attrs});
    if(typeof status.hasPassword!=='boolean'){
      host.append(notice('口令状态待核对，请刷新后重试。'));return host;
    }
    if(!status.hasPassword){
      host.append(settingForm(ctx,{title:'创建编辑口令',controls:[field('新的编辑口令',secret('password')),
        field('初始化凭证（按部署要求填写）',secret('setupToken',{required:false,minlength:32,maxlength:256,autocomplete:'off'}))],save:async values=>{
        await mutation(ctx,'/api/lock/setup',{role:'edit',password:values.get('password'),...(values.get('setupToken')?{setupToken:values.get('setupToken')}:{})});
        ctx.passwordCreated?.();ctx.logout('首次口令已创建，请使用新口令登录。');return '已创建口令。';
      }}));
      return host;
    }
    const challenge=purpose=>{
      const otp=challengeFor(ctx,purpose);
      otp.element.hidden=!ctx.state?.feishuSecReady||status.local===true;
      return otp;
    };
    // The server rechecks the live policy. If a channel was just enabled on a
    // different device, reveal the challenge here without dropping this draft.
    async function guarded(path,body,otp){
      const grant=otp.take();
      try{return await mutation(ctx,path,{...body,...(grant?{otpToken:grant}:{})});}
      catch(error){if(error.body?.code==='OTP_REQUIRED')otp.element.hidden=false;throw error;}
    }
    for(const role of ['edit','view']){
      const label=role==='edit'?'编辑':'只读';
      const otp=challenge('change-password');
      host.append(settingForm(ctx,{title:'更换'+label+'口令',
        confirmText:'确认更换'+label+'口令？已有的'+label+'设备授权可能失效。',
        controls:[confirmPassword(),field('新的'+label+'口令',secret('newPassword')),
          field('再次输入新口令',secret('repeat')),otp.element],cancel:otp.clear,save:async values=>{
          if(values.get('newPassword')!==values.get('repeat'))throw Error('两次输入的新口令不一致。');
          const result=await guarded('/api/lock/change',{role,password:values.get('password'),newPassword:values.get('newPassword')},otp);
          if(ctx.signal?.aborted)return;
          if(result?.ok!==true||result.role!==role||result.purpose!=='change-password'||typeof result.unchanged!=='boolean')throw Error('未取得密码更新回执。');
          if(role==='edit'){ctx.logout('编辑口令已更换，请重新登录。');return '口令已更换。';}
          const latest=await request(ctx,'/api/lock/status');
          if(latest.role!=='edit'||latest.hasViewPassword!==true)throw Error('未能读回只读口令的设置状态。');
          if(!ctx.signal?.aborted)viewSet.querySelector('strong').textContent='已设置';
          return result.unchanged?'只读口令与已保存值一致。':'只读口令已更新。';
        }}));
    }
    if(recovery===null){
      host.append(notice('绑定结果缺失、冲突或未脱敏。请重新读取后再操作。'));
    }else{
      const phoneMode=select('action',[['bind',phone.bound?'换绑找回标识':'绑定找回标识'],['unbind','解除绑定']],'bind');
      const number=input('phone','','tel',{required:true,maxlength:32,autocomplete:'off'});
      const otp=challenge('bind-phone');
      let bound=phone.bound;
      const syncMode=()=>{number.disabled=phoneMode.value==='unbind';number.required=!number.disabled;phoneMode.options[1].disabled=!bound;};
      syncMode();phoneMode.addEventListener('change',syncMode);
      const phoneForm=settingForm(ctx,{title:'找回手机号',description:'号码用于账户找回身份匹配。无短信验证：本系统不向该号码发送短信验证码；验证码（如需）通过已配置的私密飞书投递，绑定操作无法验证手机所有权。',
        controls:[field('操作',phoneMode),field('新的手机号',number),confirmPassword(),otp.element],
        cancel:()=>{otp.clear();syncMode();},save:async values=>{
          const action=values.get('action');
          const r=await guarded('/api/lock/bind-phone',{action,password:values.get('password'),
            ...(action==='bind'?{phone:values.get('phone')}:{})},otp);
          const [session,now]=await Promise.all([request(ctx,'/api/lock/status'),request(ctx,'/api/lock/phone')]);
          const confirmed=session?.role==='edit'?recoveryReadout(now,session):null;
          if(recoveryReadout(r)===null||r.bound!==(action==='bind')||confirmed===null||now.bound!==r.bound||now.masked!==r.masked)
            throw Error('找回标识读回不一致，请刷新后核对。');
          if(!ctx.signal?.aborted){bound=now.bound;masked.querySelector('strong').textContent=confirmed;phoneMode.options[0].textContent=bound?'换绑找回标识':'绑定找回标识';}
          return bound?'已读回脱敏找回标识。':'找回标识已解除绑定。';
        }});
      phoneForm.setAttribute('id','recoveryPhoneForm');
      host.append(phoneForm);
      if(globalThis.location?.hash==='#/settings/security?focus=recovery-phone')
        requestAnimationFrame(()=>{
          if(!ctx.signal?.aborted&&phoneForm.isConnected)phoneForm.scrollIntoView({block:'center'});
        });
    }
    const role=select('role',[['view','只读观看'],['edit','编辑管理']],'view');
    const codeBox=notice('');
    role.setAttribute('aria-label','授权身份');
    codeBox.dataset.deviceGrant='hidden';
    let version=0,expiry=null,confirmation=null;
    const hide=()=>{
      version++;
      clearTimeout(expiry);
      codeBox.textContent='';
      codeBox.dataset.deviceGrant='hidden';
      confirmation?.remove();
      confirmation=null;
    };
    role.addEventListener('change',hide);
    host.append(panel('另一台设备登录','授权码五分钟内有效，可使用一次。',field('授权身份',role),
      action('生成一次性授权码',()=>{
        hide();
        const requestedRole=role.value,issuedVersion=version;
        const label=requestedRole==='edit'?'编辑':'只读';
        const current=()=>issuedVersion===version&&role.value===requestedRole&&!ctx.signal?.aborted&&
          host.isConnected&&confirmation?.isConnected;
        confirmation=review(ctx,host,'生成设备授权码','将签发'+label+'授权码。',async()=>{
          if(!current())throw Error('授权身份已变更，请重新确认。');
          const start=performance.now();
          const r=await mutation(ctx,'/api/auth/code',{role:requestedRole});
          if(!current())return {msg:'授权请求已结束，原回执已隐藏。'};
          if(r?.ok!==true||r.role!==requestedRole||r.expMin!==5||typeof r.code!=='string'||!/^[1-9]\d{5}$/.test(r.code))
            throw Error('授权回执的身份、有效期或格式不符，未显示授权码。');
          const remaining=r.expMin*60000-(performance.now()-start);
          if(!(remaining>0))throw Error('授权码已过期，请重新生成。');
          codeBox.textContent=label+'临时授权码 '+r.code+' · 自签发起 '+r.expMin+' 分钟内有效';
          codeBox.dataset.deviceGrant='visible';
          expiry=setTimeout(hide,remaining);
          return {msg:'设备授权码已生成'};
        });
      }),codeBox,action('隐藏授权码',hide,'quiet')));
    ctx.signal?.addEventListener('abort',hide,{once:true});
    window.addEventListener('pagehide',hide,{signal:ctx.signal});
    return host;
  });
}
function sourceTools(ctx) {
  if(!editor(ctx)||ctx.auth?.role!=='edit')return privateView();
  const allowed=ctx.auth.editableFiles;
  if(!Array.isArray(allowed)||!allowed.length||new Set(allowed).size!==allowed.length||
     allowed.some(f=>typeof f!=='string'||!/^(?:public\/(?:nova\/)?)?[a-zA-Z0-9_-]+\.(?:js|mjs|html|css|svg|json)$/.test(f)))
    return panel('受控源文件','未取得有效许可清单，请重新登录后核对。');
  const files=[...allowed].sort((a,b)=>Number(b==='public/nova/app.js')-Number(a==='public/nova/app.js'));
  const host=el('div',{class:'fy-stack'});
  const file=select('source-file',files.map(f=>[f,f==='public/index.html'?'历史页面 · public/index.html':f.startsWith('public/nova/')?'当前系统 · '+f.slice(12):f]),files[0]),content=el('textarea',{class:'fy-input fy-code-input',rows:24,spellcheck:'false','aria-label':'源文件内容'}),status=notice('选择文件后读取。');let loaded='',loadedContent='',revision,generation=0,confirmationGeneration=0,exportTurn=0;
  const invalidateReview=()=>{generation++;confirmationGeneration++;host.querySelector('[data-operation-review]')?.remove();};
  content.addEventListener('input',()=>{generation++;status.textContent=host.querySelector('[data-operation-review]')?'草稿已变化；现有确认只保存预览时的版本，新草稿仍需重新预览。':'内容已修改，请重新预览后保存。';});
  const read=async()=>{invalidateReview();const turn=generation,selected=file.value;try{const r=await request(ctx,'/api/source?file='+encodeURIComponent(selected));if(ctx.signal?.aborted||turn!==generation||file.value!==selected)return;if(r.file!==selected||typeof r.content!=='string'||!/^[a-f0-9]{64}$/.test(r.revision||''))throw Error('源文件回执与本次选择不一致，请重新读取。');loaded=r.file;revision=r.revision;loadedContent=r.content;content.value=loadedContent;status.textContent='已读取 '+loaded;}catch(e){if(!ctx.signal?.aborted&&turn===generation)status.textContent=e.message;}};
  file.addEventListener('change',()=>{invalidateReview();loaded=loadedContent=content.value='';revision=undefined;status.textContent='文件已切换，请重新读取。';});
  ctx.signal?.addEventListener('abort',()=>{invalidateReview();loaded=loadedContent=content.value='';revision=undefined;},{once:true});
  host.append(panel('受控源文件','只列出服务端允许编辑的文件。读取与修改均需要编辑身份。',el('div',{class:'fy-toolbar'},file,action('读取文件',read),action('下载已读取文件',()=>{if(!loaded)return ctx.notify('先读取文件','info');download(loaded.replaceAll('/','-'),loadedContent);}),action('下载源代码汇总',async()=>{
    try{
      const turn=++exportTurn;
      const r=await request(ctx,'/api/source-all');if(ctx.signal?.aborted||turn!==exportTurn)return;
      if(typeof r.source!=='string'||!r.source||r.size!==r.source.length||!Number.isSafeInteger(r.count)||r.count<=0||
        !Array.isArray(r.missing)||r.expectedCount!==r.count+r.missing.length||r.complete!==(r.missing.length===0))
        throw Error('源代码汇总回执不完整，未下载。');
      download(r.complete?'fayo-service-sources.txt':'fayo-service-sources-partial.txt',r.source);
      status.textContent='已导出 '+r.count+' / '+r.expectedCount+' 个原清单文件'+(r.complete?'。':'，未取得 '+r.missing.join('、'));
      ctx.notify(status.textContent,r.complete?'success':'info');
    }catch(e){if(!ctx.signal?.aborted)ctx.notify(e.message,'error');}
  })),status,content,action('预览保存',()=>{if(!loaded||loaded!==file.value||!content.value.trim())return ctx.notify('先读取当前文件并输入有效内容','error');const sourceFile=loaded,sourceContent=content.value,expectedRevision=revision,turn=confirmationGeneration;review(ctx,host,'保存 '+sourceFile,'服务端会先检查语法和版本，再备份并保存文件。修改服务源码可能影响正在运行的功能。',async()=>{if(ctx.signal?.aborted||turn!==confirmationGeneration||file.value!==sourceFile||loaded!==sourceFile)throw Error('源文件或输入已变化，原确认已失效，请重新预览。');const r=await mutation(ctx,'/api/source',{file:sourceFile,content:sourceContent,expectedRevision});
    if(!ctx.signal?.aborted&&turn===confirmationGeneration){
      if(r?.ok!==true||r.file!==sourceFile||!/^[a-f0-9]{64}$/.test(r.revision||''))throw Error('无法确认写入版本，请重新读取。');
      loadedContent=sourceContent;revision=r.revision;status.textContent=content.value===sourceContent?'已保存 '+sourceFile+' · '+text(r.time):'已保存预览时的版本；当前草稿还有未保存修改。';}return r;});},'primary')));return host;
}
function releaseTools(ctx) {
  if(!editor(ctx))return privateView();const host=el('div',{class:'fy-stack'});
  host.append(asyncRegion(ctx,()=>request(ctx,'/api/release/requests'),(data,reload)=>{
    if(!['unconfigured','local','local-readonly','synced'].includes(data.source)||!Array.isArray(data.requests)||
       data.count!==data.requests.length||new Set(data.requests.map(r=>r?.file)).size!==data.count||
       data.requests.some(r=>!r?.file||!r.status))
      return panel('发布收件箱','请求数与记录不符，请重新读取。',action('重新读取',reload));
    if(data.source==='unconfigured')return panel('发布收件箱','尚无收件箱同步记录，不能确认请求数量。',action('重新读取',reload));
    if(!data.requests.length)return panel('发布收件箱','本次已读取，暂无发布请求。',
      notice('当前服务版本 '+text(data.onlineVer)+' · '+(data.source?.startsWith('local')?'本地收件箱':'同步时刻 '+date(data.syncedAt))),action('重新读取',reload));
    if(data.source==='local-readonly')return panel('发布收件箱','仅显示本地记录，待同步后方可核对发布权限。',
      table([['请求',r=>text(r.summary||r.file)],['状态',r=>text(r.status||r.stage)],['文件',r=>text(r.file)]],data.requests),action('重新读取',reload));
    const requests=arr(data.requests),picked=new Set();const rows=requests.map(row=>{const check=input('release-'+row.file,'','checkbox',{'aria-label':'选择发布请求 '+text(row.summary||row.file)});check.addEventListener('change',()=>{host.querySelector('[data-operation-review]')?.remove();if(check.checked)picked.add(row.file);else picked.delete(row.file);});return{...row,check};});
    const stage=select('stage',[['pending','待处理'],['verified','已复核'],['rejected','拒绝'],['published','已发布']],'verified');
    const detail=input('detail','','text',{placeholder:'处理说明或发布版本'});
    const invalidate=()=>host.querySelector('[data-operation-review]')?.remove();
    stage.addEventListener('change',invalidate);detail.addEventListener('input',invalidate);
    return el('div',{class:'fy-stack'},panel('发布收件箱','正式部署仅限 WorkBuddy。选择请求后可核对处理流程，确认前不会提交。',el('div',{class:'fy-metrics'},metric('请求数',fmt(requests.length,0)),metric('当前服务版本',text(data.onlineVer)),metric('同步时刻',date(data.syncedAt))),table([['选择',r=>r.check],['请求',r=>text(r.summary||r.title||r.file)],['状态',r=>text(r.status||r.stage)],['来源',r=>text(r.space||r.from)],['文件',r=>text(r.file)]],rows),el('div',{class:'fy-toolbar'},action('重新读取',reload),action('发布所选请求',()=>{if(!picked.size)return ctx.notify('先选择发布请求','info');
      if(requests.some(r=>picked.has(r.file)&&(r.status!=='pending'||r.statusConflict===true)))
        return ctx.notify('所选请求已处理或状态待核，请重新读取后只选择待处理项','info');
      const files=[...picked];review(ctx,host,'提交 '+files.length+' 个发布请求',files.join('、')+'。服务端将交给受控发布执行者处理；提交请求不等于已经上线。',async()=>{const response=await mutation(ctx,'/api/release/publish',{files,force:false},reload);return{msg:response.queued?'已加入发布队列，尚未确认上线':response.msg||'发布流程已提交，请核对实际回执。'};});},'primary')),el('div',{class:'fy-form-grid'},field('处理阶段',stage),field('处理说明',detail)),action('更新所选处理阶段',()=>{if(!picked.size)return ctx.notify('先选择请求','info');const files=[...picked],nextStage=stage.value,nextDetail=detail.value,nextLabel=stage.selectedOptions[0].textContent;review(ctx,host,'更新处理阶段','将 '+files.join('、')+' 标记为 '+nextLabel+'。说明：'+(nextDetail||'未填写')+'。标记已发布可能触发原有回执和复核。',async()=>{for(const file of files)await mutation(ctx,'/api/release/update',{file,stage:nextStage,detail:nextDetail});await reload();return{msg:'请求状态已更新'};});})),panel('最近一次发布','真实发布信息以业务服务回执为准。',data.lastRelease?el('dl',{class:'fy-detail-grid'},Object.entries(data.lastRelease).filter(([key,value])=>['version','ver','time','at','status','summary','sha','commit'].includes(key)&&typeof value!=='object').map(([key,value])=>el('div',{},el('dt',{},key),el('dd',{},text(value))))):empty('尚无发布回执')));
  }));return host;
}
function accountEventTime(row) {
  const at=row.timestamp??row.executionAt??row.t??row.fillEvidence?.executionAt;
  return at==null?text(row.tradeDate):date(at);
}
function authority(ctx) {
  if(!editor(ctx))return privateView();
  const host=el('div',{class:'fy-stack'}),account=select('accountId',[['pool','策略跟踪主账户'],['pre','机会预选主账户']],'pool');
  const output=el('div'),status=notice('选择账户后读取。'),policyInputs={};let current=null,generation=0,preview=null;
  const fields=[['maxPositionPct','单票仓位上限 %',100],['maxGrossExposurePct','总仓位上限 %',100],['maxSectorPct','行业仓位上限 %',100],['maxStrategyPct','策略仓位上限 %',100],['maxConsecutiveLosses','连续亏损暂停次数',1000],['maxDrawdownPausePct','收盘回撤暂停 %',100],['maxDailyLossPausePct','收盘单日亏损暂停 %',100]];
  const plan=()=>({accountId:account.value,generation});
  const live=p=>!ctx.signal?.aborted&&p.accountId===account.value&&p.generation===generation;
  const ensure=p=>{if(!live(p))throw Error('账户或文件已变更，请重新读取并预检。');};
  const call=async(p,action,extra={})=>{
    ensure(p);
    const path='/api/research/order-account';
    let r;
    if(!ctx.accountProjection){
      r=await request(ctx,path,{method:'POST',body:{accountId:p.accountId,action,...extra}});
    }else{
      if(!['read','audit','reconcile','risk-evidence-status'].includes(action))throw Error('隔离预览只允许查询，不导入或修改账户。');
      const query=new URLSearchParams({accountId:p.accountId,view:action,...extra.query});
      if(action==='audit')query.set('afterSequence',String(extra.pagination.afterSequence));
      r=await request(ctx,path+'?'+query);
    }
    ensure(p);
    return paperAuthorityResult(r,p.accountId);
  };
  // A mutation receipt alone cannot establish that the selected account
  // still points at the same persisted version. Never replay a lost write.
  async function verifyChange(p,receipt,revision,checkSnapshot=null){
    ensure(p);
    readTurn++;
    resetCoverage();
    previewTurn++;
    if(!checkSnapshot)evidenceOutput.replaceChildren();
    preview=null;
    importButton.disabled=true;
    if(!Number.isSafeInteger(revision)||receipt?.revision!==revision||
       typeof receipt.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(receipt.fingerprint))
      throw Error('未确认账户写入版本，请重新读取，勿重复提交。');
    if(checkSnapshot)checkSnapshot(receipt);
    const fresh=await call(p,'read');
    if(fresh.revision!==revision||fresh.fingerprint!==receipt.fingerprint){
      current=null;for(const node of Object.values(policyInputs))node.value='';output.replaceChildren();status.textContent='账户版本已变化，请重新读取。';
      throw Error('保存回执与最新账户版本不一致，请重新核对，勿重复提交。');
    }
    if(checkSnapshot)checkSnapshot(fresh);
    const reconciliation=await call(p,'reconcile');
    if(reconciliation.accountRevision!==revision)throw Error('账务核验版本已变化，请重新读取。');
    if(show(fresh,reconciliation).state==='unknown')throw Error('保存后核验回执未匹配，请重新读取，勿重复提交。');
    status.textContent=p.accountId+' · 已回读账户版本 '+revision;
  }
  let readTurn=0;
  async function audit(afterSequence=0,cursor=null){
    const p=plan(),turn=++readTurn;
    output.replaceChildren();status.textContent='正在核验拒单记录…';
    try{
      const result=await call(p,'audit',{pagination:{limit:100,afterSequence}});
      if(!live(p)||turn!==readTurn)return;
      const {events:rows,total,head}=result;
      const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
      if(cursor&&(cursor.total!==total||cursor.head!==head))
        throw Error('拒单记录已变化，请从首页重新读取。');
      if(result.verified!==true||!Array.isArray(rows)||!Number.isSafeInteger(total)||total<afterSequence||
        rows.length!==Math.min(100,total-afterSequence)||(total===0?head!==null:!digest(head))||
        rows.some((r,i)=>r?.sequence!==afterSequence+i+1||!digest(r.fingerprint)||
          (i?r.previousHash!==rows[i-1].fingerprint:afterSequence===0?r.previousHash!==null:!digest(r.previousHash))||
          !Array.isArray(r.reasonCodes)||!r.reasonCodes.length||r.reasonCodes.some(code=>typeof code!=='string'||!code.trim()))||
        (rows.length&&afterSequence+rows.length===total&&rows.at(-1).fingerprint!==head)||
        (cursor&&cursor.boundary!==(cursor.forward?rows[0]?.previousHash:rows.at(-1)?.fingerprint)))
        throw Error('审计记录未核实，请重新读取。');
      output.replaceChildren(notice('审计记录 '+total+' 条 · 本页 '+rows.length+' 条'),
        table([['序号',r=>text(r.sequence)],['时间',r=>date(r.at)],
        ['操作',r=>r.action==='settle'?'权益结算':r.action==='submit'?'提交委托':r.action==='fill'?'模拟成交':text(r.action)],
        ['资产',r=>text(r.request?.symbol)],
        ['委托',r=>text(r.request?.orderId)],['原交易日',r=>text(r.request?.tradeDate)],['原因',r=>arr(r.reasonCodes).join(' · ')||'未知'],
        ['策略版本',r=>text(r.policyVersion)],['账户版本',r=>text(r.accountRevision)],['证据指纹',r=>el('code',{style:'overflow-wrap:anywhere'},text(r.fingerprint))]],rows));
      if(afterSequence>0)output.append(action('上一页审计',()=>audit(Math.max(0,afterSequence-100),{total,head,forward:false,boundary:rows[0].previousHash})));
      if(afterSequence+rows.length<total)output.append(action('下一页审计',()=>audit(afterSequence+rows.length,{total,head,forward:true,boundary:rows.at(-1).fingerprint})));
      status.textContent='已读取拒单审计';
    }catch(error){
      if(!live(p)||turn!==readTurn)return;
      status.textContent=error.message;
      output.replaceChildren(action('从首页重读审计',()=>audit()));
    }
  }
  const show=(data,reconciliation)=>{
    const root=data.account||{},positions=Object.entries(root.positions||{}).map(([symbol,item])=>({symbol,...item,readout:authorityPositionReadout(item)})),orders=Object.values(data.orders||{});
    const receipt=reconciliation?.positionReadout;
    const availability=receipt&&reconciliation.accountRevision===data.revision&&reconciliation.checkedAt===receipt.checkedAt
      ?authorityAvailability(data,receipt):null;
    const matched=!!availability;
    // Even an unreconciled position snapshot renders the policy inputs.
    // Remember only those displayed limits for concurrent-edit detection.
    // Position and cash verification still require a matching receipt.
    current={riskPolicy:{...data.riskPolicy}};
    const safety=authorityReconciliationReadout(matched?reconciliation:null);
    const safetySummary=el('div',{'data-authority-reconciliation':safety.state},notice('账务核验：'+safety.label+'；'+safety.exposure+'。'),
      el('p',{},safety.corporate),...safety.reasons.map(reason=>el('p',{},reason)),
      el('small',{},matched?'绑定原账户版本 '+data.revision+'；内部范围核验不代表独立券商对账。':'尚无同一账户版本的核验回执，不能沿用旧状态。'));
    const available=(r,key)=>{const value=availability?.positions.get(r.symbol)?.[key];return value==null?'待核验':fmt(value,0);};
    const rules=matched&&reconciliation.ruleExplanation?.checkedAt===availability.checkedAt
      ?authorityRuleReadout(reconciliation.ruleExplanation):null;
    const cashVerified=safety.state==='consistent'&&reconciliation.cashReconciled===true&&
      [reconciliation.reservedCash,reconciliation.availableCash].every(v=>Number.isFinite(v)&&v>=0);
    const ruleDetails=el('details',{class:'fy-details','data-rule-explanation':true},el('summary',{},'制度依据与未验范围'),
      notice('制度影子参考；不授予审批、通知或交易权限，原行情、风控及权限门禁继续独立生效。'),
      rules?el('div',{class:'fy-stack'},el('p',{},'核验时点 '+date(rules.checkedAt)+' · 适用观察日 '+rules.asOf),
        el('p',{},'价格笼子：'+rules.availability.priceCage+'；上市阶段：'+rules.availability.listingStage+'；盘后：'+rules.availability.afterHours),
        rules.evidence.map(row=>el('details',{class:'fy-details'},el('summary',{},row.exchange+' · '+row.ruleId+' · '+row.status),
          el('p',{},'条款 '+(row.clauses.join('、')||'待核验')+' · 实施 '+row.effectiveFrom+' · 已审至 '+row.reviewedThrough),
          el('p',{},'适用范围 '+row.scope),el('p',{},'原件首次观察 '+date(row.observedAt)),
          row.sourceUrl?el('a',{href:row.sourceUrl,target:'_blank',rel:'noopener noreferrer'},'查看交易所官方原件'):notice('官方来源链接待核验'),
          el('p',{},'官方原件字节 SHA-256：',el('code',{style:'overflow-wrap:anywhere'},row.sourceSha256||'未知')),
          el('p',{},'原消费者 '+(row.originalConsumers.join('、')||'待核验')))),
        rules.total>rules.evidence.length?notice('显示前 '+rules.evidence.length+' / '+rules.total+' 项；其余依据未在此展开。'):null):notice('此服务尚无可核对的制度影子回执；不推断逐证券适用或放行。'));
    const batches=r=>r.readout.lots===null?'批次未知':el('details',{},el('summary',{},r.readout.lots.length+' 批'),
      r.readout.lots.map(lot=>el('p',{},text(lot.buyDate)+' · '+fmt(lot.quantity,0)+' 股 · 剩余成本 '+yuan(lot.cost)+' · 原费用已计入成本')));
    const holdings=table([['资产',r=>action(r.symbol,()=>ctx.selectStock(r.symbol),'text')],['股数',r=>fmt(r.readout.quantity,0)],['剩余成本',r=>yuan(r.readout.cost)],['持仓批次',batches],['当前可卖',r=>available(r,'sellableQuantity')],['批次预留',r=>available(r,'lotReservedQuantity')],['未完成卖单',r=>available(r,'pendingSellQuantity')],['扣预留可用',r=>available(r,'availableQuantity')]],positions);
    // Keep stock identity and cents readable on narrow screens. The existing
    // wrapper scrolls locally; no column or backend holding is discarded.
    const holdingsTable=holdings.querySelector('table');
    if(holdingsTable){holdingsTable.style.minWidth='840px';holdingsTable.style.tableLayout='auto';for(const cell of holdingsTable.querySelectorAll('th,td'))cell.style.whiteSpace='nowrap';}
    output.replaceChildren(safetySummary,el('div',{class:'fy-metrics','data-authority-cash':cashVerified?'verified':'unknown'},metric('账户现金',yuan(root.cash)),
      metric('买单冻结含费',cashVerified?yuan(reconciliation.reservedCash):'待核验'),metric('扣冻结后现金',cashVerified?yuan(reconciliation.availableCash):'待核验'),metric('快照版本',fmt(data.revision,0)),metric('持有资产',fmt(positions.filter(p=>number(p.quantity)>0).length,0)),metric('账务事件',fmt(arr(root.events).length,0))),
      holdings,
      availability?notice('原账务核验 '+availability.tradeDate+' · '+date(availability.checkedAt)+'；数量已扣对应预留，申报仍须原授权与风控核验。'):
        notice('可卖数量未知：尚无同快照、当日账务核验回执；不沿用上次账务缓存作为当前可卖。'),
      notice('剩余批次成本包含已归属的买入费用；缺成本或批次数量不一致时显示未知。可卖权限以当前日期的原账务核验为准。'),
      el('h3',{},'委托状态'),table([['订单',r=>text(r.order?.orderId)],['原交易日',r=>text(r.order?.tradeDate)],['资产',r=>text(r.order?.symbol)],['方向',r=>text(r.order?.side)],['委托限价',r=>yuan(r.order?.limitPrice)],['状态',r=>text(r.state?.status||r.state?.phase)],['剩余数量',r=>fmt(r.state?.remainingQuantity,0)]],orders),
      el('h3',{},'账户事件'),table([['原交易日',r=>text(r.tradeDate)],['成交时间',accountEventTime],['方向',r=>text(r.side)],['资产',r=>text(r.symbol)],['数量',r=>fmt(r.quantity,0)],['成交价',r=>yuan(r.price)],['手续费',r=>yuan(r.fee)]],arr(root.events)),ruleDetails);
    const settled=data.corporateEvents;
    if(Array.isArray(settled)&&settled.length){
      const receipts=table([['证券',r=>text(r.symbol)],['类型',r=>text(r.kind)],['生效日',r=>text(r.effectiveDate)],
        ['现金变动',r=>yuan(r.cashDelta)],['股数变动',r=>fmt(r.shareDelta,0)],['成本变动',r=>yuan(r.basisDelta)],
        ['提供方',r=>text(r.provider)],['原始记录',r=>text(r.sourceRecordId)],['公布时间',r=>date(r.publishedAt)],
        ['事件编号',r=>text(r.eventId)],['入账版本',r=>text(r.accountRevision)],
        ['请求指纹',r=>el('code',{style:'overflow-wrap:anywhere'},text(r.requestHash))]],settled);
      receipts.querySelector('table').style.minWidth='1380px';
      output.append(el('details',{class:'fy-details','data-settlement-history':true},
        el('summary',{},'权益结算凭据 · '+settled.length+' 条'),notice('模拟账户导入记录，未经外部核验。'),receipts));
    }
    for(const [key]of fields)policyInputs[key].value=data.riskPolicy?.[key]??'';
    return safety;
  };
  const read=async()=>{const p=plan(),turn=++readTurn;current=null;for(const node of Object.values(policyInputs))node.value='';output.replaceChildren();status.textContent='正在读取主账户…';try{const data=await call(p,'read');if(!live(p)||turn!==readTurn)return;let reconciliation=null;
    try{reconciliation=await call(p,'reconcile');}catch{if(!live(p)||turn!==readTurn)return;}
    if(!live(p)||turn!==readTurn)return;const safety=show(data,reconciliation);status.textContent=safety.state==='consistent'?'主账户已读取 · 原始账务与委托相互核对。':
      safety.state==='restricted'?'主账户已读取 · 已限制新增风险，请查看原核验原因。':safety.state==='mismatch'?'主账户已读取 · 账务核验异常，请查看原核验原因。':'主账户已读取 · 账务核验未知，请核对当前版本。';
  }catch(error){if(live(p)&&turn===readTurn)status.textContent=error.message;}};
  account.addEventListener('change',()=>{generation++;preview=null;current=null;output.replaceChildren();for(const node of Object.values(policyInputs))node.value='';status.textContent='账户已切换，请重新读取；尚未发起任何账户写入。';});
  host.append(panel('权威账务工作台','这是既有模拟订单与资金的同一份权威快照，和研究预演账户分开。',el('div',{class:'fy-toolbar'},account,action('读取账户',read,'primary'),action('读取拒单审计',()=>audit())),status,output));
  const policyFields=fields.map(([key,label,max])=>{const node=input(key,'','number',{min:key==='maxConsecutiveLosses'?1:0.01,max,step:key==='maxConsecutiveLosses'?1:0.01});policyInputs[key]=node;return field(label,node,'留空表示该项未配置');});
  host.append(form('统一新增仓位边界','保存前读取当前账户版本；账户已变化时，服务端拒绝覆盖。',policyFields,'预览风险配置',async values=>{
    const p=plan(),rendered=current,displayed=rendered?.riskPolicy||{},before=await call(p,'read');
    const riskPolicy={...before.riskPolicy,version:'fayo-risk-'+Date.now()};
    let changed=false;
    for(const [key]of fields){
      const raw=String(values.get(key)||'').trim();
      const value=raw?Number(raw):null,original=displayed[key]??null;
      if(value===original)continue;
      if(rendered&&(before.riskPolicy?.[key]??null)!==original)throw Error('该风险边界已在其他设备变更，请重新读取账户后核对。');
      riskPolicy[key]=value;
      changed=true;
    }
    if(!changed)return {note:'没有需要保存的风险边界修改。'};
    if(!fields.some(([key])=>riskPolicy[key]!=null))throw Error('至少填写一项风险边界。');
    const changes=fields.filter(([key])=>(before.riskPolicy?.[key]??null)!==(riskPolicy[key]??null))
      .map(([key,label])=>label+' '+(before.riskPolicy?.[key]??'未配置')+' → '+(riskPolicy[key]??'未配置'));
    const draft=fields.map(([key])=>String(values.get(key)??''));
    review(ctx,host,'保存账户风险边界','目标 '+p.accountId+' · 版本 '+before.revision+' · '+changes.join('，')+'。不会创建或成交任何委托。',async()=>{ensure(p);
      if(fields.some(([key],i)=>policyInputs[key].value!==draft[i]))throw Error('参数已修改，请重新预览。');
      const result=await call(p,'configure',{configuration:{expectedRevision:before.revision,riskPolicy}});if(result.riskPolicy?.version!==riskPolicy.version||fields.some(([k])=>(result.riskPolicy?.[k]??null)!==(riskPolicy[k]??null)))
        throw Error('风险上限与预览不符，请重新核对。');
      await verifyChange(p,result,before.revision+1);return{msg:'统一风险边界已保存'};});return{note:'请在上方核对并确认。'};
  }));
  const optional=el('details',{class:'fy-details'},el('summary',{},'补充账户结算或风险凭据（可选）'));host.append(optional);
  if(ctx.readOnlyPreview){
    optional.append(el('a',{href:'/nova/index.html#/assets/authority?focus=settlement-'+account.value,
      referrerpolicy:'no-referrer',class:'btn ghost sm',onclick:event=>{
        event.currentTarget.href='/nova/index.html#/assets/authority?focus=settlement-'+account.value;
      }},'前往编辑工作区导入权益结算'));
  }
  const settlementFocus=globalThis.location?.hash?.match(/^#\/assets\/authority\?focus=(?:settlement|evidence)-(pool|pre)$/);
  if(settlementFocus){account.value=settlementFocus[1];optional.open=true;}
  const orderFocus=globalThis.location?.hash?.match(/^#\/assets\/authority\?focus=orders-(pool|pre)$/);
  if(orderFocus){account.value=orderFocus[1];read();}
  const settlementFile=input('settlement','','file',{accept:'.json,application/json'});settlementFile.addEventListener('change',()=>{generation++;preview=null;importButton.disabled=true;evidenceOutput.replaceChildren();});
  if(!ctx.readOnlyPreview)optional.append(form('权益结算凭据','导入已有的公司行为结算凭据，服务端会核对账户版本与证据。',[field('结算 JSON',settlementFile)],'预览权益结算',async()=>{
    const p=plan(),file=settlementFile.files[0];if(!file||file.size>1024*1024)throw Error('请选择1MB以内的结算凭据。');const settlement=JSON.parse(await file.text());ensure(p);const before=await call(p,'read');
    const prior=arr(before.corporateEvents).find(row=>row.eventId===settlement?.eventId);
    const summary=[file.name,p.accountId+' · 账户版本 '+before.revision,text(settlement?.symbol),text(settlement?.kind),
      '生效日 '+text(settlement?.effectiveDate),'现金变动 '+yuan(settlement?.cashDelta),'股数变动 '+fmt(settlement?.shareDelta,0),
      '成本变动 '+yuan(settlement?.basisDelta),'原始记录 '+text(settlement?.sourceRecordId),
      prior?'已有同编号事件，将核对是否重复':'待服务端核验'].join(' · ');
    review(ctx,host,'导入权益结算',summary,async()=>{
      ensure(p);if(settlementFile.files[0]!==file)throw Error('结算文件已更换，请重新预览。');
      const result=await call(p,'settle',{settlement,expectedRevision:before.revision});
      const record=checkedSettlement(result,settlement,prior);
      await verifyChange(p,result,before.revision+(prior?0:1),snapshot=>checkedSettlement(snapshot,settlement,record));
      const msg=prior?'已核对原结算记录，未重复入账':'权益结算已入账';
      output.prepend(notice(msg+' · '+settlement.symbol+' · 版本 '+record.accountRevision));
      return{msg};
    });return{note:'请在上方核对并确认。'};
  }));
  // Match only the persisted schema. Extra fields in the original file
  // are deliberately discarded by imported-risk-evidence.
  let previewTurn=0,importing=false;
  function verifyEvidence(records,snapshot){
    const matches=(r,x)=>{
      const same=k=>Object.hasOwn(x,k)&&x[k]===r[k];
      if(!x||!['schemaVersion','source','kind','provider','version','sourceRecordId','tradeDate','publishedAt','knownAt'].every(same))return false;
      if(r.kind==='previous-close')return ['observedThrough','priorEquity','priorPeak','previousEquity'].every(same);
      return r.kind==='sector'&&same('classificationAsOf')&&x.sectors&&r.sectors&&
        Object.keys(x.sectors).length===Object.keys(r.sectors).length&&
        Object.entries(r.sectors).every(([code,value])=>x.sectors[code]===value);
    };
    if(!Array.isArray(snapshot.riskEvidence)||records.some(r=>!snapshot.riskEvidence.some(x=>matches(r,x))))
      throw Error('导入版本或证据引用未确认，请重新读取账户。');
  }
  const evidenceFile=input('evidence','','file',{accept:'.json,application/json'}),evidenceOutput=el('div'),importButton=action('导入已预检证据',()=>{
    const stored=preview;if(!stored||!live(stored)||evidenceFile.files[0]!==stored.file)return ctx.notify('请先预检当前账户与文件','info');
    review(ctx,host,'导入 '+stored.records.length+' 条风险证据','目标账户 '+stored.accountId+' · 预检版本 '+stored.revision+'。证据齐备不代表允许开仓。',async()=>{ensure(stored);if(preview!==stored||evidenceFile.files[0]!==stored.file)throw Error('预检上下文已变更。');preview=null;
      previewTurn++;importing=true;
      importButton.disabled=true;
      evidenceOutput.firstElementChild.replaceWith(notice('正在核对导入与账户回读…'));
      try{
        const result=await call(stored,'import-risk-evidence-batch',{expectedRevision:stored.revision,evidenceList:stored.records});
        await verifyChange(stored,result,stored.revision+1,snapshot=>verifyEvidence(stored.records,snapshot));
        evidenceOutput.firstElementChild.replaceWith(notice(stored.accountId+' · 已导入 '+stored.imported+' 条 · 账户版本 '+result.revision));
      }catch(error){
        if(live(stored))evidenceOutput.replaceChildren(notice('导入结果未确认，请先重读账户并重新预检，勿直接重复提交。'));
        throw error;
      }finally{importing=false;}
      return{msg:'证据批次已导入'};});
  },'primary');importButton.disabled=true;
  evidenceFile.addEventListener('change',()=>{generation++;preview=null;importButton.disabled=true;evidenceOutput.replaceChildren();});
  if(!ctx.readOnlyPreview)optional.append(panel('风险证据入库','只有同一账户、同一文件的有效预检才能导入；每批1至100条。',field('证据 JSON 数组',evidenceFile),el('div',{class:'fy-toolbar'},action('预检文件',async()=>{
    if(importing)return ctx.notify("导入核对中，请稍后预检","info");
    const p=plan(),file=evidenceFile.files[0],turn=++previewTurn;try{preview=null;evidenceOutput.replaceChildren();importButton.disabled=true;if(!file||file.size>2*1024*1024)throw Error('请选择2MB以内的证据数组。');const records=JSON.parse(await file.text());if(!Array.isArray(records)||!records.length||records.length>100)throw Error('文件必须包含1至100条证据数组。');ensure(p);const before=await call(p,'read'),result=await call(p,'preview-risk-evidence-import',{expectedRevision:before.revision,evidenceList:records});ensure(p);if(turn!==previewTurn||evidenceFile.files[0]!==file)return;
      if(result.previewOnly!==true||result.paperOnly!==true||result.verifiedLive!==false||
         !Number.isSafeInteger(before.revision)||result.accountRevision!==before.revision||
         ![result.imported,result.unchanged].every(n=>Number.isSafeInteger(n)&&n>=0)||
         result.imported+result.unchanged!==records.length||!Array.isArray(result.evidenceRefs)||
         result.evidenceRefs.length!==records.length||result.evidenceRefs.some((ref,i)=>
           !ref||['kind','provider','version'].some(k=>ref[k]!==records[i][k])||typeof ref.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(ref.fingerprint)))
        throw Error('预检版本、数量或凭据引用不匹配，请重新读取。');
      if(result.imported>0){
        preview={...p,file,records,revision:result.accountRevision,imported:result.imported};
        importButton.disabled=false;
      }
      evidenceOutput.replaceChildren(notice(p.accountId+' · 版本 '+result.accountRevision+' · 预检通过 · 新增 '+result.imported+' 条 · 重复 '+result.unchanged+(result.imported?' 条 · 尚未导入':' 条 · 无需重复导入')),
        table([['类型',r=>r.kind],['提供方',r=>r.provider],['版本',r=>r.version],
          ['来源记录',(_,i)=>records[i].sourceRecordId],['交易日',(_,i)=>records[i].tradeDate],
          ['公布时间',(_,i)=>date(records[i].publishedAt)],['首次获知',(_,i)=>date(records[i].knownAt)],
          ['指纹',r=>el('code',{style:'overflow-wrap:anywhere'},r.fingerprint)]],result.evidenceRefs));}catch(error){if(live(p)&&turn===previewTurn)evidenceOutput.replaceChildren(notice(error.message));}
  }),importButton),evidenceOutput));
  const day=input('tradeDate','','date',{required:true}),symbol=input('symbol',ctx.stock||'','text',{required:true,pattern:'[0-9]{6}',maxlength:6});
  const coverage=el('div',{'role':'status'});
  let checkTurn=0;
  const resetCoverage=()=>{checkTurn++;coverage.replaceChildren();};
  for(const node of [day,symbol,account])for(const event of ['change','input'])node.addEventListener(event,resetCoverage);
  account.addEventListener('change',()=>{importButton.disabled=true;evidenceOutput.replaceChildren();});
  host.append(form('检查证据覆盖','按指定交易日和股票核对当前风险规则所需证据。',[field('交易日',day),field('股票代码',symbol)],'核对所需证据',async values=>{
    resetCoverage();
    const turn=checkTurn,p=plan(),query={tradeDate:String(values.get('tradeDate')),symbol:String(values.get('symbol'))};
    const result=await call(p,'risk-evidence-status',{query});
    if(turn!==checkTurn)return {note:'查询条件已更改，请重新核对'};
    const {checks,version,summary}=riskCoverageReadout(result,query);
    coverage.replaceChildren(notice(p.accountId+' · '+query.symbol+' · '+query.tradeDate+' · 核对于 '+date(result.observedAt)),
      notice(version),notice(summary),
      table([['证据类型',r=>text(r.kind)],['需要',r=>r.required?'需要':'未要求'],['覆盖',r=>!r.required?'不适用':r.ready?'齐备':'缺失'],
        ['原因',r=>arr(r.reasonCodes).join(' · ')||'—'],['缺失股票',r=>arr(r.missingSymbols).join('、')||'—'],
        ['证据引用',r=>arr(r.evidenceRefs).length?el('code',{style:'overflow-wrap:anywhere'},JSON.stringify(r.evidenceRefs)):'—']],checks));
    return{note:'证据核对已完成'};
  }),coverage);
  return host;
}

function overview(ctx) {
  if(!editor(ctx))return privateView();const host=el('div',{class:'fy-stack'});
  host.append(panel('你的资产空间','实际持仓与模拟跟踪分开管理，始终沿用服务器上的同一份账户。',el('div',{class:'fy-portal-grid'},[['holdings','资产簿','记录成本、股数、标签与观察安排'],['risk','风险边界','查看持仓处理条件与风险参数'],['paper','策略跟踪账户','查看两套模拟账户与原有成交记录'],['ledger','账务证据','核对现金、仓位与账务事件'],['closure','执行复盘','冻结建议、登记成交、对账与验证候选'],['history','变更与恢复','追溯资产变更并恢复已有快照']].map(([sub,title,note])=>action(el('span',{},el('strong',{},title),el('small',{},note)),()=>ctx.navigate('assets',sub),'portal')))));
  const metrics=el('div',{class:'fy-stack','aria-label':'模拟账户参考资产'});
  const paint=()=>{
    if(ctx.signal?.aborted||!editor(ctx)){metrics.replaceChildren();return;}
    const state='channelRuntimeState'in ctx?ctx.channelRuntimeState:ctx.state,paper=state?.paper;
    const {pool,pre,hidden}=accountOverview(paper);
    if(!paper||hidden){metrics.replaceChildren(notice('模拟账户数据尚未取得或当前不可读；不能视为空仓。'));return;}
    replacePassiveReadout(metrics,...(!pool||!pre?[notice('部分账户状态待核验；缺失数值不代表零。')]:[]),...[['pool','策略跟踪'],['pre','机会预选']].map(([key,label])=>{
      const a=key==='pool'?pool:pre;if(!a)return panel(label+'模拟账户','原账户未返回',notice('金额、持仓与风险均待核验。'));
      return markSignalAccount(panel(label+'模拟账户','参考估值，不合并其他账户或申报资产。',el('div',{class:'fy-metrics'},
        metric(label+'权益',yuan(a.equity),'账面参考权益'),metric('账面现金',yuan(a.cash)),metric('可用资金',yuan(a.availableCash),'只读取原可用资金字段'),
        metric('参考累计盈亏',yuan(a.totalPnl)),metric(label+'收益',pct(a.totalPct)),metric('持仓数量',accountRows(a.positions)!==null?String(a.positions.length)+' 只':'未知')),
        a.pxBasis?notice(a.pxBasis.note||a.pxBasis.label||'原估值报价须核对时间'):notice('当前报价和完整权益待核验。'),
        action('查看模拟持仓及流水',()=>ctx.navigate('assets','paper'))),key);
    }));
  };
  paint();ctx.onState?.(paint);ctx.signal?.addEventListener('abort',()=>metrics.replaceChildren(),{once:true});
  host.prepend(metrics,panel('持仓身份与风险','用户确认成交、手工申报、模拟账户和研究候选分别保存，不能相加作为真实资产。',
   action('用户确认成交及申报记录',()=>ctx.navigate('assets','holdings')),
   action('研究候选（非持仓）',()=>ctx.navigate('opportunities','all')),
   action('核验权益、可用资金及限制',()=>ctx.navigate('assets','risk'))));
  host.insertBefore(createRiskSummary(ctx,{title:'策略跟踪模拟账户风险'}),host.lastChild);
  return host;
}
// 运行状态摘要口径：只数有/无记录，缺项逐项点名，不补零、不推断正常。
export function runtimeRecordSummary(entries){
 const missing=entries.filter(([, ,value])=>value==null).map(([,title])=>title);
 return {total:entries.length,present:entries.length-missing.length,missing};
}
function diagnostics(ctx){
 if(!editor(ctx))return privateView();
 const fields=[['taskState','后台任务'],['staleState','更新时效'],['poolBasis','候选范围'],['needRule','条件门槛'],['empSkip','模型跳过原因'],['skipStat','跳过记录'],['ztPreProg','形态扫描进度'],['ztPreRules','形态规则'],['trendScanProg','扫描进度'],['ztPreBasis','形态来源'],['trendScanBasis','扫描来源'],['steadyUpBasis','稳态来源']];
 function record(value,depth=0,path=null,expanded=new Set()){
  if(value==null)return el('span',{class:'fy-muted'},'尚无记录');
  if(typeof value!=='object')return el('span',{},typeof value==='string'?scrubSensitiveString(value):String(value));
  if(depth>5)return el('span',{},'深层记录');
  // Array positions are not stable identities: do not restore disclosures
  // from one security/record to a different item after a reorder.
  if(Array.isArray(value))return el('div',{class:'fy-list'},value.map(item=>el('div',{class:'fy-item'},record(item,depth+1,null,expanded))));
  return el('dl',{class:'fy-facts'},Object.entries(value).filter(([key])=>!isSensitiveKey(key)).map(([key,item])=>{
   const next=path?[...path,key]:null,id=next?JSON.stringify(next):null;
   return el('div',{},el('dt',{},key),el('dd',{},typeof item==='object'&&item?
    el('details',{class:'fy-details','data-diagnostic-path':id,open:id!==null&&expanded.has(id)},el('summary',{},'查看记录'),record(item,depth+1,next,expanded)):
    record(item,depth+1,next,expanded)));
  }));
 }
 function readinessPanel(){
  const d=projectReadinessDiagnostics(ctx.state?.systemReadiness,{expectedVersion:ctx.auth?.appVer});
  const known=v=>v==null?'待核验':String(v),labels={normal:'正常','missing-data':'数据缺失',unconfigured:'未配置',failed:'失败','historical-snapshot':'历史数据',unverified:'待确认'};
  if(d.status!=='observed')return panel('运行状态摘要','数据状态：暂不能确认来源版本、更新时间或完整性，异常原因见下。',notice('异常原因：'+d.status));
  const dtl=d.dtlDataReceiptReadiness,registry=d.dtlRerunConsumerRegistry;
  const missing=d.components.filter(r=>r.status!=='normal').length,gaps=d.gaps,distribution=summarizeReadinessDisplay(d);
  return panel('运行状态摘要','数据状态、来源与更新时间见下；异常原因在各详情入口中，只读查看，不重启、不通知、不交易。',notice('数据来源：'+(d.instanceRole==='primary'?'主实例':'只读副本')+' · 版本 '+known(d.version)+' · 更新时间 '+date(d.asOf)+'（距当前 '+Math.floor(d.ageMs/1000)+' 秒）'),
   el('div',{class:'fy-metrics'},metric('异常组件',missing+' / '+d.components.length),metric('待确认的外部条件',d.dependencies.filter(r=>!r.ready).length+' / '+d.dependencies.length),metric('数据缺口',gaps?gaps.rows.length:'待确认')),
   distribution.counts?el('div',{class:'fy-signal-readiness-grid','aria-label':'组件数据状态分布'},Object.entries(distribution.counts).map(([key,count])=>el('div',{class:'fy-signal-delivery-count','data-readiness-state':key},el('small',{},labels[key]),el('strong',{},count)))):notice('组件数据状态分布待确认。'),
   notice('以上按本次读取到的组件记录统计；有异常不等于全部功能不可用，异常原因见下方详情。'),
   el('details',{class:'fy-details','data-readiness-detail':'components'},el('summary',{},'组件数据状态与更新时间（后端原始运行回执）'),table([['组件',r=>r.id],['状态',r=>labels[r.status]],['最近尝试',r=>date(r.lastAttemptAt)],['最后正常',r=>date(r.lastSuccessAt)]],d.components)),
   el('details',{class:'fy-details','data-readiness-detail':'gaps'},el('summary',{},'数据缺口与异常原因'),gaps?table([['模块',r=>r.id],['异常原因',r=>r.reason],['核对动作',r=>r.action]],gaps.rows):notice('数据缺口记录不完整或未取得，不能显示为零。')),
   el('details',{class:'fy-details','data-readiness-detail':'v3-requirements'},el('summary',{},'V3 需求与原治理编号'),notice('此处为需求映射，尚未取得完整验收。有效任务分母和完成率待审计；不计为32项已完成任务。'),
    el('p',{class:'fy-note','data-local-workflow-receipts':d.localWorkflowReceipts?'observed':'unverified'},d.localWorkflowReceipts?
     '既有本地回执登记 '+d.localWorkflowReceipts.recordedGroups+' 组，所选文件一致 '+d.localWorkflowReceipts.matchingGroups+' 组，待复核 '+d.localWorkflowReceipts.pendingGroups+' 组。'+
      (d.localWorkflowReceipts.pendingGroups?'待复核原候选编号：'+d.localWorkflowReceipts.pendingCandidateNumbers.join('、')+'。':'')+
      '仅为文件对照，不是完整任务或生产验收。核对时间 '+date(d.localWorkflowReceipts.observedAt):'本地回执文件对照未取得或校验失败，不能视为零缺口。'),
    d.requirementMapping?table([['模块',r=>r.id+' · '+r.title],['原治理编号',r=>r.governanceIds.join('、')],['需核实的证据',r=>r.requiredEvidence],['验收',r=>'待核验']],d.requirementMapping.rows):notice('需求映射未取得或校验失败，不能视为零缺口。')),
   el('details',{class:'fy-details','data-readiness-detail':'dtl-receipts'},el('summary',{},'DTL 数据回执、消费者注册与证据状态（只读）'),
    notice('仅显示原系统就绪面已通过严格形状门的三项 DTL 只读回执；回执缺失、字段或算术不符一律待核验，不补零、不把未注册写成已验收。'),
    el('dl',{class:'fy-facts'},
     el('div',{},el('dt',{},'DTL 数据回执准备 · 原范围'),el('dd',{},known(dtl?.scope))),
     el('div',{},el('dt',{},'DTL 数据回执准备 · 条件 / 检查'),el('dd',{},dtl?dtl.conditionCount+' / '+dtl.checkCount:'待核验')),
     el('div',{},el('dt',{},'DTL 数据回执准备 · 状态计数'),el('dd',{},dtl?Object.entries(dtl.counts).map(([key,value])=>key+' '+value).join(' · '):'待核验')),
     el('div',{},el('dt',{},'DTL 数据回执准备 · 未知证据键'),el('dd',{},dtl?String(dtl.unknownEvidenceKeyCount):'待核验')),
     el('div',{},el('dt',{},'DTL 重跑消费者注册 · 已完整注册 / 总键'),el('dd',{},registry?registry.fullyRegistered+' / '+registry.totalKeys:'待核验')),
     el('div',{},el('dt',{},'DTL 重跑消费者注册 · consume / withdraw'),el('dd',{},registry?registry.registeredConsume+' / '+registry.registeredWithdraw:'待核验')),
     el('div',{},el('dt',{},'DTL 重跑消费者注册 · 缺口'),el('dd',{},registry?String(registry.gapCount):'待核验')),
     el('div',{},el('dt',{},'DTL 证据状态'),el('dd',{},known(d.dtlEvidenceStatus))),
     el('div',{},el('dt',{},'DTL 回执观察时间'),el('dd',{},dtl?date(dtl.asOf):'待核验'))),
    notice(dtl?'DTL 数据准备：验收声明 '+dtl.acceptanceClaimed+' · 完整覆盖 '+dtl.completeCoverage+' · 实际派发 '+dtl.actualDispatch+' · 仅研究 '+dtl.researchOnly+' · 可交易 '+dtl.canTrade+'。':'DTL 数据准备回执未取得或校验失败，状态计数不显示为零。'),
    notice(registry?'DTL 消费者注册：验收声明 '+registry.acceptanceClaimed+' · 可交易 '+registry.canTrade+' · 仅研究 '+registry.researchOnly+'，仅为原注册表对照。':'DTL 消费者注册表未取得或校验失败，注册缺口不显示为零。'),
    notice('仅为原注册表缺口对照，不等于验收声明或生产注册完成；不补造消费者、不生成交易或通知入口。'),
    registry?(registry.gaps.length?table([['原注册键',r=>known(r.key)],['原条件编号',r=>Array.isArray(r.conditionIds)&&r.conditionIds.length?r.conditionIds.join('、'):'待核验'],['原 owner',r=>known(r.owner)],['类别',r=>known(r.kind)],['缺失动作',r=>Array.isArray(r.missingActions)&&r.missingActions.length?r.missingActions.join('、'):'待核验'],['缺口',r=>known(r.gap)],['处理约定',r=>known(r.resolution)]],registry.gaps.slice(0,128)):notice('原注册表缺口逐行回执为空（缺口 0）；不补造缺口行，也不显示为零缺口验收。')):notice('原注册表缺口逐行回执未取得或校验失败，逐项字段待核验，不能显示为零。'),
    (()=>{const receipt=ctx.state?.systemReadiness?.dtlDataReceiptReadiness;
     const keys=['schemaVersion','scope','asOf','conditionCount','checkCount','counts','rows','fingerprint','unknownEvidenceKeyCount','acceptanceClaimed','completeCoverage','actualDispatch','researchOnly','canTrade','canNotify','canTrain','productionCertified'];
     const rowKeys=['key','conditionIds','kind','owner','releaseCondition','nextAction','acceptanceClaimed','dispatchAllowed','status','missing','detail','receiptHash','receiptHashes','contentFingerprint'];
     const statuses=['waiting-receipt','waiting-data','ready-to-consume','invalid-receipt'];
     const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
     const ok=receipt&&typeof receipt==='object'&&!Array.isArray(receipt)&&
      Object.keys(receipt).length===keys.length&&keys.every(k=>Object.hasOwn(receipt,k))&&
      receipt.schemaVersion===1&&receipt.scope==='dtl-data27-receipt14-preparation-only'&&
      receipt.asOf===d.asOf&&
      ['conditionCount','checkCount','unknownEvidenceKeyCount'].every(k=>count(receipt[k])!==null)&&
      Array.isArray(receipt.rows)&&receipt.rows.length===receipt.checkCount&&receipt.rows.length<=128&&
      receipt.rows.every(row=>row&&typeof row==='object'&&!Array.isArray(row)&&
       Object.keys(row).length===rowKeys.length&&rowKeys.every(k=>Object.hasOwn(row,k))&&
       statuses.includes(row.status))&&
      typeof receipt.fingerprint==='string'&&/^[a-f0-9]{64}$/.test(receipt.fingerprint)&&
      receipt.acceptanceClaimed===false&&receipt.completeCoverage===false&&receipt.actualDispatch===false&&
      receipt.researchOnly===true&&receipt.canTrade===false&&receipt.canNotify===false&&
      receipt.canTrain===false&&receipt.productionCertified===false&&
      receipt.counts&&typeof receipt.counts==='object'&&!Array.isArray(receipt.counts)&&
      Object.keys(receipt.counts).every(key=>statuses.includes(key))&&
      Object.values(receipt.counts).every(value=>count(value)!==null)&&
      Object.values(receipt.counts).reduce((a,b)=>a+b,0)===receipt.checkCount&&
      statuses.every(status=>(receipt.counts[status]??0)===receipt.rows.filter(row=>row.status===status).length);
     const note=notice('仅逐行回显原系统就绪回执中已通过同形严格门的 DTL 数据回执准备 rows；范围、枚举、算术、指纹或键白名单任一不符则整段待核验，不补零、不派生派发或交易入口。');
     if(!ok)return [note,notice('DTL 数据回执准备逐行明细未取得或校验失败，逐项字段待核验，不能显示为零。')];
     if(!receipt.rows.length)return [note,notice('原数据回执准备逐行明细为空（检查 0）；不补造检查行，也不显示为零缺口验收。')];
     return [note,table([['原检查键',r=>known(r.key)],['状态',r=>known(r.status)],['原条件编号',r=>Array.isArray(r.conditionIds)&&r.conditionIds.length?r.conditionIds.join('、'):'待核验'],['类别',r=>known(r.kind)],['原 owner',r=>known(r.owner)],['待补证据',r=>Array.isArray(r.missing)&&r.missing.length?r.missing.join('、'):'待核验'],['原核对动作',r=>known(r.nextAction)]],receipt.rows.slice(0,128))];
    })()),
   (()=>{const wa=d.resources?.workerAdmission;
    const pressure=v=>v?'后台 '+known(v.background)+' · 风险 '+known(v.risk):'待核验';
    const kinds=v=>Array.isArray(v)&&v.length?v.slice(0,128).join('、'):'待核验';
    const rows=wa?[
     {name:'declaredAdmissionPressure',scope:known(wa.scope),value:pressure(wa.declaredAdmissionPressure)},
     {name:'admissionPressure',scope:known(wa.adaptiveAdmission?.scope),value:pressure(wa.admissionPressure)},
     {name:'admissionPressureBasis',scope:known(wa.scope),value:known(wa.admissionPressureBasis)},
     {name:'adaptiveAdmission',scope:known(wa.adaptiveAdmission?.scope),value:known(wa.adaptiveAdmission?.status)+' · '+known(wa.adaptiveAdmission?.mode)+' · '+known(wa.adaptiveAdmission?.backgroundLimit)+' · '+known(wa.adaptiveAdmission?.backgroundState)},
     {name:'localObservation',scope:known(wa.adaptiveAdmission?.localObservation?.sampleBasis),value:known(wa.adaptiveAdmission?.localObservation?.status)+' · '+known(wa.adaptiveAdmission?.localObservation?.logicalCpus)+' · '+known(wa.adaptiveAdmission?.localObservation?.availableBytes)+' · '+known(wa.adaptiveAdmission?.localObservation?.cooldownMs)},
     {name:'optionalAdmission',scope:known(wa.optionalAdmission?.scope),value:known(wa.optionalAdmission?.status)+' · '+kinds(wa.optionalAdmission?.pausedKinds)},
     {name:'runtimeOptionalAdmission',scope:known(wa.runtimeOptionalAdmission?.scope),value:known(wa.runtimeOptionalAdmission?.status)+' · '+kinds(wa.runtimeOptionalAdmission?.pausedKinds)},
     {name:'pausedKinds',scope:known(wa.optionalAdmission?.scope),value:'进程启动 '+kinds(wa.optionalAdmission?.pausedKinds)+' · 进程内 '+kinds(wa.runtimeOptionalAdmission?.pausedKinds)}
    ].slice(0,128):[];
    return el('details',{class:'fy-details','data-readiness-detail':'worker-admission'},
     el('summary',{},'共享线程准入门控回执（只读）'),
     notice('仅回显原 worker-budget 组件已通过严格形状门的准入回执；范围、枚举、算术、标志或多余字段任一不符则整块待核验，不补零、不生成启停、恢复或通知入口。'),
     el('dl',{class:'fy-facts'},
      el('div',{},el('dt',{},'原组件范围'),el('dd',{},known(wa?.scope))),
      el('div',{},el('dt',{},'准入门控回执 · 原范围'),el('dd',{},known(wa?.adaptiveAdmission?.scope))),
      el('div',{},el('dt',{},'准入门控回执 · 依据'),el('dd',{},known(wa?.admissionPressureBasis))),
      el('div',{},el('dt',{},'准入门控回执 · 观察'),el('dd',{},known(wa?.adaptiveAdmission?.localObservation?.status)))),
     notice('原回执范围与状态为既有声明，不代表当前主机容量、进程内存或实际负载；逐项字段只作只读对照。'),
     wa?table([['原回执',r=>r.name],['原范围',r=>r.scope],['状态 / 取值',r=>r.value]],rows):notice('准入门控回执未取得或校验失败，逐项字段待核验，不能显示为零。'))
    })(),
   notice('原运行链路：在途 '+known(d.trace?.active)+' · 丢弃 '+known(d.trace?.dropped)+' · 淘汰 '+known(d.trace?.evicted)+' · 问题状态 '+known(d.trace?.issueStatus)+' · 计时状态 '+known(d.trace?.timingStatus)),
   ...['background','risk'].map(key=>{const lane=d.resources?.[key];return notice((key==='background'?'后台研究':'风险独立通道')+' · '+(lane?'线程 '+lane.active+'/'+lane.max+' · 声明内存 '+lane.declaredMb+'/'+lane.maxMb+' MiB':'资源状态待确认')+'（非实际主机内存）');}));
 }
 function transportPanel(){
  const d=ctx.transportDiagnostics;if(!d)return null;
  const states={unknown:'未观察',connecting:'正在连接',connected:'已连接',retry:'正在等待重连',stopped:'已停止'};
  const reasons={'network':'网络或服务未响应','header-timeout':'连接响应超时','idle-timeout':'心跳超时','http':'HTTP失败','authorization':'授权未通过','content-type':'响应类型异常','empty-body':'响应体缺失','eof':'连接已关闭','parse':'事件格式异常'};
  const version=d.version||{},s=d.stream||{},known=v=>v==null?'待确认':String(v);
  return panel('当前设备连接状态','数据来源：本浏览器会话的请求记录；不代表行情是否实时，也不代表全系统健康。',
   el('div',{class:'fy-metrics'},metric('事件连接',states[s.state]||'待确认'),metric('进行中请求',known(d.pending)),metric('成功读取P95',d.p95Ms==null?'待确认':d.p95Ms+' ms'),metric('近端样本',known(d.windowSize)+' / '+known(d.capacity))),
   notice((d.networkHint?'浏览器报告联网':'浏览器报告离线')+' · 当前连接 '+known(s.active)+' · 本会话连接尝试 '+known(s.attempts)+' · 已收事件字节 '+known(s.bytes)),
   notice((s.reason?reasons[s.reason]||'异常原因待确认':'暂无已记录的断线原因')+(s.retryMs==null?'':' · 重试等待 '+s.retryMs+' ms')),
   notice('当前版本标识 '+(version.installedSource?version.installedSource+'（来源：启动时安装清单；仅为标识，不保证内容完整）':'未知，未取得可核对的启动安装清单')),
   notice('页面版本 '+known(version.frontend)+' · 后端版本 '+known(version.backend)+' · 页面修订 '+known(version.revision)+' · '+(version.status==='label-match'?'版本标识一致（仅标识一致，不保证内容完整）':version.status==='mismatch'?'版本标识不一致，请核对版本来源':'版本待确认')),
   el('details',{class:'fy-details','data-readiness-detail':'transport'},el('summary',{},'请求分类与最近记录（不含业务内容）'),
    table([['分类',r=>r.scope],['样本',r=>known(r.samples)],['成功',r=>known(r.success)],['失败',r=>known(r.failed)],['取消',r=>known(r.cancelled)]],Object.entries(d.groups||{}).map(([scope,value])=>({scope,...value}))),
    table([['本机追踪号',r=>r.id],['接口分类',r=>r.scope],['结果',r=>r.outcome],['HTTP',r=>known(r.status)],['耗时 ms',r=>known(r.ms)]],d.recent||[])));
 }
 const details=el('div',{class:'fy-stack'}),health=el('div',{'aria-live':'polite'});
 const active=()=>editor(ctx)&&!ctx.signal?.aborted;
 const reader=ctx.channelReader||createChannelStatusReader({read:options=>ctx.api('/api/settings/feishu',options),active});
 function paintHealth(){
  if(!active()){health.replaceChildren(privateView());return;}
  const v=channelReadout(reader.snapshot(),channelRuntime(ctx),'private',channelReplica(ctx));
  const pub=channelReadout(reader.snapshot(),channelRuntime(ctx),'public',channelReplica(ctx));
  const issues=[pub,v].filter(c=>c.status!=='configured'||c.conflict);
  replacePassiveReadout(health,el('strong',{},issues.length?'配置需核对':'配置已读取；连接、保存与手机送达仍待确认'),
   el('p',{class:'fy-muted'},'主推送：'+pub.label+' · 私密推送：'+v.label+' · '+v.instance),
   ...issues.map(c=>notice(c.reason)),notice(v.persistence+'。本页只读查看，不发送消息，也不证明手机已接收。'));
 }
 const market=el('div',{class:'fy-stack','aria-live':'polite'});
 const refresh=action('重新读取行情来源状态',loadMarket);
 async function loadMarket(){
  if(!active()||refresh.disabled)return;
  refresh.disabled=true;
  market.replaceChildren(notice('正在读取行情来源状态…'));
  try{
   const d=await ctx.api('/api/diag',{signal:ctx.signal}).catch(e=>{
    if(e.status===200&&e.body?.ok===false&&e.body?.financial?.error)return e.body;
    throw e;
   });
   if(!active())return;
   const sources=d?.backoff?.marketRequests,names={tencent:'腾讯',eastmoney:'东方财富',sina:'新浪',ths:'同花顺'};
   if(!Number.isSafeInteger(d?.at)||d.at<=0||new Date(d.at).toISOString()!==d.ts||
      !Array.isArray(sources)||sources.length!==4||new Set(sources.map(s=>s.provider)).size!==4||
      !sources.every(s=>Object.hasOwn(names,s.provider)))throw Error();
   const renderBlocks=focus=>focus.map(block=>
       block.rows?el('div',{class:'fy-metrics'},block.rows.map(([k,v])=>metric(k,v))):
       block.title?el('h4',{},block.title):el('p',{class:'fy-muted'},block.message));
   const journal=d.clientDiagnostics;
   const validJournal=journal?.scope==='client-diagnostics'&&
    ['saved','failed','rotated','expired','segments','segmentBytes','maxDays'].every(k=>Number.isSafeInteger(journal[k])&&journal[k]>=0)&&
    [null,'append','retention'].includes(journal.fault);
   const journalStatus=validJournal?
    (journal.fault==='append'?'最近写入失败':journal.fault==='retention'?'归档检查失败':journal.saved?'最近写入成功':'本次启动后暂无记录')+
    ' · 已保存 '+journal.saved+' 条 · 失败 '+journal.failed+' 次 · 最多 '+journal.maxDays+' 天，'+journal.segments+' 份，每份 '+journal.segmentBytes/1024+' KiB':
    '日志留存状态待确认';
   market.replaceChildren(el('section',{'data-comparison-summary':true},renderBlocks(comparisonReceipt(d))),notice('更新时间 '+date(d.at)+(d.ok===false?' · 异常：其他诊断项异常':'')),
    el('p',{class:'fy-muted','data-client-journal':true},'本机错误日志 · '+journalStatus),
    ...sources.map(s=>{
     const rows=marketTransportMetrics(s);
     const focus=focusReceipt(d,s.provider);
     return el('details',{class:'fy-details','data-transport-source':s.provider},
      el('summary',{},names[s.provider]+' · '+(rows?'查看传输记录':'状态待确认')),
      rows?el('div',{class:'fy-metrics'},rows.map(([k,v])=>metric(k,v))):notice('异常原因：传输统计来源或样本范围待确认。'),
      focus.length?el('section',{'data-focus-source':s.provider},renderBlocks(focus)):null);
    }));
  }catch{if(active())market.replaceChildren(notice('行情来源状态读取失败，请重新读取。'));}
  finally{refresh.disabled=false;}
 }
 const marketPanel=panel('行情来源状态','数据来源：各行情源的实际请求记录（含进行中），观察窗口最长 60 秒；耗时与完成率取最近最多 128 个已结束请求（含失败，含本地处理时间）。请求完成不代表行情有效，更新时间与异常原因见各来源详情。',market,refresh);
 queueMicrotask(loadMarket);
 const host=el('div',{class:'fy-stack'},panel('通知通道状态','数据来源：站内配置读取；不代表飞书已送达手机。',health,security(ctx,true),
  el('div',{class:'fy-toolbar'},action('重新核对配置',()=>reader.refresh(true)),action('查看通知路由',()=>{if(active())ctx.navigate('settings','channels');}))),marketPanel,details);
 const paint=()=>{if(active()){
  const previousMapping=details.querySelector('[data-readiness-detail="v3-requirements"]');
  const previousMappingWrap=previousMapping?.querySelector('.fy-table-wrap');
  const mappingScroll={left:previousMappingWrap?.scrollLeft||0,top:previousMappingWrap?.scrollTop||0};
  const mappingFocus=previousMapping?.contains(document.activeElement)?document.activeElement:null;
  const expanded=new Set([...details.querySelectorAll('details[open][data-diagnostic-path]')].map(node=>node.dataset.diagnosticPath));
  const opened=new Set([...details.querySelectorAll('details[open][data-readiness-detail]')].map(n=>n.dataset.readinessDetail));
  const readiness=readinessPanel(),transport=transportPanel();
  for(const n of readiness.querySelectorAll('details[data-readiness-detail]'))n.open=opened.has(n.dataset.readinessDetail);
  // 同一份共享运行状态不再铺十二张卡：先给摘要，逐项记录收进详情入口。
  const openedFields=new Set([...details.querySelectorAll('details[open][data-diagnostic-field]')].map(n=>n.dataset.diagnosticField));
  const recordSummary=runtimeRecordSummary(fields.map(([key,title])=>[key,title,ctx.state?.[key]]));
  const recordsPanel=panel('任务与扫描记录','数据来源：共享运行状态；先看数据状态摘要，逐项记录在详情入口中。',
   notice('数据状态：'+recordSummary.present+' / '+recordSummary.total+' 项有记录'+(recordSummary.missing.length?' · 尚无记录：'+recordSummary.missing.join('、'):' · 无缺项')),
   ...fields.map(([key,title])=>el('details',{class:'fy-details','data-diagnostic-field':key,open:openedFields.has(key)},
    el('summary',{},title+' · '+(ctx.state?.[key]==null?'尚无记录':'有记录')),
    key==='empSkip'?notice('样本存活按实际进档数统计。按规则排除的样本不参与标定，不是数据丢失。'):null,
    record(ctx.state?.[key],0,[key],expanded))));
  const nextNodes=[...[readiness,transport].filter(Boolean),recordsPanel];
  const unchanged=details.childNodes.length===nextNodes.length&&nextNodes.every((node,i)=>details.childNodes[i].isEqualNode?.(node));
  if(!unchanged){
   const nextMapping=readiness.querySelector('[data-readiness-detail="v3-requirements"]');
   const retainMapping=previousMapping&&nextMapping&&previousMapping.isEqualNode(nextMapping);
   // This bounded, read-only table has no stale action closures. Keep its
   // original disclosure, scroll container and focus across other live updates.
   if(retainMapping)nextMapping.replaceWith(previousMapping);
   replacePassiveReadout(details,...nextNodes);
   if(retainMapping&&previousMapping.isConnected){
    const wrap=previousMapping.querySelector('.fy-table-wrap');
    if(wrap){wrap.scrollLeft=mappingScroll.left;wrap.scrollTop=mappingScroll.top;}
    if(mappingFocus?.isConnected)mappingFocus.focus({preventScroll:true});
   }
  }
  paintHealth();
 }};
 reader.subscribe(paintHealth,ctx.signal);paint();ctx.onState?.(paint);return host;
}

export function renderManualLearning(ctx) {
  return el('div',{class:'fy-stack'},renderParticipationLifecycle(ctx,{scope:'plans'}),
    renderManualLoop(ctx,{el,action,panel,field,input,select,notice,table,privateView,request,form,asyncRegion}));
}

export function renderOperations(route,ctx) {
  const view=route.view,sub=route.sub||({assets:'overview',inbox:'all',settings:'preferences'}[view]);
  const host=el('div',{class:'fy-operations fy-stack'+(view==='assets'?' fy-signal-assets':view==='inbox'?' fy-signal-inbox':view==='settings'?' fy-signal-settings':''),'data-operations-view':view,'data-operations-sub':sub});
  const categories={assets:[['overview','资产总览'],['holdings','资产簿'],['risk','风险边界'],['paper','模拟跟踪'],['ledger','账务证据'],['daily-review','今日复盘'],['closure','人工执行记录'],['authority','主账户风控'],['history','变更与恢复']],inbox:[['all','资讯时间线'],['assistant','投资助理'],['alerts','风险线索'],['signals','信号轨迹'],['push','投递追踪'],['compose','写通知']],settings:[['preferences','自动化偏好'],['diagnostics','运行状态'],['channels','通知路由'],['devices','设备'],['security','访问安全'],['source','受控源文件'],['release','发布收件箱']]};
  if(!ctx.workspaceNavigation)host.append(subnav(ctx,view,categories[view]||[],sub));
  let content;
  if(view==='assets')content=sub==='daily-review'?editor(ctx)?el('div',{class:'fy-stack'},createDailyPickReview(ctx).node,renderDailyReview(ctx)):privateView():sub==='closure'?renderManualLearning(ctx):sub==='holdings'?holdings(ctx):sub==='risk'?el('div',{class:'fy-stack'},renderRiskWorkbench(ctx),
    editor(ctx)?el('details',{class:'fy-details',id:'fy-manual-risk-original'},el('summary',{},'手工申报持仓 · 原提醒规则与巡检'),
      notice('此处为手工申报资料与原提醒配置，不代表权威账户持仓或账户交易限额。'),holdings(ctx,true)):null):sub==='paper'?paper(ctx):sub==='ledger'?paper(ctx,true):sub==='authority'?authority(ctx):sub==='history'?holdingHistory(ctx):overview(ctx);
  else if(view==='inbox')content=sub==='assistant'?investmentAssistant(ctx):sub==='push'?pushLog(ctx):sub==='compose'?messageComposer(ctx):newsFeed(ctx,sub);
  else if(view==='settings')content=sub==='diagnostics'?diagnostics(ctx):sub==='channels'?channels(ctx):sub==='devices'?devices(ctx):sub==='security'?security(ctx):sub==='source'?sourceTools(ctx):sub==='release'?releaseTools(ctx):preferences(ctx);
  else content=empty('工作区不存在','从主导航选择一个功能继续。');
  if(view==='inbox'){const radarEntry=el('section',{class:'fy-panel'},el('h2',{},'实时机会提醒'),action('查看机会与未读',()=>ctx.navigate('opportunities','intraday')));host.append(radarEntry);}
  host.append(content);return host;
}
