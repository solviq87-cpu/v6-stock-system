'use strict';
const fs=require('node:fs'),z=require('node:zlib'),crypto=require('node:crypto'),path=require('node:path'),assert=require('node:assert/strict');
const D=process.env.FAYO_PRIVATE,loaded=f=>JSON.parse(z.gunzipSync(fs.readFileSync(path.join(D,f+'.json.gz'))));
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const A=loaded('extended'),S=loaded('panel'),bo='V6_BO/src/strategy/a-share-patterns.js',web='V6_WEB/src/vendor/a-share-patterns.js';
const original=path.resolve(process.argv[2]),patched=path.resolve(process.argv[3]),O=process.argv[4];
const paths=[original,patched].map(dir=>[bo,web].map(f=>path.join(dir,f)));
const hashes=paths.map(pair=>pair.map(sha));assert.equal(hashes[0][0],hashes[0][1]);assert.equal(hashes[1][0],hashes[1][1]);
const initial=require(paths[0][0]).detectPatterns,after=require(paths[1][0]).detectPatterns,client=require(paths[1][1]).detectPatterns;
const status=r=>r.checks.map(x=>({matched:'p',not_matched:'f',insufficient_data:'?'})[x.status]).join('');
const index=Object.fromEntries(A.calendar.map((d,i)=>[d,i]));
const source=sha(path.join(D,'panel.json.gz')),scope={},scan=[],witnesses=[],examples={};
const makeBars=(r)=>{
 const i=index[r.day],start=i-r.prefix+1,b=A.prices[r.code].slice(start,i+1);
 return b.map((v,j)=>({date:A.calendar[start+j],open:v[2]/100,high:v[3]/100,low:v[4]/100,close:v[5]/100,volume:v[7],amount:v[8]}));
};
for(const r of S.rows){
 if(r.prefix<3){scan.push(r.scan);continue}
 const bars=makeBars(r),stock={symbol:r.code,bars},native=initial(stock),newView=after(stock);
 assert.equal(status(native),r.scan);
 const a=status(newView),b=status(client(stock));
 assert.equal(a,b);scan.push(a);
 for(let k=0;k<a.length;k++)if(a[k]!==r.scan[k]){
   const id=native.checks[k].id,day=r.day,code=r.code;
   witnesses.push({code,day,id,from:r.scan[k],to:a[k]});
   const key=id+'_'+r.scan[k];
   if(!examples[key]){
    const q=bars.slice(-3),last=q.at(-1),c=x=>Math.round(100*x),v=bars.map(b=>c(b.close));
    const z=q.map(x=>Math.abs(c(x.close)-c(x.open))),w=q.map(x=>c(x.high)-c(x.low)),upper=q.map(x=>c(x.high)-Math.max(c(x.open),c(x.close))),lower=q.map(x=>Math.min(c(x.open),c(x.close))-c(x.low));
    const gap=end=>v.slice(end-20,end).reduce((s,p,j)=>s+p*(j<15?-1:3),0),m=v.length;
    examples[key]={code,day,id,old:r.scan[k],candidate:a[k],rowInSZSE:A.prices[code][index[day]][9],candleBodyFen:z,candleRangeFen:w,upperWickFen:upper,lowerWickFen:lower,
      finalCloseTwiceMinusFirstOpenPlusCloseFen:2*c(last.close)-c(q[0].open)-c(q[0].close),
      ...(m>=21?{priorMA5MA20DifferenceTimes20Fen:gap(m-1),currentMA5MA20DifferenceTimes20Fen:gap(m),rsiOriginal:native.inputs.rsi14,rsiCandidate:newView.inputs.rsi14}: {})};
   }
 }
}
const required=JSON.parse(fs.readFileSync(path.join(D,'scan-panel-mismatches.json')));
const expected=required.map(r=>({code:r.symbol,day:r.day,id:r.id,from:r.actual,to:r.expected}));
const delta={sha256:hashes,source,units:scan.length,fullClientServerRecalcs:scan.length-S.rows.filter(r=>r.prefix<3).length,changed:witnesses.length,exactlyExpected:JSON.stringify(expected)===JSON.stringify(witnesses),examples};
fs.writeFileSync(path.join(D,'panel-fixed.json.gz'),z.gzipSync(JSON.stringify({source,scan,witnesses})));
fs.writeFileSync(path.join(O,'scan-delta.json'),JSON.stringify(delta,null,2)+'\n');
console.log({changed:witnesses.length,expected:required.length,exact:delta.exactlyExpected});
