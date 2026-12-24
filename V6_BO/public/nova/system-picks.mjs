// Shared by the V6 pool scanner and both dashboard entry points.
// A research list is not the authoritative decision receipt.
export function partitionResearchPicks(picks){
 const rows=Array.isArray(picks?.items)?picks.items:[];
 const selected=rows.filter(row=>row?.pickSource==='V6 策略命中'),observed=rows.filter(row=>row?.pickSource!=='V6 策略命中');
 return {selected,observed,count:selected.length||null};
}
export function opportunityPoolGroups(pools,role){
 const membership=[
  ['系统精选',['ranked']],
  ['重点研究',['quant','conditions','matches','trend','scan','steady','smallyang','limits','shortline']],
  ['等待机会',['auction','ztpre','pre','buzhang','preseal','relay-first','relay-second','relay-next']],
  ['持续跟踪',['focused','movement','intraday','wash']]
 ];
 const allowed=pools.filter(row=>!row[4]||row[4]===role);
 const known=new Set(membership.flatMap(([,keys])=>keys));
 return membership.map(([label,keys],i)=>[label,allowed.filter(row=>keys.includes(row[0])||i===1&&!known.has(row[0]))]);
}
// Search only the caller's already role-filtered original directory.
export function filterOpportunityPoolGroups(groups,query=''){
 const term=String(query).trim().toLowerCase();
 return groups.map(([label,pools])=>[label,pools.filter(row=>!term||[label,...row.slice(0,3)].some(value=>String(value??'').toLowerCase().includes(term)))]).filter(([,pools])=>pools.length);
}

// A tracked security may carry risk warnings. Only contradictory or
// withdrawn source evidence invalidates its identity as a pool observation.
export function invalidPoolObservation(row){
  return !row||row.currentSourceConfirmed===false||['future','conflict'].includes(row.quoteStatus)||
    row.evidenceStatus==='conflict'||row.quoteMissingReason==='conflicting-quote-evidence'||
    row.symbol!=null&&row.symbol!==row.code||
    ['sourceConflict','quoteSourceConflict','quoteConflict','withdrawn','retracted','revoked','invalidated','superseded','expired','conflict','volumeUnitConflict']
      .some(k=>row[k]===true)||
    ['conflicting-quote-evidence','observation-only-source','future-original-time','invalid-reception-time'].includes(row.missingReason);
}

export function eligiblePick(row) {
  return !invalidPoolObservation(row) && typeof row.code === 'string' && /^\d{6}$/.test(row.code) && !/^(?:S\*?ST|\*+\s*ST|ST)|退市/i.test(String(row.name || '').trim()) &&
    !['suspended','halted'].includes(row.tradeStatus) &&
    !['excluded','blocked','bad','riskBlocked','riskWarning','isST','halt','suspended','synthetic','simulated','fixture','mock','blacklisted','buyHeld','heldRecord'].some(key => row[key] === true) &&
    !row.heldRecord && row.canOpen !== false && row.currentSourceConfirmed !== false &&
    row.tradable !== false && row.selectionEvidenceStatus !== 'incomplete' && row.cap !== '空仓' && row.decisionReview?.action !== 'sell';
}

export function pickReasons(row) {
  const explanation=row.explanation||row.pathWhy;
  const details=explanation && typeof explanation==='object' && !Array.isArray(explanation)
    ? (row.signals||row.paths||[]).map(name=>explanation[name]) : explanation;
  const values = [details, row.hit, row.signals || row.paths, row.reasons, row.why]
    .flatMap(value => Array.isArray(value) ? value : typeof value === 'string' ? [value] : []);
  return [...new Set(values.map(value => typeof value === 'string' ? value : value?.text || value?.label || value?.id)
    .filter(value => typeof value === 'string' && value.trim()))];
}

export function topSystemPicks(rows) {
  const sorted = rows.filter(eligiblePick).slice().sort((a,b) =>
    (Number.isFinite(b.score) ? b.score : -Infinity) - (Number.isFinite(a.score) ? a.score : -Infinity) ||
    a.code.localeCompare(b.code));
  const byCode = new Map();
  for (const row of sorted) {
    if (!byCode.has(row.code)) byCode.set(row.code,row);
    if (byCode.size === 3) break;
  }
  return [...byCode.values()];
}

export function systemPickDay(row, fallback, now=Date.now()){
  const normalize=value=>{
    if(typeof value!=='string')return null;
    const d=value.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
    const ms=Date.parse(d+'T00:00:00Z');
    return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(ms)&&new Date(ms).toISOString().startsWith(d)?d:null;
  };
  const stamp=row.vendorQuoteAt??row.quoteAt??row.quoteTimestamp;
  if([row.quoteAt,row.quoteTimestamp].some(at=>at!=null&&at!==stamp))return null;
  if(stamp!=null&&(!Number.isSafeInteger(stamp)||stamp<=0||stamp>now))return null;
  const dates=[row.poolDay,row.sourceTradeDate,row.tradeDate].filter(value=>value!=null&&value!=='').map(normalize);
  if(stamp!=null)dates.push(new Date(stamp+28800000).toISOString().slice(0,10));
  return dates.length?(dates.every(day=>day&&day===dates[0])?dates[0]:null):normalize(fallback);
}
