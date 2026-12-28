'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createV6MatchesSnapshotStore}=require('../src/core/v6-matches-snapshot');

const mk=(n)=>Array.from({length:n},(_,i)=>({
  code:String(100000+i).padStart(6,'0'), name:'标的'+i,sector:'测试板块',
  price:10+i/100,pct:1,score:40,hit:[{id:'1',text:'真实返回条件一'},{id:'2',text:'真实返回条件二'}]
}));

test('all 250 matching stocks and every hit remain accessible through pinned read-only pages',()=>{
  const store=createV6MatchesSnapshotStore();
  assert.equal(store.page().status,'not-ready');
  const at=1794299400000;
  const input=mk(250).map(row=>({...row,quoteAt:at-2,receivedAt:at-1,quoteSource:'tencent'}));
  const {counts}=require('../src/core/candidate-scan-coverage').quantUniverse([],at);
  Object.assign(counts,{receivedRows:5300,evaluated:5300,stockSnapshotAt:at,stockSnapshotVersion:'f'.repeat(64)});
  const p=store.publish({items:input,asOf:at,totalScanned:5300,board:'all',evidence:{hotSectorsReady:true,scanCoverage:counts}});
  assert.equal(p.ok,true);
  let cursor='',codes=[],count=0,firstSnapshot=null,rounds=0;
  do{
    const a=store.page({limit:37,cursor});
    assert.equal(a.ok,true);
    assert.equal(a.totalStocks,250);
    assert.equal(a.totalSignals,500);
    assert.equal(a.totalScanned,5300);
    assert.equal(a.scope,'quant-picks-six-rules');
    assert.equal(a.completeForScope,true);
    assert.equal(a.liveCertified,false);
    if(!firstSnapshot)firstSnapshot=a.snapshotId;
    assert.equal(a.snapshotId,firstSnapshot);
    codes.push(...a.items.map(x=>x.code));count+=a.items.reduce((n,x)=>n+x.hit.length,0);
    cursor=a.nextCursor||'';rounds++;
    assert.ok(rounds<10);
    if(!a.hasMore)break;
  }while(true);
  assert.equal(codes.length,250);
  assert.equal(new Set(codes).size,250);
  assert.equal(count,500);
  assert.equal(cursor,'');
});
test('pagination is never silently mixed across two snapshots',()=>{
  const s=createV6MatchesSnapshotStore();
  s.publish({items:mk(170),asOf:1794299400000,totalScanned:5800,board:'all'});
  const p=s.page({limit:50});
  assert.equal(p.hasMore,true);
  s.publish({items:mk(160),asOf:1794299460000,totalScanned:5700,board:'all'});
  const stale=s.page({limit:50,cursor:p.nextCursor});
  assert.equal(stale.ok,false);
  assert.equal(stale.status,'snapshot-changed');
});
test('reject invalid data, malicious cursors and unsupported board without replacing current snapshot',()=>{
  const s=createV6MatchesSnapshotStore();
  const base=s.publish({items:mk(2),asOf:1794299400000,totalScanned:10,board:'all'});
  assert.equal(base.ok,true);
  const bad=[{items:mk(1),asOf:1794299400001,totalScanned:100,board:'main'},
    {items:mk(1).concat(mk(1)),asOf:1794299400001,totalScanned:100,board:'all'},
    {items:mk(8001),asOf:1794299400001,totalScanned:100,board:'all'},
    {items:mk(1),asOf:0,totalScanned:100,board:'all'}];
  bad.forEach(args=>assert.equal(s.publish(args).ok,false));
  const p=s.page();assert.equal(p.snapshotId,base.snapshotId);
  for(const cursor of ['../etc/passwd','abc','!!!',Buffer.from(base.snapshotId+':9999999').toString('base64url')])
    assert.equal(s.page({limit:1,cursor}).ok,false);
  for(const limit of [0,-1,101,1.5,NaN,'5'])assert.equal(s.page({limit}).ok,false);
});
test('freezes projected data and refuses forged sensitive fields',()=>{
  const s=createV6MatchesSnapshotStore(),rows=mk(1);
  rows[0].accountId='PRIVATE_ACCOUNT';rows[0].token='SECRET';rows[0].hit[0].text='证据甲';
  s.publish({items:rows,asOf:1794299400000,totalScanned:1,board:'all'});
  rows[0].hit[0].text='事后篡改';
  const item=s.page().items[0];
  assert.equal(item.hit[0].text,'证据甲');
  assert.equal(item.token,undefined);
  assert.equal(item.accountId,undefined);
  assert.ok(Object.isFrozen(item));
  assert.ok(Object.isFrozen(item.hit));
});

