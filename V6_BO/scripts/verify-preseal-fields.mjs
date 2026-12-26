// Cross-check immutable browser receipts, without starting the producer again.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {presealFacts,presealEventText} from '../public/nova/market.js';
process.env.TZ='Asia/Shanghai';
const read=name=>JSON.parse(readFileSync(new URL('../../docs/validation/fayo-1149-'+name+'.json',import.meta.url)));
const first=read('preseal182'),original=first.response;
const later=read('paths188').paths.find(x=>x.route==='preseal'&&x.role==='edit');
const findings=[];
for(const packet of [original,later.data]){
 const {day,summary,source}=presealFacts(packet);
 assert.equal(day,packet.snapshotDay);
 assert.equal(packet.day,day.replaceAll('-',''));
 assert.equal(new Date(packet.asOf+28800000).toISOString().slice(0,10),day);
 assert.equal(packet.preRate,Math.round(packet.preN*1000/packet.sealedN)/10);
 assert.match(source,/保留记录，待复核/);
 findings.push({day,asOf:packet.asOf,summary,source});
}
assert.ok(original.asOf<later.data.asOf);
const rows=original.items;
assert.deepEqual(new Set(rows.map(x=>x.code)),new Set([...Object.keys(first.prior),...first.sentinel.map(x=>x.code)]));
assert.equal(new Set(rows.map(x=>x.code)).size,rows.length);
for(const row of rows){
 assert.equal(row.firstSealAt,first.seals[row.code]);
 assert.equal(row.result,'封板');
 if(row.priorAt){
  assert.equal(row.priorAt,first.prior[row.code]);
  assert.ok(row.priorAt<row.firstSealAt);
 }
}
for(const screen of first.roles){
 assert.equal(screen.checkedCards,rows.length);
 for(const text of [screen.summary,screen.frozen]){
  assert.ok(text.includes(findings[0].day)&&text.includes(findings[0].summary));
 }
 assert.deepEqual(screen.items,rows.map(presealEventText));
}
let earlier=0;
for(const [code,text] of Object.entries(later.text)){
 assert.ok(text.includes(code)&&text.includes('不代表可成交'));
 if(text.includes('未确认提前发现'))continue;
 const pair=text.match(/留档 (\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d) · 首封记录 (\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d)/);
 assert.ok(pair&&pair[1]<pair[2],code);
 earlier++;
}
assert.equal(earlier,later.data.preN);
const boundary=[ [null,null,null], [0,0,null], [1,0,0] ].map(([sealedN,preN,preRate])=>
 presealFacts({sealedN,preN,preRate}).summary);
assert.deepEqual(boundary,['当日涨停池待确认','在池 0 只 · 封板前发现 0 只 · 占比 暂无分母','在池 1 只 · 封板前发现 0 只 · 占比 0%']);
for(const [sealedN,preN,preRate] of [[0,0,0],[1,2,200],[11,5,50],[1,-1,-100],[11,5,null]])
 assert.equal(presealFacts({sealedN,preN,preRate}).summary,'当日涨停池待确认');
console.log(JSON.stringify({findings,firstCodes:rows.map(x=>x.code),laterVisible:Object.keys(later.text).length,
 laterEarlier:earlier,displayBoundaryOnly:boundary},null,2));
