import test from 'node:test';
import assert from 'node:assert/strict';
import {issuerNote} from '../public/nova/news-risk-receipt.mjs';

// Local clock-bound refusal cases, not supplier or market acceptance.
class Element {
 constructor(tag){this.tag=tag;this.dataset={};this.parts=[];this.isConnected=true;}
 append(...items){this.parts.push(...items);}
 replaceChildren(...items){this.parts=items;}
 querySelector(tag){return this.parts.find(el=>el.tag===tag);}
 get textContent(){return this.parts.map(x=>typeof x==='string'?x:x.textContent).join('');}
 set textContent(value){this.parts=[value];}
}
const start=Date.parse('2026-12-21T15:31:00+08:00'),code='600884',snapshot='a'.repeat(24),quoteId='f'.repeat(64);
function view(id,changes={}){
 return {phase:'ready',code,version:id.repeat(64),snapshotId:snapshot,queriedAt:start,generatedAt:start,
  expiresAt:start+100000,source:'上海证券交易所',items:[],links:[],conclusion:'同批解释'+id,
  comparison:{day:'2026-12-21',priceBasis:'unadjusted',price:1,snapshotId:snapshot,quoteRecordId:quoteId,
   quoteAt:start-30000,knownAt:start-20000},canTrade:false,canNotify:false,canTrain:false,researchOnly:true,...changes};
}
function harness(t){
 t.mock.timers.enable({apis:['Date','setTimeout'],now:start});
 const doc=new EventTarget();
 doc.hidden=false;doc.createElement=tag=>new Element(tag);
 globalThis.document=doc;t.after(()=>delete globalThis.document);
 return async ms=>{t.mock.timers.tick(ms);await new Promise(done=>setImmediate(done));};
}
test('one shared observation, stale comparison withheld, revisions clear all cards, release on unmount',async t=>{
 const tick=harness(t);
 let calls=0,version=view('a');
 const api=async()=>{calls++;return {ok:true,code,issuer:version};};
 const cards=[issuerNote(api,code,{snapshot,quoteId}),issuerNote(api,code,{day:'2026-12-18'}),issuerNote(api,code,{quoteId:'d'.repeat(64)})];
 await tick(1);
 assert.equal(calls,1);
 assert.match(cards[0].textContent,/同批解释a/);
 for(const c of cards.slice(1))assert.doesNotMatch(c.textContent,/同批解释/);
 version={code,phase:'queued'};
 await tick(60000);
 assert.equal(calls,2);
 assert.ok(cards.every(c=>!c.dataset.issuerVersion&&!c.textContent.includes('同批解释')));
 version=view('b');
 await tick(500);
 assert.ok(cards.every(c=>c.dataset.issuerVersion==='b'.repeat(64)));
 document.hidden=true;
 await tick(40000);
 assert.ok(cards.every(c=>!c.dataset.issuerVersion));
 assert.equal(calls,3);
 for(const c of cards)c.isConnected=false;
 document.hidden=false;document.dispatchEvent(new Event('visibilitychange'));
 await tick(60000);
 assert.equal(calls,3);
});
test('late poll cannot extend validity, cross-code payloads and time inversions never populate a card',async t=>{
 const tick=harness(t);
 let resolve,calls=0;
 const api=async()=>++calls===1?{ok:true,code,issuer:view('a')}:new Promise(done=>resolve=done);
 const el=issuerNote(api,code);
 await tick(1);await tick(60000);await tick(40000);
 assert.equal(el.dataset.issuerVersion,undefined);
 resolve({ok:true,code,issuer:view('a')});
 await tick(1);
 assert.doesNotMatch(el.textContent,/同批解释/);
 for(const changes of [{code:'600000'},{generatedAt:start-1},{comparison:{day:'2026-12-22'}}]){
  const node=issuerNote(async()=>({ok:true,code,issuer:view('a',{...changes,expiresAt:start+200000})}),code);
  await tick(1);
  assert.equal(node.dataset.issuerVersion,undefined);
 }
});
