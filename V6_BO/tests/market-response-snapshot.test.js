'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createMarketResponseSnapshot}=require('../src/core/market-response-snapshot');
const friday=Date.parse('2026-11-13T07:00:00Z'),sunday=Date.parse('2026-11-15T04:00:00Z');
const sample=()=>({asOf:friday,board:'all',count:3,totalScanned:5000,
 items:[{code:'600519',name:'a',price:10,quoteAt:friday,quoteSource:'tencent',canTrade:true,hit:[{id:2,text:'recorded'}]},
 {code:'300750',name:'b',price:20},{code:'000001',name:'c',price:30}],
 sectorView:[{name:'sector',picks:[{code:'600519'},{code:'300750'}]}],note:'original',token:'secret',
 sentinel:[{message:'private detail'}]});
test('completed Friday responses survive Sunday process restart with original clocks and no execution use',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'market-response-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'snap.json');
 const first=createMarketResponseSnapshot({file,clock:()=>friday});
 assert.equal(first.remember('quant','all',sample(),{day:'20261113'}),true);
 const second=createMarketResponseSnapshot({file,clock:()=>sunday});
 const result=second.read('quant','all',{max:2});
 assert.equal(result.items.length,2);assert.equal(result.asOf,friday);assert.equal(result.items[0].quoteAt,friday);
 assert.equal(result.snapshotDay,'20261113');assert.equal(result.isSnapshot,true);assert.equal(result.snapshotRetained,true);
 assert.equal(result.canTrade,false);assert.equal(result.items[0].canTrade,false);assert.equal(result.items[0].canNotify,false);
 assert.equal(result.token,undefined);assert.equal(result.sentinel,undefined);assert.equal(result.items[0].hit[0].text,'recorded');
 assert.equal(fs.statSync(file).mode&0o777,0o600);
});
test('empty, revoked, future, malformed and Sunday recomputed results cannot overwrite Friday evidence',()=>{
 const store=createMarketResponseSnapshot({clock:()=>sunday});
 assert.equal(store.remember('quant','all',sample(),{day:'20261113'}),true);
 for(const response of [{...sample(),items:[]},{...sample(),locked:true},{...sample(),needAuth:true},
   {...sample(),asOf:sunday},{...sample(),asOf:sunday+1000},{...sample(),error:'failed'}]){
  assert.equal(store.remember('quant','all',response,{day:'20261113'}),false);
 }
 assert.equal(store.read('quant','all').asOf,friday);assert.equal(store.read('quant','all').items.length,3);
 assert.equal(store.remember('bad','all',sample(),{day:'20261113'}),false);
 assert.equal(store.remember('quant','bad',sample(),{day:'20261113'}),false);
 assert.equal(store.remember('quant','all',sample(),{day:'20260230'}),false);
});
test('all-board snapshot supports frozen main and GEM views without including the other board',()=>{
 const store=createMarketResponseSnapshot({clock:()=>sunday});
 store.remember('quant','all',sample(),{day:'20261113'});
 const main=store.read('quant','main'),gem=store.read('quant','gem');
 assert.deepEqual(main.items.map(x=>x.code),['600519','000001']);assert.deepEqual(gem.items.map(x=>x.code),['300750']);
 assert.deepEqual(gem.sectorView[0].picks.map(x=>x.code),['300750']);
 assert.equal(gem.count,1);assert.equal(gem.boardFallback,true);assert.equal(gem.completeForBoard,false);
 assert.equal(store.read('quant','all',{max:1}).items.length,1);assert.equal(store.read('quant','all',{max:NaN}).items.length,3);
 assert.equal(store.read('auction','all'),null);
});
test('returned response mutation cannot corrupt stored completed conditions',()=>{
 const store=createMarketResponseSnapshot({clock:()=>sunday});store.remember('auction','all',sample(),{day:'20261113'});
 const first=store.read('auction','all');first.items[0].hit[0].text='corrupt';first.items=[];
 const second=store.read('auction','all');assert.equal(second.items.length,3);assert.equal(second.items[0].hit[0].text,'recorded');
});
test('older captured generation and a clock moving behind Friday cannot expose or overwrite newer history',()=>{
 const store=createMarketResponseSnapshot({clock:()=>sunday});store.remember('quant','all',sample(),{day:'20261113'});
 assert.equal(store.remember('quant','all',{...sample(),asOf:friday-1000},{day:'20261113'}),false);
 assert.equal(store.read('quant','all',{now:friday-86400000}),null);
 assert.equal(store.read('quant','all',{now:friday-1000}),null);
});

