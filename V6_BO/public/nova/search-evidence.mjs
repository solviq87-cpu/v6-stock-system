import {projectCardPrices} from './market-evidence.js';
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';

const rowKeys=new Set(['code','name','price','pct','currentQuote','closeDay','closeSnapshotId','historicalOnly','canTrade','canNotify']);
const statuses=new Set(['recent-unverified','stale','future','unknown']);
const reasons=new Set([null,'missing-received-time','stale-original-time','different-trade-date',
 'invalid-price','missing-source','missing-original-time','future-original-time','invalid-reception-time',
 'declared-delayed-quote','observation-only-source','conflicting-quote-evidence']);
const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
 Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const futureAtRead=Symbol('futureAtRead');
function sessionField(value,depth=0){
 if(!value||typeof value!=='object')return false;
 return depth>16||Object.entries(value).some(([k,v])=>
  /^(?:role|session|sessionrole|authenticated|authorized|identitychanged|sessionchanged|sessionexpired|userrole|owneronly|deviceid|accountid)$/.test(k.toLowerCase().replace(/[-_]/g,''))||
  sessionField(v,depth+1));
}
const invalid=()=>{throw Error('股票查询结果不可用，请重新搜索');};

// Only /api/search may separate a selectable identity from the server's
// non-actionable observation. Check all remaining fields, including nested
// failures, against the normal veto rules. Never mutate the original receipt.
export function projectSearchResults(data,keyword,{legacy=false,now=Date.now()}={}){
 const query=typeof keyword==='string'?keyword.trim().toLowerCase():'';
 if(!query||/[\x00-\x1f\x7f]/.test(keyword)||!Array.isArray(data?.items)||data.items.length>15||
    Object.keys(data).some(k=>k!=='ok'&&k!=='items'))invalid();
 // Old name/code-only replies did not carry ok. They may never supply a quote or a close binding.
 const namesOnly=legacy&&!Object.hasOwn(data,'ok')&&data.items.every(r=>r&&
  !Object.hasOwn(r,'currentQuote')&&!Object.hasOwn(r,'closeSnapshotId'));
 if(data.ok!==true&&!namesOnly)invalid();
 const seen=new Set();
 const checked=data.items.map(row=>{
  if(typeof row?.code!=='string'||!/^\d{6}$/.test(row.code)||seen.has(row.code)||
     typeof row.name!=='string'||(!row.code.includes(query)&&!row.name.toLowerCase().includes(query))||
     Object.keys(row).some(k=>!rowKeys.has(k)))invalid();
  seen.add(row.code);
  if(['closeDay','closeSnapshotId','historicalOnly','canTrade','canNotify'].some(k=>Object.hasOwn(row,k))&&
     (!validDay(row.closeDay)||typeof row.closeSnapshotId!=='string'||!(/^[a-f0-9]{24}$/).test(row.closeSnapshotId)||
      row.historicalOnly!==true||row.canTrade!==false||row.canNotify!==false))invalid();
  const q=row.currentQuote;
  if(q==null)return row;
  const {quoteStatus,freshness,...rest}=q;
  if(q.code!==row.code||q.canTrade!==false||q.canNotify!==false||q.verifiedLive!==false||
     !statuses.has(quoteStatus)||freshness!==quoteStatus||!reasons.has(q.missingReason)||
     sessionField(q))invalid();
  return {...row,currentQuote:rest};
 });
 if(payloadRejection({ok:true,items:checked})||simulatedMarker(data))invalid();
 const items=data.items.map(row=>{
  if(namesOnly)return {code:row.code,name:row.name};
  const q=row.currentQuote;
  // Waiting for another row to expire must not promote a future receipt.
  return q&&[q.quoteAt,q.receivedAt,q.measuredAt].some(t=>Number.isFinite(t)&&t>now)
   ?{...row,[futureAtRead]:true}:row;
 });
 return {ok:true,items};
}

// A close review or a top-level price is never a substitute for a current observation.
export function searchObservation(row,now=Date.now()){
 const q=row?.currentQuote,unavailable=reason=>({current:null,reason});
 if(row?.historicalOnly===true)return unavailable('历史收盘记录');
 if(!q)return unavailable('缺少报价时点');
 if(q.priorObservation!==undefined&&(q.priorObservation!==true||q.focus!==true||q.incremental!==false||
    q.quoteUse!=='display-only'||!Number.isSafeInteger(q.validUntil)||q.validUntil>q.quoteAt+15000))
   return unavailable('上轮报价口径待核');
 if(q.code!==row.code||q.canTrade!==false||q.canNotify!==false||q.verifiedLive!==false||
    q.source!==q.quoteSource||q.price!==row.price||q.pct!==row.pct||q.freshness!==q.quoteStatus)return unavailable('报价口径待核');
 if(q.quoteStatus==='stale'||(Number.isSafeInteger(q.quoteAt)&&now-q.quoteAt>15000))
  return unavailable('报价已过期');
 const pageQuote=q.mode==='public-live-unverified'&&q.quoteUse==='display-only'&&
    ['tencent','eastmoney'].includes(q.source)&&/^[a-f0-9]{64}$/.test(q.quoteRecordId)&&
    Number.isSafeInteger(q.publishedAt)&&q.receivedAt<=q.publishedAt&&q.publishedAt<=q.measuredAt&&
    Number.isSafeInteger(q.validUntil)&&q.validUntil<=q.quoteAt+15000;
 if(q.priceBasis!=='unadjusted'||q.mode!=='public-unverified'&&!pageQuote||
    q.quoteProvider!=null&&q.quoteProvider!==q.quoteSource)return unavailable('报价口径待核');
 if(row[futureAtRead]||q.missingReason!==null||!Number.isSafeInteger(q.measuredAt)||q.measuredAt>now||
    q.measuredAt<q.receivedAt||q.quoteAgeMs!==q.measuredAt-q.quoteAt||
    q.quoteAgeMs<0||q.quoteAgeMs>15000)return unavailable('报价时点待核');
 const {current,reason}=projectCardPrices(row,q,now);
 return {current,reason};
}
