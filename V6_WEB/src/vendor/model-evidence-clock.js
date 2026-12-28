'use strict';
const {researchInstant}=require('../core/observed-market-timing');
const {contextVisible}=require('./research-context-evidence');

const receiptFields=Object.freeze(['availableAt','knownAt','firstKnownAt','receivedAt','recordedAt','retrievedAt']);
const sourceFields=Object.freeze(['observedAt','sourceTimestamp','quoteAt']);
const nullableSourceFields=Object.freeze(['sourceTimestamp','quoteAt']);
const clockFields=Object.freeze([...receiptFields,...sourceFields,'revisedAt']);

function explicitModelQualityAccepted(record){
  for(const key of ['complete','closed','isClosed','final']){
    if(Object.hasOwn(record,key)&&record[key]!==true)return false;
  }
  if(Object.hasOwn(record,'quality')&&(record.quality==null||
      ['usable','fresh'].some(k=>Object.hasOwn(record.quality,k)&&record.quality[k]!==true)))return false;
  return true;
}
function revisionReceiptCovered(clocks){
  if(clocks.revisedAt===undefined)return true;
  const receipts=receiptFields.filter(k=>Object.hasOwn(clocks,k)).map(k=>clocks[k]);
  return receipts.length>0&&Math.max(...receipts)>=clocks.revisedAt&&
    !['receivedAt','retrievedAt','recordedAt'].some(k=>clocks[k]<clocks.revisedAt);
}

// A missing clock has a caller-specific historical contract. An explicitly
// invalid or withdrawn version is never eligible, including in legacy data.
function modelEvidenceClock(record,earliest,undeclared=Infinity,legacySimulation=false){
  if(!record||researchInstant(earliest)===null)return Infinity;
  if(!explicitModelQualityAccepted(record))return Infinity;
  const clocks={};
  for(const field of clockFields){
    if(!Object.hasOwn(record,field))continue;
    // An explicitly unknown upstream clock never invents local reception.
    // All declared local clocks, including null, keep their strict contract.
    if(nullableSourceFields.includes(field)&&record[field]===null)continue;
    const t=researchInstant(record[field]);
    if(t===null||t<earliest)return Infinity;
    clocks[field]=t;
  }
  const latest=Math.max(earliest,...Object.values(clocks));
  const hasClocks=Object.keys(clocks).length>0;
  if(!contextVisible(record,latest)){
    if(hasClocks||!legacySimulation)return Infinity;
    // An explicitly simulated legacy run can carry simulation provenance on
    // a bar as well as its input envelope. Still honor every withdrawal,
    // conflict, missing value and timestamp rule for that record.
    const simulation=/^(simulation|simulated|fixture|synthetic|mock)$/i;
    const legacy={...record};
    for(const key of ['simulated','fixture','synthetic','mock','testSample'])delete legacy[key];
    for(const key of ['mode','source','status','evidenceStatus','quality']){
      if(typeof legacy[key]==='string'&&simulation.test(legacy[key]))delete legacy[key];
    }
    if(legacy.quality&&typeof legacy.quality==='object'){
      legacy.quality={...legacy.quality};delete legacy.quality.simulated;
    }
    if(!contextVisible(legacy,latest))return Infinity;
  }
  if(!hasClocks)return undeclared;
  const receipts=receiptFields.filter(k=>Object.hasOwn(clocks,k)).map(k=>clocks[k]);
  if(!receipts.length||clocks.firstKnownAt>clocks.knownAt)return Infinity;
  if(clocks.revisedAt!==undefined){
    // A prior-version first-known/publication clock can precede a revision.
    // At least one local clock must actually cover the revised payload.
    if(!revisionReceiptCovered(clocks))return Infinity;
  }
  return latest;
}
function dailyModelClock(bar,undeclared,legacySimulation){
  return modelEvidenceClock(bar,Date.parse(bar.date+'T15:00:00+08:00'),undeclared,legacySimulation);
}
module.exports={modelEvidenceClock,dailyModelClock,clockFields,receiptFields,sourceFields,nullableSourceFields,
 explicitModelQualityAccepted,revisionReceiptCovered};
