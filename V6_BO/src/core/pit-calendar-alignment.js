'use strict';
/**
 * Explicit point-in-time calendar alignment layer (DTL original 04.a/04.b).
 *
 * Why this exists: the BaoStock EOD research bridge historically enforced
 * equal-length, position-by-position alignment implicitly
 * (`rows.length===tradeDates.length` and `row.date===tradeDates[i]`) and
 * threw one generic error. A reviewer could not tell apart: bundle over the
 * 500-stock cap, a short/long row series, a hole in the middle, a shifted
 * series, a duplicate identity, or a broken calendar itself. This layer
 * makes that contract explicit, bounded and machine-readable, WITHOUT
 * changing any gate:
 *
 *  - the 500-stock bundle cap is preserved exactly (never widened here;
 *    raising it is a C/DAT ruling, see docs/validation/.../PIT_CALENDAR_ALIGN_20261213.md);
 *  - calendar length bounds (32..10000) are preserved exactly;
 *  - alignment semantics are identical: every stock must carry exactly one
 *    row per declared trade date, in calendar order. No forward-fill, no
 *    hole tolerance, no "close enough" length. A suspended day must still
 *    be present as an explicit row (tradestatus semantics stay upstream);
 *  - alignment is NOT full-market certification: it proves rows line up
 *    with the *declared* calendar only. Historical roster completeness
 *    (new listings, delistings, special status on each past date),
 *    licensing and first-known timestamps remain DAT/C evidence.
 *
 * Pure and deterministic: no I/O, no clock, no input mutation. Re-running
 * on the same bundle yields a byte-identical report and fingerprint, so
 * repeat execution is detectable instead of silently re-counted.
 * Diagnostics are bounded (sample caps below) so a pathological bundle
 * cannot produce an unbounded report. Cost is one O(stocks x dates) pass
 * plus O(dates) calendar set; no per-row linear calendar scan.
 */
const {createHash}=require('node:crypto');

const MAX_STOCKS_PER_BUNDLE=500;      // existing bridge cap, unchanged
const MIN_CALENDAR_DATES=32;          // existing bridge bound, unchanged
const MAX_CALENDAR_DATES=10000;       // existing bridge bound, unchanged
const MAX_MISMATCH_SAMPLES_PER_STOCK=5;
const MAX_MISMATCH_SAMPLES_TOTAL=20;

const isDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&
 Number.isFinite(Date.parse(x+'T00:00:00Z'))&&
 new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;

/**
 * Validate the declared trade calendar itself.
 * Returns {ok, issues:[{kind,index?,date?,previousDate?}], dateSet}.
 * Kinds: not-array | too-short | too-long | invalid-date | duplicate-date |
 *        out-of-order. Length bounds are checked but scanning continues so
 * a reviewer sees every calendar defect in one report (bounded samples).
 */
function assessTradeCalendar(tradeDates,{
 minDates=MIN_CALENDAR_DATES,maxDates=MAX_CALENDAR_DATES}={}){
 const issues=[];
 if(!Array.isArray(tradeDates)){
  return {ok:false,issues:[{kind:'not-array'}],dateSet:new Set(),length:0};
 }
 if(tradeDates.length<minDates)
  issues.push({kind:'too-short',length:tradeDates.length,minDates});
 if(tradeDates.length>maxDates)
  issues.push({kind:'too-long',length:tradeDates.length,maxDates});
 const dateSet=new Set();
 let sampled=0;
 // Bounded scan: an over-long calendar is already rejected by length;
 // scanning (and hashing) all of it would be a resource regression versus
 // the bridge's original early length gate.
 const scanLength=Math.min(tradeDates.length,maxDates+1);
 for(let i=0;i<scanLength;i++){
  const d=tradeDates[i];
  let issue=null;
  if(!isDate(d))issue={kind:'invalid-date',index:i,date:String(d)};
  else if(dateSet.has(d))issue={kind:'duplicate-date',index:i,date:d};
  else if(i>0&&isDate(tradeDates[i-1])&&d<tradeDates[i-1])
   issue={kind:'out-of-order',index:i,date:d,previousDate:tradeDates[i-1]};
  if(isDate(d))dateSet.add(d);
  if(issue&&sampled<MAX_MISMATCH_SAMPLES_TOTAL){issues.push(issue);sampled++;}
 }
 return {ok:issues.length===0,issues,dateSet,length:tradeDates.length,
  scanTruncated:tradeDates.length>scanLength};
}

