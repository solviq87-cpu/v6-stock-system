'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const createHoldings = require('../holdings');

for (const failure of ['truncated-stage','directory-sync']) {
  test('original watch rejects '+failure+', retries the unsent event and restores dedupe on restart', async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-holding-notice-state-'));
    t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
    const file = path.join(dir, '.holdings_push.json');
    const previous = JSON.stringify({rep:{'legacy:000002':Date.now()-1000}, once:[]});
    fs.writeFileSync(file, previous, {mode:0o600});
    fs.writeFileSync(path.join(dir, 'holdings.json'), JSON.stringify({capital:100000,
      items:[{code:'000001', name:'测试股000001', cost:10, shares:1000}], stopPct:-8, reducePct:-4, takePct:15, maxPosPct:90}), {mode:0o600});
    const opened = new Map(), io = Object.create(fs), errors = [];
    let blocked = true, injected = false, notifications = 0;
    t.mock.method(console, 'error', (...args) => errors.push(args.join(' ')));
    io.openSync = (name, ...args) => {const fd = fs.openSync(name, ...args); opened.set(fd, String(name)); return fd;};
    io.closeSync = fd => {opened.delete(fd); return fs.closeSync(fd);};
    io.writeFileSync = (target, bytes, ...args) => {
      const result = fs.writeFileSync(target, bytes, ...args), name = typeof target === 'number' ? opened.get(target) : String(target);
      if (blocked && failure === 'truncated-stage' && !injected && name?.endsWith('.tmp') && name.includes('.holdings_push.json')) {
        injected = true; fs.truncateSync(name, 17);
      }
      return result;
    };
    io.fsyncSync = fd => {
      if (blocked && failure === 'directory-sync' && !injected && opened.get(fd) === dir && fs.fstatSync(fd).isDirectory()) {
        injected = true; throw Object.assign(Error('synthetic state sync failure'), {code:'EIO'});
      }
      return fs.fsyncSync(fd);
    };
    const now = Date.parse('2026-11-26T10:00:00+08:00');
    const make = () => createHoldings({fs:io, path, dir,
      S:{stocks:[], klines:new Map([['000001',{rows:Array.from({length:30}, () => ({open:9, close:9, high:9, low:9, vol:100}))}]])},
      em:{async fetchBatchSnapshot(codes) {return codes.map(code => ({code, name:'测试股'+code, price:9, pct:0, prevClose:9, mainInflow:0, mainPct:0,
        quoteAt:now, receivedAt:now, quoteSource:'eastmoney', quoteMode:'public-live-unverified', canTrade:true, canNotify:true}));},
        async fetchThsActiveBatch() {return [];}},
      nowDate:() => new Date(now), dataWindow:() => true, sseSend(){}, sseSendEdit(){},
      pushAll(text, force, options) {assert.equal(options.private, true); notifications++;}
    });
    const service = make();
    const failed = await service.watch();
    assert.equal(failed?.ok, false);
    assert.equal(failed?.reason, 'holding-notice-state-save-failed');
    assert.equal(injected, true);
    assert.equal(notifications, 0);
    assert.equal(fs.readFileSync(file, 'utf8'), previous);
    assert.ok(errors.some(message => /去重.*保存失败/.test(message)));
    assert.ok(errors.every(message => !message.includes(dir)));
    blocked = false;
    await service.watch();
    assert.equal(notifications, 1);
    const saved = fs.readFileSync(file, 'utf8');
    assert.ok(JSON.parse(saved).rep['止损:000001'] > 0);
    await make().watch();
    assert.equal(notifications, 1);
    assert.equal(fs.readFileSync(file, 'utf8'), saved);
  });
}

function noticeFixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-holding-notice-clock-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const file = path.join(dir, '.holdings_push.json');
  const code = '000001';
  const now = Date.parse('2026-11-26T10:00:00+08:00');
  const input = {now, windowOpen:true, journalStatus:'available', quote:null};
  const notices = [];
  const makeQuote = (price = 12, quoteAt = input.now) => ({
    code, price, pct:0, mainInflow:0, mainPct:0, quoteAt, receivedAt:input.now,
    quoteSource:'eastmoney', quoteMode:'public-live-unverified', canTrade:true, canNotify:true
  });
  input.quote = makeQuote();
  fs.writeFileSync(file, JSON.stringify({rep:{}, once:[]}), {mode:0o600});
  fs.writeFileSync(path.join(dir, 'holdings.json'), JSON.stringify({capital:100000,
    items:[{code, name:'隔离样本', cost:10, shares:1000}]}), {mode:0o600});
  const io = Object.create(fs);
  io.renameSync = (from, to) => {
    fs.renameSync(from, to);
    if (to === file) input.afterStateWrite?.();
  };
  const make = () => createHoldings({fs:io, path, dir,
    S:{stocks:[], klines:new Map([[code, {rows:Array.from({length:5}, () => ({close:10, high:12}))}]])},
    isReplica:()=>input.replica===true,isContinuousTrading:()=>input.continuous===true,
    em:{async fetchBatchSnapshot() {input.requests=(input.requests||0)+1;return input.quote ? [input.quote] : [];}, async fetchThsActiveBatch() {return [];}},
    nowDate:() => new Date(input.now), dataWindow:() => input.windowOpen,
    confirmedPositionContext:() => ({status:input.journalStatus, positions:[]}),
    sseSend(){}, sseSendEdit(){input.afterPanel?.();},
    pushAll(text, force, options) {notices.push({text, force, options});}
  });
  return {input, notices, make, makeQuote, readState:() => JSON.parse(fs.readFileSync(file, 'utf8'))};
}

