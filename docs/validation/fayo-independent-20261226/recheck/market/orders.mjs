import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const root=path.resolve(process.argv[2],'V6_BO/public/nova'),local=path.resolve(process.argv[3]);
const expected=process.argv[4]==='proposed';
const {semanticHandlerFor}=await import(root+'/muse-wiring-semantics.mjs');
const {C329_BINDINGS}=await import(root+'/muse-wiring-runtime.mjs');
const {MOD050810_SPECS:{ACT15}}=await import(root+'/muse-semantics-mod050810.mjs');
const {limitFill}=await import(root+'/takeover-04.mjs');
const run=semanticHandlerFor(C329_BINDINGS.find(x=>x.id==='12.a'));
const source=JSON.parse(fs.readFileSync(local+'/edge-input.json'));
const {price,limitUp,limitDown,volume}=source.rows[0];
const cases={realUpper:{price,limitUp,limitDown,volume},lowerBoundary:{price:9,limitUp:11,limitDown:9,volume:1000},
 ordinary:{price:10,limitUp:11,limitDown:9,volume:1000},zero:{price:10,limitUp:11,limitDown:9,volume:0},
 noVolume:{price:10,limitUp:11,limitDown:9},nullVolume:{price:10,limitUp:11,limitDown:9,volume:null},
 noLow:{price:10,limitUp:11,volume:1000},noHigh:{price:10,limitDown:9,volume:1000},noPrice:{limitUp:11,limitDown:9,volume:1000},
 below:{price:8.99,limitUp:11,limitDown:9,volume:1000},above:{price:11.01,limitUp:11,limitDown:9,volume:1000}};
const probes=[],claims=[];
for(const side of ['buy','sell']){
 for(const [name,row] of Object.entries(cases)){
  const direct=limitFill(side,row.price,row.limitUp,row.limitDown,row.volume);
  const actual=run({...row,side});
  probes.push({name,side,direct,readback:{ok:actual.ok,state:actual.state,reason:actual.reason,fillable:actual.computed?.fillable??null}});
  if(expected){
   const value=name==='ordinary'?true:['zero','below','above'].includes(name)?false:null;
   assert.equal(direct.fillable,value,name);
   if(value===null){assert.equal(actual.state,'missing',name);assert(!actual.ok);}
   else assert.equal(actual.computed.fillable,value);
  }
 }
 for(const claimedFillable of [true,false,null]){
  const ops=['desktop','mobile'].flatMap(client=>[
   {client,orderId:'limit',ruleSet:'A',side,price,limitUp,limitDown,volume,claimedFillable},
   {client,orderId:'normal',ruleSet:'B',side:side==='buy'?'sell':'buy',...cases.ordinary,claimedFillable:true}]);
  const a=ACT15.check(ACT15,{orders:ops});
  claims.push({side,claimedFillable,state:a.state,reason:a.reason,ok:a.ok});
  if(expected){assert.equal(a.state,'missing');assert(!a.ok);}
 }
}
const hashes=Object.fromEntries(['takeover-04','muse-wiring-semantics','muse-semantics-mod050810','muse-pipeline'].map(n=>[n,
 createHash('sha256').update(fs.readFileSync(root+'/'+n+'.mjs')).digest('hex')]));
console.log(JSON.stringify({expected,hashes,cases,probes,claims,
 scope:'Private offline checks. realUpper is the 002101 SZSE daily row. All other price cases deliberately isolate boundary logic. Orders are read-only assertion inputs, never submitted.'},null,2));
