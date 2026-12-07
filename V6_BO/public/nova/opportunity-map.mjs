import {h,button,dateTime,format} from './ui.js';
import {marketRectangles} from './intelligence-view.mjs';
import {projectHotspotCatalysts} from './event-research.mjs';

const options={sector:'行业',concepts:'概念',market:'市场',families:'策略类别',status:'机会阶段'};
const stages={observing:'条件成立',invalidated:'条件失效',waiting:'条件观察',unknown:'待核验',conflict:'证据冲突'};
const eventNames={discovery:'首次发现',near:'临界条件',observed:'条件确认',enhanced:'信号增强',weakened:'信号减弱',risk:'风险触发',invalidated:'机会失效',reference:'研究参考'};
const groups={intraday:'盘中',latent:'潜伏',auction:'竞价',relay:'接力',leader:'龙头',repair:'修复',trend:'趋势',funds:'资金',sector:'板块',event:'事件',resonance:'共振'};
const svg=(tag,attrs,content)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(content)n.textContent=content;return n;};
const note=t=>h('p',{class:'fy-muted'},t);
const percent=n=>Number.isFinite(n)?format(n,2)+'%':'未知';
const market=c=>/^6/.test(c)?'沪市':/^(00|30)/.test(c)?'深市':/^(4|8|92)/.test(c)?'北交所':'未知';