for (const [method, hook] of [['watch', 'afterPanel'], ['checkNow', 'afterPanel'], ['watch', 'afterStateWrite']]) {
  test(`holdings ${method} rejects a quote that reaches 15001 ms at ${hook}`, async t => {
    const f = noticeFixture(t);
    f.input.quote = f.makeQuote(12, f.input.now - 15000);
    f.input[hook] = () => {
      f.input.now++;
      delete f.input[hook];
    };
    const service = f.make();
    const result = await service[method]();
    assert.equal(f.notices.length, 0);
    if (method === 'checkNow') assert.equal(result.fired, 0);
    assert.deepEqual(f.readState(), {rep:{}, once:[]});

    f.input.quote = f.makeQuote();
    await f.make().watch();
    assert.equal(f.notices.length, 1);
    assert.deepEqual(f.readState().once, ['止盈:000001']);
  });
}

for (const gap of ['expired-quote', 'missing-quote', 'unknown-journal']) {
  test(`holdings preserves a once-only alert across ${gap} until a fresh quote clears the threshold`, async t => {
    const f = noticeFixture(t);
    const service = f.make();
    await service.watch();
    assert.equal(f.notices.length, 1);
    assert.deepEqual(f.readState().once, ['止盈:000001']);

    if (gap === 'expired-quote') f.input.now += 15001;
    if (gap === 'missing-quote') f.input.quote = null;
    if (gap === 'unknown-journal') f.input.journalStatus = 'unknown';
    await service.watch();
    assert.equal(f.notices.length, 1);
    assert.deepEqual(f.readState().once, ['止盈:000001']);

    f.input.journalStatus = 'available';
    f.input.quote = f.makeQuote();
    const restarted = f.make();
    await restarted.watch();
    assert.equal(f.notices.length, 1);

    f.input.quote = f.makeQuote(11);
    await restarted.watch();
    assert.deepEqual(f.readState().once, []);
    f.input.quote = f.makeQuote();
    await restarted.watch();
    assert.equal(f.notices.length, 2);
  });
}

for (const [price, type] of [[12, '止盈'], [9, '止损']]) {
  test(`holdings closed data window does not consume a ${type} alert`, async t => {
    const f = noticeFixture(t);
    f.input.windowOpen = false;
    f.input.quote = f.makeQuote(price);
    const service = f.make();
    await service.watch();
    assert.equal(f.notices.length, 0);
    assert.deepEqual(f.readState(), {rep:{}, once:[]});

    f.input.windowOpen = true;
    await service.watch();
    assert.equal(f.notices.length, 1);
    assert.match(f.notices[0].text, new RegExp(type));
  });
}

test('private declarations reuse in-flight focus observations without feeding a public consumer',async t=>{
 const {input,make,notices}=noticeFixture(t);
 const svc=make(),visible=['600001'],occupied=new Set(visible);
 assert.deepEqual(svc.reserveFocus(occupied,2),[]);
 input.continuous=true;
 assert.deepEqual(svc.reserveFocus(occupied,0),[]);
 assert.deepEqual(svc.reserveFocus(new Set(['000001']),2),[]);
 const extra=svc.reserveFocus(occupied,1);assert.deepEqual(extra,['000001']);
 let release;const first=svc.collectFocus(visible,extra,(ids,privateOnly)=>{
  assert.deepEqual(ids,['600001','000001']);assert.deepEqual(privateOnly,['000001']);
  return new Promise(r=>{release=r;});
 });
 const read=svc.compute(true);await Promise.resolve();
 release([input.quote,{...input.quote,code:'600001'}]);
 assert.deepEqual((await first).map(x=>x.code),visible);
 assert.equal((await read).items[0].price,12);
 assert.equal(input.requests,undefined);assert.equal(notices.length,0);
 input.now+=5000;
 await svc.compute(true);assert.equal(input.requests,1);
 input.replica=true;
 assert.deepEqual(svc.reserveFocus(occupied,1),[]);
 await svc.collectFocus(visible,extra,ids=>{assert.deepEqual(ids,visible);return [];});
});

test('no second observation is fabricated when a private focus request has no usable price',async t=>{
 const {input,make,notices}=noticeFixture(t);input.continuous=true;
 const svc=make();
 await svc.collectFocus(['000001'],[],async()=>[]);
 await svc.watch();assert.equal(input.requests,undefined);assert.equal(notices.length,0);
 input.now+=5000;
 await svc.watch();assert.equal(input.requests,1);assert.equal(notices.length,1);
});

test('watch reports an isolated failure without leaking position details or consuming the next check',async t=>{
 const f=noticeFixture(t),service=f.make(),logs=[];
 t.mock.method(console,'error',(...args)=>logs.push(args.join(' ')));
 f.input.afterPanel=()=>{throw Error('private-holding-url');};
 assert.deepEqual(await service.watch(),{ok:false,reason:'holding-watch-failed'});
 assert.equal(f.notices.length,0);
 assert.doesNotMatch(logs.join(' '),/private-holding-url/);
 delete f.input.afterPanel;
 await service.watch();
 assert.equal(f.notices.length,1);
});
