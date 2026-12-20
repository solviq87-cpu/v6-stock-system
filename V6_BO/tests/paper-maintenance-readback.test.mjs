import test from 'node:test';
import assert from 'node:assert/strict';
import {paperMaintenanceMatches} from '../public/nova/paper-maintenance.mjs';

const before={accountId:'pre',initial:100000,cash:97000,realized:0,enabled:false,trackingRevision:5,
  tradesTotal:1,trades:[{id:'original'}],positions:[{code:'000001',shares:300,buyPrice:10,lastPrice:10}]};
const receipt={ok:true,replica:false,accountId:'pre',revision:6};
const after={...before,trackingRevision:6};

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
  assert.equal(paperMaintenanceMatches('repairPositions','pre',undefined,before,{...receipt,changed:0},after),true);
  assert.equal(paperMaintenanceMatches('repairPositions','pre',undefined,before,{...receipt,changed:1},{...after,trades:[]}),false);
  assert.equal(paperMaintenanceMatches('archivePhantomTrades','pre',undefined,before,{...receipt,changed:1},
    {...after,trades:[],tradesTotal:0}),true);
  assert.equal(paperMaintenanceMatches('archivePhantomTrades','pre',undefined,before,{...receipt,changed:1},after),false);
});
