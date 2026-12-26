'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {createRequire} = require('node:module');
const root = path.resolve(__dirname, '..');
const nativeRequire = createRequire(path.join(root, 'server.js'));
const at = Date.parse('2026-11-26T10:00:00+08:00');
class Clock extends Date { constructor(...args) { super(...(args.length ? args : [at])); } static now() { return at; } }
const source = file => process.env.V6_CLOUD_BASELINE_REF
  ? execFileSync('git', ['show', process.env.V6_CLOUD_BASELINE_REF + ':V6_BO/' + file], {cwd:path.dirname(root), encoding:'utf8',maxBuffer:16*1024*1024})
  : fs.readFileSync(path.join(root, file), 'utf8');
const emSource = source('em.js'), serverSource = source('server.js');
function loadModule(file, override = {}) {
  const module = {exports:{}};
  const localRequire = createRequire(path.join(root, file));
  vm.runInNewContext(source(file), {module, exports:module.exports, Date:Clock,
    require:id => Object.hasOwn(override, id) ? override[id] : localRequire(id),
    console:{log(){},warn(){},error(){}}, Buffer, setTimeout, clearTimeout});
  return module.exports;
}
const contract = loadModule('src/core/quote-observation-view.js');
const stamp = value => new Date(value + 28800000).toISOString().slice(0,19).replace(/[-:T]/g,'');
function wire(code, time = at - 1000, fields = {}, market = 'sz') {
  const f = Array(60).fill('0');
  Object.assign(f,{1:'sample',2:code,3:'8',4:'9',5:'9',6:'100',30:stamp(time),32:'-10',33:'10',34:'8',37:'100',38:'1',44:'1',45:'1'},fields);
  return `v_${market}${code}="${f.join('~')}";`;
}
function fixture(raw, primary = []) {
  const calls = [];
  const denied = () => assert.fail('isolated quote cases must not access a network, timer or process');
  const c = vm.createContext({Date:Clock,Buffer,TextDecoder,URL,__dirname:root,process:{env:{}},module:{exports:{}},
    console:{log(){},warn(){},error(){}},setTimeout:denied,
    require:id => {
      if (id === 'https') return {Agent:class {},get:denied};
      if (id === 'child_process') return {execFile:denied};
      if (id === './src/core/six-photo-backups') return {photoQuoteFallback:() => []};
      return nativeRequire(id);
    }});
  vm.runInContext(emSource,c);
  c.raw = async url => {calls.push(url);return Buffer.from(raw);};
  c.primary = primary;
  vm.runInContext('fetchBatchSnapshotEM=async()=>primary;txGet=raw;_srcWarn=()=>{};loadUniverse=()=>[];',c);
  return {direct:codes => c.fetchBatchSnapshotTx(codes),batch:codes => c.fetchBatchSnapshot(codes),
    full:codes => c.fetchAllStocksTx(primary,codes.map(code=>({code}))),calls,
    route:async (name,args)=>{
      const targets=[];
      c.capture=async url=>{targets.push(new URL(url));throw Object.assign(new Error('isolated restriction'),{code:'MARKET_RESTRICTED'});};
      // Restore the real primary function, then stop exactly before any wire request.
      vm.runInContext(emSource.slice(emSource.indexOf('async function fetchBatchSnapshotEM(codes)'),emSource.indexOf('// 个股资金流历史'))+'\nget=capture;doGet=capture;curlGet=capture;',c);
      await assert.rejects(()=>c[name](...args),{code:'MARKET_RESTRICTED'});
      return targets;
    }};
}
function originalFunction(name) {
  const start = serverSource.indexOf('function '+name+'(');
  assert.ok(start >= 0,name);
  return serverSource.slice(start,serverSource.indexOf('\n}',start)+2);
}
function account(rows) {
  const c = vm.createContext({Date:Clock,S:{stocks:rows,lastPx:new Map()},limitPctOfCode:()=>.1,
    require:id=>id==='./src/core/quote-observation-view'?contract:nativeRequire(id)});
  vm.runInContext(['ingestPx','paperAuthorityQuotes',...(serverSource.includes('function collectPaperQuotes(')?['collectPaperQuotes']:[])].map(originalFunction).join('\n'),c);
  c.ingestPx(rows);
  return {cached:c.S.lastPx,quotes:c.paperAuthorityQuotes()};
}
const quote = patch => ({code:'000001',name:'sample',price:8,pct:-10,volume:100,preClose:9,
  quoteSource:'tencent',quoteAt:at-1000,receivedAt:at,canTrade:true,canNotify:true,quoteMode:'public-live-unverified',...patch});

