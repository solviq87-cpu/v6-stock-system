'use strict';
const {symbolExchange}=require('./research-calendar-source');
const crypto=require('node:crypto');
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const codeOK=value=>typeof value==='string'&&/^\d{6}$/.test(value);
function scanCoverage({universe,prescreened,scored},stages){
 const selected=new Set(prescreened.filter(codeOK)),evaluated=new Set(scored.map(s=>s?.code).filter(codeOK)),rows=new Map(),duplicates=new Set();
 let duplicateSourceRows=0;
 let invalidIdentifiers=0;
 for(const row of universe){
  if(!codeOK(row?.code)){invalidIdentifiers++;continue;}
  if(rows.has(row.code)){duplicates.add(row.code);duplicateSourceRows++;}else rows.set(row.code,row);
 }
 const groups=new Map();
 function add(dimension,name,row){
  const key=dimension+'|'+name;
  const group=groups.get(key)||{dimension,name,received:0,positivePrice:0,prescreened:0,scored:0,duplicates:0};
  group.received++;
  if(duplicates.has(row.code))group.duplicates++;
  else if(positive(row.price))group.positivePrice++;
  if(!duplicates.has(row.code)&&positive(row.price)&&selected.has(row.code))group.prescreened++;
  if(!duplicates.has(row.code)&&positive(row.price)&&selected.has(row.code)&&evaluated.has(row.code))group.scored++;
  groups.set(key,group);
 }
 const knownAmounts=[...rows.values()].filter(row=>!duplicates.has(row.code)&&positive(row.amount)).map(row=>row.amount).sort((a,b)=>a-b);
 const lowerQuartile=knownAmounts.length>=4?knownAmounts[Math.floor((knownAmounts.length-1)/4)]:null;
 for(const row of rows.values()){
  let exchange;try{exchange=symbolExchange(row.code);}catch{exchange='未知';}
  add('exchange',exchange,row);
  add('sector',typeof row.sector==='string'&&row.sector.trim()?row.sector.slice(0,48):'未知',row);
  add('volume',row.volume===0?'零成交量':positive(row.volume)?'有成交量':'未知',row);
  const amountGroup=row.amount===0?'零成交额':lowerQuartile!==null&&positive(row.amount)?row.amount<=lowerQuartile?'当批成交额低四分位':'当批其余成交额':'未知';
  add('liquidity',amountGroup,row);
  add('suspension',row.suspended===true?'明确停牌':row.suspended===false?'明确非停牌':'未知',row);
  add('listingDate',row.listedDate?'有上市日期':'无上市日期',row);
 }
 const positivePrices=[...rows.values()].filter(row=>!duplicates.has(row.code)&&positive(row.price)).length;
 const exclusions={'ambiguous-source-security':0,'price-unavailable':0,'not-prescreened':0,'not-scored':0};
 let completed=0;
 for(const row of rows.values()){
  const stage=duplicates.has(row.code)?'ambiguous-source-security':
   !positive(row.price)?'price-unavailable':!selected.has(row.code)?'not-prescreened':
   !evaluated.has(row.code)?'not-scored':'scored';
  if(stage==='scored')completed++;
  else exclusions[stage]++;
  stages?.set(row.code,stage);
 }
 const funnel={providedRows:universe.length,uniqueReceived:rows.size,duplicateSourceRows,invalidIdentifiers,
  scored:completed,exclusions,rejectionCauseVerified:false,
  anomalies:{invalidPrescreenRows:prescreened.filter(code=>!codeOK(code)).length,
   prescreenedOutsideUniverse:[...selected].filter(code=>!rows.has(code)).length,
   invalidScoredRows:scored.filter(row=>!codeOK(row?.code)).length,
   duplicateScoredRows:scored.filter(row=>codeOK(row?.code)).length-evaluated.size,
   scoredOutsideUniverse:[...evaluated].filter(code=>!rows.has(code)).length,
   scoredWithoutPrescreen:[...evaluated].filter(code=>rows.has(code)&&!selected.has(code)).length},
  scope:'one-completed-scan-source-rows',
  note:'阶段未抵达与实际拒绝原因分开；无原始逐股规则回执时，不推定为风控过严或已错失机会。'};
 return {funnel,expectedListed:null,uniqueReceived:rows.size,invalidIdentifiers,duplicates:duplicates.size,positivePrices,
  lowerQuartile,groups:[...groups.values()],scope:'source-rows-only'};
}
function prescreenCandidates(universe,{isJunkName,listedDaysAgo,capTooSmall,baseAt=null,tradeDay=null,publicationAt=null,sourceAt=null}){
  // Auction and end-of-session publications still need a same-day provider
  // clock. Historical replay never supplies a live publication cutoff.
  const {baseQuoteEligibility,publicationQuote}=require('./quote-observation-view');
  const {candidateRiskVeto}=require('./candidate-entry-receipt');
  const inspect=baseAt!==null?s=>baseQuoteEligibility(s,baseAt,sourceAt??baseAt).screeningEligible:
    publicationAt!==null?s=>publicationQuote(s,tradeDay,publicationAt):null;
  const seen=new Set(),ambiguous=new Set();
  for(const row of universe){
    if(!codeOK(row?.code))continue;
    if(seen.has(row.code))ambiguous.add(row.code);
    seen.add(row.code);
  }
  // First-fail exclusion accounting: the stage archive alone cannot tell a
  // board/cap rule exclusion from a data conflict or a ranking cut, so the
  // prescreen receipt carries the reason counts (selection unchanged).
  const exclusions={'invalid-code':0,'duplicate-source-security':0,'missing-name':0,'source-conflict':0,
   'synthetic-or-simulated':0,'junk-name':0,'listed-under-30d':0,'price-unavailable':0,'board-excluded':0,'cap-too-small':0};
  if(inspect)exclusions['base-quote-unavailable']=0;
  exclusions['source-risk-exclusion']=0;
  const eligible=[];
  for(const s of universe){
    const listed=s?.listedDate?listedDaysAgo(s.listedDate):null;
    const reason=!codeOK(s?.code)?'invalid-code':ambiguous.has(s.code)?'duplicate-source-security':
     !(typeof s.name==='string'&&s.name.trim())?'missing-name':
     s.sourceConflict||s.quoteSourceConflict?'source-conflict':
     s.synthetic||s.simulated?'synthetic-or-simulated':
     isJunkName(s.name)||s.name.includes('N')||s.name.includes('C ')?'junk-name':
     s.listedDate&&listed!=null&&!(listed>=30)?'listed-under-30d': // 上市满30日；备用源无上市日期时放行
     !positive(s.price)?'price-unavailable':
     inspect&&!inspect(s)?'base-quote-unavailable':
     candidateRiskVeto(s)?'source-risk-exclusion':
     s.code.startsWith('30')||s.code.startsWith('68')?'board-excluded': // 用户要求：剔除创业板/科创板仅主板
     capTooSmall(s)?'cap-too-small':null; // 保留原流通市值规则
    if(reason)exclusions[reason]++;else eligible.push(s);
  }
  // Detached copies: downstream funds enrichment mutates prescreened rows;
  // aliasing the universe rows would rewrite the captured market generation
  // in place while its snapshotVersion/receivedAt stay unchanged.
  const all=eligible.map(s=>({...s}));
  // 预筛：换手/涨幅/主力流入/超跌 取并集，控制K线请求数（byDown 专供"筹码峰<11%""低位启动"这类底部条件候选）
  const byTurnover = all.filter(s=>Number.isFinite(s.turnover)&&s.turnover>=0).sort((a, b) => b.turnover - a.turnover).slice(0, 300);
  const {candidateMainFlow}=require('./candidate-fund-evidence');
  const at=baseAt??Date.now();
  const byInflow = all.filter(s=>Number.isFinite(s.mainInflow)&&candidateMainFlow(s,at,tradeDay,baseAt!==null)).sort((a, b) => b.mainInflow - a.mainInflow).slice(0, 200);
  const byPct = all.filter(s => Number.isFinite(s.pct) && s.pct > 0 && s.pct <= 9.5).sort((a, b) => b.pct - a.pct).slice(0, 150);
  const byDown = all.filter(s => Number.isFinite(s.pct) && s.pct < 0).sort((a, b) => a.pct - b.pct).slice(0, 220); // 跌幅榜：超跌/低位筹码密集
  const set = new Map();
  Object.assign(exclusions,{providedRows:universe.length,eligible:all.length});
  function select(inflows,checked){
    set.clear();
    for(const s of [...byTurnover,...inflows,...byPct,...byDown])set.set(s.code,checked?.get(s.code)??s);
    exclusions.prescreened=set.size;
    exclusions.rankingCut=all.length-set.size;
  }
  select(byInflow);
  // A supplemental conflict can remove a top-200 slot. Reconcile against
  // the original universe before scoring, retaining independent paths. No
  // additional requests; a replacement without history stays unscored.
  function reconcileFunds(review,applyObservedFunds){
    const checked=new Map(),ranked=[];
    let conflicts=0;
    for(const s of all){
      if(!set.has(s.code)&&!Number.isFinite(s.mainInflow))continue;
      const row=review.scoringRow(s,baseAt!==null,applyObservedFunds);
      checked.set(s.code,row);
      if(row.candidateFlow.status==='conflict')conflicts++;
      if(Number.isFinite(row.mainInflow))ranked.push(row);
    }
    const before=new Set(set.keys());
    select(ranked.sort((a,b)=>b.mainInflow-a.mainInflow).slice(0,200),checked);
    return {conflicts,added:[...set.keys()].filter(code=>!before.has(code)).length,
      removed:[...before].filter(code=>!set.has(code)).length};
  }
  return {all,set,exclusions,reconcileFunds};
}
function twoDayTurnover(stock,bars,day){
 if(!Array.isArray(bars)||bars.length<5||bars.at(-1)?.date!==day)return null;
 const dated=String(stock.tradeDate??'').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
 const stamp=stock.vendorQuoteAt??stock.quoteAt;
 if(stamp!=null&&(!Number.isSafeInteger(stamp)||stamp<=0||stamp>Date.now()||
    new Date(stamp+28800000).toISOString().slice(0,10)!==day))return null;
 if(dated?dated!==day:stamp==null)return null;
 if(!Number.isFinite(stock.turnover)||stock.turnover<0)return null;
 const previous=bars.at(-2)?.turnover;
 if(!Number.isFinite(previous)||previous<0)return null;
 for(let i=0;i<bars.length;i++){
  const date=bars[i]?.date;
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||i&&date<=bars[i-1].date)return null;
 }
 // Restore exact ties before the stable rank sort. Only use scaled
 // integers when both provider decimals round-trip without losing digits.
 const scale=1e6,a=Math.round(stock.turnover*scale),b=Math.round(previous*scale);
 if(Number.isSafeInteger(a+b)&&a/scale===stock.turnover&&b/scale===previous)
  return (a+b)/(2*scale);
 return (stock.turnover+previous)/2;
}