/**
 * Assess equal-length alignment of per-stock row dates against the calendar.
 * Input stocks: [{code, rowDates:[...]}] (dates only; price/field gates stay
 * with the bridge). Report kinds per stock: aligned | length-mismatch |
 * date-mismatch | duplicate-row-date | invalid-row-date | duplicate-code |
 * invalid-code. `missingCount`/`extraCount` are positional: rows shorter
 * than the calendar are missing the tail dates, longer carry extra dates;
 * a same-length hole+shift surfaces as date-mismatch at the first hole.
 */
function assessCalendarAlignment({tradeDates,stocks,stockCount,
 maxStocks=MAX_STOCKS_PER_BUNDLE,minDates,maxDates}={}){
 const calendar=assessTradeCalendar(tradeDates,{minDates,maxDates});
 const report={
  schemaVersion:1,
  kind:'pit-calendar-alignment',
  status:'misaligned',
  certifiesFullMarket:false,
  calendarLength:calendar.length,
  calendarIssues:calendar.issues,
  maxStocksPerBundle:maxStocks,
  stockCount:Number.isSafeInteger(stockCount)&&stockCount>=0?stockCount:
   Array.isArray(stocks)?stocks.length:0,
  overStockCap:false,
  alignedStockCount:0,
  misalignedStockCount:0,
  totalRows:0,
  expectedRows:0,
  stocks:[],
  fingerprint:null,
 };
 if(!Array.isArray(stocks)){
  report.calendarIssues=[...calendar.issues,{kind:'stocks-not-array'}];
  report.fingerprint=fingerprint(report,tradeDates);
  return freezeReport(report);
 }
 report.overStockCap=report.stockCount>maxStocks;
 report.expectedRows=calendar.length*report.stockCount;
 if(report.overStockCap){
  // Fail closed WITHOUT scanning rows: the original bridge rejected
  // >500 before touching any row; mapping/scanning an unbounded bundle
  // first would regress CPU/memory on exactly the pathological input.
  report.scanTruncated=true;
  report.misalignedStockCount=report.stockCount;
  report.fingerprint=fingerprint(report,tradeDates);
  return freezeReport(report);
 }
 const seenCodes=new Set();
 let samplesLeft=MAX_MISMATCH_SAMPLES_TOTAL;
 for(const item of stocks){
  const code=item?.code,rowDates=item?.rowDates;
  const entry={code:typeof code==='string'?code:String(code),
   rowCount:Array.isArray(rowDates)?rowDates.length:0,
   equalLength:false,status:'aligned',missingCount:0,extraCount:0,
   firstMismatchIndex:null,mismatches:[]};
  const fail=(kind,detail={})=>{
   if(entry.status==='aligned')entry.status=kind;
   if(samplesLeft>0&&entry.mismatches.length<MAX_MISMATCH_SAMPLES_PER_STOCK){
    entry.mismatches.push({kind,...detail});samplesLeft--;
   }
  };
  if(typeof code!=='string'||!/^(?:sh|sz)\.\d{6}$/.test(code))
   fail('invalid-code');
  else if(seenCodes.has(code))fail('duplicate-code');
  else seenCodes.add(code);
  if(!Array.isArray(rowDates)){
   fail('rows-not-array');
  }else{
   report.totalRows+=rowDates.length;
   entry.equalLength=rowDates.length===calendar.length;
   entry.missingCount=Math.max(0,calendar.length-rowDates.length);
   entry.extraCount=Math.max(0,rowDates.length-calendar.length);
   if(!entry.equalLength)
    fail('length-mismatch',{rowCount:rowDates.length,
     calendarLength:calendar.length,
     missingCount:entry.missingCount,extraCount:entry.extraCount});
   const seenDates=new Set();
   const n=Math.min(rowDates.length,calendar.length);
   for(let i=0;i<n;i++){
    const d=rowDates[i];
    // Fast path: positional equality with an already-validated calendar
    // date proves validity; full date parsing only on the defect path.
    if(d===tradeDates[i]&&calendar.ok){seenDates.add(d);continue;}
    if(!isDate(d)){
     if(entry.firstMismatchIndex===null)entry.firstMismatchIndex=i;
     fail('invalid-row-date',{index:i,date:String(d),
      expectedDate:tradeDates[i]});
    }else if(seenDates.has(d)){
     if(entry.firstMismatchIndex===null)entry.firstMismatchIndex=i;
     fail('duplicate-row-date',{index:i,date:d,expectedDate:tradeDates[i]});
    }else if(d!==tradeDates[i]){
     if(entry.firstMismatchIndex===null)entry.firstMismatchIndex=i;
     fail('date-mismatch',{index:i,date:d,expectedDate:tradeDates[i],
      inCalendar:calendar.dateSet.has(d)});
    }
    if(isDate(d))seenDates.add(d);
   }
   // Extra tail rows: identity-checked within a bounded sample; the
   // length-mismatch already fails the stock, so scanning an unbounded
   // tail adds cost without changing the verdict.
   const tailEnd=Math.min(rowDates.length,n+MAX_MISMATCH_SAMPLES_PER_STOCK);
   if(rowDates.length>tailEnd)report.scanTruncated=true;
   for(let i=n;i<tailEnd;i++){
    const d=rowDates[i];
    if(!isDate(d))fail('invalid-row-date',{index:i,date:String(d)});
    else if(seenDates.has(d))fail('duplicate-row-date',{index:i,date:d});
    if(isDate(d))seenDates.add(d);
   }
  }
  if(entry.status==='aligned')report.alignedStockCount++;
  else report.misalignedStockCount++;
  report.stocks.push(entry);
 }
 report.status=(calendar.ok&&!report.overStockCap&&
  report.misalignedStockCount===0&&report.stockCount>0)
  ?'aligned':'misaligned';
 report.fingerprint=fingerprint(report,tradeDates);
 return freezeReport(report);
}

