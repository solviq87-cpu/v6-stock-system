import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const i=html.indexOf('var pausedCheckAt='),j=html.indexOf('if(isLive()){\n  $("#refreshNow")',i);
test('the existing timer keeps only the owner check while paused and coalesces slow reads',async()=>{
 assert.ok(i>0&&j>i);
 let tick,start=15000,release,auth=0,market=0,stopped=false;
 const c={paused:true,document:{hidden:false},bootView:{isConnected:true},isLive:()=>true,chKey:{basePeriod:5},
  TianShuAPI:{auth:{me:()=>{auth++;return new Promise(r=>{release=r;});}}},
  chans:[{age:0,left:0}],lastTick:0,Date:{now:()=>start},chanRender(){},expireBreadth(){},
  fetchChan(){market++},setInterval(fn){tick=fn;return 1},clearInterval(){stopped=true}};
 vm.runInNewContext(html.slice(i,j),c);
 tick();start+=6000;tick();assert.equal(auth,1);assert.equal(market,0);
 release();await new Promise(r=>setImmediate(r));
 tick();assert.equal(auth,2);release();await new Promise(r=>setImmediate(r));
 start+=4999;tick();assert.equal(auth,2);start+=1;tick();assert.equal(auth,3);
 release();await new Promise(r=>setImmediate(r));
 c.document.hidden=true;start+=6000;tick();assert.equal(auth,3);
 c.document.hidden=false;c.paused=false;tick();assert.equal(market,1);assert.equal(auth,3);
 c.bootView.isConnected=false;tick();assert.equal(stopped,true);
});
