'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {limitPct,atLockedLimit}=require('../src/strategy/historical-session');
const {rateBpFor,rateBpForBoard}=require('../src/core/a-share-price-limit');

test('36.h dated board/ST regime replaces fixed percentage when caller did not declare limitPct',()=>{
 // ChiNext ST: 5% before registration reform, 20% after 2020-08-24
 assert.equal(limitPct({market:'chinext',isST:true},'2020-08-21'),5);
 assert.equal(limitPct({market:'chinext',isST:true},'2020-08-24'),20);
 assert.equal(limitPct({market:'chinext',isST:false},'2019-01-02'),10);
 // Main board ST stays 5% per existing caller contract; 2026 research
 // rate-table segment is not substituted pending A certification.
 assert.equal(limitPct({market:'main',isST:true},'2026-07-03'),5);
 assert.equal(limitPct({market:'main',isST:true},'2026-07-06'),5);
 // BSE did not exist before 2021-11-15: unknown rejects, never guesses
 assert.equal(limitPct({market:'bse'},'2021-11-12'),null);
 assert.equal(limitPct({market:'bse'},'2021-11-15'),30);
 assert.equal(limitPct({market:'star',isST:true},'2024-01-02'),20);
 // Code-derived board agrees with market-derived board
 assert.equal(limitPct({code:'300001',isST:true},'2020-08-21'),5);
 assert.equal(limitPct({code:'600001',isST:true},'2026-07-06'),5);
});

test('36.h explicit caller limitPct/boundary still wins; legacy undated calls unchanged',()=>{
 assert.equal(limitPct({market:'chinext',isST:true,limitPct:7},'2020-08-21'),7);
 assert.equal(limitPct({market:'chinext',isST:true}),5);
 assert.equal(limitPct({market:'main'}),10);
 assert.equal(limitPct({market:'unknown'},'2024-01-02'),null);
 assert.equal(limitPct({market:'main',noPriceLimit:true},'2024-01-02'),null);
});

test('rateBpForBoard and rateBpFor agree',()=>{
 for(const [code,board] of [['688001','star'],['300001','chinext'],['830001','bse'],['600001','sh-main'],['000001','sz-main']])
  assert.deepEqual(rateBpForBoard(board,{st:true,asOf:'2024-01-02'}),rateBpFor({code,st:true,asOf:'2024-01-02'}));
});

test('atLockedLimit uses dated regime: ChiNext ST 2020-08-21 locks at +5%, not +20%',()=>{
 const stock={code:'300001',market:'chinext',isST:true};
 const prior={date:'2020-08-20',close:10};
 const locked=atLockedLimit({date:'2020-08-21',open:10.5,close:10.5},prior,stock,'buy');
 assert.equal(locked.blocked,true);assert.equal(locked.boundary,10.5);
 const free=atLockedLimit({date:'2020-08-21',open:10.4,close:10.4},prior,stock,'buy');
 assert.equal(free.blocked,false);
 // Same open after reform is far from the +20% boundary
 const after=atLockedLimit({date:'2020-08-24',open:10.5,close:10.5},{date:'2020-08-21',close:10},stock,'buy');
 assert.equal(after.blocked,false);assert.equal(after.boundary,12);
});
