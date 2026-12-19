import test from 'node:test';import assert from 'node:assert/strict';
import {dispatchBinding} from '../public/nova/muse-wiring-runtime.mjs';
import {fuseQuotes,cacheGet,calcSpeed,mainFundFlow,orderBook,radarEvents,screenSources} from '../public/nova/takeover-03.mjs';
import {pickFresher,rankSources,classifyState} from '../public/nova/takeover-01.mjs';
import {registry} from '../public/nova/muse-wiring-registry.mjs';
const NOW=1797600000000;
test('红队:分发适配器使双参handler可达且空载荷不假成功',()=>{
 assert.equal(dispatchBinding('C13',{role:'edit',action:'read'}).state,'executed');assert.equal(dispatchBinding('C13',{role:'edit',action:'read'}).semanticLevel,'partial'); // 判定跑完但层级partial，不等于正式验收
 assert.equal(dispatchBinding('C13',{}).ok,false);
 assert.equal(dispatchBinding('FN022',{role:'edit',action:'holdings.add',code:'600000',qty:100,cost:10,a:{account:'A',date:'2026-12-18',revision:1,fingerprint:'a'.repeat(64),status:'reconciled',cash:100,availableCash:80,reservedCash:20,equity:1000,marketValue:900,positions:[{code:'600000',shares:100,cost:9,available:100}]},b:{account:'A',date:'2026-12-18',revision:1,fingerprint:'a'.repeat(64),status:'reconciled',cash:100,availableCash:80,reservedCash:20,equity:1000,marketValue:900,positions:[{code:'600000',shares:100,cost:9,available:100}]}}).state,'executed');
});
test('红队:行情串股/估算冒充/未来缓存不报原生',()=>{
 assert.equal(fuseQuotes([{code:'600000',price:10,at:NOW,source:'a'},{code:'000001',price:10.01,at:NOW,source:'b'}],NOW).kind,'missing');
 assert.equal(fuseQuotes([{code:'600000',price:10,at:NOW,source:'m',kind:'estimated'}],NOW).kind,'estimated');
 assert.equal(cacheGet({value:10,at:NOW+3600000,kind:'estimated'},NOW).kind,'missing');
 assert.equal(cacheGet({value:null,at:NOW},NOW).kind,'missing');
 assert.equal(cacheGet({value:10,at:NOW,kind:'estimated'},NOW).kind,'estimated');
 assert.equal(calcSpeed([{code:'600000',price:10,at:NOW-59000},{code:'000001',price:11,at:NOW}],60000,NOW).kind,'missing');
 assert.equal(mainFundFlow([{code:'600000',amount:2000000,side:'buy'},{code:'000001',amount:2000000,side:'sell'}],1000000).kind,'missing');
 assert.equal(orderBook({code:'600000',at:Date.now(),bids:[{price:-5,vol:10}],asks:[{price:-6,vol:10}]}).kind,'missing');
 assert.equal(orderBook({code:'600000',at:Date.now(),bids:[{price:9,vol:1},{price:10,vol:1}],asks:[{price:12,vol:1},{price:11,vol:1}]}).spread,1);
 const r=radarEvents([{code:'600000',type:'x',at:NOW},{code:'600000',type:'x',at:NOW+3600000}],NOW);
 assert.equal(r[0].freshness,'fresh');
 assert.equal(screenSources([{id:'f',cost:'free',license:'explicit',reachable:true,fields:['price'],evidence:'official-doc',latencyMs:-99999}]).accepted.length,0);
});
test('红队:主备/排序/状态脏数据',()=>{
 assert.equal(pickFresher({code:'600000',price:10,quoteAt:NOW-1000},{code:'000001',price:-3,quoteAt:NOW+86400000},NOW).value,null);
 assert.equal(pickFresher({price:9,quoteAt:1},{price:9,quoteAt:2},NOW).value,null);
 assert.equal(rankSources([{id:'a',successRate:2,staleRate:-1,conflictRate:0}])[0].score,null);
 assert.equal(classifyState({value:'abc'}),'unknown');
});
test('红队:注册表空回包与NaN不标已确认正常',()=>{
 const vm=registry.buildCardViewModel('C01',{'/api/state':{},'/api/diag':{}});
 for(const r of vm.routes)assert.notEqual(r.dataState,'ok',r.path);
 const c06=registry.buildCardViewModel('C06',{'/api/kline':{code:'000001',rows:[{date:'2020-01-01',open:NaN,close:0}]}});
 const k=c06.routes.find(r=>r.path==='/api/kline');
 assert.notEqual(k.dataState,'ok');
 assert.equal(k.fields.find(f=>f.field==='rows[].open').missing,true);
});
