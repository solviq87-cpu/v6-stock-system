// Exercise the actual owner reader with the public discovery selected by the panel.
// Use the synthetic original fixture from strategy/radar-clock-check.cjs, never a transport.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const data=JSON.parse(fs.readFileSync(process.argv[2]));
const {createNextSessionReader}=await import(path.resolve('public/nova/radar-receipt-view.mjs'));
const {raw,root}=data;
const origin=raw.sourceConclusions.find(x=>x.scope==='public');
assert.equal(origin.rootSignalId,root.rows[0].rootSignalId);
const calls=[];
let response;
const ctx={role:'edit',api:async (route,{method})=>{
 assert.equal(method,'GET');
 const expected=new URLSearchParams({view:'next-session-review',day:root.day,code:root.code});
 assert.equal(route,'/api/opportunity-radar?'+expected);
 return {ok:true,result:structuredClone(response)};
}};
const events=[];
const reader=createNextSessionReader(ctx,x=>events.push(x));reader.sync(root.day);
for(const [id,mutate,expected]of [
 ['selected',()=>{},true],['provider',x=>x.anchor.source='other',false],
 ['firstQuote',x=>x.anchor.quoteAt--,false],['firstDiscovery',x=>x.anchor.discoveredAt++,false],
 ['weekend',x=>x.targetDay='2026-12-06',false],['lateClose',x=>x.receivedAt=root.asOf+1,false],
 ['differentRule',x=>x.rules[0].version='v2',true],['legacyRules',x=>delete x.rules,true],
 ['originalAgain',()=>{},true]
]) {
 response=structuredClone(root);mutate(response.rows[0]);
 const ok=await reader.load(root.code,root.day,origin);
 assert.equal(ok,expected,id);const {status,lines}=events.at(-1);
 assert.equal(status,expected?'received':'unavailable');
 const text=lines.join(' '),price=text.includes('收盘 10.50 元'),statistics=text.includes('平均价格变化');
 assert.equal(price,expected);assert.equal(statistics,expected&&id!=='differentRule');
 calls.push({id,ok,price,statistics});
}
reader.stop();
assert.equal(await reader.load(root.code,root.day,origin),false);
console.log(JSON.stringify({scope:'synthetic owner selected root, no external requests',calls,stopped:true}));