// --- Frozen per-security scan-stage archive (DTL scan-stage persistence) ---
// The in-memory stages Map dies with the process, so a matured missed-
// selection review had no evidence of how far each security actually got.
// This encodes the *existing* stage vocabulary (no new rule, no inferred
// rejection cause: scanCoverage.funnel.rejectionCauseVerified stays false)
// as stage-grouped concatenated 6-digit codes: ~6 bytes per security, so a
// full-market scan is ~33KB inside the original 2MiB freeze-event budget.
// Identity (day/snapshot/receivedAt) plus the groups are hash-bound;
// finishedAt is receipt metadata and deliberately outside the hash so a
// repeat scan of the same snapshot is idempotent. Over the code cap the
// archive degrades to counts+hash only and per-code lookup is unknown --
// never a silently truncated subset.
const SCAN_STAGES=['ambiguous-source-security','price-unavailable','not-prescreened','not-scored','scored','published','listed-without-source-row','outside-dated-listing'];
const MAX_SCAN_STAGE_CODES=8000;
const stageDigest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const validStageDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const stageClock=x=>Number.isSafeInteger(x)&&x>0;
function encodeScanStages(stages,{day=null,snapshotVersion=null,receivedAt=null,finishedAt=null}={}){
 if(!stages||typeof stages.entries!=='function')throw Error('scan stages must be a Map');
 const groups={},counts={};let total=0;
 for(const stage of SCAN_STAGES){groups[stage]=[];counts[stage]=0;}
 for(const [code,stage] of stages){
  if(!codeOK(code)||!SCAN_STAGES.includes(stage))throw Error('scan stage identity invalid');
  groups[stage].push(code);counts[stage]++;total++;
 }
 const identity={schemaVersion:1,encoding:'stage-grouped-concatenated-codes-v1',day:validStageDay(day)?day:null,
  snapshotVersion:typeof snapshotVersion==='string'&&/^[a-f0-9]{64}$/.test(snapshotVersion)?snapshotVersion:null,
  receivedAt:stageClock(receivedAt)?receivedAt:null,finishedAt:stageClock(finishedAt)?finishedAt:null,
  counts,total,limit:MAX_SCAN_STAGE_CODES,rejectionCauseVerified:false,
  scope:'one-completed-scan-source-rows-plus-dated-listing'};
 if(total>MAX_SCAN_STAGE_CODES)return {...identity,status:'over-budget',groups:null,
  stagesHash:stageDigest([identity.schemaVersion,identity.day,identity.snapshotVersion,identity.receivedAt,counts,total])};
 const packed={};
 for(const stage of SCAN_STAGES)packed[stage]=groups[stage].sort().join('');
 return {...identity,status:'recorded',groups:packed,
  stagesHash:stageDigest([identity.schemaVersion,identity.day,identity.snapshotVersion,identity.receivedAt,packed])};
}
// Summary safe for the public scan receipt: counts+hash only, no per-code
// groups (the editor-only scanCode lookup shows stages are private).
function summarizeScanStages(archive){
 if(!archive||typeof archive!=='object')return {schemaVersion:1,status:'unknown',counts:null,total:null,stagesHash:null};
 const {groups,...summary}=archive;return summary;
}
// Validate a frozen archive before any consumer trusts it. Legacy archives
// without the field are 'unknown' (never fabricated); any inconsistency --
// hash, counts, duplicate code across stages, unknown stage vocabulary,
// day mismatch -- is 'conflict' and lookup fails closed to unknown.
function validateScanStageArchive(archive,{day=null}={}){
 if(!archive||typeof archive!=='object'||Array.isArray(archive))return {status:'unknown',reason:'scan-stage-archive-absent'};
 if(archive.schemaVersion!==1||archive.encoding!=='stage-grouped-concatenated-codes-v1')
  return {status:'conflict',reason:'scan-stage-archive-version-unknown'};
 if(day!==null&&archive.day!==day)return {status:'conflict',reason:'scan-stage-archive-day-mismatch'};
 if(archive.status==='over-budget'){
  const countsOK=archive.counts&&SCAN_STAGES.every(st=>Number.isSafeInteger(archive.counts[st])&&archive.counts[st]>=0)&&
   SCAN_STAGES.reduce((n,st)=>n+archive.counts[st],0)===archive.total&&archive.total>MAX_SCAN_STAGE_CODES;
  const hashOK=countsOK&&archive.stagesHash===stageDigest([1,archive.day??null,archive.snapshotVersion??null,archive.receivedAt??null,archive.counts,archive.total]);
  return hashOK?{status:'over-budget',reason:'scan-stage-archive-over-code-cap',archive}
   :{status:'conflict',reason:'scan-stage-archive-hash-or-counts-mismatch'};
 }
 if(archive.status!=='recorded'||!archive.groups||typeof archive.groups!=='object')
  return {status:'conflict',reason:'scan-stage-archive-status-unknown'};
 const seen=new Set();let total=0;
 for(const key of Object.keys(archive.groups))if(!SCAN_STAGES.includes(key))
  return {status:'conflict',reason:'scan-stage-vocabulary-unknown'};
 for(const stage of SCAN_STAGES){
  const packed=archive.groups[stage]??'';
  if(typeof packed!=='string'||packed.length%6!==0||!/^\d*$/.test(packed))
   return {status:'conflict',reason:'scan-stage-group-malformed'};
  const codes=[];for(let i=0;i<packed.length;i+=6)codes.push(packed.slice(i,i+6));
  if(codes.some((code,i)=>i&&code<=codes[i-1]))return {status:'conflict',reason:'scan-stage-group-not-sorted-unique'};
  if(archive.counts?.[stage]!==codes.length)return {status:'conflict',reason:'scan-stage-counts-mismatch'};
  for(const code of codes){if(seen.has(code))return {status:'conflict',reason:'scan-stage-code-in-multiple-stages'};seen.add(code);}
  total+=codes.length;
 }
 if(archive.total!==total||total>MAX_SCAN_STAGE_CODES)
  return {status:'conflict',reason:'scan-stage-total-mismatch'};
 const packed={};for(const stage of SCAN_STAGES)packed[stage]=archive.groups[stage]??'';
 if(archive.stagesHash!==stageDigest([1,archive.day??null,archive.snapshotVersion??null,archive.receivedAt??null,packed]))
  return {status:'conflict',reason:'scan-stage-archive-hash-mismatch'};
 return {status:'valid',archive,total};
}
function lookupScanStage(archive,code,{day=null}={}){
 const checked=validateScanStageArchive(archive,{day});
 if(checked.status!=='valid')return {stage:'unknown',status:checked.status,reason:checked.reason,
  stagesHash:typeof archive?.stagesHash==='string'?archive.stagesHash:null};
 if(!codeOK(code))return {stage:'unknown',status:'invalid-code',reason:'security-code-invalid',stagesHash:archive.stagesHash};
 for(const stage of SCAN_STAGES){
  const packed=archive.groups[stage]??'';
  // Binary search over the sorted concatenated codes; no full decode.
  let lo=0,hi=packed.length/6-1;
  while(lo<=hi){const mid=(lo+hi)>>1,value=packed.slice(mid*6,mid*6+6);
   if(value===code)return {stage,status:'valid',reason:null,stagesHash:archive.stagesHash};
   if(value<code)lo=mid+1;else hi=mid-1;}
 }
 return {stage:'outside-received-universe',status:'valid',reason:null,stagesHash:archive.stagesHash};
}

