'use strict';
const fs=require('node:fs');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {assertMarketSnapshotRecoverable}=require('./market-snapshot-commit');
const {snapshotVersionOf}=require('./market-snapshot-runtime');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');

function generation(file,io){
  const st=io.lstatSync(file);
  if(!st.isFile())throw Error('MARKET_SNAPSHOT_INVALID');
  return [st.dev,st.ino,st.size,st.ctimeMs,st.mtimeMs].join(':');
}

// A duplicate in the same closing batch must not let an older or less
// precise record overwrite the selected reference. Do not merge fields.
function chooseDuplicate(a,b,day){
  if(Number(a.price)!==Number(b.price))return null;
  const newer=(b.quoteAt??0)>(a.quoteAt??0)?b:a;
  if(a.volume==null||b.volume==null)return newer;
  const record=r=>({source:r.quoteSource,upstream:r.upstream,value:r.volume,
    unit:r.volumeUnit,sharesPerLot:r.sharesPerLot,suspended:r.suspended});
  const check=require('../core/volume-consistency').dailyVolume(a.code,day,record(a),record(b));
  if(!check.accepted)return null;
  if(a.quoteAt===b.quoteAt&&a.volumeUnit!==b.volumeUnit){
    if(b.volumeUnit==='shares')return b;
    if(a.volumeUnit==='shares')return a;
  }
  return newer;
}

// Only the two day-row guards read this map. Never publish it as a live quote.
function closingReference(file,io=fs){
  let cached;
  return function read(now=Date.now()){
    try{
      const day=aShareCalendarDate(now);
      const key=generation(file,io);
      assertMarketSnapshotRecoverable(file,io);
      if(cached?.key===key&&cached.day===day&&cached.at<=now)return cached.map;
      const data=JSON.parse(io.readFileSync(file,'utf8'));
      const {at,rows,snapshotVersion}=data;
      const close=Date.parse(day+'T15:00:00+08:00');
      if(!Number.isSafeInteger(at)||at<close+300000||at>now||!Array.isArray(rows)||
         snapshotVersion!=null&&snapshotVersion!==snapshotVersionOf(data))return null;
      const map=new Map(),conflicted=new Set();
      for(const row of rows){
        const code=row?.code;
        if(typeof code!=='string'||!/^\d{6}$/.test(code)||!(Number(row.price)>0)||
           !Number.isFinite(Number(row.price))||conflicted.has(code))continue;
        const {tradeDate,quoteAt,receivedAt}=row;
        if(tradeDate==null&&quoteAt==null||tradeDate!=null&&tradeDate!==day||
           quoteAt!=null&&(!Number.isSafeInteger(quoteAt)||quoteAt<close||quoteAt>at)||
           receivedAt!=null&&(!Number.isSafeInteger(receivedAt)||receivedAt<(quoteAt??close)||receivedAt>at)||
           row.quoteFreshness==='stale'||row.sourceConflict||row.quoteSourceConflict||row.conflict||
           marketEvidenceAdverse(row))continue;
        const prior=map.get(code);
        const selected=prior?chooseDuplicate(prior,row,day):row;
        if(!selected){
          map.delete(code);conflicted.add(code);continue;
        }
        map.set(code,selected);
      }
      if(key!==generation(file,io))return null;
      assertMarketSnapshotRecoverable(file,io);
      cached={key,day,at,map:map.size?map:null};
      return cached.map;
    }catch{return null;}
  };
}
module.exports={closingReference};
