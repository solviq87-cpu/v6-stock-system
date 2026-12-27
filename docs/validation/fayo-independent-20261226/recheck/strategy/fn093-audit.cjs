'use strict';
// Run only in a clean local copy with fn093-conflicts.patch applied.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const o=__dirname,read=f=>fs.readFileSync(path.join(o,f)),load=f=>JSON.parse(read('fn093-'+f+'.json')),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const A=load('http'),B=load('isolated'),raw=fs.readFileSync(path.join(process.env.FAYO_PRIVATE,'fn093','input.json'));
assert.equal(sha(raw),load('data').privateFileSha256);
const input=JSON.parse(raw);
const changed=Object.keys(A.sourceHashes).filter(p=>A.sourceHashes[p]!==B.sourceHashes[p]);assert.deepEqual(changed,['src/strategy/public-factor-features.js']);
for(const [p,h] of Object.entries(B.sourceHashes))assert.equal(sha(fs.readFileSync(p)),h);
assert.deepEqual(A.browser,B.browser);assert.deepEqual(A.direct,B.direct);
const expected=['conflictStockVolume','conflictStockPrice','conflictStockAmount','mixedCNY','mixedQFQ','mixedShares'];
const impact=Object.keys(A.controls).filter(k=>JSON.stringify(A.controls[k])!==JSON.stringify(B.controls[k]));
assert.deepEqual(impact,expected);
for(const tag of impact){
 const a=A.controls[tag],b=B.controls[tag];assert.equal(a.status??a.second,'available');
 const money=tag==='conflictStockAmount'||tag==='mixedCNY';assert.equal(b.status??b.second,money?'partial':'unavailable');
 if(a.values)assert.equal(Object.values(b.values).filter(Number.isFinite).length,money?3:0);
}
assert.equal(A.controls.mixedCNY.amountRatio,10000);
const {analyzePublicFactors}=req('./src/server/public-factor-job');
const inspect=extra=>{const p=structuredClone(input);Object.assign(p.stocks[1],extra);return analyzePublicFactors(p).observations[1];};
const reference=inspect({});const stock=input.stocks[1];
const keys=['priceAdjustment','volumeAdjustment','volumeUnit','adjustmentAsOf','amountUnit','amountBasis'];
const coherent=Object.fromEntries(keys.map(k=>[k,stock.factorMetadata[k]]));
assert.deepEqual(inspect(coherent),reference);
const checks=[];
for(const [key,bad] of Object.entries({priceAdjustment:'raw',volumeAdjustment:'unadjusted',volumeUnit:'lots',adjustmentAsOf:input.observedAt+1,amountUnit:'wan',amountBasis:'estimate'})){
 for(const conflict of [bad,null]){
  const x=inspect({[key]:conflict}),money=key.startsWith('amount');
  assert.equal(x.status,money?'partial':'unavailable');
  if(money){assert.equal(x.values.amihud_illiq20_rmb,null);assert.notEqual(x.provenance.inputSha256,reference.provenance.inputSha256);}
  const count=Object.values(x.values).filter(Number.isFinite).length;
  assert.equal(count,money?3:0);
  checks.push({key,conflict,remainingValues:count,status:x.status,reasons:x.reasons});
 }
}
const files=['tests/public-factor-features.test.js','tests/quant-public-factor-evidence.test.js'];
const skip='original private HTTP|original models CLI';
const t=spawnSync(process.execPath,['--test','--test-reporter=tap','--test-skip-pattern='+skip,...files],{encoding:'utf8',timeout:30000});
assert.equal(t.status,0);
const names=[...t.stdout.matchAll(/^ok \d+ - (.+)$/gm)].map(m=>m[1]);assert.equal(names.length,27);
const result={pin:B.pin,patchSha256:sha(read('fn093-conflicts.patch')),beforeSha256:sha(read('fn093-http.json')),afterSha256:sha(read('fn093-isolated.json')),changed,normalResponseIdentical:true,browserIdentical:true,impact,coherentDeclarationsIdentical:true,checks,tests:{node:process.version,files,skip,passed:names.length,names}};
fs.writeFileSync(path.join(o,'fn093-audit.json'),JSON.stringify(result,null,2)+'\n');
console.log(impact,checks.length,'tests',names.length);
