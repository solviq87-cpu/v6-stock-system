'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {createHash}=require('node:crypto');
const {runHistoryTick,readHistoryStatus}=require('../src/strategy/history-receipt-backfill');
const {createHistoryBackfillBudget,POLICY}=require('../src/strategy/history-backfill-budget');
const {readEvents}=require('../src/core/research-workspace-store');
const {acquireAccountGuard}=require('../src/core/account-process-lock');
const at=Date.parse('2026-12-11T18:15:00+08:00');
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dat-tick-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 let now=at;t.mock.method(Date,'now',()=>now);
 const bytes=fs.readFileSync(path.resolve(__dirname,'../../docs/validation/fayo-strategy-comparison-20261128/source-receipt.json'));
 const receiptHash=createHash('sha256').update(bytes).digest('hex'),task={symbol:'600000',receiptHash};
 const plan={schemaVersion:1,provider:'sina',paused:false,dailyLimit:4,from:'2026-06-04',to:'2026-12-01',tasks:[task,task]};
 const write=()=>fs.writeFileSync(path.join(root,'plan.json'),JSON.stringify(plan),{mode:0o600});
 write();
 const file=path.join(root,receiptHash+'.json');
 return {root,plan,write,file,bytes,advance:n=>now+=n,run:()=>runHistoryTick(root)};
}
test('single offline slot, bounded cold start, restart, durable projection and duplicate suppression',async t=>{
 const x=setup(t);
 assert.equal((await x.run()).status,'awaiting-evidence');
 fs.writeFileSync(x.file,x.bytes,{mode:0o600});
 const fd=acquireAccountGuard(path.join(x.root,'history-tick'));
 try{await assert.rejects(x.run(),{lockCode:'ACCOUNT_BUSY'});}finally{fs.closeSync(fd);}
 assert.equal((await x.run()).status,'cold-start-or-batch-cooldown');
 x.advance(POLICY.bootstrapDelayMs);
 const result=await x.run();assert.equal(result.status,'archived');assert.equal(result.continuousThrough,'2026-11-27');
 assert.equal(result.unknown,122);
 assert.equal((await x.run()).status,'idle');
 const rows=readEvents(path.join(x.root,'projections'));
 assert.equal(rows.length,1);assert.equal(rows[0].data.months.length,4);
 assert.equal(rows[0].data.timeframes.frames[1].status,'closed');
 assert.equal(rows[0].data.archiveHash,readEvents(path.join(x.root,'receipts'))[0].hash);
});
test('pause, daytime isolation, disabled budget and mismatched bytes',async t=>{
 const x=setup(t);fs.writeFileSync(x.file,'{}',{mode:0o600});
 x.plan.paused=true;x.write();assert.equal((await x.run()).status,'paused');
 x.plan.paused=false;x.plan.dailyLimit=0;x.write();assert.equal((await x.run()).status,'paused');
 x.plan.dailyLimit=5;x.write();x.advance(-8*3600000);assert.equal((await x.run()).status,'paused');
 assert.ok(!fs.existsSync(path.join(x.root,'offline-budget.json')));
 x.advance(8*3600000);await x.run();x.advance(POLICY.bootstrapDelayMs);
 await assert.rejects(x.run(),/身份/);assert.equal((await x.run()).status,'batch-cooldown');
 x.advance(POLICY.minIntervalMs);assert.equal((await x.run()).status,'code-cooldown-or-empty');
 assert.equal(readEvents(path.join(x.root,'receipts')).length,0);
});
test('crashed reservations count toward three attempts per immutable input',t=>{
 const x=setup(t),file=path.join(x.root,'budget.json'),code='600000';
 const taskKeys=new Map([[code,'a'.repeat(64)]]);
 const reserve=()=>createHistoryBackfillBudget({file}).reserve([code],{taskKeys,targetDate:'2026-12-11'}).codes;
 assert.deepEqual(reserve(),[]);
 for(let i=0;i<3;i++){x.advance(POLICY.failureDelayMs);assert.deepEqual(reserve(),[code]);}
 x.advance(POLICY.failureDelayMs);assert.deepEqual(reserve(),[]);
 assert.equal(createHistoryBackfillBudget({file}).reserve([code],{taskKeys,targetDate:'2026-12-12'}).reason,'task-attempts-exhausted');
 taskKeys.set(code,'b'.repeat(64));assert.deepEqual(reserve(),[code]);
});
test('latest local receipt follows closed sessions, repairs holes and retains the prior result',async t=>{
 const x=setup(t);
 const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
 const symbol='600000',provider='eastmoney',from='2026-12-09',knownAt='2026-12-01T00:00:00Z';
 const master={symbol,knownAt,from,through:'2026-12-11',eligible:true,source:'test',
  securityMaster:{listedOn:'2000-01-01',delistedOn:null,knownAt,availableAt:knownAt,board:'main',isST:false,suspended:false,
   source:'test',dataVersion:'v1',limitPct:10,priceBasis:'unadjusted',corporateActionStatus:'none',actionIds:[],
   feeVersion:'v1',evidenceHash:'b'.repeat(64)}};
 Object.assign(x.plan,{provider,from,to:'last-closed',tasks:[{symbol,follow:true,universeHistory:[master]}]});x.write();
 async function input(dates){
  const raw=JSON.stringify({rc:0,data:{code:symbol,market:1,klines:dates.map(d=>[d,10,10,10,10,1,1000,1,1,1,1].join(','))}});
  const r=await fetchPublicStockHistory({symbol,provider},{requestJson:async()=>({raw})});
  fs.writeFileSync(path.join(x.root,symbol+'.json'),JSON.stringify(r),{mode:0o600});
 }
 const before=readHistoryStatus(x.root).rows[0];
 assert.equal(before.status,'awaiting-evidence');assert.equal(before.expectedWithoutReceipt.length,3);
 assert.equal(before.confirmedMissing,null);
 await input([from,'2026-12-11']);await x.run();x.advance(POLICY.bootstrapDelayMs);
 const first=await x.run();assert.deepEqual(first.missing,['2026-12-10']);
 x.advance(POLICY.minIntervalMs);await input(['2026-12-10']);
 assert.equal(readHistoryStatus(x.root).rows[0].status,'pending');
 const next=await x.run();assert.deepEqual(next.restored,first.missing);assert.equal(next.continuousThrough,'2026-12-11');
 const rows=readEvents(path.join(x.root,'projections'));assert.equal(rows.length,2);
 assert.deepEqual(readHistoryStatus(x.root).rows[0].restored,first.missing);
 assert.equal(rows[1].data.priorResultHash,first.resultHash);assert.deepEqual(rows[0].data.missing,first.missing);
 fs.unlinkSync(path.join(x.root,'receipts','000002.json'));
 await assert.rejects(x.run(),/缺少对应原件/);
});
test('a bad local follow file cannot starve another stock or conceal its own refusal',async t=>{
 const x=setup(t);
 x.plan.tasks.unshift({symbol:'600001',follow:true});x.write();
 fs.writeFileSync(x.file,x.bytes,{mode:0o600});
 fs.writeFileSync(path.join(x.root,'600001.json'),'{}',{mode:0o600});
 fs.chmodSync(path.join(x.root,'600001.json'),0o644);
 assert.equal((await x.run()).status,'cold-start-or-batch-cooldown');
 x.advance(POLICY.bootstrapDelayMs);
 assert.equal((await x.run()).code,'600000');
 assert.deepEqual(readHistoryStatus(x.root).rows.map(r=>r.status),['invalid-evidence','projected']);
 assert.deepEqual((await x.run()).missingFiles,[{code:'600001',reason:'invalid-evidence'}]);
 assert.equal(JSON.parse(fs.readFileSync(path.join(x.root,'offline-budget.json'))).attempted,1);
});

