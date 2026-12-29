'use strict';
// Synthetic wire payloads only. Both the original history adapter and
// receipt writer run against an injected transport and a private temp root.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
const {freezeResearchEvidenceBundle}=require('../src/core/research-evidence-bundle');
const {archiveBook,security}=require('../src/server/personal-daily-store');
const {loadInputs}=require('../src/selection/inputs');
const {attachLimits}=require('../src/selection/limit-input');
const {attachSupply,files}=require('../src/selection/supply');
const {dailyCoverage}=require('../src/selection/daily-coverage');
const {publication}=require('../src/selection/publication');
const {writeBatch}=require('./fixtures/personal-inputs.cjs');
const LA=require('../learnall'),ZP=require('../ztpre');
const day='2026-12-25',code='600000',name=security(code).name;
const clock=t=>Date.parse(day+'T'+t+'+08:00'),now=clock('16:00:00'),at=clock('15:18:00');
const dates=archiveBook(now).dates.slice(-95);
function workspace(t){
 t.mock.timers.enable({apis:['Date'],now});
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'personal-supply-'));
 t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
 writeBatch(root,clock('15:00:02'),{amount:10400000,amountUnit:'CNY',amountMethod:'reported',
  volume:10000,volumeUnit:'lots',sharesPerLot:100,turnover:4,open:10,high:10.5,low:9.9});
 return root;
}
async function save(root,{symbol=code,adapt=()=>{},adjust=()=>{},receivedAt=at}={}){
 const klines=dates.map(date=>date===day?
  date+',10,10.4,10.5,9.9,10000,10400000,6,4,0.4,4':
  date+',10,10,10.1,9.9,10000,10000000,2,0,0,4');
 const json={rc:0,data:{code:symbol,name:security(symbol).name,market:1,klines}};
 adapt(json.data);
 const raw=Buffer.from(JSON.stringify(json));
 const history=await fetchPublicStockHistory({symbol,provider:'eastmoney',historyDays:95},
  {now:()=>receivedAt,requestJson:async()=>({raw,status:200})});
 assert.equal(history.status,'observed-unverified');
 const ref={source:history.provider,receivedAt,url:history.provenance.requestUrl,
  byteLength:raw.length,sha256:history.rawHash};
 const packet={symbol,provider:history.provider,priceBasis:history.priceBasis,decisionAt:now-100,
  observationHash:'a'.repeat(64),trigger:'manual-research',sourceRefs:[ref],history:Object.fromEntries(
    ['status','provider','source','priceBasis','retrievedAt','sourceTimestamp','units','attempts','rawHash',
     'finality','completeness'].map(k=>[k,history[k]]))};
 adjust(packet);
 const dir=path.join(root,files[1]),file=path.join(dir,ref.sha256+'.json');
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 fs.writeFileSync(file,raw,{mode:0o600});
 const bundle=freezeResearchEvidenceBundle(path.join(root,files[0]),packet);
 return {file,ref,bundle};
}
function read(root,time=now){
 const S=attachLimits(loadInputs(root,time),root,time);
 return attachSupply({...S,klines:new Map()},root,time);
}
test('private daily response and separate close feed original dated models, not a real-time or complete result',async t=>{
 const root=workspace(t),{ref,bundle}=await save(root);
 const S=read(root),k=S.klines.get(code);
 assert.ok(k);
 assert.deepEqual([k.code,k.name,k.rows.length,k.receivedAt,k.sourceAt,k.volumeUnit,k.amountUnit],
  [code,name,95,at,null,'shares','CNY']);
 assert.equal(k.rawHash,ref.sha256);
 assert.equal(k.evidenceHash,bundle.hash);
 assert.equal(k.researchOnly,true);assert.equal(k.canNotify,false);
 const last=k.rows.at(-1);
 assert.deepEqual([last.close,last.pct,last.volume,last.amount,last.turnover],[10.4,4,1000000,10400000,4]);
 assert.equal(k.floatCap,undefined);
 assert.equal(S.quotes.get(code)?.floatCap,1e10);
 assert.equal(S.quotes.get(code).quoteAt,clock('15:00:02')-1500);
 S.dailyCoverageComplete=dailyCoverage(S,now);
 assert.equal(S.dailyCoverageComplete,false);
 const features=LA.extractFeatures(k.rows,94,{limitPct:10,code,name});
 S.model={...LA.freshDb(),n:200,hits:40,hitsZt:20,updatedAt:at,rules:{zt:{},up3:{}}};
 S.model.stat['S:0:'+LA.binIdx(0,features[LA.DIMS[0].key])]=[100,30,15];
 S.ztModel={...ZP.newDb(),n:200,zt:20,hit:40,baseZt:0.1,baseHit:0.2,updatedAt:at};
 const {view,steadyUp}=publication(S,now);
 for(const id of ['scan','ztpre']){
  const pool=view.pools.find(p=>p.id===id);
  assert.equal(pool.status,'partial',id);
  assert.equal(pool.count,null);
  assert.deepEqual(pool.items.map(r=>r.code),[code]);
  const [row]=pool.items;
  assert.deepEqual([row.sourceAt,row.receivedAt,row.canNotify,row.canRecommend,row.learningEligible],
    [null,at,false,false,false]);
 }
 assert.equal(steadyUp.items.length,0);
 assert.equal(steadyUp.count,null);
 const annotations=require('../src/selection/research').researchSummary(S,view,now);
 assert.equal(annotations.evaluated+annotations.insufficient,36);
 assert.ok(annotations.matches[0]?.ids.includes('ma_trend'));
 const replayed=require('../src/selection/research').researchSummary(structuredClone(S),view,now);
 assert.deepEqual(replayed,{evaluated:0,matches:[],insufficient:36});
});

