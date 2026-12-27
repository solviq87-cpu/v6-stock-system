'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const {
  createClosingCardSnapshot,
  beforeClose,
} = require('../src/core/closing-card-snapshot');
const at = (s) => Date.parse('2026-11-16T' + s + '+08:00'),
  day = '20261116';
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'closing-card-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let now = at('14:59:40');
  const file = path.join(root, 'cards.json'),
    errors = [];
  return {
    file,
    errors,
    set: (v) => (now = v),
    context: () => ({
      sourceDay: day,
      session: { day, trading: beforeClose(now) },
    }),
    open: () =>
      createClosingCardSnapshot({
        file,
        clock: () => now,
        onError: (e) => errors.push(e),
      }),
  };
}
const frame = (n) => ({
  pool: [{ code: '600001', price: n, quoteAt: at('14:59:30') }],
  global: [{ code: 'test', price: n }],
  dashboard: {
    rows: [{ code: '600001', price: n }],
    indices: [{ price: n }],
    counts: { candidates: n },
    pushes: { items: [{ title: 'private-push' }] },
  },
  paper: { cash: n },
  news: { items: [{ title: 'news-' + n }] },
  review: { date: day, value: n },
  yierList: [{ code: '600002', price: n }],
  lianbanList: [{ code: '600003', price: n }],
});
test('15:00 is a strict close boundary, including UTC-hosted market clocks', () => {
  for (const [s, want] of [
    ['09:14:59', false],
    ['09:15:00', true],
    ['11:31:00', false],
    ['13:00:00', true],
    ['14:59:59', true],
    ['15:00:00', false],
    ['15:40:00', false],
  ])
    assert.equal(beforeClose(at(s)), want, s);
});
test('same-day populated post-close changes cannot replace any saved market card; exceptions stay current', (t) => {
  const x = setup(t),
    s = x.open();
  s.project('state', frame(1), x.context());
  x.set(at('14:59:50'));
  s.project('state', frame(2), x.context());
  x.set(at('15:00:00'));
  const r = s.project('state', frame(99), x.context());
  assert.equal(r.pool[0].price, 2);
  assert.equal(r.dashboard.rows[0].price, 2);
  assert.equal(r.global[0].price, 2);
  assert.equal(r.review.value, 99);
  assert.equal(r.yierList[0].price, 99);
  assert.equal(r.lianbanList[0].price, 99);
  assert.equal(r.paper.cash, 99);
  assert.equal(r.news.items[0].title, 'news-99');
  assert.equal(r.dashboard.pushes.items[0].title, 'private-push');
  assert.equal(r.pool[0].quoteAt, at('14:59:30'));
  assert.equal(r.snapshotCapturedAt, at('14:59:50'));
  assert.equal(r.canTrade, false);
  assert.equal(r.canNotify, false);
});
test('post-close index uses later original observation while candidate evidence remains frozen', (t) => {
  const x=setup(t),s=x.open();
  const index=(price,time,extra={})=>({code:'1.000001',price,pct:-.5,quoteSource:'tencent-index',quoteAt:at(time),receivedAt:at(time),...extra});
  s.project('state',{...frame(1),dashboard:{indices:[index(3578.46,'14:59:30')]}},x.context());
  x.set(at('18:00:00'));
  const current={...frame(99),dashboard:{indices:[index(3584.58,'15:00:00')]}};
  const out=s.project('state',current,x.context());
  assert.equal(out.dashboard.indices[0].price,3584.58);
  assert.equal(out.dashboard.indices[0].quoteAt,at('15:00:00'));
  assert.equal(out.pool[0].price,1);
  assert.equal(out.dashboard.indices[0].canTrade,false);
  assert.equal(out.dashboard.indices[0].quoteStatus,'stale');
  assert.equal(out.dashboard.indices[0].quoteAgeMs,3*60*60*1000);
  assert.equal(current.dashboard.indices[0].canTrade,undefined,'input is not mutated');
  for(const bad of [[],[index(999,'14:00:00')],[index(999,'18:01:00')],
    [index(999,'15:00:00',{quoteSource:''})],[index(999,'15:00:00',{receivedAt:at('14:00:00')})],
    [index(999,'15:00:00',{quoteAt:null})],[index(999,'15:00:00',{price:NaN})]]) {
    const result=s.project('state',{dashboard:{indices:bad}},x.context());
    assert.equal(result.dashboard.indices[0].price,3578.46,'invalid/older current data preserves explicitly dated old observation');
  }
});
test('throttled last frame is fsynced at close and survives a new process/store', (t) => {
  const x = setup(t),
    s = x.open();
  s.project('state', frame(1), x.context());
  x.set(at('14:59:50'));
  s.project('state', frame(2), x.context());
  x.set(at('15:00:00'));
  s.flush(true);
  const r = x.open().project('state', frame(100), x.context());
  assert.equal(r.pool[0].price, 2);
  assert.equal(r.snapshotDay, day);
  const raw = fs.readFileSync(x.file, 'utf8');
  assert.doesNotMatch(
    raw,
    /private-push|paper|cash|news-1|news-2|yierList|lianbanList/,
  );
  assert.equal(fs.statSync(x.file).mode & 0o777, 0o600);
});
test('restoring an older mixed-scope fast-move cache discards its stock list', (t) => {
  const x = setup(t);
  fs.writeFileSync(x.file, JSON.stringify({schemaVersion:1,entries:{'state:all':{
    day,capturedAt:at('14:59:40'),value:{...frame(1),fastStockMoves:{items:[{code:'600009'}]}}
  }}}), {mode:0o600});
  x.set(at('15:00:00'));
  const result = x.open().project('state', frame(99), x.context());
  assert.equal(result.pool[0].price, 1);
  assert.equal(result.fastStockMoves, undefined);
  assert.equal(result.marketFastStockMoves, undefined);
});
test('pending computation crossing close cannot be remembered; force and nonempty recalculation do not bypass freeze', (t) => {
  const x = setup(t),
    s = x.open();
  s.remember(
    'intraday:all',
    { items: [{ code: '600001', price: 1 }], asOf: at('14:59:40') },
    x.context(),
  );
  x.set(at('15:00:00'));
  assert.equal(
    s.remember(
      'intraday:all',
      { items: [{ code: '600002', price: 99 }] },
      x.context(),
    ),
    false,
  );
  assert.equal(s.read('intraday:all').value.items[0].price, 1);
  assert.equal(s.read('intraday:gem'), null);
});
test('restored card rows recover their own dating metadata instead of borrowing a newer frame', (t) => {
  const x=setup(t),store=x.open(),friday=Date.parse('2026-11-13T14:58:00+08:00');
  const saved={...frame(1),pool:[{code:'600001',price:1,quoteAt:friday}],
    sectors:[{name:'合成板块'}],sectorsDay:'20261113'};
  store.project('state',saved,x.context());
  x.set(at('15:00:00'));
  const current={...frame(99),snapshotFieldDays:{pool:day,dashboard:day,sectors:day,ztReviewPool:day}};
  const restored=x.open().project('state',current,x.context());
  assert.equal(restored.snapshotDay,day);
  assert.equal(restored.snapshotFieldDays.pool,'20261113');
  assert.equal(restored.snapshotFieldDays.candidatePool,'20261113');
  assert.equal(restored.snapshotFieldDays.sectors,'20261113');
  assert.equal(restored.snapshotFieldDays.dashboard,null);
  assert.equal(restored.snapshotFieldDays.ztReviewPool,day,'unrestored review evidence keeps its own date');
});
test('unknown and prior-session quote days cannot seed a purported current-session snapshot', (t) => {
  const x = setup(t),
    s = x.open();
  for (const sourceDay of ['', '20261113', '20261117'])
    assert.equal(
      s.remember(
        'quant:all',
        { items: [{ code: '600001' }] },
        { ...x.context(), sourceDay },
      ),
      false,
    );
  assert.equal(
    s.remember(
      'quant:main',
      { board: 'gem', items: [{ code: '300001' }] },
      x.context(),
    ),
    false,
  );
  assert.equal(fs.existsSync(x.file), false);
});
test('empty transient card result retains the previous nonempty card, failed result never commits', (t) => {
  const x = setup(t),
    s = x.open();
  assert.equal(
    s.remember('quant:all', { items: [{ code: '600001' }] }, x.context()),
    true,
  );
  for (const v of [
    { items: [] },
    { locked: true, items: [] },
    { error: 'private', items: [] },
    { ok: false },
  ])
    assert.equal(s.remember('quant:all', v, x.context()), false);
  assert.equal(s.read('quant:all').value.items.length, 1);
});
test('missing close snapshot is explicit and is not written from after-close output', (t) => {
  const x = setup(t);
  x.set(at('16:00:00'));
  const s = x.open(),
    r = s.project('state', frame(1), x.context());
  assert.equal(r.freezeUnavailable, true);
  assert.equal(fs.existsSync(x.file), false);
  assert.equal(s.read('quant:all'), null);
});
test('weekend and pre-open reads hold the old day; new real session can replace it', (t) => {
  const x = setup(t),
    s = x.open();
  s.project('state', frame(1), x.context());
  x.set(Date.parse('2026-11-22T12:00:00+08:00'));
  const r = s.project('state', frame(3), {
    session: { day: '20261122', trading: false },
    sourceDay: day,
  });
  assert.equal(r.pool[0].price, 1);
  assert.equal(r.snapshotDay, day);
  x.set(Date.parse('2026-11-23T10:00:00+08:00'));
  const live = {
    session: { day: '20261123', trading: true },
    sourceDay: '20261123',
  };
  assert.equal(s.project('state', frame(4), live).pool[0].price, 4);
});
test('corrupt private snapshot reports a bounded code and keeps current data untouched', (t) => {
  const x = setup(t);
  fs.writeFileSync(x.file, '{"token":"private",BROKEN', { mode: 0o600 });
  const s = x.open();
  assert.equal(s.read('state:all'), null);
  assert.deepEqual(x.errors, ['closing-card-snapshot-read']);
});

