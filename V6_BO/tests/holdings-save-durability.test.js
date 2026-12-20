'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const createHoldings = require('../holdings');

function store(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-holdings-save-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const file = path.join(dir, 'holdings.json');
  const seed = {items: [{code:'600000', name:'原记录', cost:9, shares:100}], capital:8000};
  fs.writeFileSync(file, JSON.stringify(seed));
  let blocked = false;
  const io = Object.create(fs);
  io.renameSync = (from, to) => {
    if (blocked && to === file) throw Object.assign(new Error('isolated rename error'), {code:'EACCES'});
    return fs.renameSync(from, to);
  };
  function open(extra={}) {
    return createHoldings({...extra,dir, path, fs:io, S:{stocks:[], klines:new Map()}, em:extra.em||{}, sseSend(){}, sseSendEdit(){},
      pushAll(){assert.fail('fixture must not send notifications');}});
  }
  return {dir, file, open, setBlocked(value){blocked = value;}};
}

test('失败的资产簿提交拒绝成功、回滚内存并保留原文件及流水；重试和重启读到同一份记录', t => {
  const f = store(t), book = f.open(), original = fs.readFileSync(f.file, 'utf8');
  const seed = structuredClone(book.raw);
  f.setBlocked(true);
  const draft = {code:'600001', name:'隔离用例', cost:10, shares:100};
  assert.throws(() => book.add(draft), /持仓.*保存失败/);
  assert.deepEqual(book.raw, seed);
  assert.deepEqual(book.ops(10), []);
  assert.equal(fs.existsSync(f.file + '.tmp'), false);
  assert.equal(fs.readFileSync(f.file, 'utf8'), original);
  assert.throws(() => book.setCapital(9800), /持仓.*保存失败/);
  assert.deepEqual(book.raw, seed);
  f.setBlocked(false);
  assert.equal(book.add(draft).ok, true);
  assert.equal(book.raw.items.length, 2);
  assert.deepEqual(f.open().raw, book.raw);
  assert.equal(book.ops(10).length, 1);
});

test('拒绝损坏的编辑输入后，随后的有效保存不会夹带先前修改', t => {
  const f = store(t), book = f.open();
  const before = structuredClone(book.raw);
  const rejected = book.update('600000', {name:'拒绝的名称', cost:20, shares:-1});
  assert.equal(rejected.ok, false);
  assert.deepEqual(book.raw, before);
  assert.equal(book.setTags('600000', ['观察']).ok, true);
  assert.equal(f.open().raw.items[0].name, before.items[0].name);
  assert.equal(f.open().raw.items[0].cost, before.items[0].cost);
});

test('两台隔离客户端通过同一 HTTP 资产簿保存与读回，写盘失败时保留上次资金及边界', async t => {
  const {createFixture} = require('./helpers/v6-studio-fixture');
  const f = await createFixture({count:1});
  t.after(() => f.close());
  const second = (await f.request('/api/lock/unlock', 'POST',
    {password:f.password, role:'edit', fp:'asset-private-fixture'}, '')).body;
  assert.equal(second.ok, true);
  const store = '/api/holdings', file = path.join(f.tmp, 'holdings.json');
  const save = (capital, stopPct) => f.request(store, 'POST', {action:'cfg', _noSync:true, cfg:{capital, stopPct}});
  assert.equal((await save(8200, 4)).body.ok, true);
  const read = () => f.request(store, 'GET', null, second.token);
  const first = (await read()).body;
  assert.equal(first.summary.capital, 8200);
  assert.equal(first.cfg.stopPct, -4);
  const previous = fs.readFileSync(file, 'utf8');
  fs.mkdirSync(file+'.tmp'); // the real write fails deterministically with EISDIR
  const failed = (await save(9600, 7)).body;
  assert.equal(failed.ok, false);
  assert.match(failed.error, /持仓.*保存失败/);
  const after = (await read()).body;
  assert.equal(after.summary.capital, 8200);
  assert.equal(after.cfg.stopPct, -4);
  assert.equal(fs.readFileSync(file, 'utf8'), previous);

  const watch = '/api/fast-stock-moves/watch';
  assert.equal((await f.request(watch, 'POST', {code:'600000',enabled:true})).body.ok, true);
  const selected = (await f.request(watch, 'GET', null, second.token)).body;
  assert.deepEqual(selected.items.map(i=>i.code), ['600000']);
  assert.equal((await f.request(watch,'POST',{code:'600000',enabled:false},f.viewerToken)).body.ok, false);
  assert.deepEqual((await f.request(watch, 'GET', null, second.token)).body.items, selected.items);
});

