'use strict';
// Single-field isolation. No requests, no labels and no portfolio decisions.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const O=__dirname,P=path.join(process.env.FAYO_PRIVATE,'fields'),rd=f=>fs.readFileSync(f),H=f=>crypto.createHash('sha256').update(rd(f)).digest('hex');
const receipt=require('./flow-source.json'),file='public/nova/muse-fund-flow.mjs',bars=JSON.parse(rd(path.join(P,'bars.json')));
assert.equal(H(path.join(P,'bars.json')),require('../increment-input.json').privateBarsSha256);
const roots=process.argv.slice(2).map(x=>path.resolve(x,file));assert.equal(roots.length,2);
const report={pin:receipt.pin,flowSource:H(path.join(O,'flow-source.json')),scope:'Isolate previous turnover scaling with no change to the three raw source files. All mutated controls kept apart.',rows:0,relieved:[],unpriced:[],edge:{},comparison:{}};
const audit={};
for(const k of ['before','after']){
 const r=require('./flow-'+k+'.json'),f=path.join(O,'flow-'+k+'.csv');assert.equal(H(f),r.rowsSha256);
 const [header,...rows]=rd(f).toString().trim().split('\n').map(v=>v.split(','));assert.equal(rows.length,180);
 assert.equal(H(roots[k==='before'?0:1]),r.sourceHashes[file]);
 audit[k]=new Map(rows.map(a=>[a[0]+a[1],Object.fromEntries(header.map((h,i)=>[h,a[i]]))]));
}
(async()=>{
 const mods=await Promise.all(roots.map(x=>import(require('node:url').pathToFileURL(x).href)));
 const same=key=>{const [a,b]=[audit.before.get(key),audit.after.get(key)];for(const k of ['price','target','scopeSign','overshoot'])assert.equal(a[k],b[k]);return[a,b];};
 for(const code of Object.keys(bars)){
  const key='flow'+code+'.json',file=path.join(P,key);assert.equal(H(file),receipt.raw[key].sha256);const rows=JSON.parse(rd(file));
  for(const [index,r]of rows.entries()){
   const d=r.opendate,[a,b]=same(code+d),z=bars[code][d],opts={code,expectedDate:d,expectedClose:z.close,expectedAmountYuan:z.amount};
   const parse=(changes={},config=opts)=>mods.map(m=>m.parseSinaFundFlow(JSON.stringify([{...r,...changes}]),config).status);
   const base=parse();assert.deepEqual(base,[a.muse,b.muse]);report.rows++;
   if(a.muse!==b.muse){
    assert.deepEqual(parse({turnover:undefined}),['ok','ok']);assert.deepEqual(parse({turnover:String(+r.turnover/100)}),['ok','ok']);
    assert(+r.turnover>1000);assert.deepEqual(base,['invalid','ok']);assert.equal(a.price,'exact');
    report.relieved.push([code,d,index]);
   }
   if(index<2){
    const unpriced=parse({}, {code,expectedDate:d});report.unpriced.push({code,day:d,exchangeReferenced:base,withoutPriceOrAmount:unpriced});
   }
   if(code==='002045'&&index===0){
    const tested={positive:{},crossIdentity:{daima:'sz000837'},anomaly:{r0_ratio:'1.3'},negative:{turnover:'-1'},tooHigh:{turnover:'1000000'},
     malformed:{turnover:'100%500'},zero:{r0_net:'0.0000',r0_ratio:'0.0000'},zeroWithConflictingAmount:{netamount:'0',ratioamount:'0',r0_net:String(z.amount*2),r0_ratio:'0.5'},
     scopeSign:{r0_ratio:String(-Number(r.r0_ratio))},badDate:{opendate:'2026-02-30'},wrongPrice:{trade:'1.00'}};
    for(const [id,changes]of Object.entries(tested)){
     const status=parse({turnover:undefined,...changes});report.edge[id]=status;
     assert.equal(status[1],['positive','zero'].includes(id)?'ok':'invalid');
    }
   }
  }
 }
 assert.equal(report.relieved.length,19);
 const joint=[...audit.before].filter(([,r])=>r.corroboratedScale==='true');
 for(const [k,x]of joint){
  const y=audit.after.get(k);assert.equal(y.corroboratedScale,'true');
  for(const f of ['before','after','wrongSourceVerdict','delta','target'])assert.equal(y[f],x[f]);
 }
 const groups={};
 for(const [k,row]of audit.after)if(row.corroboratedScale==='true'){
  const g=audit.before.get(k).corroboratedScale==='true'?'sameDecisionBasis':'additionalDiagnosticOnly';
  const z=groups[g]??={n:0,equalPrice:0,changedExcludingFund:0,oppositeSignedNet:0,changedIfAllUsed:0,eligiblePairedPredictions:0};
  z.n++;z.equalPrice+=+(row.price==='exact');z.changedExcludingFund+=+(row.before!==row.after);
  z.oppositeSignedNet+=+(row.scopeSign==='true');z.changedIfAllUsed+=+(row.after!==row.wrongSourceVerdict);
 }
 report.comparison=groups;
 fs.writeFileSync(path.join(O,'flow-edge.json'),JSON.stringify(report,null,2)+'\n');console.log(groups,report.edge);
})().catch(e=>{console.error(e);process.exitCode=1;});