export function groupOpportunities(rows,dimension){
 const by=new Map();
 for(const r of rows){
  if(r.firstLiveAt===null)continue;
  const e=r.events.at(-1);
  const values={sector:[r.sector],concepts:r.concepts,market:[market(r.code)],families:e?.families?.map(k=>groups[k]||k),status:[stages[e?.status]]}[dimension];
  for(const name of new Set(values?.length?values:['未知'])){
   const key=name||'未知';if(!by.has(key))by.set(key,{name:key,rows:[],observing:0,invalidated:0});
   const g=by.get(key);g.rows.push(r);if(e?.status==='observing')g.observing++;if(e?.status==='invalidated')g.invalidated++;
  }
 }
 return [...by.values()].sort((a,b)=>b.rows.length-a.rows.length||a.name.localeCompare(b.name,'zh'));
}
export function rotationTrail(frames,name){
 const points=[];let previous=null;
 for(const frame of frames){
  const group=frame.groups.find(g=>g.name===name);
  if(!group||!previous||previous.group.members!==group.members||previous.frame.population!==frame.population){points.length=0;}
  else points.push({...group,at:frame.at,delta:group.relative-previous.group.relative,benchmark:frame.mean});
  previous=group?{group,frame}:null;
 }
 return points;
}
function rotationChart(frames,name){
 const points=rotationTrail(frames,name);
 if(!points.length)return note('需要两批同来源、同成分的全市场行情，才能比较相对强度。');
 const graph=svg('svg',{viewBox:'0 0 420 210',role:'img','aria-label':'板块相对涨幅和变化轨迹'});
 const xMax=Math.max(.01,...points.map(p=>Math.abs(p.relative))),yMax=Math.max(.01,...points.map(p=>Math.abs(p.delta)));
 const x=p=>210+175*p.relative/xMax,y=p=>105-76*p.delta/yMax;
 for(const [x,y,fill] of [[0,0,'#ac75ad'],[210,0,'#d05a90'],[0,105,'#479e8a'],[210,105,'#b49659']])graph.append(svg('rect',{x,y,width:210,height:105,fill,opacity:'.13'}));
 graph.append(svg('path',{d:'M14 105H406 M210 12V198',stroke:'currentColor','stroke-dasharray':'4 4',opacity:'.45'}));
 for(const [label,a,b] of [['改善',16,20],['领先',370,20],['落后',16,200],['减弱',370,200]])graph.append(svg('text',{x:a,y:b,fill:'currentColor','font-size':12},label));
 graph.append(svg('polyline',{points:points.map(p=>x(p)+','+y(p)).join(' '),fill:'none',stroke:'#d86ca5','stroke-width':2}));
 const info=note('');const describe=p=>info.textContent=dateTime(p.at)+' · 超额 '+format(p.relative,2)+' 个百分点 · 较上批 '+format(p.delta,2)+' 个百分点 · 上涨 '+p.up+'/'+p.count+' 只 · 样本平均涨幅 '+percent(p.benchmark)+(p.leaders?.length?' · 同期涨幅居前 '+p.leaders.map(q=>q.code+' '+percent(q.pct)).join('、'):'');
 for(const p of points){const c=svg('circle',{cx:x(p),cy:y(p),r:p===points.at(-1)?6:4,fill:p===points.at(-1)?'#d95395':'#a875c5',tabindex:0});c.addEventListener('click',()=>describe(p));c.addEventListener('focus',()=>describe(p));graph.append(c);}
 describe(points.at(-1));return h('figure',{},graph,info,h('figcaption',{},'横轴为板块等权涨幅减合格样本等权涨幅，纵轴为该差值较上批的变化（百分点）。'));
}
export function mountOpportunityMap(ctx,{getDay=()=>'',onDayChange,review=false,root}={}){
 const memory=ctx.viewMemory,key=review?'opportunityReviewMap':'opportunityMap',saved=memory?.[key];
 const date=h('input',{type:'date','aria-label':'研究交易日'}),dim=h('select',{'aria-label':'热力图分组'},Object.entries(options).map(([k,v])=>h('option',{value:k},v)));
 const tone=h('select',{'aria-label':'热力图着色'},[['count','机会数量'],['pct','实际价格涨跌'],['score','原模型分数']].map(([v,k])=>h('option',{value:v},k)));
 const sector=h('select',{'aria-label':'轮动板块'}),rotation=h('div'),map=h('div'),members=h('div'),timeline=h('div'),status=note('');
 let data=null,chosen=typeof saved?.chosen==='string'?saved.chosen:'',ticket=0,revision=null,lastDay='',replay=saved?.replay===true,until=null,busy=false;
 if(Object.hasOwn(options,saved?.dimension))dim.value=saved.dimension;
 if(['count','pct','score'].includes(saved?.tone))tone.value=saved.tone;
 if(typeof saved?.day==='string')date.value=saved.day;
 if(Number.isSafeInteger(saved?.until)&&saved.until>0&&saved.until<=Date.now()){
  until=saved.until;replay=true;date.value=new Date(until+28800000).toISOString().slice(0,10);
 }
 let preferredSector=typeof saved?.sector==='string'?saved.sector:'';
 const quality=h('div'),ledger=h('div'),riskPairs=h('div');

 const catalystOutput=h('div',{'aria-live':'polite'});
 let catalystTurn=0;
 const resetCatalysts=()=>{catalystTurn++;catalystOutput.replaceChildren(note(ctx.role==='edit'?'按当前板块最后一批行情时点手动读取原新闻档案；未发起请求。':'原新闻档案需要编辑权限；当前仅显示行情研究。'));};
 const catalystRead=button('核对板块消息线索',async()=>{
  const selected=data,frame=selected?.frames.at(-1),name=sector.value,turn=++catalystTurn;
  const active=()=>turn===catalystTurn&&selected===data&&sector.value===name&&root.open&&!ctx.signal?.aborted&&ctx.role==='edit';
  if(!frame||!name||!active()){catalystOutput.replaceChildren(note('缺少当前板块的原行情批次或编辑权限。'));return;}
  catalystRead.disabled=true;catalystOutput.replaceChildren(note('正在读取原时点新闻档案…'));
  try{
   const query=new URLSearchParams({asOf:String(frame.at),limit:'200',offset:'0'});
   const response=await ctx.api('/api/research/news-evidence?'+query,{signal:ctx.signal});
   if(!active())return;
   const result=projectHotspotCatalysts(response?.ok===true?response.result:null,frame,name);
   if(result.status!=='bounded-clues'){catalystOutput.replaceChildren(note('新闻证据不可用、截点不一致或原档案缺失；催化未知。'));return;}
   const labels={'timely-clue':'当时已归档的近24小时关联线索','inactive':'已撤回或被替代，不作支持','unknown':'时间或修订证据不足','older':'较早消息，不作本批新催化'};
   const clock=t=>Number.isSafeInteger(t)?dateTime(t):'未知';
   catalystOutput.replaceChildren(
    note('行情观测 '+dateTime(result.asOf)+' · 板块超额 '+(result.marketRelative===null?'未知':format(result.marketRelative,2)+' 个百分点')),
    note('新闻范围：读取 '+result.inspected+'/'+result.total+' 条修订；匹配 '+result.matching+' 条，最多展示12条。'+(result.partial?'范围不完整，不能据此断言没有其他消息。':'仅代表本地归档，不代表全市场资讯。')),
    note('消息标题提及板块或关联原批次领涨证券，只是研究线索；消息与行情因果未知。'),
    ...result.items.map(item=>h('div',{},h('strong',{},item.title||'标题未知'),
     note(labels[item.status]+' · '+item.source+' · '+(item.titleMatch?'标题提及板块':'')+(item.leaderCodes.length?' · 关联领涨样本 '+item.leaderCodes.join('、'):'')+
      ' · '+(item.sourceDeclaredSupport?'来源声明完整，未独立核实':'完整原文或有效支持未核实')),
     item.removedAssociation?note('原修订曾关联此板块，当前版本已移除关联；不作当前催化。原标题：'+item.priorMatch.title):null,
     note('发布 '+clock(item.publishedAt)+' · 收录 '+clock(item.receivedAt)+' · 归档 '+clock(item.recordedAt)+(item.editionAt===null?'':' · 修订 '+clock(item.editionAt))),
     item.clues.length?note('文本线索：'+item.clues.join('、')):null,
     item.url?h('a',{href:item.url,target:'_blank',rel:'noopener noreferrer'},'原始来源'):note('原始链接未知'),
     h('details',{},h('summary',{},'归档引用'),h('p',{style:'overflow-wrap:anywhere'},item.eventHash),item.priorMatch?h('p',{style:'overflow-wrap:anywhere'},'曾关联的修订 '+item.priorMatch.eventHash):null))),
    result.items.length?null:note('本次有界档案未匹配到线索；催化仍未知。'));
  }catch{if(active())catalystOutput.replaceChildren(note('新闻证据读取失败或权限已改变；催化未知。'));}
  finally{catalystRead.disabled=false;}
 });
 resetCatalysts();

 const correlations=button('核对候选历史相关性',async()=>{
  const request=ticket,selected=data,check=()=>request===ticket&&selected===data&&root.open&&!ctx.signal?.aborted;
  if(!selected||ctx.role!=='edit')return;
  correlations.disabled=true;
  try{
   const {activeBook,bookHeaders}=await import('./shortline/book-session.mjs'),book=activeBook();
   if(!check()||book==='demo')return;
   const response=await ctx.api('/api/research/shortline',{headers:bookHeaders(book),signal:ctx.signal});
   if(!check()||activeBook()!==book)return;
   if(response.state?.permissions?.role!=='edit'||(response.state?.book?.id??'main')!==book)throw Error('研究权限已改变');
   const {syncedDataset,candidateCorrelations}=await import('./kline-synced-history.js');
   if(!check()||activeBook()!==book)return;
   const codes=selected.rows.map(r=>r.code).sort(),pairs=candidateCorrelations(syncedDataset(response.state,selected.until),codes,selected.day);
   riskPairs.replaceChildren(note('按代码顺序取 '+Math.min(24,codes.length)+' / '+codes.length+' 只，最多 60 段不复权收盘收益。可比区间至少 20 段。'),
    ...(pairs.length?pairs.slice(0,8).map(p=>note(p.one+' · '+p.other+'　相关系数 '+format(p.r,2)+'（'+p.n+' 段）')):[note('共同历史或方差不足，相关性未知。')]));
  }catch(e){if(check())riskPairs.replaceChildren(note(e.message));}finally{correlations.disabled=false;}
 });
 const breakdown=h('select',{'aria-label':'质量报告分组'},[['sector','行业板块'],['strategy','发现策略'],['period','发现时段'],['environment','发现时市场环境']].map(([v,n])=>h('option',{value:v},n)));
 const breakdownOutput=h('div',{'aria-live':'polite'});
 function groupQuality(){
  if(!data)return;
  const bins=new Map();
  for(const row of data.rows){
   const first=row.events[0],last=row.events.at(-1);if(!first||!last)continue;
   const frame=data.frames.findLast(f=>f.at<=first.at&&first.at-f.at<=15000);
   const tm=new Date(first.at+28800000).toISOString().slice(11,16);
   const labels=breakdown.value==='sector'?[row.sector||'行业未知']:breakdown.value==='strategy'?(first.strategies?.length?first.strategies:['原策略未知']):
    breakdown.value==='period'?[tm.slice(0,3)+(tm.slice(3)<'30'?'00–'+tm.slice(0,3)+'29':'30–'+tm.slice(0,3)+'59')]:
    [!Number.isFinite(frame?.mean)?'同期市场批次未知':frame.mean>0?'合格样本平均上涨':frame.mean<0?'合格样本平均下跌':'合格样本平均持平'];
   for(const label of new Set(labels)){
    const bin=bins.get(label)||{count:0,confirmed:0,invalid:0,accepted:0,failed:0,pending:0};
    bin.count++;if(last.status==='observing')bin.confirmed++;if(last.status==='invalidated')bin.invalid++;
    if(row.queues?.some(p=>p.gatewayAccepted===true))bin.accepted++;
    if(row.queues?.some(p=>p.status==='not-sent'||p.status==='unconfirmed'))bin.failed++;
    if(!(row.queues||[]).length||row.queues.every(p=>p.gatewayAccepted!==true))bin.pending++;
    bins.set(label,bin);
   }
  }
  breakdownOutput.replaceChildren(...[...bins].sort((a,b)=>b[1].count-a[1].count||a[0].localeCompare(b[0],'zh')).map(([key,n])=>
   note(key+' · 发现 '+n.count+' 只 · 条件成立 '+n.confirmed+' · 失效 '+n.invalid+' · 网关有受理 '+n.accepted+' · 有拒绝或未确认 '+n.failed+' · 缺少受理凭据 '+n.pending)));
 }
 if(['sector','strategy','period','environment'].includes(saved?.breakdown))breakdown.value=saved.breakdown;
 breakdown.onchange=()=>{remember();groupQuality();};
 const cursor=h('input',{type:'datetime-local',step:1,'aria-label':'北京时间回放时点'});
 if(until!==null)cursor.value=new Date(until+28800000).toISOString().slice(0,19);
 const cutoff=()=>Date.parse(cursor.value+'+08:00');
 function remember(){
  if(memory)memory[key]={dimension:dim.value,tone:tone.value,chosen,sector:sector.value||preferredSector,breakdown:breakdown.value,
   day:until!==null?data?.day||date.value||lastDay:date.value,until,replay};
 }
 function paint(){
  if(!data)return;
  const grouped=groupOpportunities(data.rows,dim.value);
  if(!grouped.some(g=>g.name===chosen))chosen=grouped[0]?.name||'';
  const cells=marketRectangles(grouped.map(g=>({...g,count:g.rows.length})),{width:600,height:235,weight:'count'});
  const graph=svg('svg',{viewBox:'0 0 600 235',role:'group','aria-label':'按机会股票数分区的热力图'});
  function select(name){chosen=name;remember();const g=grouped.find(x=>x.name===name);if(!g){members.replaceChildren();return;}
   const known=g.observing+g.invalidated;
   const sectorQuote=dim.value==='sector'?data.frames.at(-1)?.groups.find(s=>s.name===name):null;
   const flow=sectorQuote?.flow;
   if(sectorQuote&&sector.value!==name&&[...sector.options].some(o=>o.value===name)){
    sector.value=name;rotation.replaceChildren(rotationChart(data.frames,name));resetCatalysts();
   }
   const latest=Math.min(data.until,data.frames.at(-1)?.at??data.rows.reduce((v,r)=>Math.max(v,r.events.at(-1)?.at||0),0));
   const recent=g.rows.filter(r=>r.firstLiveAt>latest-15*60000&&r.firstLiveAt<=latest).length;
   members.replaceChildren(h('strong',{},name+' · '+g.rows.length+' 只，占 '+percent(100*g.rows.length/data.quality.discovered)),
    ...(sectorQuote?[note('行情样本 '+sectorQuote.count+' 只 · 上涨 '+sectorQuote.up+' 只 · 等权涨幅 '+percent(sectorQuote.mean)+' · 超额 '+format(sectorQuote.relative,2)+' 个百分点'),
      note(flow?'资金估算（元） '+format(flow.amount)+' · '+flow.source+' · '+flow.count+'/'+sectorQuote.count+' 只有同来源数据':'资金统计 · 缺少同口径证据')]:[]),
    note('截至最后观测的近 15 分钟新增 '+recent+' 只 · 最后观测 '+dateTime(latest)),
    note('最近一次归档条件成立 '+g.observing+' / 已知 '+known+' · 失效 '+g.invalidated+' · 状态未知 '+(g.rows.length-known)),
    ...g.rows.slice(0,100).map(row=>button(row.name+' '+row.code,ev=>{
     if(replay||review){timeline.replaceChildren(h('h4',{},row.name+' · 当时可知的条件'),...row.events.map(e=>note(dateTime(e.at)+' · '+(eventNames[e.kind]||stages[e.status]||'未知')+' · '+format(e.price)+' 元 · '+(e.conditions?.map(c=>c.label).join('、')||e.reason||'早期归档未记录条件明细'))));}
     else ctx.selectStock(row.code,{...row,poolDay:data.day,radarDay:data.day,historicalClose:!!getDay()||data.day!==ctx.state?.opportunityRadar?.day},ev.currentTarget);
    },'quiet')),g.rows.length>100?note('显示前 100 只，请按策略或阶段缩小范围。'):nullNode());
  }
  for(const c of cells){
   const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
   const px=mean(c.rows.map(r=>r.liveQuote?.pct).filter(Number.isFinite));
   const score=mean(c.rows.map(r=>r.scores.at(-1)?.total).filter(Number.isFinite));
   let fill='hsl(322 34% '+(57-24*c.rows.length/grouped[0].rows.length)+'%)';
   if(tone.value==='pct')fill=px==null?'#626471':px===0?'#605775':'hsl('+(px>0?341:162)+' 43% '+(54-18*Math.min(1,Math.abs(px)/10))+'%)';
   if(tone.value==='score')fill=score==null?'#626471':'hsl(263 34% '+(60-score*.28)+'%)';
   if(c.name==='未知')fill='#626471';
   const g=svg('g',{role:'button',tabindex:0,'aria-label':c.name+' '+c.rows.length+'只'});
   g.append(svg('title',{},c.name+' · 发现时平均涨跌 '+percent(px)+' · 原评分均值 '+(score==null?'未知':format(score,1))),
    svg('rect',{x:c.x+1,y:c.y+1,width:Math.max(0,c.width-2),height:Math.max(0,c.height-2),rx:3,fill}));
   if(c.width>50&&c.height>26)g.append(svg('text',{x:c.x+c.width/2,y:c.y+c.height/2,'text-anchor':'middle',fill:'white','font-size':14},c.name.slice(0,Math.max(2,Math.floor(c.width/16)))+' '+c.rows.length));
   g.onclick=()=>select(c.name);g.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();select(c.name);}};graph.append(g);
  }
  map.replaceChildren(cells.length?graph:note('该范围没有可读的机会归档。'));select(chosen);
  const names=data.frames.at(-1)?.groups.map(g=>g.name)||[],previous=sector.value||preferredSector;
  sector.replaceChildren(...names.map(n=>h('option',{value:n},n)));if(names.includes(previous))sector.value=previous;
  preferredSector=sector.value;
  rotation.replaceChildren(rotationChart(data.frames,sector.value));resetCatalysts();
  const q=data.quality,clusters=groupOpportunities(data.rows,'sector'),known=clusters.filter(c=>c.name!=='未知');
  quality.replaceChildren(note('当日发现 '+q.discovered+' 只 · 仅研究参考 '+q.referenceOnly+' 只 · 最近归档条件成立 '+q.lastObserving+' · 失效 '+q.invalidated+' · 留存推送记录 '+q.queued+' 只'),
   note('已记录失效原因 · '+(q.invalidReasons.join('、')||'尚无')),
   note('平均行情接收 '+(q.meanQuoteMs??'未知')+' ms（'+q.quoteSamples+' 只） · 接收至首次识别 '+(q.meanIdentificationMs??'未知')+' ms（'+q.identificationSamples+' 只）'),
   note('独立风审、推送耗时及设备送达缺少贯通时钟。误报、漏报及独立收益贡献需原目标和成熟对照样本。'),
   known.length?note('同业集中 · '+known[0].name+' 占 '+known[0].rows.length+'/'+q.discovered+' 只 · 行业未知 '+(clusters.find(c=>c.name==='未知')?.rows.length||0)+' 只'):note('行业归属未知，无法判断集中度。'));
  const topics=groupOpportunities(data.rows,'concepts').filter(g=>g.name!=='未知');
  if(topics.length)quality.append(note('题材集中 · '+topics.slice(0,3).map(g=>g.name+' '+g.rows.length+'/'+q.discovered).join(' · ')+'（同股可有多个题材）'));
  quality.append(note('后续收益观察尚未成熟或缺少可核验关联的股票，计入发现数，收益标签保持未知。'),breakdown,breakdownOutput);groupQuality();
  const entries=data.rows.flatMap(r=>[
   ...r.events.map(e=>({at:e.at,label:eventNames[e.kind]||stages[e.status]||'条件更新',detail:e.conditions?.map(c=>c.label).join('、')||e.reason,code:r.code,name:r.name})),
   ...r.queues.map(e=>({at:e.at,label:e.label||'原推送记录',detail:e.signalId,code:r.code,name:r.name}))]).sort((a,b)=>b.at-a.at||a.code.localeCompare(b.code));
  ledger.replaceChildren(...entries.slice(0,30).map(e=>button(dateTime(e.at)+' · '+e.name+' · '+e.label,()=>{timeline.replaceChildren(note(e.code+' · '+(e.detail||'原档案未记录条件明细')));},'quiet')));
  status.textContent=data.day+' · 截至 '+dateTime(data.until)+' · 当日归档 '+data.rows.length+' 只 · 面积表示机会数量。'+({count:'粉紫深浅表示数量',pct:'发现时平均涨幅红、跌幅绿；深浅按绝对涨跌幅 0–10% 分级',score:'紫色深浅表示有评分样本均分'}[tone.value])+'；缺项单列灰色。';
  remember();
 }
 function nullNode(){return document.createTextNode('');}
 let playing=false,timer=null;
 function pause(){playing=false;clearTimeout(timer);}
 ctx.signal?.addEventListener('abort',pause,{once:true});
 async function read(step){
  const turn=++ticket;if(!root.open)return;
  const day=date.value||getDay()||'';lastDay=day;revision=ctx.state?.opportunityRadar?.revision;
  const query=new URLSearchParams({view:'research'});if(day)query.set('day',day);if(step)query.set('step',step);if(until!==null)query.set('until',until);
  busy=true;status.textContent='正在读取归档…';timeline.replaceChildren();ledger.replaceChildren();riskPairs.replaceChildren();map.replaceChildren();members.replaceChildren();rotation.replaceChildren();quality.replaceChildren();resetCatalysts();data=null;
  try{const r=await ctx.api('/api/opportunity-radar?'+query,{signal:ctx.signal});if(turn!==ticket||ctx.signal?.aborted||!root.open)return;
   if(!r?.ok)throw Error('权限或归档不可用');data=r.result;
   if(step){if(until===data.until)pause();until=data.until;cursor.value=new Date(until+28800000).toISOString().slice(0,19);}
   paint();
   if(playing)timer=setTimeout(()=>{void read('next');},1100);
  }catch(e){if(turn===ticket){pause();status.textContent=e.message;}}finally{if(turn===ticket)busy=false;}
 }
 function stepEvent(direction){pause();if(!data)return;until=until??data.until;replay=true;void read(direction);}
 function seek(value){pause();if(!Number.isSafeInteger(value)||value>Date.now()){status.textContent='请选择已经发生的北京时间。';return;}
  until=value;replay=true;cursor.value=new Date(value+28800000).toISOString().slice(0,19);date.value=cursor.value.slice(0,10);void read();}
 root.append(h('div',{class:'fy-radar-controls'},date,dim,tone),status,map,members,h('h3',{},'板块轮动轨迹'),sector,rotation,h('h4',{},'板块消息与催化研究'),ctx.role==='edit'?catalystRead:null,catalystOutput,h('h3',{},'机会时间轴'),h('div',{class:'fy-radar-controls'},cursor,button('定位并暂停',()=>seek(cutoff())),button('上个归档时点',()=>stepEvent('previous')),button('下个归档时点',()=>stepEvent('next')),
 button('播放',()=>{if(playing||!data)return;until=until??Date.parse(data.day+'T00:00:00+08:00');date.value=data.day;playing=true;replay=true;void read('next');}),button('暂停',pause),button('返回最新归档',()=>{pause();until=null;replay=false;date.value='';void read();})),timeline,h('details',{class:'fy-details'},h('summary',{},'最近 30 条留存事件'),ledger),h('details',{class:'fy-details'},h('summary',{},'当日机会质量与集中风险'),quality,ctx.role==='edit'?correlations:null,riskPairs,ctx.role==='edit'&&!review?button('打开私密持仓风险中心',()=>ctx.navigate('assets','risk'),'quiet'):null));
 tone.onchange=()=>{remember();paint();};dim.onchange=()=>{remember();paint();};sector.onchange=()=>{preferredSector=sector.value;remember();resetCatalysts();if(data)rotation.replaceChildren(rotationChart(data.frames,sector.value));};date.onchange=()=>{pause();until=null;replay=!!date.value;remember();void read();};
 root.ontoggle=()=>{if(root.open)void read();else{pause();ticket++;busy=false;data=null;resetCatalysts();map.replaceChildren();rotation.replaceChildren();members.replaceChildren();timeline.replaceChildren();}};
 ctx.onState?.(()=>{const rev=ctx.state?.opportunityRadar?.revision;if(root.open&&!replay&&!busy&&(rev!==revision||lastDay!==(date.value||getDay()||''))){revision=rev;void read();}});
 onDayChange?.(()=>{const selectedDay=getDay()||'';if(selectedDay&&(data?.day===selectedDay||date.value===selectedDay))return;pause();replay=false;until=null;date.value='';remember();if(root.open)void read();});
 if(root.open)void read();
 return root;
}
