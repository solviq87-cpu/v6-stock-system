import {h,format,dateTime} from './ui.js';

// Track the observations already delivered to this authenticated page. Keep the
// latest point per minute per provider. Never interpolate missing sessions.
export function minutePoint(row, day, now=Date.now()){
 const at=row?.vendorQuoteAt??row?.quoteAt??row?.quoteTimestamp,source=row?.quoteSource||row?.source||row?.quoteProvider;
 if(!Number.isSafeInteger(at)||at<=0||at>now||typeof source!=='string'||!source.trim()||!Number.isFinite(row.price)||row.price<=0)return null;
 const stamp=new Date(at+28800000).toISOString(),hm=stamp.slice(11,16);
 if(stamp.slice(0,10)!==day||!(hm>='09:30'&&hm<='11:30'||hm>='13:00'&&hm<='15:00'))return null;
 return {at,value:row.price,source,minute:hm};
}

export function createQuoteTrail(){
 const series=new Map();
 function bucket(key){
  if(!series.has(key)){
   if(series.size>=240)series.delete(series.keys().next().value);
   series.set(key,{groups:new Map(),blocked:new Map()});
  }
  return series.get(key);
 }
 function quarantine(code,at){
  if(!/^\d{6}$/.test(code)||!Number.isSafeInteger(at)||at<=0||at>8e15)return;
  const stamp=new Date(at+28800000).toISOString(),minute=stamp.slice(11,16);
  const {groups,blocked}=bucket(stamp.slice(0,10)+'/'+code);
  blocked.set(minute,Math.max(blocked.get(minute)||0,at));
  for(const rows of groups.values())if(rows.get(minute)?.at<=at)rows.delete(minute);
 }
 function add(row,now=Date.now()){
  if(!/^\d{6}$/.test(row?.code))return;
  const at=row.vendorQuoteAt??row.quoteAt??row.quoteTimestamp;
  if(!Number.isSafeInteger(at)||at<=0||at>now)return;
  const day=new Date(at+28800000).toISOString().slice(0,10),point=minutePoint(row,day,now);
  if(!point)return;
  const key=day+'/'+row.code;
  const {groups,blocked}=bucket(key);
  if(at<=blocked.get(point.minute))return;
  if(row.sourceConflict===true||row.quoteSourceConflict===true||row.quoteStatus==='conflict')return quarantine(row.code,at);
  if(!groups.has(point.source)){if(groups.size>=4)return;groups.set(point.source,new Map());}
  const minutes=groups.get(point.source),previous=minutes.get(point.minute);
  if(previous?.at===at&&previous.value!==point.value)return quarantine(row.code,at);
  if(!previous||point.at>previous.at)minutes.set(point.minute,point);
 }
 return {add,quarantine,read:(code,day)=>new Map([...(series.get(day+'/'+code)?.groups||[])].map(([src,rows])=>[src,new Map(rows)])),clear:()=>series.clear()};
}

export function archivePoints(bars,code,day,now=Date.now()){
 const groups=new Map(),conflicts=new Set();
 for(const b of Array.isArray(bars)?bars:[]){
  if(!b||typeof b!=='object'||typeof b.date!=='string')continue;
  if(b.code!==code||b.role!=='stock'||!['1m','5m'].includes(b.period)||!b.date?.startsWith(day+' ')||
     !Number.isSafeInteger(b.knownAt)||b.knownAt>now||b.knownAt<Date.parse(day+'T15:00:00+08:00')||typeof b.source!=='string'||!b.source.trim()||
     (b.priceBasis!=null&&b.priceBasis!=='unadjusted')||(b.volumeUnit!=null&&b.volumeUnit!=='shares')||
     (b.secid!=null&&b.secid!==(code.startsWith('6')?'1.':'0.')+code)||!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(b.date))continue;
  const hm=b.date.slice(11),m=Number(hm.slice(0,2))*60+Number(hm.slice(3)),origin=m>570&&m<=690?570:m>780&&m<=900?780:null;
  if(origin===null||Number(hm.slice(3))>59||(m-origin)%(b.period==='5m'?5:1)!==0)continue;
  const at=Date.parse(b.date.replace(' ','T')+':00+08:00');
  const point=minutePoint({quoteAt:at,quoteSource:b.source,price:b.close},day,b.knownAt);
  if(!point)continue;
  const key=b.source+' / '+b.period;
  if(!groups.has(key))groups.set(key,new Map());
  const series=groups.get(key),id=JSON.stringify([key,point.minute]),prior=series.get(point.minute);
  if(prior&&prior.value!==point.value){conflicts.add(id);series.delete(point.minute);}
  if(!conflicts.has(id)&&!prior)series.set(point.minute,{...point,source:key});
 }
 return [...groups.values()].sort((a,b)=>b.size-a.size)[0]||new Map();
}