async function staged(t){
 const x=setup(t);
 const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
 const symbol='600000',provider='eastmoney',from='2026-12-09',gap='2026-12-10',to='2026-12-11',knownAt='2026-12-01T00:00:00Z';
 const master={symbol,knownAt,from,through:to,eligible:true,source:'test',
  securityMaster:{listedOn:'2000-01-01',delistedOn:null,knownAt,availableAt:knownAt,board:'main',isST:false,suspended:false,
   source:'test',dataVersion:'v1',limitPct:10,priceBasis:'unadjusted',corporateActionStatus:'none',actionIds:[],
   feeVersion:'v1',evidenceHash:'b'.repeat(64)}};
 async function input(dates,ago,close){
  const raw=JSON.stringify({rc:0,data:{code:symbol,market:1,klines:dates.map(d=>[d,10,close,11,10,1,1020,0,0,0,0].join(','))}});
  const r=await fetchPublicStockHistory({symbol,provider},{now:()=>at-ago,requestJson:async()=>({raw})});
  const bytes=Buffer.from(JSON.stringify(r)),id=createHash('sha256').update(bytes).digest('hex');
  fs.writeFileSync(path.join(x.root,id+'.json'),bytes,{mode:0o600});
  return {bytes,id};
 }
 const first=await input([from,to],1000,11),repair=await input([gap,to],2000,10);
 const task={symbol,receiptHash:first.id,universeHistory:[master]};
 Object.assign(x.plan,{provider,from,to,tasks:[task]});x.write();
 await x.run();x.advance(POLICY.bootstrapDelayMs);
 const result=await x.run();assert.deepEqual(result.missing,[gap]);
 x.advance(POLICY.minIntervalMs);
 return {...x,gap,task,first,repair,result,input,rows:()=>readEvents(path.join(x.root,'projections')),status:()=>readHistoryStatus(x.root).rows[0]};
}
test('pick only confirmed local repairs and reproject even after moving the original delivery file',async t=>{
 const x=await staged(t);
 fs.unlinkSync(path.join(x.root,x.first.id+'.json'));
 x.task.repairs={'2026-12-09':x.repair.id};x.write();
 assert.equal((await x.run()).status,'idle');
 x.task.repairs[x.gap]=x.repair.id;x.write();
 assert.equal(x.status().repairDate,x.gap);
 const repaired=await x.run();
 assert.deepEqual(repaired.restored,[x.gap]);
 assert.equal(x.status().continuousThrough,'2026-12-11');
 assert.equal(x.status().resultHash,repaired.resultHash);
 assert.equal(x.rows().length,2);assert.equal(x.rows()[1].data.priorResultHash,x.result.resultHash);
 assert.equal((await x.run()).status,'idle');
});
test('crash between receipt and projection invalidates idle; original raw bytes already committed suffice',async t=>{
 const x=await staged(t);
 const {archiveHistoryReceipt}=require('../src/core/history-receipt-projection');
 const save=await archiveHistoryReceipt({root:path.join(x.root,'receipts'),bytes:x.repair.bytes});
 fs.unlinkSync(path.join(x.root,x.first.id+'.json'));
 assert.equal(x.status().status,'pending');
 const next=await x.run();assert.deepEqual(next.restored,[x.gap]);
 assert.equal(x.rows().at(-1).data.seriesHead,save.archiveHash);
 assert.equal((await x.run()).status,'idle');
 fs.unlinkSync(path.join(x.root,'receipts','000002.json'));
 assert.throws(()=>x.status(),/缺少对应原件/);
 await assert.rejects(x.run(),/缺少对应原件/);
});
test('a repair for the wrong date cannot mutate the chain',async t=>{
 const x=await staged(t);
 x.task.repairs={[x.gap]:(await x.input(['2026-12-11'],0,10)).id};x.write();
 await assert.rejects(x.run(),/缺口/);
 assert.equal(x.rows().length,1);
 assert.equal(readEvents(path.join(x.root,'receipts')).length,1);
});
test('an unreadable receipt is bounded, redacted and does not monopolize the next slot',async t=>{
 const x=setup(t);
 x.plan.tasks.unshift({symbol:'600001',follow:true});x.write();
 fs.writeFileSync(x.file,x.bytes,{mode:0o600});
 fs.writeFileSync(path.join(x.root,'600001.json'),'sensitive-invalid-bytes',{mode:0o600});
 await x.run();x.advance(POLICY.bootstrapDelayMs);
 await assert.rejects(x.run(),/^Error: 证据输入不是合法JSON$/);
 x.advance(POLICY.minIntervalMs);assert.equal((await x.run()).code,'600000');
 const budget=JSON.parse(fs.readFileSync(path.join(x.root,'offline-budget.json')));
 assert.equal(budget.attempted,2);assert.equal(budget.items['600001'].reservations,1);
});
test('repair index stays capped and never drives requests for uninferred gaps or absent files',async t=>{
 const x=await staged(t);
 x.task.repairs={[x.gap]:'f'.repeat(64)};x.write();
 assert.deepEqual((await x.run()).missingFiles,[{code:x.task.symbol,date:x.gap,reason:'repair-unavailable'}]);
 x.task.repairs[x.gap]=x.first.id;x.write();
 assert.equal((await x.run()).missingFiles[0].reason,'repair-mismatch');
 x.task.repairs[x.gap]=x.repair.id;x.task.universeHistory=[];x.write();
 assert.equal((await x.run()).unknown,3);x.advance(POLICY.minIntervalMs);
 assert.equal((await x.run()).status,'idle');
 assert.equal(readEvents(path.join(x.root,'receipts')).length,1);
 for(const repairs of [null,[],{[x.gap]:'../invalid'},{'2026-12-12':x.repair.id}]){
  x.task.repairs=repairs;x.write();await assert.rejects(x.run(),/补缺索引/);
 }
 x.plan.from='2026-01-01';
 x.task.repairs=Object.fromEntries(Array.from({length:61},(_,i)=>[new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),x.repair.id]));
 x.write();await assert.rejects(x.run(),/补缺索引/);
});

