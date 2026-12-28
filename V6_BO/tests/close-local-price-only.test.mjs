import test from 'node:test';
import assert from 'node:assert/strict';
import {validClosePrices} from '../public/nova/close-scan-panel.mjs';
import {readBars,selectHistory} from '../src/core/close-market-scan.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('price-only chart checks date, basis, quote, window and OHLC before rendering',()=>{
 const x={historySource:'tx',historyBasis:'qfq',priceBasis:'unadjusted',barCount:100,
  tradeDate:'2026-12-24',price:11,priceHistory:Array.from({length:24},(_,i)=>({
   date:'2026-12-'+String(i+1).padStart(2,'0'),open:10,high:12,low:9,close:11}))};
 assert.equal(validClosePrices(x),true);
 for(const change of [{historyBasis:'hfq'},{price:12},{barCount:21},{tradeDate:'2026-12-23'}])
  assert.equal(validClosePrices({...x,...change}),false);
 for(const change of [{low:12},{open:0},{high:null},{close:Infinity},{date:'2026-12-01'},{date:'2026-12-33'}]){
  const copy=structuredClone(x);
  Object.assign(copy.priceHistory[8],change);
  assert.equal(validClosePrices(copy),false);
 }
});

test('local desktop refuses altered, extra and incorrectly dated price files',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'close-local-'));
 const prev=process.env.V6_LOCAL_READONLY_MARKET;
 t.after(()=>{if(prev===undefined)delete process.env.V6_LOCAL_READONLY_MARKET;else process.env.V6_LOCAL_READONLY_MARKET=prev;
  fs.rmSync(root,{recursive:true,force:true});});
 process.env.V6_LOCAL_READONLY_MARKET='1';
 const open=t.mock.method(fs,'openSync');
 assert.equal(selectHistory([root],{code:'600001'},'2026-12-25',Date.now()),null);
 assert.throws(()=>readBars(root,'600001',{},'2026-12-25'),/原件不符/);
 assert.ok(!open.mock.calls.some(c=>String(c.arguments[0]).endsWith('600001.json')));
 open.mock.restore();
 for(const code of ['600000','600001']){
  fs.writeFileSync(path.join(root,code+'.json'),'{}',{mode:0o600});
  for(const day of ['2026-12-25','2026-12-24'])
   assert.throws(()=>readBars(root,code,{},day),/原件不符/);
 }
});