test('failed durable replacement retains the last committed scan and permits a safe retry',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'market-response-commit-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'snap.json'),preserved=path.join(dir,'original.json'),errors=[];
 const store=createMarketResponseSnapshot({file,clock:()=>friday+10000,onError:e=>errors.push(e)});
 assert.equal(store.remember('quant','all',sample(),{day:'20261113'}),true);
 const first=fs.readFileSync(file);
 fs.renameSync(file,preserved);fs.mkdirSync(file);
 const next=sample();next.asOf+=1000;next.items[0].price=11;
 assert.equal(store.remember('quant','all',next,{day:'20261113'}),false);
 assert.equal(store.read('quant','all').items[0].price,10);
 assert.deepEqual(errors,['market-response-snapshot-write']);
 assert.deepEqual(fs.readFileSync(preserved),first);
 fs.rmdirSync(file);fs.renameSync(preserved,file);
 assert.equal(createMarketResponseSnapshot({file,clock:()=>friday+10000}).read('quant','all').items[0].price,10);
 assert.equal(store.remember('quant','all',next,{day:'20261113'}),true);
 assert.equal(store.read('quant','all').items[0].price,11);
 assert.equal(createMarketResponseSnapshot({file,clock:()=>friday+10000}).read('quant','all').items[0].price,11);
 assert.deepEqual(fs.readdirSync(dir),['snap.json']);
});
test('a rejected first snapshot remains absent even when the diagnostic sink throws',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'market-response-rejected-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const parent=path.join(dir,'not-dir');fs.writeFileSync(parent,'keep');
 const store=createMarketResponseSnapshot({file:path.join(parent,'snap.json'),clock:()=>friday,onError:()=>{throw Error('sink');}});
 assert.equal(store.remember('auction','all',sample(),{day:'20261113'}),false);
 assert.equal(store.read('auction','all'),null);
 assert.equal(fs.readFileSync(parent,'utf8'),'keep');
});
test('retained scan cannot advertise a certified-live permission at nested display positions',()=>{
 const store=createMarketResponseSnapshot({clock:()=>friday});
 const result=sample();result.items[0].certifiedLive=true;result.items[0].hit[0].certifiedLive=true;result.sectorView[0].picks[0].certifiedLive=true;
 assert.equal(store.remember('quant','all',result,{day:'20261113'}),true);
 const out=store.read('quant','all');
 assert.equal(out.items[0].certifiedLive,false);
 assert.equal(out.items[0].hit[0].certifiedLive,false);
 assert.equal(out.sectorView[0].picks[0].certifiedLive,false);
});