test('L01 closing dashboard preserves its observed stock publication version and legacy identity stays unknown',t=>{
 const x=setup(t),s=x.open(),version='a'.repeat(64),observedAt=at('14:59:30');
 const old={...frame(1),stocksAt:observedAt,dashboard:{...frame(1).dashboard,observedAt,snapshotVersion:version}};
 for(const kind of ['state','mobile'])s.project(kind,old,x.context());
 x.set(at('15:00:00'));s.flush(true);
 const current={...frame(99),stocksAt:at('15:00:00'),dashboard:{...frame(99).dashboard,observedAt:at('15:00:00'),snapshotVersion:'b'.repeat(64)}};
 for(const kind of ['state','mobile']){
  const r=x.open().project(kind,current,x.context());
  assert.equal(r.stocksAt,observedAt);
  assert.equal(r.dashboard.observedAt,observedAt);
  assert.equal(r.dashboard.snapshotVersion,version);
  assert.equal(r.dashboard.rows[0].price,1);
 }
 assert.equal(current.dashboard.snapshotVersion,'b'.repeat(64));
 const disk=JSON.parse(fs.readFileSync(x.file,'utf8'));
 delete disk.entries['state:all'].value.dashboard.snapshotVersion;
 disk.entries['mobile:all'].value.dashboard.observedAt=observedAt-1;
 fs.writeFileSync(x.file,JSON.stringify(disk));
 for(const kind of ['state','mobile']){
  const r=x.open().project(kind,current,x.context());
  assert.equal(r.dashboard.snapshotVersion,null);
  assert.equal(r.dashboard.rows[0].price,1);
 }
});

