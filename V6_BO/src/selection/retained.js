'use strict';
// f70ee237 server.js 4778–4803, 14965–15043, 22200–22248, 22680–22681.
// Read only the presentation archives. In particular, a file's write time
// and the card capture time are never used as quote or selection clocks.
const fs=require('node:fs');
const path=require('node:path');
const {readBoundedJsonEvidence}=require('../core/bounded-evidence-json');
const {createClosingCardSnapshot,candidateTime}=require('../core/closing-card-snapshot');
const {marketFieldDay}=require('../core/market-display-snapshot');
const {normalizeDay}=require('../core/limit-reason-evidence');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {observed}=require('../core/limit-pool-observation');
const {day:parseDay,stamp,chinaDay,rejected}=require('../core/limit-receipt-gates');
const {selectLimitReviewDisplay,eastmoneyPoolReceipt,limitMapReceipt}=require('../core/limit-review-pool');
const {tradeDay}=require('../core/learning-outcome-integrity');

const files=Object.freeze(['data/closing-card-snapshots.json','strategy_cards.json','ztPool_snapshot.json']);
function privateDirectory(dir){
 const st=fs.lstatSync(dir);
 if(!st.isDirectory()||st.uid!==process.getuid()||(st.mode&0o777)!==0o700)throw Error('原留档目录须为本人私有目录');
 return st.dev+':'+st.ino;
}
function readArchive(file,maxBytes=16*1024*1024){
 const dir=path.dirname(file),before=privateDirectory(dir);
 const {data,stat}=readBoundedJsonEvidence(file,{maxBytes,localOnly:true,rejectPublic:true,requireMode600:true});
 if(before!==privateDirectory(dir)||stat.uid!==BigInt(process.getuid())||stat.nlink!==1n)
  throw Error('原留档文件身份不符');
 return data;
}
const dated=(at,day,cutoff)=>stamp(at)&&at<=cutoff&&chinaDay(at)===day;
const veto=x=>marketEvidenceAdverse(x,{historical:true})||rejected(x)||x?.sourceDateUnknown||
 x?.sourceRecheckPending||x?.ok===false||x?.error||x?.pending||x?.invalid||
 ['expired','revoked','retracted','withdrawn','conflict','invalidated','failed'].includes(x?.status);