test('source timestamps remain unknown and scope is never promoted to all strategies or full market',()=>{
  const s=createV6MatchesSnapshotStore(),rows=mk(2);
  rows[0].quoteAt=1794299300000;rows[0].quoteSource='fixture-vendor';
  rows[1].receivedAt=1794299400000;
  assert.equal(s.publish({items:rows,asOf:1794299400000,totalScanned:1,board:'all'}).ok,false);
  assert.equal(s.publish({items:rows,asOf:1794299400000,totalScanned:10,board:'all',evidence:{hotSectorsReady:false}}).ok,true);
  const page=s.page();
  assert.equal(page.items[0].quoteAt,1794299300000);assert.equal(page.items[0].quoteSource,'fixture-vendor');
  assert.equal(page.items[1].quoteAt,null);assert.equal(page.items[1].quoteSource,null);
  assert.equal(page.coverage.candidateUniverse,'server-available-stocks');
  assert.equal(page.coverage.rule5,'not-evaluated');assert.equal(page.coverage.fullMarketCertified,false);
  assert.equal(page.coverage.allStrategyEngines,false);assert.ok(Object.isFrozen(page.coverage));
});

test('optional public completed-scan archive restores every paginated match after cold restart',t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-all-matches-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'snapshot.json'),first=createV6MatchesSnapshotStore({file}),input=mk(140);
  input[0].token='NEVER_PERSIST';input[0].accountId='NEVER_PERSIST';input[0].quoteAt=1794299300000;
  first.publish({items:input,asOf:1794299400000,totalScanned:5000,board:'all',evidence:{hotSectorsReady:true}});
  const oldCursor=first.page({limit:100}).nextCursor;
  const second=createV6MatchesSnapshotStore({file}),page=second.page({limit:100});
  assert.equal(page.ok,true);assert.equal(page.asOf,1794299400000);assert.equal(page.totalStocks,140);
  assert.equal(page.items[0].quoteAt,1794299300000);assert.equal(page.coverage.rule5,'available');
  assert.equal(second.page({limit:100,cursor:page.nextCursor}).items.length,40);
  assert.equal(second.page({limit:100,cursor:oldCursor}).status,'snapshot-changed');
  assert.equal(fs.statSync(file).mode&0o777,0o600);assert.doesNotMatch(fs.readFileSync(file,'utf8'),/NEVER_PERSIST/);
});

test('corrupt or future persisted all-matches data fails closed without exposing parser contents',t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-all-matches-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'snapshot.json');
 for(const text of ['private BROKEN',JSON.stringify({schemaVersion:1,asOf:Date.now()+86400000,rows:mk(1),totalScanned:1})]){
  fs.writeFileSync(file,text);const errors=[],store=createV6MatchesSnapshotStore({file,onError:code=>errors.push(code)});
  assert.equal(store.page().status,'not-ready');assert.deepEqual(errors,['v6-matches-display-snapshot-read']);
 }
});

test('all-matches pages bind the frozen stock batch to its Shanghai day, never the read clock',()=>{
 const store=createV6MatchesSnapshotStore(),at=Date.parse('2026-12-17T10:12:23+08:00');
 const {counts}=require('../src/core/candidate-scan-coverage').quantUniverse([],at);
 const items=mk(3).map(row=>({...row,quoteSource:'tencent',quoteAt:at-2000,receivedAt:at-1000}));
 const input={items,asOf:at+100,totalScanned:3,board:'all',evidence:{scanCoverage:{...counts,receivedRows:3,evaluated:3,stockSnapshotAt:at}}};
 assert.equal(store.publish(input).ok,true);
 const a=store.page({limit:2});
 assert.equal(a.snapshotDay,'2026-12-17');
 assert.equal(store.page({limit:2,cursor:a.nextCursor}).snapshotDay,a.snapshotDay);
 for(const patch of [{quoteAt:at-86400000},{receivedAt:at+2000},{quoteAt:null}]){
  store.publish({...input,items:[...items.slice(0,2),{...items[2],...patch}]});
  assert.equal(store.page({limit:2}).snapshotDay,null);
 }
 store.publish({...input,evidence:{}});
 assert.equal(store.page().snapshotDay,null);
});