test('raw Tencent equal-time price conflicts stay observable but cannot authorize use in either order',async()=>{
  const pair=[wire('000001'),wire('000001',at-1000,{3:'9'})];
  for(const lines of [pair,pair.slice().reverse()]) {
    const [row]=await fixture(lines.join('\n')).direct(['000001']);
    assert.equal(row.sourceConflict,true);
    assert.equal(row.quoteFreshness,'unknown');
    assert.equal(row.canTrade,false);assert.equal(row.canNotify,false);
    assert.equal(row.quoteAt,at-1000);assert.equal(row.receivedAt,at);
  }
});
test('equal-time contradictions in an execution or analysis field cannot disappear during Tencent deduplication',async()=>{
  for(const [field,value] of [[4,'10'],[5,'10'],[6,'200'],[32,'1'],[33,'11'],[34,'7'],[37,'200'],[38,'2'],[44,'2'],[45,'2']]) {
    const [row]=await fixture([wire('000001'),wire('000001',at-1000,{[field]:value})].join('\n')).direct(['000001']);
    assert.equal(row.canTrade,false,'wire field '+field);assert.equal(row.sourceConflict,true);
  }
});
test('the original batch consumer cannot publish a conflict that the real Tencent parser previously hid',async()=>{
  const f=fixture([wire('000001'),wire('000001',at-1000,{3:'9'})].join('\n'));
  assert.equal((await f.batch(['000001'])).length,0);
  assert.equal(f.calls.length,1,'rejected conflict does not cause an unbounded retry');
});
test('a same-time clean copy cannot cancel an explicitly conflicting primary observation',async()=>{
  const clean=quote({quoteSource:'eastmoney'}),blocked={...clean,quoteSourceConflict:true};
  for(const primary of [[clean,blocked],[blocked,clean]]) {
    const f=fixture(wire('000001'),primary),rows=await f.batch(['000001']);
    assert.equal(rows.length,1);assert.equal(rows[0].quoteSource,'tencent');assert.equal(f.calls.length,1);
  }
});
test('full-A publication preserves the raw conflict instead of renewing its quality or permissions',async()=>{
  const codes=Array.from({length:1000},(_,i)=>String(i+1).padStart(6,'0'));
  const f=fixture(wire('000001')+'\n'+wire('000001',at-1000,{3:'9'}));
  const [row]=await f.full(codes);
  assert.equal(row.price,8);assert.equal(row.quoteAt,at-1000);assert.equal(row.receivedAt,at);
  assert.equal(row.sourceConflict,true);assert.equal(row.quoteFreshness,'unknown');
  assert.equal(row.quoteMissingReason,'conflicting-quote-evidence');
  assert.equal(row.canTrade,false);assert.equal(row.canNotify,false);
});
test('the actual account price cache and authority reader reject the original parsed conflicting row',async()=>{
  const raw=[wire('000001'),wire('000001',at-1000,{3:'9'})].join('\n');
  const rows=await fixture(raw).direct(['000001']),result=account(rows);
  assert.equal(result.cached.size,0);assert.equal(Object.keys(result.quotes).length,0);
});
test('a third identical duplicate cannot erase conflict and a strictly newer clean tick can supersede it',async()=>{
  const old=[wire('000001',at-2000),wire('000001',at-2000,{3:'9'})];
  const [conflict]=await fixture([...old,old[0]].join('\n')).direct(['000001']);
  assert.equal(conflict.canTrade,false);
  for(const rows of [[...old,wire('000001')],[wire('000001'),...old]]) {
    const [row]=await fixture(rows.join('\n')).direct(['000001']);
    assert.equal(row.price,8);assert.equal(row.quoteAt,at-1000);assert.equal(row.canTrade,true);
  }
});
test('identical raw duplicates preserve one exact tick and original account eligibility',async()=>{
  const raw=wire('000001'),f=fixture(raw+'\n'+raw),rows=await f.direct(['000001','000001']);
  assert.equal(rows.length,1);assert.equal(f.calls.length,1);
  assert.equal(rows[0].canTrade,true);assert.equal(rows[0].quoteAt,at-1000);
  const result=account(rows);assert.equal(result.cached.size,1);assert.equal(result.quotes['000001'].price,8);
});
test('quoteSourceConflict is retained by the shared observation and pool-copy consumers',()=>{
  const row=Object.freeze(quote({quoteSourceConflict:true}));
  const view=contract.quoteUseEligibility(row,at),copied={price:row.price,...contract.quoteSnapshotFields(row)};
  assert.equal(view.canTrade,false);assert.equal(view.canNotify,false);
  assert.equal(view.missingReason,'conflicting-quote-evidence');
  assert.equal(copied.sourceConflict,true);
  assert.equal(contract.quoteUseEligibility({...copied,canTrade:true,canNotify:true},at).canNotify,false);
});
test('quoteSourceConflict cannot enter either original account cache or stock-list fallback',()=>{
  const result=account([quote({quoteSourceConflict:true})]);
  assert.equal(result.cached.size,0);assert.equal(Object.keys(result.quotes).length,0);
});
test('original holdings risk consumer retains valuation while suppressing conflict-based notification',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-cloud-data-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.writeFileSync(path.join(dir,'holdings.json'),JSON.stringify({capital:100000,items:[{code:'000001',name:'sample',cost:10,shares:100}]}));
  fs.writeFileSync(path.join(dir,'.holdings_push.json'),JSON.stringify({rep:{},once:[]}));
  const sends=[];
  const create=loadModule('holdings.js',{'./src/core/quote-observation-view':contract});
  const api=create({fs,path,dir,S:{stocks:[],klines:new Map(),news:{badCodes:new Set(),goodCodes:new Set()}},
    em:{fetchBatchSnapshot:async()=>[quote({quoteSourceConflict:true})],fetchThsActiveBatch:async()=>new Map(),fetchKline:async()=>({rows:[]})},
    pushAll:(...args)=>sends.push(args),sseSend(){},sseSendEdit(){},nowDate:()=>new Date(at),dataWindow:()=>true});
  const [row]=(await api.compute(true)).items;
  assert.equal(row.price,8);assert.equal(row.valuationOnly,true);assert.equal(row.quoteQuality.canNotify,false);
  assert.equal((await api.checkNow()).fired,0);await api.watch();assert.equal(sends.length,0);
});
test('blank and malformed optional Tencent numbers remain unknown while genuine zero remains zero',async()=>{
  const fields={4:'',5:' ',6:'-',32:'',33:'NaN',34:'--',37:'',38:' ',44:'',45:'-'};
  const [missing]=await fixture(wire('000001',at-1000,fields)).direct(['000001']);
  for(const key of ['preClose','open','volume','pct','high','low','amount','turnover','floatCap','mktcap'])assert.equal(missing[key],null,key);
  const [zero]=await fixture(wire('000001',at-1000,{6:'0',32:'0',37:'0',38:'0'})).direct(['000001']);
  for(const key of ['volume','pct','amount','turnover'])assert.equal(zero[key],0,key);
  assert.equal(Object.keys(account([missing]).quotes).length,0);
});
test('Tencent response market identity must match the requested security',async()=>{
  const f=fixture(wire('000001',at-1000,{},'sh'));
  assert.equal((await f.direct(['000001'])).length,0,'Shanghai index identity cannot become Shenzhen equity');
  assert.equal((await fixture(wire('600519',at-1000,{},'sh')).direct(['600519'])).length,1);
  assert.equal((await fixture(wire('900901',at-1000,{},'sh')).direct(['900901'])).length,1);
  assert.equal((await fixture(wire('920001',at-1000,{},'bj')).direct(['920001'])).length,1);
});
test('a correct Tencent envelope cannot conceal a different or missing payload security identity',async()=>{
  for(const bodyCode of ['600519','','0']) {
    const f=fixture(wire('000001',at-1000,{2:bodyCode}));
    const rows=await f.direct(['000001']);
    assert.equal(rows.length,0,'payload code '+JSON.stringify(bodyCode));
    assert.equal(Object.keys(account(rows).quotes).length,0);
  }
});
test('existing Eastmoney quote, history, auction, board and funds routes preserve Beijing 92 identity',async()=>{
  const names=['_fetchStockBoardsCore','fetchKlineEM','fetchAuctionTicks','fetchBatchSnapshotEM','fetchFundFlowDays','fetchBatchFlowEM'];
  for(const name of names) {
    for(const [code,market] of [['920001','0'],['430001','0'],['600519','1'],['000001','0'],['900901','1']]) {
      const batch=name.startsWith('fetchBatch'),targets=await fixture('').route(name,[batch?[code]:code]);
      assert.equal(targets.length,1,'restriction stops existing '+name+' route');
      assert.equal(targets[0].searchParams.get(batch?'secids':'secid'),market+'.'+code,name+' '+code);
    }
  }
  const targets=await fixture('').route('fetchKlineEM',['1.000001']);
  assert.equal(targets[0].searchParams.get('secid'),'1.000001','explicit index identity remains unchanged');
});