test('unfinished and old-session candidate replies cannot replace an actual frozen receipt',t=>{
 const x=setup(t),s=x.open();
 const good={items:[{code:'600001',price:1}],asOf:at('14:59:30'),board:'all'};
 assert.equal(s.remember('quant:all',good,x.context()),true);
 const nextDay='20261117',nextAt=Date.parse('2026-11-17T14:50:00+08:00');
 x.set(nextAt);
 const ctx={sourceDay:nextDay,session:{day:nextDay,trading:true,minute:890}};
 for(const bad of [
   {status:'computing',items:[]},{status:'unavailable',items:[]},
   {pending:true,items:[]},{computing:true,items:[]},{status:'busy',items:[]},
   {status:'RETRYING',items:[]},{status:'locked',items:[]},
   {status:'error',items:[]},{note:'行情未就绪',items:[]},
   {note:'计算异常：超时',items:[]},{repairStatus:'evaluation-unavailable',items:[]},
   {...good,day:'20261116'},{...good,asOf:nextAt,snapshotDay:'20261116'},
   {...good,asOf:nextAt,tradeDate:'2026-11-16'},{...good,asOf:nextAt,sourceDay:'20261116'},
   {...good,asOf:nextAt,generatedAt:nextAt+1000},
   {...good,asOf:nextAt+1},{...good,asOf:nextAt,stockSnapshotAt:at('14:59:30')}
 ]){
   assert.equal(s.remember('quant:all',bad,ctx),false,JSON.stringify(bad));
   assert.equal(s.read('quant:all').meta.snapshotDay,day);
 }
 // An observed empty candidate list on the new session is not a failure.
 assert.equal(s.remember('quant:all',{status:'empty',items:[],asOf:nextAt,totalScanned:40},ctx),true);
 assert.equal(s.read('quant:all').meta.snapshotDay,nextDay);
 assert.equal(s.read('quant:all').value.items.length,0);
});
test('per-card warmup retries only missing failed work, throttles, captures final frame and refuses late results',async t=>{
 const x=setup(t),s=x.open();
 let now=at('14:45:00');x.set(now);
 const ctx=()=>({sourceDay:day,session:{day,trading:beforeClose(now),minute:Math.floor((now-at('00:00:00'))/60000)}});
 const set=time=>{now=at(time);x.set(now);};
 const calls={quant:0,auction:0,intraday:0};
 let release;
 const jobs={
   quant:()=>{calls.quant++;return {status:calls.quant===1?'computing':'ready',items:calls.quant===1?[]:[{code:'600001'}],asOf:now};},
   auction:()=>{calls.auction++;return {items:[{code:'600002'}],asOf:now};},
   intraday:()=>{calls.intraday++;return new Promise(r=>{release=r;});}
 };
 const first=s.warmBeforeClose(ctx().session,jobs,ctx);
 assert.equal(first.length,3);
 await Promise.all(first.slice(0,2));
 set('14:45:30');assert.equal(s.warmBeforeClose(ctx().session,jobs,ctx).length,0);
 set('14:46:30');await Promise.all(s.warmBeforeClose(ctx().session,jobs,ctx));
 assert.deepEqual(calls,{quant:2,auction:1,intraday:1});
 assert.equal(s.read('quant:all').meta.snapshotDay,day);
 set('14:55:00');await Promise.all(s.warmBeforeClose(ctx().session,jobs,ctx));
 assert.deepEqual(calls,{quant:3,auction:2,intraday:1});
 set('14:55:30');assert.equal(s.warmBeforeClose(ctx().session,jobs,ctx).length,0);
 set('15:00:00');release({items:[{code:'600003'}],asOf:at('14:59:59')});await first[2];
 assert.equal(s.read('intraday:all'),null);
 assert.equal(s.warmBeforeClose(ctx().session,jobs,ctx).length,0);
});