// Reconcile the source-row funnel with the final per-security stages after
// dated-listing and publication promotion. Without this the same receipt
// carried two denominators: funnel counted outside-listing rows as
// not-prescreened and published rows as scored, while the stage archive
// counted neither that way and added listed-without-source-row codes.
function reconcileScanCoverage(coverage,stages,{listing=null,published=[]}={}){
 if(listing){
  coverage.listing=listing;coverage.expectedListed=listing.listed;
  for(const code of listing.missing)stages.set(code,'listed-without-source-row');
  for(const code of listing.outside)stages.set(code,'outside-dated-listing');
 }
 for(const row of published)if(stages.get(row?.code)==='scored')stages.set(row.code,'published');
 const counts={};for(const stage of SCAN_STAGES)counts[stage]=0;
 for(const stage of stages.values())if(stage in counts)counts[stage]++;
 const funnel=coverage.funnel;
 funnel.exclusions={'ambiguous-source-security':counts['ambiguous-source-security'],
  'price-unavailable':counts['price-unavailable'],'not-prescreened':counts['not-prescreened'],
  'not-scored':counts['not-scored'],'outside-dated-listing':counts['outside-dated-listing'],
  'listed-without-source-row':counts['listed-without-source-row']};
 funnel.published=counts.published;
 funnel.scored=counts.scored+counts.published;
 funnel.stageTotal=stages.size;
 funnel.scope='one-completed-scan-source-rows-plus-dated-listing';
 if(listing){
  coverage.listedScored=counts.scored+counts.published;
  coverage.listedWithoutPoolScore=listing.listed-coverage.listedScored;
 }
 return coverage;
}
// --- Zero-result denominator evidence ---
// A zero-selection receipt alone cannot distinguish "scanned and found
// nothing" from "never scanned / data missing". This projects the already
// reconciled scanCoverage funnel into a self-describing evidence record and
// re-derives the funnel identities from the record alone, so a consumer
// (opportunity radar valid-empty) never has to trust a bare qualified count.
// Without a dated listing roster expectedListed stays null and the scope
// says source-rows-only: it never certifies full-market coverage.
const EVIDENCE_EXCLUSIONS=['ambiguous-source-security','price-unavailable','not-prescreened','not-scored','outside-dated-listing','listed-without-source-row'];
const evidenceCount=v=>Number.isSafeInteger(v)&&v>=0;
function validateScanEvidence(evidence,{day=null,requireZero=false}={}){
 const missing=[];
 if(!evidence||typeof evidence!=='object'||Array.isArray(evidence)||evidence.schemaVersion!==1)
  return {valid:false,missing:['scan-evidence']};
 if(!validStageDay(evidence.day)||day!==null&&evidence.day!==day)missing.push('evidence-day');
 const {expectedListed,uniqueReceived,positivePrices,prescreened,scored,published,stageTotal,exclusions}=evidence;
 if(!(expectedListed===null||evidenceCount(expectedListed)&&expectedListed>0))missing.push('expected-listed');
 if(!evidenceCount(uniqueReceived)||uniqueReceived===0)missing.push('unique-received');
 if(!evidenceCount(positivePrices)||evidenceCount(uniqueReceived)&&positivePrices>uniqueReceived)missing.push('positive-prices');
 if(!evidenceCount(prescreened)||evidenceCount(positivePrices)&&prescreened>positivePrices)missing.push('prescreened');
 if(!evidenceCount(scored)||evidenceCount(prescreened)&&scored>prescreened)missing.push('scored');
 if(!evidenceCount(published)||evidenceCount(scored)&&published>scored)missing.push('published');
 if(requireZero&&published!==0)missing.push('published-not-zero');
 const exclusionsOK=exclusions&&typeof exclusions==='object'&&!Array.isArray(exclusions)&&
  Object.keys(exclusions).length===EVIDENCE_EXCLUSIONS.length&&EVIDENCE_EXCLUSIONS.every(k=>evidenceCount(exclusions[k]));
 if(!exclusionsOK)missing.push('exclusions');
 if(!evidenceCount(stageTotal)||stageTotal===0)missing.push('stage-total');
 if(evidence.fullMarketCertified!==false||typeof evidence.scope!=='string'||
    expectedListed===null&&evidence.scope!=='source-rows-only'||
    evidenceCount(expectedListed)&&evidence.scope!=='dated-listing-plus-source-rows')missing.push('scope');
 // Funnel identities from reconcileScanCoverage: every staged security is
 // either scored (published included) or in exactly one exclusion bucket;
 // listed-without-source-row is the only bucket beyond received rows, and
 // outside-dated-listing is the only received bucket beyond the roster.
 if(exclusionsOK&&[uniqueReceived,scored,stageTotal].every(evidenceCount)){
  const excluded=EVIDENCE_EXCLUSIONS.reduce((n,k)=>n+exclusions[k],0);
  const rosterOK=expectedListed===null
   ?exclusions['listed-without-source-row']===0&&exclusions['outside-dated-listing']===0
   :evidenceCount(expectedListed)&&expectedListed===stageTotal-exclusions['outside-dated-listing'];
  if(stageTotal!==scored+excluded||stageTotal!==uniqueReceived+exclusions['listed-without-source-row']||!rosterOK)
   missing.push('funnel-reconciliation');
 }
 if(evidence.funnelReconciled!==true&&!missing.includes('funnel-reconciliation'))missing.push('funnel-reconciliation');
 return {valid:missing.length===0,missing};
}
function buildScanEvidence({coverage,prescreened,published,day}={}){
 const funnel=coverage?.funnel||{};
 const evidence={schemaVersion:1,day:validStageDay(day)?day:null,
  expectedListed:coverage?.expectedListed??null,
  uniqueReceived:coverage?.uniqueReceived??null,positivePrices:coverage?.positivePrices??null,
  prescreened:prescreened??null,scored:funnel.scored??null,published:published??null,
  exclusions:funnel.exclusions?Object.fromEntries(EVIDENCE_EXCLUSIONS.map(k=>[k,funnel.exclusions[k]??null])):null,
  stageTotal:funnel.stageTotal??null,
  scope:coverage?.expectedListed!=null?'dated-listing-plus-source-rows':'source-rows-only',
  fullMarketCertified:false,funnelReconciled:true};
 const checked=validateScanEvidence(evidence,{day:evidence.day});
 evidence.funnelReconciled=checked.valid;
 evidence.missing=checked.missing;
 return evidence;
}
// The six-condition scanner has a different denominator from candidate scoring.
// Only the exclusive stage counts below sum to receivedRows. Missing fields overlap.
const quantStages=['invalidIdentifiers','duplicateRows','ambiguousSymbols','invalidQuote',
 'outsideBoard','excludedByPolicy','missingHistory','invalidHistory','evaluated'];
