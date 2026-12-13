import {h,format,dateTime} from './ui.js';
import {PUBLISHED_RESEARCH} from './published-research-data.mjs';
import {readPublishedResearch,publicationScope,RESEARCH_FIELD_STATES} from './published-research-contract.mjs';
export {value as publishedResearchValue};

const names={parkinson:'Parkinson 高低价口径',garmanKlass:'Garman–Klass 开收高低价口径',rogersSatchell:'Rogers–Satchell 漂移口径',yangZhang:'Yang–Zhang 隔夜与日内口径',closeToClose:'收盘对收盘口径'};
const keys={symbol:'证券',provider:'来源',status:'原状态',runId:'原运行身份',receivedAt:'原收件时间',firstKnownAt:'原首次取得时间',sourceTimestamp:'源端时间',supplierTimestamp:'源端时间',supplierFinalityConfirmed:'供应商定稿已确认',
 from:'开始日期',to:'结束日期',through:'截至日期',providedBars:'提供根数',admittedBars:'数值准入根数',excludedBars:'数值排除根数',returnObservations:'收益观测数',rangeObservations:'区间观测数',periodsPerYear:'原年化日数',
 independentMatureEffectSamples:'独立成熟效果样本',dailyVariance:'日对数收益方差',annualizedVolatilityPct:'原年化波动（%）',formula:'公式',assumptions:'适用假设',unit:'原单位',priceBasis:'复权口径',
 originalResearchCutoff:'原数据研究截点',calculatedOn:'事后计算日期',retrospective:'事后描述',historicalSignalTimeCertified:'历史信号时点已认证',calendarCoverageCertified:'完整交易日已认证',
 referenceDate:'首根参考日',formulaVersion:'方法版本',implementationSha256:'原实现摘要',sourceFiles:'原来源文件引用',archivePath:'原归档引用',archiveSha256:'归档摘要',
 observed:'原观察', 'observed-unverified':'原观察、来源未独立认证',unadjusted:'未复权',missing:'缺失',matched:'原算术复核一致',version:'版本',operation:'原修订操作',history:'历史依据'};