test('Tencent batch reports STAR shares, other A share lots, and preserves zero and unknown values',async()=>{
 for(const [code,field,unit,value] of [['688981','37037915','shares',37037915],['689009','0','shares',0],
   ['600000','441482','lots',441482],['688001','','shares',null],['920001','9767','lots',9767]]){
  const f=fixture(wire(code,at-1000,{6:field,37:'447815'},code.startsWith('92')?'bj':'sh'));
  const [row]=await f.direct([code]);
  assert.equal(row.volumeUnit,unit);assert.equal(row.volume,value);
  assert.equal(row.amountUnit,'CNY');assert.equal(row.amountMethod,'reported');
  if(code==='688981')assert.ok(row.amount/row.volume>119&&row.amount/row.volume<123);
 }
});

test('full scan prevents conflicting paginated primary prices becoming clean on reorder or same-tick fallback',async()=>{
 const codes=Array.from({length:1000},(_,i)=>String(i+1).padStart(6,'0'));
 const p={code:'000001',price:8,pct:0,quoteAt:at-1000,receivedAt:at,quoteSource:'eastmoney',priceBasis:'unadjusted',canTrade:true};
 const other={...p,price:9};
 for(const primary of [[p,other,p],[other,p,other]]){
  const [bad]=await fixture(wire('000001'),primary).full(codes);
  assert.equal(bad.canTrade,false);assert.equal(bad.canNotify,false);
  assert.equal(bad.sourceConflict,true);assert.equal(bad.quoteMissingReason,'conflicting-quote-evidence');
  const [fresh]=await fixture(wire('000001',at),primary).full(codes);
  assert.equal(fresh.quoteAt,at);assert.equal(fresh.quoteSource,'tencent');
  assert.equal(fresh.quoteFreshness,'recent-unverified');
 }
});