test('a late completion cannot rewind a newer six-rule page set or its persisted archive',t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-matches-late-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'public.json'),store=createV6MatchesSnapshotStore({file});
 const input={board:'all',totalScanned:3,asOf:1794299400000,items:mk(3)};
 assert.equal(store.publish(input).ok,true);
 const first=store.page({limit:1}),bytes=fs.readFileSync(file);
 const older=store.publish({...input,asOf:input.asOf-86400000,items:[]});
 assert.equal(older.ok,false);
 const withdrawn=store.publish({...input,asOf:input.asOf+1,items:[]},()=>false);
 assert.equal(withdrawn.status,"withdrawn");
 assert.equal(store.page({cursor:first.nextCursor}).snapshotId,first.snapshotId);
 assert.deepEqual(fs.readFileSync(file),bytes);
 assert.equal(createV6MatchesSnapshotStore({file}).page().asOf,input.asOf);
});

test('six-rule page clocks reject earlier source batches even after later processing',()=>{
 const store=createV6MatchesSnapshotStore(),at=Date.parse('2026-12-17T10:12:23+08:00');
 const {counts}=require('../src/core/candidate-scan-coverage').quantUniverse([],at);
 const publish=(asOf,stockSnapshotAt)=>store.publish({board:'all',totalScanned:3,asOf,items:mk(3),
  evidence:{scanCoverage:{...counts,receivedRows:3,evaluated:3,stockSnapshotAt}}});
 const first=publish(at+200,at);assert.equal(first.ok,true);
 assert.equal(publish(at+500,at-1000).ok,false);
 assert.equal(store.page().snapshotId,first.snapshotId);
});

test('malformed or repeated rule evidence never changes the active batch or its cursor',()=>{
 const store=createV6MatchesSnapshotStore(),args={items:mk(3),asOf:1794299400000,totalScanned:3,board:'all'};
 const published=store.publish(args),first=store.page({limit:1});
 for(const hit of [undefined,[{id:1,text:'a'},{id:'1',text:'b'}],[{id:7,text:'c'}],[{id:3,text:' '}],[],['none']]){
  assert.equal(store.publish({...args,items:[{...args.items[0],hit}]}).ok,false);
  assert.equal(store.page({cursor:first.nextCursor}).snapshotId,published.snapshotId);
 }
 const cursor=first.nextCursor;
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
 const alias=cursor.slice(0,-1)+alphabet[alphabet.indexOf(cursor.at(-1))+1];
 assert.equal(Buffer.from(alias,'base64url').toString(),Buffer.from(cursor,'base64url').toString());
 assert.equal(store.page({cursor:alias}).status,'invalid-cursor');
});

test('a finished match list does not certify missing inputs, legacy counters or contradictory receipts',async()=>{
 const {liveMatchPageIssue}=await import('../public/nova/close-scan-panel.mjs');
 const {quantUniverse,quantCoverage}=require('../src/core/candidate-scan-coverage');
 const at=1794299400000,{counts}=quantUniverse([],at);
 Object.assign(counts,{receivedRows:3,evaluated:1,outsideBoard:1,excludedByPolicy:1,
  stockSnapshotAt:at,stockSnapshotVersion:'e'.repeat(64)});
 const publish=(scanCoverage,hotSectorsReady=true)=>{
  const store=createV6MatchesSnapshotStore();
  const items=mk(1).map(row=>({...row,quoteAt:at-2,receivedAt:at-1,quoteSource:'tencent'}));
  assert.equal(store.publish({items,asOf:at,totalScanned:1,board:'all',evidence:{hotSectorsReady,scanCoverage}}).ok,true);
  return store.page();
 };
 const full=publish(counts);
 assert.equal(full.completeForScope,true);
 assert.equal(liveMatchPageIssue(full),null);
 for(const p of [publish(),publish(counts,false),publish({...counts,missingSector:undefined})]){
  assert.equal(p.matchListComplete,true);
  assert.equal(p.completeForScope,false);
  assert.equal(liveMatchPageIssue(p),null);
  assert.ok(liveMatchPageIssue({...p,completeForScope:true}));
 }
 for(const key of Object.keys(counts).filter(k=>(k.startsWith('missing')&&k!=='missingHistory')||k==='shortHistory')){
  assert.equal(publish({...counts,[key]:1}).completeForScope,false,key);
  assert.equal(quantCoverage({...counts,[key]:2},1,true),null,key);
  assert.ok(liveMatchPageIssue({...full,scanCoverage:{...full.scanCoverage,[key]:1}}),key);
 }
 assert.ok(liveMatchPageIssue({...full,matchListComplete:false}));
 assert.ok(liveMatchPageIssue({...full,scanCoverage:{...full.scanCoverage,receivedRows:4}}));
});

