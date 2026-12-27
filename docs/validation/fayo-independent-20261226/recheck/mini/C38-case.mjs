// C38 isolated timing regression, 522f98cebfd7adff52c422fb73255dfe01823e55.
// node C38-case.mjs /path/to/pinned/repo [/path/to/proposed/V6_BO/server.js]
// Original unadjusted prices and arrival times. Controlled provider/cache bridge.
// No service is launched. No file is modified or request sent.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const root=resolve(process.argv[2],'V6_BO');
const require=createRequire(root+'/server.js');
const src=readFileSync(process.argv[3]||root+'/server.js','utf8');
const project=(await import(pathToFileURL(root+'/public/nova/phoenix-card-readouts.mjs'))).abnormalMoveRows;
const sha=b=>createHash('sha256').update(b).digest('hex');
const start=Date.parse('2026-12-26T13:34:16.107Z');
const arrival=Date.parse('2026-12-26T13:34:18.533Z');
const holder={code:'000795',name:'时点复核样本',price:11.47,floatCap:12803000000,
  tradeDate:'2026-12-25',quoteAt:1798186470000,receivedAt:1798291298111,
  quoteSource:'tencent',priceBasis:'unadjusted'};
const S={stocks:[holder],stocksAt:holder.receivedAt,
  stocksVersion:'23c2e0a209a2cd1251ba222a6593a5945c62e8e03c326f0d962ac91153c22e94',klineRevision:1};
// The two intermediate dates only establish the 4-row span for this isolated reader.
// The endpoints and receipt clocks are independently checked in head522f/move.json.
const closes=[{date:'2026-12-22',close:9.17},{date:'2026-12-23'},{date:'2026-12-24'},{date:'2026-12-25',close:11.47}];
let clock=start;
class Clock extends Date { static now(){return clock;} }
const state={S,require,Date:Clock,ABMOVE_CACHE_MS:60000,_abMoveCache:{busy:false,ts:0,data:null},
  reviewSnapshotFields:require('./src/core/recommendation-evidence-review').reviewQuoteSnapshotFields,
  sectorOfStock:()=>'',isMarketOpenNow:()=>false,sessionStarted:false,
  klineLastDate:rows=>rows.at(-1).date,setImmediate,console};
const extract=(from,to)=>{
 const a=src.indexOf(from),b=src.indexOf(to,a);
 assert(a>=0&&b>a);return src.slice(a,b);
};
const projectHistory=extract('  const read=(rows,snapshot,cacheLayer,cacheAt=null,lastAttemptAt=null)=>{','  // ⛔⛔ 2026-10-27 le 轮');
const bridge=vm.runInNewContext('(audit,rows,snapshot)=>{const minimumBars=4,cacheOnly=true;'+projectHistory+";return read(rows,snapshot,'source')}",state);
let attempts=0;
state.klineRows=async(code,n,{cacheOnly,scanAudit:audit})=>{
 assert.equal(code,'000795');assert.equal(n,4);
 if(cacheOnly){audit.reason='cacheMiss';return [];}
 attempts++;clock=arrival;
 return bridge(audit,closes,{src:'tx',receivedAt:arrival});
};
const junk=readFileSync(root+'/analysis.js','utf8').match(/function isJunkName\(name\).*$/m)[0];
const cap=src.match(/function capTooSmall\(s\).*$/m)[0];
const producer=extract('function abMoveThreshold(','function mobileAbnormalMove(');
const scan=vm.runInNewContext([junk,'const A={isJunkName};',cap,producer,'scanAbnormalMove'].join('\n'),state);
const load=await scan({force:true});
const cached=await scan({cacheOnly:true});
assert.equal(attempts,1);assert.equal(JSON.stringify(load),JSON.stringify(cached));
assert.equal(cached.status,'ok');assert.equal(cached.total,1);assert.equal(cached.totalScanned,1);
assert.equal(cached.items[0].historyEvidence.receivedAt,arrival);
assert.equal(cached.items[0].gain,25.08);
const screen=project(cached,null,arrival);
const entry=screen.rows.find(([label])=>label.endsWith('000795'));
const late=structuredClone(cached);late.items[0].historyEvidence.receivedAt=arrival+1;
assert(!project(late,null,arrival).rows.some(([label])=>label.endsWith('000795')));
console.log(JSON.stringify({sha256:sha(src),ticker:holder.code,originalStart:start,originalReceipt:arrival,
  delayMs:arrival-start,asOf:cached.asOf,reported:cached.total,evaluated:cached.totalScanned,
  gain:cached.items[0].gain,visible:!!entry,issues:screen.issues,rejectedFutureAtPlus1ms:true,
  scope:'Isolated timing regression with retained price endpoints and unadjusted time series. No qfq provider authentication or live capture.'},null,2));
assert.equal(cached.asOf>=arrival&&!!entry,true,'A completed eligible hit disappears when history is received during the scan');
