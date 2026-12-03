'use strict';
const {modelEvidenceClock}=require('./model-evidence-clock');
const {researchInstant}=require('../core/observed-market-timing');
// Input is one eligible same-date universe. Cap coverage is required before trimming.
function chinaValue(rows, date) {
  if (rows.length<10 || rows.some(r=>!Number.isFinite(r.marketCap)||r.marketCap<=0)) return new Map();
  const cutoff=rows.map(r=>r.marketCap).sort((a,b)=>a-b)[Math.floor(rows.length*0.3)];
  const eligible=new Map();
  for(const row of rows){
    const f=row.financials;
    if(row.marketCap<cutoff || !Number.isFinite(f?.ttmProfit) || f.ttmProfit<=0)continue;
    if(typeof f.publishedAt!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/.test(f.publishedAt))continue;
    const published=researchInstant(f.publishedAt),close=Date.parse(date+'T15:00:00+08:00');
    // Historical publication-only rows retain their declared cutoff. Once a
    // local clock is present, the actual receipt of this version also applies.
    if(published!==null&&Number.isFinite(close)&&modelEvidenceClock(f,published,published)<=close)
      eligible.set(row.symbol,f.ttmProfit/row.marketCap);
  }
  return eligible;
}
module.exports={chinaValue};
