// Compare archived price-only diagnostics against independent Python calculations, not trading recommendations.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const root=path.resolve(process.argv[2]);
A.deepEqual(Object.keys(require('node:os').networkInterfaces()),['lo']);
const src='V6_BO/src/core/',read=f=>fs.readFileSync(path.join(root,f));
const L=require(root+'/'+src+'wb129-learning-ledger.cjs'),c=L.loadContext(root);
const files=Object.fromEntries(['wb129-learning-ledger.cjs','taskbook-real-verification-runtime.cjs','factor-redundancy.js','learning-outcome-integrity.js'].map(x=>[src+x,hash(read(src+x))]));
const id='qlib_vsumd20',collapse=r=>[r.day,r.next,r.pairsByFactor[id],r.ic[id]];
const original=L.icSeries(c).map(collapse);
A.equal(original.length,108);
const feature=c.days[4],next=c.days[5],middle=c.days[3],j=c.dates.indexOf(next),obs=d=>d+'T15:10:01.000+08:00';
function one(mask,stamp,offset=0,index=3,syms=c.syms) {
 const map=new Map(c.bySym);
 const replace=(k,d,props)=>{
  const s=c.syms[k],m=new Map(map.get(s));map.set(s,m);
  if(props===null)m.delete(d);else m.set(d,{...m.get(d),...props});
 };
 if(mask&1)replace(0,middle,{corporateAction:{type:'cash-and-shares',source:'isolated',netCashPerShare:.1,shareMultiplier:1,referenceClose:10,publishedAt:middle+'T09:00:00+08:00',cashDate:middle,sharesAvailableDate:middle}});
 if(mask&2)replace(1,middle,{corporateAction:true});
 if(mask&4)replace(2,middle,{suspended:true});
 if(mask&8) {
  const d=c.dates[j-2+offset];
  replace(index,d,{observedAt:stamp===undefined?d+'T18:00:00+08:00':stamp});
 }
 if(mask&16)replace(4,middle,null);
 if(mask&32)replace(5,next,{corporateAction:{type:'unknown'}});
 replace(6,middle,{corporateAction:false});
 const q=L.icSeries({...c,input:{...c.input,splitDay:j-1},dates:c.dates.slice(0,j+1),syms,bySym:map});
 A.equal(q.length,1); A.equal(q[0].day,feature); A.equal(q[0].next,next);
 return collapse(q[0]).slice(2);
}
const toggles=Array.from({length:64},(_,mask)=>[mask,...one(mask)]);
const stamps=[c.bySym.get(c.syms[3]).get(middle).observedAt,obs(middle),middle+'T07:10:01.000Z',middle+'T15:10:01.001+08:00',middle+'T18:00:00+08:00',middle+'T14:59:59.999+08:00',null];
const boundary=stamps.map(s=>[s,...one(63,s),...one(63,s,0,3,c.syms.filter((x,i)=>i!==3))]);
const positions=Array.from({length:22},(_,i)=>i-20).map(delta=>[delta,...one(8,undefined,delta)]);
const exact=Array.from({length:24},(_,k)=>[k,...one(8,obs(middle),0,k),...one(8,undefined,0,k)]);
A.deepEqual(L.icSeries(c).map(collapse),original);
console.log(JSON.stringify({files,diagnosticOnly:true,feature,next,middle,original,toggles,boundary,positions,exact},null,1));
