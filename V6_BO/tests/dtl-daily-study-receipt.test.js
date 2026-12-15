'use strict';
// Explicitly synthetic provider responses; original business predicates are
// replaced with a sentinel. No historical study, labels or external requests run.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {createRequire}=require('node:module'),{execFileSync}=require('node:child_process');
const filename=path.resolve(__dirname,'../docs/validation/digital-twin-20261211/daily-archive-study.cjs');
const nativeRequire=createRequire(filename),source=fs.readFileSync(filename,'utf8');
const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
const observedAt=Date.parse('2026-12-12T07:00:00Z');
async function syntheticReceipt(){
 const day=Array.from({length:40},(_,i)=>[new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10),'10','10','10.2','9.8','10000']);
 const raw=Buffer.from(JSON.stringify({code:0,msg:'',data:{sh600000:{day}}}));
 const value=await fetchPublicStockHistory({symbol:'600000',provider:'tencent',historyDays:120},{now:()=>observedAt,requestJson:async()=>({raw})});
 assert.equal(value.status,'observed-unverified');return value;
}
function controller(){
 let businessCalls=0;const module={exports:{}};
 function requireIsolated(id){
  if(id.endsWith('/native-technical-pattern-evidence'))return {createTechnicalPatternWindow:()=>{businessCalls++;throw Error('SYNTHETIC_BUSINESS_BOUNDARY');}};
  if(id.endsWith('/research-pattern-candidates'))return {projectResearchPatternCandidates:()=>{throw Error('unexpected predicate execution');}};
  if(id.endsWith('/ohlc-volatility-research'))return {ohlcVolatilityResearch:()=>{throw Error('unexpected volatility execution');}};
  if(id==='../../../myrules')return {evaluateOne:()=>{throw Error('unexpected formal predicate execution');},DEFAULTS:{}};
  return nativeRequire(id);
 }
 vm.runInNewContext(source,{require:requireIsolated,module,exports:module.exports,__filename:filename,__dirname:path.dirname(filename),Buffer,console,process},{filename});
 return {main:module.exports.main,calls:()=>businessCalls};
}
const mutations=[
 ['normalized prices',r=>{r.stock.bars.at(-1).close=11;r.stock.bars.at(-1).high=11.2;}],
 ['normalized security',r=>{r.stock.symbol='600001';}],
 ['normalized volume',r=>{r.stock.bars.at(-1).volume*=100;}],
 ['declared volume units',r=>{r.units.volume='lots';}],
 ['provenance receipt clock',r=>{r.provenance.firstObservedAt-=86400000;}]
];
for(const [name,mutate]of mutations)test('daily study rejects changed '+name+' with unchanged raw bytes before business or output',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-raw-input-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const r=await syntheticReceipt(),oldHash=r.rawHash;mutate(r);assert.equal(r.rawHash,oldHash);
 const input=path.join(folder,'synthetic-input.json'),output=path.join(folder,'result');fs.writeFileSync(input,JSON.stringify(r),{mode:0o600});
 const c=controller(),head=execFileSync('git',['rev-parse','HEAD'],{cwd:path.resolve(__dirname,'../..'),encoding:'utf8'}).trim();
 await assert.rejects(async()=>c.main([input,output,head]));
 assert.equal(c.calls(),0,'mismatched normalized evidence reached the business boundary');
 assert.equal(fs.existsSync(output),false,'invalid evidence must not publish even a study plan');
});
test('a valid canonical synthetic receipt reaches the existing business boundary',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-valid-input-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const input=path.join(folder,'synthetic-input.json'),output=path.join(folder,'result');fs.writeFileSync(input,JSON.stringify(await syntheticReceipt()),{mode:0o600});
 const c=controller(),head=execFileSync('git',['rev-parse','HEAD'],{cwd:path.resolve(__dirname,'../..'),encoding:'utf8'}).trim();
 await assert.rejects(async()=>c.main([input,output,head]),/SYNTHETIC_BUSINESS_BOUNDARY/);
 assert.equal(c.calls(),1);assert.equal(fs.existsSync(path.join(output,'plan.json')),true);
});
test('daily study retains its original 30MiB input contract when canonical metadata exceeds 1MiB',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-size-contract-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const r=await syntheticReceipt();r.syntheticResearchNote='x'.repeat(1024*1024);
 const input=path.join(folder,'synthetic-input.json'),output=path.join(folder,'result');fs.writeFileSync(input,JSON.stringify(r),{mode:0o600});
 assert.ok(fs.statSync(input).size>1024*1024);
 const c=controller(),head=execFileSync('git',['rev-parse','HEAD'],{cwd:path.resolve(__dirname,'../..'),encoding:'utf8'}).trim();
 await assert.rejects(async()=>c.main([input,output,head]),/SYNTHETIC_BUSINESS_BOUNDARY/);
 assert.equal(c.calls(),1,'valid receipt must not be silently reduced to DAT default input capacity');
});
test('DAT keeps its 1MiB default while a bounded explicit caller can retain its original input policy',async()=>{
 const {verifyHistoryReceipt}=require('../src/core/history-receipt-projection');
 const r=await syntheticReceipt();r.syntheticResearchNote='x'.repeat(1024*1024);const bytes=Buffer.from(JSON.stringify(r));
 await assert.rejects(verifyHistoryReceipt(bytes),/大小/);
 const result=await verifyHistoryReceipt(bytes,{maxBytes:30*1024*1024});assert.equal(result.symbol,'600000');
 const tiny=Buffer.from(JSON.stringify(await syntheticReceipt()));
 for(const maxBytes of [0,-1,1.5,30*1024*1024+1,'30MiB'])await assert.rejects(verifyHistoryReceipt(tiny,{maxBytes}),/限额/);
});

test('original daily study optional private market evidence is validated before output or business predicates',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-private-market-contract-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const input=path.join(folder,'synthetic-input.json'),output=path.join(folder,'result'),market=path.join(folder,'market.json');
 fs.writeFileSync(input,JSON.stringify(await syntheticReceipt()),{mode:0o600});
 fs.writeFileSync(market,JSON.stringify({schemaVersion:1,mode:'wrong',researchOnly:true,canTrade:false}),{mode:0o600});
 const c=controller(),head=execFileSync('git',['rev-parse','HEAD'],{cwd:path.resolve(__dirname,'../..'),encoding:'utf8'}).trim();
 await assert.rejects(async()=>c.main([input,output,head,market]),/收盘研究原件合同无效/);
 assert.equal(c.calls(),0);assert.equal(fs.existsSync(output),false);
});
