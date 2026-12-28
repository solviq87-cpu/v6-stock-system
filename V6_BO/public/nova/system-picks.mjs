import {readableSection} from './muse-wiring-state.mjs';
// Shared by the V6 pool scanner and both dashboard entry points.
// A research list is not the authoritative decision receipt.
export function partitionResearchPicks(picks){
 const rows=Array.isArray(picks?.items)?picks.items:[];
 const selected=rows.filter(row=>row?.pickSource==='V6 策略命中'),observed=rows.filter(row=>row?.pickSource!=='V6 策略命中');
 return {selected,observed,count:selected.length||null};
}
export function opportunityPoolGroups(pools,role){
 if(role!=='edit')return [];
 const membership=[
  ['精选与扫描',['ranked','quant','matches','scan','conditions']],
  ['盘中与短线',['intraday','auction','preseal','shortline','movement','focused']],
  ['趋势形态',['trend','wash','steady','smallyang','ztpre','pre']],
  ['连板接力',['relay-first','relay-second','relay-next','buzhang','limits']]
 ];
 const allowed=pools.filter(row=>!row[4]||row[4]===role);
 const known=new Set(membership.flatMap(([,keys])=>keys));
 return membership.map(([label,keys],i)=>[label,[...keys.map(key=>allowed.find(row=>row[0]===key)).filter(Boolean),...(i===0?allowed.filter(row=>!known.has(row[0])):[])]]);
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
    row.quoteScreeningVeto===true||row.quoteFreshness==='delayed'||row.delayed===true||row.isDelayed===true||['conflict','invalidated','withdrawn','revoked','expired'].includes(row.evidenceStatus)||row.quoteMissingReason==='conflicting-quote-evidence'||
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
  // Source availability and expiry remain binding after projection.
  const instant=v=>Number.isSafeInteger(v)?v:typeof v==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(v)?Date.parse(v):NaN;
  for(const part of [row,row.quality,row.feed]){
    if(!part)continue;
    if(part!==row&&(invalidPoolObservation({code:row.code,...part})||part.canTrade===false||part.canNotify===false||
       part.code!=null&&part.code!==row.code||part.symbol!=null&&part.symbol!==row.code||
       part.quoteAt!=null&&part.quoteAt!==row.quoteAt||part.quoteSource!=null&&part.quoteSource!==row.quoteSource))return null;
    for(const key of ['firstKnownAt','knownAt','availableAt','capturedAt','revisedAt','retrievedAt','recordedAt','quoteAvailableAt','receivedAt']){
      if(part[key]!=null&&!(instant(part[key])>0&&instant(part[key])<=now))return null;
    }
    for(const key of ['expiresAt','validUntil'])if(part[key]!=null&&!(instant(part[key])>=now))return null;
  }
  const stamp=row.vendorQuoteAt??row.quoteAt??row.quoteTimestamp;
  if([row.quoteAt,row.quoteTimestamp].some(at=>at!=null&&at!==stamp))return null;
  if(stamp!=null&&(!Number.isSafeInteger(stamp)||stamp<=0||stamp>now))return null;
  const dates=[row.poolDay,row.sourceTradeDate,row.tradeDate].filter(value=>value!=null&&value!=='').map(normalize);
  if(stamp!=null)dates.push(new Date(stamp+28800000).toISOString().slice(0,10));
  return dates.length?(dates.every(day=>day&&day===dates[0])?dates[0]:null):normalize(fallback);
}

// A quote with a newer clock does not bind a retained selection to its batch.
// Legacy projections may omit the selection receipt. Contradictory declarations
// on a supplied receipt always take precedence.
export function selectionUnconfirmed(state,now=Date.now()){
 const d=state.dashboard,trading=state.marketClock?.trading??state.trading??d?.trading;
 const receipt=d?.candidateDisplay;
 if(receipt!=null){
  if(invalidPoolObservation(receipt)||receipt.pending===true||!readableSection(receipt))return true;
  const {receivedAt,finishedAt,observed,scored,published}=receipt;
  if([receivedAt,finishedAt].some(at=>at!=null&&(!Number.isSafeInteger(at)||at<=0||at>now))||
    receivedAt!=null&&finishedAt!=null&&receivedAt>finishedAt)return true;
  if([observed,scored,published].some(n=>n!=null&&(!Number.isSafeInteger(n)||n<0))||
    observed!=null&&scored!=null&&observed<scored||scored!=null&&published!=null&&scored<published||
    published!=null&&Array.isArray(d.rows)&&published!==d.rows.length)return true;
 }
 return receipt?.snapshotVersion!=null&&d.snapshotVersion!=null&&receipt.snapshotVersion!==d.snapshotVersion||
  receipt?.receivedAt!=null&&d.observedAt!=null&&receipt.receivedAt!==d.observedAt||
  trading===true&&(state.isSnapshot||state.marketFrozen||state.snapshotRetained||d?.isSnapshot||d?.marketFrozen||d?.snapshotRetained);
}

