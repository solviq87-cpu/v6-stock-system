'use strict';
// SYS02. Replay original receipt clocks unchanged. Controlled wall-clock
// boundaries only, never a live session, and deliberately no network adapter.
process.env.TZ='Asia/Shanghai';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const server=require.resolve('../server.js'),source=fs.readFileSync(server,'utf8');
const realRequire=require('node:module').createRequire(server);
const history=fs.readFileSync(path.join(process.env.FAYO_DATA_ROOT,'fayo-history/2026-12-18.json'));
const {stocks,date,universeSize}=JSON.parse(history).snapshot;
const received=Math.max(...stocks.map(s=>s.receivedAt));
const version=crypto.createHash('sha256').update(history).digest('hex');
let now,calls=0,probes=0,release,entered;
const at=str=>Date.parse(str+':00+08:00');
const original=Object.freeze([]),model={};
const S={stocks:[],stocksVersion:version,stocksAt:received,learn:{paths:{}},candidatePool:original,klines:new Map()};
const ctx=vm.createContext({S,require:realRequire,process:{env:{}},Date:class extends Date{
 constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}
},refreshAllStocks(){calls++;throw Error('unexpected network');},isContinuousTrading:()=>false,
 dataTradeDay:async()=>{probes++;entered();return new Promise(r=>{release=r;});},
 laDb:()=>model,LA_DB:model});
const cut=key=>{const i=source.indexOf(key);assert(i>=0);return source.slice(i,source.indexOf('\n}\n',i)+2);};
vm.runInContext([source.slice(source.indexOf('const MARKET_HOLIDAYS ='),source.indexOf('function isTradeDay(d)')),
 cut('function isTradeDay(d)'),cut('function marketDisplaySession('),cut('async function rebuildPool(')].join('\n'),ctx);
async function run(){
 const closed=['2026-10-02T10:00','2026-12-19T10:00','2026-12-21T09:14','2026-12-21T11:30','2026-12-21T12:59','2026-12-21T15:41'];
 for(const stamp of closed){
  now=at(stamp);
  assert.equal((await ctx.rebuildPool({follow:true})).reason,'CANDIDATE_WINDOW_CLOSED');
 }
 S.stocks=stocks;
 now=at('2026-12-21T10:00');
 const prior=await ctx.rebuildPool();
 assert.equal(prior.reason,'CANDIDATE_SNAPSHOT_DAY');
 // Today's transport cannot bless Friday's quotes as Monday's data.
 const {publicationQuote}=require('../src/core/quote-observation-view');
 const {candidateLease}=require('../src/core/candidate-scan-flight');
 const admitted=stocks.filter(s=>publicationQuote(s,'2026-12-21',at('2026-12-21T15:20'))).length;
 assert.equal(admitted,0);
 const boundaries=[['09:29','09:30'],['11:29','11:30'],['14:56','14:57'],['14:59','15:00'],['15:40','15:41'],['10:10','10:09']];
 for(const [from,to] of boundaries){
  const a=at('2026-12-18T'+from),b=at('2026-12-18T'+to);
  const lease=candidateLease(ctx.marketDisplaySession,a);
  assert(lease.current(a));assert(!lease.current(b));assert(!lease.current(a));
 }
 // A delayed probe and its queued successor lose publication authority.
 // Control receipt of the container only. Original rows remain unchanged.
 now=at('2026-12-21T11:29');S.stocksAt=now;
 const gate=new Promise(r=>{entered=r;});
 const first=ctx.rebuildPool();await gate;
 const queued=ctx.rebuildPool({follow:true});
 now=at('2026-12-21T13:00');release('2026-12-21');
 const results=(await Promise.all([first,queued])).map(r=>r.reason);
 assert.deepEqual(results,['CANDIDATE_SCAN_INPUT_CHANGED','CANDIDATE_WINDOW_CLOSED']);
 assert.equal(calls,0);assert.equal(probes,1);assert.equal(S.candidatePool,original);
 assert(!S.candidateScanReceipt&&!S.flow5d&&!S.klines.size);
 const {createCloseScanRuntime}=require('../src/server/close-scan-runtime');
 let selected=date;
 const runtime=createCloseScanRuntime({directory:path.join(process.env.FAYO_DATA_ROOT,'fayo-history'),
  histories:process.env.V6_CLOSE_HISTORY_DIR.split(path.delimiter),dayOf:()=>selected,
  priorDayOf:()=>'2026-12-17',sectorsOf:()=>JSON.parse(fs.readFileSync(process.env.FAYO_SECTOR_FILE))});
 let scan;
 try{
  const deadline=Date.now()+90000;
  while(!(scan=runtime.read())&&Date.now()<deadline)await new Promise(r=>setTimeout(r,100));
  assert(scan&&scan.day===date);
  selected=null;assert.equal(runtime.read(),null);
  selected=date;assert.equal(runtime.read(),null);
  assert.throws(()=>runtime.chart('688049',date,scan.snapshotId),/批次已变更/);
 }finally{runtime.close();}
 const page=JSON.parse(fs.readFileSync(process.argv[2]));
 assert(scan.snapshotId===page.snapshot&&page.day===date&&page.marketFrozen&&page.snapshot===page.readback);
 fs.writeFileSync(process.argv[3],JSON.stringify({task:'SYS02',previous:'fayo-1149-close-workers.json',
  date,version,universeSize,observed:stocks.length,received,admitted,prior:prior.reason,closed,boundaries,results,
  retiredSnapshot:scan.snapshotId,probes,networkCalls:calls,unchanged:true,page,scope:'真实历史、隔离页面与受控时钟，未进行自然盘中验证'},null,2)+'\n',{flag:'wx'});
}
run().catch(e=>{console.error(e);process.exitCode=1;});
