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
