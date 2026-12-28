'use strict';
const {aShareCalendarDate} = require('./a-share-calendar');
const {normalizeDay} = require('./limit-reason-evidence');

// Walk backwards from the authoritative realized balance. This also works when
// the opening balance predates the retained fills or several sells share a date.
function paperRealizedSeries(account, now = Date.now()) {
  if (!Number.isFinite(account?.realized)) return [];
  const byDay = new Map(), today = aShareCalendarDate(now);
  for (const t of account.trades || []) {
    if (!['买入','卖出'].includes(t.side)) continue;
    if(t.t!=null && (!Number.isSafeInteger(t.t) || t.t <= 0 || t.t > now))return [];
    const day=t.t==null?normalizeDay(t.tradeDate):aShareCalendarDate(t.t);
    if(!day||day>today||t.tradeDate&&normalizeDay(t.tradeDate)!==day)return [];
    if(t.side==='卖出'&&!Number.isFinite(t.pnl))return [];
    byDay.set(day,(byDay.get(day)||0)+(t.side==='卖出'?Math.round(t.pnl*100):0));
  }
  // The balance includes settled corporate cash. Remove it on its own
  // effective date during the backward walk, never on an unrelated fill.
  const events=account[Symbol.for('fayo.paper.settlements')];
  if(events!==undefined){
    const {settlementTotals}=require('./corporate-settlements');
    if(!Array.isArray(events)||!settlementTotals(events))return [];
    for(const e of events){
      const day=normalizeDay(e.effectiveDate);
      if(!day||day!==e.effectiveDate||day>today||!Number.isFinite(Date.parse(e.publishedAt))||
         Date.parse(e.publishedAt)>now||aShareCalendarDate(Date.parse(e.publishedAt))>day)return [];
      if(e.realizedPnl!==0)byDay.set(day,(byDay.get(day)||0)+Math.round(e.realizedPnl*100));
    }
  }
  let cents = Math.round(account.realized*100);
  return [...byDay.keys()].sort().reverse().slice(0,250).map(day=>{
    const value=cents/100;cents-=byDay.get(day);return {day,value};
  }).reverse();
}
module.exports={paperRealizedSeries};
