import {opportunityEventLabel} from './opportunity-radar.js';
import {h,button,dateTime,format} from './ui.js';
import {activeBook,bookHeaders} from './shortline/book-session.mjs';
import {syncedDataset,comparisonSeries} from './kline-synced-history.js';
import {observationWindows} from './opportunity-observation-window.mjs';

const names={trend:'趋势',fund:'资金',position:'位置',support:'承接'};
const colors={stock:'#e572a7',sector:'#a58cf3',index:'#8d98a8'};
const note=t=>h('p',{class:'fy-muted'},t);
export function scoreChart(scores){
 const a=scores.at(-2),b=scores.at(-1);
 if(!a||!b)return note('需要两份同股原评分归档。');
 const changed=a.model&&b.model&&a.model!==b.model;
 const summary=h('p',{},dateTime(a.at)+' → '+dateTime(b.at)+' · 原综合分 '+a.total+' → '+b.total+' · '+(changed?'版本已变化，跨版不可比':b.model&&a.model?'记录版本 '+b.model.slice(0,12):'版本未知'));
 const weighted=!changed&&a.model&&a.model===b.model&&Object.keys(names).every(k=>Number.isFinite(a.weights?.[k])&&a.weights[k]===b.weights?.[k]);
 const axisLimit=Math.max(1,...Object.keys(names).map(k=>Number.isFinite(a.axes[k])&&Number.isFinite(b.axes[k])?Math.abs(b.axes[k]-a.axes[k]):0));
 const selected=note('点选维度核对两次评分依据。');
 const rows=Object.keys(names).map(key=>{
  const prev=a.axes[key],next=b.axes[key],known=Number.isFinite(prev)&&Number.isFinite(next);
  const delta=known?next-prev:null,points=weighted&&known?delta*b.weights[key]:null;
  const choose=()=>{selected.textContent=names[key]+' · 上次 '+(a.why?.[key]||'无原始理由')+' · 本次 '+(b.why?.[key]||'无原始理由')+' · 权重 '+(Number.isFinite(b.weights?.[key])?format(100*b.weights[key],1)+'%':'未知');};
  return h('button',{type:'button',class:'fy-score-delta',onClick:choose,'aria-label':'查看'+names[key]+'评分依据'},h('span',{},names[key]),h('span',{class:'fy-delta-track',hidden:!known||changed,'aria-label':names[key]+'原维度分差'},
    h('i',{class:delta<0?'negative':'positive',style:'width:'+(48*Math.abs(delta||0)/axisLimit)+'%'})),h('span',{},(prev??'未知')+' → '+(next??'未知')+(known&&!changed?'（'+(delta>0?'+':'')+delta+'）'+(points!==null?' · 加权 '+(points>0?'+':'')+format(points,2):''):'')));
 });
 let scenario=null;
 const valid=Object.keys(names).every(k=>Number.isFinite(b.axes[k])&&Number.isFinite(b.weights?.[k]));
 if(valid&&Number.isFinite(b.cap)){
  const factor=h('select',{'aria-label':'假设变化维度'},Object.entries(names).map(([k,v])=>h('option',{value:k},v)));
  const slider=h('input',{type:'range',min:0,max:100,step:1,'aria-label':'假设维度分'}),answer=note('');
  function recompute(){
   const total=Object.keys(names).reduce((sum,k)=>sum+(k===factor.value?Number(slider.value):b.axes[k])*b.weights[k],0);
   answer.textContent='假设 '+names[factor.value]+' 为 '+slider.value+' 分，其余维度与阶段封顶保持冻结值，模型综合分为 '+format(Math.min(b.cap,total),1)+'。';
  }
  factor.onchange=()=>{slider.value=b.axes[factor.value];recompute();};slider.oninput=recompute;factor.onchange();
  scenario=h('details',{class:'fy-details'},h('summary',{},'假设条件敏感性'),factor,slider,answer);
 }
 return h('section',{},summary,note('维度分差 · 左减右增 · 刻度 ±'+format(axisLimit,1)+' 分'),...rows,selected,scenario,...Object.keys(names).filter(k=>a.axes[k]!==b.axes[k]).map(k=>note(names[k]+' · '+(a.axes[k]===null?'由未知变为已确认':b.axes[k]===null?'原依据已不可用':b.axes[k]>a.axes[k]?'新增支持':'支持减弱')+' · '+(b.why?.[k]||'原归档未留原因'))),note('各条表示原模型维度分变化。总分还受权重、阶段封顶和舍入影响。'));
}

