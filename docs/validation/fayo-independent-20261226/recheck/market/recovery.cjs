// 30.f  The 12 dated sessions and original three symbols stay fixed. Extra dates are a separate post-window check.
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto'), assert=require('node:assert/strict');
const modulePath=path.resolve(process.argv[2],'V6_BO/src/core/observed-market-regime.js');
const {projectRecoveryOrder}=require(modulePath);
const hash=x=>crypto.createHash('sha256').update(fs.readFileSync(x)).digest('hex');
const csv=__dirname+'/recovery.csv', receipt=JSON.parse(fs.readFileSync(__dirname+'/recovery.json'));
const [keys,...rows]=fs.readFileSync(csv,'utf8').trimEnd().split(/\r?\n/).map(l=>l.split(','));
const fixed=rows.filter(r=>r[1]==='original');
const extended=rows.filter(r=>r[1]!=='preceding');
assert.equal(fixed.length,12);
assert.deepEqual(keys.slice(2,-1),receipt.codes);
const troughDate=fixed.find(r=>r[5]!==''&&Number(r[5])<0)[0];
assert.equal(troughDate,'2026-12-04');
const threshold={direction:'at-or-above',value:0};
function study(subset,i,asOf){
 const tradeDates=subset.map(r=>r[0]);
 const series=subset.filter(r=>r[i]!=='').map(r=>({date:r[0],value:Number(r[i]),source:'tencent+sohu',
  receiptHash:receipt.priceVersion,version:hash(csv),scope:keys[i],unit:'pct',knownAt:receipt.observedAsOf}));
 const projection=projectRecoveryOrder({tradeDates,troughDate,asOf,dimensions:{coreStocks:series},thresholds:{coreStocks:threshold}});
 assert.equal(projection.canTrade,false);
 const p=projection.dimensions.coreStocks;
 const from=subset.filter(r=>r[0]>=troughDate);
 const match=from.findIndex((r,j)=>j>0&&j<from.length-1&&r[i]!==''&&Number(r[i])>=0&&from[j+1][i]!==''&&Number(from[j+1][i])>=0);
 if(asOf===receipt.observedAsOf){
  assert.equal(p.recoveredDate,match>0?from[match][0]:null);
  assert.equal(p.status,match>0?'recovered-observed':Number(from.at(-1)[i])>=0?'crossing-unconfirmed':'not-recovered-in-window');
  assert(p.seriesFingerprint);
 }else assert.equal(p.status,'unknown');
 return {...p,sessions:tradeDates.length,observed:series.length,confirmedBy:p.recoveredDate?from[match+1][0]:null};
}
const project=(r,a=receipt.observedAsOf)=>Object.fromEntries(keys.slice(2).map((k,i)=>[k,study(r,i+2,a)]));
const original=project(fixed), extension=project(extended),historicalCutoff=project(fixed,fixed.at(-1)[0]);
assert.equal(original['002771'].status,'crossing-unconfirmed');
assert.equal(extension['002771'].confirmedBy,'2026-12-11');
assert.equal(original.completeMeanPct.status,'not-recovered-in-window');
assert.equal(extension.completeMeanPct.status,'not-recovered-in-window');
console.log(JSON.stringify({code:hash(modulePath),priceFile:hash(csv),asOf:receipt.observedAsOf,
 method:'Compare daily close to the previous traded close. No imputation during an issuer suspension. Require three active rows for the equal-weight mean. First negative complete day and the inherited zero threshold need two successive non-negative sessions.',
 identity:'Fixed Nov 20 ladder proxy supported by dated issuer announcements and daily limit prices. No assertion that the original system classified or traded this group.',
 troughDate,original,extension,historicalCutoff,canTrade:false},null,2));
