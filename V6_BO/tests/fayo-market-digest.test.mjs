import test from 'node:test';
import assert from 'node:assert/strict';
import {marketDigestDetails} from '../public/nova/market.js';

class Element extends EventTarget {
 constructor(){super();this.children=[];this.attrs=new Map();this.open=false;}
 append(...children){this.children.push(...children);}
 setAttribute(key,value){this.attrs.set(key,value);}
 replaceChildren(...children){this.children=children;}
 set textContent(value){this.children=[value];}
 get textContent(){return this.children.map(n=>typeof n==='string'?n:n.textContent).join(' ');}
}
function fixture(t){
 const original={Node:globalThis.Node,document:globalThis.document};
 Object.assign(globalThis,{Node:Element,document:{createElement:()=>new Element(),createTextNode:text=>text}});
 t.after(()=>Object.assign(globalThis,original));
 const calls=[],abort=new AbortController();
 let role='edit',paint;
 const details=marketDigestDetails({get role(){return role;},signal:abort.signal,onState(callback){paint=callback;},
  api(path,{signal}){return new Promise((resolve,reject)=>calls.push({path,signal,resolve,reject}));}});
 const toggle=open=>{details.open=open;details.dispatchEvent(new Event('toggle'));};
 return {details,calls,abort,toggle,paint,role(value){role=value;paint();}};
}
const settled=()=>new Promise(resolve=>setImmediate(resolve));
const historical={day:'2026-01-06',close:3100,prevHigh:3099,prevLow:2980,signal:'entry',fresh:false};
test('opening the original disclosure fetches once, shows dated observations and preserves false, zero and missing data',async t=>{
 const f=fixture(t);assert.equal(f.calls.length,0);f.paint();assert.equal(f.calls.length,0);
 f.toggle(true);assert.equal(f.calls[0].path,'/api/mobile-digest');f.paint();assert.equal(f.calls.length,1);
 f.calls[0].resolve({idxDisc:historical,ready:false,digestSilent:false,mainline:[]});await settled();
 for(const label of ['2026-01-06','高于前日最高点','3,100.00','3,099.00','2,980.00','超过更新窗口','未就绪','已关闭','0 个板块','账户风控'])assert.ok(f.details.textContent.includes(label),label);
 f.toggle(false);f.toggle(true);
 f.calls[1].resolve({idxDisc:{...historical,close:0,prevHigh:null},ready:null,digestSilent:true,mainline:null});await settled();
 for(const label of ['待核验','0.00（无效点位）','前日最高 未提供','就绪状态：未知','已开启','未提供有效板块'])assert.ok(f.details.textContent.includes(label),label);
});
test('unsupported signals, contradictory values, future dates, missing records and errors do not present a verified signal',async t=>{
 const f=fixture(t);
 for(const item of [{...historical,day:'2026-02-31'},{...historical,day:'2999-01-01'},{...historical,signal:'other'},{...historical,signal:'exit'},null]){
  f.toggle(true);f.calls.at(-1).resolve({idxDisc:item});await settled();
  assert.match(f.details.textContent,item?/待核验/:/未提供指数纪律记录/);
  assert.doesNotMatch(f.details.textContent,/高于前日最高点|低于前日最低点/);f.toggle(false);
 }
 f.toggle(true);f.calls.at(-1).reject(Error('fixture private details'));await settled();
 assert.match(f.details.textContent,/读取失败/);assert.doesNotMatch(f.details.textContent,/fixture private/);
 f.toggle(false);f.toggle(true);f.calls.at(-1).resolve({ok:false,error:'fixture'});await settled();assert.match(f.details.textContent,/读取失败/);
});
test('closing, identity changes and route abort discard late data; old viewers receive no read before the owner reauthenticates',async t=>{
 const f=fixture(t);
 f.toggle(true);const closed=f.calls[0];f.toggle(false);assert.equal(closed.signal.aborted,true);f.toggle(true);
 const beforeSwitch=f.calls[1];f.role('view');assert.equal(beforeSwitch.signal.aborted,true);
 closed.resolve({mainline:[{sector:'closed fixture'}]});beforeSwitch.resolve({mainline:[{sector:'old editor'}]});await settled();
 assert.doesNotMatch(f.details.textContent,/closed fixture|old editor/);
 f.toggle(true);assert.equal(f.calls.length,2);f.toggle(false);
 f.role('edit');f.toggle(true);f.calls[2].resolve({idxDisc:historical,mainline:[{sector:'行业样本'}],account:'private sentinel'});await settled();
 assert.match(f.details.textContent,/行业样本/);assert.doesNotMatch(f.details.textContent,/private sentinel/);
 f.role(null);assert.doesNotMatch(f.details.textContent,/行业样本/);f.toggle(true);assert.equal(f.calls.length,3);
 f.role('edit');f.toggle(true);const unmounted=f.calls[3];f.abort.abort();assert.equal(unmounted.signal.aborted,true);
 unmounted.resolve({mainline:[{sector:'after abort'}]});await settled();assert.doesNotMatch(f.details.textContent,/after abort/);
});