export function mountStockStudy(ctx,{code,day,signal,getBars,getBasis=()=>null,historical=false}){
 const host=h('section',{class:'fy-stack'}),events=h('div'),score=h('div'),compare=h('div'),pricePlot=h('div',{class:'fy-archive-price-plot'}),feedback=h('div');
 let chart=null,candles=null,volumes=null,markers=null,markerById=new Map(),savedBars=[],drawnEvents=null,shownHistory=[],comparison=null,readId=0,liveRevision=null,refreshing=false;
 let referenceRows=[],comparisonBars=null,referenceStock=null,syncing=false;
 const readout=note(''),basisNote=note('');
 const windows=h('section',{class:'fy-observation-windows','aria-label':'按原候选身份的观测窗口'});
 function align(source,target,range){
  if(syncing||!range||!target||!referenceRows.length)return;
  const key=t=>typeof t==='string'?t:t&&typeof t==='object'?[t.year,String(t.month).padStart(2,'0'),String(t.day).padStart(2,'0')].join('-'):null;
  const begin=key(range.from),end=key(range.to);if(!begin||!end)return;
  const first=referenceRows[0].time,last=referenceRows.at(-1).time;
  const from=begin<first?first:begin,to=end>last?last:end;if(from>=to)return;
  const current=target.timeScale().getVisibleRange();
  if(current&&key(current.from)===from&&key(current.to)===to)return;
  syncing=true;try{target.timeScale().setVisibleRange({from,to});}finally{syncing=false;}
 }
 function cross(p,fromPrice){
  if(!p.sourceEvent||syncing)return;
  const target=fromPrice?comparison:chart;
  if(!p.point||!p.time){target?.clearCrosshairPosition();return;}
  const t=typeof p.time==='string'?p.time:p.time.year?String(p.time.year)+'-'+String(p.time.month).padStart(2,'0')+'-'+String(p.time.day).padStart(2,'0'):'';
  const bar=savedBars.find(b=>b.time===t),ref=referenceRows.find(b=>b.time===t);
  readout.textContent=t+(bar?' · 收盘 '+format(bar.close,2)+' 元':'')+(ref?' · 对板块相对表现 '+format((ref.stock/ref.sector-1)*100,2)+'% · 对大盘 '+format((ref.stock/ref.index-1)*100,2)+'%':'');
  const archived=shownHistory.filter(e=>stamp(e.at)===t);
  const flow=archived.findLast(e=>e.funds)?.funds;
  if(archived.length)readout.textContent+=' · '+[...new Set(archived.map(e=>e.label))].join('、');
  if(flow)readout.textContent+=' · 当日归档资金净额 '+format(flow.amount)+' 元 · '+dateTime(flow.at)+' · '+flow.source;
  const raw=(comparisonBars||getBars()).find(r=>r.date===t);
  if(Number.isFinite(raw?.amount)&&raw.amountMode)readout.textContent+=' · '+raw.amountMode+' '+format(raw.amount)+' 元';
  if(!target||!bar||!ref)return;
  syncing=true;try{target.setCrosshairPosition(fromPrice?ref.stock:bar.close,t,fromPrice?referenceStock:candles);}finally{syncing=false;}
 }
 const live=()=>!signal.aborted&&host.isConnected;
 const book=activeBook();
 const stamp=ms=>new Date(ms+28800000).toISOString().slice(0,10);
 const link=h('a',{href:'https://www.tradingview.com/',target:'_blank',rel:'noopener noreferrer'},'TradingView Lightweight Charts™');
 const status=note('正在读取归档…');
 const showEvent=e=>{
  feedback.replaceChildren(h('strong',{},dateTime(e.at)+' · '+e.label),note('原始报价 '+format(e.price)+' 元 · '+dateTime(e.quoteAt)),
   ...(e.funds?[note('归档资金净额 '+format(e.funds.amount)+' 元 · '+e.funds.source+' · '+e.funds.method+' · '+dateTime(e.funds.at))]:[]),
   ...(e.conditions||[]).map(m=>note(m.label+' · '+m.reason+' · '+m.invalidWhen)),note(e.reason||''),
   note(e.signalId?'冻结证据 '+e.signalId:'无独立冻结证据回执'));
  if(e.signalId&&ctx.role==='edit'){
   const out=h('p');feedback.append(button('读取原始证据',async()=>{
    try{const q=new URLSearchParams({code,date:stamp(e.at),id:e.signalId});const r=await ctx.api('/api/signals/evidence?'+q,{signal});
     if(live()&&out.isConnected){const proof=r?.records?.[0]?.evidence;out.textContent=proof?JSON.stringify(proof,null,2):'原证据不可用';}
    }catch(err){if(out.isConnected)out.textContent=err.message;}
   }),out);
  }
 };
 const chartOptions=()=>({autoSize:true,height:260,timeScale:{rightOffset:6},layout:{background:{color:'transparent'},textColor:getComputedStyle(host).color},grid:{vertLines:{visible:false},horzLines:{color:'rgba(150,125,155,.18)'}},localization:{locale:'zh-CN'}});
 function syncBars(){
  if(!candles)return;
  basisNote.textContent=comparisonBars?'日 K 价格口径 · 不复权 · 与三线使用相同交易日和原收盘价':'日 K 价格口径 · '+({qfq:'前复权',unadjusted:'不复权'}[getBasis()]||'原行情未声明');
  const source=(comparisonBars||getBars()).slice(-240);
  const bars=source.map(r=>({time:r.date,open:r.open,high:r.high,low:r.low,close:r.close}));
  const prefix=bars.length>=savedBars.length&&savedBars.every((r,i)=>i===savedBars.length-1&&bars[i].time===r.time||JSON.stringify(bars[i])===JSON.stringify(r));
  const volume=i=>Number.isFinite(source[i].volume)&&source[i].volume>=0?{time:bars[i].time,value:source[i].volume,color:bars[i].close>=bars[i].open?'#a64f61':'#508671'}:{time:bars[i].time};
  if(!savedBars.length||!prefix){candles.setData(bars);volumes.setData(bars.map((_,i)=>volume(i)));chart.timeScale().fitContent();}
  else for(let i=savedBars.length-1;i<bars.length;i++){if(JSON.stringify(savedBars[i])!==JSON.stringify(bars[i]))candles.update(bars[i]);volumes.update(volume(i));}
  const unchangedDates=bars.length===savedBars.length&&bars.every((r,i)=>r.time===savedBars[i].time);
  savedBars=bars;
  if(drawnEvents===shownHistory&&unchangedDates)return;
  drawnEvents=shownHistory;
  const dates=new Set(bars.map(r=>r.time)),dailyEvents=new Map();markerById=new Map();
  const marks=[];
  for(const e of shownHistory){
   const time=stamp(e.at);if(!dates.has(time))continue;
   if(!dailyEvents.has(time))dailyEvents.set(time,[]);dailyEvents.get(time).push(e);
  }
  for(const [time,items] of dailyEvents){
   const risk=items.some(e=>e.kind==='risk'||e.kind==='invalidated'),id='archive-'+time;
   markerById.set(id,items);
   marks.push({id,time,position:'aboveBar',shape:risk?'arrowDown':'circle',color:risk?'#c87b36':'#ce68a1',
    text:items.length===1?items[0].label:items[0].label+' +'+(items.length-1)});
  }
  markers.setMarkers(marks);
  pricePlot.setAttribute('aria-label',bars.length+' 根原始日K，'+marks.length+' 个归档标记');
 }
 let chartModule;
 async function init(){
  chartModule=await import('./vendor/lightweight-charts/lightweight-charts.standalone.production.mjs');
  if(!live())return;
  chart=chartModule.createChart(pricePlot,chartOptions());
  chart.timeScale().subscribeVisibleTimeRangeChange(r=>align(chart,comparison,r));chart.subscribeCrosshairMove(p=>cross(p,true));
  candles=chart.addSeries(chartModule.CandlestickSeries,{upColor:'#d35461',downColor:'#299876',borderVisible:false,wickUpColor:'#d35461',wickDownColor:'#299876'});
  chart.priceScale('right').applyOptions({scaleMargins:{top:.18,bottom:.22}});
  volumes=chart.addSeries(chartModule.HistogramSeries,{priceScaleId:'volume',priceFormat:{type:'volume'},priceLineVisible:false,lastValueVisible:false});
  volumes.priceScale().applyOptions({scaleMargins:{top:.86,bottom:0}});
  markers=chartModule.createSeriesMarkers(candles,[]);chart.subscribeClick(p=>{
   const t=p.time,dayKey=typeof t==='string'?t:t?.year?[t.year,String(t.month).padStart(2,'0'),String(t.day).padStart(2,'0')].join('-'):null;
   const items=markerById.get(p.hoveredObjectId)||markerById.get('archive-'+dayKey);if(!items)return;
   showEvent(items[0]);
   if(items.length>1)feedback.prepend(h('div',{class:'fy-inline'},items.map(e=>button(dateTime(e.at)+' '+e.label,()=>showEvent(e),'quiet'))));
  });syncBars();await refresh();
 }
 async function refresh(){
  if(!live()||refreshing)return;
  refreshing=true;const revisionAtRead=ctx.state?.opportunityRadar?.revision;
  try{const fromDay=new Date(Date.parse(day+'T00:00:00Z')-365*86400000).toISOString().slice(0,10);
   const q=new URLSearchParams({view:'research',code,day,fromDay});const r=await ctx.api('/api/opportunity-radar?'+q,{signal});if(!live())return;
   if(!r.ok)throw Error('归档无法读取');const rows=r.result.rows.filter(x=>x.code===code);
   shownHistory=rows.flatMap(row=>row.events).map(e=>({...e,label:opportunityEventLabel(e),signalId:e.evidence?.signalId}));
   for(const receipt of rows.flatMap(row=>row.queues))shownHistory.push({...receipt,label:receipt.label||'原推送记录',price:null,quoteAt:null});
   shownHistory.sort((a,b)=>a.at-b.at);events.replaceChildren(...shownHistory.map(e=>button(dateTime(e.at)+' '+e.label,()=>showEvent(e),'quiet')));
   const coverage=observationWindows(r.result.rows,{code,until:r.result.until});
   windows.replaceChildren(note('归档观测窗口 · 按证券、交易日与原候选身份分开；仅离散报价点，点间路径未留存，不代表连续分钟覆盖或全天最高收益。'),
    ...coverage.windows.slice(0,8).map(w=>h('details',{class:'fy-details'},h('summary',{},w.day+' · 原候选 '+w.rootSignalId.slice(0,12)),
     note('首次发现 '+dateTime(w.discoveredAt)+' · 留存报价 '+dateTime(w.from)+' → '+dateTime(w.until)+' · '+w.samples+' 个独立时点'),
     note('实际知悉 '+dateTime(w.firstKnownAt)+' → '+dateTime(w.lastKnownAt)+' · '+w.intervalCount+' 段点间跨度，连续路径未知'),
     note(w.maxObservedPct===null?'原始起点、同一时点价格或数值边界待核验，变动极值未知。':w.samples<2?'仅留存首点，后续价格变化未知。':
      '留存观测最大变动 '+format(w.maxObservedPct,2)+'% · 最小变动 '+format(w.minObservedPct,2)+'%；仅限本身份的离散点，不是完整路径最大有利/不利变化。'),
     w.withdrawalAt?note('已归档失效或风险 '+dateTime(w.withdrawalAt)+'，此后不延长该候选观测路径。'):null)),
    coverage.windows.length>8?note('当前展示最近 8 / '+coverage.windows.length+' 个独立候选窗口，原记录仍保留。'):null,
    coverage.unknown?note(coverage.unknown+' 份事件缺少可核对的原候选身份或首点；未拼接到其他窗口。'):null,
    !coverage.windows.length?note('此范围缺少可核对的候选窗口，未从当前同股信号补造历史。'):null);
   score.replaceChildren(scoreChart(rows.flatMap(row=>row.scores)));status.textContent=fromDay+' 至 '+day+' · '+shownHistory.length+' 条归档事件 · 仅在同日日K上标记';
   syncBars();liveRevision=revisionAtRead;
  }catch(err){if(live()){status.textContent=err.message;shownHistory=[];feedback.replaceChildren();events.replaceChildren();score.replaceChildren();windows.replaceChildren(note('归档观测窗口读取失败，连续路径及极值未知。'));syncBars();}}finally{refreshing=false;}
 }
 const patternView=h('div'),patterns=button('读取同股历史形态',async()=>{
  patterns.disabled=true;
  try{
   const r=await ctx.api('/api/research/shortline',{headers:bookHeaders(book),signal});
   if(!live()||activeBook()!==book||book==='demo'||r.state?.permissions?.role!=='edit'||(r.state?.book?.id??'main')!==book)return;
   const {archivedPatterns,trailingRegime}=await import('./opportunity-patterns.mjs');if(!live())return;
   const rows=(syncedDataset(r.state,historical?Math.min(Date.now(),Date.parse(day+'T23:59:59+08:00')):Date.now()).stocks.get(code)||[]).filter(b=>b.learningEligible&&b.date<=day);
   const study=archivedPatterns(rows),regime=trailingRegime(rows);
   patternView.replaceChildren(...(regime?[note('截至 '+regime.to+'，近5日与之前20个观测交易日对比 · 收盘对数收益均值 '+format(regime.previous.slope,2)+'% → '+format(regime.current.slope,2)+'% · 日波动 '+format(regime.previous.volatility,2)+'% → '+format(regime.current.volatility,2)+'% · 平均成交股数比 '+(regime.volumeRatio===null?'未知':format(regime.volumeRatio,2)+' 倍')+' · 本次证据最早可用 '+dateTime(regime.knownAt))]:[]),note('离线变化点（使用完整已收盘窗口） · '+(study.breaks.join('、')||'无可报告位置')),
    note('十二根日线同起点对数形态距离；每个历史窗口独立，后五根收盘变动超过 ±1% 分为上涨或下跌。'),
    ...study.samples.map(s=>note(s.from+' 至 '+s.to+' · 距离 '+format(s.distance)+' · '+s.outcomeDay+' '+s.label+' '+format(s.pct)+'%')),
    ...(study.samples.length?[]:[note('同口径历史样本不足。')]));
  }catch(e){if(live())patternView.replaceChildren(note(e.message));}finally{patterns.disabled=false;}
 });
 const lines=button('读取同口径对比',async()=>{
  const id=++readId;lines.disabled=true;
  try{const r=await ctx.api('/api/research/shortline',{headers:bookHeaders(book),signal});
   if(!live()||id!==readId)return;
   if(activeBook()!==book||book==='demo'||r.state?.permissions?.role!=='edit'||(r.state?.book?.id??'main')!==book)throw Error('研究档案授权已改变');
   const cutoff=historical?Math.min(Date.now(),Date.parse(day+'T23:59:59+08:00')):Date.now();
   const data=syncedDataset(r.state,cutoff),rows=comparisonSeries(data,code,day);
   comparison?.remove();comparison=null;referenceRows=[];comparisonBars=null;referenceStock=null;compare.replaceChildren();syncBars();
   if(!rows.length){compare.append(note('缺少至少两日同股、同板块、中证全指的同口径归档。'));return;}
   const plot=h('div',{class:'fy-archive-price-plot'});compare.append(note(rows[0].sectorName+' · 中证全指 · 按期末已知板块归属回看，不复权收盘，共同首日 = 100 · '+rows[0].time+' 至 '+rows.at(-1).time),plot);
   const dates=new Set(rows.map(r=>r.time));
   comparisonBars=data.stocks.get(code).filter(b=>dates.has(b.date));
   savedBars=[];syncBars();
   referenceRows=rows;comparison=chartModule.createChart(plot,chartOptions());
   for(const [key,title] of [['stock','个股'],['sector','板块'],['index','中证全指']]){
    const s=comparison.addSeries(chartModule.LineSeries,{title,color:colors[key]});if(key==='stock')referenceStock=s;s.setData(rows.map(r=>({time:r.time,value:r[key]})));
   }
   comparison.timeScale().fitContent();
   align(comparison,chart,{from:rows[0].time,to:rows.at(-1).time});
   comparison.timeScale().subscribeVisibleTimeRangeChange(r=>align(comparison,chart,r));comparison.subscribeCrosshairMove(p=>cross(p,false));
  }catch(err){if(live()){comparison?.remove();comparison=null;comparisonBars=null;referenceRows=[];savedBars=[];syncBars();compare.replaceChildren(note(err.message));}}finally{lines.disabled=false;}
 });
 host.append(h('h3',{},'发现过程 · 日 K'),status,basisNote,pricePlot,windows,readout,link,events,feedback,h('h3',{},'评分变化归因'),score,h('h3',{},'个股、板块与指数'),ctx.role==='edit'&&book!=='demo'?lines:note('同口径对照需要已授权的研究档案。'),compare,ctx.role==='edit'&&book!=='demo'?h('details',{class:'fy-details'},h('summary',{},'变化点与相似形态研究'),patterns,patternView):null);
 function stop(){readId++;chart?.remove();comparison?.remove();chart=null;candles=null;comparison=null;}
 signal.addEventListener('abort',stop,{once:true});
 queueMicrotask(()=>init().catch(e=>{if(live())status.textContent=e.message;}));
 return {host,update(revision){syncBars();if(chart&&revision!==liveRevision)void refresh();},stop};
}
