'use strict';
const {symbolExchange}=require('./research-calendar-source');
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const codeOK=value=>typeof value==='string'&&/^\d{6}$/.test(value);
function scanCoverage({universe,prescreened,scored},stages){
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
  const stage=duplicates.has(row.code)?'ambiguous-source-security':
   !positive(row.price)?'price-unavailable':!selected.has(row.code)?'not-prescreened':
   !evaluated.has(row.code)?'not-scored':'scored';
  if(stage==='scored')completed++;
  else exclusions[stage]++;
  stages?.set(row.code,stage);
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
function prescreenCandidates(universe,{isJunkName,listedDaysAgo,capTooSmall}){
  const seen=new Set(),ambiguous=new Set();
  for(const row of universe){
    if(!codeOK(row?.code))continue;
    if(seen.has(row.code))ambiguous.add(row.code);
    seen.add(row.code);
  }
  const all=universe.filter(s=>codeOK(s?.code)&&!ambiguous.has(s.code)&&typeof s.name==='string'&&s.name.trim()&&
    !s.sourceConflict&&!s.quoteSourceConflict&&!s.synthetic&&!s.simulated&&
    !isJunkName(s.name) && !s.name.includes('N') && !s.name.includes('C ') &&
    (!s.listedDate || listedDaysAgo(s.listedDate) == null || listedDaysAgo(s.listedDate) >= 30) && positive(s.price) && // 上市满30日；备用源无上市日期时放行
    !s.code.startsWith('30') && !s.code.startsWith('68') && !capTooSmall(s)  // 用户要求：剔除创业板/科创板仅主板 + lj 全模块<40亿不选
  );
  // 预筛：换手/涨幅/主力流入/超跌 取并集，控制K线请求数（byDown 专供"筹码峰<11%""低位启动"这类底部条件候选）
  const byTurnover = all.filter(s=>Number.isFinite(s.turnover)&&s.turnover>=0).sort((a, b) => b.turnover - a.turnover).slice(0, 300);
  const byInflow = all.filter(s=>Number.isFinite(s.mainInflow)).sort((a, b) => b.mainInflow - a.mainInflow).slice(0, 200);
  const byPct = all.filter(s => Number.isFinite(s.pct) && s.pct > 0 && s.pct <= 9.5).sort((a, b) => b.pct - a.pct).slice(0, 150);
  const byDown = all.filter(s => Number.isFinite(s.pct) && s.pct < 0).sort((a, b) => a.pct - b.pct).slice(0, 220); // 跌幅榜：超跌/低位筹码密集
  const set = new Map();
  for (const s of [...byTurnover, ...byInflow, ...byPct, ...byDown]) set.set(s.code, s);
  return {all,set};
}
function twoDayTurnover(stock,bars,day){
 if(!Array.isArray(bars)||bars.length<5||bars.at(-1)?.date!==day)return null;
 const dated=String(stock.tradeDate??'').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
 const stamp=stock.vendorQuoteAt??stock.quoteAt;
 if(stamp!=null&&(!Number.isSafeInteger(stamp)||stamp<=0||stamp>Date.now()||
    new Date(stamp+28800000).toISOString().slice(0,10)!==day))return null;
 if(dated?dated!==day:stamp==null)return null;
 if(!Number.isFinite(stock.turnover)||stock.turnover<0)return null;
 const previous=bars.at(-2)?.turnover;
 if(!Number.isFinite(previous)||previous<0)return null;
 for(let i=0;i<bars.length;i++){
  const date=bars[i]?.date;
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||i&&date<=bars[i-1].date)return null;
 }
 return (stock.turnover+previous)/2;
}
module.exports={scanCoverage,prescreenCandidates,twoDayTurnover};
