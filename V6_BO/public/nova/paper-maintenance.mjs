const sameRows = (left, right) => Array.isArray(left) && Array.isArray(right) &&
  JSON.stringify(left) === JSON.stringify(right);
const sameTrades = (left,right) => left.tradesTotal === right.tradesTotal && sameRows(left.trades,right.trades);
// Ignore changing market marks when comparing booked terms.
const samePositions = (left,right) => changedPositions(left.positions,right.positions)===0;

function changedPositions(before,after) {
  const index=rows=>new Map(rows.map(row=>[row.code,[row.shares,row.buyPrice,row.basis]]));
  if(!Array.isArray(before)||!Array.isArray(after)) return null;
  const a=index(before),b=index(after);
  if(a.size!==before.length||b.size!==after.length) return null;
  return [...new Set([...a.keys(),...b.keys()])].filter(code=>!sameRows(a.get(code),b.get(code))).length;
}

function retainedTrades(before,after,removed) {
  // The API exposes the newest 30. Deletions may reveal previously hidden older rows.
  for(const view of [before,after]){
    if(!Number.isSafeInteger(view.tradesTotal)||!Array.isArray(view.trades)||
       view.trades.length!==Math.min(view.tradesTotal,30)) return false;
  }
  if(before.tradesTotal-after.tradesTotal!==removed) return false;
  let matched=0;
  for(const row of before.trades){
    if(matched<after.trades.length&&JSON.stringify(row)===JSON.stringify(after.trades[matched])) matched++;
  }
  return before.trades.length-matched<=removed;
}

export function paperMaintenanceMatches(kind,key,amount,before,receipt,after) {
  if (receipt?.ok!==true||before?.accountId!==key||after?.accountId!==key||
      receipt.accountId!==key||receipt.replica!==false||
      !/^[a-f0-9]{64}$/.test(receipt.fingerprint||'')||receipt.fingerprint!==after.trackingFingerprint||
      !Number.isSafeInteger(receipt.revision)||receipt.revision!==after.trackingRevision||
      typeof before.enabled!=='boolean'||before.enabled!==after.enabled) return false;
  // Each persisted change advances the authority once, including an empty reset.
  if (!Number.isSafeInteger(before.trackingRevision)||before.trackingRevision<1) return false;
  const advanced=receipt.revision===before.trackingRevision+1&&receipt.fingerprint!==before.trackingFingerprint;
  if (kind==='reset'||kind==='setInitial') {
    const initial=kind==='reset'?before.initial:amount;
    return advanced&&Number.isFinite(initial)&&after.initial===initial&&after.cash===initial&&after.realized===0&&
      after.tradesTotal===0&&sameRows(after.trades,[])&&sameRows(after.positions,[]);
  }
  if (after.cash!==before.cash||after.realized!==before.realized) return false;
  if (kind==='setInitialKeep')
    return advanced&&after.initial===amount&&sameTrades(before,after)&&samePositions(before,after);
  if (after.initial!==before.initial||!Number.isSafeInteger(receipt.changed)||receipt.changed<0) return false;
  if (receipt.changed===0) {
    if(receipt.revision!==before.trackingRevision||receipt.fingerprint!==before.trackingFingerprint) return false;
  } else if(!advanced) return false;
  if (kind==='repairPositions')
    return sameTrades(before,after)&&changedPositions(before.positions,after.positions)===receipt.changed;
  if (kind==='archivePhantomTrades')
    return samePositions(before,after)&&retainedTrades(before,after,receipt.changed);
  return false;
}
