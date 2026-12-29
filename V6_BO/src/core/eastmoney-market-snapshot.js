'use strict';
const {analyzeMarketBreadth,summarizeRecentStructure}=require('./market-breadth');
const {aShareCalendarDate}=require('./a-share-calendar');
const {sourceQuoteTimeSeconds}=require('./market-snapshot-quote-time');
const {marketRequests,createMarketRequestGovernor}=require('./market-request-governor');
const {hasQuoteRedirect}=require('./public-quote-redirect-policy');
const ENDPOINT='https://push2.eastmoney.com/api/qt/clist/get';
// Each row is one provider quote. f5 is provider-native lots (手), NOT shares.
const FIELDS='f12,f14,f3,f6,f13,f2,f124,f5,f8,f10,f11,f20,f21,f22,f62,f184,f17,f18';
const DEFAULT_FS='m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23';
const BEIJING_FS=DEFAULT_FS+',m:0+t:81+s:2048';
function sourceNumber(value,{min=-Infinity,max=Infinity}={}){
 if(typeof value!=='number'&&
    !(typeof value==='string'&&/^-?(?:\d+)(?:\.\d+)?$/.test(value)))
  return undefined;
 const n=Number(value);
 return Number.isFinite(n)&&n>=min&&n<=max?n:undefined;
}
const textValue=value=>typeof value==='string'&&value.length>0&&
 // A native decoder may replace malformed bytes by U+FFFD. Keep this whole
 // optional field unknown; deleting the character could invent another name.
 value.length<=64&&!/[\u0000-\u001f<>\ufffd]/.test(value)?value:undefined;