test('SYS42 store rejects modified rows and preserves unreadable files across a new in-memory batch',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {matchScopeText}=await import('../public/nova/close-scan-panel.mjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-matches-recovery-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'snapshot.json'),args={items:mk(3),asOf:1794299400000,totalScanned:3,board:'all'};
 const store=createV6MatchesSnapshotStore({file});
 store.publish(args);
 assert.match(matchScopeText(store.page()),/已保存/);
 const valid=fs.readFileSync(file),data=JSON.parse(valid);
 assert.equal(data.schemaVersion,2);
 const reopened=createV6MatchesSnapshotStore({file});
 assert.match(matchScopeText(reopened.page()),/重启后已核对/);
 data.rows[0].price+=1;
 const bad=JSON.stringify(data);
 fs.writeFileSync(file,bad);
 const errors=[],held=createV6MatchesSnapshotStore({file,onError:e=>errors.push(e)});
 assert.equal(held.page().archiveStatus,'read-failed');
 assert.equal(held.publish(args).ok,true);
 assert.equal(held.page().matchArchiveChecksum,undefined);
 assert.match(matchScopeText(held.page()),/保存失败/);
 assert.equal(fs.readFileSync(file,'utf8'),bad);
 assert.deepEqual(errors,['v6-matches-display-snapshot-read','v6-matches-display-snapshot-write']);
 fs.writeFileSync(file,valid);
 const legacy=JSON.parse(valid);
 legacy.schemaVersion=1;delete legacy.checksum;
 fs.writeFileSync(file,JSON.stringify(legacy));
 const old=createV6MatchesSnapshotStore({file});
 assert.match(matchScopeText(old.page()),/旧档恢复/);
 const trap=path.join(dir,'trap');
 fs.writeFileSync(trap,'untouched');
 fs.symlinkSync(trap,file+'.'+process.pid+'.tmp');
 old.publish({...args,asOf:args.asOf+1000});
 assert.equal(fs.readFileSync(trap,'utf8'),'untouched');
 assert.equal(createV6MatchesSnapshotStore({file}).page().archiveStatus,'restored');
});

test('SYS42 a stale writer never replaces an external revision discovered after startup',t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-matches-change-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'display.json'),args={items:mk(2),asOf:1794299400000,totalScanned:3,board:'all'};
 const first=createV6MatchesSnapshotStore({file}),cold=createV6MatchesSnapshotStore({file});
 first.publish(args);
 cold.publish(args);
 assert.equal(cold.page().archiveStatus,'save-failed');
 const old=createV6MatchesSnapshotStore({file});
 first.publish({...args,asOf:args.asOf+300});
 assert.equal(first.page().archiveStatus,'saved');
 old.publish({...args,asOf:args.asOf+100});
 assert.equal(old.page().archiveStatus,'save-failed');
 assert.equal(createV6MatchesSnapshotStore({file}).page().asOf,args.asOf+300);
 assert.deepEqual(fs.readdirSync(dir).sort(),['display.json','display.json.guard']);
 assert.equal(fs.statSync(file+'.guard').mode&0o077,0);
});
test('rank duration is inclusive, never renewed by page load or a contradictory receipt',async()=>{
 const {quantResearchClock,matchScopeText}=await import('../public/nova/close-scan-panel.mjs');
 const at=1794299400000,c={stockSnapshotAt:at,stockSnapshotVersion:'c'.repeat(64),baseResearchUntil:at+400000,
  quoteUse:'base-research-only',canTrade:false,canNotify:false,completeForScope:false};
 const p={scanCoverage:c,asOf:at+1000,completeForScope:true};
 assert.match(matchScopeText(p),/范围待核验/);
 assert.equal(quantResearchClock(p,c.baseResearchUntil).deadline,c.baseResearchUntil+1);
 assert.equal(quantResearchClock(p,c.baseResearchUntil+1).state,'expired');
 for(const patch of [{canTrade:true},{canNotify:true},{baseResearchUntil:at+600001},{stockSnapshotAt:null},{baseResearchUntil:null}]){
  assert.equal(quantResearchClock({...p,scanCoverage:{...c,...patch}},at+1001).state,'unknown');
 }
 assert.equal(quantResearchClock(p,at).state,'unknown');
 assert.equal(quantResearchClock({scanCoverage:{}},at),null);
});