test('interrupted stages count toward the data archive limit without deleting any earlier evidence',async t=>{
 const x=setup(t);
 fs.writeFileSync(x.file,x.bytes,{mode:0o600});await x.run();x.advance(POLICY.bootstrapDelayMs);
 const dir=path.join(x.root,'receipts');fs.mkdirSync(dir,{mode:0o700});
 for(let n=0;n<8;n++)fs.writeFileSync(path.join(dir,'.stage-'+String(n).padStart(24,'0')),'pending',{mode:0o600});
 await assert.rejects(x.run(),/暂存/);
 assert.equal(fs.readdirSync(dir).filter(n=>n.startsWith('.stage-')).length,8);
 assert.equal(readEvents(dir).length,0);assert.equal(readEvents(path.join(x.root,'projections')).length,0);
});
test('a stage symlink cannot supply archive content or consume unchecked disk',async t=>{
 const x=setup(t);
 fs.writeFileSync(x.file,x.bytes,{mode:0o600});await x.run();x.advance(POLICY.bootstrapDelayMs);
 const dir=path.join(x.root,'projections');fs.mkdirSync(dir,{mode:0o700});
 fs.symlinkSync(x.file,path.join(dir,'.stage-'+'a'.repeat(24)));
 await assert.rejects(x.run(),/暂存/);
 assert.equal(readEvents(dir).length,0);assert.equal(readEvents(path.join(x.root,'receipts')).length,1);
 assert.deepEqual(fs.readFileSync(x.file),x.bytes);
});