// Split only explicitly bounded minute observations; never interpolate absent prices.
export function observedMinuteRuns(points,maxGapMinutes){
 const runs=[];
 const bounded=Number.isSafeInteger(maxGapMinutes)&&maxGapMinutes>0;
 for(let i=0;i<points.length;i++){
  if(!runs.length||(bounded&&Math.floor(points[i].at/60000)-Math.floor(points[i-1].at/60000)>maxGapMinutes))runs.push([]);
  runs.at(-1).push(i);
 }
 return runs;
}

export function candleSelectionIndex(rows,date){
 const index=typeof date==='string'?rows.findIndex(row=>row.date===date):-1;
 return index>=0?index:rows.length-1;
}

// Reveal a clipped detail tab by moving only its own horizontal strip.
// Invalid geometry or an already visible target does not request movement.
export function stockDetailTabScrollDelta(left,right,itemLeft,itemRight){
 if(![left,right,itemLeft,itemRight].every(Number.isFinite)||right<=left||itemRight<itemLeft)return 0;
 if(itemLeft<left)return itemLeft-left;
 if(itemRight>right)return itemRight-right;
 return 0;
}

// Read-only inspector for the exact normalized rows already drawn on the chart.
export function createCandleInspector(rows,{readDailyReceipt,intraday=false,volumeUnit,selectedDate,onSelect,onIndex,active=()=>true}={}){
 const date=h('strong',{class:'fy-candle-date'});
 const metrics=[['开盘','open'],['最高','high'],['最低','low'],['收盘','close'],[volumeUnit==='shares'?'成交量（股）':volumeUnit==='lots'?'成交量（手）':'成交量（原单位）','volume']];
 if(readDailyReceipt)metrics.splice(-1,1);
 if(intraday)metrics.push(['成交额（元）','amount'],['换手率（%）','turnover'],
  ...[5,10,20].filter(n=>rows.some(r=>Number.isFinite(r['ma'+n]))).map(n=>['MA'+n,'ma'+n]));
 const receiptLine=readDailyReceipt?h('p',{class:'fy-muted','data-candle-receipt':true}):null;
 const measureLabels=[['前收','previous'],['涨跌额','change'],['涨跌幅','changePct'],['振幅','amplitude'],['成交量','shares']];
 const receiptValues=readDailyReceipt?measureLabels.map(([label,key])=>({key,label,node:h('strong',{})})):[];
 const values=metrics.map(([label,key])=>({key,node:h('strong',{}),label}));
 const slider=h('input',{type:'range',min:0,max:Math.max(0,rows.length-1),step:1,'aria-label':'选择已返回的K线观测',disabled:rows.length<2});
 let index=candleSelectionIndex(rows,selectedDate);
 const prev=h('button',{type:'button',class:'fy-button quiet','aria-label':'上一根K线',onClick:()=>select(index-1,true)},'上一根');
 const next=h('button',{type:'button',class:'fy-button quiet','aria-label':'下一根K线',onClick:()=>select(index+1,true)},'下一根');
 const count=h('small',{class:'fy-candle-count'});
 const host=h('section',{class:'fy-candle-inspector','aria-label':'历史K线逐根核对'},h('div',{class:'fy-candle-heading'},h('span',{},intraday?'区间观测':'历史观测'),date,count),
  h('dl',{class:'fy-candle-values'},[...values,...receiptValues].map(({label,key,node})=>h('div',{'data-candle-field':key},h('dt',{},label),h('dd',{},node)))),receiptLine,
  h('div',{class:'fy-candle-nav'},prev,slider,next));
 function select(i,user=false){
  if(!rows.length||!Number.isFinite(i)||!active())return false;
  index=Math.max(0,Math.min(rows.length-1,Math.round(i)));
  const row=rows[index];date.textContent=row.date;
  count.textContent=(index+1)+' / '+rows.length;
  for(const {key,node} of values){
   const value=row[key];
   node.textContent=!Number.isFinite(value)?'待核验':intraday&&(key==='turnover'||key.startsWith('ma'))?
    value.toLocaleString('zh-CN',{maximumFractionDigits:6}):format(value,key==='volume'&&Number.isInteger(value)?0:2);
  }
  if(readDailyReceipt){
   const receipt=readDailyReceipt(row.date);
   const basis={qfq:'前复权',hfq:'后复权',unadjusted:'未复权'};
   receiptLine.textContent=receipt?[receipt.source,basis[receipt.basis],'原取得 '+dateTime(receipt.receivedAt),
    receipt.comparable?'前收取同口径上一交易日收盘':'同口径前收未核实'].join(' · '):'证券、复权口径或原取得时点待核实';
   const exact=value=>value.toLocaleString('zh-CN',{maximumFractionDigits:6});
   if(receipt)receiptLine.append(receipt.amount?' · '+receipt.amount.amountMode+' '+exact(receipt.amount.amount)+' 元':' · 成交额未知');
   for(const {key,node} of receiptValues){
    const value=receipt?.[key];
    if(key==='shares'){
     node.textContent=!Number.isSafeInteger(value)?(receipt?.volumeStatus==='conflict'?'单位或数量冲突':'未知'):
      receipt.originalShares?exact(value)+' 股（原报）':
       Number.isFinite(receipt.originalLots)?exact(receipt.originalLots)+' 手（原报） · '+exact(value)+' 股':exact(value)+' 股';
    }else node.textContent=Number.isFinite(value)?exact(value)+(key==='changePct'||key==='amplitude'?'%':' 元'):'未知';
   }
  }
  slider.value=String(index);slider.setAttribute('aria-valuetext',row.date+' · 收盘 '+(Number.isFinite(row.close)?format(row.close):'待核验'));
  prev.disabled=index===0;next.disabled=index===rows.length-1;
  onIndex?.(index,row);if(user)onSelect?.(row.date);return true;
 }
 slider.addEventListener('input',()=>select(Number(slider.value),true));
 if(index>=0)select(index);
 return {host,select};
}

