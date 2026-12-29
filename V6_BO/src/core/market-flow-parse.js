'use strict';
// Field mapping checked against AKShare stock/flow/stock_fund_em.py and
// stock/quote/stock_ztb_em.py (main). Capture time is never provider quote time.
const {marketEvidenceAdverse,dailyFlowReceipt}=require('./market-evidence-quality');
const FLOW='https://push2his.eastmoney.com/api/qt/stock/fflow/daykline/get';
const SOURCES={flow:'https://github.com/akfamily/akshare/blob/main/akshare/stock/flow/stock_fund_em.py',pools:'https://github.com/akfamily/akshare/blob/main/akshare/stock/quote/stock_ztb_em.py'};
const dateOK=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const number=x=>{if(typeof x==='number')return Number.isFinite(x)?x:null;if(typeof x!=='string'||! /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(x.trim()))return null;const value=Number(x);return Number.isFinite(value)?value:null;};
function url(base,params){return base+'?'+new URLSearchParams(params).toString();}
function empty(status='unknown'){return {status,source:'eastmoney',records:[],unit:'CNY',fundsMethod:'vendor-order-size-estimate',interpretation:'vendor-order-size-estimate',fetchedCount:0,totalCount:null,partial:null,sourceTimestamp:null};}
function flowParams(secid,days,market=false){return {lmt:String(days),klt:'101',secid,...(market?{secid2:'0.399001'}:{}),fields1:'f1,f2,f3,f7',fields2:'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65',ut:'b2884a393a59ad64002292a3e90d46a5'};}
function parseFlow(json,{date,historyDays,kind,secid,receivedAt}){
 const [market,code]=secid.split('.');
 const data=json?.data;
 // The aggregate index pair may omit its identity. A named security or sector must prove both fields.
 if((kind!=='market'||data?.code!==undefined)&&data?.code!==code||
    (kind!=='market'||data?.market!==undefined)&&data?.market!==market&&data?.market!==Number(market))
  throw Error('资金流响应证券身份不一致');
 if(marketEvidenceAdverse(json,{historical:true})||marketEvidenceAdverse(data,{historical:true}))
  throw Error('资金流响应状态无效');
 const rows=json?.data?.klines;if(json?.rc!==0||!Array.isArray(rows)||rows.length>2000)throw Error('资金流响应缺少有效klines或返回错误');
 const records=[],seen=new Set(),duplicateDays=new Set();let invalidCount=0;
 for(const row of rows){
  const parts=typeof row==='string'?row.split(','):[];
  if(!dateOK(parts[0])){invalidCount++;continue;}
  if(seen.has(parts[0])){invalidCount++;duplicateDays.add(parts[0]);continue;}
  seen.add(parts[0]);
  if(parts.length!==15){invalidCount++;continue;}
  if(parts[0]>date)continue;
  const values=parts.slice(1).map(number),record={tradeDate:parts[0],mainNetInflow:values[0],smallNetInflow:values[1],midNetInflow:values[2],bigNetInflow:values[3],superNetInflow:values[4],mainNetInflowPct:values[5],smallNetInflowPct:values[6],midNetInflowPct:values[7],bigNetInflowPct:values[8],superNetInflowPct:values[9]};
  if(kind==='market'){record.shanghaiClose=values[10];record.shanghaiChangePct=values[11];record.shenzhenClose=values[12];record.shenzhenChangePct=values[13];}
  if(kind==='stock'){record.close=values[10];record.changePct=values[11];}
  records.push(record);
 }
 records.sort((a,b)=>a.tradeDate.localeCompare(b.tradeDate));
 // Do not resolve ambiguous daily evidence by choosing an arbitrary first row.
 const selected=records.filter(r=>!duplicateDays.has(r.tradeDate)).slice(-historyDays);
 const receipt=dailyFlowReceipt([json,data],{day:selected.at(-1)?.tradeDate,provider:'eastmoney',
  code,kind,market,amount:selected.at(-1)?.mainNetInflow,receivedAt});
 if(!receipt)throw Error('资金流来源、证券、单位、交易日或时点不一致');
 return {...empty(),sourceTimestamp:receipt.sourceTimestamp,status:selected.length?'observed-unverified':'unknown',records:selected,fetchedCount:rows.length,selectedCount:selected.length,totalCount:null,partial:invalidCount||receipt.partial?true:null,invalidCount,duplicateTradeDates:[...duplicateDays].sort(),lastTradeDate:selected.at(-1)?.tradeDate||null,matchesRequestedDate:selected.at(-1)?.tradeDate===date,completeness:'upstream-does-not-declare-total-history',fieldMappingSource:SOURCES.flow};
}
function stockFlowUrl(symbol){
 if(!/^(?:60|68|00|30)\d{4}$/.test(symbol))throw Error('资金证券代码无效');
 return url(FLOW,flowParams((symbol.startsWith('6')?'1.':'0.')+symbol,120));
}

// f70ee237 close-stock-context.js 79–95. The funds adapter rounds
// percentages to two decimals. The caller supplies a reported CNY amount,
// never one reconstructed from close times volume.
function flowMatchesClose(flow,q,day,amount){
 const last=flow.records.at(-1);
 if(!flow.matchesRequestedDate||flow.partial===true||flow.invalidCount||flow.fetchedCount!==flow.records.length||
    q.tradeDate!==day||last?.tradeDate!==day||last.close!==q.price||!(amount>0)||!Number.isFinite(amount)||
    !Number.isFinite(last.mainNetInflowPct)||Math.abs(last.mainNetInflowPct)>100||
    Math.abs(last.mainNetInflow/amount*100-last.mainNetInflowPct)>.00501)return false;
 const {consistentNetBuckets}=require('./fund-history-cache');
 return flow.records.every(r=>{
  const buckets={main:r.mainNetInflow,big:r.bigNetInflow,super:r.superNetInflow,mid:r.midNetInflow,small:r.smallNetInflow};
  return Object.values(buckets).every(Number.isFinite)&&consistentNetBuckets(buckets);
 });
}
module.exports={FLOW,SOURCES,dateOK,number,url,empty,flowParams,parseFlow,stockFlowUrl,flowMatchesClose};
