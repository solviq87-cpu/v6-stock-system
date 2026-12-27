'use strict';
// Read no label or future outcome archive. Rebuild frozen memberships from candidate features and prior fit parameters, compare to the selection ledger.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const req=require('node:module').createRequire(path.resolve('server.js'));
const E=req('./src/core/wb129-research-evidence.cjs'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const O=__dirname,D=process.env.FAYO_PRIVATE;
const read=n=>fs.readFileSync(path.join(O,n));
const proto=JSON.parse(read('transfer-plan.json'));
assert.equal(sha(read('transfer-plan.json')),'d5c75fdaaaeecd19f1cf2fb0c45eff88b78fc4a596244a9eae44d9c3dcc90772');
const old=read('marginal.json');assert.equal(sha(old),proto.hashes['marginal.json']);
const {fits,ids}=JSON.parse(old),features=JSON.parse(z.gunzipSync(fs.readFileSync(path.join(D,'public-factors.json.gz'))));
assert.deepEqual(features.summary.ids,ids);
const ledger=read('transfer-selections.csv').toString().trim().split('\n').slice(1).map(r=>r.split(','));
const original=read('transfer-native-selections.csv').toString().trim().split('\n').slice(1).map(r=>r.split(','));
assert.equal(original.length,ledger.length);
const days=[...new Set(ledger.map(r=>r[0]))];assert.equal(days.length,60);
const byDay=days.map(()=>[]);
for(const [symbol,i,...cells]of features.rows)byDay[i-24].push({symbol,values:Object.fromEntries(ids.map((x,j)=>[x,cells[j]]))});
const out={nativeSource:sha(fs.readFileSync('src/core/wb129-research-evidence.cjs')),labelsRead:false,nativeVersusCorrected:0,legacyMatched:0,checks:ledger.length,exactMatches:0,weightedRanks:0,examples:[],nativeDisagreements:{},initialDifferences:{}};
const selection=(rows,scores)=>{
 const cutoff=[...scores].sort((a,b)=>a>b?-1:b>a?1:0)[2];
 const fraction=(3-scores.filter(x=>x>cutoff).length)/scores.filter(x=>x===cutoff).length;
 return scores.flatMap((x,i)=>x<cutoff?[]:[[rows[i].symbol,x>cutoff?1:fraction]]);
};
function matches(group,symbols,w){return group.length===symbols.length&&group.every(([s,v],i)=>s===symbols[i]&&Math.abs(v-w[i])<1e-10)}
const conflicts=[];
for(const [idx,[day,h,arm,omit,n,members,weights]]of ledger.entries()){
 const old=original[idx];assert.deepEqual([day,h,arm,omit,n],old.slice(0,5));
 const i=days.indexOf(day),rows=byDay[i],keys=ids.filter(k=>k!==omit);
 assert.equal(rows.length,Number(n));if(arm==='transfer')assert(i>=30);
 const fit=arm==='transfer'?fits[h]:{orientation:{},weights:{}},native=E.syntheticScores(rows,keys,fit.orientation,fit.weights);
 const score=rows.map(()=>0n);
 for(const k of keys){
  const v=rows.map(r=>r.values[k]),pct=E.percentileScore(v),scale=10n**22n;
  const [u,c='']=String(fit.weights[k]??1).split('.');assert(c.length<=22);
  const w=(BigInt(u)*scale+BigInt(c.padEnd(22,'0')))*BigInt(fit.orientation[k]??1);
  for(let j=0;j<v.length;j++){
   const twice=2*v.filter(x=>x<v[j]).length+v.filter(x=>x===v[j]).length+1;
   assert.equal(twice,Math.round(2*pct[j]*v.length));score[j]+=BigInt(twice)*w;out.weightedRanks++;
  }
 }
 const a=selection(rows,native.scores),b=selection(rows,score),symbols=members.split('|'),values=weights.split('|').map(Number);
 const was=matches(a,old[5].split('|'),old[6].split('|').map(Number));
 if(was)out.legacyMatched++;
 const okA=matches(a,symbols,values),okB=matches(b,symbols,values);
 if(okA)out.nativeVersusCorrected++;
 if(okB)out.exactMatches++;
 if(!okB)out.initialDifferences[arm]=(out.initialDifferences[arm]||0)+1;
 if(!matches(a,b.map(q=>q[0]),b.map(q=>q[1]))){
  out.nativeDisagreements[arm]=(out.nativeDisagreements[arm]||0)+1;
  if(out.examples.length<4&&h==='5')out.examples.push({day,h,arm,omit,native:a,rational:b});
  conflicts.push({day,h,arm,omit});
 }
}
out.distinctDayArms=new Set(conflicts.map(x=>x.day+'|'+x.arm+'|'+x.omit)).size;
assert.equal(out.exactMatches,ledger.length);
fs.writeFileSync(process.argv[2],JSON.stringify(out,null,2)+'\n');console.log(out);
