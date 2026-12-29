'use strict';
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {readBoundedJsonEvidence,readBoundedEvidenceBytes}=require('../core/bounded-evidence-json');
const dayAt=at=>new Date(at+28800000).toISOString().slice(0,10);
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const boards=new Set(['沪市主板','科创板','深市主板','创业板','北交所']);
// Keep the optional worksheet column private. The ledger, membership
// digest and display payload remain unchanged. Never store per-row prices.
const verifiedRosterHashes=new Map();
const verifiedCapitals=new WeakMap();
const verifiedBoards=new WeakMap();
const boardExchange=new Map([['沪市主板','SSE'],['科创板','SSE'],['深市主板','SZSE'],['创业板','SZSE'],['北交所','BSE']]);
const MAX_VERIFIED_ROSTER_HASHES=16;

function readRoster(root,day,{privateOnly=false}={}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
 try{
  const file=path.join(root,day,'roster.json');
  const options={requireMode600:privateOnly,rejectPublic:privateOnly,localOnly:true};
  const {raw:bytes,data}=readBoundedJsonEvidence(file,{...options,maxBytes:8_000_000});
  const sha256=createHash('sha256').update(bytes).digest('hex');
  if(data.schema!==1||data.day!==day||!Number.isSafeInteger(data.receivedAt)||dayAt(data.receivedAt)!==day)return null;
  const labels=new Set();
  let beijingPages=0;
  for(const source of data.sources){
   const at=Date.parse(source.receivedAt);
   if(!Number.isFinite(at)||at>data.receivedAt||dayAt(at)!==day||!/^[0-9a-f]{64}$/.test(source.sha256)||labels.has(source.label))return null;
   if(!/^(?:sse-main|sse-star|szse|szse-meta|bse(?:-[1-9]\d*)?)$/.test(source.label))return null;
   const archive=path.join(root,day,source.label+'.gz');
   const {raw}=readBoundedEvidenceBytes(archive,{...options,maxBytes:8_010_000});
   const original=require('node:zlib').gunzipSync(raw,{maxOutputLength:8_000_000});
   if(createHash('sha256').update(original).digest('hex')!==source.sha256)return null;
   if(source.label==='bse'){
    const wrapped=original.toString('utf8').trim().match(/^null\(([\s\S]*)\);?$/);
    if(!wrapped)return null;
    const first=JSON.parse(wrapped[1])[0];
    if(first?.number!==0||!Number.isInteger(first.totalPages)||first.totalPages<1||first.totalPages>500)return null;
    beijingPages=first.totalPages;
   }
   labels.add(source.label);
  }
  if(!['sse-main','sse-star','szse','szse-meta','bse'].every(label=>labels.has(label)))return null;
  if(labels.size!==4+beijingPages)return null;
  for(let index=1;index<beijingPages;index++)if(!labels.has('bse-'+index))return null;
  const counts={},codes=new Set(),listedDates=new Map();
  for(const [code,fields] of Object.entries(data.securities)){
   if(!/^\d{6}$/.test(code)||!Array.isArray(fields)||!boards.has(fields[0])||!fields[1]||
     !/^\d{4}-\d{2}-\d{2}$/.test(fields[2])||fields[2]>day||fields[3]&&fields[3]<=day)return null;
   codes.add(code);listedDates.set(code,fields[2]);
   counts[fields[0]]=(counts[fields[0]]||0)+1;
  }
  if(Object.keys(counts).length!==boards.size)return null;
  const members=[...codes].sort().map(code=>[code,data.securities[code]]);
  const digest=createHash('sha256').update(JSON.stringify(members)).digest('hex');
  const hasDigest=Object.hasOwn(data,'securitiesSha256');
  if(hasDigest&&data.securitiesSha256!==digest)return null;
  // Minimal older manifests retain compatibility, with no claim of an exchange replay.
  const simplified=hasDigest&&!Object.hasOwn(data,'excluded')&&data.sources.every(source=>
   ['url','method','params'].every(key=>!Object.hasOwn(source,key)));
  const identity={st:null,starSt:null,newListings:null,excludedDepositary:null,archiveCount:labels.size,verifiedMembership:false};
  if(!simplified){
   // The manifest digest alone cannot establish membership. Recheck source body
   // hashes on every read and cache only successful replays of identical receipts.
   if(!verifiedRosterHashes.has(sha256)){
    const replay=execFileSync(process.env.V6_MODEL_PYTHON||'python3',
     ['-I','-B',path.join(__dirname,'../../scripts/exchange-roster.py'),root,'--verify-day',day,'--szse-capital'],
     {encoding:'utf8',timeout:15000,stdio:['ignore','pipe','ignore']}).trim();
    const verified=JSON.parse(replay);
    if(verified.digest!==digest)return null;
    // Bind every optional denominator to its own dated receipt, including
    // paginated BSE data. A manifest alone never authenticates these values.
    const capitals=new Map();
    for(const source of data.sources){
     const beijing=/^bse(?:-[1-9]\d*)?$/.test(source.label);
     const page=beijing?verified.bse?.[source.label]:source.label==='szse'?verified.szse:null;
     if(!page||page.sourceHash!==source.sha256||page.receivedAt!==source.receivedAt)continue;
     for(const [code,floatShares] of Object.entries(page.shares||{})){
      const board=data.securities[code]?.[0];
      if(beijing?board!=='北交所'||!/^92/.test(code):!['深市主板','创业板'].includes(board)||!/^[03]/.test(code))continue;
      capitals.set(code,{source:beijing?'bse':'szse',sourceHash:page.sourceHash,
        receivedAt:Date.parse(page.receivedAt),floatShares});
     }
    }
    verifiedRosterHashes.set(sha256,capitals);
    if(verifiedRosterHashes.size>MAX_VERIFIED_ROSTER_HASHES)verifiedRosterHashes.delete(verifiedRosterHashes.keys().next().value);
   }
   identity.st=0;identity.starSt=0;identity.newListings=0;
   for(const [,fields] of members){
    if(fields[1].startsWith('*ST'))identity.starSt++;
    else if(fields[1].startsWith('ST'))identity.st++;
    if(fields[2]===day)identity.newListings++;
   }
   identity.excludedDepositary=Array.isArray(data.excluded)?data.excluded.filter(([,reason])=>reason==='科创板存托凭证').length:null;
   identity.verifiedMembership=true;
  }
  const roster={day,receivedAt:data.receivedAt,codes,counts,listedDates,changes:data.changes||null,sha256,identity};
  if(identity.verifiedMembership){
   Object.defineProperty(roster,'names',{value:new Map(members.map(([code,fields])=>[code,fields[1]]))});
   const boardMap=new Map(members.map(([code,fields])=>[code,fields[0]]));
   Object.defineProperty(roster,'boards',{value:boardMap});
   verifiedBoards.set(roster,{map:new Map(boardMap),day,sha256,receivedAt:roster.receivedAt,
    names:new Map(roster.names),listedDates:new Map(roster.listedDates),change:roster.changes?.status});
  }
  const capital=verifiedRosterHashes.get(sha256);
  if(!simplified&&capital)verifiedCapitals.set(roster,capital);
  return roster;
 }catch{return null;}
}