test('incomplete primary remains price evidence: reject an older replacement and quarantine a contradictory simultaneous backup',async()=>{
 const codes=Array.from({length:1000},(_,i)=>String(i+1).padStart(6,'0'));
 const p={code:'000001',price:8.5,pct:null,quoteAt:at-1000,receivedAt:at,quoteSource:'eastmoney',priceBasis:'unadjusted'};
 const [bad]=await fixture(wire('000001'),[p]).full(codes);
 assert.equal(bad.sourceConflict,true);assert.equal(bad.canNotify,false);assert.equal(bad.canTrade,false);
 assert.equal(bad.quoteMissingReason,'conflicting-quote-evidence');
 const [older]=await fixture(wire('000001',at-2000),[p]).full(codes);
 assert.equal(older.quoteAt,p.quoteAt);assert.equal(older.quoteSource,'eastmoney');
 assert.equal(older.canNotify,false);assert.equal(older.canTrade,false);
 const [fresh]=await fixture(wire('000001',at),[p]).full(codes);
 assert.equal(fresh.quoteSource,'tencent');assert.equal(fresh.quoteAt,at);
});

test('same wire Tencent optional field checks never grant f10, f22, funds or serialization',async()=>{
 const {speedCoverage}=require('../src/core/market-batch-evidence');
 const fields={47:'10',48:'7',49:'2.34'};
 const [row]=await fixture(wire('000001',at-1000,fields)).direct(['000001']);
 const check=contract.tencentQuoteCheck(row,at,2.341);
 assert.equal(check.comparison,'same-at-2dp');assert.equal(check.limits,'within');
 assert.equal(check.canNotify,false);assert.equal(check.canTrade,false);
 assert.equal(contract.tencentQuoteCheck(row,at,2.35).comparison,'different');
 assert.equal(contract.tencentQuoteCheck(JSON.parse(JSON.stringify(row)),at),null);
 assert.equal(contract.providerQuoteEvidence(row,'volumeRatio',at),null);
 assert.equal(row.speed,null);assert.equal(row.mainInflow,null);
 for(const patch of [{receivedAt:at-10},{price:10},{code:'000002'},{quoteSource:'eastmoney'},{sourceConflict:true},{retracted:true}]){
  assert.equal(contract.tencentQuoteCheck({...row,...patch},at),null);
 }
 const report=speedCoverage(new Map([[row.code,row]]),{codes:new Set([row.code]),day:'2026-11-26'},at,new Set(),at-1500);
 assert.equal(report.tencentFieldCheck.ratioNumbers,1);
 assert.equal(report.byField.volumeRatio.usable,0);
 assert.equal(report.byField.speed.usable,0);
 assert.equal(report.byField.mainInflow.usable,0);
 assert.equal(report.byField.price.usable,1);
});
test('zero, missing, negative, invalid and conflicting Tencent candidates cannot change the price',async()=>{
 for(const [v,reported] of [['0',true],['',false],['-',false],['-2',false],['abc',false]]){
  const [r]=await fixture(wire('000001',at-1000,{49:v})).direct(['000001']);
  const probe=contract.tencentQuoteCheck(r,at);
  assert.equal(probe.reported,reported);assert.equal(probe.zero,v==='0');
  assert.equal(probe.limits,'unknown');assert.equal(r.price,8);
 }
 const [r]=await fixture(['1','2','1'].map(v=>wire('000001',at-1000,{49:v})).join('\n')).direct(['000001']);
 assert.equal(contract.tencentQuoteCheck(r,at),null);assert.equal(r.price,8);
 assert.notEqual(r.sourceConflict,true);
});

