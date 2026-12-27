'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPaperOrderStore } = require('../src/core/paper-order-store');
function fixture() { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v6-order-store-')); return { root, store: createPaperOrderStore(root), order: { orderId: 'ord_001', symbol: '600000', side: 'buy', quantity: 200 } }; }
test('creates an order durably and restores pending state', () => { const x=fixture(); const s=x.store.create(x.order); assert.equal(s.status,'pending'); assert.equal(x.store.get('ord_001').state.remainingQuantity,200); });
test('appends events and rebuilds partial/final fill after restart', () => { const x=fixture(); x.store.create(x.order); x.store.append('ord_001',{eventId:'e1',sequence:1,type:'fill',quantity:100,price:10}); const reopened=createPaperOrderStore(x.root); assert.equal(reopened.get('ord_001').state.status,'partial'); reopened.append('ord_001',{eventId:'e2',sequence:2,type:'fill',quantity:100,price:11}); assert.equal(reopened.get('ord_001').state.averageFillPrice,10.5); });
test('same event id and same payload is idempotent', () => { const x=fixture(); x.store.create(x.order); const e={eventId:'e1',sequence:1,type:'fill',quantity:100,price:10}; x.store.append('ord_001',e); x.store.append('ord_001',e); assert.equal(x.store.get('ord_001').events.length,1); });
test('same event id with different payload is rejected', () => { const x=fixture(); x.store.create(x.order); x.store.append('ord_001',{eventId:'e1',sequence:1,type:'fill',quantity:100,price:10}); assert.throws(()=>x.store.append('ord_001',{eventId:'e1',sequence:1,type:'fill',quantity:100,price:11}),/不同事件内容/); });
test('concurrent writer lock rejects a second process and keeps state intact', () => { const x=fixture(); x.store.create(x.order); const lock=path.join(x.root,'ord_001.order.json.lock'); fs.writeFileSync(lock,'other'); assert.throws(()=>x.store.append('ord_001',{eventId:'e1',sequence:1,type:'fill',quantity:100,price:10}),/并发写入/); fs.unlinkSync(lock); assert.equal(x.store.get('ord_001').state.status,'pending'); });
test('journal tampering is detected', () => { const x=fixture(); x.store.create(x.order); const f=path.join(x.root,'ord_001.order.json'); const v=JSON.parse(fs.readFileSync(f)); v.events.push({eventId:'evil'}); fs.writeFileSync(f,JSON.stringify(v)); assert.throws(()=>x.store.get('ord_001'),/指纹校验失败/); });
test('rejects unsafe order ids', () => { const x=fixture(); assert.throws(()=>x.store.create({...x.order,orderId:'../evil'}),/安全文件名/); });

function interruptWrite(x, mode) {
  const {spawnSync} = require('node:child_process');
  const child = spawnSync(process.execPath, ['-e', `
    const fs = require('node:fs');
    const store = require(process.argv[1]).createPaperOrderStore(process.argv[2]);
    const order = JSON.parse(process.argv[3]), mode = process.argv[4];
    const file = process.argv[2] + '/' + order.orderId + '.order.json';
    const write = fs.writeFileSync, link = fs.linkSync;
    fs.writeFileSync = (fd, data, ...rest) => {
      if (mode !== 'linked' && typeof fd === 'number' && String(data).includes('"journalHash"')) {
        write(fd, Buffer.from(data).subarray(0, 20));
        process.kill(process.pid, 'SIGKILL');
      }
      return write(fd, data, ...rest);
    };
    fs.linkSync = (from, to) => {
      const result = link(from, to);
      if (mode === 'linked' && to === file) process.kill(process.pid, 'SIGKILL');
      return result;
    };
    if (mode === 'append') store.append(order.orderId,{eventId:'fill',sequence:1,type:'fill',quantity:100,price:10});
    else store.create(order);
  `, require.resolve('../src/core/paper-order-store'), x.root, JSON.stringify(x.order), mode],
  {encoding:'utf8',timeout:10000});
  assert.equal(child.signal,'SIGKILL',child.stderr);
}

test('SIGKILL during first order write leaves no visible order and retry succeeds',t=>{
  const x=fixture();t.after(()=>fs.rmSync(x.root,{recursive:true,force:true}));
  interruptWrite(x,'create');
  assert.equal(fs.existsSync(path.join(x.root,'ord_001.order.json')),false);
  const restarted=createPaperOrderStore(x.root);
  assert.equal(restarted.create(x.order).status,'pending');
  assert.deepEqual(restarted.get(x.order.orderId).order,x.order);
});

test('SIGKILL during append releases writer ownership and permits a single retry',t=>{
  const x=fixture();t.after(()=>fs.rmSync(x.root,{recursive:true,force:true}));
  x.store.create(x.order);interruptWrite(x,'append');
  const restarted=createPaperOrderStore(x.root);
  assert.equal(restarted.get(x.order.orderId).events.length,0);
  const event={eventId:'fill',sequence:1,type:'fill',quantity:100,price:10};
  restarted.append(x.order.orderId,event);restarted.append(x.order.orderId,event);
  assert.equal(restarted.get(x.order.orderId).events.length,1);
});

test('SIGKILL just after exclusive publication leaves a complete immutable first order',t=>{
  const x=fixture();t.after(()=>fs.rmSync(x.root,{recursive:true,force:true}));
  interruptWrite(x,'linked');
  const restarted=createPaperOrderStore(x.root);
  assert.deepEqual(restarted.get(x.order.orderId).order,x.order);
  assert.throws(()=>restarted.create({...x.order,quantity:300}),{code:'EEXIST'});
  assert.equal(restarted.get(x.order.orderId).state.quantity,200);
});

test('a live account guard and ambiguous old PID markers both reject competing writes',t=>{
  const x=fixture();t.after(()=>fs.rmSync(x.root,{recursive:true,force:true}));
  const file=path.join(x.root,'ord_001.order.json');
  const guard=require('../src/core/account-process-lock').acquireAccountGuard(file);
  try { assert.throws(()=>x.store.create(x.order),/并发写入/); }
  finally { fs.closeSync(guard); }
  for (const marker of ['',process.pid+'\n','garbled']) {
    fs.writeFileSync(file+'.lock',marker);
    assert.throws(()=>x.store.create(x.order),/并发写入/);
    assert.equal(fs.readFileSync(file+'.lock','utf8'),marker);
    assert.equal(fs.existsSync(file),false);
  }
});

test('a failed first-order stage cleanup cannot report failure alongside a committed order',t=>{
  const x=fixture();t.after(()=>fs.rmSync(x.root,{recursive:true,force:true}));
  const unlink=fs.unlinkSync;
  let failed=false;
  t.mock.method(fs,'unlinkSync',file=>{
    if(!failed && file.endsWith('.tmp')){
      failed=true;
      throw Object.assign(Error('stage cleanup failed'),{code:'EIO'});
    }
    return unlink(file);
  });
  assert.throws(()=>x.store.create(x.order),/stage cleanup failed/);
  assert.equal(fs.existsSync(path.join(x.root,'ord_001.order.json')),false);
  assert.equal(x.store.create(x.order).status,'pending');
});
