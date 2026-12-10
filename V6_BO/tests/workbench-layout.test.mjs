import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultLayout,validateLayout,readLayout,changeLayout,saveLayout,LAYOUT_KEY} from '../public/nova/workbench-layout.mjs';
import {createWorkbenchContext,matchesWorkbenchResponse} from '../public/nova/workbench-context.mjs';
test('layout persists only allowlisted presentation fields, rejecting missing risk and malformed dimensions',()=>{
 const d=defaultLayout();assert.equal(d.cards.length,8);
 const withExtra={...d,token:'secret',cards:d.cards.map(c=>({...c,quote:123,api:'https://bad'}))};assert.deepEqual(validateLayout(withExtra),d);
 for(const x of [{...d,version:2},{...d,cards:d.cards.filter(c=>c.id!=='risk')},{...d,cards:[...d.cards,d.cards[0]]},{...d,cards:d.cards.map(c=>({...c,w:99}))}])assert.equal(validateLayout(x),null);
 assert.equal(readLayout('{'),null);assert.equal(changeLayout(d,{type:'remove',id:'risk'}),null);assert.deepEqual(defaultLayout(),d);
});
test('resize, reorder, remove, add, replacement and reset are immutable and bounded',()=>{
 const d=defaultLayout(),m=changeLayout(d,{type:'move',id:'risk',to:0});assert.equal(m.cards[0].id,'risk');assert.equal(d.cards[0].id,'market');
 const removed=changeLayout(d,{type:'remove',id:'sector'});assert.equal(removed.cards.length,7);assert.equal(changeLayout(d,{type:'replace',id:'market',with:'risk'}),null);
 const replaced=changeLayout(removed,{type:'replace',id:'delivery',with:'sector'});assert.equal(replaced.cards.some(c=>c.id==='delivery'),false);assert.equal(replaced.cards.some(c=>c.id==='sector'),true);
 const added=changeLayout(replaced,{type:'add',id:'delivery'});assert.equal(added.cards.length,8);
 assert.deepEqual(changeLayout(added,{type:'resize',id:'market',w:12,h:2}).cards[0],{id:'market',w:12,h:2});
 assert.equal(changeLayout(d,{type:'move',id:'risk',to:-1}),null);assert.equal(changeLayout(d,{type:'resize',id:'risk',w:4,h:9}),null);
 assert.deepEqual(changeLayout(m,{type:'reset'}),d);
});
test('independent profiles and storage failures preserve the current browser-only layout',()=>{
 assert.equal(defaultLayout('a').cards[0].w,12);assert.equal(defaultLayout('b').cards[0].w,8);assert.equal(defaultLayout('c').cards.find(c=>c.id==='chart').w,6);
 let saved;const store={setItem:(k,v)=>saved={k,v}};assert.equal(saveLayout(store,defaultLayout()).ok,true);assert.equal(saved.k,LAYOUT_KEY);assert.deepEqual(readLayout(saved.v),defaultLayout());
 assert.equal(saveLayout({setItem(){throw Error('denied')}},defaultLayout()).ok,false);
});
test('context carries full identity/range, coalesces duplicates and rejects impossible dates without mutating',()=>{
 const errors=[],c=createWorkbenchContext({onError:e=>errors.push(e.message)}),events=[];c.subscribe(()=>{throw Error('isolated')});c.subscribe((v,r)=>events.push([v,r]));
 const a={market:'XSHG',code:'600000',from:'2026-11-01',to:'2026-11-30',filter:'all'};
 assert.equal(c.set(a),true);assert.equal(c.set(a),true);assert.equal(events.length,1);assert.deepEqual(errors,['isolated']);
 for(const v of [{...a,code:'600000.SH'},{...a,market:'unknown'},{...a,from:'2026-02-30'},{...a,to:'2026-01-01'}])assert.equal(c.set(v),false);
 assert.equal(matchesWorkbenchResponse(c,1,a),true);c.set({...a,code:'600001'});assert.equal(matchesWorkbenchResponse(c,1,a),false);assert.equal(matchesWorkbenchResponse(c,2,a),false);
 c.clear();assert.equal(c.value,null);
});
test('aborted context cannot emit or retain subscribers',()=>{const a=new AbortController(),c=createWorkbenchContext({signal:a.signal});let calls=0;c.subscribe(()=>calls++);a.abort();assert.equal(c.set({market:'XSHE',code:'000001',from:null,to:null,filter:'all'}),false);c.clear();assert.equal(calls,0);});
