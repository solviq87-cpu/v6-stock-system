'use strict';
/** Keep partial/missing OHLCV out of research. Number(null), Number(' ') and
 * Number(false) are zero, which would otherwise manufacture valid volume. */
const numericInput = value =>
 (typeof value === 'number' && Number.isFinite(value)) ||
 (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)));
const completeOHLCV = row => !!row && typeof row === 'object' && !Array.isArray(row) &&
 ['open','high','low','close'].every(key=>numericInput(row[key])) &&
 numericInput(row.volume ?? row.vol) &&
 (row.volume==null||row.vol==null||numericInput(row.volume)&&numericInput(row.vol)&&Number(row.volume)===Number(row.vol));
const aliases=Object.freeze({BJ:'BSE',BSE:'BSE',SH:'SSE',SSE:'SSE',SZ:'SZSE',SZSE:'SZSE'});
function aShareIdentity(symbol){
 if(symbol===undefined||symbol===null||symbol==='')return null;
 if(typeof symbol!=='string')throw Error('股票代码无效');
 const s=symbol.trim().toUpperCase();
 const infer=code=>/^(4|8|92)/.test(code)?'BSE':/^[569]/.test(code)?'SSE':/^[023]/.test(code)?'SZSE':null;
 const prefix=/^(BJ|BSE|SH|SSE|SZ|SZSE)[.:-]?(\d{6})$/.exec(s),
  suffix=/^(\d{6})[.:-](BJ|BSE|SH|SSE|SZ|SZSE)$/.exec(s);
 if(prefix||suffix){
  const code=prefix?prefix[2]:suffix[1],declared=aliases[prefix?prefix[1]:suffix[2]],actual=infer(code);
  if(actual&&actual!==declared)throw Error('股票代码与声明交易所冲突');
  return {code,exchange:declared};
 }
 if(/^\d{6}$/.test(s)&&infer(s))return {code:s,exchange:infer(s)};
 throw Error('股票所属交易所未知');
}
// A main-board designation alone does not identify an exchange. Numeric market
// codes are vendor-specific; Eastmoney has one shared id for SZSE and BSE.
function marketMatches(value,exchange,{boardAllowed,provider}){
 const key=typeof value==='string'?value.trim().toUpperCase():value;
 if(boardAllowed){
  if(key==='CN')return true;
  if(key==='MAIN')return exchange==='SSE'||exchange==='SZSE';
  if(key==='STAR')return exchange==='SSE';
  if(key==='CHINEXT')return exchange==='SZSE';
  if(provider==='eastmoney'){
   if(key===1||key==='1')return exchange==='SSE';
   if(key===0||key==='0')return exchange==='SZSE'||exchange==='BSE';
  }
 }
 return typeof key==='string'&&Object.hasOwn(aliases,key)&&aliases[key]===exchange;
}
const declared=row=>row&&(row.symbol!=null||row.code!=null||row.market!=null||row.exchange!=null);
function barOwnersMatch(stock,bars){
 if(!stock||typeof stock!=='object'||Array.isArray(stock)||!Array.isArray(bars))return false;
 // A missing slot or malformed row is not an untagged legacy bar.
 for(let i=0;i<bars.length;i++)if(!Object.hasOwn(bars,i)||!bars[i]||typeof bars[i]!=='object'||Array.isArray(bars[i]))return false;
 const tagged=bars.some(declared);
 if(!tagged&&!declared(stock.feed)&&!declared(stock))return true;
 try{
  const owner=aShareIdentity(stock.code??stock.symbol);
  if(!owner)return false;
  const matches=row=>{
   if(!declared(row))return true;
   for(const field of ['code','symbol']){
    if(row[field]==null)continue;
    const id=aShareIdentity(row[field]);
    if(!id||id.code!==owner.code||id.exchange!==owner.exchange)return false;
   }
   return (row.exchange==null||marketMatches(row.exchange,owner.exchange,{boardAllowed:false}))&&
    (row.market==null||marketMatches(row.market,owner.exchange,{boardAllowed:true,provider:stock.feed?.source}));
  };
  return matches(stock)&&matches(stock.feed)&&(!tagged||bars.every(matches));
 }catch{return false;}
}
module.exports = {completeOHLCV,aShareIdentity,barOwnersMatch};