function consistent(r,day,cutoff){
 return !!r&&!veto(r)&&!veto(r.feed)&&!veto(r.quality)&&
  ['day','date','tradeDate','sourceDay','sourceTradeDate','snapshotDay'].every(k=>r[k]==null||normalizeDay(r[k])===day)&&
  ['receivedAt','quoteAt','vendorQuoteAt','selectedAt','sourceAt','observedAt','generatedAt','evaluatedAt',
   'trendScannedAt','firstSealAt','priorAt','evidenceAt','stockSnapshotAt'].every(k=>r[k]==null||dated(r[k],day,cutoff))&&
  (r.quoteAt==null||r.receivedAt==null||r.quoteAt<=r.receivedAt)&&
  (r.sourceAt==null||r.selectedAt==null||r.sourceAt<=r.selectedAt);
}
function validRow(r,day,cutoff){
 const proof=r?.researchEvidence;
 return typeof r?.code==='string'&&/^\d{6}$/.test(r.code)&&typeof r.name==='string'&&r.name.trim()&&
  (r.symbol==null||r.symbol===r.code)&&consistent(r,day,cutoff)&&
  (proof==null||consistent(proof,day,cutoff)&&(!proof.code||proof.code===r.code));
}
function stateLists(s,day,cutoff,accept){
 // The original reader never had a dashboard:all key. Its dashboard
 // belongs to state:all/mobile:all and may be older than its container.
 for(const [field,id] of Object.entries({dashboard:'ranked',pool:'ranked',trendPool:'trend',smallyang:'smallyang',
  abMove:'movement',pre:'pre',buzhang:'buzhang',myrules:'conditions'})){
  const v=s[field],items=Array.isArray(v)?v:v?.rows??v?.items;
  if(!Array.isArray(items)||!items.length||!consistent(v,day,cutoff)||
    normalizeDay(marketFieldDay(field,s,cutoff))!==day)continue;
  if(field==='dashboard'&&v.observedAt!=null&&(!dated(v.observedAt,day,cutoff)||s.stocksAt!==v.observedAt))continue;
  accept(id,day,items,cutoff);
 }
 for(const [key,id] of Object.entries({ztPre:'ztpre',steadyUp:'steady',trendScan:'scan'})){
  const rows=s[key],basis=s[key+'Basis'],receipt=basis?.publication;
  if(!Array.isArray(rows)||!rows.length||!Array.isArray(receipt?.codes)||normalizeDay(basis.day)!==day||
    !dated(receipt.scannedAt,day,cutoff)||veto(basis)||veto(receipt)||
    rows.length!==receipt.codes.length||rows.some((r,i)=>r?.code!==receipt.codes[i]||
      r?.trendScannedAt!==receipt.scannedAt||!r.researchEvidence))continue;
  accept(id,day,rows,cutoff);
 }
}
function closeCards(file,now,accept){
 const reader=createClosingCardSnapshot({file,clock:()=>now,readArchive});
 for(const id of ['state','mobile','wash','shortline','preseal','intraday','auction','quant']){
  const saved=reader.read(id+':all');
  if(!saved)continue;
  const {value:v,meta}=saved,day=parseDay(meta.snapshotDay),at=meta.snapshotCapturedAt;
  if(!day||!tradeDay(day)||!dated(at,day,now))continue;
  if(id==='state'||id==='mobile'){stateLists(v,day,at,accept);continue;}
  const cutoff=candidateTime(v),rows=id==='shortline'?v.candidates:v.items;
  if(!consistent(v,day,at)||!dated(cutoff,day,at)||!Array.isArray(rows)||!rows.length)continue;
  if(id==='preseal'){
   const scope=v.presealScope;
   if(!dated(v.generatedAt,day,at)||!dated(v.asOf,day,v.generatedAt)||normalizeDay(scope?.day)!==day||
      scope.eventStocks!==rows.length||scope.priorStocks!==rows.filter(r=>r?.priorAt!=null).length||
      rows.some(r=>!r||r.priorAt!=null&&!(r.priorAt<r.firstSealAt&&r.inPool===true)))continue;
  }else if(normalizeDay(marketFieldDay('card',{card:rows},cutoff))!==day)continue;
  accept(id,day,rows,id==='preseal'?v.generatedAt:cutoff);
 }
}
function strategyCards(file,now,accept){
 const cards=readArchive(file);
 if(!stamp(cards?.at)||cards.at>now||veto(cards))return;
 for(const key of ['yier','lianban']){
  const day=parseDay(cards[key+'AsOf']),rows=cards[key+'List'],first=key==='yier';
  if(!day||!tradeDay(day)||!Array.isArray(rows)||!rows.length||rows.length>(first?8:6))continue;
  const valid=rows.every(r=>{
   const e=r?.researchEvidence;
   return validRow(r,day,cards.at)&&e?.tradeDate===day&&e.source&&dated(e.receivedAt,day,cards.at)&&
    observed(e,day,e.receivedAt,r.code)&&Number.isFinite(r.price)&&r.price>0&&
    (first?r.level===1:[2,3].includes(r.level))&&r.targetLevel===r.level+1&&
    (r.isSecondBoard==null||r.isSecondBoard===(r.level===2))&&typeof r.why==='string'&&r.why.trim()&&
    Number.isFinite(r.fused)&&r.fused>=55&&r.fused<=92;
  });
  if(!valid||new Set(rows.map(r=>r.code)).size!==rows.length)continue;
  accept(first?'relay-first':'relay-next',day,rows,cards.at);
  if(!first)accept('relay-second',day,rows.filter(r=>r.level===2),cards.at);
 }
}
function archivedLimits(file,now,accept){
 const data=readArchive(file),at=data?.at;
 if(!stamp(at)||at>now||veto(data))return;
 const {ztReviewPool:rows,ztReviewPoolMeta:meta}=selectLimitReviewDisplay({
  ztReviewPool:data.reviewPool,ztReviewPoolMeta:data.reviewMeta},{});
 const day=normalizeDay(meta?.tradeDate);
 if(!day||!tradeDay(day)||!dated(at,day,now)||!Array.isArray(rows)||veto(meta)||
    meta.rowCount!==rows.length||rows.some(r=>r.heldRecord||r.currentSourceConfirmed===false))return;
 const em=rows.filter(r=>r.src==='em'),receipt=eastmoneyPoolReceipt(meta,day,at);
 const batch=limitMapReceipt({ztDay:day,ztPool:em},at);
 if(!receipt||!batch||batch.receivedAt!==receipt.receivedAt||batch.reported!==receipt.totalCount)return;
 if(rows.some(r=>!dated(r.receivedAt,day,at)||!['em','cls','derive'].includes(r.src)||
   r.src==='cls'&&r.sourceDateStatus!=='matched'))return;
 accept('limits',day,rows,at);
}
function retained(root,now=Date.now()){
 const out={};
 if(typeof root!=='string'||!path.isAbsolute(root)||!stamp(now))return out;
 function accept(id,day,items,at){
  if(!items.length||out[id]?.day>=day||items.some(r=>!validRow(r,day,at))||
    new Set(items.map(r=>r.code)).size!==items.length)return;
  out[id]={day,items,status:'retained',missing:['原留档，仅供回看，未核实当前信号']};
 }
 const readers=[closeCards,strategyCards,archivedLimits];
 for(const [i,name] of files.entries()){
  try{readers[i](path.join(root,name),now,accept);}
  catch{/* Missing, untrusted or invalid archives have no display authority. */}
 }
 return out;
}
module.exports={retained,files};