test('worker sees first receipt before the next, rereads damage, restart and a later withdrawal',async t=>{
 const root=workspace(t),{file}=await save(root);
 const {scan}=require('../src/selection/scan');
 const a=scan(root,now);
 assert.equal(a.view.coverage.completeDaily,false);
 assert.ok(a.view.coverage.warnings.some(w=>w.includes('1 份未复权日线')));
 assert.equal(a.steadyUp.scope,1);
 assert.equal(a.steadyUp.screened,0);
 await save(root,{symbol:'600007'});
 assert.equal(scan(root,now).steadyUp.scope,2);
 assert.equal(scan(root,now).steadyUp.scope,2);
 const bytes=fs.readFileSync(file);
 fs.appendFileSync(file,' ');
 assert.deepEqual([...read(root).klines.keys()],['600007']);
 fs.writeFileSync(file,bytes);
 fs.chmodSync(file,0o644);
 assert.equal(read(root).klines.has(code),false);
 fs.chmodSync(file,0o600);
 assert.equal(read(root).klines.size,2);
 await save(root,{adjust:x=>{x.history.revoked=true;}});
 assert.deepEqual([...read(root).klines.keys()],['600007']);
 assert.equal(read(root,now+86400000).klines.size,0);
});

test('failure to bind original units, source, basis, clock, calendar or price does not leave a usable candidate',async t=>{
 const root=workspace(t);
 const cases=[
  {adjust:x=>x.history.units.volume='lots'},
  {adjust:x=>x.history.units.amount='USD'},
  {adjust:x=>x.history.sourceTimestamp=at},
  {adjust:x=>x.history.attempts[0].supplierFinalityConfirmed=true},
  {adjust:x=>x.history.rawHash='b'.repeat(64)},
  {adjust:x=>x.history.imported=true},
  {adjust:x=>x.sourceRefs.push({...x.sourceRefs[0],url:'https://invalid.local/'})},
  {adjust:x=>x.sourceRefs[0].url=x.history.attempts[0].requestUrl=x.sourceRefs[0].url.replace('fqt=0','fqt=1')},
  {adapt:d=>d.klines.splice(13,1)},
  {adapt:d=>d.klines[7]=d.klines[6]},
  {adapt:d=>d.klines[7]=d.klines[7].replace('10000000','1000000000')},
  {adapt:d=>d.klines[7]=d.klines[7].replace('2,0,0,4','2,-,0,4')},
  {adapt:d=>d.klines[7]=d.klines[7].replace('2,0,0,4','2,4,0,4')},
  {adapt:d=>d.klines[7]=d.klines[7].replace('2,0,0,4','2,0,0,-')},
  {adapt:d=>d.name='另一证券'},
  {receivedAt:clock('15:09:59')}
 ];
 for(const [i,opts] of cases.entries()){
  const where=path.join(root,'case-'+i);
  await save(where,opts);
  assert.equal(read(where).klines.size,0,'case '+i);
 }
});

test('missing or mismatched closing quote cannot supply float capital. No fallback around a damaged original',async t=>{
 const root=workspace(t);
 await save(root);
 const S=attachLimits(loadInputs(root,now),root,now),q=S.stocks.find(x=>x.code===code);
 const attempt=(stocks,klines=new Map())=>attachSupply({...S,stocks,klines},root,now);
 assert.equal(attempt([q]).quotes.get(code).floatCap,q.floatCap);
 for(const change of [{floatCap:null,mktcap:200e8},{floatCapUnit:'USD'},{floatCapConflict:true},
  {amount:1},{preClose:10.1},{price:10.5},{pct:0},{turnover:8},{volume:5},
  {tradeDate:'2026-12-24'},{quoteAt:clock('14:59:59')},{receivedAt:now},{suspended:true},
  {priceBasis:'qfq'},{quoteSource:'fixture'},{name:'错名'},{withdrawn:true}]){
  assert.equal(attempt([{...q,...change}]).quotes.has(code),false,JSON.stringify(change));
 }
 assert.equal(attempt([q,q]).quotes.has(code),false);
 const dir=path.join(root,'.kline_cache');
 fs.mkdirSync(dir,{mode:0o700});
 fs.writeFileSync(path.join(dir,code+'.json'),'{',{mode:0o600});
 assert.equal(attempt([q]).klines.size,0);
 assert.equal(attempt([q]).quotes.size,0);
});
