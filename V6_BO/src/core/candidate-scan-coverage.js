'use strict';
const {symbolExchange}=require('./research-calendar-source');
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const codeOK=value=>typeof value==='string'&&/^\d{6}$/.test(value);
function scanCoverage({universe,prescreened,scored}){
 const selected=new Set(prescreened.filter(codeOK)),evaluated=new Set(scored.map(s=>s?.code).filter(codeOK)),rows=new Map(),duplicates=new Set();
 let duplicateSourceRows=0;
 let invalidIdentifiers=0;
 for(const row of universe){
  if(!codeOK(row?.code)){invalidIdentifiers++;continue;}
  if(rows.has(row.code)){duplicates.add(row.code);duplicateSourceRows++;}else rows.set(row.code,row);
 }
 const groups=new Map();
 function add(dimension,name,row){
  const key=dimension+'|'+name;
  const group=groups.get(key)||{dimension,name,received:0,positivePrice:0,prescreened:0,scored:0,duplicates:0};
  group.received++;
  if(duplicates.has(row.code))group.duplicates++;
  else if(positive(row.price))group.positivePrice++;
  if(!duplicates.has(row.code)&&positive(row.price)&&selected.has(row.code))group.prescreened++;
  if(!duplicates.has(row.code)&&positive(row.price)&&selected.has(row.code)&&evaluated.has(row.code))group.scored++;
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
 const exclusions={'ambiguous-source-security':0,'price-unavailable':0,'not-prescreened':0,'not-scored':0};
 let completed=0;
 for(const row of rows.values()){
  if(duplicates.has(row.code))exclusions['ambiguous-source-security']++;
  else if(!positive(row.price))exclusions['price-unavailable']++;
  else if(!selected.has(row.code))exclusions['not-prescreened']++;
  else if(!evaluated.has(row.code))exclusions['not-scored']++;
  else completed++;
 }
 const funnel={providedRows:universe.length,uniqueReceived:rows.size,duplicateSourceRows,invalidIdentifiers,
  scored:completed,exclusions,rejectionCauseVerified:false,
  anomalies:{invalidPrescreenRows:prescreened.filter(code=>!codeOK(code)).length,
   prescreenedOutsideUniverse:[...selected].filter(code=>!rows.has(code)).length,
   invalidScoredRows:scored.filter(row=>!codeOK(row?.code)).length,
   duplicateScoredRows:scored.filter(row=>codeOK(row?.code)).length-evaluated.size,
   scoredOutsideUniverse:[...evaluated].filter(code=>!rows.has(code)).length,
   scoredWithoutPrescreen:[...evaluated].filter(code=>rows.has(code)&&!selected.has(code)).length},
  scope:'one-completed-scan-source-rows',
  note:'阶段未抵达与实际拒绝原因分开；无原始逐股规则回执时，不推定为风控过严或已错失机会。'};
 return {funnel,expectedListed:null,uniqueReceived:rows.size,invalidIdentifiers,duplicates:duplicates.size,positivePrices,
  lowerQuartile,groups:[...groups.values()],scope:'source-rows-only'};
}
module.exports={scanCoverage};
