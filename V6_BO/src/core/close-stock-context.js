'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {readBoundedJson}=require('./bounded-evidence-json');
const {isAShareCalendarDate}=require('./a-share-calendar');
const {parseFinancials,fetchPublicStockFinancials,targetFor}=require('./public-stock-financials');
const {stockFlowUrl,parseFlow}=require('./public-market-context');
const {consistentNetBuckets}=require('./fund-history-cache');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const digest=raw=>crypto.createHash('sha256').update(raw).digest('hex');
const finance='eastmoney-financials';
function fileName(kind,day,code){
 if(!['financial','flow','cash'].includes(kind)||!isAShareCalendarDate(day)||!/^(?:60|68|00|30)\d{4}$/.test(code))throw Error('收盘证据标识错误');
 return kind+'-'+day+'-'+code+'.json';
}
function bytes(e,url,source,day,asOf){
 if(e?.source!==source||e.url!==url||e.encoding!=='base64'||typeof e.data!=='string'||e.data.length>700000||
    Object.keys(e).sort().join()!=='byteLength,data,encoding,receivedAt,sha256,source,url'||
    !Number.isSafeInteger(e.receivedAt)||e.receivedAt>asOf||e.receivedAt<Date.parse(day+'T15:10:00+08:00'))
  throw Error('错误来源或时点');
 const raw=Buffer.from(e.data,'base64');
 if(raw.length!==e.byteLength||raw.toString('base64')!==e.data||digest(raw)!==e.sha256)throw Error('证据原文不匹配');
 return raw;
}
function statements(refs,symbol,day,asOf){
 if(!Array.isArray(refs)||!refs.length||refs.length>2)throw Error('财报回执无效');
 const datasets={};
 for(const [i,ref] of refs.entries()){
  const kind=i?'quarter':'period',receivedAt=ref.receivedAt;
  const raw=bytes(ref,targetFor(symbol,kind),finance,day,asOf);
  if(i&&receivedAt<datasets.period.receivedAt)throw Error('财报时点倒退');
  const set=parseFinancials(raw,{symbol,receivedAt,kind,period:datasets.period});
  if(set.records.some(r=>r.publicationDate>day||r.updatedDate>day))throw Error('收盘日之后的披露或修订');
  datasets[kind]=set;
 }
 return {symbol,source:finance,datasets,researchOnly:true,canTrade:false,canNotify:false,verifiedExternal:false};
}
function cashUrl(symbol){
 const filter='(SECUCODE="'+symbol+(symbol.startsWith('6')?'.SH':'.SZ')+'")';
 return 'https://datacenter.eastmoney.com/securities/api/data/v1/get?'+new URLSearchParams({
  reportName:'RPT_DMSK_FN_CASHFLOW',columns:'ALL',quoteColumns:'',filter,pageNumber:'1',pageSize:'2',
  sortTypes:'-1',sortColumns:'REPORT_DATE',source:'HSF10',client:'PC'});
}
// Same formula as the original disclosure table. Neither FCFF estimate
// is equivalent to reported operating cash less capex.
function cashFeature(ref,code,day,asOf,financials){
 const period=financials?.datasets?.period,a=period?.records?.at(-1);
 const j=JSON.parse(bytes(ref,cashUrl(code),'eastmoney',day,asOf));
 const rows=j.result?.data,r=rows?.[0];
 if(!a||period.symbol!==code||period.kind!=='period'||period.receivedAt>asOf||a.currency!=='CNY'||
    a.updatedDate>day||a.publicationDate>day||j.success!==true||j.code!==0||marketEvidenceAdverse(j)||!Array.isArray(rows)||
    !r||rows.length>2||marketEvidenceAdverse(r)||r.SECURITY_CODE!==code||r.SECUCODE!==code+(code.startsWith('6')?'.SH':'.SZ')||
    r.REPORT_TYPE_CODE!=='001'||r.DATA_STATE!=='2'||(r.CURRENCY!=null&&r.CURRENCY!=='CNY')||
    r.REPORT_DATE!==a.reportDate+' 00:00:00'||r.NOTICE_DATE!==a.publicationDate+' 00:00:00'||
    (rows.length===2&&!(rows[1]?.REPORT_DATE<r.REPORT_DATE)))throw Error('现金流量表与本期财务证据不匹配');
 const op=r.NETCASH_OPERATE,capex=r.CONSTRUCT_LONG_ASSET;
 const {TOTALOPERATEREVE:revenue,JYXJLYYSR:ratio}=a.values;
 const cents=n=>Math.round(n*100);
 if(![op,capex].every(n=>Number.isFinite(n)&&Number.isSafeInteger(cents(n))&&cents(n)/100===n)||
    capex<0||!Number.isSafeInteger(cents(op)-cents(capex))||!Number.isFinite(revenue)||revenue<=0||
    !Number.isFinite(ratio)||ratio===0||Math.abs(op/revenue-ratio)>1e-10)throw Error('现金净额、购建支出或币种量级不符');
 const at=Math.max(period.receivedAt,ref.receivedAt);
 return {code,value:(cents(op)-cents(capex))/100,unit:'CNY',source:'eastmoney-cashflow',
  evidenceId:ref.sha256+':'+period.rawHash+':'+a.reportDate+':freeCashflow',
  observedAt:Date.parse(a.reportDate+'T23:59:59+08:00'),availableAt:at,recordedAt:at,
  reportDate:a.reportDate,publicationDate:a.publicationDate,operatingCashCny:op,capexCashCny:capex,
  kind:'cash',rawHash:ref.sha256,receivedAt:ref.receivedAt,verifiedExternal:false};
}
function readCash(dirs,code,day,now,financials){
 if(!financials)return;
 for(const dir of dirs){
  try{
   const file=path.join(dir,fileName('cash',day,code));
   if(!fs.existsSync(file))continue;
   return cashFeature(readBoundedJson(file,{maxBytes:710000,localOnly:true,rejectPublic:true,requireMode600:true}),
    code,day,now,financials);
  }catch{return;}
 }
}
function funds(ref,q,k,day,asOf){
 const code=q.code;
 const target=stockFlowUrl(code);
 const data=JSON.parse(bytes(ref,target,'eastmoney',day,asOf));
 const flow=parseFlow(data,{date:day,historyDays:120,kind:'stock',receivedAt:ref.receivedAt,secid:new URL(target).searchParams.get('secid')});
 const last=flow.records.at(-1),bar=k?.rows?.at(-1);
 if(!flow.matchesRequestedDate||flow.partial===true||flow.invalidCount||flow.fetchedCount!==flow.records.length||
    q.tradeDate!==day||k.code!==code||bar?.date!==day||bar.close!==q.price||last.close!==q.price||
    k.amountMethod!=='reported'||k.amountUnit!=='CNY'||!(bar.amount>0)||!Number.isFinite(bar.amount)||
    !Number.isFinite(last.mainNetInflowPct)||Math.abs(last.mainNetInflowPct)>100||
    Math.abs(last.mainNetInflow/bar.amount*100-last.mainNetInflowPct)>.00501||
    !flow.records.every(r=>{
     const buckets={main:r.mainNetInflow,big:r.bigNetInflow,super:r.superNetInflow,mid:r.midNetInflow,small:r.smallNetInflow};
     return Object.values(buckets).every(Number.isFinite)&&consistentNetBuckets(buckets);
    }))throw Error('资金日期、净额分档、收盘价或占比不一致');
 return {...flow,symbol:code,rawHash:ref.sha256,retrievedAt:ref.receivedAt};
}
function readContext(dirs,q,k,day,now){
 const context={};
 if(!/^(?:60|68|00|30)\d{4}$/.test(q.code))return context;
 for(const kind of ['financial','flow']){
  const name=fileName(kind,day,q.code);
  for(const dir of dirs){
   const file=path.join(dir,name);
   if(!fs.existsSync(file))continue;
   try{
    const refs=readBoundedJson(file,{maxBytes:1450000,localOnly:true,rejectPublic:true,requireMode600:true});
    if(kind==='financial')context.financials=statements(refs,q.code,day,now);
    else context.funds={stock:funds(refs,q,k,day,now)};
   }catch{ /* Unknown stays unknown. Do not select a different receipt on failure. */ }
   break;
  }
 }
 const cash=readCash(dirs,q.code,day,now,context.financials);
 if(cash)context.cash=cash;
 return context;
}
async function collectContext(dir,day,code,kind,breadthDir=process.env.V6_LOCAL_BREADTH_DIR){
 const file=path.join(dir,fileName(kind,day,code));
 if(!path.isAbsolute(dir)||!fs.lstatSync(dir).isDirectory()||fs.statSync(dir).mode&0o077||
    fs.realpathSync(dir)!==path.resolve(dir)||dir.split(path.sep).some(s=>/^(public|www|htdocs)$/i.test(s))||
    Date.now()<Date.parse(day+'T15:10:00+08:00'))throw Error('仅限收盘后的私有目录');
 const q={code,tradeDate:day};
 let refs;
 if(kind==='cash'){
  const context=readContext([dir],q,null,day,Date.now());
  if(!context.financials)throw Error('请先采集同日财务回执');
  if(fs.existsSync(file)){
   if(!context.cash)throw Error('原现金流回执异常，已保留');
   return {code,kind,retained:true};
  }
  const url=cashUrl(code);
  const {raw,status}=await require('./research-curl-bytes').requestResearchBytes(url,{maxBytes:524288,timeoutMs:9000});
  if(status!==200)throw Error('未取得现金流量表');
  refs={source:'eastmoney',url,encoding:'base64',receivedAt:Date.now(),byteLength:raw.length,sha256:digest(raw),data:raw.toString('base64')};
  cashFeature(refs,code,day,Date.now(),context.financials);
 }else if(kind==='flow'){
  const input=readBoundedJson(path.join(dir,code+'.json'),{maxBytes:2097152,localOnly:true,rejectPublic:true,requireMode600:true});
  let quote;
  if(input?.kind==='ths-close-input-v1'){
   const state={marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}};
   const batch=breadthDir&&require('./local-close-breadth').localReviewContext(state,breadthDir);
   quote=batch&&Array.from(batch.observations()).find(row=>row.code===code);
   if(!quote)throw Error('需要同日独立收盘行情目录核对同花顺日线');
  }
  const k=require('./ths-close-history').resolveCloseInput(input,code,quote,day,Date.now());
  const last=k?.rows?.at(-1);
  if(k?.code!==code||last?.date!==day||!Number.isFinite(last.close)||last.close<=0||
     k.amountMethod!=='reported'||k.amountUnit!=='CNY'||!(last.amount>0)||!Number.isFinite(last.amount))
   throw Error('需同股同日实报成交额和有效收盘价');
  q.price=quote?.price??last.close;
  if(fs.existsSync(file)){
   if(!readContext([dir],q,k,day,Date.now()).funds)throw Error('原资金回执异常，已保留');
   return {code,kind,retained:true};
  }
  const url=stockFlowUrl(code);
  const {raw,status}=await require('./research-curl-bytes').requestResearchBytes(url,{maxBytes:524288,timeoutMs:9000});
  if(status!==200)throw Error('未取得东方财富日资金原响应');
  refs={source:'eastmoney',url,encoding:'base64',receivedAt:Date.now(),byteLength:raw.length,sha256:digest(raw),data:raw.toString('base64')};
  funds(refs,q,k,day,Date.now());
 }else{
  if(fs.existsSync(file)){
   if(!readContext([dir],q,null,day,Date.now()).financials)throw Error('原财务回执异常，已保留');
   return {code,kind,retained:true};
  }
  const data=await fetchPublicStockFinancials({symbol:code});
  if(data.errors.length)throw Error('未取得完整财报 '+data.errors[0].code);
  refs=data.rawEvidence;
  statements(refs,code,day,Date.now());
 }
 const tmp=file+'.'+crypto.randomUUID()+'.tmp';
 try{fs.writeFileSync(tmp,JSON.stringify(refs),{flag:'wx',mode:0o600,flush:true});fs.linkSync(tmp,file);}
 finally{fs.rmSync(tmp,{force:true});}
 return {code,day,kind,retained:false};
}
module.exports={cashUrl,cashFeature,readCash,readContext,collectContext,statements,funds};
