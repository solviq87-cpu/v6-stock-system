'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {retainStockObservation,readObservedStock}=require('../src/core/stock-observation-store');
const [file,root,mode]=process.argv.slice(2);
const raw=fs.readFileSync(file),{bars,...stock}=JSON.parse(raw);
assert.equal(bars.length,501);
assert.equal(stock.provider,'FREE_DATA_v0');
const write=rows=>retainStockObservation(root,{stock:{...stock,bars:rows},observedAt:Date.now()});
const read=untilHash=>readObservedStock(root,stock.symbol,{provider:stock.provider,priceBasis:stock.priceBasis,untilHash});
if(mode==='create'){
 assert.equal(write(bars.slice(0,499)).revision,1);
 assert.equal(write(bars.slice(498,500)).revision,2);
}
const before=read(),[a,b]=before.observations;
assert.equal(before.revision,2);
assert.equal(read(a.observationHash).stock.bars.length,499);
assert.equal(before.stock.bars.length,500);
assert.equal(write(bars.slice(0,500)).changed,false);
assert.throws(()=>write(bars.slice(500)),/累计K线超过500根/);
assert.throws(()=>write(bars),/1至500根/);
assert.deepEqual(read(),before);
for(const [i,row] of before.stock.bars.entries())for(const k of Object.keys(bars[i]))assert.equal(row[k],bars[i][k]);
console.log(JSON.stringify({provider:stock.provider,symbol:stock.symbol,hashes:[a.observationHash,b.observationHash],
 inputSHA256:crypto.createHash('sha256').update(raw).digest('hex'),first:bars[0].date,last:bars[499].date,
 rejected:bars[500].date,count:500,revisions:2,unchanged:true}));