test('a failing warmup is limited to three starts across both phases and keeps an absent card absent',async t=>{
 const x=setup(t),s=x.open();let now=at('14:45:00'),calls=0;
 const ctx=()=>({sourceDay:day,session:{day,trading:beforeClose(now),minute:Math.floor((now-at('00:00:00'))/60000)}});
 const jobs={shortline:()=>{calls++;throw Error('source unavailable');}};
 for(const time of ['14:45:00','14:46:30','14:48:00','14:55:00','14:56:30','14:58:00']){
   now=at(time);x.set(now);await Promise.all(s.warmBeforeClose(ctx().session,jobs,ctx));
 }
 assert.equal(calls,3);
 assert.equal(s.read('shortline:all'),null);
});

test('late completion and repeated reads do not move the captured stock batch or its evidence clock',t=>{
 const x=setup(t),s=x.open(),key='quant:all';
 const good={board:'all',stockSnapshotAt:at('14:57:00'),asOf:at('14:58:00'),items:[{code:'600000'}]};
 assert.equal(s.remember(key,good,x.context()),true);
 x.set(at('14:59:45'));
 for(const v of [
   {...good,asOf:at('14:57:45')},
   {...good,stockSnapshotAt:at('14:56:59'),asOf:at('14:59:01')},
   {...good,stockSnapshotAt:null,asOf:at('14:59:01')},
   {...good,marketFrozen:true},{...good,snapshotRetained:true},{...good,frozen:true},
   {...good,displayOnly:true},{...good,isSnapshot:true},
   {...good,stockSnapshotAt:at('14:58:01')},
 ]){
   assert.equal(s.remember(key,{...v,items:[{code:'300001'}]},x.context()),false);
 }
 s.remember(key,good,x.context());
 assert.equal(s.read(key).meta.snapshotCapturedAt,at('14:59:40'));
 assert.equal(s.read(key).value.items[0].code,'600000');
 const wider={...good,items:[...good.items,{code:'000001'}]};
 assert.equal(s.remember(key,wider,x.context()),true);
 assert.equal(s.read(key).value.items.length,2);
});

