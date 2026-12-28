import {readableSection,receiptOk} from './muse-wiring-state.mjs';
// Derived view over the same editor-only journal. No storage, ingestion, signal or polling.
import {newsCardReadout,beijingTime} from './phoenix-card-readouts.mjs';
import {scrubSensitiveString as scrub} from './phoenix-sensitive.mjs';
import {declaredBookForReview} from './account-readout.mjs';
const types=[
 ['监管与风险',/处罚|立案|监管函|诉讼|仲裁|债务|退市|风险警示|停牌|复牌|违约|ST/],
 ['股权变动',/减持|增持|解禁|回购|股权激励/],
 ['财报与业绩',/报告|业绩|预告|快报/],
 ['重组与分配',/重组|并购|收购|分红|除权|派息/],
 ['政策与日历',/休市|政策|国务院|证监会|交易所|征求意见/]
];
const domains=['sse.com.cn','szse.cn','cninfo.com.cn','gov.cn','eastmoney.com','stcn.com'];
function link(v){
 try{
  const u=new URL(v);
  if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&scrub(v)===v&&
     domains.some(d=>u.hostname===d||u.hostname.endsWith('.'+d)))return u.href;
 }catch{}
 return null;
}
export function digest(reply,asOf=Date.now()){
 return readPage(reply,asOf,0);
}
// The provider diagnostics cover two quick-news columns only. Never use them
// to date an announcement, declare a gap-free archive, or infer company risk.
function lastRetrieval(c,cut){
 const unavailable='东方财富快讯两栏 · 未取得可核对的检索记录';
 if(c?.sourceId!=='eastmoney-fast-news'||c.scope!=='two-configured-fast-news-columns-only'||
    c.status!=='recent-attempts'||c.asOf!==cut||c.canTrade!==false||c.canNotify!==false||
    c.completeMarketCoverage!==false||!Array.isArray(c.attempts)||c.attempts.length>32)return unavailable;
 const last=c.attempts.filter(a=>beijingTime(a?.requestedAt)&&beijingTime(a?.finishedAt)&&
   a.requestedAt<=a.finishedAt&&a.finishedAt<=cut).sort((a,b)=>b.finishedAt-a.finishedAt)[0];
 if(!last)return unavailable;
 const result={'provider-restricted':'来源限制访问','budget-rejected':'请求未受理','transport-failed':'网络或服务异常',
  'schema-unavailable':'回包字段不可用','returned-empty-array':'该页返回空列表','returned-rows':'该页返回数据'};
 return '东方财富快讯两栏 · 最近一次检索 '+beijingTime(last.finishedAt)+' · '+
  (Object.hasOwn(result,last.status)?result[last.status]:'状态待核')+'，不代表公告覆盖完整';
}
function readPage(reply,asOf,offset,prior){
 if(!readableSection(reply))return null;
 const wrapped='result' in reply;
 if(wrapped&&receiptOk(reply)!==true)return null;
 const r=wrapped?Object.getOwnPropertyDescriptor(reply,'result')?.value:reply;
 if(!readableSection(r)||r.canTrain!==false||!Array.isArray(r?.rows)||!Number.isSafeInteger(r.total)||
    r.total<r.rows.length||!Number.isSafeInteger(asOf)||asOf>Date.now())return null;
 // The existing route returns a frozen prefix when offset is explicit.
 const cut=r.asOf;
 if(!Number.isSafeInteger(cut)||cut<=0||cut>asOf||!Number.isSafeInteger(r.limit)||r.limit<1||r.limit>50||
    !Number.isSafeInteger(r.offset)||r.offset!==offset||r.offset<0||r.offset>r.total||r.total>10000||
    r.rows.length!==Math.min(r.limit,r.total-r.offset)||
    r.nextOffset!==(r.offset+r.rows.length<r.total?r.offset+r.rows.length:null)||
    (r.total===0?r.headHash!==null:!/^[a-f0-9]{64}$/.test(r.headHash)))return null;
 const projection=newsCardReadout(reply,{maxItems:r.rows.length});
 if(projection.issues.length||projection.items.length!==r.rows.length)return null;
 // Newest first. Resolve each event backwards across the frozen prefix.
 // Do not modify a prior page until all page and revision links agree.
 const pending=new Map(prior?.pending),resolved=[];
 const items=[],seen=new Set(),hashes=new Set();
 for(const [i,row] of r.rows.entries()){
  const e=row.evidence, it=projection.items[i];
  if(!e||row.sequence!==r.total-r.offset-i||!/^[a-f0-9]{64}$/.test(row.eventHash)||
    (!r.offset&&!i&&row.eventHash!==r.headHash)||hashes.has(row.eventHash))return null;
  if(row.canTrain!==false||row.canNotify!==false||row.canTrade!==false||row.associated!==true||
     !Number.isSafeInteger(row.recordedAt)||!Number.isSafeInteger(e.receivedAt)||
     (row.sequence===1?row.previousHash!==null:!/^[a-f0-9]{64}$/.test(row.previousHash))||
     (i&&(r.rows[i-1].previousHash!==row.eventHash||row.recordedAt>r.rows[i-1].recordedAt))||
     (e.bodyScope==='provider-summary'&&typeof e.body!=='string'))return null;
  hashes.add(row.eventHash);
  if(!Array.isArray(e.securities)||e.securities.length!==it.securities.length||
     !['original','revised','retracted'].includes(e.kind)||!e.eventId||!e.source||!it.title||!it.receivedAt||!it.recordedAt||typeof row.current!=='boolean'||
     row.recordedAt>cut||e.receivedAt>row.recordedAt||
     (e.publishedAt!=null&&(!it.publishedAt||e.publishedAt>e.receivedAt)))return null;
  const key=JSON.stringify([e.source,e.eventId]),newer=pending.get(key);
  const correction=e.firstObservedEditionRevisedAt??e.revisedAt;
  if(newer?.revision!=null&&correction!=null&&correction>newer.revision)return null;
  if(row.current){
   if(newer||seen.has(key)||prior?.keys.has(key))return null;
   seen.add(key);
  }else if(!newer||newer.hash!==row.eventHash||newer.received<e.receivedAt||
           newer.published!==e.publishedAt||e.kind==='retracted')return null;
  if(e.kind==='original'){
   if(e.supersedes!=null||e.revisedAt!=null)return null;
   pending.delete(key);
   if(newer?.item)resolved.push([newer.item,it.receivedAt]);
  }else{
   if(!/^[a-f0-9]{64}$/.test(e.supersedes)||e.revisedAt!=null&&
      (!beijingTime(e.revisedAt)||e.revisedAt>e.receivedAt||e.publishedAt!=null&&e.revisedAt<e.publishedAt))return null;
   pending.set(key,{hash:e.supersedes,received:e.receivedAt,published:e.publishedAt,revision:correction??newer?.revision,item:newer?.item});
  }
  if(!row.current||e.kind==='retracted')continue;
  const title=scrub(it.title),type=types.find(([,re])=>re.test(title))?.[0]||'其他';
  items.push({...it,title,source:scrub(it.source),id:scrub(e.eventId),url:link(it.url),type,
   important:/处罚|立案|监管函|退市|风险|减持|解禁|停牌|重组|诉讼|违约|休市|预亏/.test(title),
   summary:e.bodyScope==='provider-summary'?scrub(e.body.slice(0,160)):'请核对来源原文',
   receivedMs:e.receivedAt,first:e.kind==='original'?it.receivedAt:null,
   revision:it.revision??(e.kind==='revised'?'精确时间未知':null),
   date:it.recordedAt.slice(0,10)});
  if(e.kind==='revised')pending.get(key).item=items.at(-1);
 }
 if(r.nextOffset===null&&pending.size)return null;
 if(!prior)for(const [item,first] of resolved)item.first=first;
 return {items,pending,resolved:prior?resolved:[],total:r.total,loaded:r.rows.length,cut,retrieval:lastRetrieval(r.retrievalCoverage,cut),limit:r.limit,offset:r.offset,next:r.nextOffset,
   head:r.headHash,hashes,keys:seen,lastTime:r.rows.at(-1)?.recordedAt,
   nextHash:r.rows.at(-1)?.previousHash};
}
export function extendNews(data,reply){
 if(!data||data.next===null)return false;
 const next=readPage(reply,data.cut,data.next,data);
 const first=(reply?.result??reply)?.rows?.[0];
 if(!next||first?.eventHash!==data.nextHash||first.recordedAt>data.lastTime||next.cut!==data.cut||next.head!==data.head||next.total!==data.total||
    next.limit!==data.limit||next.offset!==data.next||data.next!==data.loaded||
    [...next.hashes].some(v=>data.hashes.has(v))||[...next.keys].some(v=>data.keys.has(v)))return false;
 for(const [item,first] of next.resolved)item.first=first;
 data.pending=next.pending;
 for(const h of next.hashes)data.hashes.add(h);
 for(const k of next.keys)data.keys.add(k);
 data.nextHash=next.nextHash;data.lastTime=next.lastTime;
 data.next=next.next;data.loaded+=next.loaded;data.items.push(...next.items);
 return true;
}
function el(tag,label,cls=''){
 const node=document.createElement(tag);node.textContent=label;node.className=cls;
 return node;
}
// A query cut is the archive read time, never a quote, publication or signal time.
export function sameArchiveDay(data,now=Date.now()){
 const cut=beijingTime(data?.cut);
 return !!cut&&data.cut<=now&&cut.slice(0,10)===beijingTime(now)?.slice(0,10);
}
// A verified empty declaration is different from a denied, partial, or stale read.
export function heldNewsCodes(snapshot,now=Date.now()){
 const book=snapshot?.book;
 const blocked=v=>v?.hidden||v?.denied||v?.partial||v?.readOnly||v?.needPassword;
 if(!sameArchiveDay(snapshot,now)||book?.locked||blocked(book)||blocked(book?.summary)||
    typeof book?.declarationRevision!=='string'||!/^[a-f0-9]{64}$/.test(book.declarationRevision))return null;
 try{
  const {items}=declaredBookForReview(book);
  return items.some(blocked)?null:items.map(item=>item.code);
 }catch{return null}
}
const stockCode=code=>typeof code==='string'&&/^(?:00[0123]|30[01]|60[0135]|68[89])\d{3}$|^302132$/.test(code);
export function stockArchive(data,stock,displayCode,now=Date.now(),analysis=[]){
 const code=stock?.code;
 if(!stockCode(code)||code!==displayCode||stock.binding||stock.historicalOnly)return null;
 // An index and a company may both be numbered 000001. Never resolve by name or by the last six digits.
 for(const r of [stock,stock.raw,stock.currentQuote,...analysis]){
  if(!r)continue;
  if(r.historicalOnly||r.historyStatus==='unverified'||r.isIndex||r.isETF||r.code!=null&&r.code!==code||r.symbol!=null&&r.symbol!==code||
    [r.type,r.securityType,r.assetType,r.instrumentType].some(v=>/index|指数|ETF|fund|基金/i.test(v))||
    r.exchange!=null&&!(code.startsWith('6')?/^(SH|SSE|XSHG)$/i:/^(SZ|SZSE|XSHE)$/i).test(r.exchange))return null;
 }
 if(!sameArchiveDay(data,now))return null;
 const rows=data.items.filter(x=>x.securities.includes(code));
 return {code,rows,important:rows.filter(x=>x.important).length,cut:beijingTime(data.cut),loaded:data.loaded,total:data.total};
}
function newsDetails(x,openStock){
 const d=el('details',''),s=el('summary',(x.important?'重点核对 · ':'')+x.type+' · '+x.title);
 s.style.cssText='min-height:44px;padding:10px 0;cursor:pointer';
 d.append(s,el('p',x.source+' · '+x.id+' · '+(x.securities.join('、')||'市场或未确认关联')+' · '+x.kind+' · '+(x.support||'待核')),
  el('p','发布 '+(x.publishedAt||'精确时间未知')+' · 首次接收 '+(x.first||'需查首版')+' · 本版接收 '+x.receivedAt+' · 入档 '+x.recordedAt+
   (x.revision?' · 修订 '+x.revision+'。证券关联以本版为准。':'')),
  el('p','材料摘要 · '+x.summary),el('p','研究解读未提供，未独立核实，不触发交易或通知。','small muted'));
 if(x.url){const a=el('a','查看来源原文','btn small');a.href=x.url;a.target='_blank';a.rel='noopener noreferrer';d.append(a)}
 if(openStock)for(const code of x.securities.filter(stockCode).slice(0,5)){
  const b=el('button','查看个股 '+code,'btn small');
  b.style.minHeight='44px';b.type='button';
  b.onclick=()=>{if(b.isConnected)openStock(code,b)};
  d.append(b);
 }
 return d;
}
export function mountStockNews(root,archive,open){
 const {code,rows,important,cut,loaded,total}=archive;
 const summary=el('summary',code+' · 关联公告 '+rows.length+' 条'+(important?' · 重点核对 '+important+' 条':'')+(loaded<total?' · 仍有未读':''));
 summary.style.cssText='min-height:44px;padding:10px 0;cursor:pointer';
 root.style.cssText='min-width:0;max-width:100%;overflow-wrap:anywhere';
 root.replaceChildren(summary,el('p','档案截至 '+cut+' · 已读 '+loaded+'/'+total+' 版。仅按原档证券代码关联，上市主体待核。未命中不代表无风险。','small muted'));
 const first=rows.filter(x=>x.important).concat(rows.filter(x=>!x.important)).slice(0,3);
 for(const x of first)root.append(newsDetails(x));
 const b=el('button','在公告档案核对 '+code,'btn small');
 b.type='button';b.style.minHeight='44px';b.onclick=()=>{if(b.isConnected)open(code)};
 root.append(b);
}
export function mountNews(root,data,{symbol='',sector='',codes=null,historical=false,page,update,openStock}={}){
 root.replaceChildren();
 root.style.cssText='min-width:0;overflow-wrap:anywhere;max-width:100%';
 if(!data){root.append(el('p','新闻读取失败或证据不完整，请重读。不能据此判断没有风险。'));return}
 const form=el('div','');
 form.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin-block:8px';
 const count=el('p','','small muted'),list=el('div','');
 count.setAttribute('role','status');
 function field(label,opts){
  const x=el(opts?'select':'input','','input');
  x.style.cssText='max-width:100%;min-width:0;width:auto;min-height:44px;font-size:16px';
  x.setAttribute('aria-label',label);
  if(opts){x.add(new Option(label,''));for(const v of new Set(opts))x.add(new Option(v,v))}
  else{x.placeholder=label;x.size=12;x.maxLength=40;x.type='search'}
  form.append(x);return x;
 }
 const code=field('证券代码'),word=field('标题关键词'),source=field('全部来源',data.items.map(x=>x.source));
 const focus=field('全部范围',['市场及未关联','已关联证券','重点核对','申报持仓']);
 const date=field('全部入档日',data.items.map(x=>x.date)),type=field('全部类型',data.items.map(x=>x.type));
 code.value=symbol;word.value=sector;
 const older=el('button','继续读取更早公告','btn small'),notice=el('p','','small muted');
 older.type='button';older.style.minHeight='44px';notice.setAttribute('role','status');
 older.onclick=async()=>{
  if(!page||older.disabled||data.next===null)return;
  older.disabled=true;notice.textContent='正在读取同一时点的较早记录…';
  try{
   const reply=await page(data.cut,data.next,data.limit);
   if(!root.isConnected||!root.contains(older))return;
   if(!extendNews(data,reply))throw Error('page mismatch');
   for(const [select,k] of [[source,'source'],[date,'date'],[type,'type']]){
    const existing=new Set([...select.options].map(x=>x.value));
    for(const name of new Set(data.items.map(x=>x[k])))if(!existing.has(name))select.add(new Option(name,name));
   }
   notice.textContent='';render();update?.();
  }catch{
   if(root.contains(older))notice.textContent='未能核对下一页，保留已读记录。请重试或重新读取。';
  }finally{older.disabled=false}
 };
 const more=el('button','展开更多','btn small');
 more.type='button';more.style.minHeight='44px';
 let limit=5;
 function render(){
  older.style.display=page&&data.next!==null?'inline-flex':'none';
  // The current declaration has no historical snapshot. Never apply today's positions to a past close.
  const held=!historical&&focus.value==='申报持仓'?(typeof codes==='function'?codes():codes):null;
  if(focus.value==='申报持仓'&&!Array.isArray(held)){
   count.textContent=historical?'没有同一时点的申报持仓快照，无法判断当时的持仓公告。请切换为已关联证券，按代码核对。':
    '申报持仓或公告时点待核，请重读。暂无法判断持仓相关事件。';
   list.replaceChildren();more.hidden=true;more.style.display='none';return;
  }
  const rows=data.items.filter(x=>(!code.value||x.securities.includes(code.value.trim()))&&
   (!source.value||x.source===source.value)&&(!date.value||x.date===date.value)&&(!type.value||x.type===type.value)&&
   (!word.value||x.title.includes(word.value.trim()))&&
   (!focus.value||(focus.value==='重点核对'?x.important:focus.value==='申报持仓'?x.securities.some(c=>held.includes(c)):
    focus.value==='已关联证券'?x.securities.length:!x.securities.length)));
  const last=data.items.length?beijingTime(Math.max(...data.items.map(x=>x.receivedMs))):'未知';
  count.textContent=(historical?'历史截面':'档案截至')+' '+beijingTime(data.cut)+' · 已读 '+data.loaded+'/'+data.total+' 版 · 匹配当前事件 '+rows.length+
   ' 条 · 已读事件最近接收 '+last+'。仅筛已读范围，未命中不代表无风险。标题分类仅供核对，未认证行业关联、适用交易日或实时覆盖。';
  list.replaceChildren();more.hidden=rows.length<=limit;more.style.display=more.hidden?'none':'inline-flex';
  for(const x of rows.slice(0,limit)){
   list.append(newsDetails(x,historical?null:openStock));
  }
 }
 more.onclick=()=>{limit+=10;render()};
 form.oninput=()=>{limit=5;render()};
 const filters=el('details',''),summary=el('summary','筛选公告 · 证券、标题、来源、范围、日期、类型');
 summary.style.cssText='min-height:44px;cursor:pointer';
 filters.open=!!(symbol||sector);filters.append(summary,form);
 if(!historical)filters.append(el('p',data.retrieval,'small muted'));
 root.append(filters,count,list,more,older,notice);render();
 return function refreshHeld(){
  if(focus.value==='申报持仓'&&root.contains(filters))render();
 };
}