test('FLOW03 saved list checksum survives restart without reviving the old cursor or leaking into a new scan',t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'matches-id-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'matches.json');
 const store=createV6MatchesSnapshotStore({file});
 const args={items:mk(3),asOf:1794299400000,totalScanned:3,board:'all'};
 const published=store.publish(args),first=store.page({limit:1});
 const {checksum,...body}=JSON.parse(fs.readFileSync(file));
 assert.equal(checksum,crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex'));
 assert.equal(first.snapshotId,published.snapshotId);
 for(const r of [published,first,store.page({limit:1,cursor:first.nextCursor})]){
  assert.equal(r.matchArchiveChecksum,checksum);
  assert.equal(r.archiveStatus,'saved');
 }
 const restored=createV6MatchesSnapshotStore({file});
 assert.equal(restored.page().matchArchiveChecksum,checksum);
 assert.equal(restored.page({cursor:first.nextCursor}).status,'snapshot-changed');
 assert.equal(restored.publish(args,()=>false).status,'withdrawn');
 assert.equal(restored.page().matchArchiveChecksum,checksum);
 const memory=restored.publish({...args,persist:false,asOf:args.asOf+1});
 assert.equal(memory.archiveStatus,'memory-only');
 assert.equal(memory.matchArchiveChecksum,undefined);
 assert.equal(restored.page().matchArchiveChecksum,undefined);
 assert.equal(createV6MatchesSnapshotStore({file}).page().matchArchiveChecksum,checksum);
});

test('SYS16 SYS42 two simultaneous first writers cannot both report durable success',t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
 const {execFileSync}=require('node:child_process');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'matches-first-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'display.json');
 const args={items:mk(3),asOf:1794299400000,totalScanned:3,board:'all'};
 const publishLater=()=>JSON.parse(execFileSync(process.execPath,['-e',`
   const store=require(process.argv[1]).createV6MatchesSnapshotStore({file:process.argv[2]});
   const result=store.publish(JSON.parse(process.argv[3]));
   process.stdout.write(JSON.stringify({result,page:store.page()}));
 `,require.resolve('../src/core/v6-matches-snapshot'),file,JSON.stringify({...args,asOf:args.asOf+1})],
 {encoding:'utf8',timeout:10000}));
 const first=createV6MatchesSnapshotStore({file});
 let second;
 // Pause after the original digest check, before first activation on disk.
 const rename=fs.renameSync;
 const hook=t.mock.method(fs,'renameSync',(src,target)=>{
   if(target===file)second=publishLater();
   return rename(src,target);
 });
 const original=first.publish(args);
 hook.mock.restore();
 assert.equal(original.archiveStatus,'saved');
 assert.equal(second.result.archiveStatus,'save-failed');
 assert.equal(second.page.asOf,args.asOf+1);
 assert.equal(second.page.matchArchiveChecksum,undefined);
 assert.equal(createV6MatchesSnapshotStore({file}).page().matchArchiveChecksum,original.matchArchiveChecksum);
 assert.equal(publishLater().result.archiveStatus,'saved');
 assert.equal(createV6MatchesSnapshotStore({file}).page().asOf,args.asOf+1);
});
