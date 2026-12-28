'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const { at, createClosingFixture } = require('./helpers/closing-market-fixture');
test(
  'real desktop/mobile state and card APIs retain last preclose frame while review/relay remain current',
  { timeout: 45000 },
  async (t) => {
    const f = await createClosingFixture();
    t.after(() => f.close());
    // f.close must run before removing its external virtual-clock file.
    const first = await f.request('/api/state');
    assert.equal(first.body.pool[0].price, 1, JSON.stringify(first.body));
    assert.equal(first.body.trading, true);
    assert.equal(first.body.fastStockMoves.items[0].code, '600009');
    const viewer = await f.request('/api/state', 'GET', null, f.viewerToken);
    assert.equal(viewer.status,403);
    assert.equal(viewer.body.fastStockMoves,undefined);
    const fastRoute='/api/fast-stock-moves',watchRoute=fastRoute+'/watch';
    const denied=await f.request(fastRoute,'GET',null,f.viewerToken);
    assert.equal(denied.status,403);assert.equal(denied.body.fastStockMoves,undefined);
    const light=await f.request(fastRoute);
    assert.deepEqual(light.body.fastStockMoves,first.body.fastStockMoves);
    assert.equal(light.body.schemaVersion,1);
    assert.equal(light.body.pool,undefined);
    assert.ok(Buffer.byteLength(light.raw)<Buffer.byteLength(first.raw)/3);
    assert.ok(light.body.providerLimits);
    assert.equal(light.headers['cache-control'],'no-store');
    assert.equal((await f.request(fastRoute)).body.fastStockMoves.items[0].code,'600009');
    assert.equal((await f.request(watchRoute,'POST',{code:'600000',enabled:true},f.viewerToken)).status,403);
    const follow=await f.request(watchRoute,'POST',{code:'600000',enabled:true,name:'篡改简称'});
    assert.deepEqual(follow.body.items,[{code:'600000',name:'隔离测试0'}]);
    assert.deepEqual((await f.request(watchRoute)).body.items,follow.body.items);
    assert.equal((await f.request(watchRoute,'GET',null,f.viewerToken)).status,403);
    assert.equal((fs.statSync(path.join(f.tmp,'data','fast-stock-watch.json')).mode&0o777),0o600);
    assert.deepEqual((await f.request(watchRoute,'POST',{code:'600000',enabled:false})).body.items,[]);
    const mobile = await f.request('/api/mobile-digest');
    assert.equal(mobile.body.dashboard.rows[0].price, 1);
    // Preseal is a market card that can be observed before close; its auth is retained.
    const preseal = await f.request('/api/preseal');
    assert.equal(preseal.status, 200);
    assert.equal(preseal.body.day, '20261116');
    f.setTime('14:57:05');
    const replay = await f.request('/api/state');
    assert.equal(replay.body.pool[0].price, 1);
    assert.equal(replay.body.pool[0].quoteAt, at('14:56:53'));
    assert.equal(replay.body.baseStockObservation, null);
    assert.equal(replay.body.marketFrozen, true);
    f.setTime('14:58:10');
    const auction = await f.request('/api/state');
    assert.equal(auction.body.pool[0].quoteAt, at('14:58:05'));
    assert.equal(auction.body.marketFrozen, false);
    f.setTime('14:58:21');
    const expired = await f.request('/api/state');
    assert.equal(expired.body.pool[0].price, 1);
    assert.equal(expired.body.pool[0].quoteAt, at('14:58:05'));
    assert.equal(expired.body.marketFrozen, true);
    f.setTime('14:59:50');
    const last = await f.request('/api/state');
    assert.equal(last.body.pool[0].price, 2);
    assert.equal(last.body.pool[0].quoteAt, at('14:59:48'));
    assert.equal(last.body.baseStockObservation, null);
    assert.equal(last.body.canTrade, false);
    assert.equal(last.body.pool[0].canNotify, false);
    await f.request('/api/mobile-digest');
    f.setTime('15:00:00');
    const closed = await f.request('/api/state'),
      other = await f.request('/api/state');
    for (const value of [closed.body, other.body]) {
      assert.equal(value.pool[0].price, 2);
      assert.equal(value.global[0].price, 2);
      assert.equal(value.dashboard.rows[0].price, 2);
      assert.equal(value.review.value, 99);
      assert.equal(value.yierList[0].price, 99);
      assert.equal(value.lianbanList[0].price, 99);
      assert.equal(value.trading, false);
      assert.equal(value.marketFrozen, true);
      assert.equal(value.canTrade, false);
      assert.equal(value.snapshotCapturedAt, at('14:59:50'));
    }
    const phone = await f.request('/api/mobile-digest');
    assert.equal(phone.body.dashboard.rows[0].price, 2);
    assert.equal(phone.body.snapshotDay, '20261116');
    assert.equal(closed.body.fastStockMoves.items[0].code, '600009');
    const closedViewer = await f.request('/api/state', 'GET', null, f.viewerToken);
    assert.equal(closedViewer.status,403);
    assert.equal(closedViewer.body.fastStockMoves, undefined);
    assert.equal(closedViewer.body.privateFastStockMoves, undefined);
    assert.equal((await f.request(fastRoute,'GET',null,f.viewerToken)).status,403);
    const lightClosed=await f.request(fastRoute);
    assert.deepEqual(lightClosed.body.fastStockMoves,closed.body.fastStockMoves);
    assert.equal(lightClosed.body.isSnapshot,true);
    for (const route of [
      'quant-picks',
      'auction-resonance',
      'intraday-strong',
      'wash-trend',
      'shortline',
    ]) {
      const r = await f.request('/api/' + route + '?force=1');
      assert.equal(r.body.marketFrozen, true, route);
      assert.equal(r.body.canTrade, false);
      assert.equal(
        r.body.freezeUnavailable,
        true,
        'missing ' +
          route +
          ' is explicit; never trigger a new after-close scan',
      );
    }
    const frozenPreseal = await f.request('/api/preseal');
    assert.deepEqual(frozenPreseal.body.items, preseal.body.items);
    assert.equal(frozenPreseal.body.marketFrozen, true);
    const refresh = await f.request('/api/refresh', 'POST', { module: 'pool' });
    assert.equal(refresh.body.ok, true);
    assert.equal(refresh.body.marketFrozen, true);
    const privateRead = await f.request(
      '/api/preseal',
      'GET',
      null,
      f.viewerToken,
    );
    assert.equal(privateRead.body.locked, true);
    const saved = JSON.parse(
      fs.readFileSync(
        path.join(f.tmp, 'data', 'closing-card-snapshots.json'),
        'utf8',
      ),
    );
    assert.equal(saved.entries['state:all'].value.pool[0].price, 2);
    assert.equal(saved.entries['state:all'].capturedAt, at('14:59:50'));
    assert.doesNotMatch(JSON.stringify(saved), new RegExp(f.token));
    assert.doesNotMatch(JSON.stringify(saved), /仅模拟持仓夹具/);
  },
);