test('快速锁仓仅采用同股有效未复权报价，重启保留来源，改成本不再沿用原报价', async t => {
  const f=store(t), now=Date.parse('2026-12-17T10:15:00+08:00');
  const code='600001', entry={code,shares:100};
  const valid={code,price:10.01,quoteSource:'tencent',quoteAt:now-15000,receivedAt:now-50,canTrade:true,priceBasis:'unadjusted'};
  let rows;
  let calls=0;
  const closed=f.open({isTradingTime:()=>false,em:{fetchBatchSnapshot:async()=>{calls++;return [valid];}}});
  assert.equal((await closed.lock(entry)).ok,false);
  assert.equal(calls,0);
  const closing=f.open({isTradingTime:()=>calls++===0,nowDate:()=>new Date(now),em:{fetchBatchSnapshot:async()=>[valid]}});
  assert.equal((await closing.lock(entry)).ok,false);
  assert.equal(calls,2);
  const book=f.open({isTradingTime:()=>true,nowDate:()=>new Date(now),em:{fetchBatchSnapshot:async()=>rows}});
  for(const invalid of [[],[valid,valid],...[{code:'600002'},{quoteAt:now-15001},{receivedAt:null},
    {quoteAt:now+1},{priceBasis:'qfq'},{priceBasis:undefined},{sourceConflict:true},{canTrade:false},
    {suspended:true},{tradeStatus:'halted'},{price:-5},{quoteSource:''}].map(p=>[{...valid,...p}])]){
    rows=invalid;
    assert.equal((await book.lock(entry)).ok,false,JSON.stringify(rows));
    assert.equal(book.raw.items.length,1);
    assert.deepEqual(book.ops(10),[]);
  }
  rows=[{...valid,code:'600002',price:22},valid];
  assert.equal((await book.lock(entry)).ok,true);
  const reopened=f.open(), item=reopened.raw.items.find(x=>x.code===code);
  assert.equal(item.cost,10.01);
  const {canTrade,...expected}=valid;
  assert.deepEqual(item.costObservation,{...expected,observedAt:now});
  assert.equal((await reopened.lock({code,shares:300})).ok,true);
  assert.equal(item.shares,300);
  assert.equal(item.cost,10.01);
  reopened.update(code,{cost:10.01,note:'保留'});
  assert.ok(item.costObservation);
  reopened.update(code,{cost:11});
  assert.equal(f.open().raw.items.find(x=>x.code===code).costObservation,undefined);
});

test('待价期间已有同股申报时沿用申报成本，不重复建仓或误记数量',async t=>{
  const f=store(t), code='600002';
  let finish;
  const book=f.open({isTradingTime:()=>true,em:{fetchBatchSnapshot:()=>new Promise(resolve=>{finish=resolve;})}});
  const pending=book.lock({code,shares:300});
  book.add({code,shares:100,cost:23});
  finish([]);
  assert.equal((await pending).ok,true);
  const rows=f.open().raw.items.filter(x=>x.code===code);
  assert.equal(rows.length,1);
  assert.equal(rows[0].cost,23);
  assert.equal(rows[0].shares,300);
  assert.equal(book.ops(10).find(x=>x.act==='lock').beforeCount,2);
});

