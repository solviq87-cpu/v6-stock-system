// Shared native research UI for / and /m. No account/strategy mutations.
import {h,button,field,note,section,dateTime,format,professionalDetails,updateReadout} from './ui.js';
import {evidenceClock} from './event-research.mjs';
const arr=v=>Array.isArray(v)?v:[];
const text=v=>v==null?'未知':typeof v==='string'?v:String(v);
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const code=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const validHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const endpoint='/api/research/evidence-workbench';
const stamp=v=>Number.isSafeInteger(v)&&v>0?v:null;
const beijing=v=>evidenceClock(v,'T');
const day=v=>beijing(v).slice(0,10);
export function replayTime(v,now=Date.now()){
 if(!v)return now;
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?$/.test(v))return NaN;
 const value=v.length===16?v+':00':v,at=Date.parse(value+'+08:00');
 return stamp(at)&&at<=now&&beijing(at).slice(0,19)===value.slice(0,19)?at:NaN;
}
const toTime=replayTime;
const kindLabels={news:'新闻/公告',signal:'策略信号',research:'研究判断',plan:'冻结计划',risk:'风控事实',fill:'模拟成交','manual-plan':'本人建议','manual-fill':'本人实录','manual-review':'本人复盘/纠错'};
const seriesLabels={stock:'个股',sector:'板块',index:'指数'};
const colors={stock:'#ff78ae',sector:'#b59aff',index:'#68d4df'};
const safe=(v)=>{try{const u=new URL(v);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
function facts(items){return h('dl',{class:'fy-facts'},items.map(([k,v])=>h('div',{},h('dt',{},k),h('dd',{},text(v)))));}
function details(label,...children){return h('details',{class:'fy-details'},h('summary',{},label),children);}
function localNewsRules(attention,symbol,asOf){
 const r=attention?.ruleSentiment,count=r?.counts,integer=n=>Number.isSafeInteger(n)&&n>=0;
 const valid=attention?.symbol===symbol&&attention.asOf===asOf&&attention.researchOnly===true&&attention.canTrade===false&&
  attention.canTrain===false&&attention.canNotify===false&&r?.scope==='unique-local-exact-body-groups'&&
  r.sourceWindow==='three-china-calendar-days'&&r.marketSentiment===null&&r.sourceAuthenticityCertified===false&&r.predictiveValueCertified===false&&
  ['good','bad','neutral','unknown'].every(k=>integer(count?.[k]))&&integer(attention.exactTextGroups)&&integer(attention.ungroupedRecords)&&
  Object.values(count).length===4&&count.good+count.bad+count.neutral+count.unknown===attention.exactTextGroups&&
  r.totalClassifications===attention.exactTextGroups+attention.ungroupedRecords&&
  integer(r.retractedEvents)&&integer(r.ambiguousChains)&&typeof r.version==='string'&&r.version.length<=100;
 if(!valid)return h('article',{class:'fy-item'},h('h3',{},'本地新闻规则判断'),note('原新闻档案或同一证券、截点的回执未齐，情绪证据未知。'));
 const labels={good:'规则利好',bad:'规则利空',neutral:'规则中性'},reasons={WITHDRAWAL_CONFLICT:'存在撤稿副本',REVISION_CONFLICT:'正文或证券关联已修订',CONFLICTING_TEXT_CLASSIFICATIONS:'同文标题判断冲突',UNKNOWN_OR_EXPIRED_SOURCE_TIME:'原发布时间缺失或已过三日窗口',UNKNOWN_OR_CONFLICTING_EDITION_TIME:'版本时点缺失或矛盾',MISSING_NEWS_TEXT:'原文缺失',UNKNOWN_RULE_ASSESSMENT:'规则不能判断'};
 return h('article',{class:'fy-item'},h('h3',{},'本地新闻规则判断'),
  facts([['规则利好',count.good],['规则利空',count.bad],['规则中性',count.neutral],['未知文本组',count.unknown],['无法分组记录',attention.ungroupedRecords],['已撤稿事件',r.retractedEvents],['冲突链路',r.ambiguousChains]]),
  note('仅按所选截点已入档文本判断，利好、利空和中性要求原发布时间在当日及前两日内。同范围、同正文只计一组，无法分组记录单列。缺失、冲突和过期保持未知；不代表真实市场情绪或收益预测。'),
  details('原文本组、判断与引用',facts([['规则版本',r.version],['核对截点',evidenceClock(asOf)],['已分组文本',attention.exactTextGroups],['分类项合计（文本组＋未分组记录）',r.totalClassifications],['未展开组数',attention.omittedGroups]]),
   ...arr(attention.rows).slice(0,20).map(g=>facts([['文本判断',g.ruleSentiment?.status==='heuristic'?labels[g.ruleSentiment.type]||'证据未知':'证据未知'],
    ['判断依据',g.ruleSentiment?.status==='heuristic'?g.ruleSentiment.why:reasons[g.ruleSentiment?.reason]||'证据不足'],
    ['原始引用',refs(g.refs)],['同文记录',g.activeRecords]]))));
}
function select(options,selected,aria){
 const node=h('select',{'aria-label':aria},options.map(([v,l])=>h('option',{value:String(v)},l)));
 node.value=String(selected??options[0]?.[0]??'');return node;
}
function noWrite(value){return value?.researchOnly===true&&value.canTrade===false&&value.canNotify===false&&value.accountMutated===false&&value.productionWeightsChanged===false;}
async function get(ctx,query,signal=ctx.signal){const response=await ctx.api(endpoint+'?'+new URLSearchParams(query),{signal,timeoutMs:55000});
 if(response?.ok!==true||!noWrite(response.result))throw Error('研究证据响应未通过只读合同');return response.result;}
function refs(values){return arr(values).join('、')||'未提供具体引用';}
function scalarDetails(value,depth=0){
 if(value==null)return '未知';if(typeof value==='string'||typeof value==='number'||typeof value==='boolean')return text(value);
 if(depth>=3)return '详细记录见原档案';if(Array.isArray(value))return value.length?value.slice(0,30).map(v=>scalarDetails(v,depth+1)).join('；'):'未提供';
 return Object.entries(value).filter(([k])=>!/token|secret|password|credential|cookie|url/i.test(k)).slice(0,30).map(([k,v])=>k+'：'+scalarDetails(v,depth+1)).join('；');
}
const labels={title:'标题',status:'证据状态',type:'类型',sourceEventId:'源事件编号',sourceRevisionId:'源版本',originalPublishedAt:'原发布时间',receivedAt:'接收时间',revisedAt:'修订时间',bodyScope:'正文范围',associated:'当前版本关联',securities:'证券',subject:'主体证券',industry:'行业归属',effectiveAt:'生效时点',note:'说明',day:'交易日',tradeDate:'交易日',decisionId:'原决策编号',entryMin:'冻结买入下界',entryMax:'冻结买入上界',stop:'冻结止损',target:'冻结目标',maxPosition:'冻结仓位上限',planId:'计划引用',side:'方向',price:'原成交价',quantity:'数量',account:'原模拟账户',reportHash:'日报指纹',reason:'原依据',availability:'原可成交状态',observedAt:'观察时点',version:'策略版本',archiveHash:'归档指纹',missing:'证据缺失',systems:'原策略判断',runId:'研究版本'};
Object.assign(labels,{current:'截点当前版本',supportStatus:'研究支持状态',supersedes:'被替代版本引用',eligibleForResearchSupport:'可交原研究流程核验'});
const supportLabels={superseded:'已被后续版本替代','security-removed':'证券关联已移除',retracted:'已撤稿',unknown:'证据不足','source-declared-unverified':'来源声明，尚未独立核实'};
const eventValue=(key,value)=>key==='supportStatus'?(supportLabels[value]||'未知'):['current','associated','eligibleForResearchSupport'].includes(key)?(value===true?'是':value===false?'否':'未知'):
 (/At$/.test(key)&&stamp(value))?(key==='receivedAt'||value%1000?evidenceClock(value):dateTime(value)):scalarDetails(value);
function showEvent(m,selectedDay){const d=m.detail||{},url=safe(d.url);
 const changed=m.kind==='news'&&stamp(d.revisedAt);
 const occurred=d.timeBasis==='archive-receipt'||m.at%1000?evidenceClock(m.at):dateTime(m.at);
 return h('article',{class:'fy-item'},h('strong',{},(kindLabels[m.kind]||m.kind)+' · '+(d.title||d.type||d.side||d.day||'')),
 h('p',{},'原始来源：'+(m.source||'未知')+' · '+(d.timeBasis==='archive-receipt'?'归档定位 ':changed?'本版变更 ':'发生 ')+occurred+'；首次可知 '+evidenceClock(m.knownAt)),
 changed?h('p',{class:'fy-note'},[d.status,'原发布时间 '+(stamp(d.originalPublishedAt)?eventValue('originalPublishedAt',d.originalPublishedAt):'未知'),
  '本版接收 '+(stamp(d.receivedAt)?evidenceClock(d.receivedAt):'未知')].filter(Boolean).join(' · ')):null,
 typeof d.reportHash==='string'&&d.reportHash?h('small',{class:'fy-evidence-ref'},'日报指纹：'+d.reportHash):null,
 d.supportStatus!==undefined?h('p',{class:'fy-note'},'研究支持状态：'+eventValue('supportStatus',d.supportStatus)+'；归档不等于独立核验。'):null,
 d.timeBasis==='archive-receipt'?note('原发生时点未知，仅按归档定位。'):null,
 selectedDay&&day(m.at)!==selectedDay?h('p',{class:'fy-muted'},'原发生日在可见回放窗口之外，本标记按归档日定位。'):null,
 d.bodyExcerpt?h('p',{},'原文节选：'+d.bodyExcerpt):null,
 professionalDetails('来源时间、核验字段与原证据引用',facts([[d.timeBasis==='archive-receipt'?'归档定位时点（原发生时点未知）':'发生时点（北京时间）',occurred],['首次可知/归档时点',evidenceClock(m.knownAt)],['原始来源',m.source],['证据引用',m.ref],
  ...(d.timeBasis?[['时点依据',d.timeBasis==='source-declared'?'来源声明原时点':'原发生时点未知，仅按归档定位']]:[]),
  ...Object.entries(d).filter(([k])=>!['url','bodyExcerpt','title','timeBasis'].includes(k)).map(([k,v])=>[labels[k]||k,eventValue(k,v)])])),
 url?h('a',{href:url,target:'_blank',rel:'noopener noreferrer'},'查看原始来源'):null);
}
const markerDay=(m,dates)=>dates.has(day(m.at))?day(m.at):day(m.knownAt);
function svgEl(name,attrs={},label){const n=document.createElementNS('http://www.w3.org/2000/svg',name);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,String(v));if(label!==undefined)n.textContent=label;return n;}
// Keep gaps visible: only connect adjacent returned calendar slots with
// points from a single series. Do not interpolate, rebase or fill unknowns.
export function plotReplay(rows,markers,enabled,onSelect,availableWidth=720){
 const width=Math.max(160,Math.min(720,finite(availableWidth)?availableWidth:720));
 const chart=svgEl('svg',{viewBox:'0 0 '+width+' 220',role:'img','aria-label':'个股板块指数同期价格变动与事件时间轴',width:'100%',height:'220'});
 const dates=new Set(rows.map(r=>r.date));
 const series=Object.keys(seriesLabels).filter(k=>enabled.has(k));
 const points=rows.flatMap(r=>series.map(k=>r[k]?.value).filter(finite));
 const max=Math.max(1,...points.map(Math.abs)),lo=-max,hi=max;
 const left=48,right=width-16,top=20,bottom=155,x=i=>left+i*(right-left)/Math.max(1,rows.length-1),y=v=>bottom-(v-lo)*(bottom-top)/(hi-lo);
 for(const v of [-max,0,max]){chart.append(svgEl('line',{x1:left,y1:y(v),x2:right,y2:y(v),stroke:'currentColor','stroke-opacity':v===0?.45:.16}),
  svgEl('text',{x:left-5,y:y(v)+4,'font-size':11,'text-anchor':'end',fill:'currentColor'},format(v,1)+'%'));}
 for(const k of series){
  let prev=null;
  for(const [i,r]of rows.entries()){
   const p=r[k];if(!finite(p?.value)){prev=null;continue;}
   const cx=x(i),cy=y(p.value);
   if(prev&&prev.i===i-1&&prev.p.source===p.source&&prev.p.kind===p.kind&&validHash(p.seriesIdentity)&&prev.p.seriesIdentity===p.seriesIdentity)chart.append(svgEl('line',{x1:prev.x,y1:prev.y,x2:cx,y2:cy,stroke:colors[k],'stroke-width':2,'vector-effect':'non-scaling-stroke'}));
   const dot=svgEl('circle',{cx,cy,r:3.4,fill:colors[k]});
   dot.append(svgEl('title',{},r.date+' '+seriesLabels[k]+' '+format(p.value,2)+'% · '+p.source+' · '+(p.identity?.code||'身份未提供')+' · '+dateTime(p.knownAt)));chart.append(dot);
   prev={i,x:cx,y:cy,p};
  }
 }
 let lastLabel=-Infinity;
 for(const [i,r]of rows.entries()){
  if(i===0||i===rows.length-1||x(i)-lastLabel>=60&&right-x(i)>=60){chart.append(svgEl('text',{x:x(i),y:214,'text-anchor':i===0?'start':i===rows.length-1?'end':'middle','font-size':11,fill:'currentColor'},r.date.slice(5)));lastLabel=x(i);}
  const events=markers.filter(m=>markerDay(m,dates)===r.date);
  if(!events.length)continue;
  const dot=svgEl('circle',{cx:x(i),cy:181,r:events.length>1?7:5,fill:'#ffd284',stroke:'#251a31','stroke-width':1,tabindex:'0',role:'button','aria-label':r.date+' · '+events.length+' 个证据标记'});
  dot.addEventListener('click',()=>onSelect(r.date));dot.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(r.date);}});
  dot.append(svgEl('title',{},r.date+' · '+events.length+' 个证据标记'));chart.append(dot);
 }
 return chart;
}
export function researchReadFailure(error,subject){
 if(error?.name==='TimeoutError'||error?.body?.code?.endsWith?.('_TIMEOUT')||/超时|超过时限|超过[0-9]+秒/.test(error?.message))
  return subject+'读取超时，尚不能判断有无证据。';
 return error?.message||subject+'暂时无法读取';
}
function replayPointValid(p,key,date,r){
 if(p==null)return true;
 if(!finite(p.value)||key==='close'&&p.value<=0||!stamp(p.knownAt)||p.knownAt>r.asOf||
    p.knownAt<Date.parse(date+'T15:00:00+08:00')||typeof p.source!=='string'||!p.source.trim()||!validHash(p.ref))return false;
 const id=p.identity;
 // Older daily-change receipts had no instrument descriptor. Current prices
 // must bind the nested instrument as well as the outer query.
 if(!id)return p.kind==='daily-change';
 if(!validHash(p.seriesIdentity)||id.provider!==p.source||id.frequency!=='1d'||typeof id.code!=='string'||!id.code.trim())return false;
 if(key==='stock'||key==='close')return id.type==='stock'&&id.code===r.symbol&&id.priceBasis==='unadjusted'&&
  (key==='close'?p.kind==='unadjusted-close'&&id.returnBasis==='close':['unadjusted-price-change','frozen-same-window'].includes(p.kind));
 return id.type===key&&(key!=='sector'||id.code===r.selectedBoard?.code&&(id.category??null)===(r.selectedBoard.category??null));
}
function replayMarkerValid(m,r){
 if(!noWrite(m)||!stamp(m.at)||!stamp(m.knownAt)||m.at>m.knownAt||m.knownAt>r.asOf||day(m.knownAt)<r.from||
    typeof m.ref!=='string'||!m.ref.trim()||typeof m.source!=='string'||!m.source.trim())return false;
 const d=m.detail;
 if(d?.symbol!=null&&d.symbol!==r.symbol||d?.code!=null&&d.code!==r.symbol)return false;
 if(m.kind!=='news')return true;
 // A correction may remove this stock. The original trace remains visible
 // without reattaching its former issuer or accepting it as current support.
 if(d?.subject!=null&&d.subject!==r.symbol||d?.associated===false&&(d.subject!=null||d.eligibleForResearchSupport===true)||
    d?.securities!=null&&(!Array.isArray(d.securities)||d.securities.includes(r.symbol)!==(d.associated!==false)))return false;
 if(d?.timeBasis==='source-declared'&&(!stamp(d.receivedAt)||m.at>d.receivedAt||m.at!==(d.revisedAt??d.originalPublishedAt))||
    d?.timeBasis==='archive-receipt'&&(m.at!==m.knownAt||d.eligibleForResearchSupport===true)||
    d?.originalPublishedAt!=null&&d.revisedAt!=null&&d.originalPublishedAt>d.revisedAt||
    d?.issuerBodyReview&&(d.issuerBodyReview.symbol!==r.symbol||d.issuerBodyReview.eventHash!==m.ref||d.issuerBodyReview.knownAt!==m.knownAt))return false;
 return ['receivedAt','originalPublishedAt','revisedAt'].every(k=>d?.[k]==null||stamp(d[k])&&d[k]<=m.knownAt);
}
function replayCalendarValid(cal,r){
 if(cal==null)return true;
 if(cal.day!==r.to)return false;
 if(cal.status==='unknown')return true;
 const known=typeof cal.observedAt==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(cal.observedAt)?Date.parse(cal.observedAt):cal.observedAt;
 return ['session','closed'].includes(cal.status)&&stamp(known)&&known<=r.asOf&&validHash(cal.sha256);
}
function replayResultValid(r,symbol,cutoff,w){
 return noWrite(r)&&r.protocol==='fayo-evidence-replay-v1'&&r.symbol===symbol&&r.asOf===cutoff&&
  (r.mode===undefined||r.mode==='replay')&&(r.runId===null||validHash(r.runId))&&replayCalendarValid(r.calendarAtCutoff,r)&&
  (r.selectedBoard==null||arr(r.boards).some(b=>b?.code===r.selectedBoard.code&&(b?.category??null)===(r.selectedBoard.category??null)))&&
  ['historical-readonly'].includes(r.scope)&&Array.isArray(r.rows)&&r.window===w&&[7,14,30].includes(w)&&
  r.from===day(cutoff-(w-1)*86400000)&&r.to===day(cutoff)&&r.rows.length<=w&&r.rows.every((x,i)=>
    typeof x?.date==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.date)&&Number.isFinite(Date.parse(x.date))&&day(Date.parse(x.date))===x.date&&
    (!i||x.date>r.rows[i-1].date)&&x.date>=r.from&&x.date<=r.to&&(!x.stock||!x.close||x.stock.source===x.close.source)&&
    ['stock','sector','index','close'].every(k=>x[k]==null||r.runId&&replayPointValid(x[k],k,x.date,r)))&&
  Array.isArray(r.markers)&&r.markers.length<=500&&r.markers.every(m=>replayMarkerValid(m,r));
}
export function createResearchReplay(ctx,{symbol='',runId=null,asOf=null,signal=ctx.signal,memory=null}={}){
 const candidate=memory?.replayContext,saved=!code(symbol)||candidate?.symbol===symbol?candidate:null;
 const initial=code(symbol)?symbol:saved?.symbol||'';
 const stock=h('input',{type:'text',inputmode:'numeric',maxlength:'6','aria-label':'回放证券代码',value:initial,disabled:!!symbol});
 const at=h('input',{type:'datetime-local',step:'0.001','aria-label':'回放截点 北京时间',value:asOf?beijing(asOf):saved?.cutoff||''});
 // Preserve millisecond cutoff when the selected archive is opened without editing.
 let pinned=stamp(asOf),boardValue=saved?.symbol===initial?saved.board||'':'',data=null,turn=0,request=null,selectedDay=null,denied=false;
 const window=select([[7,'7 日'],[14,'14 日'],[30,'30 日']],saved?.window||14,'回放窗口');
 const board=select([['','默认已归档板块']],boardValue,'回放板块');
 const display=h('div',{class:'fy-stack','aria-live':'polite'}),status=h('p',{class:'fy-note',role:'status'},'尚未读取历史档案。不会重新采集行情或使用回放价格下单。');
 const enabled=new Set(['stock','sector','index']),toggleBar=h('div',{class:'fy-inline'}),toggleButtons=new Map();
 const zoom=h('input',{type:'range',min:2,max:14,step:1,value:14,'aria-label':'缩放可见日期范围'});
 const zoomText=h('small',{class:'fy-muted'});
 const loadButton=button('读取联动回放',()=>load(),'primary');
 const selected=h('div',{class:'fy-stack','aria-live':'polite'});
 const host=section('证据联动与决策回放','按北京时间、原始来源和实际归档截点读取；所有价格均为历史研究，禁止用于当前执行。',
   h('div',{class:'fy-grid'},field('证券代码',stock),field('回放截点',at),field('日期窗口',window),field('同期板块',board)),
   h('div',{class:'fy-inline'},loadButton,button('返回当前时点',()=>{pinned=null;at.value='';invalidateOrigin();},'quiet')),status,toggleBar,
   field('缩放可见窗口',zoom),zoomText,display,selected);
 host.dataset.evidenceReplay='true';
 if(invalidated()){loadButton.disabled=true;status.textContent='请先验证本人身份，再查看私有历史证据。';return host;}
 function invalidated(){return denied||signal?.aborted||ctx.role!=='edit'||ctx.canEdit===false;}
 function invalidate(){
  turn++;request?.abort();data=null;display.replaceChildren();selected.replaceChildren();selectedDay=null;loadButton.disabled=invalidated();
  status.textContent='条件已改变，请重新读取；旧股票和旧日期的响应不会覆盖当前视图。';
 }
 function invalidateOrigin(){
  boardValue='';
  board.replaceChildren(h('option',{value:''},'默认已归档板块'));
  invalidate();
 }
 function revoke(){
  denied=true;stock.value='';at.value='';pinned=null;
  invalidateOrigin();
  if(memory)delete memory.replayContext;
  status.textContent='研究授权已变化，私有回放已清空。';
 }
 ctx.onState?.(()=>{if(!denied&&!signal?.aborted&&invalidated())revoke();});
 // Keep navigation preferences, never private evidence or execution prices.
 // A return visit must reread and match the original archive before restoring.
 function remember(){
  if(memory&&data)memory.replayContext={symbol:data.symbol,cutoff:beijing(data.asOf),window:Number(window.value),board:boardValue,
   runId:data.runId,zoom:Number(zoom.value),selectedDay,enabled:[...enabled]};
 }
 function paintEvents(date){
  selectedDay=date;const dates=new Set(visibleRows().map(r=>r.date)),found=arr(data?.markers).filter(m=>markerDay(m,dates)===date);
  const pages=Math.max(1,Math.ceil(found.length/100));
  let page=0;
  function renderPage(){
   selected.replaceChildren(h('h3',{},date+' · '+found.length+' 条原档案标记'),
    h('p',{class:'fy-muted'},found.length?'显示第 '+(page*100+1)+'—'+Math.min(found.length,(page+1)*100)+' 条；全部为原档案标记。':'该日无原档案标记，不代表无风险。'),
    ...found.slice(page*100,(page+1)*100).map(m=>showEvent(m,date)),
    ...(pages>1?[h('div',{class:'fy-toolbar'},h('button',{type:'button',class:'fy-button quiet',disabled:page===0,onClick:()=>{if(page>0){page--;renderPage();}}},'上一页证据'),
      h('span',{'aria-live':'polite'},(page+1)+' / '+pages),
      h('button',{type:'button',class:'fy-button quiet',disabled:page===pages-1,onClick:()=>{if(page<pages-1){page++;renderPage();}}},'下一页证据'))]:[]));
  }
  renderPage();
  remember();
 }
 function visibleRows(){return data.rows.slice(-Math.max(2,Math.min(data.rows.length,Number(zoom.value)||data.rows.length)));}
 function paint(){
  if(!data||invalidated())return;
  const visible=visibleRows(),dates=new Set(visible.map(r=>r.date));
  zoomText.textContent=visible.length?'可见 '+visible[0].date+' 至 '+visible.at(-1).date:'无日期记录';
  const days=visible.filter(r=>arr(data.markers).some(m=>markerDay(m,dates)===r.date));
  display.replaceChildren(plotReplay(visible,data.markers,enabled,paintEvents,display.clientWidth||720),
   h('p',{class:'fy-muted'},'粉色：个股 · 紫色：板块 · 青色：指数 · 黄色：事件。证券、分类或计算口径变化处断开；各自来源的涨幅不自动等于超额收益。'),
   ...arr(data.missing).map(s=>h('small',{class:'fy-muted'},s)),
   ...(data.newsAttention?[localNewsRules(data.newsAttention,data.symbol,data.asOf)]:[]),
   ...(data.attentionPair?[details('本地新闻与同期成交额配对',facts([['状态',data.attentionPair.status],['完整本地股票池',data.attentionPair.expectedSecurities],['有效证券',data.attentionPair.validSecurities],['配对证券',data.attentionPair.pairedSecurities],['成交额集中度',data.attentionPair.turnoverHHI],['新闻组集中度',data.attentionPair.attentionHHI],['高关注低成交反例',arr(data.attentionPair.counterexamples).join('、')||'无已核对结果']]),note('仅本地封存样本，不代表全市场热度或资金流。舆情聚合许可、样本偏差和机器人处理证据未齐，暂停采集。'))]:[]),
   h('div',{class:'fy-inline'},days.map(r=>button(r.date+' 证据',()=>paintEvents(r.date),'quiet'))),
   professionalDetails('逐日数值、数据源与原始时点',...visible.map(r=>details(r.date+' · '+(r.comparison==='same-window'?'同窗口':'非完整同口径'),
     ...['stock','sector','index','close'].map(k=>facts([[seriesLabels[k]||'未复权收盘价',r[k]?format(r[k].value,2)+(k==='close'?' 元':'%'):'未知'],['来源',r[k]?.source],['证券与口径',scalarDetails(r[k]?.identity)],['已知时点',r[k]?dateTime(r[k].knownAt):'未知'],['原研究引用',r[k]?.ref]]))))));
  if(selectedDay&&visible.some(r=>r.date===selectedDay))paintEvents(selectedDay);
  else{selectedDay=null;selected.replaceChildren();}
  remember();
 }
 for(const [key,label]of Object.entries(seriesLabels)){
  const b=button(label,()=>{if(enabled.has(key)&&enabled.size>1)enabled.delete(key);else enabled.add(key);b.setAttribute('aria-pressed',String(enabled.has(key)));paint();},'quiet');
  b.setAttribute('aria-pressed','true');toggleButtons.set(key,b);toggleBar.append(b);
 }
 zoom.addEventListener('input',paint);
 at.addEventListener('input',()=>{pinned=null;invalidateOrigin();});stock.addEventListener('input',()=>{pinned=null;invalidateOrigin();});
 window.addEventListener('change',()=>{if(data)load();else invalidate();});board.addEventListener('change',()=>{boardValue=board.value;load();});
 signal?.addEventListener('abort',()=>{invalidate();status.textContent='研究视图已关闭';},{once:true});
 if(signal){globalThis.addEventListener('offline',()=>{invalidate();status.textContent='连接已离线，私有回放已清空，请重新读取。';},{signal});globalThis.addEventListener('resize',paint,{signal});}
 async function load(){
  const requested=stock.value.trim(),cutoff=pinned??toTime(at.value),w=Number(window.value),id=++turn;
  const prior=memory?.replayContext;
  request?.abort();request=new AbortController();const controller=request;
  if(invalidated()||!code(requested)||!stamp(cutoff)||cutoff>Date.now()){data=null;display.replaceChildren();selected.replaceChildren();selectedDay=null;loadButton.disabled=invalidated();status.textContent='需要有效证券代码及不晚于现在的北京时间截点';return;}
  if(signal?.aborted)return;
  const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});
  loadButton.disabled=true;display.replaceChildren();selected.replaceChildren();data=null;status.textContent='核对既有封存行情与证据…';
  try{
   const query={mode:'replay',symbol:requested,asOf:String(cutoff),window:String(w),...(validHash(runId)&&pinned&&pinned===asOf?{runId}:{}),...(boardValue?{board:boardValue}:{})};
   const r=await get(ctx,query,controller.signal);
   if(id!==turn||controller.signal.aborted||invalidated())return;
   if(!replayResultValid(r,requested,cutoff,w)||query.runId&&r.runId!==query.runId||query.board&&r.selectedBoard?.code!==query.board)
    throw Error('回放结果身份、封存版本、板块或首次可知时点不一致');
   data=r;board.replaceChildren(h('option',{value:''},'默认已归档板块'),...arr(r.boards).map(b=>h('option',{value:b.code},b.name||b.code)));
   boardValue=r.selectedBoard?.code||'';board.value=boardValue;zoom.max=String(Math.max(2,r.rows.length));
   const restore=prior?.symbol===requested&&toTime(prior.cutoff)===cutoff&&prior.window===w&&prior.board===boardValue&&prior.runId===r.runId;
   zoom.value=String(restore&&Number.isInteger(prior.zoom)?Math.max(2,Math.min(Number(zoom.max),prior.zoom)):Number(zoom.max));
   selectedDay=restore&&typeof prior.selectedDay==='string'?prior.selectedDay:null;
   if(restore&&Array.isArray(prior.enabled)&&prior.enabled.some(k=>Object.hasOwn(seriesLabels,k))){
    enabled.clear();for(const k of prior.enabled)if(Object.hasOwn(seriesLabels,k))enabled.add(k);
    for(const [k,b]of toggleButtons)b.setAttribute('aria-pressed',String(enabled.has(k)));
   }
   const cal=r.calendarAtCutoff;
   const session=cal?.day===day(cutoff)&&validHash(cal.sha256)?
    ({session:'交易日，仅查历史档案',closed:'休市，不产生当日交易信号，保留历史记录'})[cal.status]:null;
   status.textContent='历史只读 · 截点 '+evidenceClock(cutoff)+' · '+requested+' · '+(r.runId||'尚无研究版本')+
    ' · '+(session?cal.exchange+' '+session:'截点交易日历未知，不能判定当日信号');
   paint();
  }catch(error){
   if(id!==turn||controller.signal.aborted)return;
   if([401,403].includes(error?.status)||error?.body?.locked||error?.body?.needAuth)revoke();
   else if(!invalidated())status.textContent='回放未就绪：'+researchReadFailure(error,'回放');
  }
  finally{signal?.removeEventListener('abort',abort);if(id===turn){if(invalidated())revoke();else loadButton.disabled=false;}}
 }
 return host;
}
function createFeedbackTools(ctx,{run,alive}){
 const status=note('明确反馈与真实收益分开；未点击不等于忽略。'),output=h('div',{'aria-live':'polite'});
 const valid=()=>alive()&&!ctx.signal?.aborted&&ctx.role==='edit'&&validHash(run?.id)&&code(run?.symbol);
 let turn=0,busy=false;
 const read=button('读取个人反馈',()=>act(null),'quiet'),reviewed=button('登记已读',()=>act('reviewed'),'quiet'),ignored=button('登记忽略',()=>act('ignored'),'quiet');
 const controls=()=>{for(const b of [read,reviewed,ignored])b.disabled=busy||!valid();};
 async function act(kind){
  if(!valid()||busy)return;const id=++turn;busy=true;controls();output.replaceChildren();
  try{
   if(kind){const x=await ctx.api(endpoint,{method:'POST',body:{action:'save-feedback',symbol:run.symbol,runId:run.id,feedback:kind},signal:ctx.signal});
    if(!valid()||id!==turn)return;const r=x.result;if(!x.ok||!noWrite(r)||r.runId!==run.id||r.symbol!==run.symbol||r.feedback!==kind||r.performanceLabel!==null)throw Error('反馈回执不匹配');
   }
   const r=await get(ctx,{mode:'feedback',symbol:run.symbol,runId:run.id},ctx.signal);
   if(!valid()||id!==turn)return;
   if(r.runId!==run.id||r.symbol!==run.symbol||r.performanceLabel!==null)throw Error('反馈身份不匹配');
   output.replaceChildren(...arr(r.receipts).map(x=>facts([['明确选择',x.feedback==='reviewed'?'已读':'忽略'],['服务器登记',dateTime(x.recordedAt)],['原回执',x.id]])));
   status.textContent=r.latest?'最近登记：'+(r.latest.feedback==='reviewed'?'已读':'忽略')+'；真实收益另由原结算核验。':'未登记明确反馈，偏好未知。';
  }catch{if(valid()&&id===turn)status.textContent='未取得原反馈回执；请重新读取。';}
  finally{if(id===turn){busy=false;controls();}}
 }
 ctx.signal?.addEventListener('abort',()=>{turn++;busy=false;output.replaceChildren();controls();},{once:true});controls();
 return details('本人明确研究反馈',status,h('div',{class:'fy-inline'},read,reviewed,ignored),output);
}
// WB-95: read-only projection of the I05 reverse-evidence contract already
// carried by the original research HTTP reply. Strict shape gate only; no new
// read, timer, control or authority, and no certification of confidence.
const reverseNames={knownRisks:'已知风险',riskGate:'原硬风险条件',sectorDecline:'板块下跌',counterExamples:'同条件失败样本'};
const reverseIds=Object.keys(reverseNames);
const reverseOkKeys=['status','opportunityId','risksFound','unverified','verdict','note'];
const reverseUnknownKeys=['status','reason'];
const reverseFixedNote='I05 为离线合同，只给降级提示，不认证置信度；不做当前风险准入或交易放行，不生成通知或交易入口；离线一致结论不代表风险已排除或置信度已获认证。';
const reverseIdent=v=>typeof v==='string'&&/^[A-Za-z0-9_.:/-]{1,128}$/.test(v);
const exactKeys=(v,keys)=>Object.keys(v).length===keys.length&&Object.getOwnPropertySymbols(v).length===0&&keys.every(k=>Object.hasOwn(v,k));
const reverseList=v=>Array.isArray(v)&&v.every(x=>reverseIds.includes(x))&&new Set(v).size===v.length;
const reverseSameList=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
function sealedDirections(counter){
 if(counter?.protocol!=='sealed-counter-evidence-v1'||counter.schemaVersion!==1||counter.confidence!=='not-certified'||counter.allRisksRuledOut!==false)return null;
 const list=counter.directions;
 if(!Array.isArray(list)||list.length!==reverseIds.length)return null;
 const byId=new Map();
 for(const d of list){
  if(!d||typeof d!=='object'||Array.isArray(d)||!reverseIds.includes(d.id)||byId.has(d.id))return null;
  if(!['unknown','partial','checked-within-scope'].includes(d.status))return null;
  if(!Number.isSafeInteger(d.expected)||d.expected<1||!Number.isSafeInteger(d.checked)||d.checked<0||
   !Number.isSafeInteger(d.found)||d.found<0||d.found>d.checked)return null;
  if(d.status==='unknown'&&d.checked!==0||d.status==='partial'&&!(d.checked>0&&d.checked<d.expected)||
   d.status==='checked-within-scope'&&d.checked<d.expected)return null;
  if(!Array.isArray(d.evidenceIds)||!d.evidenceIds.every(reverseIdent))return null;
  byId.set(d.id,d);
 }
 if(counter.expectedDirections!==reverseIds.length||
  counter.completeDirectionCount!==reverseIds.filter(id=>byId.get(id).status==='checked-within-scope').length)return null;
 return byId;
}
export function reverseEvidenceContractBlock(contract,counter,counterReady=false){
 const unknown=reason=>details('I05 离线反证合同（只读投影）',note(reverseFixedNote),facts([['只读合同','未知 · '+reason]]));
 if(!contract||typeof contract!=='object'||Array.isArray(contract))return unknown('reverse-evidence-contract-missing');
 if(!['ok','unknown'].includes(contract.status))return unknown('reverse-evidence-contract-status-invalid');
 if(!exactKeys(contract,contract.status==='ok'?reverseOkKeys:reverseUnknownKeys))return unknown('reverse-evidence-contract-keys-invalid');
 if(contract.status==='unknown')return reverseIdent(contract.reason)?unknown(contract.reason):unknown('reverse-evidence-contract-reason-invalid');
 if(!reverseIdent(contract.opportunityId))return unknown('reverse-evidence-opportunity-id-invalid');
 if(!reverseList(contract.risksFound)||!reverseList(contract.unverified))return unknown('reverse-evidence-direction-list-invalid');
 if(!['confidence-downgrade-required','consistent'].includes(contract.verdict))return unknown('reverse-evidence-verdict-invalid');
 if(typeof contract.note!=='string'||!contract.note.trim()||contract.note.length>500)return unknown('reverse-evidence-note-invalid');
 if(counterReady!==true)return unknown('counter-evidence-identity-unverified');
 const byId=sealedDirections(counter);
 if(!byId)return unknown('reverse-evidence-counter-directions-invalid');
 if(contract.opportunityId!==counter.runId)return unknown('reverse-evidence-opportunity-id-mismatch');
 const risks=reverseIds.filter(id=>byId.get(id).status==='checked-within-scope'&&byId.get(id).found>0);
 const unverified=reverseIds.filter(id=>byId.get(id).status!=='checked-within-scope');
 const upside=reverseIds.some(id=>byId.get(id).evidenceIds.length>0);
 if(!reverseSameList(contract.risksFound,risks)||!reverseSameList(contract.unverified,unverified))
  return unknown('reverse-evidence-direction-arithmetic-mismatch');
 const justified=contract.verdict==='consistent'?!risks.length&&!unverified.length&&upside:risks.length>0||unverified.length>0||!upside;
 if(!justified)return unknown('reverse-evidence-verdict-inconsistent');
 return details('I05 离线反证合同（只读投影）',note(reverseFixedNote),
  facts([['只读合同','已取得 · ok'],['研究版本',contract.opportunityId],
   ['合同结论',contract.verdict==='consistent'?'一致（仅指离线合同所列四方向已核且未列出反向发现或未核验方向）':'高置信需降级（仅降级提示）'],
   ['离线合同结论编号',contract.verdict],
   ['发现反向证据方向数',contract.risksFound.length],['未核验方向数',contract.unverified.length],
   ...contract.risksFound.map((id,i)=>['发现反向证据方向 '+(i+1),reverseNames[id]+' · '+id]),
   ...contract.unverified.map((id,i)=>['未核验方向 '+(i+1),reverseNames[id]+' · '+id]),
   ['离线合同说明',contract.note]]));
}
// WB-107: read-only projection of the I03 structured task schema receipt that
// WB-104 attached to the same research HTTP reply as reverseEvidenceContract
// (WB-94/WB-95). Strict shape gate only; no new read, timer, control,
// authority, confidence certification or admission decision.
const taskSchemaKind='i03-research-task-schema-readout';
const taskSchemaNote='通过校验仅代表结构合法；研究结论仍须证据绑定（I01）与逐字段认证（I02）';
const taskSchemaFixedNote='仅为结构合法性的只读描述；不等于 I01 证据绑定或 I02 逐字段认证。I03 只读回执不认证置信度，不做研究准入或交易放行，不生成通知或交易入口；结构合法不代表研究结论已认证。';
const taskSchemaReasons=['task-not-object','unknown-fields','enum-violation','unregistered-strategy','budget-exceeded','invalid-time'];
const taskSchemaStatuses=['unknown','rejected','accepted'];
const taskSchemaBaseKeys=['schemaVersion','kind','maxBudgetMs','allowedFields','registeredStrategies','enums','diagnosticOnly','canTrade','canNotify','status'];
const taskSchemaAllKeys=[...taskSchemaBaseKeys,'reason','unknownFields','field','budgetMs','note'];
const taskSchemaReasonLabels={'task-not-object':'任务体不是对象','unknown-fields':'存在未登记字段','enum-violation':'枚举取值越界','unregistered-strategy':'策略未注册','budget-exceeded':'预算超过原上限','invalid-time':'时点无效'};
const taskSchemaIdent=v=>reverseIdent(v)&&!['__proto__','constructor','prototype'].includes(v);
export function taskSchemaReceiptBlock(receipt){
 const unknown=reason=>details('I03 结构化任务模式（只读投影）',note(taskSchemaFixedNote),facts([['只读回执','未知 · '+reason]]));
 if(!receipt||typeof receipt!=='object'||Array.isArray(receipt))return unknown('task-schema-receipt-missing');
 const keys=Object.keys(receipt);
 if(keys.some(k=>!taskSchemaAllKeys.includes(k)))return unknown('task-schema-receipt-keys-invalid');
 if(receipt.schemaVersion!==1||receipt.kind!==taskSchemaKind)return unknown('task-schema-receipt-identity-invalid');
 if(!Number.isSafeInteger(receipt.maxBudgetMs)||receipt.maxBudgetMs<1000)return unknown('task-schema-budget-cap-invalid');
 if(!Array.isArray(receipt.allowedFields)||!receipt.allowedFields.length||!receipt.allowedFields.every(taskSchemaIdent))return unknown('task-schema-fields-invalid');
 if(!Array.isArray(receipt.registeredStrategies)||!receipt.registeredStrategies.length||!receipt.registeredStrategies.every(taskSchemaIdent))return unknown('task-schema-strategies-invalid');
 const enums=receipt.enums;
 if(!enums||typeof enums!=='object'||Array.isArray(enums)||Object.getOwnPropertySymbols(enums).length)return unknown('task-schema-enums-invalid');
 for(const [k,v] of Object.entries(enums))
  if(!receipt.allowedFields.includes(k)||!Array.isArray(v)||!v.length||!v.every(taskSchemaIdent))return unknown('task-schema-enums-invalid');
 if(receipt.diagnosticOnly!==true||receipt.canTrade!==false||receipt.canNotify!==false)return unknown('task-schema-certification-invalid');
 if(!taskSchemaStatuses.includes(receipt.status))return unknown('task-schema-receipt-status-invalid');
 const expected=new Set(taskSchemaBaseKeys);
 if(receipt.status==='unknown'){
  if(typeof receipt.reason!=='string'||!receipt.reason.length||receipt.reason.length>128)return unknown('task-schema-receipt-reason-invalid');
  expected.add('reason');
 }else if(receipt.status==='rejected'){
  if(!taskSchemaReasons.includes(receipt.reason))return unknown('task-schema-reason-invalid');
  expected.add('reason');
  if(receipt.reason==='unknown-fields'){
   if(!Array.isArray(receipt.unknownFields)||!receipt.unknownFields.every(x=>typeof x==='string'))return unknown('task-schema-unknown-fields-invalid');
   expected.add('unknownFields');
  }else if(receipt.reason==='enum-violation'){
   if(typeof receipt.field!=='string'||!Object.hasOwn(enums,receipt.field))return unknown('task-schema-enum-field-invalid');
   expected.add('field');
  }
 }else{
  if(!Number.isSafeInteger(receipt.budgetMs)||receipt.budgetMs<0||receipt.budgetMs>receipt.maxBudgetMs)return unknown('task-schema-budget-invalid');
  if(receipt.note!==taskSchemaNote)return unknown('task-schema-note-invalid');
  expected.add('budgetMs');expected.add('note');
 }
 if(!exactKeys(receipt,[...expected]))return unknown('task-schema-receipt-keys-invalid');
 if(receipt.status==='unknown')return unknown(receipt.reason);
 const rows=[['只读回执','已取得 · '+receipt.status],['模式标识',receipt.kind],['结构版本',receipt.schemaVersion],
  ['预算上限（毫秒）',receipt.maxBudgetMs],['允许字段',receipt.allowedFields.join('、')],
  ['已注册策略',receipt.registeredStrategies.join('、')],['枚举维度',Object.keys(enums).join('、')],
  ['诊断只读','是'],['交易授权','否'],['通知授权','否']];
 if(receipt.status==='rejected'){
  rows.push(['原拒绝原因编号',receipt.reason],['原拒绝原因',taskSchemaReasonLabels[receipt.reason]]);
  if(receipt.reason==='unknown-fields')rows.push(['未登记字段',receipt.unknownFields.join('、')||'未列出']);
  if(receipt.reason==='enum-violation')rows.push(['越界字段',receipt.field],['原允许枚举',enums[receipt.field].join('、')]);
 }else rows.push(['本次预算（毫秒）',receipt.budgetMs],['原说明',receipt.note]);
 return details('I03 结构化任务模式（只读投影）',note(taskSchemaFixedNote),facts(rows));
}
export function researchLayerDetails(result,{run,asOf}={}){
 const same=v=>v?.schemaVersion===1&&v.runId===run?.id&&v.symbol===run?.symbol&&v.asOf===asOf&&
  stamp(v.decisionAt)&&v.decisionAt<=asOf&&v.canTrade===false&&v.canNotify===false;
 const blocks=[],layers=result?.researchLayers,counter=result?.counterEvidence;
 if(same(layers)&&layers.protocol==='sealed-research-layers-v1'&&layers.externalTruthCertified===false){
  const observed=arr(layers.facts).slice(0,200).filter(f=>validHash(f.evidenceId)&&stamp(f.knownAt)&&f.knownAt<=layers.decisionAt);
  blocks.push(details('事实、计算与研究推断',
   note('以下是同一封存判断的原程序证据。来源字段与计算可核对；模型定性推断尚未独立核实，不授予交易权限。'),
   facts([['本次说明查看截点',dateTime(asOf)],['原判断截点',dateTime(layers.decisionAt)]]),
   details('原始或派生来源字段（非外部真实性认证）',...observed.map(f=>details((f.field||'原字段')+' · '+text(f.value),facts([
    ['原证据节点',f.evidenceId],['原引用',f.sourceRef],['来源',f.source],['字段单位',f.unit||'未知'],['来源性质',f.origin],['首次可知',dateTime(f.knownAt)]])))),
   details('可复算的原标量条件',...arr(layers.computations).slice(0,200).map(c=>{
    const inputs=arr(c.inputs),ops={'>':(a,b)=>a>b,'>=':(a,b)=>a>=b,'<':(a,b)=>a<b,'<=':(a,b)=>a<=b,'=':(a,b)=>a===b,'!=':(a,b)=>a!==b},op=c.method?.operator;
    const valid=c.method?.id==='original-condition-scalar-compare'&&c.method.version===1&&inputs.length===2&&Object.hasOwn(ops,op)&&
     inputs.every(i=>finite(i.value)&&stamp(i.knownAt)&&i.knownAt<=layers.decisionAt)&&validHash(inputs[0].evidenceId)&&c.output?.unit==='boolean'&&c.output.value===ops[op](inputs[0].value,inputs[1].value);
    return valid?details(c.conditionId,facts([['方法与版本',c.method.id+' / '+c.method.version],['原规则版本',c.ruleVersion],
     ['表达式',String(inputs[0].value)+' '+op+' '+String(inputs[1].value)],['重算结果',c.output.value?'条件成立':'条件不成立'],['输出单位','布尔值'],
     ['原状态一致',c.consistentWithArchivedStatus===true?'一致':'冲突，必须复核'],['单位适用性',c.applicable===false?'明确单位冲突':c.financialUnitCertified?'原字段单位一致':'原单位未明确，金融适用性未知'],
     ...inputs.map((i,n)=>['输入'+(n+1)+'引用',i.sourceRef+' · '+(i.unit||'单位未知')+' · '+dateTime(i.knownAt)])])):note('该计算的原输入、方法或时点无效，保持未知。');
   })),
   details('研究推断与假设（未认证）',...arr(layers.inferences).slice(0,20).map(i=>details(i.origin||'研究推断',
    note(typeof i.statement==='string'?i.statement:'未取得已接受的模型推断；仅显示原程序证据。'),
    ...arr(i.assumptions).slice(0,20).map(a=>note('假设：'+a)),
    note('引用范围：'+arr(i.basedOn).slice(0,20).map(e=>e.sourceRef).join('、')+'；不认证因果或预测效果。')))),
   details('仍未知或不支持重算的项目',...arr(layers.unknowns).slice(0,200).map(u=>facts([['原条件',u.conditionId||'未匹配封存版本'],['原因',u.reason]]))),
   facts([['原条件总数',layers.scope?.conditions],['字段 / 计算 / 未知总数',[layers.scope?.facts,layers.scope?.computations,layers.scope?.unknowns].map(text).join(' / ')],['展示截断',layers.scope?.truncated===true?'存在，详见原档案':'未截断']])));
 }
 const names={knownRisks:'已知风险',riskGate:'原硬风险条件',sectorDecline:'板块下跌',counterExamples:'同条件失败样本'};
 if(same(counter)&&counter.protocol==='sealed-counter-evidence-v1'&&counter.allRisksRuledOut===false&&counter.confidence==='not-certified'&&
  arr(counter.directions).length===4&&new Set(counter.directions.map(d=>d.id)).size===4&&counter.directions.every(d=>Object.hasOwn(names,d.id))){
  blocks.push(details('四方向反证核验',note('已核验只指下面明确的原证据范围；未取得、部分覆盖或未观察到反证，都不能解释为没有风险。'),
   ...counter.directions.map(d=>{
    const valid=Number.isSafeInteger(d.expected)&&d.expected>0&&Number.isSafeInteger(d.checked)&&d.checked>=0&&d.checked<=d.expected&&Number.isSafeInteger(d.found)&&d.found>=0&&d.found<=d.checked;
    return valid?details(names[d.id],facts([['核验状态',d.status==='checked-within-scope'?'已核对所列范围':d.status==='partial'?'部分覆盖':'未知'],['已核对 / 范围分母',d.checked+' / '+d.expected],['观察到反向证据',d.found],['核验范围',d.scope],['原证据已知时点',d.knownAt?dateTime(d.knownAt):'未知']]),
     ...arr(d.observations).slice(0,60).map(o=>facts([['原字段或样本',o.field||o.conditionId||o.id||o.runId],['已知',o.known===true?'是':'未知'],['反向观察',o.opposition===true?'有':o.opposition===false?'本范围未观察到':'未知'],['原值',o.value??o.netReturnPct],['原单位',o.unit||'见原条件'],['来源引用',arr(o.sourceRefs).join('、')||'未知']])),
     ...arr(d.unknownReasons).slice(0,20).map(v=>note(v)),d.observationsTruncated?note('存在未展开的原观察，不能把展示子集当全量。'):note('风险权限与正式实时门禁保持原逻辑。')):note(names[d.id]+'的范围计数无效，保持未知。');
   })));
 }
 if(result&&Object.hasOwn(result,'reverseEvidenceContract'))
  blocks.push(reverseEvidenceContractBlock(result.reverseEvidenceContract,counter,same(counter)));
 if(result&&Object.hasOwn(result,'taskSchemaReceipt'))
  blocks.push(taskSchemaReceiptBlock(result.taskSchemaReceipt));
 return blocks;
}
export function createModelTools(ctx,{run,asOf,question,alive=()=>true,onContext=()=>{}}={}){
 const output=h('div',{class:'fy-stack','aria-live':'polite'}),status=h('p',{class:'fy-muted'},'规则解释不依赖模型；外部模型状态未读取。');
 const valid=()=>alive()&&!ctx.signal?.aborted&&ctx.role==='edit';
 let turn=0,requested=null,request=null;
 function begin(){request?.abort();request=new AbortController();modeButton.disabled=true;modelButton.disabled=true;return {id:++turn,controller:request};}
 function finish(id){if(id===turn){modeButton.disabled=!valid();modelButton.disabled=!valid();}}
 const modeButton=button('检查模型配置',async()=>{
  if(!valid()||modeButton.disabled)return;
  const {id,controller}=begin();output.replaceChildren();
  try{const r=await get(ctx,{mode:'model-status'},controller.signal);if(!valid()||id!==turn||controller.signal.aborted)return;status.textContent=r.configured?'已配置 '+r.model+'；尚未调用，真实可用性待核验':r.reason||'模型未配置';}
  catch(error){if(valid()&&id===turn&&!controller.signal.aborted)status.textContent=error.message;}
  finally{finish(id);}
 },'quiet');
 const modelButton=button('明确调用已授权模型',async()=>{
  const q=question?.();if(!valid()||modelButton.disabled||!q||!validHash(run?.id)||!stamp(asOf)){status.textContent='请先选择一个问题与封存版本，并核对编辑权限';return;}
  const {id,controller}=begin();requested=q;output.replaceChildren();status.textContent='正在请求已明确配置的研究模型，原规则解释继续保留…';
  try{
   const response=await ctx.api(endpoint,{method:'POST',body:{action:'explain',symbol:run.symbol,runId:run.id,asOf,question:q},signal:controller.signal,timeoutMs:25000}),r=response.result;
   if(!valid()||id!==turn||controller.signal.aborted||requested!==question?.())return;
   if(!response.ok||!noWrite(r)||r.symbol!==run.symbol||r.runId!==run.id||r.asOf!==asOf||r.question!==q)throw Error('模型回执身份或时点不一致');
   onContext(r.evidenceContext);
   if(r.status==='completed'&&(r.modelCalled!==true||typeof r.model!=='string'||!r.model.trim()||typeof r.answer!=='string'||!r.answer.trim()||!Array.isArray(r.citations)||!r.citations.length))
    throw Error('模型回执缺少实际调用、模型标识、回答或条件引用');
   status.textContent=r.status==='completed'?'实际模型 '+r.model+' · 模型生成内容（未独立核实）':(r.reason||'模型未就绪')+(r.model?' · '+r.model:'');
   const blocks=[];
   if(r.status==='completed'&&r.modelCalled===true&&typeof r.answer==='string')blocks.push(h('p',{},r.answer),
    ...arr(r.citations).map(c=>details(c.id+' · '+c.rule,facts([['原策略版本',c.version],...(c.ruleId?[['原条件引用',c.ruleId]]:[])]),
     ['missing','incomplete'].includes(c.evidenceStatus)||!arr(c.refs).length?note(c.missingReason||'此条件缺少可核对原始证据；引用的是原条件，不能当作已核实事实。'):null,
     ...arr(c.refs).map(e=>facts([['原证据引用',e.ref],['来源',e.source],['已知时点',dateTime(e.knownAt)]])))));
   const b=r.baseline,m=r.comparison;
   if(b?.runId===run.id&&b.asOf===asOf&&m?.sameFrozenRun===true&&m.sameCutoff===true){
    const count=v=>Number.isSafeInteger(v)&&v>=0?v:'未知';
    blocks.push(details('同一封存版本的程序与模型对照',facts([
     ['程序基线','原不可变研究条件复核'],['模型请求尝试',count(m.modelCalls)],
     ['原支持 / 反对 / 缺证',[count(b.originalCounts?.support),count(b.originalCounts?.opposition),count(b.originalCounts?.missing)].join(' / ')],
     ['请求 / 响应字节',count(m.requestBytes)+' / '+count(m.responseBytes)],
     ['调用及字段核验耗时',Number.isFinite(m.elapsedMs)&&m.elapsedMs>=0?m.elapsedMs.toFixed(1)+' ms':'未调用或未知'],
     ['实际费用','未知：未取得费用回执'],['预测增益','尚无独立效果认证；不修改原策略']
    ])));
   }
   const correction=r.correctionContext;
   if(correction?.runId===run.id&&correction.asOf===asOf&&correction.originalConclusionPreserved===true){
    blocks.push(details('原判断与来源更正',facts([
     ['封存判断','保留原版本与首次可知时点'],
     ['当前来源复核',correction.correctionRequired===true?'原引用发生更正或撤销，后续适用性待重验':correction.status==='no-exact-news-reference'?'没有精确关联的公告引用':correction.status==='linked-current-unverified'?'已核对关联版本；外部真实性仍未认证':'来源复核未就绪或无变更结论'],
     ['受影响原条件',arr(correction.affectedConditionIds).slice(0,20).join('、')||'尚未确定'],
     ['自动重算','未执行；更正不能抹去原始历史']
    ])));
   }
   blocks.push(...researchLayerDetails(r,{run,asOf}));
   output.replaceChildren(...blocks);
  }catch(error){if(valid()&&id===turn&&!controller.signal.aborted)status.textContent='模型调用失败；保留原规则解释。'+error.message;}
  finally{finish(id);}
 },'quiet');
 modeButton.disabled=ctx.role!=='edit';modelButton.disabled=ctx.role!=='edit';
 ctx.signal?.addEventListener('abort',()=>{turn++;request?.abort();output.replaceChildren();finish(turn);status.textContent='研究视图已关闭';},{once:true});
 return {node:h('div',{class:'fy-stack'},h('div',{class:'fy-inline'},modeButton,modelButton),status,output,createFeedbackTools(ctx,{run,alive})),
  reset(){turn++;requested=null;request?.abort();output.replaceChildren();finish(turn);status.textContent='已切换问题，旧模型响应不会替换当前规则解释。';}};
}
export async function similarEvidence(ctx,{run,asOf,signal=ctx.signal}={}){
 if(ctx.role!=='edit'||signal?.aborted)throw Error('研究编辑权限已失效');
 if(!validHash(run?.id)||!code(run?.symbol)||!stamp(asOf))throw Error('原研究身份不足');
 const r=await get(ctx,{mode:'similar',symbol:run.symbol,runId:run.id,asOf:String(asOf)},signal);
 if(ctx.role!=='edit'||signal?.aborted)throw Error('研究编辑权限已失效');
 return renderComparableSamples(r,{run,asOf});
}
export function renderComparableSamples(r,{run,asOf}){
 if(!noWrite(r)||r.runId!==run.id||r.symbol!==run.symbol||r.asOf!==asOf||!Array.isArray(r.groups))throw Error('历史样本身份或只读合同不一致');
 return h('div',{class:'fy-stack','data-research-comparable-samples':'true'},note(r.reason),r.similarCases?.reason?note(r.similarCases.reason):null,...r.groups.map(g=>details(g.system+' / '+g.horizon+' 日 · '+g.status,
  facts([['策略版本',g.version],['相同条件签名',g.conditionSignature],['市场分组',g.regime],['来源',g.provider],['匹配研究数',g.matchedRuns],['成熟结果',g.matured],['具备成本估计',g.modeled],['独立信号日',g.independentDays],['独立股票数',g.distinctSymbols],['非重叠窗口',g.nonOverlappingWindows],['成本后平均变化',g.averageNetReturnPct==null?'未知':format(g.averageNetReturnPct,2)+'%'],['正收益样本比例（非个股概率）',g.positiveFractionPct==null?'未知':format(g.positiveFractionPct,2)+'%']]),
  ...arr(g.samples).map(x=>details(x.symbol+' · '+x.signalDate+' · '+x.status,facts([['原信号版本',x.runId],['信号归档',dateTime(x.signalRecordedAt)],['后续入场日',x.entryDate],['后续离场日',x.exitDate],['入场档案',x.entryOutcomeRunId],['离场档案',x.exitOutcomeRunId],['入场可知时点',dateTime(x.entryOutcomeRecordedAt)],['离场可知时点',dateTime(x.exitOutcomeRecordedAt)],['成本后估计',x.netReturnPct]]))))));
}
const nextPlanScope='read-archive-window-same-account-source-symbol';
const nextPlanNote='仅在已读取原档案范围核对后续计划，不认证完整交易覆盖；保留原日事实，不证明用户看过建议或习惯改善。';
function nextPlanDetails(original,asOf){
 const next=original.nextPlanCheck,nonempty=v=>typeof v==='string'&&!!v.trim();
 const panel=(status,label,...content)=>{const node=details('后续计划核对 · '+label,...content,note(nextPlanNote));node.dataset.nextPlanCheck=status;return node;};
 const unavailable=reason=>panel('not-ready','未就绪',note(reason||'尚未取得可核对的后续计划原记录。'));
 if(!next||next.status==='not-ready')return unavailable(next?.reason);
 // A valid archive lookup may have no next plan yet. Preserve that bounded
 // coverage result without treating null candidate fields as corrupt identity.
 const noSelectedPlan=['planId','planVersion','planFrozenAt','knownAt','date','ref'].every(k=>next[k]===null)&&
  Array.isArray(next.refs)&&next.refs.length===0&&next.evidence===null;
 const originalBound=next.scope===nextPlanScope&&['pool','pre'].includes(original.accountId)&&next.accountId===original.accountId&&
  code(original.code)&&next.code===original.code&&nonempty(original.source)&&next.source===original.source&&
  nonempty(original.planId)&&validHash(original.planVersion)&&nonempty(original.ref)&&nonempty(original.rule)&&next.rule===original.rule&&
  nonempty(original.ruleVersion)&&next.ruleVersion===original.ruleVersion&&stamp(asOf)&&stamp(original.planFrozenAt)&&stamp(original.knownAt)&&
  original.planFrozenAt<=original.knownAt&&original.knownAt<=asOf;
 if(next.status==='unknown'&&noSelectedPlan&&originalBound&&nonempty(next.reason))return panel('unknown','证据不足',note(next.reason));
 // Validate only the identity and chronology of the backend's original fact.
 // A different plan never rewrites the original incident or same-plan followup.
 const bound=next.scope===nextPlanScope&&['pool','pre'].includes(original.accountId)&&next.accountId===original.accountId&&
  code(original.code)&&next.code===original.code&&nonempty(original.source)&&next.source===original.source&&
  nonempty(original.planId)&&nonempty(next.planId)&&next.planId!==original.planId&&validHash(original.planVersion)&&validHash(next.planVersion)&&
  nonempty(original.rule)&&next.rule===original.rule&&nonempty(original.ruleVersion)&&nonempty(next.ruleVersion)&&
  stamp(asOf)&&stamp(original.knownAt)&&stamp(original.planFrozenAt)&&original.planFrozenAt<=original.knownAt&&
  stamp(next.planFrozenAt)&&stamp(next.knownAt)&&original.knownAt<next.planFrozenAt&&next.planFrozenAt<=next.knownAt&&next.knownAt<=asOf;
 if(!bound)return unavailable('后续计划的账户、证券、来源、版本或可知时点未通过核对；原记录继续保留。');
 const identity=[['同一原账户',next.accountId],['证券',next.code],['来源',next.source],['后续计划',next.planId],['后续计划版本',next.planVersion],
  ['冻结时点',dateTime(next.planFrozenAt)],['规则',next.rule],['后续规则版本',next.ruleVersion],['核验日期',next.date],['首次可知时点',dateTime(next.knownAt)]];
 if(next.status==='unknown')return panel('unknown','证据不足',facts(identity),note(next.reason||'后续计划证据或规则版本不足，不能判定是否符合原规则。'));
 if(next.status!=='observed'||next.ruleVersion!==original.ruleVersion||!['后续计划原核验符合','后续计划原核验再次触发'].includes(next.label)||
  !nonempty(next.ref)||!Array.isArray(next.refs)||!next.refs.length||next.refs.some(v=>!nonempty(v))||!nonempty(next.evidence))
  return unavailable('后续计划的规则版本、原核验结论或证据引用未通过核对；原记录继续保留。');
 return panel('observed',next.label,facts([...identity,['后续原记录',next.ref],['原证据引用',refs(next.refs)],['原核验依据',next.evidence]]));
}
export function createDisciplineWorkbench(ctx,{symbol='',memory=null}={}){
 const stock=h('input',{type:'text',inputmode:'numeric',maxlength:'6',value:code(symbol)?symbol:'','aria-label':'纪律复盘证券代码'});
 const status=h('p',{class:'fy-note',role:'status'},'主动读取既有结算、手工日志及执行日报，不写账本。');
 const result=h('div',{class:'fy-stack','aria-live':'polite'});let turn=0;
 const buttonRead=button('读取个人纪律与后续落实',async()=>{
  if(ctx.role!=='edit'||ctx.signal?.aborted)return;
  const id=++turn,requested=stock.value.trim(),cutoff=Date.now();buttonRead.disabled=true;result.replaceChildren();
  try{
   if(requested&&!code(requested))throw Error('请输入六位代码或留空查看全部');
   const r=await get(ctx,{mode:'discipline',asOf:String(cutoff),...(requested?{symbol:requested}:{})});
   if(id!==turn||ctx.signal?.aborted||ctx.role!=='edit')return;
   if(r.asOf!==cutoff||r.symbol!==(requested||null)||arr(r.rows).some(x=>requested&&x.code!==requested))throw Error('纪律证据与所选证券/时点不一致');
   status.textContent='原档案 '+arr(r.rows).length+(Number.isSafeInteger(r.rowTotal)&&r.rowTotal>arr(r.rows).length?' / '+r.rowTotal:'')+' 项核验 · '+dateTime(cutoff);
   result.replaceChildren(note(r.scope),...arr(r.missing).map(x=>h('small',{class:'fy-muted'},x)),
    h('h3',{},'下一次可核对的改进事项'),...arr(r.followups).map(f=>details(f.code+' · '+f.date+' · '+f.rule+' · '+(f.followup?.status||'待后续证据'),facts([['原记录',f.ref],['原计划',f.planId],['计划版本',f.planVersion],['规则版本',f.ruleVersion],['原结论',f.status],['原依据',f.evidence],['原证据引用',refs(f.refs)],['下次核对',f.nextCheck],['后续日期',f.followup?.date],['后续计划',f.followup?.planId],['后续计划版本',f.followup?.planVersion],['后续引用',f.followup?.ref],['后续证据',f.followup?.evidence],['后续含义',f.followup?.note]]),nextPlanDetails(f,r.asOf))),
    details('全部纪律事实（原记录）',...arr(r.rows).map(f=>details(f.code+' · '+f.date+' · '+f.rule+' · '+f.status,facts([['来源',f.source],['原计划',f.planId],['计划版本',f.planVersion],['规则版本',f.ruleVersion],['原记录',f.ref],['原依据',f.evidence],['归因',f.attribution],['证据引用',refs(f.refs)]])))));
  }catch(error){if(id===turn&&!ctx.signal?.aborted)status.textContent='纪律复盘未就绪：'+error.message;}
  finally{if(id===turn&&!ctx.signal?.aborted)buttonRead.disabled=false;}
 },'primary');
 buttonRead.disabled=ctx.role!=='edit';
 stock.addEventListener('input',()=>{turn++;result.replaceChildren();buttonRead.disabled=ctx.role!=='edit';status.textContent='条件已变化，重新读取。';});
 ctx.signal?.addEventListener('abort',()=>{turn++;result.replaceChildren();},{once:true});
 return details('个人纪律与改进跟踪',field('证券（留空查看全部）',stock),buttonRead,status,result);
}


