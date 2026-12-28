import assert from 'node:assert';
import { payloadRejection } from './muse-wiring-state.mjs';
import {parseAshareQuote,parseAshareChangeDist,cloudMarketRequest,fetchAshareQuote,CLOUD_SOURCES} from './muse-source-cloud.mjs';
// 实测样本(2026-12-19周六抓取,最新日2026-12-18)
const q=parseAshareQuote({ok:true,tier:'free',source:'multi',data:[
 {date:'2026-12-18',open:'1490',last:'1516.44',high:'1522',low:'1486.60',volume:'33470',amount:'5044430000',turnover:'0.27'}]},'sh600519');
assert.equal(q.status,'ok');assert.equal(q.granularity,'daily');assert.equal(q.time,null);
assert.equal(q.latest.last,1516.44);assert.ok(q.notUsableFor.includes('intraday-realtime'));
assert.equal(parseAshareQuote({ok:false},'sh600519').status,'missing');
assert.ok(payloadRejection({ok:false,data:[{date:'2026-12-18',last:'1'}]}));
assert.equal(payloadRejection({ok:true}),null);
assert.equal(parseAshareQuote(null).status,'missing');
const d=parseAshareChangeDist({ok:true,source:'multi',structured:[{'上涨':'1631','下跌':'3726','平盘':'226','涨停':'57','跌停':'22','停牌':'5'}]});
assert.equal(d.up,1631);assert.equal(d.limitUp,57);
assert.equal(parseAshareChangeDist({ok:true}).status,'missing');
// 无APPCODE禁用,不发请求
assert.equal(cloudMarketRequest('aliyunBatch',{security_code:'SH.600099'}).status,'disabled');
assert.equal(cloudMarketRequest('aliyunBatch',{},'X').status,'ready');
assert.equal(cloudMarketRequest('nope',{},'X').status,'invalid');
// 坏代码不发请求;注入fetch验证
assert.equal((await fetchAshareQuote('600519')).status,'invalid');
const f=await fetchAshareQuote('sh600519',{fetchImpl:async()=>({ok:true,json:async()=>({ok:true,source:'multi',data:[{date:'2026-12-18',last:'1'}]})})});
assert.equal(f.status,'ok');
assert.ok(Object.values(CLOUD_SOURCES).every(s=>s.independent===false));
console.log('muse-source-cloud: all tests passed');