const quantFields=['missingPct','missingTurnover','missingQuoteTime','missingQuoteSource','shortHistory','missingTurnoverRank'];
// These counters overlap, unlike the exclusive admission stages. Omitted
// counters in pre-upgrade snapshots remain unknown, never reconstructed as zero.
const quantInputGaps=['missingProfitRatio','missingTurnoverRatio','missingFloatCap',
 'missingSector','missingVolumeHistory','missingLimitHistory','missingReceiptTime'];
function quantUniverse(rows,now,{live=false,baseResearch=false,outside=null,publicationAt=null}={}){
 const {baseQuoteEligibility,quoteObservationView,quoteSourceIsLiveObservation,quoteSourceAllowsUse,quoteConstraints,quoteConstraintsBlock,nestedScreeningVeto}=require('./quote-observation-view');
 const day=new Date(now+28800000).toISOString().slice(0,10);
 const counts=Object.fromEntries([...quantStages,...quantFields,...quantInputGaps].map(k=>[k,0]));
 counts.receivedRows=rows.length;counts.diskHistory=0;
 const unique=new Map(),stocks=[];
 if(live||baseResearch)counts.invalidBatchClock=0;
 for(const row of rows){
  if(!codeOK(row?.code)){counts.invalidIdentifiers++;continue;}
  if(unique.has(row.code)){counts.duplicateRows++;unique.set(row.code,null);}
  else unique.set(row.code,row);
 }
 counts.excludedOutsideListing=0;
 for(const [code,row] of unique){
  if(outside?.has(code)){counts.excludedOutsideListing++;continue;}
  if(!row){counts.ambiguousSymbols++;continue;}
  const price=row.price;
  if(!positive(price)||typeof row.name!=='string'||!row.name.trim()){counts.invalidQuote++;continue;}
  // An observation received after publication was not an input to that
  // ranking. Reject it before two-day turnover, history reads or scoring.
  if((live||baseResearch)&&(!Number.isSafeInteger(publicationAt)||publicationAt<=0||publicationAt>now||
      !Number.isSafeInteger(row.receivedAt)||row.receivedAt>publicationAt||!Number.isSafeInteger(row.quoteAt)||
      row.quoteAt<=0||row.quoteAt>row.receivedAt)){
   counts.invalidQuote++;counts.invalidBatchClock++;continue;
  }
  const limits=quoteConstraints(row);
  if(quoteConstraintsBlock(limits,now)||nestedScreeningVeto(row)||limits.quoteAvailableAt>(publicationAt??now)){
   counts.invalidQuote++;continue;
  }
  if(baseResearch){
   if(!baseQuoteEligibility(row,now,publicationAt).screeningEligible){counts.invalidQuote++;continue;}
  }else{
   const q=quoteObservationView(row,now);
   if(live&&(q.quoteStatus!=='recent-unverified'||q.missingReason!==null||q.receivedAt===null||
        !quoteSourceAllowsUse(row)||q.tradeDate!==day)){counts.invalidQuote++;continue;}
   if(!quoteSourceIsLiveObservation(row)||q.missingReason==='conflicting-quote-evidence'||q.missingReason==='invalid-reception-time'||
     q.quoteStatus==='future'||q.tradeDate&&q.tradeDate!==day||row.quoteAt!=null&&q.quoteAt==null||
     row.suspended===true||row.halt===true||row.retracted===true||row.invalidated===true||
     row.quoteStatus==='future'||row.quoteStatus==='invalid'){
    counts.invalidQuote++;continue;
   }
  }
  stocks.push({...row,pct:Number.isFinite(row.pct)?row.pct:null,
   turnover:Number.isFinite(row.turnover)&&row.turnover>=0?row.turnover:null});
 }
 return {stocks,counts,day};
}
// Validate on both sides of persistence. No arbitrary nested data enters the public archive.
function quantCoverage(counts,evaluated,hotSectorsReady,hitCount){
 if(!counts||!Number.isSafeInteger(evaluated)||counts.evaluated!==evaluated)return null;
 const clean={};
 // Only the original unsliced all-board pass knows the hit total. Subsequent
 // projections preserve it; a legacy page length must never create one.
 const original=counts.reportedHits;
 if([hitCount,original].some(n=>n!==undefined&&(!Number.isSafeInteger(n)||n<0||n>evaluated))||
   original!==undefined&&hitCount!==undefined&&original!==hitCount)return null;
 if(original!==undefined)clean.reportedHits=original;
 else if(hitCount!==undefined&&!Object.hasOwn(counts,'scope'))clean.reportedHits=hitCount;
 for(const key of ['receivedRows',...quantStages,...quantFields]){
  const n=counts[key];
  if(!Number.isSafeInteger(n)||n<0||n>counts.receivedRows||quantFields.includes(key)&&n>evaluated)return null;
  clean[key]=n;
 }
 if(counts.invalidBatchClock!=null){
  if(!Number.isSafeInteger(counts.invalidBatchClock)||counts.invalidBatchClock<0||counts.invalidBatchClock>clean.invalidQuote)return null;
  clean.invalidBatchClock=counts.invalidBatchClock;
 }
 if(counts.diskHistory!=null&&(!Number.isSafeInteger(counts.diskHistory)||counts.diskHistory<0||counts.diskHistory>evaluated))return null;
 clean.diskHistory=counts.diskHistory??null;
 // Older archived passes counted outsiders inside their existing stages.
 const excluded=counts.excludedOutsideListing===undefined?0:counts.excludedOutsideListing;
 if(!Number.isSafeInteger(excluded)||excluded<0||excluded>clean.receivedRows||
    quantStages.reduce((sum,key)=>sum+clean[key],excluded)!==clean.receivedRows)return null;
 if(counts.excludedOutsideListing!==undefined)clean.excludedOutsideListing=excluded;
 const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)?v:null;
 clean.stockSnapshotAt=Number.isSafeInteger(counts.stockSnapshotAt)&&counts.stockSnapshotAt>0?counts.stockSnapshotAt:null;
 clean.stockSnapshotVersion=clean.stockSnapshotAt?hash(counts.stockSnapshotVersion):null;
 if(counts.baseResearchUntil!=null){
  if(!Number.isSafeInteger(counts.baseResearchUntil)||counts.baseResearchUntil<=0)return null;
  clean.baseResearchUntil=counts.baseResearchUntil;
  clean.quoteUse='base-research-only';
  clean.canTrade=false;
  clean.canNotify=false;
 }
 clean.rosterHash=hash(counts.rosterHash);
 for(const key of ['expectedListed','listedWithoutSource','outsideListing']){
  if(counts[key]!=null&&(!Number.isSafeInteger(counts[key])||counts[key]<0))return null;
  clean[key]=counts[key]??null;
 }
 if(clean.rosterHash){
  if(!clean.expectedListed||clean.listedWithoutSource==null||clean.outsideListing==null||
     clean.listedWithoutSource>clean.expectedListed||
     clean.expectedListed-clean.listedWithoutSource+clean.outsideListing!==
      clean.receivedRows-clean.invalidIdentifiers-clean.duplicateRows)return null;
 }else if([clean.expectedListed,clean.listedWithoutSource,clean.outsideListing].some(x=>x!=null))return null;
 if(excluded&&(excluded!==clean.outsideListing||!clean.rosterHash))return null;
 for(const key of quantInputGaps){
  const n=counts[key];
  if(n!=null&&(!Number.isSafeInteger(n)||n<0||n>evaluated))return null;
  clean[key]=n??null;
 }
 // Scope is the received rows, not a claim about the exchange universe.
 // A pass may still return real hits despite missing evidence for other rules.
 const completeForScope=counts.completeForScope!==false&&evaluated>0&&hotSectorsReady===true&&!!clean.stockSnapshotAt&&
  !!clean.stockSnapshotVersion&&!clean.invalidIdentifiers&&!clean.duplicateRows&&!clean.ambiguousSymbols&&
  !clean.invalidQuote&&!clean.missingHistory&&!clean.invalidHistory&&
  [...quantFields,...quantInputGaps].every(key=>clean[key]===0);
 // Only the unsliced result after cross-sectional ranking may attest zero.
 // A narrower board cannot attest the inputs to the all-board turnover rank.
 const zeroHitsVerified=hitCount===0&&completeForScope&&clean.outsideBoard===0&&
  !!clean.rosterHash&&clean.listedWithoutSource===0&&clean.outsideListing===0;
 return Object.freeze({...clean,completeForScope,rule5:hotSectorsReady===true?'available':'not-evaluated',
  scope:'received-stock-rows',fullMarketCertified:false,zeroHitsVerified});
}
// The public list can be shorter than the total. Validate the optional
// unsliced observation at both archive boundaries without upgrading old files.
function quantHitCountAligned(value){
 const c=value?.scanCoverage;
 if(c?.reportedHits===undefined)return true;
 if(value.board!=='all'||value.count!==c.reportedHits||!Array.isArray(value.items)||
   value.items.length>value.count||value.count>0&&!value.items.length||
   value.stockSnapshotAt!=null&&value.stockSnapshotAt!==c.stockSnapshotAt||
   value.stockSnapshotVersion!=null&&value.stockSnapshotVersion!==c.stockSnapshotVersion)return false;
 const checked=quantCoverage(c,value.totalScanned,c.rule5==='available',c.reportedHits);
 return !!checked&&checked.completeForScope===c.completeForScope&&c.completeForScope===value.completeForScope&&
   checked.zeroHitsVerified===c.zeroHitsVerified;
}
module.exports={quantUniverse,quantCoverage,quantHitCountAligned,scanCoverage,prescreenCandidates,twoDayTurnover,SCAN_STAGES,MAX_SCAN_STAGE_CODES,encodeScanStages,summarizeScanStages,validateScanStageArchive,lookupScanStage,reconcileScanCoverage,buildScanEvidence,validateScanEvidence};