test('post-close field observations never renew live coverage or resurrect stale receipts',async()=>{
 const {createMarketBatchEvidence}=require('../src/core/market-batch-evidence');
 const close=Date.parse('2026-11-26T15:00:00+08:00'),end=close+150000;
 const [row]=await fixture(wire('000001',at-1000,{47:'10',48:'7',49:'1.2'})).direct(['000001']);
 const x=Symbol.for('fayo.tx.quoteCheck');
 const copy={...row,receivedAt:end-10,quoteAt:close,quoteFreshness:'stale',canTrade:false,canNotify:false,
  [x]:{...row[x],receivedAt:end-10,quoteAt:close}};
 const roster={day:'2026-11-26',codes:new Set(['000001']),sha256:'b'.repeat(64),receivedAt:at};
 const commit=rows=>createMarketBatchEvidence({clock:()=>end-500,active:()=>false}).commit(rows,'a'.repeat(64),end,roster).result;
 const r=commit([copy]);
 assert.equal(r.speedCoverage,null);assert.equal(r.base10m,null);assert.equal(r.canNotify,false);
 assert.equal(r.tencentFieldCheck?.ratioNumbers,1);
 assert.equal(commit([copy,copy]).tencentFieldCheck,undefined);
 assert.equal(commit([row]).tencentFieldCheck,undefined);
 assert.equal(commit([{...copy,quoteSourceConflict:true}]).tencentFieldCheck,undefined);
});
