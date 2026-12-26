import {stockCloseBinding,closeStockUrl,checkCloseStock} from './stock-close-binding.mjs';
import {h,button,dateTime,createLocalRenderQueue} from './ui.js';
import {reviewDate,closeSessionDay} from './market.js';
import {historicalCandleChart} from './historical-candle-chart.mjs';
import {projectHomeSession} from './home-session.mjs';
import {readDecisionMiniKline} from './decision-mini-kline.mjs';
import {dailyCandleChart} from './daily-candle-chart.mjs';

// A linked reader, not another market loop. Only a user selection, explicit
// refresh or manual cloud refresh requests the existing historical API.
export function createLinkedStockChart(ctx){
 const code=h('input',{type:'search',inputmode:'numeric',pattern:'[0-9]{6}',maxLength:6,required:true,'aria-label':'图表证券代码',placeholder:'六位证券代码'});
 const from=h('input',{type:'date','aria-label':'图表起始日期'}),through=h('input',{type:'date','aria-label':'图表截止日期'});
 const state=h('p',{role:'status','data-linked-chart-status':true}),body=h('div',{class:'fy-linked-chart-body'}),source=h('p',{class:'fy-muted','data-linked-chart-source':true});
 const referenceDay=()=>projectHomeSession(ctx.state||{},{closedDay:closeSessionDay(ctx.state||{})}).day||'';
 code.value=/^\d{6}$/.test(ctx.stock||'')?ctx.stock:'';through.value=referenceDay();
 let turn=0,controller=null,pending=null,pendingKey='',loaded=null,activeCode=code.value,inspectionDate=null,chartWidth=0;
 const active=()=>!ctx.signal?.aborted;
 const node=h('section',{class:'fy-linked-stock-chart','data-linked-chart':true},h('header',{},h('h2',{},'证券研究 · 历史日 K'),
  button('打开个股详情',e=>{if(active()&&/^\d{6}$/.test(activeCode))ctx.selectStock?.(activeCode,ctx.findStock?.(activeCode),e.currentTarget);},'quiet')),
  h('p',{class:'fy-muted'},'同股选择联动；前复权历史日线与分时实时价分别核对。触摸或点击图形、使用下方键盘检查器查看原价。'));
 const form=h('form',{class:'fy-linked-chart-controls',onSubmit:e=>{
  e.preventDefault();if(!active())return;
  if(!/^\d{6}$/.test(code.value)){state.textContent='请输入六位证券代码。';return;}
  activeCode=code.value;ctx.setReadingStock?.(activeCode);void load();
 }},h('label',{class:'fy-field'},h('span',{},'证券'),code),h('label',{class:'fy-field'},h('span',{},'起始日期'),from),
  h('label',{class:'fy-field'},h('span',{},'截止日期'),through),h('button',{type:'submit',class:'fy-button quiet'},'读取历史图'));
 node.append(form,state,source,body);
 function paint(){
  if(!loaded)return;
  if(from.value&&(!reviewDate(from.value)||from.value>through.value)){body.replaceChildren();state.textContent='起始日期不能晚于截止日期。';return;}
  const rows=loaded.rows.filter(r=>!from.value||r.date>=from.value);
  chartWidth=Math.round(body.clientWidth);
  body.replaceChildren();node.dataset.security=activeCode;
  state.textContent=rows.length?activeCode+' · '+rows.length+' 根原始日线 · '+rows[0].date+' 至 '+rows.at(-1).date:'本次返回的历史范围内没有符合起始日期的日线。';
  source.textContent=loaded.source+' · 原取得时点 '+dateTime(loaded.receivedAt)+' · 前复权 · 价格：元；成交量沿原记录单位，缺失或无效值不补造。历史日期不代表实时行情。';
  if(rows.length){
   const checked=rows.map(r=>({...r,volume:Number.isFinite(r.volume)&&r.volume>=0?r.volume:undefined}));
   body.append(historicalCandleChart(checked,[],undefined,{active,containerWidth:chartWidth,selectedDate:inspectionDate,onSelect:date=>{inspectionDate=date;}}),
    dailyCandleChart(rows,{code:activeCode}).querySelector('.fy-candle-data'));
  }
 }
 function load(){
  const selected=activeCode,day=reviewDate(through.value);
  if(!active())return Promise.resolve();
  if(!/^\d{6}$/.test(selected)){state.textContent='选择股票后读取原始历史行情；尚未绘制示意走势。';return Promise.resolve();}
  const today=new Date(Date.now()+28800000).toISOString().slice(0,10);
  if(!day||day>today||from.value&&(!reviewDate(from.value)||from.value>day)){state.textContent='请选择有效历史日期，起始日期不能晚于截止日期。';return Promise.resolve();}
  const key=selected+':'+day+':'+(ctx.state?.closeScan?.snapshotId||'');if(pending&&pendingKey===key)return pending;
  controller?.abort();controller=new AbortController();const signal=controller.signal,id=++turn;pendingKey=key;
  loaded=null;inspectionDate=null;body.replaceChildren();source.textContent='';state.textContent='正在读取 '+selected+' 原始历史日线…';
  const end=new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  const request=Promise.resolve().then(async()=>{
   const read=url=>ctx.api(url,{signal,timeoutMs:12000});
   const binding=ctx.state?.closeScan?.day===day?await stockCloseBinding(ctx.state,selected,read):null;
   const url=closeStockUrl('/api/kline?'+new URLSearchParams({code:selected,n:'100',end}),binding);
   const result=checkCloseStock(await read(url),binding);
   if(binding&&result.rows?.at(-1)?.date!==day)throw Error('日线未覆盖所选收盘日期');
   return result;
  });
  const job=Promise.resolve(request).then(result=>{
   if(!active()||signal.aborted||id!==turn||selected!==activeCode)return;
   loaded=readDecisionMiniKline(result,{code:selected,day,limit:90});paint();
  }).catch(error=>{
   if(!active()||signal.aborted||id!==turn)return;
   state.textContent='历史图暂不可用：'+(error.name==='AbortError'?'读取未完成':error.message||'原数据未返回');
   source.textContent='保留原来源、证券、复权及时点门禁，缺失时不补画价格。';
  }).finally(()=>{if(pending===job){pending=null;pendingKey='';}});
  pending=job;return job;
 }
 from.addEventListener('change',()=>{if(loaded&&active())paint();});
 through.addEventListener('change',()=>{turn++;controller?.abort();pending=null;loaded=null;body.replaceChildren();source.textContent='';state.textContent='日期已调整，点击读取历史图核对新范围。';});
 ctx.onStockSelection?.(selection=>{
  const value=selection?.code;if(!active()||!/^\d{6}$/.test(value||''))return;
  activeCode=value;code.value=value;void load();
 });
 ctx.onState?.((value,options)=>{if(active()&&options?.manual)void load();});
 const repaint=createLocalRenderQueue(paint,{signal:ctx.signal});
 const resize=typeof globalThis.ResizeObserver==='function'?new ResizeObserver(entries=>{if(loaded&&active()&&Math.abs(entries[0].contentRect.width-chartWidth)>12)repaint.schedule();}):null;
 resize?.observe(body);
 ctx.signal?.addEventListener('abort',()=>{turn++;controller?.abort();resize?.disconnect();loaded=null;body.replaceChildren();},{once:true});
 if(activeCode)void load();else state.textContent='选择股票后读取原始历史行情；尚未绘制示意走势。';
 return node;
}
