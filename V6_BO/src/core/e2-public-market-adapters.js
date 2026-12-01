'use strict';
// E2 offline projections of existing provider payloads. No network, new
// persistence, source certification, independently verified facts or dispatch.
const SAFE=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,verifiedLive:false,permissionVerified:false,independentPublisherVerified:false});
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const clock=n=>Number.isSafeInteger(n)&&n>=946684800000&&n<4102444800000;
const label=(x,max=128)=>typeof x==='string'&&x.trim()&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x)?x.trim():null;
const day=x=>{if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x)||!Number.isFinite(Date.parse(x)))return null;return new Date(Date.parse(x)).toISOString().slice(0,10)===x?x:null;};
const cnDay=at=>new Date(at+28800000).toISOString().slice(0,10);
const aShare=(code,exchange)=>typeof code==='string'&&(exchange==='SH'?/^(?:600|601|603|605|688|689)\d{3}$/:exchange==='SZ'?/^(?:000|001|002|003|300|301)\d{3}$/:/^(?:600|601|603|605|688|689|000|001|002|003|300|301)\d{3}$/).test(code);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const bad=x=>!record(x)||['simulated','synthetic','mock','fixture','testSample','retracted','revoked','withdrawn','invalidated','superseded','conflict','sourceConflict','canTrade','canNotify','canTrain','verifiedLive'].some(k=>x[k]===true);
function numeric(x,{min=-1e15,max=1e15,integer=false}={}){
 if(x==null||typeof x==='string'&&['','-','--','N/A'].includes(x.trim()))return null;
 if(typeof x!=='number'&&(typeof x!=='string'||!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(x.trim())))throw Error('invalid native number');
 const n=Number(x);if(!finite(n)||n<min||n>max||integer&&!Number.isSafeInteger(n))throw Error('invalid native number');
 return n;
}
function exactUnique(rows,key){
 const groups=new Map(),conflicts=new Set();
 for(const r of rows){const k=key(r);if(conflicts.has(k))continue;
  if(groups.has(k)&&JSON.stringify(groups.get(k))!==JSON.stringify(r)){groups.delete(k);conflicts.add(k);}
  else if(!groups.has(k))groups.set(k,r);
 }
 return {rows:[...groups.values()],conflictingKeys:[...conflicts].sort()};
}
function sinaObservation(at){
 if(!clock(at))throw Error('invalid collection clock');
 return {source:'sina',upstream:'sina',receivedAt:at,quoteAt:null,tradeDate:null,sourceTimeStatus:'unknown',...SAFE};
}
function projectSinaSectors(raw,receivedAt){
 if(!record(raw)||Object.keys(raw).length>2000)throw Error('invalid sector list');
 const base=sinaObservation(receivedAt),rows=[];let rejected=0;
 for(const [node,v] of Object.entries(raw)){
  try{if(!/^[a-zA-Z0-9_-]{1,64}$/.test(node)||typeof v!=='string'||v.length>4096)throw Error('invalid sector');
   const a=v.split(','),name=label(a[1]);if(!name)throw Error('invalid sector');
   rows.push({node,name,pct:numeric(a[5],{min:-100,max:1000}),...base});
  }catch{rejected++;}
 }
 return {rows,rejected,declaredRows:Object.keys(raw).length,complete:false,...SAFE};
}
function projectSinaStocks(raw,receivedAt){
 if(!Array.isArray(raw)||raw.length>1000)throw Error('invalid constituent list');
 const base=sinaObservation(receivedAt),rows=[];let rejected=0;
 for(const s of raw){
  try{if(bad(s)||!aShare(s.code)||!label(s.name))throw Error('invalid stock');
   const price=numeric(s.trade,{min:0});rows.push({code:s.code,name:label(s.name),price:price>0?price:null,
    pct:numeric(s.changepercent,{min:-100,max:1000}),turnover:numeric(s.turnoverratio,{min:0,max:10000}),...base});
  }catch{rejected++;}
 }
 const result=exactUnique(rows,x=>x.code);
 return {...result,rejected,declaredRows:raw.length,complete:false,...SAFE};
}
function disclosureContext(input,kind){
 if(bad(input)||!clock(input.receivedAt)||!clock(input.asOf)||input.receivedAt>input.asOf||
    !day(input.requestedDate)||input.requestedDate>=cnDay(input.receivedAt)||
    !Array.isArray(input.rows)||input.rows.length>10000)throw Error('invalid disclosure receipt or date');
 return {mode:kind,requestedDate:input.requestedDate,receivedAt:input.receivedAt,asOf:input.asOf,
  publishedAt:null,quoteAt:null,knownAt:input.receivedAt,rawReceiptVerified:false,coverageComplete:false,...SAFE};
}
// SSE SDK records carry the explicit credit trade date. SZSE workbook SDK
// strips the report date; a request date never becomes a proven source date.
function projectMarginDisclosure(input){
 const base=disclosureContext(input,'margin-disclosure-candidate');
 const ex=input.exchange,expected=ex==='SH'?'stock_margin_detail_sse':ex==='SZ'?'stock_margin_detail_szse':null;
 if(!expected||input.interface!==expected)throw Error('margin interface mismatch');
 const rows=[];let rejected=0;
 const amount=v=>numeric(v,{min:0}),qty=v=>numeric(v,{min:0,integer:true});
 for(const s of input.rows){
  try{
   if(bad(s))throw Error('bad row');
   const code=s[ex==='SH'?'标的证券代码':'证券代码'],name=label(s[ex==='SH'?'标的证券简称':'证券简称']);
   if(!aShare(code,ex)||!name)throw Error('not a supported A-share');
   const tradeDate=ex==='SH'?day(s['信用交易日期'])??day(typeof s['信用交易日期']==='string'?s['信用交易日期'].replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):null):null;
   if(ex==='SH'&&tradeDate!==input.requestedDate)throw Error('wrong original date');
   const row={code,name,exchange:ex,tradeDate,sourceDateStatus:tradeDate?'explicit-row-date':'request-date-only',
    financingBalance:amount(s['融资余额']),financingBuy:amount(s['融资买入额']),financingRepayment:ex==='SH'?amount(s['融资偿还额']):null,
    lendingBalanceQuantity:qty(s['融券余量']),lendingSellQuantity:qty(s['融券卖出量']),lendingRepaymentQuantity:ex==='SH'?qty(s['融券偿还量']):null,
    lendingBalanceAmount:ex==='SZ'?amount(s['融券余额']):null,combinedBalance:ex==='SZ'?amount(s['融资融券余额']):null,
    // SSE's public description specifies yuan and shares for stocks. SZSE
    // SDK's flattened workbook lacks native unit/header evidence here.
    amountUnit:ex==='SH'?'CNY':null,quantityUnit:ex==='SH'?'shares':null,unitBasis:ex==='SH'?'sse-public-schema-unverified-response':'unverified-workbook-unit',
    ...SAFE};
   if(['financingBalance','financingBuy','financingRepayment','lendingBalanceQuantity','lendingSellQuantity','lendingRepaymentQuantity','lendingBalanceAmount','combinedBalance'].every(k=>row[k]===null))throw Error('empty financial row');
   rows.push(row);
  }catch{rejected++;}
 }
 return {...base,sourceId:ex==='SH'?'akshare-margin-sse':'akshare-margin-szse',upstreamGroup:ex==='SH'?'sse':'szse',
  interface:expected,...exactUnique(rows,x=>x.code),declaredRows:input.rows.length,rejected};
}
// The Eastmoney SDK strips security/seat IDs, future outcome columns and units.
// No summation or trade identity inference from rows with equal visible fields.
function projectBlockTradeDisclosure(input){
 const base=disclosureContext(input,'block-trade-disclosure-candidate');
 if(input.interface!=='stock_dzjy_mrmx'||input.assetType!=='A股')throw Error('block trade interface mismatch');
 const rows=[];let rejected=0;
 for(const s of input.rows){
  try{if(bad(s)||!aShare(s['证券代码'])||day(s['交易日期'])!==input.requestedDate)throw Error('invalid block trade date/security');
   const price=numeric(s['成交价'],{min:0}),volume=numeric(s['成交量'],{min:0}),amount=numeric(s['成交额'],{min:0});
   if(!(price>0)||volume===0||amount===0)throw Error('invalid block trade');
   rows.push({code:s['证券代码'],name:label(s['证券简称']),tradeDate:s['交易日期'],price,volumeNative:volume,amountNative:amount,
    priceUnit:null,volumeUnit:null,amountUnit:null,buyerSeat:label(s['买方营业部'],256),sellerSeat:label(s['卖方营业部'],256),
    premiumPct:numeric(s['折溢率'],{min:-100,max:1000}),actualBeneficialOwner:null,uniqueTradeId:null,...SAFE});
  }catch{rejected++;}
 }
 return {...base,sourceId:'akshare-block-trade-eastmoney',upstreamGroup:'eastmoney',interface:input.interface,rows,
  declaredRows:input.rows.length,rejected,duplicateVisibleRows:rows.length-new Set(rows.map(x=>JSON.stringify(x))).size,aggregateAmount:null};
}
module.exports={projectSinaSectors,projectSinaStocks,projectMarginDisclosure,projectBlockTradeDisclosure};
