'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {createPaperAccountLedger} = require('../src/core/paper-account-ledger');
const {createPaperTransactionCoordinator} = require('../src/core/paper-transaction-coordinator');
const {createPaperOrderStore} = require('../src/core/paper-order-store');
const order = {orderId:'buy', symbol:'600000', side:'buy', quantity:100};
const fill = {eventId:'posted', orderId:'buy', type:'fill', sequence:1, quantity:100, price:10, fee:5};
const date = '2026-11-05';
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-publish-'));
  t.after(()=>fs.rmSync(root, {recursive:true, force:true}));
  const file = path.join(root, 'account.json'), journalDir = path.join(root,'transactions');
  const state = {cash:10000, positions:{}, events:[]};
  const fingerprint = crypto.createHash('sha256').update(JSON.stringify(state)).digest('hex');
  fs.writeFileSync(file, JSON.stringify({schemaVersion:1,...state,eventHashes:{},fingerprint}), {mode:0o600});
  const ledger = createPaperAccountLedger(file);
  const tx = createPaperTransactionCoordinator({ledger,journalDir});
  const store = createPaperOrderStore(root);
  return {root,file,ledger,tx,store,journalDir};
}

for (const target of ['ledger','order','transaction']) {
  test('a failed '+target+' directory sync closes the descriptor and restores the previous commit',t=>{
    const x = fixture(t);
    x.store.create(order);
    const orderFile = path.join(x.root, 'buy.order.json');
    const original = fs.readFileSync(x.file), pending = fs.readFileSync(orderFile);
    const sync = fs.fsyncSync;
    let failedFd;
    t.mock.method(fs,'fsyncSync', fd=>{
      if (failedFd === undefined && fs.fstatSync(fd).isDirectory()) {
        failedFd = fd;
        throw Object.assign(Error('paper publication I/O failure'), {code:'EIO'});
      }
      return sync(fd);
    });
    const run = () => target === 'ledger' ? x.ledger.transact(order,fill,date)
      : target === 'order' ? x.store.append(order.orderId,fill) : x.tx.apply('tx1',order,fill,date);
    assert.throws(run,/paper publication I\/O failure/);
    assert.notEqual(failedFd,undefined);
    assert.throws(()=>fs.fstatSync(failedFd), {code:'EBADF'});
    assert.deepEqual(fs.readFileSync(x.file),original);
    assert.deepEqual(fs.readFileSync(orderFile),pending);
    assert.deepEqual(x.tx.inspect(),[]);
    for (const dir of [x.root,x.journalDir]) {
      assert.deepEqual(fs.readdirSync(dir).filter(name=>/\.(tmp|bak|lock)$/.test(name)),[]);
    }
    run();
    if (target === 'order') assert.equal(createPaperOrderStore(x.root).get('buy').state.status,'filled');
    else assert.equal(createPaperAccountLedger(x.file).read().cash,8995);
  });
}

test('an oversized UTF-8 transaction cannot install an unreadable prepare record or block recovery',t=>{
  const x = fixture(t);
  const extra = '股'.repeat(350000);
  assert.throws(()=>x.tx.apply('tx1',order,{...fill,extra},date),/上限/);
  assert.deepEqual(x.tx.inspect(),[]);
  assert.equal(x.tx.recover().recoveredCount,0);
  assert.equal(x.ledger.read().cash,10000);
  assert.equal(x.tx.apply('tx1',order,fill,date).account.cash,8995);
});

test('order storage enforces its read limit before creation and replacement',t=>{
  const x = fixture(t), extra = '股'.repeat(3500000);
  assert.throws(()=>x.store.create({...order,extra}),/上限/);
  assert.equal(fs.existsSync(path.join(x.root,'buy.order.json')),false);
  x.store.create(order);
  assert.throws(()=>x.store.append('buy',{...fill,extra}),/上限/);
  assert.equal(createPaperOrderStore(x.root).get('buy').state.status,'pending');
  assert.equal(x.store.append('buy',fill).status,'filled');
});