// Only after the existing replay has verified the official workbook,
// metadata date, request and membership. No endpoint or second roster.
function exchangeCapital(roster,code,day,now){
 const data=verifiedCapitals.get(roster)?.get(code);
 if(!data||!Number.isSafeInteger(now)||roster.day!==day||!roster.identity?.verifiedMembership||roster.receivedAt>now||
    roster.changes?.status==='differences-pending'||typeof code!=='string'||
    !roster.codes.has(code))return null;
 const {floatShares,receivedAt,source}=data;
 if(!Number.isSafeInteger(floatShares)||floatShares<=0||!Number.isSafeInteger(receivedAt)||
    receivedAt>roster.receivedAt||dayAt(receivedAt)!==day)return null;
 return {source,scope:source==='bse'?'bse-listed-company':'szse-a-share-list',sourceHash:data.sourceHash,receivedAt,code,tradeDate:day,floatShares};
}

// Use the existing ST/delisting policy on both admissible names. A quote can
// still carry yesterday's name. Never rewrite stored rows, fill missing names
// or use a later roster to change a historical decision.
function policyNames(roster,cutoff){
 const vendor=row=>row?.name;
 if(roster?.identity?.verifiedMembership!==true||!roster.names||
    !Number.isSafeInteger(roster.receivedAt)||!Number.isSafeInteger(cutoff)||
    roster.receivedAt<=0||roster.receivedAt>cutoff||cutoff>MAX_MARKET_INSTANT||
    dayAt(cutoff)!==roster.day||dayAt(roster.receivedAt)!==roster.day)return vendor;
 const {isJunkName}=require('../../analysis');
 return row=>{
  const name=vendor(row);
  if(typeof name!=='string'||!name.trim()||isJunkName(name))return name;
  const dated=roster.names.get(row.code);
  return isJunkName(dated)?dated:name;
 };
}

