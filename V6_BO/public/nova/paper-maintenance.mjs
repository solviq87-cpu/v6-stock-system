const sameRows = (left, right) => Array.isArray(left) && Array.isArray(right) &&
  JSON.stringify(left) === JSON.stringify(right);
const sameTrades = (left,right) => left.tradesTotal === right.tradesTotal && sameRows(left.trades,right.trades);
const samePositions = (left,right) => {
  // Market marks may move during readback. Compare only booked position terms.
  const booked = rows => Array.isArray(rows) ? rows.map(row=>[row.code,row.shares,row.buyPrice,row.basis])
    .sort((a,b)=>String(a[0]).localeCompare(String(b[0]))) : null;
  return sameRows(booked(left.positions),booked(right.positions));
};

export function paperMaintenanceMatches(kind,key,amount,before,receipt,after) {
  if (receipt?.ok!==true||before?.accountId!==key||after?.accountId!==key||
      receipt.accountId!==key||receipt.replica!==false||
      !Number.isSafeInteger(receipt.revision)||receipt.revision!==after.trackingRevision||
      typeof before.enabled!=='boolean'||before.enabled!==after.enabled) return false;
  if (kind==='reset'||kind==='setInitial') {
    const initial=kind==='reset'?before.initial:amount;
    return Number.isFinite(initial)&&after.initial===initial&&after.cash===initial&&after.realized===0&&
      after.tradesTotal===0&&sameRows(after.trades,[])&&sameRows(after.positions,[]);
  }
  if (after.cash!==before.cash||after.realized!==before.realized) return false;
  if (kind==='setInitialKeep')
    return after.initial===amount&&sameTrades(before,after)&&samePositions(before,after);
  if (after.initial!==before.initial||!Number.isSafeInteger(receipt.changed)||receipt.changed<0) return false;
  if (kind==='repairPositions')
    return sameTrades(before,after)&&(receipt.changed>0||samePositions(before,after));
  if (kind==='archivePhantomTrades')
    return samePositions(before,after)&&before.tradesTotal-after.tradesTotal===receipt.changed&&
      (receipt.changed>0||sameTrades(before,after));
  return false;
}