test('an ambiguous order key cannot append a cancellation to the matching string key',t=>{
  const {store} = fixture(t);
  store.create(order);
  assert.throws(()=>store.append([order.orderId], {eventId:'cancel',type:'cancel',sequence:1}),/订单ID/);
  assert.equal(store.get(order.orderId).state.status,'pending');
  assert.equal(store.create({...order,orderId:7}).orderId,'7');
  assert.equal(store.get(7).state.status,'pending');
});

test('a first order sync error allows a clean retry while duplicate creation remains exclusive',t=>{
  const {store} = fixture(t);
  const sync = fs.fsyncSync;
  let failed = false;
  t.mock.method(fs,'fsyncSync', fd=>{
    if (!failed && fs.fstatSync(fd).isDirectory()) {
      failed = true;
      throw Object.assign(Error('failed first order sync'), {code:'EIO'});
    }
    return sync(fd);
  });
  assert.throws(()=>store.create(order),/failed first order sync/);
  assert.equal(store.create(order).status,'pending');
  assert.throws(()=>store.create({...order,quantity:200}),{code:'EEXIST'});
  assert.equal(store.get(order.orderId).state.quantity,100);
});

test('transaction sizing reserves the final status byte before cash can change',t=>{
  const x = fixture(t);
  const tx = {schemaVersion:1,transactionId:'tx1',order,fill:{...fill,extra:''},tradeDate:date,
    status:'committed', fingerprint:'0'.repeat(64)};
  const available = 1024*1024 - Buffer.byteLength(JSON.stringify(tx)+'\n');
  assert.throws(()=>x.tx.apply('tx1',order,{...fill,extra:'x'.repeat(available+1)},date),/上限/);
  assert.deepEqual(x.tx.inspect(),[]);
  assert.equal(x.ledger.read().cash,10000);
  const accepted = {...fill,extra:'x'.repeat(available)};
  x.tx.apply('tx1',order,accepted,date);
  assert.equal(fs.statSync(path.join(x.journalDir,'tx1.txn.json')).size,1024*1024);
  assert.equal(x.tx.inspect()[0].status,'committed');
  assert.equal(x.tx.apply('tx1',order,accepted,date).idempotent,true);
  assert.equal(x.ledger.read().cash,8995);
});

test('committed marker sync failure retains a recoverable prepare and exactly one debit',t=>{
  const x = fixture(t), marker = path.join(x.journalDir,'tx1.txn.json');
  const sync = fs.fsyncSync;
  let failed = false;
  t.mock.method(fs,'fsyncSync', fd=>{
    if (!failed && fs.fstatSync(fd).isDirectory() && fs.existsSync(marker) &&
        JSON.parse(fs.readFileSync(marker,'utf8')).status === 'committed') {
      failed = true;
      throw Object.assign(Error('marker I/O failure'), {code:'EIO'});
    }
    return sync(fd);
  });
  assert.throws(()=>x.tx.apply('tx1',order,fill,date),/marker I\/O failure/);
  assert.equal(x.tx.inspect()[0].status,'prepared');
  const posted = fs.readFileSync(x.file);
  const restarted = createPaperTransactionCoordinator({
    ledger:createPaperAccountLedger(x.file), journalDir:x.journalDir
  });
  assert.equal(restarted.recover().recoveredCount,1);
  assert.deepEqual(fs.readFileSync(x.file),posted);
  assert.equal(restarted.inspect()[0].status,'committed');
  assert.equal(x.ledger.read().cash,8995);
  assert.equal(restarted.recover().recoveredCount,0);
});