function reconcile(roster,universe,day,cutoff){
 if(!roster||roster.day!==day||!Number.isSafeInteger(cutoff)||roster.receivedAt>cutoff||dayAt(cutoff)!==day)return null;
 const observed=new Set(universe.map(row=>row?.code).filter(code=>typeof code==='string'&&/^\d{6}$/.test(code)));
 const missing=[...roster.codes].filter(code=>!observed.has(code));
 const outside=[...observed].filter(code=>!roster.codes.has(code)).sort();
 return {day,receivedAt:roster.receivedAt,sha256:roster.sha256,byBoard:roster.counts,listed:roster.codes.size,
  matched:roster.codes.size-missing.length,missing,outside};
}

// Denominator is dated, non-conflicting identities, never requests. An
// observation may be stale yet valid for checking its own dated units.
function verifiedBoardCoverage(roster,batchAt){
 // Join by replayed identity only. A ticker prefix, a later manifest or
 // an externally supplied board label is not proof of exchange membership.
 const frozen=verifiedBoards.get(roster);
 if(!frozen||!roster.identity?.verifiedMembership||roster.changes?.status==='differences-pending'||
    frozen.change!==roster.changes?.status||roster.names?.size!==frozen.names.size||
    roster.listedDates?.size!==frozen.listedDates.size||frozen.day!==roster.day||frozen.sha256!==roster.sha256||frozen.receivedAt!==roster.receivedAt||
    frozen.receivedAt>batchAt||!Number.isSafeInteger(batchAt)||batchAt>8e15||dayAt(batchAt)!==frozen.day||
    roster.codes.size!==frozen.map.size||roster.boards.size!==frozen.map.size)return null;
 const counts=new Map([...boards].map(board=>[board,0]));
 for(const [code,board] of frozen.map){
  if(!roster.codes.has(code)||roster.boards.get(code)!==board||roster.names.get(code)!==frozen.names.get(code)||
     roster.listedDates.get(code)!==frozen.listedDates.get(code))return null;
  counts.set(board,counts.get(board)+1);
 }
 for(const [board,n] of counts)if(n!==roster.counts?.[board])return null;
 const breakdowns=new Map();
 return (summary,row,m)=>{
  let group=breakdowns.get(summary);
  if(!group){
   group=new Map([...counts].map(([board,listed])=>[board,{board,listed,exchange:boardExchange.get(board),
    dated:0,withVolume:0,zeroVolume:0,withAmount:0,withTurnover:0}]));
   breakdowns.set(summary,group);
   summary.boardCoverage={scope:'cn-a-share-observations',day:frozen.day,rosterSha256:frozen.sha256,
    batchAt,rows:[...group.values()]};
  }
  const part=group.get(frozen.map.get(row.code));
  part.dated++;
  if(m.volumeShares==null)return;
  part.withVolume++;
  if(m.volumeShares===0){part.zeroVolume++;return;}
  if(!(m.amountYuan>0)||m.amountRangeStatus==='review')return;
  part.withAmount++;
  if(m.turnover!=null)part.withTurnover++;
 };
}
module.exports={readRoster,exchangeCapital,policyNames,reconcile,verifiedBoardCoverage};
