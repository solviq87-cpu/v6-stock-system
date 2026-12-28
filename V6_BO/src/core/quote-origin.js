'use strict';
// The provider route and its declared raw publisher are distinct. Retain
// the latter across projections, never infer verified independence from a
// different route, a second request or a second local receipt.
const {sameResearchDay,invalidResearchDeclaration}=require('./market-research-context');
const {researchInstant}=require('./observed-market-timing');
const dayOf=t=>new Date(t+28800000).toISOString().slice(0,10);
function quoteOrigin(id,code,quoteAt,now,records){
 const groups=new Set(),day=dayOf(now);
 for(const row of records){
  for(const v of [row,row?.quality,row?.feed]){
   if(v==null||typeof v!=='object')continue;
   if(invalidResearchDeclaration(v,now)||!sameResearchDay(v,day)||
     ['symbol','code'].some(k=>v[k]!=null&&v[k]!==code)||
     ['provider','quoteSource'].some(k=>v[k]!=null&&v[k]!==id)||
     ['priceBasis','adjustment'].some(k=>v[k]!=null&&v[k]!=='unadjusted')||
     ['quoteTime','quoteAt','timestamp'].some(k=>v[k]!=null&&researchInstant(v[k])!==quoteAt)||
     ['knownAt','availableAt','firstKnownAt','capturedAt','recordedAt','revisedAt'].some(k=>{
       if(v[k]==null)return false;
       const t=researchInstant(v[k]);return t==null||t<quoteAt||t>now;
     }))return {originalEvidenceVeto:true};
   for(const k of ['upstreamGroup','upstream']){
    if(v[k]==null)continue;
    if(typeof v[k]!=='string'||!/^[a-z][a-z0-9-]{0,63}$/.test(v[k]))return {originalEvidenceVeto:true};
    groups.add(v[k]);
   }
  }
 }
 return groups.size>1?{originalEvidenceVeto:true}:groups.size?{upstreamGroup:[...groups][0]}:{};
}
// These routes cover ordinary A shares quoted in yuan. Preserve sub-fen
// readings as unknown tick differences instead of rounding them to equality.
function fen(value){
 const n=Math.round(value*100);
 return Number.isSafeInteger(n)&&n>0&&n/100===value?n:null;
}
function gap(a,b){
 const x=fen(a),y=fen(b);return x===null||y===null?null:Math.abs(x-y);
}
function pricePairs(rows){
 const result=[];
 for(const [i,a] of rows.entries())for(const b of rows.slice(i+1)){
  const groups=[a.upstreamGroup,a.catalogGroup];
  result.push({providers:[a.id,b.id],sameSecond:Math.floor(a.quoteAt/1000)===Math.floor(b.quoteAt/1000),
    timeGapMs:Math.abs(a.quoteAt-b.quoteAt),priceGapFen:gap(a.price,b.price),
    previousCloseGapFen:gap(a.previousClose,b.previousClose),
    sharedUpstream:[b.upstreamGroup,b.catalogGroup].some(g=>g&&groups.includes(g))});
 }
 return result;
}
module.exports={quoteOrigin,pricePairs};
