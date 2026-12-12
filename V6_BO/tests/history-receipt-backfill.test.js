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
