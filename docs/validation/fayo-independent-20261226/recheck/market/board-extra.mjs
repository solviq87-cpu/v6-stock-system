import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const req=createRequire(import.meta.url);
const cwd=path.resolve(process.argv[2],'V6_BO'), local=path.resolve(process.argv[3]),raw=path.resolve(process.argv[4]);
const proposed=process.argv[5]==='proposed';
const source=JSON.parse(fs.readFileSync(local+'/board-input.json'));
const {code,name,issueDate,last}=source;
const observed=Date.parse(source.tencentReceipt);
const sum=buf=>createHash('sha256').update(buf).digest('hex');
const hashes={};
const load=p=>{const k=cwd+'/'+p;hashes[p]=sum(fs.readFileSync(k));return p.endsWith('.mjs')?import(k):req(k);};
const core=p=>load('src/core/'+p+'.js');
const {requestFor}=core('hithink-history');
const {securityOf}=core('confirmed-position-projection');
const {projectSinaStocks}=core('e2-public-market-adapters');
const {projectBaoStockSecurityBasic}=core('e2-baostock-security-basic');
const {createRepairObservationReader}=load('src/server/repair-pattern-observation-reader.js');
const {buildReferenceStrategyStats}=load('src/ui/reference-strategy-stats.js');
const {createShortlineQuoteFallback}=load('src/research/shortline-quote-fallback.js');
const {createBreadthFallback}=load('src/research/shortline-breadth-fallback.js');
const {normalizeStockCode}=await load('public/nova/muse-code-normalize.mjs');
const {stockArchive}=await load('public/nova/c19-digest.mjs');
const {MOD050810_SPECS:{MD21}}=await load('public/nova/muse-semantics-mod050810.mjs');
const {fetchPublicStockHistory}=core('public-stock-history');
const {archiveRawEvidence}=core('stock-observation-research');
const {retainStockObservation}=core('stock-observation-store');
const {classifyRosterSegment}=await load('public/nova/muse-tencent-roster.mjs');
const archiveStock=c=>stockArchive({cut:observed,items:[],loaded:0,total:0},{code:c,raw:{exchange:'SZ',code:c}},c,observed);
const hcode=c=>{try{return requestFor(c,40,observed).thscode;}catch(e){return e.message;}};
const project=c=>projectSinaStocks([{code:c,name,symbol:'sz'+c,trade:last.close,changepercent:last.pct}],observed);
const bao=(c,ex='sz')=>projectBaoStockSecurityBasic({provider:'baostock',interface:'query_stock_basic',
 rows:[{code:ex+'.'+c,code_name:name,type:'1',status:'1',ipoDate:issueDate}],
 asOf:observed,receivedAt:Date.parse(source.rosterReceipt)});
const md21=MD21.check(MD21,{code,board:'chinext',volumeShares:last.volumeShares,
 claimedVolumeLots:last.volumeShares/100,claimedUnit:'lots'});
const check={
 normalized:normalizeStockCode(code),conflictingMarket:normalizeStockCode('sh'+code).status,
 rosterClass:classifyRosterSegment('sz'+code),
 stockNewsReadsCode:archiveStock(code)!==null,
 MD21:{ok:md21.ok,state:md21.state,reason:md21.reason,board:md21.computed?.board},
 positionIdentity:securityOf(code),conflictingExchange:securityOf(code,{type:'a-share',exchange:'SSE'}).settlement,
 hithinkRequestIdentity:hcode(code),basicRows:bao(code).rows.length,sectorRows:project(code).rows.length,
 strategyUnresolved:buildReferenceStrategyStats([{code,strategy:'rule14'}],observed).unresolvedRows
};
const calls=[];
const q=createShortlineQuoteFallback({request:async u=>{calls.push(new URL(u).hostname);throw Error('offline no network');},clock:()=>observed});
try{await q.readIntraday({secid:'0.'+code,day:last.day});}catch(e){check.rejectedMinuteCode=e.message;}
check.minuteCodePassedIdentity=calls.length>0;
const quoteAt=Date.parse(last.day+'T15:00:00+08:00');
const br=createBreadthFallback({clock:()=>observed,request:async()=>{throw Error('offline no network');}});
const b=await br({day:last.day,needAmount:false,state:{stocks:[{code,quoteSource:'tencent',price:last.close,pct:last.pct,
 quoteAt,receivedAt:observed,tradeDate:last.day}]}});
check.breadthCodeCount=b.coverage[0]?.observed??0;
const root=fs.mkdtempSync(path.join(os.tmpdir(),'repair-check-'));
try{
 const bytes=fs.readFileSync(raw+'/daily302132.json');
 const meta=JSON.parse(fs.readFileSync(raw+'/daily302132.json.meta'));
 assert.equal(sum(bytes),source.tencentSha);
 const hist=await fetchPublicStockHistory({symbol:code,provider:'tencent',historyDays:80},{
   now:()=>observed,requestJson:async target=>{assert.equal(target,meta.url);return {raw:bytes}}});
 assert.equal(hist.rawHash,source.tencentSha);
 assert.equal(hist.stock.bars.length,80);
 const context={sourceEvidence:hist.provenance,units:hist.units,
  rawEvidence:archiveRawEvidence(root,hist.rawEvidence),trigger:'manual-research'};
 const saved=retainStockObservation(root,{stock:hist.stock,observedAt:hist.retrievedAt,context});
 const reader=createRepairObservationReader({root});
 const r=reader.read(code);
 check.repairReader={bars:r?.rows?.length??0,archiveHash:saved?.observationHash??r?.observationHash??null,
  firstAvailable:r?.rows[0]?.date??null,lastAvailable:r?.rows.at(-1)?.date??null};
}finally{fs.rmSync(root,{recursive:true,force:true});}
const negative=[];
for(const c of ['302133','3021321','0302132']){
 assert.equal(archiveStock(c),null);
 assert.equal(bao(c).rows.length,0);
 assert.equal(project(c).rows.length,0);
 assert.equal(hcode(c),'HITHINK_INVALID_SYMBOL');
 assert.equal(securityOf(c).settlement,'unknown');
 assert(!normalizeStockCode(c).key);
 negative.push(c);
}
assert.equal(bao(code,'sh').rows.length,0);
assert.equal(stockArchive({cut:observed,items:[]},{code,raw:{exchange:'SH'}},code,observed),null);
assert.equal(check.conflictingExchange,'unknown');
console.log(JSON.stringify({proposed,hashes,source,
 scope:'Actual SZSE identity, current daily price, volume and turnover checks, plus 80 actual Tencent bars through the original repair archive reader. All other adapters receive isolated field tests of identity. The nominal 15:00 close in the breadth input serves only as a parser boundary. No provider, trading or push call.',
 check,negative},null,2));
assert.equal(check.normalized.key,proposed?'sz302132':null);
assert.equal(check.stockNewsReadsCode,proposed);
assert.equal(check.MD21.ok,proposed);
assert.equal(check.positionIdentity.settlement,proposed?'T+1':'unknown');
assert.equal(check.hithinkRequestIdentity,proposed?'302132.SZ':'HITHINK_INVALID_SYMBOL');
assert.equal(check.basicRows,+proposed);
assert.equal(check.sectorRows,+proposed);
assert.equal(check.strategyUnresolved,+!proposed);
assert.equal(check.minuteCodePassedIdentity,proposed);
assert.equal(check.breadthCodeCount,+proposed);
assert.equal(check.repairReader.bars,proposed?80:0);
