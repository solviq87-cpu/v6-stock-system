'use strict';
const fs=require('node:fs'),z=require('node:zlib'),crypto=require('node:crypto'),path=require('node:path'),assert=require('node:assert/strict');
const D=process.env.FAYO_PRIVATE,loaded=f=>JSON.parse(z.gunzipSync(fs.readFileSync(path.join(D,f+'.json.gz'))));
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const X=loaded('extended'),P=loaded('panel'),O=process.argv[4];
const initial=path.resolve(process.argv[2]),patch=path.resolve(process.argv[3]);
const src=['analysis.js','myrules.js','src/core/radar-pattern-execution.js','src/core/native-technical-pattern-evidence.js'];
const get=v=>{const req=require('node:module').createRequire(path.join(v,'V6_BO/server.js'));return src.map(f=>req('./'+f))};
const before=get(initial),after=get(patch),sources=[initial,patch].map(d=>Object.fromEntries(src.map(f=>[f,sha(path.join(d,'V6_BO',f))])));
const required=JSON.parse(fs.readFileSync(path.join(D,'panel-mismatches.json'))),dates=X.calendar;
const observe=([A,M,R],input)=>{
 const radar={};
 R.capturePatternChecks(radar,input);
 const q=M.evaluateOne(input,M.DEFAULTS,{includePatternEvidence:true,includeComparisons:true});
 return {six:radar.patternChecks.map(x=>({pass:'p',fail:'f',unknown:'?'})[x.status]).join(''),fourteen:q.items.map(r=>r.unknown?'?':r.ok?'p':'f').join('')};
};
const cases=[],delta=[],keys=['six','fourteen'];let windows=0;
for(const r of P.rows){
 if(r.prefix<60)continue;
 const code=r.code,i=dates.indexOf(r.day),start=i-r.prefix+1,raw=X.prices[code].slice(start,i+1);
 const rows=raw.map((v,j)=>({code,date:dates[start+j],open:v[2]/100,high:v[3]/100,low:v[4]/100,close:v[5]/100,pct:v[6]/100,volume:v[7],amount:v[8],final:true,priceBasis:'unadjusted'}));
 const stock={code,name:raw.at(-1)[0],price:raw.at(-1)[5]/100},input={stock,rows};
 const u=observe(before,input),v=observe(after,input);windows++;
 let changed=false;
 for(const key of keys){
  assert.equal(u[key],r[key]);
  for(let j=0;j<u[key].length;j++)if(u[key][j]!==v[key][j]){
   const id=key+'/'+P.summary.mapped[key][j].ref;
   delta.push({code,date:r.day,id,actual:u[key][j],expected:v[key][j],prefix:r.prefix});
   changed=true;
  }
 }
 if(changed){
  r.six=v.six;r.fourteen=v.fourteen;
  const tickClose=raw.at(-1)[5],ma=n=>raw.slice(-n).reduce((s,t)=>s+t[5],0)*(20/n);
  const details=([A,M])=>{
   const t=A.trendPoolCheck({rows:rows.slice(-60),price:stock.price,code,name:stock.name});
   const c=M.evaluateOne(input,M.DEFAULTS,{includePatternEvidence:true,includeComparisons:true}).items[2];
   return {predicateThree:c.ok,partBull:t.partBull,drawdownRatio:t.dd60Ratio,strongOk:t.strongOk,formal:t.ok};
  };
  cases.push({code,day:r.day,szseRow:raw.at(-1)[9],closeTimes20Fen:20*tickClose,maTimes20Fen:[5,10,20].map(ma),drawdownMarginFen:5*tickClose-4*Math.max(...raw.slice(-60).map(q=>q[3])),before:details(before),after:details(after)});
 }
}
assert.deepEqual(delta,required);
const out={sources,originalDigest:sha(path.join(D,'panel.json.gz')),checkedFullWindows:windows,recomputedCells:windows*20,changedCells:delta.length,changedWindows:cases.length,changesExactlyMatchIndependentChecks:true,nativeChanges:delta,cases};
fs.writeFileSync(path.join(O,'trend-check.json'),JSON.stringify(out,null,2)+'\n');
fs.writeFileSync(path.join(D,'panel-trend.json.gz'),z.gzipSync(JSON.stringify(P)));
console.log({windows,changedCases:cases.length,delta:delta.length});
