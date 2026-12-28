// SYS42. The archived receipts and the live quant-six board have separate
// counts and pagination. Only an explicit owner action starts an archive read.
import {h,dateTime,field,button,scrubSensitiveString} from './ui.js';

const limit=50;
const labels={quant:'量化六条件',pools:'股票池与决策',signals:'原始触发',screen:'选股筛选',analysis:'个股分析',experiment:'实验观察'};
const groups={quant:'quant',decision:'pools',pool:'pools',signal:'signals',screen:'screen',analysis:'analysis',rules:'analysis',experiment:'experiment'};
// An experiment can evaluate many historical sessions in one later run.
// Its recordedAt is the run receipt, never a contemporaneous market signal.
const atLabel={analysis:'研究时间',rules:'研究时间',experiment:'回测归档',pool:'发布归档',decision:'决策冻结',quant:'原扫描',signal:'原触发',screen:'原筛选'};
const statusText={'not-found':'无原档',partial:'有缺口',recorded:'已记录',unavailable:'不可核对'};
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const count=n=>Number.isSafeInteger(n)&&n>=0;
const day=at=>new Date(at+28800000).toISOString().slice(0,10);
const time=at=>Number.isSafeInteger(at)&&at>0&&at<8e15;
const clean=x=>typeof x==='string'&&x.trim()?scrubSensitiveString(x):'未记录';
const requireFact=ok=>{if(!ok)throw Error('archive-mismatch');};

// Build a new in-memory view only after the whole page, including the end
// marker, agrees with its predecessors. No quote or rank is reconstructed.
export function appendStrategyPage(prior,p,tradeDate){
 const offset=prior?.rows.length||0;
 requireFact(p?.ok===true&&p.schemaVersion===1&&p.scope==='strategies'&&p.tradeDate===tradeDate&&
   p.limit===limit&&p.offset===offset&&digest(p.snapshotId)&&p.researchOnly===true&&
   ['canTrade','canNotify','canTrain','productionWeightsChanged','liveCertified','fullMarketCertified',
    'allStrategyEngines','completeForScope','matchListComplete'].every(k=>p[k]===false));
 requireFact(Array.isArray(p.items)&&p.items.length<=limit&&count(p.incompleteSignals)&&
   Array.isArray(p.sources)&&p.sources.length===Object.keys(labels).length);
 let total=0;
 for(const [i,s] of p.sources.entries()){
  requireFact(s?.source===Object.keys(labels)[i]&&Object.hasOwn(statusText,s.status)&&
    count(s.runs)&&count(s.gaps)&&count(s.signals)&&(!s.signals||s.status==='recorded'||s.status==='partial'));
  total+=s.signals;
 }
 const header=JSON.stringify([p.snapshotId,tradeDate,p.totalStocks,p.totalSignals,p.incompleteSignals,p.sources]);
 requireFact(!prior||prior.cursor&&header===prior.header);
 const view={header,sources:p.sources,tradeDate,snapshotId:p.snapshotId,stocks:p.totalStocks,signals:p.totalSignals,
  incomplete:p.incompleteSignals,rows:[],ids:new Set(),missing:0,totals:{},cursor:null};
 if(p.status==='unavailable'){
  requireFact(!prior&&p.totalStocks===null&&p.totalSignals===null&&!total&&!p.incompleteSignals&&
     !p.items.length&&p.hasMore===false&&p.nextCursor===null);
  return view;
 }
 requireFact(p.status==='recorded'&&p.items.length>0&&count(p.totalStocks)&&p.totalStocks<=10000&&
   p.totalSignals===total&&total>=p.totalStocks&&total<=120000&&p.incompleteSignals<=total);
 const end=offset+p.items.length;
 requireFact(end<=p.totalStocks&&p.hasMore===(end<p.totalStocks));
 if(p.hasMore){
  const cursor=typeof p.nextCursor==='string'&&/^([a-f0-9]{64})\.([1-9]\d{0,3})\.[A-Za-z0-9_-]{43}$/.exec(p.nextCursor);
  requireFact(cursor&&cursor[1]===p.snapshotId&&Number(cursor[2])===end);
  view.cursor=p.nextCursor;
 }else requireFact(p.nextCursor===null);
 if(prior){
  view.rows=prior.rows.slice();view.ids=new Set(prior.ids);view.missing=prior.missing;view.totals={...prior.totals};
 }
 for(const row of p.items){
  requireFact(typeof row?.code==='string'&&/^\d{6}$/.test(row.code)&&row.code>(view.rows.at(-1)?.code||'')&&
    Array.isArray(row.signals)&&row.signals.length>0);
  for(const s of row.signals){
   requireFact(digest(s?.id)&&!view.ids.has(s.id)&&digest(s.reference)&&Object.hasOwn(groups,s.kind)&&
    typeof s.incomplete==='boolean'&&time(s.at)&&
    (['analysis','rules','experiment','pool'].includes(s.kind)?s.basisDay===tradeDate:day(s.at)===tradeDate)&&
    ['receivedAt','quoteAt','feedAt'].every(k=>s[k]===null||time(s[k])&&s[k]<=s.at)&&
    Array.isArray(s.conditions)&&s.conditions.every(c=>c&&typeof c==='object'&&!Array.isArray(c)));
   view.ids.add(s.id);
   if(s.incomplete)view.missing++;
   const key=groups[s.kind];
   view.totals[key]=(view.totals[key]||0)+1;
  }
  view.rows.push(row);
 }
 const rest=total-view.ids.size;
 requireFact(rest>=p.totalStocks-end&&view.missing<=view.incomplete&&view.incomplete-view.missing<=rest&&
   p.sources.every(s=>(view.totals[s.source]||0)<=s.signals)&&(p.hasMore||rest===0));
 return view;
}

