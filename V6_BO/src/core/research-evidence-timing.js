'use strict';
// Keep supplier ingestion and offline freeze on the same clock contract.
const {validPublication}=require('./corporate-actions');
const plannedTimes=new Set(['dueAt','targetAt','plannedAt','scheduledAt','nextAttemptAt','expiresAt']);
const timestampKey=key=>!plannedTimes.has(key)&&(/(?:At|Timestamp)$/.test(key)||['timestamp','asOf'].includes(key));
function evidenceTimestamp(value){
 if(typeof value==='number')return value;
 if(typeof value!=='string')return NaN;
 // The bundled calendar legitimately records microseconds. Validate the
 // same civil time/zone contract, retain the original string in the hash,
 // and round availability UP so submillisecond future evidence cannot pass.
 const precise=/\.(\d{4,9})(Z|[+-]\d{2}:\d{2})$/.exec(value);
 const normalized=precise?value.slice(0,precise.index)+'.'+precise[1].slice(0,3)+precise[2]:value;
 if(!normalized.includes('T')||!validPublication(normalized))return NaN;
 return Date.parse(normalized)+(precise&&/[1-9]/.test(precise[1].slice(3))?1:0);
}
module.exports={timestampKey,evidenceTimestamp};
