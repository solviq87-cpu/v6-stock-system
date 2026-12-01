'use strict';
const {symbolExchange}=require('./research-calendar-source');
const positive=v=>Number.isFinite(v)&&v>0;
function scanCoverage({universe,prescreened,scored}){
 const selected=new Set(prescreened),evaluated=new Set(scored.map(s=>s.code)),rows=new Map(),duplicates=new Set();
 let invalidIdentifiers=0;
 for(const row of universe){
  if(!/^\d{6}$/.test(row?.code||'')){invalidIdentifiers++;continue;}
  if(rows.has(row.code))duplicates.add(row.code);else rows.set(row.code,row);
 }
 const groups=new Map();
 function add(dimension,name,row){
  const key=dimension+'|'+name;
  const group=groups.get(key)||{dimension,name,received:0,positivePrice:0,prescreened:0,scored:0,duplicates:0};
  group.received++;
  if(duplicates.has(row.code))group.duplicates++;
  else if(positive(row.price))group.positivePrice++;
  if(selected.has(row.code))group.prescreened++;
  if(evaluated.has(row.code))group.scored++;
  groups.set(key,group);
 }
 const knownAmounts=[...rows.values()].filter(row=>!duplicates.has(row.code)&&positive(row.amount)).map(row=>row.amount).sort((a,b)=>a-b);
 const lowerQuartile=knownAmounts.length>=4?knownAmounts[Math.floor((knownAmounts.length-1)/4)]:null;
 for(const row of rows.values()){
  let exchange;try{exchange=symbolExchange(row.code);}catch{exchange='未知';}
  add('exchange',exchange,row);
  add('sector',typeof row.sector==='string'&&row.sector.trim()?row.sector.slice(0,48):'未知',row);
  add('volume',row.volume===0?'零成交量':positive(row.volume)?'有成交量':'未知',row);
  const amountGroup=row.amount===0?'零成交额':lowerQuartile!==null&&positive(row.amount)?row.amount<=lowerQuartile?'当批成交额低四分位':'当批其余成交额':'未知';
  add('liquidity',amountGroup,row);
  add('suspension',row.suspended===true?'明确停牌':row.suspended===false?'明确非停牌':'未知',row);
  add('listingDate',row.listedDate?'有上市日期':'无上市日期',row);
 }
 const positivePrices=[...rows.values()].filter(row=>!duplicates.has(row.code)&&positive(row.price)).length;
 return {expectedListed:null,uniqueReceived:rows.size,invalidIdentifiers,duplicates:duplicates.size,positivePrices,
  lowerQuartile,groups:[...groups.values()],scope:'source-rows-only'};
}
module.exports={scanCoverage};