function condition(c){
 const parts=[clean(c.id)+' · '+clean(c.text)];
 if(Number.isFinite(c.value))parts.push('实测 '+c.value);
 if(Number.isFinite(c.threshold))parts.push('阈值 '+(c.operator||'')+' '+c.threshold);
 if(c.source)parts.push('来源 '+clean(c.source));
 if(time(c.updatedAt))parts.push(dateTime(c.updatedAt));
 return h('li',{},parts.join(' · '));
}
function signal(s){
 const proof=h('div',{});
 const box=h('details',{'data-match-signal':s.id},h('summary',{},
   clean(s.label||s.strategyId)+' · '+atLabel[s.kind]+' '+dateTime(s.at)+' · '+s.conditions.length+' 条条件'+(s.incomplete?' · 证据有缺口':'')),proof);
 box.addEventListener('toggle',()=>{
  if(!box.open){proof.replaceChildren();return;}
  proof.replaceChildren(
   h('p',{},labels[groups[s.kind]]+' · 策略 '+clean(s.strategyId)+' · 版本 '+clean(s.version)),
   h('p',{},atLabel[s.kind]+' '+dateTime(s.at)+' · 原始报价 '+dateTime(s.quoteAt)+' · 接收 '+dateTime(s.receivedAt)+' · 来源更新 '+dateTime(s.feedAt)),
   h('p',{},'行情来源 '+clean(s.source)+' · 质量 '+clean(s.quality)+' · 风险 '+clean(s.risk)),
   h('p',{},'依据日 '+clean(s.basisDay)+' · 观察期 '+clean(s.window)+' · 状态 '+clean(s.state)),
   s.conditions.length?h('ol',{},s.conditions.map(condition)):h('p',{},'原档未记录可核对的命中条件。'),
   h('small',{},'来源标识 '+clean(s.sourceId)+' · 证据 '+s.reference+' · 信号 '+s.id));
 });
 return box;
}
function matches(row,term){
 if(!term)return true;
 const hit=value=>typeof value==='string'&&scrubSensitiveString(value).toLowerCase().includes(term);
 return hit(row.code)||hit(row.name)||row.signals.some(s=>hit(s.label)||hit(s.strategyId)||
   hit(labels[groups[s.kind]])||s.conditions.some(c=>hit(c.text)||hit(c.id)));
}

