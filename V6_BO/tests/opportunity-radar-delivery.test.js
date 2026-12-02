'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),start=source.indexOf('let _opportunityRadar=null,'),end=source.indexOf('function recordRadarQueue(',start);
assert.ok(start>=0&&end>start);
const read=rows=>new Function('PUSH_LOG','require',source.slice(start,end)+';return opportunityDeliveryReceipt;')(rows,require('node:module').createRequire(path.join(__dirname,'../server.js')));
const id='a'.repeat(64),rec=(status,patch={})=>({status,ts:1000,extra:{signalRefs:[{signalId:id}]},...patch});
test('actual server radar receipt reuses original classification and never exposes raw private gateway messages',()=>{const canary='private-canary-address',rows=[rec('拒绝 '+canary)],get=read(rows);const failed=get({signalId:id});assert.equal(failed.statusCode,'unconfirmed');assert.equal(failed.deviceDelivery,'unknown');assert.doesNotMatch(JSON.stringify(failed),new RegExp(canary));rows.unshift(rec('✅ 已送达'));const accepted=get({signalId:id});assert.equal(accepted.statusCode,'gateway-accepted');assert.equal(accepted.gatewayAccepted,true);assert.equal(accepted.deviceDelivery,'unknown');assert.equal(rows[0].status,'✅ 已送达');});
test('missing or malformed original references cannot create a receipt',()=>{const rows=[rec('✅ 已送达',{extra:{signalRefs:{arbitrary:'bad'}}})],get=read(rows);assert.equal(get({signalId:id}),null);});
