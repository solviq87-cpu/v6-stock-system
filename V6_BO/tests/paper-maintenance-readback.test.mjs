import test from 'node:test';
import assert from 'node:assert/strict';
import {paperMaintenanceMatches} from '../public/nova/paper-maintenance.mjs';

const before={accountId:'pre',initial:100000,cash:97000,realized:0,enabled:false,trackingRevision:5,trackingFingerprint:'a'.repeat(64),
  tradesTotal:1,trades:[{id:'original'}],positions:[{code:'000001',shares:300,buyPrice:10,lastPrice:10}]};
const receipt={ok:true,replica:false,accountId:'pre',revision:6,fingerprint:'b'.repeat(64)};
const after={...before,trackingRevision:6,trackingFingerprint:receipt.fingerprint};

test('only the acknowledged account version can confirm a principal adjustment',()=>{
  const changed={...after,initial:120000,positions:[{...before.positions[0],lastPrice:11}]};
  const matches=(r,a)=>paperMaintenanceMatches('setInitialKeep','pre',120000,before,r,a);
  assert.equal(matches(receipt,changed),true);
  for(const patch of [{accountId:'pool'},{cash:120000},{enabled:true},{tradesTotal:0},{trackingRevision:7}])
    assert.equal(matches(receipt,{...changed,...patch}),false);
  assert.equal(matches({...receipt,replica:true},changed),false);
});

test('clearing preserves the tracking switch and verifies cash, positions and flow',()=>{
  const fresh={...after,initial:120000,cash:120000,tradesTotal:0,trades:[],positions:[]};
  assert.equal(paperMaintenanceMatches('setInitial','pre',120000,before,receipt,fresh),true);
  assert.equal(paperMaintenanceMatches('reset','pre',undefined,before,receipt,fresh),false);
  assert.equal(paperMaintenanceMatches('reset','pre',undefined,before,receipt,{...fresh,initial:100000,cash:100000}),true);
});

test('repair and archive check the untouched side and the reported change count',()=>{
  assert.equal(paperMaintenanceMatches('repairPositions','pre',undefined,before,{...receipt,changed:0},after),false);
  assert.equal(paperMaintenanceMatches('repairPositions','pre',undefined,before,{...receipt,changed:1},{...after,trades:[]}),false);
  assert.equal(paperMaintenanceMatches('archivePhantomTrades','pre',undefined,before,{...receipt,changed:1},
    {...after,trades:[],tradesTotal:0}),true);
  assert.equal(paperMaintenanceMatches('archivePhantomTrades','pre',undefined,before,{...receipt,changed:1},after),false);
});

test('maintenance verifies the exact book and counts changed symbols, ignoring market moves',()=>{
  const matches=(r,a)=>paperMaintenanceMatches('repairPositions','pre',undefined,before,r,a);
  const noop={...receipt,revision:5,fingerprint:before.trackingFingerprint,changed:0};
  assert.equal(matches(noop,before),true);
  assert.equal(matches({...noop,ok:false},before),false);
  const correction={...after,positions:[{...before.positions[0],basis:3005}]};
  const repaired={...receipt,changed:1};
  assert.equal(matches(repaired,correction),true);
  assert.equal(matches({...repaired,changed:2},correction),false);
  assert.equal(matches({...repaired,fingerprint:before.trackingFingerprint},correction),false);
  assert.equal(matches(repaired,{...after,positions:[{...before.positions[0],lastPrice:12}]}),false);
});

test('archive preserves the retained visible sequence across the thirty-trade boundary',()=>{
  const trades=Array.from({length:31},(_,id)=>({id}));
  const matches=rows=>paperMaintenanceMatches('archivePhantomTrades','pre',undefined,
    {...before,trades:trades.slice(0,30),tradesTotal:31},{...receipt,changed:1},
    {...after,trades:rows,tradesTotal:30});
  assert.equal(matches(trades.slice(1)),true);
  assert.equal(matches(trades.slice(0,30)),true);
  assert.equal(matches(trades.slice(1,30)),false);
  assert.equal(matches([{id:50},...trades.slice(2)]),false);
  assert.equal(matches(trades.slice(1).reverse()),false);
});

test('principal changes and resets cannot acknowledge an old or skipped book revision',()=>{
  for(const kind of ['setInitialKeep','reset','setInitial']){
    const current=kind==='setInitialKeep'?{...after,initial:120000}:
      {...after,initial:100000,cash:100000,positions:[],trades:[],tradesTotal:0};
    for(const [revision,fingerprint] of [[5,before.trackingFingerprint],[7,receipt.fingerprint],[6,before.trackingFingerprint]]){
      assert.equal(paperMaintenanceMatches(kind,'pre',current.initial,before,{...receipt,revision,fingerprint},
        {...current,trackingRevision:revision,trackingFingerprint:fingerprint}),false,kind);
    }
  }
});