test('不完整的数值不能把资金或风险边界清零，合法零值与局部更新保留',t=>{
  const f=store(t),book=f.open(),seed=structuredClone(book.raw);
  for(const v of [null,[],{},'8x','',false,NaN,Infinity]){
    assert.equal(book.setCapital(v).ok,false);
    assert.equal(book.setThresholds({capital:12,stopPct:v}).ok,false);
  }
  assert.equal(book.setThresholds({maxPosPct:101}).ok,false);
  assert.deepEqual(book.raw,seed);
  assert.equal(book.setCapital(0).ok,true);
  assert.equal(book.setThresholds({takePct:0}).ok,true);
  assert.deepEqual(f.open().raw,{...seed,capital:0,takePct:0});
});

test('同一秒连续移除保留各自的私有快照，备份失败拒绝删除，重启后按原编号恢复', t => {
  const f=store(t), book=f.open();
  const second={code:'600001',name:'第二条',shares:100,cost:11};
  assert.ok(book.add(second).ok);
  const folder=path.join(f.dir,'.holdings_bak');
  fs.writeFileSync(folder,'blocked');
  assert.throws(()=>book.remove(second.code));
  assert.equal(book.raw.items.length,2);
  assert.equal(f.open().raw.items.length,2);
  fs.unlinkSync(folder);
  assert.ok(book.remove(second.code).ok);
  assert.ok(book.remove('600000').ok);
  const saved=f.open(), rows=saved.ops(10).filter(x=>x.act==='remove');
  assert.equal(rows.length,2);
  assert.notEqual(rows[0].snapshot,rows[1].snapshot);
  for(const r of rows)assert.equal(fs.statSync(path.join(folder,r.snapshot)).mode & 0o077,0);
  assert.equal(saved.restore('../'+rows[0].snapshot).ok,false);
  assert.equal(saved.restore(rows[0].snapshot).count,2);
  assert.equal(f.open().raw.items.length,2);
  assert.equal(saved.restore(rows[1].snapshot).count,1);
  assert.deepEqual(f.open().raw.items.map(r=>r.code),['600000']);
});

test('流水写盘失败撤销主记录，损坏的流水不被下一次编辑覆盖', t => {
  const f=store(t), book=f.open(), journal=path.join(f.dir,'.holdings_ops.json');
  fs.mkdirSync(journal+'.tmp');
  assert.throws(()=>book.remove('600000'),/已回滚/);
  assert.equal(book.raw.items.length,1);
  assert.equal(f.open().raw.items.length,1);
  assert.deepEqual(book.snapshots(),[]);
  fs.rmdirSync(journal+'.tmp');
  fs.writeFileSync(journal,'{');
  assert.throws(()=>book.update('600000',{shares:200}),/历史读取失败/);
  assert.equal(book.raw.items[0].shares,100);
  assert.equal(fs.readFileSync(journal,'utf8'),'{');
  fs.unlinkSync(journal);
  assert.ok(book.update('600000',{shares:200}).ok);
  assert.equal(book.ops(1)[0].act,'update');
  for(const shares of ['100bad','',1.5,-1,{},true])assert.equal(book.update('600000',{shares}).ok,false);
  assert.equal(f.open().raw.items[0].shares,200);
});

test('C08 待价时账户版本已变更则保留另一端申报和流水',async t=>{
  const f=store(t),code='600002';
  let finish;
  const book=f.open({isTradingTime:()=>true,em:{fetchBatchSnapshot:()=>new Promise(resolve=>{finish=resolve;})}});
  const before=book.declarationRevision();
  const pending=book.lock({code,shares:300},before);
  book.add({code,shares:100,cost:23});
  const current=book.declarationRevision();
  assert.notEqual(current,before);
  finish([]);
  assert.equal((await pending).code,'DECLARATION_CHANGED');
  assert.equal(f.open().declarationRevision(),current);
  assert.equal(f.open().raw.items.find(x=>x.code===code).shares,100);
  assert.equal(book.ops(10).some(x=>x.act==='lock'),false);
});