const num=v=>typeof v==='number'&&Number.isFinite(v)?Number.isInteger(v)?format(v,0):v!==0&&Math.abs(v)<.001?v.toPrecision(6):new Intl.NumberFormat('zh-CN',{maximumFractionDigits:6}).format(v):'未知';
function value(v,depth=0){
 if(v===null||v===undefined)return h('span',{},'未知');
 if(typeof v==='number')return h('span',{},num(v));
 if(typeof v==='boolean')return h('span',{},v?'是':'否');
 if(typeof v!=='object')return h('span',{},keys[v]||String(v));
 if(depth>=5)return h('span',{},'嵌套原记录见正文下载');
 if(Array.isArray(v))return h('ul',{},...v.slice(0,60).map(x=>h('li',{},value(x,depth+1))),v.length>60?h('li',{},'其余原记录见正文下载'):null);
 return h('dl',{class:'fy-publication-values'},...Object.entries(v).slice(0,60).flatMap(([k,x])=>[h('dt',{},keys[k]||names[k]||k),h('dd',{},value(x,depth+1))]));
}
function chart(result){
 const rows=Object.entries(result.estimates||{}).filter(([key,x])=>names[key]&&x&&Number.isFinite(x.annualizedVolatilityPct)&&x.annualizedVolatilityPct>=0);
 if(!rows.length)return h('p',{},'原成果未提供可画出的同单位波动估计。');
 const max=Math.max(...rows.map(([,x])=>x.annualizedVolatilityPct));
 return h('figure',{class:'fy-publication-chart'},h('figcaption',{},'同一归档窗口的原波动估计 · %；不是收益或上涨概率'),
  h('p',{class:'fy-muted'},'条形从 0 至 '+num(max)+'%；只缩放原数值，不重算估计或评出最优方法。'),
  h('p',{class:'fy-muted'},'手机可横向滑动，查看方差和同值图示。'),h('div',{class:'fy-publication-table',tabindex:'0',role:'region','aria-label':'原波动估计与数字表，可横向滚动'},
   h('table',{},h('thead',{},h('tr',{},['原方法','原年化波动（%）','日对数收益方差','同尺度图示'].map(t=>h('th',{scope:'col'},t)))),
    h('tbody',{},rows.map(([key,x])=>h('tr',{},h('th',{scope:'row'},names[key]),h('td',{},num(x.annualizedVolatilityPct)),h('td',{},num(x.dailyVariance)),
     h('td',{},h('span',{class:'fy-publication-bar','aria-hidden':'true'},h('i',{style:'width:'+(max?x.annualizedVolatilityPct/max*100:0)+'%'})))))))));
}
function capacity(result){
 if(!Array.isArray(result.cells))return h('p',{},'原容量成果未提供模型分组。');
 return h('div',{class:'fy-publication-table',tabindex:'0',role:'region','aria-label':'原假设委托容量表，可横向滚动'},h('table',{},
  h('caption',{},'真实归档成交量＋假设委托 · 足额/受限是模型数量结果，不是成交率或交易成败；可横向滑动查看全部原值'),
  h('thead',{},h('tr',{},['参与率假设（%）','每次请求（股）','原邻接对数','模型足额对数','模型受限对数','允许量中位数（股）'].map(t=>h('th',{scope:'col'},t)))),
  h('tbody',{},result.cells.filter(x=>x&&typeof x==='object').slice(0,60).map(x=>h('tr',{},[x.participationPct,x.requestedShares,x.pairs,x.fullModelRequests,x.limitedModelRequests,x.allowedShareQuantiles?.median].map(n=>h('td',{},num(n))))))));
}
function download(entry,live){
 if(!live())return;const url=URL.createObjectURL(new Blob([entry.body],{type:'application/json;charset=utf-8'})),a=h('a',{href:url,download:entry.id+'.json'});
 a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
// This component can be replaced without changing its publications, original
// business APIs or producers. It never acquires data or starts research jobs.
export function createPublishedResearch(ctx,{entries=PUBLISHED_RESEARCH,getScope=()=>({})}={}){
 const live=()=>ctx.canEdit===true&&ctx.role==='edit'&&!ctx.signal?.aborted;
 const root=h('details',{class:'fy-details fy-published-research','data-published-research':true,'data-fy-card-kind':'research'},h('summary',{},'QS / DTL · 已封存研究成果与历史'));
 const status=h('p',{role:'status',class:'fy-note'}),host=h('div',{class:'fy-stack'}),errors=h('div');
 const producer=h('select',{'aria-label':'封存研究执行线'},['全部','QS','DTL'].map((name,i)=>h('option',{value:i?name:'all'},name)));
 const search=h('input',{type:'search','aria-label':'检索原研究字段',placeholder:'检索中文字段或原值',maxlength:120});
 const all=h('button',{type:'button',class:'fy-button quiet',onClick:()=>{if(live()){allSymbols=true;paint();}}},'仅在本目录查看全部证券');
 root.append(h('p',{},'本目录仅展示收到且已核对的封存版本，不代表全部研究或实时行情，与上方当前报告独立。不同成果可能复用同一归档，不按卡片数量累计独立共振。'),
  h('div',{class:'fy-toolbar'},producer,search,all),status,errors,host);
 let sourceEntries=Array.isArray(entries)&&entries.length<=20?structuredClone(entries):[],sourceKey=null,started=false,ready=false,records=[],allSymbols=false,scopeKey='',turn=0;const cards=new Map();
 function card(r){
  const {entry,result,fields}=r,isQS=entry.producer==='QS',period=fields.find(f=>f.id==='5')?.value;
  const link=h('a',{href:'https://github.com/solviq87-cpu/v6-stock-system/blob/'+entry.sourceCommit+'/'+entry.sourcePath,target:'_blank',rel:'noopener noreferrer'},'原发布正文与版本');
  const body=h('article',{class:'fy-publication-card','data-publication-id':entry.id,'data-publication-version':entry.sourceCommit,'data-fy-card-kind':'research'},
   h('header',{},h('span',{class:'fy-eyebrow'},entry.producer+' · '+r.symbol+' · 封存事后研究'),h('h3',{},fields[0].value)),
   h('p',{},'数据窗口 '+(result.sample?.from||result.source?.from||result.aggregate?.firstDate||period?.from||'未知')+' 至 '+(result.sample?.to||result.source?.through||result.aggregate?.lastDate||period?.through||period?.to||'未知')+' · 原数据取得 '+dateTime(result.source.receivedAt||result.source.firstKnownAt)),
   h('p',{},'原Git提交 '+dateTime(Date.parse(entry.publishedAt))+' · 本展示收录 '+dateTime(Date.parse(entry.observedAt))),
   h('p',{class:'fy-note'},'正文及原复核回执摘要匹配；这只核对给定档案的算术，不认证供应商、全市场、实际成交、净收益或策略效果。'),
   h('p',{},isQS?fields.find(f=>f.id==='conclusion')?.value:fields.find(f=>f.id==='25')?.value),
   isQS?chart(result):Array.isArray(result.cells)?capacity(result):h('p',{},'该发布无适用图表，完整原合同仍保留。'),
   h('details',{class:'fy-publication-history'},h('summary',{},'历史发布与变化'),h('p',{},'本目录目前提供该研究 '+records.filter(x=>x.entry.id===entry.id).length+' 个发布版本；逐版保留原身份，没有足够可比版本时不生成变化曲线。'),
    h('p',{},'原研究 '+entry.id+' · Git '+entry.sourceCommit),h('p',{},'正文 SHA256 '+entry.sha256),h('p',{},'原回执 SHA256 '+entry.receiptSha256),
    h('p',{},'数据源时间、事后计算与展示收录分别保留，收录时间不能代替报价时间。'),link),
   h('details',{},h('summary',{},'完整中文展示合同 · 30 项'),h('div',{class:'fy-publication-fields'},fields.map(f=>h('section',{'data-publication-field':true},
    h('h4',{},f.label),h('p',{class:'fy-muted'},RESEARCH_FIELD_STATES[f.state]+(f.unit?' · '+f.unit:'')),value(f.value),f.reason?h('p',{},f.reason):null)))),
   h('div',{class:'fy-toolbar'},h('button',{type:'button',class:'fy-button quiet',onClick:e=>{if(live()&&!body.hidden)ctx.selectStock?.(r.symbol,ctx.findStock?.(r.symbol),e.currentTarget);}},'查看当前证券 '+r.symbol),h('button',{type:'button',class:'fy-button quiet',onClick:()=>{if(!body.hidden)download(entry,live);}},'下载原发布正文（保留原字节）')));
  return body;
 }
 function paint(){
  if(!live()){root.hidden=true;host.replaceChildren();errors.replaceChildren();return;}
  const scope=getScope()||{};
  // An unpinned live clock changes on every read. Only actual query changes
  // clear the explicit local catalogue override.
  const key=JSON.stringify([scope.symbol,scope.explicitCutoff?scope.asOf:null]);
  if(key!==scopeKey){allSymbols=false;scopeKey=key;}
  const states=records.map(r=>publicationScope(r,{...scope,allSymbols}));let shown=0;
  for(let i=0;i<records.length;i++){
   const r=records[i],node=cards.get(r.entry.sourceCommit+':'+r.entry.sha256),visible=states[i]==='visible'&&(producer.value==='all'||producer.value===r.entry.producer);
   node.hidden=!visible;if(visible)shown++;
   const q=search.value.trim().toLowerCase();for(const field of node.querySelectorAll('[data-publication-field]'))field.hidden=!!q&&!field.textContent.toLowerCase().includes(q);
  }
  status.textContent=!ready?'正在核对原发布及回执…':states.includes('invalid-cutoff')?'研究截点无效，未展示封存数值。':
   states.includes('later-publication')&&!shown?'成果在所选截点之后才提交或收录，未纳入当时可知证据。':
   !shown?'当前证券或执行线没有可展示的封存成果；不推断没有研究或没有机会。':
   '显示 '+shown+' 项已封存成果 · '+(allSymbols?'本目录全部证券范围，与上方证券独立':'跟随当前研究证券')+'；非当前行情。';
  root.dataset.publicationStatus=ready?'ready':'loading';
 }
 async function read(force=false){
  if(started&&!force||!live())return;started=true;const id=++turn,batch=sourceEntries;paint();
  const results=await Promise.allSettled(batch.map(readPublishedResearch));if(id!==turn||!live())return false;
  const accepted=results.filter(x=>x.status==='fulfilled').map(x=>x.value);
  errors.replaceChildren();
  if(results.length&&accepted.length!==results.length||new Set(accepted.map(r=>r.entry.sourceCommit+':'+r.entry.sha256)).size!==accepted.length){errors.append(h('p',{class:'fy-note'},'新发布未能完整核对，保留原封存版本；未作为新结果展示。'));ready=true;paint();return false;}
  records=accepted;sourceKey=JSON.stringify(batch);cards.clear();host.replaceChildren();
  for(const r of records){const node=card(r);cards.set(r.entry.sourceCommit+':'+r.entry.sha256,node);host.append(node);}
  for(const result of results)if(result.status==='rejected')errors.append(h('p',{class:'fy-note'},result.reason?.message||'原研究未能核对，未展示数值。'));
  ready=true;paint();return true;
 }
 root.addEventListener('toggle',()=>{if(root.open)void read();});producer.addEventListener('change',paint);search.addEventListener('input',paint);
 ctx.signal?.addEventListener('abort',()=>{turn++;root.hidden=true;host.replaceChildren();errors.replaceChildren();cards.clear();records=[];},{once:true});
 if(!live())root.hidden=true;
 return {node:root,refresh:()=>{if(started)paint();},read,replace:values=>{
  if(!live())return false;
  if(!Array.isArray(values)||values.length>20){errors.replaceChildren(h('p',{class:'fy-note'},'发布合同列表无效，保留原封存版本。'));return false;}
  let next;try{next=JSON.stringify(values);}catch{return false;}
  sourceEntries=structuredClone(values);
  if(next===sourceKey&&ready){errors.replaceChildren();paint();return true;}
  return read(true);
 }};
}
