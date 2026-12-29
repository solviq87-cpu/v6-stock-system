'use strict';
// Offline miniature exchange archives, never live market data.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {readRoster}=require('../src/selection/ranked-roster');
const {dailyCoverage}=require('../src/selection/daily-coverage');
const {loadInputs}=require('../src/selection/inputs');
const {scanSteadyUp}=require('../src/server/personal-steady');
const {security,archiveBook}=require('../src/server/personal-daily-store');
const {writeBatch,write}=require('./fixtures/personal-inputs.cjs');
const day='2026-12-02',at=hm=>Date.parse(day+'T'+hm+':00+08:00'),now=at('15:35');
function verifiedRoster(t){
 // Reuse the existing, unmodified three-exchange worksheet generator.
 const file=fs.readFileSync(path.join(__dirname,'product-market-scope.test.js'),'utf8').replace(/\r\n/g,'\n');
 const prepare=file.match(/const prepare=String\.raw\x60([\s\S]*?)\n\x60;/)[1];
 assert.equal(createHash('sha256').update(prepare).digest('hex'),'b17055665c0b93ae49d22ea32008872027dc52eb0e1a2e3728cfdd32dd9dbdc8');
 const app=fs.mkdtempSync(path.join(os.tmpdir(),'personal-coverage-'));
 const root=path.join(app,'data','exchange-roster');
 t.after(()=>fs.rmSync(app,{recursive:true,force:true}));
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 const script=path.resolve(__dirname,'../scripts/exchange-roster.py');
 execFileSync(process.env.V6_MODEL_PYTHON||'python3',['-I','-B','-c',prepare,script,root,day],{stdio:'inherit'});
 for(const file of fs.readdirSync(path.join(root,day)))fs.chmodSync(path.join(root,day,file),0o600);
 const roster=readRoster(root,day,{privateOnly:true});
 assert.equal(roster?.identity.verifiedMembership,true);
 assert.equal(roster.codes.size,5);
 return {app,roster};
}
function series(code,name){
 const rows=['2026-11-30','2026-12-01',day].map(date=>({
  date,open:10,high:10.1,low:9.9,close:10,volume:1e6,pct:0,amount:1e7
 }));
 return {code,name,rows,priceBasis:'unadjusted',volumeUnit:'shares',amountUnit:'CNY',
  source:'eastmoney',sourceAt:at('15:00'),receivedAt:at('15:18')};
}
test('daily coverage needs replayed membership and one same-day settled receipt per listed security',t=>{
 const {roster}=verifiedRoster(t);
 const klines=new Map([...roster.names].map(([code,name])=>[code,series(code,name)]));
 const S={day,roster,klines,dailyCoverageComplete:false};
 const copy=structuredClone(klines);
 assert.equal(dailyCoverage(S,now),true);
 assert.deepEqual(klines,copy);
 assert.equal(S.dailyCoverageComplete,false);
 const cloned={...roster,names:roster.names,boards:roster.boards};
 for(const patch of [{roster:null},{roster:cloned},{imported:true},{synthetic:true},{day:'2026-12-01'}])
  assert.equal(dailyCoverage({...S,...patch,dailyCoverageComplete:true},now),false);
 assert.equal(dailyCoverage(S,now+86400000),false);
 const code='920001',k=klines.get(code),rows=k.rows;
 const missing=new Map(klines);missing.delete(code);
 const extra=new Map(klines);extra.set('920002',series('920002','额外'));
 const swapped=new Map(extra);swapped.delete(code);
 for(const other of [missing,extra,swapped])
  assert.equal(dailyCoverage({...S,klines:other,dailyCoverageComplete:true},now),false);
 function reject(patch){
  const changed=new Map(klines).set(code,{...k,...patch});
  assert.equal(dailyCoverage({...S,klines:changed,dailyCoverageComplete:true},now),false,JSON.stringify(patch));
 }
 for(const patch of [{code:'600000'},{name:'丁'},{exchange:'SSE'},{source:null},{source:'WB122'},
   {src:'other'},{imported:true},{mock:true},{priceBasis:'qfq'},{adjust:'qfq'},{volumeUnit:null},
   {amountUnit:'USD'},{price:11},{sourceAt:null},{sourceAt:at('14:59')},{sourceAt:at('15:19')},
   {receivedAt:now+1},{receivedAt:at('15:10')-1},{sourceTimestamp:at('15:01')},{validUntil:now},
   {complete:false},{revoked:true},{sourceReceipt:{status:'withdrawn'}},{rows:rows.slice(0,-1)},
   {rows:[rows[0],rows[2]]},{rows:[...rows,rows[2]]}])reject(patch);
 for(const change of [{code:'600000'},{name:'错名'},{pct:null},{volume:0},{volumeUnit:'lots'},{close:12},{sourceAt:now},
   {source:'csv'},{finalized:false},{observedAt:at('15:09')},{period:'5m'},{quality:{synthetic:true}}])
  reject({rows:[...rows.slice(0,-1),{...rows[2],...change}]});
 const listed=roster.listedDates.get(code);
 roster.names.set(code,'替换');
 reject({name:'替换'});
 roster.names.set(code,k.name);
 roster.listedDates.set(code,'2020-01-01');
 assert.equal(dailyCoverage(S,now),false);
 roster.listedDates.set(code,listed);
 assert.equal(dailyCoverage(S,now),true);
 roster.changes={status:'differences-pending'};
 assert.equal(dailyCoverage(S,now),false);
});
test('a later roster can identify the daily close without changing an earlier market publication',t=>{
 const {app}=verifiedRoster(t);
 const early=writeBatch(app,at('09:01'));
 const S=loadInputs(app,now);
 assert.equal(S.stocksAt,early.at);
 assert.equal(S.roster,null);
 const {dailyRoster}=S;
 assert.equal(dailyRoster.receivedAt,at('09:01'));
 const klines=new Map([...dailyRoster.names].map(([code,name])=>[code,series(code,name)]));
 assert.equal(dailyCoverage({...S,klines},now),true);
 assert.equal(loadInputs(app,early.at).dailyRoster,null);
 writeBatch(app,at('10:01'));
 const later=loadInputs(app,now);
 assert.equal(later.dailyRoster,later.roster);
 const code='600000',name=dailyRoster.names.get(code);
 const k=series(code,name),bar=k.rows[0];
 k.rows=archiveBook(now).dates.slice(-25).map((date,i)=>{
  const close=i<22?10:10+(i-21)/10;
  return {...bar,date,open:close,close,high:close+.1,low:close-.1,pct:i<22?0:+(10/(close-.1)).toFixed(2),
   amount:close*bar.volume};
 });
 k.floatCap=50e8;
 const run=(dailyRoster,name=k.name)=>scanSteadyUp({day,now,dailyRoster,snapshots:[{...k,name}]});
 const pinned=security(code).name;
 assert.notEqual(name,pinned);
 assert.equal(run().count,null);
 assert.equal(run(dailyRoster,pinned).count,null);
 assert.equal(run({...dailyRoster,names:dailyRoster.names,boards:dailyRoster.boards},pinned).count,null);
 const result=run(dailyRoster);
 assert.equal(result.count,1);
 assert.equal(result.items[0].name,name);
 assert.equal(result.items[0].canNotify,false);
 assert.equal(result.items[0].canRecommend,false);
 // Drive the same private-file bridge, producer and publication as the
 // worker. An omitted non-winner still invalidates the published count.
 const {scan}=require('../src/selection/scan');
 const read=()=>scan(app,now).view.pools.find(p=>p.id==='steady');
 for(const [symbol,row] of klines){
  const rows=k.rows.map(({date})=>({...bar,date}));
  write(app,'.kline_cache/'+symbol+'.json',{...row,rows,floatCap:k.floatCap});
 }
 writeBatch(app,at('09:01'));
 const empty=read();
 assert.deepEqual([empty.status,empty.count,empty.items],['complete',0,[]]);
 write(app,'.kline_cache/'+code+'.json',k);
 const complete=read();
 assert.deepEqual([complete.status,complete.count,complete.items[0]?.signalId],['complete',1,result.items[0].signalId]);
 fs.unlinkSync(path.join(app,'.kline_cache','920001.json'));
 const partial=read();
 assert.deepEqual([partial.status,partial.count,partial.items[0]?.signalId],['partial',null,result.items[0].signalId]);
});
