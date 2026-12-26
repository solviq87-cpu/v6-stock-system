'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2],'V6_BO');
const price=require(root+'/src/core/a-share-price-limit'),history=require(root+'/src/core/public-stock-history'),life=require(root+'/src/core/security-lifecycle-evidence'),identity=require(root+'/src/strategy/kline-bar-validation');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const values={ids:['MD02','MD18','SYS04','STR09','04.b'],exchange:'SZSE',line:2945,day:'2026-12-25',code:'302132',preClose:52.80,close:54.10,expected:{board:'chinext',exchange:'SZSE',rateBp:2000,upper:6336,lower:4224},sourceChecksums:{},historyCalls:[],results:{}};
for(const name of ['server.js','src/core/a-share-price-limit.js','src/core/security-lifecycle-evidence.js','src/core/public-stock-history.js','src/core/public-stock-status-evidence.js','src/core/stock-observation-research.js'])values.sourceChecksums[name]=sha(fs.readFileSync(root+'/'+name));
(async()=>{
 for(const code of ['302132','301639','302133','3021321']){
  const observed=values.results[code]={board:price.boardOf(code),historySymbol:history.isPublicAshareSymbol(code)};
  try{observed.exchange=identity.aShareIdentity(code).exchange}catch(e){observed.exchangeError=e.message}
  observed.limit=price.exactLimitPrices({code,asOf:values.day,preClose:values.preClose,st:false});
  try{observed.lifecycle=life.readSecurityLifecycleEvidence({symbol:code,root:path.join(root,'_not_a_journal_')}).status}catch(e){observed.lifecycleError=e.message}
  try{
   const r=await history.fetchPublicStockHistory({symbol:code,provider:'tencent'},{requestJson:async target=>{
    values.historyCalls.push(new URL(target).searchParams.get('param').split(',')[0]);throw new Error('offline check')
   }});
   observed.historyStatus=r.status
  }catch(e){observed.historyError=e.message}
 }
 const ok=values.results['302132'];
 assert.equal(ok.exchange,'SZSE');
 assert.equal(values.results['301639'].board,'chinext');
 for(const code of ['302133','3021321'])assert(!values.results[code].board&&!values.results[code].historySymbol);
 if(process.argv[3]==='patched'){
  assert.equal(ok.board,'chinext');assert(ok.historySymbol);assert(values.historyCalls.includes('sz302132'));
  assert.equal(ok.limit.limitUpCents,6336);assert.equal(ok.limit.limitDownCents,4224);assert.equal(ok.lifecycle,'no-qualified-evidence');
 }else{
  assert.equal(ok.board,null);assert.equal(ok.historySymbol,false);assert(!values.historyCalls.includes('sz302132'));assert.equal(ok.limit.reason,'unsupported-code');assert.equal(ok.historyError,'A股代码无效');assert.equal(ok.lifecycleError,'证券生命周期查询参数无效');
 }
 console.log(JSON.stringify(values,null,2));
})().catch(error=>{console.error(error);process.exitCode=1})
