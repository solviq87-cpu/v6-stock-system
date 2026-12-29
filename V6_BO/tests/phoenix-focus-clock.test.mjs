import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const evidence=await import('data:text/javascript;base64,'+
  readFileSync(new URL('../public/nova/market-evidence.js',import.meta.url)).toString('base64'));
const text=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const stamps=text('function writeChanged(node,value){','function showMarketProgress()')+
  text('function renderDeskStamps(){','\nrenderDashboard();');
const at=Date.parse('2026-12-28T10:00:35+08:00');
const day='2026-12-28';
const stock=(age,extra={})=>{
 const q={code:'600123',price:7.3,quoteSource:'tencent',tradeDate:day,quoteAt:at-age,
   receivedAt:at,quoteStatus:'recent-unverified',...extra};
 return {...q,raw:q};
};
function draw(stocks,market={},pool=day){
 const nodes={};
 const context={isLive:()=>true,$:s=>nodes[s]??={},Date:class extends Date{static now(){return at;}},
   timeText:x=>String(x),SENTIMENT:{up:8,down:2,scope:{sample:10,total:10,snapAt:at}},
   _mkt:{tradeDate:day,trading:true,partial:false,quoteAt:at,raw:{marketClock:{trading:true}},...market},
   _opp:{pool:{snapshotDay:pool}},STOCKS:stocks,homeIndices:()=>stocks.map((_,i)=>i),
   warningExpiry:null,RISK:null,_risk:{},HOLDINGS:[],editorMenu:()=>false,clearTimeout,setTimeout,
   marketEvidence:evidence,TianShuAPI:{},API:{},chKey:{fails:0},paused:false};
 if(html.includes('API.focusClock=')){
  const helpers=text('  API.focusClock=','  API.poolObservation=');
  vm.runInNewContext(text('  function quoteOf(raw){','  function evidenceText(')+helpers,context);
  context.TianShuAPI=context.API;
 }
 vm.runInNewContext(stamps+';renderDeskStamps()',context);
 return {focus:nodes['#deskStampC03'],index:nodes['#deskStampC02']};
}
test('fresh index cannot turn expired or missing focus quotes green, while C02 remains independent',()=>{
 const stale=draw([stock(15001)]);
 assert.equal(stale.focus.className,'stamp warn');
 assert.equal(stale.index.className,'stamp ready');
 assert.doesNotMatch(stale.focus.textContent,new RegExp(String(at)));
 const missing=draw([{code:'600123'}]);
 assert.equal(missing.focus.className,'stamp warn');
});
test('focus uses actual individual receipts including the exact 15s boundary and no all-market denominator',()=>{
 const valid=draw([stock(15000),stock(4000,{code:'000001'})]);
 assert.equal(valid.focus.className,'stamp ready');
 assert.match(valid.focus.textContent,/2\/2/);
 const delayed=draw([stock(100),stock(15001,{code:'000001'})]);
 assert.match(delayed.focus.textContent,/1\/2/);
 assert.equal(delayed.focus.className,'stamp warn');
});
test('same-symbol clock, source, price and session are all required for the live focus label',()=>{
 const v=stock(1000);
 for(const s of [{...v,quoteConflict:true},{...v,price:12},{...v,code:'000001'},{...v,quoteSource:'other'},
  stock(-1),stock(200,{receivedAt:at+1}),stock(200,{quoteStatus:'stale'}),stock(200,{withdrawn:true}),
  stock(200,{quoteSource:'delayed'}),stock(200,{quoteAt:null}),stock(200,{quoteStatus:null})]){
  assert.equal(draw([s]).focus.className,'stamp warn');
 }
 for(const m of [{trading:false},{marketFrozen:true},{raw:{snapshotRetained:true}}])
  assert.equal(draw([v],m).focus.className,'stamp warn');
 assert.equal(draw([v],{},'2026-12-25').focus.className,'stamp warn');
});