export function priceLine(points,label,{digits=2,timeLabel,showRange=false,events=[],maxGapMinutes=null}={}){
 const sorted=points.filter(p=>Number.isFinite(p.at)&&Number.isFinite(p.value)).slice().sort((a,b)=>a.at-b.at);
 if(!sorted.length)return h('p',{class:'fy-muted'},'尚无可绘制的记录。');
 const values=sorted.map(p=>p.value),lo=Math.min(...values),hi=Math.max(...values),first=sorted[0],last=sorted.at(-1);
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox',showRange?'-72 0 392 76':'0 0 320 76');svg.setAttribute('role','img');svg.setAttribute('aria-label',label);
 if(showRange){
  // Label observed closes only. A flat series has a single level.
  for(const [value,y] of hi===lo?[[hi,42]]:[[hi,12],[lo,72]]){
   const tick=document.createElementNS(ns,'text');
   tick.setAttribute('x','-2');tick.setAttribute('y',y);tick.setAttribute('text-anchor','end');
   tick.setAttribute('fill','var(--fy-read-ink,var(--product-ink,currentColor))');tick.setAttribute('font-size','12');
   tick.textContent=value.toFixed(digits);svg.append(tick);
  }
 }
 const coords=sorted.map(p=>[4+(p.at-first.at)*312/Math.max(1,last.at-first.at),hi===lo?38:70-(p.value-lo)*64/(hi-lo)]);
 for(const run of observedMinuteRuns(sorted,maxGapMinutes)){
  if(run.length===1){const point=document.createElementNS(ns,'circle');point.setAttribute('cx',coords[run[0]][0]);point.setAttribute('cy',coords[run[0]][1]);point.setAttribute('r','2');point.setAttribute('fill','currentColor');svg.append(point);continue;}
  const line=document.createElementNS(ns,'polyline');line.setAttribute('points',run.map(i=>coords[i].join(',')).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke','currentColor');line.setAttribute('stroke-width','2');svg.append(line);
 }
 for(const event of events){
  if(event.at<first.at||event.at>last.at)continue;
  const x=4+(event.at-first.at)*312/Math.max(1,last.at-first.at),mark=document.createElementNS(ns,'line');
  for(const [key,value] of Object.entries({x1:x,x2:x,y1:3,y2:70,stroke:'currentColor','stroke-dasharray':'2 4'}))mark.setAttribute(key,String(value));
  const title=document.createElementNS(ns,'title');title.textContent=event.label+' · '+new Date(event.at+28800000).toISOString().slice(11,19);mark.append(title);svg.append(mark);
 }
 const dot=document.createElementNS(ns,'circle');dot.setAttribute('cx',coords.at(-1)[0]);dot.setAttribute('cy',coords.at(-1)[1]);dot.setAttribute('r','3');dot.setAttribute('fill','currentColor');svg.append(dot);
 return h('figure',{class:'fy-observed-line'},svg,h('figcaption',{},[timeLabel?.(first),timeLabel?.(last)].filter(Boolean).join(' 至 '),' · 最低 '+format(lo,digits)+' / 最高 '+format(hi,digits)));
}


// One display projection of the already authorized original radar journal.
// The merged radar only retains the representative row's history; source
// summaries are not a substitute for a complete cross-source event archive.
export function projectStockRadarTimeline({radar,selected,code,day,now=Date.now(),canEdit=false}={}){
 const result={state:'missing',day:null,events:[],rejected:0,total:0};
 const instant=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
 const dayOf=t=>instant(t)?new Date(t+28800000).toISOString().slice(0,10):null;
 const text=v=>typeof v==='string'&&v.trim()?v.trim():null;
 const rows=v=>Array.isArray(v)?v:[];
 if(typeof code!=='string'||!/^\d{6}$/.test(code)||!/^\d{4}-\d{2}-\d{2}$/.test(day||'')||!instant(now))return result;
 let record,cutoff=now;
 if(selected?.historicalClose===true){
  // Never borrow today's radar for an explicitly archived stock. The passed
  // archive must carry its original stock/day/signal identity.
  const identities=[selected.rootSignalId,selected.stateEvidenceId,...rows(selected.signalIds)].filter(text);
  if(!canEdit||selected.code!==code||selected.radarDay!==day||selected.poolDay!==day||
     !text(selected.rootSignalId)||!text(selected.signalId)||!identities.includes(selected.signalId)||
     selected.canTrade!==false)return result;
  record=selected;
 }else{
  if(radar?.schemaVersion!==1||radar.scope!=='original-journal-observed-candidates'||radar.canTrade!==false||
    radar.day!==day||!instant(radar.asOf)||radar.asOf>now)return result;
  const matches=rows(radar.items).filter(r=>r?.code===code);
  if(matches.length!==1)return result;
  record=matches[0];cutoff=radar.asOf;
 }
 if(!text(record.rootSignalId)||record.canTrade!==false)return result;
 const sources=rows(record.sourceConclusions);
 // An edit-only merged record is never re-projected for a viewer, including
 // after an identity change. The backend continues to own visibility.
 if(!canEdit&&(record.publicMarketDiscovery!==true||!sources.length||sources.some(s=>s?.scope!=='public')))return result;
 const events=[],seen=new Set();let rejected=0;
 const known=t=>instant(t)&&t<=cutoff&&dayOf(t)===day;
 const add=(kind,at,label,{source=null,quoteAt=null,price=null,reference=null}={})=>{
  if(!known(at)||!text(label)){rejected++;return;}
  const q=known(quoteAt)&&quoteAt<=at?quoteAt:null;
  const event={kind,at,label,source:text(source),quoteAt:q,price:q!==null&&Number.isFinite(price)&&price>0?price:null,reference:text(reference)};
  const key=JSON.stringify(event);if(!seen.has(key)){seen.add(key);events.push(event);}
 };
 add('discovery',record.firstDiscoveredAt,'首次发现',{source:record.firstSource,quoteAt:record.firstQuoteAt,price:record.firstPrice,reference:record.rootSignalId});
 for(const s of sources){
  if(!s||!['public','private'].includes(s.scope)||!text(s.rootSignalId)||!canEdit&&s.scope!=='public')continue;
  for(const hit of rows(s.strategyEvidence)){
   if(!text(hit?.id)||!text(hit?.label)){rejected++;continue;}
   add('strategy',hit.firstSeenAt,'原策略命中 · '+hit.label,{source:hit.source,quoteAt:hit.quoteAt,reference:hit.id});
  }
 }
 const labels={observed:'原条件确认',waiting:'原条件观察',invalid:'原机会失效',conflict:'原证据冲突',unknown:'原条件待核验'};
 const transitions={near:'临界条件',confirmed:'条件确认',strengthened:'信号增强',weakened:'信号减弱',risk:'原风险触发',invalidated:'原机会失效'};
 const ids=new Set([record.rootSignalId,...rows(record.signalIds)].filter(text));
 for(const entry of rows(record.history)){
  if(!entry||!ids.has(entry.signalId)){rejected++;continue;}
  const types=rows(entry.eventTypes).filter(t=>Object.hasOwn(transitions,t));
  const state=Object.hasOwn(labels,entry.kind)?labels[entry.kind]:null;
  if(!state&&!types.length){rejected++;continue;}
  const kind=entry.kind==='invalid'||entry.kind==='conflict'||types.some(t=>t==='risk'||t==='invalidated')?'risk':'condition';
  add(kind,entry.at,[state,...types.map(t=>transitions[t])].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(' · '),
   {quoteAt:entry.quoteAt,price:entry.price,reference:entry.signalId});
 }
 if(canEdit)for(const n of rows(record.notifications)){
  if(!text(n?.status)){rejected++;continue;}
  add('notice',n.at,'原通知回执 · '+n.status,{reference:n.id});
 }
 events.sort((a,b)=>a.at-b.at);
 return {state:events.length?'available':'unavailable',day,events,rejected,total:events.length};
}
const timelineKinds={discovery:'发现',strategy:'策略',condition:'条件',risk:'风险',notice:'通知'};
export function stockRadarTimelineView(projected){
 const events=projected.events;
 const scope=h('p',{class:'fy-muted fy-stock-timeline-scope'},'仅原雷达返回的同股同日记录（主记录保留历史、来源策略摘要及已授权通知回执），不是完整交易链。价格均为原记录观察；通知状态不等于成交或设备送达。');
 if(!events.length)return h('section',{class:'fy-stock-research-timeline'},h('h3',{},'个股研究时间轴'),scope,h('p',{class:'fy-muted'},'当前缺少可核对的原雷达时间轴；不能据此认定无信号或无风险。'));
 const list=h('ol',{class:'fy-stock-timeline-list'});
 const filter=h('select',{'aria-label':'按研究事件类型筛选'},h('option',{value:'all'},'全部原事件'),Object.entries(timelineKinds).map(([value,label])=>h('option',{value},label)));
 const status=h('p',{class:'fy-muted fy-stock-timeline-count',role:'status'});
 let limit=30;
 const more=h('button',{type:'button',class:'fy-button quiet',onClick:()=>{limit+=30;paint();}},'显示更多原事件');
 function paint(){
  const visible=events.filter(e=>filter.value==='all'||e.kind===filter.value);
  status.textContent=projected.day+' · 可读 '+events.length+' 条，匹配 '+visible.length+' 条，显示 '+Math.min(limit,visible.length)+' 条'+(projected.rejected?'；另有 '+projected.rejected+' 条无法核对':'');
  list.replaceChildren(...visible.slice(0,limit).map(e=>h('li',{'data-timeline-kind':e.kind},
    h('time',{},dateTime(e.at)),h('div',{},h('small',{class:'fy-stock-timeline-type'},timelineKinds[e.kind]),h('strong',{},e.label),
     e.quoteAt?h('p',{},'原报价时点 '+dateTime(e.quoteAt)+(e.price!==null?' · 原记录价 '+format(e.price)+' 元':'')):null,
     e.source?h('small',{},'原来源 '+e.source):null,e.reference?h('small',{},'原引用 '+e.reference):null))));
  more.hidden=visible.length<=limit;
 }
 filter.addEventListener('change',()=>{limit=30;paint();});paint();
 return h('section',{class:'fy-stock-research-timeline'},h('h3',{},'个股研究时间轴'),scope,filter,status,list,more);
}
