import {mountOpportunityMap} from './opportunity-map.mjs';
import {watchEditor} from './opportunity-watch.mjs';
import {h,button,dateTime,format,percent,createExpiryRepaint,updateReadout} from './ui.js';

export function opportunityRadarPanel(ctx,{preview=false}={}) {
 const body=h('div',{class:'fy-stack'}),status=h('p',{class:'fy-muted',role:'status'});
 const category=h('select',{'aria-label':'雷达机会分类'},h('option',{value:''},'全部机会与风险'));
 const query=h('input',{type:'search','aria-label':'搜索机会雷达',placeholder:'股票、板块或策略'});
 const host=h('section',{class:'fy-panel fy-section','aria-label':'盘中新机会'},
  h('header',{},h('h2',{},'机会雷达'),button('查看全部盘中记录',()=>ctx.navigate('opportunities','intraday'),'quiet')),
  button('形态、强度与样本外研究',()=>ctx.navigate('lab','backtest'),'quiet'),
  h('div',{class:'fy-inline'},query,category),status,body);
 if(!preview)host.insertBefore(mountOpportunityMap(ctx),body);
 if(ctx.role==='edit') {
  const code=h('input',{name:'radar-code',pattern:'[0-9]{6}',required:true,placeholder:'六位股票代码','aria-label':'条件股票代码'});
  const direction=h('select',{'aria-label':'价格方向'},h('option',{value:'above'},'价格不低于'),h('option',{value:'below'},'价格不高于'));
  const price=h('input',{type:'number',step:'0.001',min:'0.001',required:true,'aria-label':'观察价格',placeholder:'观察价格'});
  const distance=h('input',{type:'number',step:'0.001',min:'0',required:true,'aria-label':'接近差值',placeholder:'接近差值（元）'});
  const expires=h('input',{type:'datetime-local',required:true,'aria-label':'观察截止时间'});
  const result=h('p',{role:'status',class:'fy-muted'}),list=h('div');
  function show(data){list.replaceChildren(...(data.items||[]).map(item=>h('p',{},item.code+' '+item.name+' · '+(item.condition?(item.condition.direction==='above'?'不低于 ':'不高于 ')+item.condition.price+' 元 · 接近差值 '+item.condition.approachDistance+' 元 · '+dateTime(item.condition.expiresAt):'原自选'),
    button('移除条件',async()=>{try{const value=await ctx.api('/api/fast-stock-moves/watch',{method:'POST',body:{code:item.code,enabled:true,condition:null}});if(!value.ok)throw Error(value.error);show(value);}catch(e){result.textContent=e.message;}},'quiet'))));}
  const form=h('form',{class:'fy-form',onSubmit:async event=>{
   event.preventDefault();
   const at=Date.parse(expires.value+':00+08:00');
   if(!Number.isSafeInteger(at)||at<=Date.now()){result.textContent='请选择未来的北京时间';return;}
   const condition={direction:direction.value,price:Number(price.value),approachDistance:Number(distance.value),expiresAt:at};
   try{const data=await ctx.api('/api/fast-stock-moves/watch',{method:'POST',body:{code:code.value,enabled:true,condition}});if(!data.ok)throw Error(data.error);show(data);result.textContent='已保存并读回价格条件。满足价格条件后仍需独立策略及风险核验。';}
   catch(e){result.textContent=e.message;}
  }},h('div',{class:'fy-grid two'},h('label',{},'股票代码',code),h('label',{},'价格方向',direction),h('label',{},'观察价格（元）',price),h('label',{},'接近差值（元）',distance),h('label',{style:'grid-column:1/-1'},'截止时间（北京时间）',expires)),h('small',{class:'fy-muted'},'截止时间使用北京时间；接近差值由你设定，单位为元。'),h('button',{type:'submit',class:'fy-button primary'},'保存观察条件'));
  const settings=h('details',{class:'fy-details'},h('summary',{},'自定义价格观察'),form,result,list);
  let loaded=false;settings.addEventListener('toggle',()=>{if(!settings.open||loaded||ctx.signal?.aborted)return;loaded=true;
   ctx.api('/api/fast-stock-moves/watch',{signal:ctx.signal}).then(show).catch(error=>{loaded=false;if(!ctx.signal?.aborted)result.textContent=error.message;});});
  host.append(settings);
 }
 const feedbackNames={valuable:'有研究价值',late:'发现太晚',frequent:'提醒过于频繁',evidence:'判断依据不足',uninterested:'不关注该类机会',track:'加入重点跟踪',quiet:'24 小时减少普通提醒'};
 let settings=ctx.state?.opportunityRadar?.studyPreferences;
 async function mutate(payload){
  try{const current=settings||((await ctx.api('/api/opportunity-radar',{signal:ctx.signal})).result);
   const r=await ctx.api('/api/opportunity-radar',{method:'POST',body:{...payload,revision:current.revision},signal:ctx.signal});
   if(!r.ok)throw Error(r.error);settings=r.result;await ctx.refresh(false);
  }catch(e){if(!ctx.signal?.aborted)ctx.notify?.(e.message,'error');}
 }
 const watches=ctx.role==='edit'&&!preview?watchEditor(mutate):null;
 if(watches)host.append(watches.host);
 const sequences=new Map();let initialized=false;
 const linked=new URLSearchParams(globalThis.location?.search||'');
 let selected='',search=linked.get('symbol')||'',shown=preview?3:24,categoriesLoaded=false;query.value=search;
 const more=button('显示更多雷达记录',()=>{shown+=24;paint();});host.append(more);
 category.addEventListener('change',()=>{selected=category.value;paint();});
 query.addEventListener('input',()=>{search=query.value.trim().toLowerCase();paint();});
 const expiry=createExpiryRepaint({signal:ctx.signal,repaint:paint});
 function paint() {
  if(ctx.signal?.aborted)return;
  const radar=ctx.state?.opportunityRadar;
  const all=radar?.items||[];
  if(radar?.studyPreferences&&ctx.role==='edit'){
   settings=radar.studyPreferences;watches?.paint(settings.watches);
   for(const w of settings.watches){
    const previous=sequences.get(w.id)||0;
    const latest=new Map(w.log.map(e=>[e.code,e]));
    if(initialized)for(const e of latest.values()){
     if(e.sequence<=previous||e.at>Date.now()||Date.now()-e.at>15000)continue;
     const quiet=settings.feedback?.[radar.day+'/'+e.code]?.findLast(x=>x.kind==='quiet');
     if(e.kind==='entered'&&Date.now()<w.end&&(!quiet||Date.now()-quiet.at>=86400000))ctx.notify?.(w.name+' · '+e.code+' 条件成立','info');
     if(e.kind==='blocked')ctx.notify?.(w.name+' · '+e.code+' 风险门禁失效','info');
    }
    sequences.set(w.id,Math.max(previous,w.sequence));
   }
   initialized=true;
  }
  if(!categoriesLoaded&&radar?.categories){for(const name of radar.categories)category.append(h('option',{value:name},name));categoriesLoaded=true;}
  const filtered=all.filter(row=>(!selected||row.categories.includes(selected))&&(!search||[row.code,row.name,row.sector,row.strategyVersion].join(' ').toLowerCase().includes(search)));
  const monitor=radar?.system?.monitor,listing=radar?.system?.listing,q=listing?.quotes;
  status.textContent=(radar?.error||'原信号档案 · '+all.length+' 只，筛选 '+filtered.length+' 只')+
   ' · 最近采样 '+dateTime(monitor?.checkedAt)+' · 挂牌 '+(listing?.listed??'待核验')+
   ' · 有时点行情 '+(q?.dated??'待核验')+' · 缺记录 '+(q?.absent??'待核验')+
   ' · 原合并队列 '+(radar?.system?.queue?radar.system.queue.pendingSignals+' 条信号 / '+radar.system.queue.pendingSegments+' 段':'待授权核验')+' · 未读待接收端证据';
  expiry.watch(all.filter(row=>Number.isSafeInteger(row.currentQuoteAt)).map(row=>row.currentQuoteAt+15001));
  const rows=filtered.slice(0,shown).map(row=>{
   const fresh=Number.isSafeInteger(row.currentQuoteAt)&&Date.now()>=row.currentQuoteAt&&Date.now()-row.currentQuoteAt<=15000;
   const price=fresh?row.currentPrice:null;
   const label=row.kind==='invalid'?'已失效':!fresh?'当前资料待核验':row.kind==='waiting'?'等待原条件':'原始触发记录';
   const detail=h('details',{class:'fy-details',open:row.signalIds.includes(linked.get('signal'))},h('summary',{},'依据、条件与跟踪历史'),
    h('p',{},'支持依据 '+(row.support.join('；')||'原规则细节待核验')),
    h('p',{},'反向证据 '+(row.opposition.join('；')||'尚无已核对反证')),
    h('p',{},'当前未知 '+row.unknown.join('；')),
    h('p',{},'失效条件 '+(row.invalidWhen||'待原规则核对')),
    h('p',{},'策略版本 '+(row.strategyVersion||'待核验')+' · 同股信号 '+row.signalIds.length+' 项'),
    ...row.conditions.map(c=>h('p',{},(c.label||c.id)+' · '+(c.satisfied===null?'待核验':c.satisfied?'已满足':'未满足')+
      ' · 原值 '+format(c.value)+' '+c.operator+' '+format(c.threshold)+' · 有符号差值 '+format(c.gap)+' · '+dateTime(c.updatedAt))),
    h('p',{},'同板块当前候选 '+(row.peerCount??'未知')+' · '+(row.peerCodes||[]).join('、')),
    h('p',{},'独立强度、历史有效样本、完整价格路径与校准概率待原研究回执'),
    h('p',{},'完整路径最大涨跌 '+(row.extremaReason||'待核验')+' · 概率暂不输出'),
    ...row.history.map(event=>h('small',{class:'fy-muted'},dateTime(event.at)+' · '+event.kind+' · '+(event.price===null?'价格未知':format(event.price))+' · '+event.signalId.slice(0,12))),
    h('p',{},'提醒记录 '+(row.notifications.length?row.notifications.map(n=>dateTime(n.at)+' '+n.status).join('；'):'原队列回执待核验')));
   const feedback=ctx.role==='edit'&&!preview?h('details',{class:'fy-details'},h('summary',{},'个人研究反馈'),Object.entries(feedbackNames).map(([k,n])=>button(n,()=>mutate({action:'feedback',feedback:k,code:row.code,day:radar.day}),'quiet')),
    h('small',{},feedbackNames[settings?.feedback?.[radar.day+'/'+row.code]?.at(-1)?.kind]||'尚无个人反馈')):null;
   return h('article',{class:'fy-stack','data-radar-code':row.code},feedback,
    button(row.name+' '+row.code,event=>ctx.selectStock(row.code,{...row,signalId:row.rootSignalId},event.currentTarget),'quiet'),
    h('strong',{},label+' · '+(fresh||row.kind==='invalid'?row.stage:'阶段待重新核验')),
    h('small',{class:'fy-muted'},row.categories.join(' · ')+' · '+(row.sector||'板块待核验')),
    h('p',{},'首次发现 '+dateTime(row.firstDiscoveredAt)+' · 当时 '+format(row.firstPrice)+' 元'),
    h('p',{},'当前有效价格 '+(price===null?'待核验':format(price)+' 元 · '+row.currentQuoteSource+' · 行情 '+dateTime(row.currentQuoteAt)+' · 当日 '+percent(row.currentDayChangePct)+' · 发现后 '+percent(row.changeSinceDiscoveryPct))),
    h('small',{class:'fy-muted'},'首次来源 '+row.firstSource+' · 首次行情 '+dateTime(row.firstQuoteAt)+' · 最近状态确认 '+dateTime(row.lastConfirmedAt)),detail);
  });
  more.hidden=shown>=filtered.length;
  updateReadout(body,...(rows.length?rows:[h('p',{class:'fy-muted'},radar?.status==='not-yet-observed'?'暂未取得可归档的研究机会，请结合扫描覆盖和数据状态查看。':'当前筛选没有记录。')]));
 }
 ctx.onState?.(paint);ctx.onDecisionCenter?.(paint);paint();return host;
}

export function opportunityEventLabel(e){
 if(e.kind==='reference')return '研究参考';
 if(e.status==='invalidated')return '条件失效';
 if(e.kind==='discovery')return '首次发现';
 if(e.kind==='enhanced')return '信号增强';
 if(e.kind==='weakened')return '信号减弱';
 if(e.kind==='near'||e.kind==='waiting')return '临界观察';
 if(e.kind==='observed')return '条件确认';
 return '条件更新';
}