export function strategyHistory(ctx){
 const initial=ctx.state?.closeSession?.day,today=day(Date.now());
 const date=h('input',{type:'date',max:today,value:initial&&initial<=today?initial:today});
 const find=h('input',{type:'search',maxLength:80,placeholder:'代码、名称、策略或条件'});
 const read=button('查询原档',()=>load(false),'primary'),next=button('读取下一批',()=>load(true));
 const status=h('p',{role:'status'}),scope=h('div',{}),list=h('div',{class:'fy-match-list'});
 const pageLabel=h('span',{}),prev=button('上一页记录',()=>{page--;paint();}),forward=button('下一页记录',()=>{page++;paint();});
 const paging=h('div',{class:'fy-match-actions'},prev,pageLabel,forward);
 const results=h('div',{hidden:true},scope,field('筛选已读取记录',find),paging,list);
 const root=h('details',{class:'fy-match-history','data-storage-review':'matches'},
  h('summary',{},'按日期查阅各策略命中原档'),
  h('p',{},'仅统计已留存且可核对的命中。全市场与全部策略覆盖未核实。时间为北京时间，历史记录仅供研究。'),
  h('div',{class:'fy-match-actions'},field('交易日期',date),read,next),status,results);
 // A detached document has no connection lifecycle. It may render the
 // existing live page but cannot start a private archive read.
 const host=root.ownerDocument?.defaultView;
 let view=null,flight=null,page=0,online=ctx.connected!==false;
 const allowed=()=>ctx.role==='edit'&&online&&ctx.connected!==false&&host?.navigator?.onLine===true&&
   !ctx.signal?.aborted&&!ctx.sessionSignal?.aborted;
 function controls(){
  read.disabled=!allowed()||!!flight;
  next.hidden=!view?.cursor;next.disabled=read.disabled;
 }
 function clear(note=''){
  flight?.abort();flight=null;view=null;page=0;
  status.textContent=note;find.value='';results.hidden=true;
  scope.replaceChildren();list.replaceChildren();pageLabel.textContent='';controls();
 }
 function stock(row){
  const body=h('div',{});
  const entry=h('details',{'data-match-code':row.code},h('summary',{},
    row.code+' · '+clean(row.name)+' · '+row.signals.length+' 条信号'),body);
  entry.addEventListener('toggle',()=>{
   if(!entry.open||!allowed()||!entry.isConnected){body.replaceChildren();return;}
   if(ctx.selectStock)body.append(button('另查个股 K 线',e=>{
    if(allowed()&&entry.isConnected)ctx.selectStock(row.code,{code:row.code,name:clean(row.name)},e.currentTarget);
   },'quiet'));
   body.append(...row.signals.map(signal));
  });
  return entry;
 }
 function paint(){
  if(!view?.rows.length)return;
  const term=find.value.trim().toLowerCase(),rows=view.rows.filter(r=>matches(r,term));
  const pages=Math.ceil(rows.length/limit);
  page=Math.max(0,Math.min(page,pages-1));
  const visible=rows.slice(page*limit,(page+1)*limit);
  list.replaceChildren(...visible.map(stock));
  prev.disabled=page===0;forward.disabled=page+1>=pages;
  pageLabel.textContent=rows.length?rows.length+' 只 · 第 '+(page+1)+' / '+pages+' 页':'已读记录中未找到匹配项';
 }
 function summary(v){
  scope.replaceChildren(h('details',{},h('summary',{},'来源覆盖与原档标识'),
    v.sources.map(s=>h('p',{},labels[s.source]+' · '+statusText[s.status]+
     (s.status==='recorded'||s.status==='partial'?' · '+s.runs+' 次记录 · 可核对 '+s.signals+' 条信号 · 缺口 '+s.gaps+' 处':''))),
    h('small',{},'快照 '+v.snapshotId)));
  results.hidden=false;
  find.parentElement.hidden=paging.hidden=!v.rows.length;
  status.textContent=v.rows.length?
    v.tradeDate+' · 已读取 '+v.rows.length+' / '+v.stocks+' 只股票 · '+v.ids.size+' / '+v.signals+
     ' 条信号 · 其中 '+v.missing+' 条证据有缺口'+(v.cursor?' · 仍有后续记录':' · 已读至本次原档末页'):
    v.tradeDate+' · 缺少可核对的原始记录，无法判定命中数。';
 }
 async function load(append){
  if(!root.open||flight||!allowed()||append&&!view?.cursor)return;
  const d=date.value;
  if(!append)clear();
  if(!d||!date.validity.valid||d>day(Date.now())||append&&d!==view.tradeDate)return clear('请指定有效的历史日期。');
  const ctl=flight=new AbortController();
  controls();status.textContent='正在读取 '+d+' 原档…';
  const query=new URLSearchParams({scope:'strategies',day:d,limit:String(limit)});
  if(append)query.set('cursor',view.cursor);
  try{
   const p=await ctx.api('/api/v6/matches?'+query,{signal:ctl.signal,timeoutMs:60000});
   if(flight!==ctl)return;
   if(!allowed()||!root.open||!root.isConnected||date.value!==d)return clear();
   const previous=view?.rows.length||0;
   view=appendStrategyPage(view,p,d);
   if(!find.value.trim())page=Math.floor(previous/limit);
   summary(view);paint();
  }catch(e){
   if(flight!==ctl)return;
   clear(e?.archiveUnavailable===true?d+' · 缺少可核对的原始记录，无法判定命中数。':
     e?.status===409?'原档或会话已更新，请从第一页重新查询。':
     e?.status===401||e?.status===403?'所有者权限已失效，记录已清除。':
     '原档读取失败或分页不一致，记录已清除，请重新查询。');
  }finally{
   if(flight===ctl){flight=null;controls();}
  }
 }
 const reset=()=>clear();
 date.addEventListener('input',reset);date.addEventListener('change',reset);
 find.addEventListener('input',()=>{page=0;paint();});
 root.addEventListener('toggle',()=>{if(!root.open)clear();else controls();});
 ctx.signal?.addEventListener('abort',reset,{once:true});
 ctx.sessionSignal?.addEventListener('abort',reset,{once:true,signal:ctx.signal});
 ctx.onConnection?.(value=>{online=value===true;if(!allowed())clear('连接已断开，记录已清除。');else controls();});
 ctx.onState?.((_,options)=>{if(!allowed()||options?.manual===true)clear();});
 host?.addEventListener('offline',()=>clear('连接已断开，记录已清除。'),{signal:ctx.signal});
 host?.addEventListener('online',controls,{signal:ctx.signal});
 controls();return root;
}
