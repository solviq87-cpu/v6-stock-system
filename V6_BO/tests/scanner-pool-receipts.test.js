'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const server = require.resolve('../server.js');
const source = fs.readFileSync(server, 'utf8');
function body(name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}
function fixture() {
  const db = { n: 5, ver: 6 };
  const S = { klines: new Map() };
  const receipts = [], published = [];
  const ctx = vm.createContext({
    S, require: require('node:module').createRequire(server),
    A: { isJunkName: () => true }, SCAN_YIELD_EVERY: 10, KLINE_CACHE: 'unused',
    fs: { existsSync: () => true, readdirSync: () => [...S.klines.keys()].map(code => code + '.json') },
    dataTradeDay: async () => '2026-03-11', isTradeDay: d => d.getDay() === 3,
    stockPoolObservationAuthority() {}, laDb: () => db, zpDb: () => db,
    LA_DB: db, ZP_DB: db, _tsBusy: false, _zpBusy: false, _tsProg: {},
    taskSet: (_, r) => receipts.push(r), tsProgSet: r => receipts.push(r), zpProgSet: r => receipts.push(r),
    LEARNALL:{}, skipWhy:key=>key, skipAdd() {}, freezePublishedPickRows() {}, publishIndependentScanObservations: id => published.push(id),
    outN: (_, n) => n, outWhy() {}, console
  });
  vm.runInContext(body('dailyScanReceipt')+'\n'+body('scanDayReader') + '\n' + body('basisOf'), ctx);
  return { ctx, published, receipts };
}
const rows = Array.from({ length: 40 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 2, 11 - 39 + i)).toISOString().slice(0, 10),
  high: 11, low: 9, open: 10, close: 10, volume: 100, pct: 0
}));
const snapshot = { code: '600000', name: 'ST样本', rows };
test('settled daily evidence rejects conflicts and incomplete bars while preserving compact dates', () => {
  const read = fixture().ctx.scanDayReader();
  const run = (patch, last = {}) => read({ ...snapshot, rows: [...rows.slice(0,-1), { ...rows.at(-1), ...last }], ...patch }, '600000');
  assert.equal(run({}), '2026-03-11');
  assert.equal(run({}, { date: '20260311' }), '2026-03-11');
  for (const patch of [{ code:'600001' }, { simulated:true }, { receivedAt:Date.now()+100000 }, { frequency:'1w' }])
    assert.equal(run(patch), null);
  for (const last of [{ pct:null }, { suspended:true }, { volume:0 }, { date:'2999-01-01' },
    { date:'2026-03-10' }, { date:'2026-02-30' }, { high:9 }, { complete:false }, { revoked:true }])
    assert.equal(run({}, last), null);
});
for (const [name, slot] of [['scanZtPre','ztPre'], ['scanTrendUniverse','trendScan'], ['scanSteadyUp','steadyUp']]) {
  test(name + ' retains prior result when unjudged and publishes an evaluated empty board', async () => {
    const {ctx, published, receipts} = fixture();
    const scan = vm.runInContext('(async ' + body(name) + ')', ctx);
    const old = ctx.S[slot] = [{code:'600001'}];
    for (const input of [null, { ...snapshot, withdrawn:true }]) {
      if (input) ctx.S.klines.set(snapshot.code,input);
      assert.equal((await scan()).ok, false);
      assert.equal(receipts.at(-1).ok, false);
      assert.equal(ctx.S[slot], old);
      assert.equal(published.length, 0);
    }
    ctx.S.klines.set(snapshot.code, snapshot);
    assert.equal((await scan()).ok, true);
    assert.equal(ctx.S[slot].length, 0);
    assert.equal(ctx.S[slot + 'Basis'].freshN, 1);
    assert.deepEqual(published,[slot]);
  });
}
test('model changed during scan cannot publish old trend ranking', async () => {
  const {ctx,published} = fixture();
  ctx.S.klines.set(snapshot.code,snapshot);
  ctx.dataTradeDay = async () => { ctx.LA_DB = { n: 20 }; return '2026-03-11'; };
  const scan = vm.runInContext('(async ' + body('scanTrendUniverse') + ')',ctx);
  assert.match((await scan()).error,/模型已更换/);
  assert.equal(published.length,0);
});
for (const [name,slot] of [['scanZtPre','ztPre'],['scanTrendUniverse','trendScan'],['scanSteadyUp','steadyUp']]) {
  test(name+' rejects a same-size roster replacement while awaiting data',async()=>{
    const {ctx,published}=fixture();
    const old=ctx.S[slot]=[{code:'600002'}];
    ctx.S.stocks=[snapshot];
    ctx.S.klines.set(snapshot.code,snapshot);
    ctx.dataTradeDay=async()=>{ctx.S.stocks=[{...snapshot,name:'已改变'}];return '2026-03-11';};
    const scan=vm.runInContext('(async '+body(name)+')',ctx);
    assert.equal((await scan()).ok,false);
    assert.equal(ctx.S[slot],old);
    assert.equal(published.length,0);
  });
}
test('security metadata refreshes together and ambiguous names cannot fall through to stale pools',()=>{
  const code='600000',a={code,name:'甲',floatCap:100,listedDate:20230101};
  const S={stocks:[a],trendScan:[a]};
  const start=source.indexOf('let _ldIdx =');
  const read=vm.runInNewContext(source.slice(start,source.indexOf('A.setNoLimitFn',start))+
    body('nameOfCode')+'\n'+body('floatCapOf')+'\ncode=>[nameOfCode(code),floatCapOf(code),listedDateOf(code)]',{S,missingOf:()=>0});
  assert.deepEqual([...read(code)],['甲',100,20230101]);
  S.stocks=[{code,name:'乙',floatCap:200,listedDate:20240101}];
  assert.deepEqual([...read(code)],['乙',200,20240101]);
  S.stocks[0]=a; S.stocksVersion=1;
  assert.deepEqual([...read(code)],['甲',100,20230101]);
  S.stocks.push(a);
  assert.deepEqual([...read(code)],['',0,0]);
});
test('partial prediction is not zero lift and an unknown board cannot clear an existing one',async()=>{
  const {ctx,published}=fixture();
  ctx.S.klines.set(snapshot.code,snapshot);
  Object.assign(ctx.A,{isJunkName:()=>false,limitPctOf:()=>10,isNearLimitUp:()=>false,limitUpStreak:()=>0,trendHygiene:()=>({}),trendVerdict:()=>({})});
  ctx.LEARNALL={extractFeatures:()=>({}),predictML:(_,__,target)=>target==='zt'?null:{p:.4,base:.3}};
  ctx.floatCapOf=()=>100;ctx.researchSnapshotFields=()=>({});ctx.laWhy=()=>'';
  const scan=vm.runInContext('(async '+body('scanTrendUniverse')+')',ctx);
  const [row]=(await scan()).top;
  assert.deepEqual([row.ztP,row.lift,row.upP],[null,null,40]);
  ctx.LEARNALL.predictML=()=>null;
  assert.equal((await scan()).ok,false);
  assert.equal(ctx.S.trendScan[0],row);
  assert.equal(published.length,1);
});
for (const [name,slot] of [['scanZtPre','ztPre'],['scanSteadyUp','steadyUp']]) {
  test(name+' cannot declare zero when all readable rows excluded and another lacks evidence',async()=>{
    const {ctx,published}=fixture();
    const old=ctx.S[slot]=[{code:'600002'}];
    ctx.S.klines.set(snapshot.code,snapshot);
    ctx.S.klines.set('600001',{...snapshot,code:'600001',rows:rows.slice(-5)});
    const scan=vm.runInContext('(async '+body(name)+')',ctx);
    assert.match((await scan()).error,/未判定/);
    assert.equal(ctx.S[slot],old);
    assert.equal(published.length,0);
  });
}
test('manual and scheduled shape ingestion share one writer and recover from failure',async()=>{
  let n=0;
  const ctx=vm.createContext({ingestSettledShapes:async()=>{if(++n===1)throw Error('disk');return n;}});
  vm.runInContext('let ztInFlight=null;'+body('runZtpreIngest'),ctx);
  const first=ctx.runZtpreIngest();
  assert.equal(first,ctx.runZtpreIngest());
  await assert.rejects(first,/disk/);
  assert.equal(await ctx.runZtpreIngest(),2);
});
