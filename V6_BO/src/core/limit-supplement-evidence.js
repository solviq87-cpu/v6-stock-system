'use strict';
const {sameQuotedPrice}=require('./kline-source-continuity');

// Price equality identifies a candidate only. An undated intraday snapshot is
// not evidence that the stock remained sealed at the requested session's close.
function eligibleSupplementRows(rows, requestedDay, now = Date.now()) {
  const day = String(requestedDay || '').replace(/-/g, '');
  if (!/^\d{8}$/.test(day) || !Number.isSafeInteger(now) || now <= 0) return [];
  const start = Date.parse(`${day.slice(0,4)}-${day.slice(4,6)}-${day.slice(6,8)}T00:00:00+08:00`);
  if (!Number.isFinite(start) || start > now ||
      new Date(start + 8 * 3600000).toISOString().slice(0,10).replace(/-/g,'') !== day) return [];
  const close = start + 15 * 3600000;
  return (Array.isArray(rows) ? rows : []).filter(row => {
    const at = row?.quoteAt, received = row?.receivedAt;
    if (!Number.isSafeInteger(at) || !Number.isSafeInteger(received) || at <= 0 ||
        at > received || received > now || at < start || at >= start + 86400000 ||
        typeof row.quoteSource !== 'string' || !row.quoteSource.trim()) return false;
    // After close, only a same-session closing observation can supplement it.
    // During the session, the existing 15-second original-time boundary applies.
    return now >= close ? at >= close : now - at <= 15000;
  });
}

// A sealed quote proves today only. Use the original streak algorithm on
// previous settled sessions, including one confirmed break and its baseline.
// The provisional last candle (including a stale intraday close) is irrelevant.
function supplementStreakEvidence(row,history,day,{previous,derive,now=Date.now()}){
  const gap=reason=>({limitUpCount:null,streak:null,streakEvidence:null,streakMissingReason:reason});
  const {aShareCalendarDate}=require('./a-share-calendar');
  const {dailyKlineMetadataValid,dailyKlineResearchEvidenceValid,dailyProviderRowsValid}=require('./kline-source-continuity');
  if(!row||row.src!=='derive'||row.sourceConflict||row.simulated||row.mock||row.fixture||
     row.suspended||row.halt||row.exRights||row.corporateAction||!eligibleSupplementRows([row],day,now).length||
     aShareCalendarDate(row.quoteAt)!==row.tradeDate||row.priceBasis!=='unadjusted'||
     !Number.isFinite(row.preClose)||row.preClose<=0)return gap('unverifiedQuote');
  if(!history?.rows?.length)return gap('missingHistory');
  if(!['em','tx','ths'].includes(history.src)||history.adjust!=='qfq'||history.frequency!=='1d'||
     history.rows.at(-1).date>row.tradeDate||!Number.isSafeInteger(history.receivedAt)||
     history.receivedAt<=0||history.receivedAt>now||aShareCalendarDate(history.receivedAt)>row.tradeDate)return gap('historyBasis');
  const past=history.rows.at(-1).date===row.tradeDate?history.rows.slice(0,-1):history.rows;
  const last=past.at(-1);
  if(!last||last.date!==previous(row.tradeDate))return gap('wrongSession');
  if(!sameQuotedPrice(last.close,row.preClose))return gap('previousCloseMismatch');
  const n=derive(past,row.code,row.name,day);
  if(!Number.isSafeInteger(n)||n<1||past.length<n+1)return gap('shortHistory');
  const rows=past.slice(-n-1);
  if(!dailyKlineMetadataValid(history,{expectedBasis:'qfq',rows})||!dailyProviderRowsValid(rows,now)||
     !dailyKlineResearchEvidenceValid(history,{rows,observedAt:history.receivedAt,now})||
     [history,...rows].some(r=>r.code!=null&&r.code!==row.code||r.symbol!=null&&r.symbol!==row.code||
       r.mock||r.simulated||r.synthetic||r.fixture||r.sourceConflict||r.retracted||r.invalidated||
       r.halt||r.suspended||r.exRights||r.corporateAction))return gap('unverifiedHistory');
  for(let i=rows.length-1;i>0;i--){
    if(rows[i-1].date!==previous(rows[i].date))return gap('sessionGap');
    if(!Number.isFinite(rows[i].pct)||!(rows[i].volume>0&&rows[i-1].volume>0))return gap('missingDailyInput');
  }
  return {limitUpCount:n,streak:n,streakMissingReason:null,
    streakEvidence:{source:history.src,receivedAt:history.receivedAt,through:last.date,
      breakDay:rows[1].date,quoteAt:row.quoteAt,quoteSource:row.quoteSource}};
}
module.exports = {eligibleSupplementRows,supplementStreakEvidence};
