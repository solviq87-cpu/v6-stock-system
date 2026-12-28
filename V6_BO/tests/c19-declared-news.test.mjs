import test from 'node:test';
import assert from 'node:assert/strict';
import {heldNewsCodes} from '../public/nova/c19-digest.mjs';
import {createFixture} from './helpers/v6-studio-fixture.js';

const cut=Date.parse('2026-12-25T23:59:59.999+08:00');
const flags={recordKind:'legacy-declared-estimate',brokerVerified:false,canTrade:false,
 userConfirmed:false,holdingPeriodKnown:false};
const row={...flags,code:'003025',cost:10,shares:100,locked:true,muted:false};
const book={...flags,ok:true,declarationRevision:'a'.repeat(64),summary:{...flags,count:1},
 items:[row],valuationStatus:'pending'};

test('C19 declaration linkage is local to the current Beijing day and to a complete declaration',()=>{
 const from=b=>heldNewsCodes({cut,book:b},cut);
 assert.deepEqual(from(book),['003025']); // A position lock is separate from a denied read.
 assert.deepEqual(from({...book,items:[],summary:{...flags,count:0},valuationStatus:'empty'}),[]);
 for(const value of [null,undefined,{}, {book}, {book,cut:cut+1}, {book,cut:cut-86400000}])
  assert.equal(heldNewsCodes(value,cut),null);
 assert.equal(heldNewsCodes({cut,book},cut+1),null);
 for(const patch of [{ok:false},{locked:true},{hidden:true},{denied:true},{partial:true},{readOnly:true},
  {canTrade:true},{declarationRevision:null},{declarationRevision:'b'.repeat(63)},{items:[]},
  {items:[row,row],summary:{...flags,count:2}},{summary:{...book.summary,hidden:true}},
  {summary:{...book.summary,count:2}},{recordKind:'paper'}])
  assert.equal(from({...book,...patch}),null);
 for(const patch of [{code:3025},{code:'003025.SZ'},{shares:0},{cost:null},{brokerVerified:true},
  {hidden:true},{denied:true},{partial:true},{recordKind:'paper'}])
  assert.equal(from({...book,items:[{...row,...patch}]}),null);
});

test('C19 uses each /api/holdings declared read even when no market quote is available',async t=>{
 const f=await createFixture({count:2});
 t.after(()=>f.close());
 const path='/api/holdings?view=declared',item={code:'003025',cost:10,shares:100};
 const read=async token=>{
  const {body}=await f.request(path,'GET',null,token);
  return heldNewsCodes({cut,book:body},cut);
 };
 assert.deepEqual(await read(),[]);
 assert.equal((await f.request('/api/holdings','POST',{action:'add',item})).body.ok,true);
 assert.deepEqual(await read(),[item.code]);
 assert.equal(await read(f.viewerToken),null);
 assert.equal((await f.request('/api/holdings','POST',{action:'remove',code:item.code})).body.ok,true);
 assert.deepEqual(await read(),[]);
});
