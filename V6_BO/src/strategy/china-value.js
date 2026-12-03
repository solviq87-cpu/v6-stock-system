'use strict';
const {observedTime}=require('../core/research-calendar-source');
const {aShareIdentity}=require('./kline-bar-validation');
const own=(row,key)=>Object.prototype.hasOwnProperty.call(row,key);
const instant=value=>typeof value==='string'&&/\.\d{4,}/.test(value)?NaN:observedTime(value);
function sameIdentity(value,symbol){
  if(!(typeof value==='string'&&value.trim()===value&&value||Number.isSafeInteger(value)&&value>=0))return false;
  if(String(value)===String(symbol))return true;
  try{const a=aShareIdentity(String(value)),b=aShareIdentity(String(symbol));return !!a&&!!b&&a.code===b.code&&a.exchange===b.exchange;}catch{return false;}
}
function financialVisible(financials,symbol,close){
  const f=financials;
  if(!f||typeof f!=='object'||Array.isArray(f)||typeof f.publishedAt!=='string')return false;
  const published=instant(f.publishedAt);
  if(!Number.isFinite(published)||published>close)return false;
  for(const field of ['code','symbol'])if(own(f,field)&&!sameIdentity(f[field],symbol))return false;
  for(const field of ['knownAt','firstKnownAt','availableAt','receivedAt','recordedAt','retrievedAt','observedAt','sourceTimestamp']){
    if(!own(f,field))continue;
    const t=instant(f[field]);
    if(!Number.isFinite(t)||t<published||t>close)return false;
  }
  return true;
}
// Input is one eligible same-date universe. Cap coverage is required before trimming.
function chinaValue(rows, date) {
  const close=typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)?instant(date+'T15:00:00+08:00'):NaN;
  if (!Number.isFinite(close)||!Array.isArray(rows)||rows.length<10 || rows.some(r=>!r||!Number.isFinite(r.marketCap)||r.marketCap<=0)) return new Map();
  const cutoff=rows.map(r=>r.marketCap).sort((a,b)=>a-b)[Math.floor(rows.length*0.3)];
  const eligible=new Map();
  for(const row of rows){
    const f=row.financials;
    if(row.marketCap<cutoff || !Number.isFinite(f?.ttmProfit) || f.ttmProfit<=0)continue;
    if(!financialVisible(f,row.symbol,close))continue;
    const ratio=f.ttmProfit/row.marketCap;
    if(Number.isFinite(ratio)&&ratio>0)eligible.set(row.symbol,ratio);
  }
  return eligible;
}
module.exports={chinaValue};