test('restart discards ineligible candidate receipts while preserving valid neighboring cards',t=>{
 const x=setup(t),entry=value=>({day,capturedAt:at('14:56:00'),value:{items:[],...value}});
 const deep=Array.from({length:30}).reduce(v=>({child:v}),{});
 const entries={'wash:gem':entry({board:'all',boardFallback:true}),
  'quant:gem':entry({deep}),'quant:all':entry({asOf:at('14:57:00')}),'auction:all':entry({day:'20261113'}),
  'intraday:all':entry({pending:true}),'preseal:all':entry({asOf:at('14:55:00')}),
  'wash:main':entry({board:'gem'}),'shortline:all':entry({generatedAt:at('14:59:00')})};
 fs.writeFileSync(x.file,JSON.stringify({schemaVersion:1,entries}),{mode:0o600});
 x.set(at('15:01:00'));
 const s=x.open();
 for(const key of Object.keys(entries))assert.equal(!!s.read(key),key==='preseal:all',key);
});

test('a cached earlier scan received after 14:55 cannot suppress the final warmup',async t=>{
 const x=setup(t),s=x.open(),ctx=()=>({...x.context(),session:{...x.context().session,minute:895}});
 x.set(at('14:55:15'));
 assert.equal(s.remember('auction:all',{asOf:at('14:49:05'),items:[{code:'600000'}]},ctx()),true);
 const started=s.warmBeforeClose(ctx().session,{auction:()=>({asOf:at('14:55:10'),items:[{code:'300001'}]})},ctx);
 assert.equal(started.length,1);await Promise.all(started);
 assert.equal(s.read('auction:all').value.items[0].code,'300001');
});

test('only a newer reconciled zero survives restart and agrees with the unpaged six-rule result',async t=>{
 const {quantUniverse,quantCoverage}=require('../src/core/candidate-scan-coverage');
 const {createV6MatchesSnapshotStore}=require('../src/core/v6-matches-snapshot');
 const {emptyPoolOutcome,closedPoolArchiveState}=await import('../public/nova/market.js');
 const f=setup(t),cards=f.open(),now=at('14:59:38'),asOf=now+500;
 const {counts}=quantUniverse([{code:'000001',name:'样本',price:10,quoteAt:now,quoteSource:'tencent'}],now);
 Object.assign(counts,{evaluated:1,expectedListed:1,listedWithoutSource:0,outsideListing:0,
   rosterHash:'a'.repeat(64),stockSnapshotAt:now,stockSnapshotVersion:'b'.repeat(64)});
 const coverage=quantCoverage(counts,1,true,0);
 assert.equal(coverage.zeroHitsVerified,true);
 assert.equal(quantCoverage(counts,1,true).zeroHitsVerified,false);
 assert.equal(quantCoverage(counts,1,true,1).zeroHitsVerified,false);
 const result={board:'all',stockSnapshotAt:now,stockSnapshotVersion:counts.stockSnapshotVersion,
   asOf,items:[],count:0,totalScanned:1,completeForScope:true,scanCoverage:coverage};
 const save=v=>cards.remember('quant:all',v,f.context());
 assert.ok(save({...result,asOf:now-100,stockSnapshotAt:now-200,count:1,items:[{code:'000001'}],scanCoverage:null}));
 for(const patch of [{missingProfitRatio:1},{missingSector:null},{rule5:'not-evaluated'},
   {listedWithoutSource:1,expectedListed:2},{stockSnapshotVersion:'c'.repeat(64)},{evaluated:2}]){
  assert.equal(save({...result,scanCoverage:{...coverage,...patch}}),false);
 }
 assert.equal(save({...result,scanCoverage:null}),false);
 assert.equal(cards.read('quant:all').value.count,1);
 assert.ok(save(result));
 f.set(at('15:01:00'));
 cards.read('quant:all');
 const archived=f.open().read('quant:all');
 const classify=(data,key)=>emptyPoolOutcome(data,key,closedPoolArchiveState(data,day)).state;
 assert.equal(classify({...archived.value,...archived.meta},'quant'),'zero-hit');
 const store=createV6MatchesSnapshotStore();
 assert.ok(store.publish({...result,evidence:{scanCoverage:coverage,hotSectorsReady:true}}).ok);
 const page=store.page();
 assert.equal(classify(page,'matches'),'zero-hit');
 assert.equal(classify({...page,totalSignals:1},'matches'),'unjudged');
 assert.equal(classify({...page,offset:1},'matches'),'unjudged');
});

test('closing cards reuse the display window without a reverse module dependency',()=>{
  const display=require('../src/core/market-display-snapshot');
  assert.equal(beforeClose,display.beforeClose);
  const source=fs.readFileSync(require.resolve('../src/core/market-display-snapshot'),'utf8');
  assert.ok(!require('../src/core/wb129-architecture-audit.cjs').parseLiteralImports(source).includes('./closing-card-snapshot'));
});
