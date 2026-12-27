'use strict';
const assert=require('node:assert/strict'), test=require('node:test');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {validateOptions,readStockObservationResearch}=require('../src/core/stock-observation-research');
const {isPublicAshareSymbol,fetchPublicStockHistory}=require('../src/core/public-stock-history');
const {fetchPublicStockStatusEvidence}=require('../src/core/public-stock-status-evidence');

test('302132 is a Shenzhen research identity, no observation or trading right is inferred', async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'empty-research-'));
  const identity={symbol:'302132',provider:'tencent'},now=Date.parse('2026-12-26T21:00:00+08:00');
  try{
    validateOptions(identity);
    const x=readStockObservationResearch(identity,{observationRoot:root,now,barsOnly:true});
    assert.equal(x.status,'empty');
    assert.equal(x.stock,null);
    assert.equal(x.canTrade,false);
    assert.equal(x.canNotify,false);
    const destinations=[];
    const requestJson=async url=>{destinations.push(url);throw Error('offline');};
    const history=await fetchPublicStockHistory(identity,{now,requestJson});
    assert.equal(history.stock.bars.length,0);
    assert.equal(history.status,'unknown');
    const status=await fetchPublicStockStatusEvidence(identity,{now,requestJson});
    assert.equal(status.priceLimits.status,'unknown');
    assert(destinations.some(u=>new URL(u).searchParams.get('param')?.startsWith('sz302132,')));
    assert(destinations.includes('https://qt.gtimg.cn/q=sz302132'));
    assert.deepEqual(fs.readdirSync(root),[]);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('research code bounds unchanged outside 302132',()=>{
  for(const symbol of ['302131','302133','3021321','399106','689009','30213','302132 ']){
    assert.equal(isPublicAshareSymbol(symbol),false);
    assert.throws(()=>validateOptions({symbol}));
  }
  for(const symbol of ['000001','300750','301072','302132']){
    assert.equal(isPublicAshareSymbol(symbol),true);
    validateOptions({symbol});
  }
});
