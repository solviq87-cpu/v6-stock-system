'use strict';
// A common cutoff rule for evidence that declares both receipt aliases.
// An earlier valid clock never masks a later receipt or an invalid explicit
// timestamp. A fallback applies only when neither alias has a value.
function latestEvidenceTime(row, parse, fallback=null) {
  const values=[row?.knownAt,row?.availableAt].filter(value=>value!=null);
  if(!values.length)return parse(fallback);
  const times=values.map(parse);
  return times.some(time=>!Number.isSafeInteger(time)||time<=0)?null:Math.max(...times);
}
module.exports={latestEvidenceTime};