test('C03 archive-only board, count, role and source time survive an isolated HTTP read',async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture');
 const routes={quant:'quant-picks',auction:'auction-resonance',intraday:'intraday-strong',wash:'wash-trend'};
 const time=at('14:59:50'),entries={};
 for(const kind of Object.keys(routes)){
  for(const board of ['main','all']){
   const items=(board==='all'?['300001','600001','300002','600002']:['600003']).map(code=>({code}));
   entries[kind+':'+board]={day:'20261116',capturedAt:time,value:{board,items,asOf:time-(board==='all'?5000:95000),
    sectorView:[{name:'group',picks:items}],completeForScope:true,count:items.length}};
  }
 }
 // Later computation based on an older stock batch must not displace exact scope.
 entries['quant:all'].value.stockSnapshotAt=time-40000;
 entries['quant:gem']={day:'20261116',capturedAt:time,value:{
  board:'gem',items:[{code:'300008'}],stockSnapshotAt:time-20000,asOf:time-10000
 }};
 const original=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 const target='const closingCardSnapshots=require(';
 const serverSource=original.replace(target,`fs.mkdirSync(path.join(__dirname,'data'),{recursive:true});
 fs.writeFileSync(path.join(__dirname,'data','closing-card-snapshots.json'),JSON.stringify({schemaVersion:1,entries:${JSON.stringify(entries)}}),{mode:0o600});
 `+target);
 const f=await createFixture({count:0,serverSource,clockOffsetMs:at('15:01:00')-Date.now()});t.after(()=>f.close());
 for(const [kind,route] of Object.entries(routes)){
  const url='/api/'+route+'?archiveOnly=1';
  for(const [board,code] of [['main','600001'],['gem','300001']]){
   const d=(await f.request(url+'&board='+board+'&max=1')).body;
   if(kind==='quant'&&board==='gem'){
    assert.equal(d.board,'gem');assert.equal(d.boardFallback,undefined);
    assert.deepEqual(d.items.map(x=>x.code),['300008']);continue;
   }
   assert.equal(d.board,board,route);assert.deepEqual(d.items.map(x=>x.code),[code],route);
   assert.equal(d.completeForScope,false);assert.equal(d.completeForBoard,false);assert.equal(d.boardFallback,true);
   assert.equal(d.sectorView[0].picks.every(x=>x.code.startsWith(code.slice(0,2))),true);
   assert.equal(d.canTrade,false);assert.equal(d.canNotify,false);
  }
  assert.equal((await f.request(url)).body.items.length,4);
  const viewed=(await f.request(url+'&board=gem&max=1','GET',null,f.viewerToken)).body;
  assert.equal(viewed.locked,true);assert.equal(viewed.items,undefined);
  for(const invalid of ['board=other','board=main&board=gem','max=1&max=2','archiveOnly=1']){
   const reply=await f.request(url+'&'+invalid);
   assert.equal(reply.status,400);assert.equal(reply.body.items,undefined);
  }
 }
});