// Present the existing server ledger, not a client-side evidence scheduler.
export const GAP_LABELS=Object.freeze({'evidence-needed':'证据缺失','verification-needed':'待核验','recovery-needed':'接口或任务异常','configuration-required':'配置待核对','historical-only':'仅有历史数据','conflict':'来源或版本冲突','not-owner':'当前实例不负责','external-acceptance':'等待外部验收'});
const gapTexts=v=>arr(v).filter(x=>typeof x==='string'&&x.trim());
const gapStamp=(v,at)=>Number.isSafeInteger(v)&&v>0&&v<=at?v:null;
const depLabels={'authorized-live-data-and-full-coverage':'授权行情与全市场覆盖','original-account-external-reconciliation':'外部权威账户对账','mature-model-validation':'独立成熟模型样本','actual-notification-delivery':'实际设备收件','production-and-runtime-acceptance':'生产环境及运行验收'};
export function projectReadinessGaps(report,now=Date.now()){
 const unknown=reason=>({status:'unknown',reason,rows:[],normal:[],asOf:null,counts:null,cadence:[]});
 const g=report?.evidenceGapLedger;
 if(report?.protocol!=='fayo-system-readiness-v1'||report.schemaVersion!==1||report.readOnly!==true||report.canTrade!==false||report.canNotify!==false||report.writesAccount!==false||
  !gapStamp(report.asOf,now)||!g||g.schemaVersion!==1||g.scope!=='existing-system-readiness-receipts'||g.asOf!==report.asOf||
  !['primary','replica'].includes(report.instanceRole)||g.instanceRole!==report.instanceRole||g.completeSystemCoverage!==false||g.historyPersisted!==false||
  g.actualDispatch!==false||g.researchOnly!==true||g.canTrade!==false||g.canNotify!==false||g.canTrain!==false||g.productionCertified!==false)
  return unknown('尚未取得同版本、同实例的原证据缺口台账。');
 if(!Array.isArray(report.components)||!Array.isArray(report.dependencies)||!Array.isArray(g.rows)||
  report.components.length>128||report.dependencies.length>128||g.rows.length>4224||
  g.componentCount!==report.components.length||g.dependencyCount!==report.dependencies.length||g.gapCount!==g.rows.length)
  return unknown('原台账范围或数量不一致，不能确认缺口数量。');
 const components=new Map(),deps=new Map(),expected=new Map(),normal=[];
 const identity=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_./-]{0,127}$/.test(v);
 for(const c of report.components){
  if(!identity(c?.id)||components.has(c.id))return unknown('原组件身份缺失或重复。');
  components.set(c.id,c);
  if(c.status==='normal'){normal.push(c);continue;}
  const reasons=Array.isArray(c.reasonCodes)&&c.reasonCodes.length<=32?[...new Set(c.reasonCodes.filter(v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,95}$/.test(v)))]:[];
  for(const reason of reasons.length?reasons:['REASON_UNAVAILABLE'])expected.set('component:'+c.id+':'+reason,{source:c,scope:'component',reason});
 }
 for(const d of report.dependencies){
  if(!identity(d?.id)||deps.has(d.id))return unknown('原外部依赖身份缺失或重复。');
  deps.set(d.id,d);
  if(d.ready!==true)expected.set('dependency:'+d.id+':EXTERNAL_ACCEPTANCE_UNVERIFIED',{source:d,scope:'dependency',reason:'EXTERNAL_ACCEPTANCE_UNVERIFIED'});
 }
 if(g.observedNormal!==normal.length||g.externalReady!==report.dependencies.filter(d=>d.ready===true).length||expected.size!==g.rows.length)
  return unknown('原回执与缺口清单的覆盖范围不一致。');
 const counts=Object.fromEntries(Object.keys(GAP_LABELS).map(k=>[k,0])),rows=[],seen=new Set();
 for(const row of g.rows){
  const e=expected.get(row?.gapId);
  if(!e||seen.has(row.gapId)||row.scope!==e.scope||row.componentId!==e.source.id||row.reasonCode!==e.reason||
    !Object.hasOwn(GAP_LABELS,row.kind)||row.dispatchAllowed!==false||
    row.lastAttemptAt!==gapStamp(e.source.lastAttemptAt,g.asOf)||row.lastSuccessAt!==gapStamp(e.source.lastSuccessAt,g.asOf))
   return unknown('原缺口身份、时间或只读约束未通过核对。');
  const c=e.source,dependency=e.scope==='dependency';
  const ordinary={'missing-data':['evidence-needed','MATCH_EXISTING_EVIDENCE'],unverified:['verification-needed','VERIFY_ORIGINAL_RECEIPT'],failed:['recovery-needed','INSPECT_EXISTING_RECOVERY'],unconfigured:['configuration-required','CHECK_ORIGINAL_CONFIGURATION'],'historical-snapshot':['historical-only','WAIT_ORIGINAL_SESSION']};
  const [kind,action]=dependency?['external-acceptance','OBTAIN_EXTERNAL_ACCEPTANCE']:
   c.status==='unconfigured'&&g.instanceRole==='replica'&&['risk-observation','plan-observer','history-financial','feedback'].includes(c.id)?['not-owner','READ_PRIMARY_RECEIPT_ONLY']:
   row.reasonCode.includes('CONFLICT')?['conflict','REVIEW_CONFLICT_WITHOUT_OVERRIDE']:ordinary[c.status]||['verification-needed','VERIFY_ORIGINAL_RECEIPT'];
  if(row.kind!==kind||row.nextActionCode!==action)return unknown('原缺口分类与原组件状态不一致。');
  seen.add(row.gapId);counts[row.kind]++;
  const progress=dependency?'外部验证尚未取得':row.kind==='not-owner'?'当前副本不执行此任务':
   row.reasonCode==='FINANCIAL_ARCHIVE_VALIDATION_PENDING'?'原回执报告档案校验中':
   ['FINANCIAL_ARCHIVE_QUEUE_FULL','COLLECTION_QUEUE_BUSY','HISTORY_RETRY_BUDGET'].includes(row.reasonCode)?'原回执报告排队、退避或预算限制':
   '是否正在补证：原回执未明确提供';
  rows.push({...row,label:dependency?(depLabels[c.id]||c.id):c.label||c.id,
   missing:gapTexts(c.missing),affects:gapTexts(c.affects),next:dependency?'在原授权范围内取得独立外部回执':c.nextAction||'等待原来源进一步核验',progress});
 }
 if(Object.keys(counts).some(k=>g.counts?.[k]!==counts[k]))return unknown('缺口分类数量与原记录不一致。');
 const c=report.sourceCadenceHealth,cadence=c?.scope==='existing-process-cadence-only'&&c.sourceHealthCertified===false&&c.completeSourceCoverage===false&&c.canTrade===false?
   arr(c.rows).filter(v=>v?.evidenceVerified===false&&v.canTrade===false&&['limit-up-clock','cls-review-pool','industry-flow','concept-flow','limit-down-count'].includes(v.key)):[];
 return {status:'observed',asOf:g.asOf,role:g.instanceRole,rows,normal,counts,cadence,dependencyCount:g.dependencyCount,componentCount:g.componentCount};
}
const cadenceLabels={'limit-up-clock':'涨停时点','cls-review-pool':'财联社复盘池','industry-flow':'行业资金','concept-flow':'概念资金','limit-down-count':'跌停统计'};
const cadenceStates={queued:'排队',collecting:'原采集回调进行中','callback-fulfilled':'原回调结束（证据未认证）','callback-rejected':'原回调失败','clock-unverified':'时钟待核验',unverified:'待核验'};
export function createEvidenceGapPanel(ctx){
 const host=h('section',{class:'fy-panel fy-stack','aria-label':'全域证据缺口台账'});
 if(ctx.role!=='edit')return h('p',{class:'fy-muted'},'请登录后查看全域运行证据。');
 const filter=select([['','全部缺口'],...Object.entries(GAP_LABELS)],'','证据缺口分类'),summary=h('div'),body=h('div',{class:'fy-stack'});
 let view=null,page=0,signature='';
 function paintRows(){
  if(ctx.role!=='edit'||ctx.signal?.aborted||!view||view.status!=='observed'){body.replaceChildren();return;}
  const rows=view.rows.filter(row=>!filter.value||row.kind===filter.value),pages=Math.max(1,Math.ceil(rows.length/20));
  page=Math.min(page,pages-1);
  updateReadout(body,h('p',{class:'fy-muted'},'本次回执范围：'+rows.length+' 条 · 第 '+(page+1)+' / '+pages+' 页'),
   ...rows.slice(page*20,(page+1)*20).map(row=>h('article',{class:'fy-item',id:'fy-gap-'+row.gapId,'data-gap-kind':row.kind},
    h('strong',{},row.label+' · '+GAP_LABELS[row.kind]),
    h('p',{},'缺少：'+(row.missing.join('；')||'原回执未提供具体缺项')),
    h('p',{},'影响：'+(row.affects.join('；')||'原回执未明确影响范围')),
    h('p',{},row.progress),h('p',{},'下一步：'+row.next),
    h('small',{},'替代渠道：须核对下方原渠道与采集回执，尚未确认可用替代证据。'),
    details('原缺口编号、原因及时间',facts([['编号',row.gapId],['原原因码',row.reasonCode],['原动作码',row.nextActionCode],['最近尝试',dateTime(row.lastAttemptAt)],['最后成功回执',dateTime(row.lastSuccessAt)],['自动派发','本台账不派发']])))),
   !rows.length?h('p',{class:'fy-muted'},'当前返回范围内无此类缺口，不代表全系统通过核验。'):null,
   ...(pages>1?[h('div',{class:'fy-toolbar'},h('button',{type:'button',class:'fy-button',disabled:page===0,onClick:()=>{page--;paintRows();}},'上一页缺口'),h('button',{type:'button',class:'fy-button',disabled:page+1>=pages,onClick:()=>{page++;paintRows();}},'下一页缺口'))]:[]));
 }
 function paint(){
  if(ctx.role!=='edit'||ctx.signal?.aborted){host.replaceChildren();return;}
  const state='channelRuntimeState'in ctx?ctx.channelRuntimeState:ctx.state;
  view=projectReadinessGaps(state?.systemReadiness);
  const next=JSON.stringify(view);if(next===signature)return;signature=next;
  if(view.status!=='observed'){summary.replaceChildren(note(view.reason));body.replaceChildren();return;}
  updateReadout(summary,h('p',{},'原回执时点 '+dateTime(view.asOf)+' · '+(view.role==='replica'?'副本':'主实例')+' · 已返回 '+view.componentCount+' 个组件'),
   h('div',{class:'fy-metrics'},[['存在缺口',view.rows.length],['已有原运行回执',view.normal.length],['外部依赖',view.dependencyCount]].map(([label,value])=>h('div',{class:'fy-metric'},h('small',{},label),h('strong',{},value)))),
   h('p',{class:'fy-note'},'仅核对本次原运行回执，正常回执不是独立证据核验通过；不证明全系统覆盖或实时可交易。'),
   details('已有原回执的组件',...view.normal.map(row=>h('p',{},(row.label||row.id)+' · '+dateTime(row.lastSuccessAt)))),
   details('原采集渠道、进度及下次允许重试',note('采集回调与实际有效证据分别判断；本页不启动新任务。'),
    ...view.cadence.map(row=>h('article',{class:'fy-item'},h('strong',{},cadenceLabels[row.key]+' · '+(cadenceStates[row.status]||'待核验')),h('p',{},'原时段 '+(row.session||'未知')+' · 派发 '+dateTime(row.dispatchedAt)+' · 结束 '+dateTime(row.finishedAt)+' · 下次允许 '+dateTime(row.nextRetryAt)))),
    !view.cadence.length?note('尚无该范围原采集回执。'):null));
  paintRows();
 }
 filter.addEventListener('change',()=>{page=0;paintRows();});
 host.append(h('h2',{},'全域证据核验与缺口'),note('原证据、已知限制和需要补齐的事项集中查看；本页不新增数据源、任务或写入。'),
  h('div',{class:'fy-toolbar'},field('缺口状态',filter),button('读取最新状态',()=>{if(ctx.role==='edit'&&!ctx.signal?.aborted)void ctx.refresh?.();},'quiet'),
   button('打开原数据采集',()=>{if(ctx.role==='edit'&&!ctx.signal?.aborted)ctx.navigate('lab','sources');},'quiet'),
   button('查看原运行诊断',()=>{if(ctx.role==='edit'&&!ctx.signal?.aborted)ctx.navigate('settings','diagnostics');},'quiet')),summary,body);
 ctx.onState?.(paint);if(ctx.signal){ctx.signal.addEventListener('abort',()=>host.replaceChildren(),{once:true});globalThis.addEventListener?.('offline',()=>{signature='';view=null;summary.replaceChildren(note('连接中断，原缺口回执需重新读取。'));body.replaceChildren();},{signal:ctx.signal});}
 paint();return host;
}
