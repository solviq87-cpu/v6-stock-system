import test from 'node:test';
import assert from 'node:assert/strict';
import {keyboardViewport,attachMobileViewport} from '../public/nova/mobile-viewport.mjs';
const normal={mobile:true,editable:true,layoutHeight:844,baselineHeight:844,visibleHeight:844,scale:1};
test('visual viewport obstruction retains the visible height and origin without a device offset',()=>{
 assert.deepEqual(keyboardViewport({...normal,visibleHeight:390,offsetTop:42}),{height:390,top:42,inset:412});
 assert.deepEqual(keyboardViewport({...normal,layoutHeight:390,visibleHeight:390}),{height:390,top:0,inset:0});
});
test('pinch zoom, noneditable focus, desktop, normal chrome and invalid geometry do not hide the navigation',()=>{
 for(const patch of [{},{visibleHeight:790},{visibleHeight:390,scale:2},{visibleHeight:390,mobile:false},
  {visibleHeight:390,editable:false},{visibleHeight:NaN},{visibleHeight:-1},{offsetTop:-1},{offsetTop:900,visibleHeight:1}]){
  assert.equal(keyboardViewport({...normal,...patch}),null);
 }
});
test('observer clears geometry on blur, rotation, zoom and disposal, without touching application state',()=>{
 const root={clientWidth:390,clientHeight:844,dataset:{},style:{values:new Map(),setProperty(k,v){this.values.set(k,v);},removeProperty(k){this.values.delete(k);}}};
 const doc=new EventTarget();doc.documentElement=root;doc.activeElement=null;
 const win=new EventTarget();const viewport=new EventTarget();Object.assign(viewport,{height:844,offsetTop:0,scale:1});win.visualViewport=viewport;
 win.matchMedia=()=>({matches:true});let queued=null;
 win.requestAnimationFrame=fn=>{queued=fn;return 1;};win.cancelAnimationFrame=()=>{queued=null;};
 const fire=(target,type)=>{target.dispatchEvent(new Event(type));const callback=queued;queued=null;callback?.();};
 const dispose=attachMobileViewport(win,doc);
 assert.equal(root.dataset.fyKeyboard,undefined);
 doc.activeElement={matches:()=>true};fire(doc,'focusin');viewport.height=390;fire(viewport,'resize');
 assert.equal(root.dataset.fyKeyboard,'open');assert.equal(root.style.values.get('--fy-keyboard-inset'),'454px');
 viewport.scale=2;fire(viewport,'resize');assert.equal(root.dataset.fyKeyboard,undefined);
 viewport.scale=1;viewport.height=390;fire(viewport,'resize');assert.equal(root.dataset.fyKeyboard,'open');
 root.clientWidth=844;root.clientHeight=390;fire(win,'resize');assert.equal(root.dataset.fyKeyboard,undefined);
 viewport.height=220;fire(viewport,'resize');assert.equal(root.dataset.fyKeyboard,'open');
 doc.activeElement=null;fire(doc,'focusout');assert.equal(root.dataset.fyKeyboard,undefined);
 dispose();assert.equal(root.style.values.size,0);fire(win,'resize');assert.equal(root.dataset.fyKeyboard,undefined);
});

test('missing optional browser viewport APIs never block standalone application startup',()=>{
 for(const [win,doc] of [[{},{}],[{}, {documentElement:{}}],[{matchMedia:()=>({matches:false})},{documentElement:{}}]]){
  const dispose=attachMobileViewport(win,doc);assert.equal(typeof dispose,'function');assert.doesNotThrow(dispose);
 }
});