function parsePage(payload){
 const d=payload?.data;
 if(!d||payload.rc!==undefined&&payload.rc!==0||!Number.isSafeInteger(d.total)||d.total<1||!Array.isArray(d.diff)||
    d.diff.length>1000)
  throw Error('东方财富响应缺少有效总数或行情列表');
 for(let i=0;i<d.diff.length;i++)if(!Object.hasOwn(d.diff,i))throw Error('东方财富响应行情列表存在缺位');
 return {total:d.total,items:d.diff};
}
const rawCode=item=>typeof item?.f12==='string'&&/^\d{6}$/.test(item.f12)?item.f12:null;
function toStock(item){
 const code=rawCode(item);
 const pct=sourceNumber(item?.f3,{min:-100,max:100});
 if(!code||![0,1,'0','1'].includes(item?.f13)||pct===undefined)
  return null;
 // Optional fields are never silently filled with 0 when the remote
 // service returns '-', null or a malformed numeric value.
 const extra={
  name:textValue(item?.f14),
  latestPrice:sourceNumber(item?.f2,{min:0.000001}),
  open:sourceNumber(item?.f17,{min:0.000001}),
  preClose:sourceNumber(item?.f18,{min:0.000001}),
  amount:sourceNumber(item?.f6,{min:0}),
  volumeLots:sourceNumber(item?.f5,{min:0}),
  turnoverPct:sourceNumber(item?.f8,{min:0,max:100}),
  totalMarketValue:sourceNumber(item?.f20,{min:0}),
  floatMarketValue:sourceNumber(item?.f21,{min:0.000001}),
  mainNetInflow:sourceNumber(item?.f62),
  mainNetInflowPct:sourceNumber(item?.f184,{min:-100,max:100})
 };
 return {code,pctChange:pct,
  ...Object.fromEntries(Object.entries(extra).filter(([,v])=>v!==undefined)),
  // Keep the provider's volume ratio, five-minute change and speed independent.
  volumeRatio:sourceNumber(item?.f10)??null,
  fiveMinuteChangePct:sourceNumber(item?.f11)??null,
  speed:sourceNumber(item?.f22)??null,
  vendorQuoteAt:sourceQuoteTimeSeconds(item?.f124)};
}
// Only the unparameterized production read has identical scope, transport
// and wall clock across the three workbench actions. Never share a replay,
// custom universe, or tracker output. Each consumer owns its mutable rows.
const readDefaultSnapshot=singleFlight(()=>collectEastmoneySnapshot({}));
async function requestPage(target,{verifyClock,timeoutMs,governor,fetchImpl,physicalFetch,governed,original}){
 const request=async receipt=>{
   // Queue time counts toward the sampling span, but never consumes a wire
   // timeout. Recheck after waiting so an expired snapshot sends no new page.
   const startedAt=verifyClock();
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
   try{
    // Report the physical native-fetch dispatch and its observed HTTP status to
    // the governor owning this reservation. Without the receipt, 5xx/socket
    // failures never reach the existing circuit and the backoff never opens.
    receipt?.fetchStart?.();
    const response=await fetchImpl(target,{signal:controller.signal,redirect:'manual',headers:{'Accept':'application/json'}});
    receipt?.fetchStatus?.(response?.status);
    if(hasQuoteRedirect(response,target))throw Error('行情网关重定向，拒绝非原始来源响应');
    governor.checkResponse(target,response?.status,response?.headers);
    // Only the legacy injected transport may omit its HTTP status.
    if(response?.ok!==true||(physicalFetch||response.status!==undefined)&&response.status!==200)
     throw Error('行情网关HTTP '+(response?.status??'未知'));
    if(!original)return {page:parsePage(await response.json())};
    const raw=Buffer.from(await response.arrayBuffer());
    const receivedAt=verifyClock();
    if(raw.length>4*1024*1024)throw Error('行情原件过大');
    const envelope=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    return {page:parsePage(envelope),startedAt,receivedAt,original:raw.toString('base64')};
   }finally{clearTimeout(timer);controller.abort();}
  };
  return (governed?governor.run(target,request):request());
}
// Same monitored contract as em.fetchBatchSnapshotEM, sharing the page
// governor, HTTP restriction checking, wire timeout and origin policy.
async function fetchFocusPage(codes,{check,clock=Date.now,fetchImpl=globalThis.fetch,requestGovernor=marketRequests}){
 if(!Array.isArray(codes)||!codes.length||codes.length>220||new Set(codes).size!==codes.length||
    codes.some(c=>typeof c!=='string'||!/^\d{6}$/.test(c)))throw Error('重点范围无效');
 const secids=[...codes].sort().map(c=>(c.startsWith('6')?'1.':'0.')+c).join(',');
 const target='https://push2.eastmoney.com/api/qt/ulist.np/get?secids='+secids+'&fltt=2&invt=2&np=1&fields='+FIELDS;
 const start=clock();
 const verifyClock=()=>{
  const at=clock();
  if(!check()||at<start||at-start>5000)throw Error('重点行情时点或权限失效');
  return at;
 };
 const {page,original,startedAt,receivedAt}=await requestPage(target,{verifyClock,timeoutMs:2500,governor:requestGovernor,
   fetchImpl,physicalFetch:fetchImpl===globalThis.fetch,governed:true,original:true});
 verifyClock();
 if(page.items.some(r=>!codes.includes(r.f12))||page.total!==page.items.length)throw Error('重点股回显异常');
 return {original,startedAt,receivedAt,requested:codes,target};
}
async function fetchEastmoneySnapshot(options){
 if(options!==undefined)return collectEastmoneySnapshot(options);
 return structuredClone(await readDefaultSnapshot());
}
async function collectEastmoneySnapshot(options){
 const {fetchImpl=globalThis.fetch,now=Date.now(),pageSize=500,maxPages=15,timeoutMs=7000,maxSamplingMs=120000}=options;
 // Keep the request identity canonical before transport: a trusted caller may
 // select the existing full-A scope, never rewrite fs behind redirect checks.
 const includeBeijing=Object.hasOwn(options,'includeBeijing')?options.includeBeijing:false;
 if(typeof includeBeijing!=='boolean')throw Error('行情地区范围includeBeijing必须为布尔值');
 // A supplied `now` is a deliberate frozen test/replay clock unless `clock`
 // is also supplied. Live requests use a real clock to detect session rollover.
 const clock=options.clock ?? (Object.hasOwn(options,'now')?()=>now:Date.now);
 if(typeof clock!=='function')throw Error('行情时钟无效');
 if(!Number.isSafeInteger(now)||now<=0)throw Error('行情采样开始时钟无效');
 if(typeof fetchImpl!=='function')throw Error('缺少网络请求实现');
 if(!Number.isInteger(pageSize)||pageSize<1||pageSize>1000||!Number.isInteger(maxPages)||maxPages<1||maxPages>30)throw Error('分页参数无效');
 if(!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>60000)throw Error('行情请求超时时间无效');
 if(!Number.isInteger(maxSamplingMs)||maxSamplingMs<100||maxSamplingMs>120000)throw Error('行情快照跨度上限无效');
 const physicalFetch=options.fetchImpl===undefined||fetchImpl===globalThis.fetch;
 const governor=options.requestGovernor??(physicalFetch?marketRequests:createMarketRequestGovernor());
 const date=aShareCalendarDate(now),seen=new Set(),stocks=[];
 // Compare every sampled wall-clock reading, not just the initial request.
 // A backwards step within the span is still causally invalid.
 let lastSampleAt=now;
 const verifyClock=()=>{
  if(options.check&&!options.check())throw Error('行情采集权限失效');
  const instant=clock();
  if(!Number.isSafeInteger(instant)||instant<lastSampleAt)throw Error('行情采样时间无效或倒退');
  if(instant-now>maxSamplingMs)throw Error('行情分页采样跨度超过限制，拒绝混合快照');
  if(aShareCalendarDate(instant)!==date)throw Error('行情分页跨越A股市场日期，拒绝混合快照');
  lastSampleAt=instant;
  return instant;
 };
 verifyClock();
 let total=null,pages=0;
 for(let pn=1;pn<=maxPages;pn++){
  const url=new URL(ENDPOINT);url.searchParams.set('pn',String(pn));url.searchParams.set('pz',String(pageSize));
  url.searchParams.set('po','1');url.searchParams.set('np','1');url.searchParams.set('fltt','2');
  url.searchParams.set('fid','f3');url.searchParams.set('fs',includeBeijing?BEIJING_FS:DEFAULT_FS);url.searchParams.set('fields',FIELDS);
  const target=url.toString();
  const {page:data,original,startedAt,receivedAt:wireAt}=await requestPage(target,{verifyClock,timeoutMs,governor,fetchImpl,physicalFetch,
   governed:physicalFetch||options.requestGovernor,original:!!options.onBatch});
  if(total===null){
   total=data.total;
   if(total>pageSize*maxPages)throw Error('行情分页未完整抓取：股票总数超出分页上限');
  }
  if(data.total!==total)throw Error('行情分页期间股票总数变化，拒绝混合快照');
  const expected=Math.min(pageSize,total-(pn-1)*pageSize);
  if(data.items.length!==expected)throw Error('行情分页记录数异常，拒绝不完整或重叠分页');
  for(const item of data.items){
   // Count raw identities before filtering bad prices or market fields.
   // A malformed duplicate is still evidence of ambiguous pagination.
   const code=rawCode(item);
   if(code){
    if(seen.has(code))throw Error('行情跨页股票代码重复，拒绝可能错位的快照');
    seen.add(code);
   }
   const stock=toStock(item);
   if(stock)stocks.push(stock);
  }
  pages++;
  const receivedAt=verifyClock();
  if(options.onBatch)await options.onBatch({target,original,startedAt,receivedAt:wireAt,pn,total,last:pn*pageSize>=total});
  if(pn*pageSize>=total)break;
 }
 if(pages*pageSize<total)throw Error('行情分页未完整抓取');
 const completedAt=verifyClock();
 const quoteTimes=stocks.map(s=>s.vendorQuoteAt).filter(Number.isSafeInteger);
 const quotedDays=new Set(quoteTimes.map(t=>aShareCalendarDate(t)));
 const sourceCoverage={
  present:quoteTimes.length,missing:stocks.length-quoteTimes.length,
  minVendorQuoteAt:quoteTimes.length?Math.min(...quoteTimes):null,
  maxVendorQuoteAt:quoteTimes.length?Math.max(...quoteTimes):null,
  // Request clock and per-stock quote timestamps are independent. A group
  // covering multiple quote dates is usable only as explicitly marked data,
  // never as one unified live quote time.
  supplierQuoteDates:[...quotedDays].sort(),
  vendorTimeCertified:false,volumeUnit:'provider-lots-not-shares',
  monetaryUnit:'provider-CNY-unverified'
 };
 return {date,source:'eastmoney-clist-unverified-live',universeSize:total,stocks,pages,verifiedLive:false,
  sourceCoverage,
  startedAt:new Date(now).toISOString(),retrievedAt:new Date(completedAt).toISOString(),samplingDurationMs:completedAt-now,warning:'来源为东方财富公开接口，未认证交易所实时性；行情日期为请求日，非逐笔交易日期；不推断涨跌停'};
}
async function fetchEastmoneyBreadth(options){
 const snapshot=await fetchEastmoneySnapshot(options);
 if(options===undefined)options={};
 return {snapshotMetadata:{date:snapshot.date,source:snapshot.source,universeSize:snapshot.universeSize,pages:snapshot.pages,
  verifiedLive:snapshot.verifiedLive,startedAt:snapshot.startedAt,retrievedAt:snapshot.retrievedAt,samplingDurationMs:snapshot.samplingDurationMs,sourceCoverage:snapshot.sourceCoverage,warning:snapshot.warning},
  recentStructure:summarizeRecentStructure(snapshot,options.minCoverage??0.8),
  breadth:analyzeMarketBreadth(snapshot,{asOf:options.now??Date.now(),minCoverage:options.minCoverage??0.8})};
}
// Do not cache a settled value, rejection or user session.
function createDefaultBreadthReader(load=fetchEastmoneyBreadth){
 return singleFlight(load);
}
function singleFlight(load){
 let pending=null;
 return function read(){
  if(!pending)pending=Promise.resolve().then(()=>load()).finally(()=>{pending=null;});
  return pending;
 };
}
module.exports={fetchFocusPage,createDefaultBreadthReader,parsePage,toStock,fetchEastmoneySnapshot,fetchEastmoneyBreadth};