function fingerprint(report,tradeDates){
 const h=createHash('sha256');
 h.update('pit-calendar-alignment/v1\n');
 h.update(Array.isArray(tradeDates)?
   tradeDates.slice(0,MAX_CALENDAR_DATES+1).join(',')+
   `|calLen=${tradeDates.length}`:'<no-calendar>');
 h.update('\n');
 for(const s of report.stocks)
  h.update(`${s.code}|${s.rowCount}|${s.status}|${s.firstMismatchIndex}\n`);
 h.update(`cap=${report.maxStocksPerBundle}|n=${report.stockCount}`+
  `|over=${report.overStockCap}|status=${report.status}`);
 return h.digest('hex');
}

function freezeReport(report){
 for(const s of report.stocks){
  for(const m of s.mismatches)Object.freeze(m);
  Object.freeze(s.mismatches);Object.freeze(s);
 }
 Object.freeze(report.stocks);Object.freeze(report.calendarIssues);
 return Object.freeze(report);
}

/**
 * Fail-closed gate used by the bridge. Throws with the first concrete
 * reason (cap vs calendar vs per-stock) so operators and DAT/C reviewers
 * can route the defect instead of guessing. Returns the aligned report.
 */
function assertCalendarAlignment(input){
 const report=assessCalendarAlignment(input);
 if(report.status==='aligned')return report;
 if(report.overStockCap)
  throw Error(`PIT日历对齐拒绝：单包股票数${report.stockCount}超过`+
   `现有上限${report.maxStocksPerBundle}（放宽须C/DAT裁定，不得无界扫描）`);
 if(report.calendarIssues.length)
  throw Error('PIT日历对齐拒绝：交易日历无效 '+
   JSON.stringify(report.calendarIssues[0]));
 const bad=report.stocks.find(s=>s.status!=='aligned');
 throw Error(`PIT日历对齐拒绝：${bad?bad.code:'无股票'} `+
  `${bad?bad.status:'empty'} rowCount=${bad?bad.rowCount:0} `+
  `calendarLength=${report.calendarLength}`+
  (bad&&bad.firstMismatchIndex!==null
   ?` firstMismatchIndex=${bad.firstMismatchIndex}`:''));
}

module.exports={assessTradeCalendar,assessCalendarAlignment,
 assertCalendarAlignment,MAX_STOCKS_PER_BUNDLE,MIN_CALENDAR_DATES,
 MAX_CALENDAR_DATES,MAX_MISMATCH_SAMPLES_PER_STOCK,
 MAX_MISMATCH_SAMPLES_TOTAL};