// Intelligent Linkage 1.4: original scan identity and cross-card evidence.
const scanDay='20261113',scanAt=friday,readAt=friday+20000;
const quoteRow=(extra={})=>({code:'600519',price:10,quoteSource:'tencent',quoteAt:scanAt,receivedAt:scanAt,priceBasis:'unadjusted',...extra});
const scan=(extra={})=>({asOf:scanAt,board:'all',items:[quoteRow()],sectorView:[{name:'industry',picks:[quoteRow()]}],...extra});
test('newer all-market scan supersedes older exact board but never certifies board completeness',()=>{
 const store=createMarketResponseSnapshot({clock:()=>readAt});
 assert.equal(store.remember('quant','main',scan({board:'main'}),{day:scanDay}),true);
 const newer=scan({asOf:scanAt+1000,items:[quoteRow({price:11,quoteAt:scanAt+1000,receivedAt:scanAt+1000})],sectorView:[]});
 assert.equal(store.remember('quant','all',newer,{day:scanDay}),true);
 const main=store.read('quant','main'),all=store.read('quant','all');
 assert.equal(main.asOf,scanAt+1000);assert.equal(main.items[0].price,11);
 assert.equal(main.scanSnapshotVersion,all.scanSnapshotVersion);
 assert.equal(main.scanSnapshotBoard,'all');assert.equal(main.boardFallback,true);
 assert.equal(main.completeForBoard,false);assert.equal(main.completeForScope,false);
});
test('an exact board wins equal timestamp and future all-market evidence is not exposed',()=>{
 const store=createMarketResponseSnapshot({clock:()=>readAt});
 store.remember('quant','main',scan({board:'main'}),{day:scanDay});
 store.remember('quant','all',scan(),{day:scanDay});
 const exact=store.read('quant','main');
 assert.equal(exact.scanSnapshotBoard,'main');assert.equal(exact.boardFallback,undefined);
 assert.notEqual(exact.scanSnapshotVersion,store.read('quant','all').scanSnapshotVersion);
 store.remember('quant','all',scan({asOf:scanAt+1000}),{day:scanDay});
 assert.equal(store.read('quant','main',{now:scanAt}).scanSnapshotBoard,'main');
});
test('scan generation is stable through restart, read time, row limit and filtered board projections',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-scan-identity-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'scan.json');
 const input=scan({items:[quoteRow(),quoteRow({code:'000001'}),quoteRow({code:'300750'})]});
 const store=createMarketResponseSnapshot({file,clock:()=>readAt});
 assert.equal(store.remember('quant','all',input,{day:scanDay}),true);
 const all=store.read('quant','all',{max:1}),main=store.read('quant','main',{max:1});
 const reopened=createMarketResponseSnapshot({file,clock:()=>sunday}).read('quant','all');
 assert.match(all.scanSnapshotVersion,/^[a-f0-9]{64}$/);
 for(const view of [all,main,reopened]){
  assert.equal(view.scanSnapshotVersion,all.scanSnapshotVersion);
  assert.equal(view.scanSnapshotAsOf,scanAt);
  for(const row of [...view.items,...view.sectorView.flatMap(g=>g.picks)]){
   assert.equal(row.scanSnapshotVersion,view.scanSnapshotVersion);
   assert.equal(row.canTrade,false);
  }
 }
 assert.equal(all.snapshotAvailableCount,3);assert.equal(all.snapshotReturnedCount,1);
 assert.equal(main.snapshotAvailableCount,2);assert.equal(main.snapshotReturnedCount,1);
 all.items[0].price=999;assert.equal(store.read('quant','all').items[0].price,10);
 assert.equal(store.remember('auction','all',input,{day:scanDay}),true);
 assert.notEqual(store.read('auction','all').scanSnapshotVersion,all.scanSnapshotVersion);
});
test('same explicit quote identity with different prices marks every copy without altering frozen observations',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-scan-price-conflict-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'scan.json'),store=createMarketResponseSnapshot({file,clock:()=>readAt});
 const input=scan({sectorView:[{name:'a',picks:[quoteRow({price:11})]},{name:'b',picks:[quoteRow()]}]});
 assert.equal(store.remember('quant','all',input,{day:scanDay}),true);
 const first=store.read('quant','all');
 const reopened=createMarketResponseSnapshot({file,clock:()=>sunday}).read('quant','all');
 for(const view of [first,reopened]){
  const rows=[...view.items,...view.sectorView.flatMap(g=>g.picks)];
  assert.deepEqual(rows.map(r=>r.price),[10,11,10]);
  assert.ok(rows.every(r=>r.snapshotPriceConflict===true&&r.sourceConflict===true&&r.quoteStatus==='unknown'&&r.canTrade===false));
  assert.equal(view.scanSnapshotVersion,first.scanSnapshotVersion);
 }
 assert.equal(input.items[0].sourceConflict,undefined);
});
test('different source, price basis, quote time, mode or missing basis are not forced to agree',()=>{
 for(const extra of [{quoteSource:'eastmoney'},{priceBasis:'qfq'},{priceBasis:undefined},{quoteAt:scanAt-1000},
  {quoteMode:'historical'},{currency:'USD'}]){
  const store=createMarketResponseSnapshot({clock:()=>readAt});
  store.remember('quant','all',scan({sectorView:[{name:'a',picks:[quoteRow({price:11,...extra})]}]}),{day:scanDay});
  const out=store.read('quant','all');
  assert.equal(out.items[0].price,10);assert.equal(out.sectorView[0].picks[0].price,11);
  assert.notEqual(out.items[0].snapshotPriceConflict,true);
  assert.notEqual(out.sectorView[0].picks[0].snapshotPriceConflict,true);
 }
});
test('explicit incomplete scope survives storage and filtered empty is not proof of zero selections',()=>{
 const store=createMarketResponseSnapshot({clock:()=>readAt});
 store.remember('quant','all',scan({completeForScope:false,completeForBoard:false}),{day:scanDay});
 assert.equal(store.read('quant','all').completeForScope,false);
 assert.equal(store.read('quant','all').completeForBoard,false);
 const gem=store.read('quant','gem');
 assert.equal(gem.items.length,0);assert.equal(gem.snapshotAvailableCount,0);assert.equal(gem.count,0);
 assert.equal(gem.boardFallback,true);assert.equal(gem.completeForBoard,false);assert.equal(gem.completeForScope,false);
});

test('compare the same raw observation in shares and reported CNY only, preserving differences on restart',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-scan-measure-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let index=0;
 const raw={volume:1,volumeUnit:'lots',amount:1000,amountUnit:'CNY',amountMethod:'reported'};
 for(const [extra,conflict] of [[{},null],[{volume:100,volumeUnit:'shares'},null],[{volume:100,volumeUnit:null},null],
   [{amount:930,amountMethod:'close-times-volume-estimate'},null],[{volume:0},'snapshotVolumeConflict'],
   [{amount:990},'snapshotAmountConflict'],[{volume:0,quoteAt:scanAt-1000},null]]){
  const file=path.join(dir,String(++index)+'.json');
  const store=createMarketResponseSnapshot({file,clock:()=>readAt});
  const input=scan({items:[quoteRow(raw)],sectorView:[{name:'a',picks:[quoteRow({...raw,...extra})]}]});
  assert.ok(store.remember('quant','all',input,{day:scanDay}));
  const result=createMarketResponseSnapshot({file,clock:()=>sunday}).read('quant','all');
  for(const row of [result.items[0],result.sectorView[0].picks[0]]){
   assert.equal(row.sourceConflict===true,!!conflict);
   if(conflict)assert.equal(row[conflict],true);
   assert.notEqual(row.snapshotPriceConflict,true);
  }
  assert.equal(result.items[0].volume,1);assert.equal(result.sectorView[0].picks[0].volume,extra.volume??1);
  assert.equal(input.items[0].sourceConflict,undefined);
 }
});
