import test from 'node:test';import assert from 'node:assert/strict';
import {fuseQuotes,mainFundFlow,orderBook,screenSources} from '../public/nova/takeover-03.mjs';
import {reconcileLedgers,signoffGate,regressionVerdict,concentration,limitFill} from '../public/nova/takeover-04.mjs';
import {rolePermission,sessionExpired,backupManifest,lockLease,integrityCheck} from '../public/nova/takeover-06.mjs';
import {judgeEvidence,validateBars,dedupeMoves} from '../public/nova/takeover-02.mjs';
import {timeSplit,rollingHitRate,strategyHealth} from '../public/nova/takeover-05.mjs';
import {extractRows} from '../public/nova/muse-wiring-cards.mjs';
import {aggregateKline} from '../public/nova/muse-wiring-stock.mjs';
const NOW=Date.now();
test('L6-005 无code/串股不融合，单源不高置信',()=>{
 assert.equal(fuseQuotes([{price:10,at:NOW,source:'a'},{price:10.01,at:NOW,source:'b'}],NOW).kind,'missing');
 assert.equal(fuseQuotes([{code:'600000',price:10,at:NOW,source:'a'}],NOW).confidence,'low');
 assert.equal(fuseQuotes([{code:'600000',price:10,at:NOW,source:'a'},{code:'600000',price:20,at:NOW,source:'b'}],NOW,NaN).kind,'missing');
});
test('L6-006/011 双账勾稽与签收基线',()=>{
 const base={account:'A',date:'2026-12-18',revision:1,fingerprint:'a'.repeat(64),status:'reconciled',cash:1000,availableCash:800,reservedCash:200,equity:11000,marketValue:10000,positions:[{code:'600000',shares:1000,cost:10}]};
 assert.equal(reconcileLedgers(base,base).ok,true);
 assert.equal(reconcileLedgers({...base,equity:999999},{...base,equity:999999}).ok,false);
 assert.equal(reconcileLedgers({...base,date:'2026-99-99'},{...base,date:'2026-99-99'}).ok,false);
 assert.equal(signoffGate({total:1,passed:1,failed:0,blocked:0,untested:0,unknown:0},{caseId:'x',log:'x',revision:'x',fingerprint:'x'}).allowed,false);
 assert.equal(regressionVerdict({passed:1,failed:0},{}).pass,false);
});
test('L6-029/031/032 算法反例',()=>{
 assert.equal(judgeEvidence([{id:1,value:10,threshold:10,op:'>'}])[0].status,'miss');
 assert.equal(judgeEvidence([{id:1,value:5,threshold:10,op:'=='}])[0].status,'miss');
 assert.equal(judgeEvidence([{id:1,value:5,threshold:10,op:'??'}])[0].status,'unknown');
 assert.equal(validateBars([{date:'2026-02-30',open:-5,high:-1,low:-9,close:-2,volume:-100}],'600000').ok,false);
 assert.equal(dedupeMoves([{code:'600000',type:'up',at:'2026-12-18T10:00:00+08:00'},{code:'600000',type:'up',at:'2026-12-18T03:00:00Z'}])[0].at,'2026-12-18T03:00:00Z');
 assert.equal(mainFundFlow([{code:'600000',amount:1e6,side:'unknown'}],1e5).kind,'missing');
 assert.equal(orderBook({code:'600000',at:NOW,bids:[{price:11,vol:1}],asks:[{price:10,vol:1}]},NOW).kind,'missing');
 assert.equal(screenSources([{id:'x',cost:'free',license:'explicit',reachable:true,fields:['price']}]).accepted.length,0);
 assert.equal(concentration([{code:'600000',qty:1000,price:10},{code:'000001',qty:100000}],100000).kind,'missing');
 assert.equal(concentration([{code:'600000',qty:4000,price:10},{code:'600000',qty:4000,price:10}],100000).maxSingle.pct,80);
 assert.equal(limitFill('buy',999,11,9,1).fillable,false);
 assert.equal(limitFill('whatever',10,11,9,100).fillable,false);
});
test('L6-033/034 学习与安全反例',()=>{
 assert.equal(timeSplit(Array.from({length:30},(_,i)=>({time:1000}))).kind,'missing');
 assert.equal(rollingHitRate([...Array(19).fill(null),5],20).value.at(-1),null);
 assert.notEqual(strategyHealth([100,...Array(29).fill(-1)]).health,'healthy');
 assert.equal(rolePermission('__proto__','read').allowed,false);
 assert.equal(sessionExpired({issuedAt:NOW-86400000},NOW).expired,true);
 assert.equal(backupManifest({version:'1',createdAt:NOW,files:[{name:'../../etc/passwd',size:0,hash:'d41d8cd98f00b204e9800998ecf8427e'}]}).recoverable,false);
 assert.equal(lockLease({},NOW,undefined).granted,false);
 assert.equal(integrityCheck('x','x','bogus').ok,false);
});
test('L6-026/027 行提取与K线',()=>{
 assert.deepEqual(extractRows({warnings:[{msg:'x'}]}),[]);
 assert.equal(extractRows({rows:[],items:[{code:'600000'}]}).length,1);
 const k=aggregateKline([{date:'2026-01-05',open:-5,high:1,low:99,close:0,volume:-100},{date:'2026-01-05',open:10,high:11,low:9,close:10,volume:100}],'week');
 assert.equal(k.rows[0].volume,100);assert.equal(k.skipped,1);
});
import {readFileSync} from 'node:fs';
test('L6-061 预览代次守卫已定义',()=>{
 const html=readFileSync(new URL('../public/nova/muse-wiring-preview.html',import.meta.url),'utf8');
 assert.match(html,/function beginSec\(/);assert.match(html,/function curSec\(/);
 assert.doesNotMatch(html,/423条第一轮/);
});
