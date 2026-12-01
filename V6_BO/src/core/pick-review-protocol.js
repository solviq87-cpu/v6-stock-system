'use strict';
const {digest}=require('./research-workspace-store');
const {readResearchCalendar}=require('./research-calendar-source');

// Register the complete quarter boundaries while the selection is still live. Changing either
// the exchange calendar or the native rule makes a different comparison cohort.
function registration(day,at,ruleFingerprint,calendarFile){
 if(!/^[a-f0-9]{64}$/.test(ruleFingerprint||''))return null;
 const source=readResearchCalendar({asOf:at,calendarFile});
 if(!source.calendar)return null;
 const year=Number(day.slice(0,4)),month=3*Math.floor((Number(day.slice(5,7))-1)/3);
 const start=new Date(Date.UTC(year,month,1)).toISOString().slice(0,10);
 const end=new Date(Date.UTC(year,month+3,0)).toISOString().slice(0,10);
 if(source.calendar.from>start||source.calendar.to<end)return null;
 const dates=source.tradeDates.filter(d=>d>=start&&d<=end),index=dates.indexOf(day);
 if(index<0||dates.length<40)return null;
 const trainingEnd=Math.floor(dates.length/2),calibrationEnd=Math.floor(dates.length*0.76);
 const spec={version:'native-pick-quarter-v1',calendarHash:digest(dates),ruleFingerprint,start,end,
  training:[dates[0],dates[trainingEnd-1]],validation:[dates[trainingEnd+5],dates[calibrationEnd-1]],
  holdout:[dates[calibrationEnd+5],dates.at(-1)],purgeSessions:5,horizons:[1,3,5],
  primary:'T+1 same-clock gross close change minus same-eligible-pool original-score baseline',
  unit:'one first selected decision per day; repeated securities or sectors are dependent',
  missing:'keep every attempted day; require both complete observed cohorts',promotion:false};
 const phase=['training','validation','holdout'].find(k=>day>=spec[k][0]&&day<=spec[k][1])||'purge';
 return {fingerprint:digest(spec),phase,spec};
}
function pairedDay(frozen,comparisons){
 // Preselect the first selection of the day even if a later decision has better availability.
 const first=frozen.find(event=>event.data.selected.length);
 if(!first)return null;
 const protocol=first.data.protocol,comparison=comparisons.find(row=>row.freezeHash===first.hash)?.baseline;
 if(!protocol)return null;
 const gross=comparison?.paired&&Number.isFinite(comparison.selectedGross)&&Number.isFinite(comparison.comparisonGross)?
  comparison.selectedGross-comparison.comparisonGross:null;
 return {protocol:protocol.fingerprint,phase:protocol.phase,day:first.data.day,freezeHash:first.hash,
  regime:first.data.weather,symbols:first.data.selected.map(row=>row.code),matchedGrossDeltaPct:gross,
  independentNetEffect:null};
}
module.exports={registration,pairedDay};