test('a new transaction ID cannot expand an already filled order or leave a replayable intent', t=>{
  const x=fixture(t);
  const posted=x.tx.apply('tx-first',order,fill,date).account;
  const version=fs.readFileSync(x.file);
  const next={...fill,eventId:'another',sequence:2};
  for(const change of [{},{quantity:200},{quantity:200,symbol:'000001'}]){
    assert.throws(()=>x.tx.apply('tx-next',{...order,...change},next,date),/委托/);
  }
  assert.deepEqual(fs.readFileSync(x.file),version);
  assert.equal(x.tx.inspect().length,1);
  assert.equal(x.tx.recover().recoveredCount,0);
  assert.equal(x.ledger.read().cash,posted.cash);
});

test('distinct partial fills respect the original size across reopens and idempotent retries', t=>{
  const x=fixture(t), twoLots={...order,quantity:200};
  x.tx.apply('p1',twoLots,fill,date);
  const ledger=createPaperAccountLedger(x.file);
  const second={...fill,eventId:'p2',sequence:2};
  const full=ledger.transact(twoLots,second,date);
  assert.equal(full.cash,7990);
  assert.equal(full.positions[order.symbol].quantity,200);
  assert.equal(ledger.transact(twoLots,second,date).idempotent,true);
  const snapshot=fs.readFileSync(x.file);
  assert.throws(()=>ledger.transact({...twoLots,quantity:300},second,date),/委托/);
  const overflow={...second,eventId:'p3',sequence:3};
  for(const changed of [twoLots,{...twoLots,quantity:300},{...twoLots,quantity:undefined},
       {orderId:order.orderId,symbol:order.symbol,side:order.side}]){
    assert.throws(()=>ledger.transact(changed,overflow,date),/委托/);
  }
  assert.deepEqual(fs.readFileSync(x.file),snapshot);
});

test('pre-upgrade fills can continue only at the limit in their original journal',t=>{
  for(const quantity of [100,200]){
    const x=fixture(t);
    x.tx.apply('first',{...order,quantity},fill,date);
    const old=JSON.parse(fs.readFileSync(x.file));
    delete old.events[0].orderQuantity;
    const {cash,positions,events}=old;
    old.fingerprint=crypto.createHash('sha256').update(JSON.stringify({cash,positions,events})).digest('hex');
    fs.writeFileSync(x.file,JSON.stringify(old));
    const before=fs.readFileSync(x.file);
    const ledger=createPaperAccountLedger(x.file);
    const tx=createPaperTransactionCoordinator({ledger,journalDir:x.journalDir});
    const next={...fill,eventId:'second',sequence:2},request={...order,quantity:200};
    assert.throws(()=>ledger.transact(request,next,date),/历史委托/);
    assert.equal(ledger.transact({...order,quantity},fill,date).idempotent,true);
    assert.deepEqual(fs.readFileSync(x.file),before);
    if(quantity===100){
      assert.throws(()=>tx.apply('duplicate',request,fill,date),/历史委托/);
      assert.throws(()=>tx.apply('second',request,next,date),/历史委托/);
      assert.deepEqual(fs.readFileSync(x.file),before);
      assert.equal(tx.inspect().length,1);
    }else{
      assert.equal(tx.apply('second',request,next,date).account.cash,7990);
      assert.equal(tx.apply('second',request,next,date).idempotent,true);
    }
    assert.equal(tx.recover().recoveredCount,0);
    assert.equal(ledger.read().positions[order.symbol].quantity,quantity);
  }
});

test('replaying a journal-less fill cannot establish a larger order under a new transaction id',t=>{
  const x=fixture(t), {quantity,...unbounded}=order;
  const posted=x.ledger.transact(unbounded,fill,date);
  assert.equal(posted.cash,8995);
  const before=fs.readFileSync(x.file);
  const enlarged={...order,quantity:quantity*2};
  assert.throws(()=>x.tx.apply('dup',enlarged,fill,date),/历史委托/);
  assert.throws(()=>x.tx.apply('next',enlarged,{...fill,eventId:'next',sequence:2},date),/历史委托/);
  assert.equal(x.tx.inspect().length,0);
  assert.equal(x.tx.recover().recoveredCount,0);
  assert.deepEqual(fs.readFileSync(x.file),before);
});