// The home count, POOL10 and the C03 directory read one membership. Preserve
// risk watches, reject withdrawn or conflicting identities regardless of order.
export function focusedSelection(state,expectedDay,now=Date.now()){
 const d=state.dashboard,rows=Array.isArray(d?.rows)?d.rows:null;
 const count=d?.counts?.focused,reported=Number.isSafeInteger(count)&&count>=0;
 const invalid=note=>({items:[],count:null,snapshotDay:null,note});
 if(!rows)return invalid('未取得重点跟踪名单');
 const trading=state.marketClock?.trading??state.trading??d.trading;
 const declarations=[expectedDay,state.snapshotFieldDays?.dashboard,d.snapshotDay,
   state.snapshotFieldDays?.dashboard==null&&d.snapshotDay==null?state.snapshotFieldDays?.candidatePool:null,
   trading===true?state.marketClock?.day:null]
  .filter(v=>v!=null&&v!=='').map(v=>systemPickDay({},v,now));
 const declared=declarations[0],today=new Date(now+28800000).toISOString().slice(0,10);
 if(declarations.some(v=>!v||v!==declared||v>today))return invalid('重点跟踪交易日待核');
 const groups=new Map(),items=[],dates=new Set();
 for(const row of rows){
  if(typeof row?.code!=='string'||!/^\d{6}$/.test(row.code))continue;
  if(!groups.has(row.code))groups.set(row.code,[]);
  groups.get(row.code).push(row);
 }
 for(const group of groups.values()){
  const first=group[0];
  if(first.focused!==true||invalidPoolObservation(first))continue;
  if(group.length>1&&group.some(row=>row.focused!==true||invalidPoolObservation(row)||
     !sameFocusObservation(first,row)))continue;
  const day=systemPickDay(first,declared,now);
  const at=first.vendorQuoteAt??first.quoteAt??first.quoteTimestamp;
  if(!day||day>today||declared&&day!==declared||first.receivedAt!=null&&
    (!Number.isSafeInteger(first.receivedAt)||first.receivedAt<1||first.receivedAt>now||at!=null&&first.receivedAt<at))continue;
  dates.add(day);
  items.push(first);
 }
 if(dates.size>1)return invalid('重点跟踪有多个交易日，待核对原批次');
 if(selectionUnconfirmed(state,now)||count!=null&&(!reported||count!==items.length)){
  return {...invalid('本批入选待核验'),priceRecords:items.filter(r=>Number.isFinite(r.price)&&r.price>0&&
    Number.isSafeInteger(r.vendorQuoteAt??r.quoteAt??r.quoteTimestamp))};
 }
 // No list is different from an observed all-false membership. An omitted
 // flag or a vetoed candidate cannot manufacture an empty result.
 const p=d.candidateDisplay;
 const empty=reported&&count===0&&rows.length>0&&d.counts.candidates===rows.length&&groups.size===rows.length&&
  p?.published===rows.length&&p.snapshotVersion===d.snapshotVersion&&/^[a-f0-9]{64}$/.test(p.snapshotVersion)&&
  [p.observed,p.scored,p.finishedAt,p.receivedAt].every(Number.isSafeInteger)&&p.observed>=p.scored&&p.scored>=rows.length&&
  p.receivedAt===d.observedAt&&p.receivedAt>0&&p.receivedAt<=p.finishedAt&&p.finishedAt<=now&&
  new Date(p.receivedAt+28800000).toISOString().slice(0,10)===declared&&
  rows.every(r=>r?.focused===false&&!invalidPoolObservation(r)&&systemPickDay(r,declared,now)===declared);
 return {items,count:items.length||(empty?0:null),snapshotDay:dates.size?[...dates][0]:empty?declared:null,
   ...(empty?{ran:true,judged:true,completeForScope:true,totalScanned:rows.length}:{}),
   isSnapshot:state.isSnapshot||d.isSnapshot,reported};
}
function sameFocusObservation(a,b){
 const same=(x,y)=>['code','symbol','quoteAt','vendorQuoteAt','quoteTimestamp','receivedAt','quoteSource','priceBasis',
  'tradeDate','poolDay','sourceTradeDate','price','pct','quoteStatus','volume','amount','turnover'].every(k=>x?.[k]===y?.[k]);
 return same(a,b)&&same(a.currentQuote,b.currentQuote)&&same(a.baseQuote,b.baseQuote)&&
  ['name','sector','score','blocked','bad','riskBlocked','riskWarning','canOpen','selectionEvidenceStatus','selectionWhy',
    'selectionRisk'].every(k=>a[k]===b[k])&&JSON.stringify(a.signals)===JSON.stringify(b.signals);
}
