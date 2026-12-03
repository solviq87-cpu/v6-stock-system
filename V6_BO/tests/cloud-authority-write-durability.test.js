'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createPaperApplicationService} = require('../src/core/paper-application-service');
const {createFastStockWatch} = require('../src/core/fast-stock-watch');
const createHoldings = require('../holdings');

function setup(t, kind) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-authority-durability-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  let file, save, read;
  if (kind === 'order-account') {
    file = path.join(dir, 'account.json');
    const now = Date.parse('2026-11-05T02:00:00Z');
    const service = createPaperApplicationService({file, clock:() => now, calendar:{isOpen:day => day === '2026-11-05'}});
    service.initialize(100000);
    service.submit({orderId:'durable_order', symbol:'600000', side:'buy', quantity:100, limitPrice:11, tradeDate:'2026-11-05'});
    const quote = {symbol:'600000', tradeDate:'2026-11-05', timestamp:now, source:'simulated', suspended:false, tradable:true,
      volumeUnit:'shares', volume:10000, price:10, lowerLimit:9, upperLimit:11};
    save = () => service.fill('durable_order', 'durable_fill', quote);
    read = () => service.read();
  } else if (kind === 'holdings') {
    file = path.join(dir, 'holdings.json');
    fs.writeFileSync(file, JSON.stringify({capital:100000, items:[{code:'600000', name:'合成原持仓', cost:10, shares:100}]}), {mode:0o600});
    const service = createHoldings({dir, path, fs, S:{stocks:[], klines:new Map()}, em:{}, sseSend(){}, sseSendEdit(){}, pushAll(){assert.fail('no notification authorized');}});
    save = () => service.add({code:'600001', name:'合成新持仓', cost:11, shares:100});
    read = () => structuredClone(service.raw);
  } else {
    file = path.join(dir, 'fast-stock-watch.json');
    const service = createFastStockWatch(file);
    service.set('600000', true, '合成原自选');
    save = () => service.set('600001', true, '合成新自选');
    read = () => service.read();
  }
  return {dir, file, save, read, bytes:fs.readFileSync(file), state:read()};
}

for (const kind of ['order-account','holdings','watchlist']) {
  const failures = ['truncated-stage','directory-sync','published-readback'];
  if (kind === 'order-account') failures.push('published-directory-sync');
  for (const failure of failures) {
    test(kind+' rejects '+failure+' without advancing the authority; retry preserves one result', t => {
      const x = setup(t, kind), opened = new Map();
      const open = fs.openSync, close = fs.closeSync, write = fs.writeFileSync, sync = fs.fsyncSync, read = fs.readFileSync, rename = fs.renameSync;
      let injected = false, published = false;
      t.mock.method(fs, 'openSync', (file, ...args) => {const fd = open(file, ...args); opened.set(fd, String(file)); return fd;});
      t.mock.method(fs, 'closeSync', fd => {opened.delete(fd); return close(fd);});
      t.mock.method(fs, 'renameSync', (from, to) => {const result = rename(from, to); if (to === x.file) published = true; return result;});
      t.mock.method(fs, 'writeFileSync', (file, bytes, ...args) => {
        const result = write(file, bytes, ...args), name = typeof file === 'number' ? opened.get(file) : String(file);
        if (failure === 'truncated-stage' && !injected && name && path.dirname(name) === x.dir && name.endsWith('.tmp') && name.includes(path.basename(x.file))) {
          injected = true; fs.truncateSync(name, 17);
        }
        return result;
      });
      t.mock.method(fs, 'fsyncSync', fd => {
        const rejectSync = failure === 'directory-sync' || (failure === 'published-directory-sync' && published);
        if (rejectSync && !injected && opened.get(fd) === x.dir && fs.fstatSync(fd).isDirectory()) {
          injected = true; throw Object.assign(Error('isolated directory sync failure'), {code:'EIO'});
        }
        return sync(fd);
      });
      t.mock.method(fs, 'readFileSync', (file, ...args) => {
        const name = typeof file === 'number' ? opened.get(file) : String(file);
        if (failure === 'published-readback' && published && name === x.file && !injected) {
          injected = true; throw Object.assign(Error('isolated readback failure'), {code:'EIO'});
        }
        return read(file, ...args);
      });
      assert.throws(x.save);
      t.mock.restoreAll();
      assert.equal(injected, true);
      if (kind === 'order-account' && failure.endsWith('directory-sync')) {
        assert.equal(published, failure === 'published-directory-sync');
      }
      assert.deepEqual(fs.readFileSync(x.file), x.bytes);
      assert.deepEqual(x.read(), x.state);
      x.save();
      const saved = x.read();
      if (kind === 'order-account') {
        assert.equal(saved.account.events.length, 1);
        assert.equal(saved.account.cash, 98995);
        x.save();
        assert.deepEqual(x.read(), saved);
      } else {
        const rows = kind === 'holdings' ? saved.items : saved;
        assert.deepEqual(rows.map(row => row.code).sort(), ['600000','600001']);
      }
      assert.ok(!fs.readdirSync(x.dir).some(name => name.endsWith('.tmp') || name.endsWith('.bak')));
    });
  }
}

test('a stale ordinary holdings stage survives inspection while a restarted writer can save again', t => {
  const x = setup(t, 'holdings'), stale = Buffer.from('{"interrupted":"synthetic-uncommitted-state"}');
  fs.writeFileSync(x.file + '.tmp', stale, {mode:0o600});
  assert.equal(x.save().ok, true);
  assert.deepEqual(fs.readFileSync(x.file + '.tmp'), stale);
  const restarted = createHoldings({dir:x.dir, path, fs, S:{stocks:[], klines:new Map()}, em:{}, sseSend(){}, sseSendEdit(){}, pushAll(){assert.fail('no notification authorized');}});
  assert.equal(restarted.setCapital(120000).ok, true);
  assert.equal(JSON.parse(fs.readFileSync(x.file)).capital, 120000);
  assert.deepEqual(fs.readFileSync(x.file + '.tmp'), stale);
  assert.deepEqual(restarted.raw.items.map(item => item.code).sort(), ['600000','600001']);
});
