'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {paginateKlineRows,pageContinuity}=require('../src/core/kline-read-pagination');
const {klineObservation}=require('../src/core/quote-observation-view');
const periods=require('../public/assets/picks-periods');
const root=path.join(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const client=fs.readFileSync(path.join(root,'public/assets/picks-three-k.js'),'utf8');

test('historical K-line observations keep closed sessions readable without granting learning eligibility',()=>{
 const code='600000',now=Date.parse('2026-12-12T15:30:00+08:00'),receivedAt=now-86400000;
 const row=date=>({date,open:10,high:11,low:9,close:10,volume:100,volumeUnit:'lots'});
 const snapshot={code,src:'em',adjust:'qfq',receivedAt};
 const quality=(days,session)=>klineObservation(snapshot,days.map(row),{expectedCode:code,now,session});
 assert.equal(quality(['2026-12-09','2026-12-11']).learningEligible,true);
 const repaired={...row('2026-12-11'),rebuilt:true,knownAt:receivedAt};
 const repairedTail=klineObservation(snapshot,[repaired],{expectedCode:code,now});
 assert.equal(repairedTail.rebuiltTail,true);assert.equal(repairedTail.learningEligible,false);
 const earlier=klineObservation(snapshot,[{...repaired,date:'2026-12-09'},row('2026-12-11')],{expectedCode:code,now});
 assert.equal(earlier.rebuiltTail,undefined);assert.equal(earlier.learningEligible,false);
 for(const invalid of [quality(['2026-12-05','2026-12-11']),
  quality(['2026-12-09','2026-12-11'],day=>day!=='2026-12-09')]){
  assert.equal(invalid.tradeDate,'2026-12-11');assert.equal(invalid.mode,'historical-bars');
  assert.equal(invalid.missingReason,'non-trading-session');assert.equal(invalid.learningEligible,false);
 }
 const tail=quality(['2026-12-11'],()=>false);
 assert.equal(tail.dailyFinality,'non-trading-session');assert.equal(tail.dailyBarFinalityUsable,false);
});

function days(n){
 const rows=[];
 for(let i=0;i<n;i++){
  const date=new Date(Date.UTC(2022,0,i+1)).toISOString().slice(0,10);
  const close=10+i*.01;
  rows.push({date,open:close-.02,high:close+.1,low:close-.1,close,volume:1000+i});
 }
 return rows;
}
test('historical exclusive-end cursor returns 240 latest bars then disjoint older pages',()=>{
 const rows=days(650),first=paginateKlineRows(rows,{n:1200});
 assert.equal(first.n,240,'server cap is 240 even when browser asks for 1200');
 assert.equal(first.rows[0].date,rows[410].date);
 assert.equal(first.rows.at(-1).date,rows[649].date);
 assert.equal(first.hasMore,true);
 assert.equal(first.nextEnd,rows[410].date.replace(/-/g,''));
 const second=paginateKlineRows(rows,{n:240,end:first.nextEnd});
 assert.equal(second.n,240);
 assert.equal(second.rows[0].date,rows[170].date);
 assert.equal(second.rows.at(-1).date,rows[409].date);
 assert.ok(second.rows.at(-1).date<first.rows[0].date);
 const third=paginateKlineRows(rows,{n:240,end:second.nextEnd});
 assert.equal(third.n,170);assert.equal(third.hasMore,false);
 assert.equal(third.rows.at(-1).date,rows[169].date);
 const beyond=paginateKlineRows(rows,{end:rows[0].date.replace(/-/g,'')});
 assert.equal(beyond.n,0);assert.equal(beyond.asOf,null);
 assert.equal(beyond.nextEnd,null);
 assert.equal(beyond.hasMore,false);
});
test('historical pagination rejects future leakage, invalid calendar cutoffs and duplicate/unsorted dates',()=>{
 const rows=days(10);
 const boundary=rows[6].date.replace(/-/g,'');
 const slice=paginateKlineRows(rows,{n:20,end:boundary});
 assert.equal(slice.rows.length,6);
 assert.ok(slice.rows.every(x=>x.date<rows[6].date));
 for(const end of ['garbage','20260230','20261301','2026119','20260101z']){
  assert.throws(()=>paginateKlineRows(rows,{end}),/日期/);
 }
 assert.throws(()=>paginateKlineRows([...rows,rows[5]],{}),/重叠|非升序/);
 assert.throws(()=>paginateKlineRows([rows[1],rows[0]],{}),/非升序/);
});
test('server Kline route uses real cursor helper; protected API and both homepage hashes remain locked',()=>{
 assert.match(server,/if \(p === '\/api\/kline' && req\.method === 'GET'\)/);
 const a=server.indexOf("if (p === '/api/kline'");
 // Scope assertions to the whole handler. New input checks can move the
 // response past a byte offset; adjacent endpoints must never satisfy it.
 const boundary=server.indexOf("\n  if (p === '",a+1);
 assert.ok(a>=0&&boundary>a,'locate complete Kline handler');
 const route=server.slice(a,boundary);
 assert.match(route,/const page = [^;]+\.paginateKlineRows\(\s*series,\s*\{[^}]*end: cursor/);
 assert.match(route,/json\(res, \{\s*ok: true, code,[^}]*\.\.\.page,/);
 assert.match(route,/\.\.\.page/); // cursor, hasMore and date come from the page object
 assert.doesNotMatch(route,/findIndex\(r => String\(r\.date\).*< end/);
 assert.match(client,/PAGE_SIZE=240,MAX_PAGES=6/);
 assert.match(client,/const hiddenFirst=period!=='day'&&hasMore&&bars.length>0/);
 assert.match(client,/hiddenFirst\?bars\.slice\(1\):bars/);
 assert.match(client,/最早未完整周期已隐藏/);
 assert.match(client,/更早历史未向前推进/);
 assert.match(client,/hasMore=true;/);
 assert.match(client,/最早周期不展示/);
 assert.match(client,/\&end=/);
 assert.doesNotMatch(client,/force=1|method:'POST'/);
});
test('month/year lazy loading asks for more real pages while day-only selection stays at one request',async()=>{
 const data=days(1200),buttons=['day','month','year'].map(period=>({
  dataset:{period},classList:{toggle(){}},setAttribute(){},listeners:{},addEventListener(name,fn){this.listeners[name]=fn;}
 }));
 class El{
  constructor(tag='div'){this.tag=tag;this.textContent='';this.children=[];this.attributes={};}
  replaceChildren(...items){this.children=items;}
  append(...items){this.children.push(...items);}
  setAttribute(key,value){this.attributes[key]=value;}
  scrollIntoView(){}
 }
 const els=Object.fromEntries(['pickDetailCode','pickDetailCaption','detailReasons','detailRisk',
  'detailQuote','periodStatus','periodChart','pickDetail'].map(id=>[id,new El()]));
 const listeners={},requests=[];
 const fakeFetch=async url=>{
  requests.push(url);
  const u=new URL(url,'http://localhost');
  const page=paginateKlineRows(data,{n:u.searchParams.get('n'),end:u.searchParams.get('end')||''});
  const code=u.searchParams.get('code');
  const series=data.filter(r=>r.date<=page.rows.at(-1).date);
  const continuity=pageContinuity(series,page,code,'day',{src:'tx',adjust:'qfq'});
  return {ok:true,json:async()=>({ok:true,code,...page,continuity})};
 };
 const context={
  window:{V6PicksPeriods:periods},
  document:{getElementById:id=>els[id],createTextNode:s=>({textContent:s}),
   createElement:name=>new El(name),createElementNS:(_ns,name)=>new El(name),
   querySelectorAll:()=>buttons,addEventListener:(name,cb)=>listeners[name]=cb},
  matchMedia:()=>({matches:false}),fetch:fakeFetch,AbortController,URL,
  Date,Math,String,Number,Array,Error,Object
 };
 vm.runInNewContext(client,context);
 listeners['v6:picks-select']({detail:{code:'000001',name:'Test stock',
  reasons:['服务器确实返回的命中条件'],risk:'unknown'}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests.length,1,'day should only need latest 240 rows');
 assert.match(requests[0],/n=240/);
 buttons[1].listeners.click();
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(requests.length>=3,'month should ask for older pages');
 assert.ok(requests.slice(1).every(u=>u.includes('&end=')));
 assert.match(els.periodStatus.textContent,/月K/);
 const afterMonth=requests.length;
 buttons[2].listeners.click();
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(requests.length>=afterMonth,'year reuses cached daily bars');
 assert.match(els.periodStatus.textContent,/年K/);
 assert.ok(els.periodChart.children.some(x=>x.tag==='svg'));
 assert.match(els.periodStatus.textContent,/最新周期可能未结束/);
 listeners['v6:picks-unauthorized']();
 assert.match(els.periodStatus.textContent,/权限已失效/);
 assert.equal(els.periodChart.children[0].textContent,'没有已选择的股票');
});
test('invalid instrument or malformed date never issues a history read',async()=>{
 const a=server.indexOf("if (p === '/api/kline' && req.method");
 const route=server.slice(a,server.indexOf("if (p === '/api/review-detail'",a));
 const run=new Function('u','detailBars','json','require',"const p='/api/kline',req={method:'GET'},res={};"+route);
 for(const [query,count] of [['code=60-0000',0],['code=600000&end=2026-02-29',0],['code=600000&end=20261-2-16',0],['code=600000&end=2024-02-29',1],['code=600000&end=20261216',1]]){
  let reads=0;
  const result=await new Promise(resolve=>run(new URL('http://localhost/?'+query),async()=>{reads++;return {rows:[]};},(_,body)=>resolve(body),require('node:module').createRequire(path.join(root,'server.js'))));
  assert.equal(reads,count,query);assert.equal(result.ok,false);assert.match(result.error,count?/暂无/:/格式/);
 }
});
test('detail routes reject ambiguous identifiers and invalid focus days before history, analysis or private reads',async()=>{
 const r=require('node:module').createRequire(path.join(root,'server.js'));
 for(const p of ['/api/analyze','/api/kline-marks','/api/kline']){
  const start=server.indexOf("if (p === '"+p+"' && req.method");
  assert.ok(start>0);
  const route=server.slice(start,server.indexOf('\n  }',start)+4);
  const run=new Function('u','p','detailBars','analyzeStock','isEditorReq','json','require',"const req={method:'GET'},res={};"+route);
  const checks=[['code=00-0586',0],['code=000586&code=600000',0],['code=000586',1]];
  if(p==='/api/kline-marks')checks.push(...['20261216x','2026-02-29','2026-1-216','20261216&date=20261217','today',''].map(date=>['code=000586&date='+date,0]),
    ['code=000586&date=20261216',1],['code=000586&date=2026-12-16',1]);
  if(p==='/api/kline')checks.push(['code=000586&end=20261216&end=20261217',0],['code=000586&period=day&period=month',0],
    ...['n=21&n=30','n=20.5','n=1e2','n=0','n=-30','n=','n=9007199254740992','period=week',
      'period=day&day=2026-12-17','period=minute&day=2026-12-17&end=20261218','period=minute&day=2026-12-17&n=30']
      .map(suffix=>['code=000586&'+suffix,0]),['code=000586&n=1200',1]);
  for(const [query,count] of checks){
   let reads=0,roles=0;
   const read=async()=>{reads++;return {rows:[],ok:false}};
   const reply=await new Promise(resolve=>run(new URL('http://localhost/?'+query),p,read,read,()=>{roles++;return false;},(_,body)=>resolve(body),r));
   assert.equal(reads,count,p+' '+query);
   if(!count){assert.equal(roles,0);assert.equal(reply.ok,false);}
  }
 }
});

test('stock detail uses one admitted session, forbids watcher-driven replica sync, rechecks on expiry',async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'stock-read-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const clockFile=path.join(dir,'clock'),now=Date.now();
 fs.writeFileSync(clockFile,String(now));
 const anchor='async function detailBars(code, historyCursor=\'\') {';
 const serverSource=server.replace(anchor,anchor+`
   if(fs.existsSync('wait-stock-test')){
     fs.writeFileSync('observing-stock-test','');
     while(fs.existsSync('wait-stock-test'))await new Promise(done=>setTimeout(done,10));
   }
   const testBars=JSON.parse(fs.readFileSync('studio-fixture.json','utf8')).rows;
   return {rows:testBars,history:{code,src:'tx',adjust:'qfq',rows:testBars,receivedAt:Date.now()},meta:{}};
 `)
 .replace('async function pullPaperDownstream() {',"async function pullPaperDownstream() {fs.writeFileSync('paper-pull-test','');return;")
 .replace('let _quantPicksCache = { ts: 0, data: null, busy: false };', `S.config.pushRole='replica';let _quantPicksCache = { ts: 0, data: null, busy: false };`);
 const f=await createFixture({serverSource,count:1,clockFile});
 t.after(()=>f.close());
 const marks='/api/kline-marks?code=600000',analyze='/api/analyze?code=600000';
 const synced=path.join(f.tmp,'paper-pull-test');
 fs.rmSync(synced,{force:true});
 const search='/api/search?q=600000';
 const read=(path,method='GET')=>f.request(path,method,method==='POST'?{}:null,f.deviceToken);
 assert.equal((await f.request(search,'GET',null,f.viewerToken)).status,403);
 assert.equal((await read(search,'POST')).status,405);
 for(const suffix of ['&q=000586','%00','%0a']){
   const denied=await read(search+suffix);
   assert.equal(denied.status,400);assert.equal(denied.body.items,undefined);
 }
 for(const suffix of ['&token='+f.token,'&token='+f.viewerToken+'&token='+f.viewerToken]){
   const denied=await read(search+suffix);
   assert.equal(denied.body.ok,false);assert.equal(denied.body.items,undefined);
 }
 const hits=(await read(search)).body.items;
 assert.deepEqual(hits.map(x=>x.code),['600000']);
 assert.deepEqual(hits,(await f.request(search)).body.items);
 assert.equal(hits[0].paper,undefined);
 for(const url of [marks,analyze]){
   assert.equal((await f.request(url,'POST',{})).status,405);
   assert.equal((await f.request(url+'&token='+f.token,'GET',null,f.viewerToken)).body.ok,false);
   const view=await f.request(url,'GET',null,f.viewerToken);
   assert.equal(view.status,403);assert.equal(view.body.locked,true);assert.equal(view.body.paper,undefined);
 }
 assert.equal(fs.existsSync(synced),false);
 const editor=await f.request(marks);
 assert.ok(editor.body.paper);assert.equal(editor.body.canSeePaper,true);
 assert.ok(fs.existsSync(synced));
 const pause=path.join(f.tmp,'wait-stock-test'),started=path.join(f.tmp,'observing-stock-test');
 fs.writeFileSync(pause,'');
 const result=f.request(analyze);
 for(let n=0;n<120&&!fs.existsSync(started);n++)await new Promise(done=>setTimeout(done,10));
 assert.ok(fs.existsSync(started));
 fs.writeFileSync(clockFile,String(now+2*3600000));fs.unlinkSync(pause);
 const late=await result;
 assert.equal(late.status,401);assert.equal(late.body.locked,true);assert.equal(late.body.paper,undefined);
});

test('analyze cannot borrow a quote date for missing or unidentified daily history',async()=>{
 const start=server.indexOf('  async function analyzeStock(code, canPaper, archived)');
 const method=server.slice(start,server.indexOf("\n  if (p === '/api/analyze'",start));
 const r=require('node:module').createRequire(path.join(root,'server.js'));
 const quote={code:'600000',tradeDate:'2026-12-18',price:10,pct:0};
 for(const rows of [[],[{date:'2026-12-17',close:10}]]){
  const analyze=new Function('detailBars','detailQuote','stockNameOf','require','analysisQuoteRows',method+';return analyzeStock;')(
   async()=>({rows,history:{rows,src:'tx'}}),()=>quote,()=>'',r,()=>[]);
  const result=await analyze(quote.code,false);
  assert.equal(result.asOf,null);assert.equal(result.ma,null);assert.equal(result.flow,null);
  assert.equal(result.currentQuote.tradeDate,quote.tradeDate);assert.equal(result.pct,0);
  assert.equal(result.historyStatus,rows.length?'unverified':'unavailable');
  assert.equal(result.paper,undefined);assert.match(result.paperHidden,/只读/);
  assert.equal(result.fourteenReview.canTrain,false);
  if(rows.length){
   const gap=new Function('detailBars','detailQuote','stockNameOf','require','analysisQuoteRows',method+';return analyzeStock;')(
    async()=>({rows,history:{rows,src:'tx'}}),()=>null,()=>'',r,()=>[]);
   const missing=await gap(quote.code,false);
   assert.equal(missing.price,null);assert.equal(missing.pct,null);assert.equal(missing.priceAsOf,null);
   assert.equal(missing.canNotify,false);assert.equal(missing.canTrade,false);
  }
 }
});

test('K-line averages use preceding observations across page boundaries without future or incomplete candles',()=>{
 const {pageAverages}=require('../src/core/kline-read-pagination');
 const start=server.indexOf('function klineMaOf(rows) {');
 const calculate=new Function(server.slice(start,server.indexOf('\n}',start)+2)+';return klineMaOf')();
 const rows=days(132).map((bar,i)=>({...bar,close:i+1,periodComplete:true}));
 const page=paginateKlineRows(rows,{n:30,end:rows[120].date}).rows;
 assert.equal(page.length,30);
 const ma=pageAverages(rows,page,calculate);
 for(const n of [5,10,20,60]){
  assert.deepEqual(ma['ma'+n],page.map(r=>r.close-(n-1)/2));
 }
 rows[119].periodComplete=false;
 rows[90].periodComplete=false;
 const masked=pageAverages(rows,page,calculate);
 assert.equal(masked.ma5[0],null);
 assert.equal(masked.ma5[4],null);
 assert.equal(masked.ma5[5],94);
 assert.equal(masked.ma5.at(-1),null);
 assert.equal(masked.ma60.at(-2),null);
 assert.throws(()=>pageAverages(rows,page.slice().reverse(),calculate),/日期/);
 assert.equal(pageAverages(rows,[],calculate),null);
});

test('MD19 adjusted chart continuity includes the entire earlier history and excludes later sessions',()=>{
 const {pageContinuity}=require('../src/core/kline-read-pagination');
 const history={src:'tx',adjust:'qfq',volumeUnit:'lots',sharesPerLot:100};
 const series=Array.from({length:46},(_,i)=>({date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),close:10+i}));
 const stamp=(rows,h=history)=>pageContinuity(rows,paginateKlineRows(rows,{n:20}),'600519','day',h);
 const first=stamp(series),before=series.slice(0,26);
 assert.equal(first.preceding,stamp(before).through);
 assert.equal(stamp(before).preceding,stamp(series.slice(0,6)).through);
 assert.equal(stamp(series.slice(0,6)).preceding,null);
 assert.notEqual(stamp(before,{...history,adjust:'hfq'}).through,first.preceding);
 assert.notEqual(stamp(before,{...history,volumeUnit:'shares'}).through,first.preceding);
 series[40].close+=1;
 assert.equal(stamp(series).preceding,first.preceding);
 series[0].close+=1;
 assert.notEqual(stamp(before).through,first.preceding);
});

test('drawer requires a complete linked page, including explicit terminal nulls',async()=>{
 const {dailyPageReceipt}=await import('../public/nova/stock-chart-periods.mjs');
 const rows=[{date:'2026-12-21'}],link='1'.repeat(64);
 const page={hasMore:true,nextEnd:'20261221',continuity:{preceding:link}};
 const first=dailyPageReceipt(page,rows);
 assert.equal(first.cursor,'20261221');
 for(const patch of [{hasMore:'true'},{nextEnd:20261221},{nextEnd:'20261220'},{continuity:{}},
   {hasMore:false,nextEnd:null},{hasMore:false,nextEnd:undefined,continuity:{preceding:null}}])
  assert.throws(()=>dailyPageReceipt({...page,...patch},rows),/游标/);
 const last={hasMore:false,nextEnd:null,continuity:{preceding:null}};
 assert.equal(dailyPageReceipt(last,rows,first).more,false);
 assert.throws(()=>dailyPageReceipt({},rows,first),/游标/);
});

test('daily bar does not invent original shares, cash or reporting method',async()=>{
 const {dailyCandleReceipt,dailyPageReceipt}=await import('../public/nova/stock-chart-periods.mjs');
 const quality={securityIdentity:'matched',source:'ths',receivedAt:1,amountMethod:'reported',amountUnit:'CNY',priceBasis:'qfq'};
 const row={date:'2026-12-21',volume:12.34,volumeShares:1234,volumeStatus:'reported',volumeUnit:'lots',
  reportedVolumeShares:1234,amount:12340,amountYuan:12340,amountUnit:'CNY',amountMethod:'reported',amountStatus:'reported'};
 const read=patch=>dailyCandleReceipt({...row,...patch},quality,{code:'600276'});
 assert.equal(read({}).shares,1234);
 assert.equal(read({volume:null}).shares,null);
 assert.equal(read({volume:13}).volumeStatus,'conflict');
 assert.equal(read({volumeUnit:'shares'}).shares,null);
 assert.equal(read({amountStatus:'conflict'}).amount,null);
 assert.equal(read({amount:null}).amount,null);
 assert.equal(read({amount:0,amountYuan:0}).amount,null);
 const zero=read({volume:0,volumeShares:0,reportedVolumeShares:0,amount:0,amountYuan:0});
 assert.equal(zero.shares,0);assert.equal(zero.amount.amount,0);
 assert.equal(dailyPageReceipt({dataQuality:quality},[{...row,amountMethod:'close-times-volume-estimate'}]).method,null);
});

test('live analysis refreshes only a stale exact security without mutating the scan or granting execution',async()=>{
 const now=Date.parse('2026-12-22T14:25:00+08:00'),code='600276',day='2026-12-22';
 const original=Object.freeze({code,price:43,quoteSource:'tencent',priceBasis:'unadjusted',
   tradeDate:day,quoteAt:now-60000,receivedAt:now-58000});
 const fresh={...original,price:44,quoteAt:now-2000,receivedAt:now};
 const S={stocks:Object.freeze([original])},requests=[];
 const action=server.slice(server.indexOf('async function analysisQuoteRows('),server.indexOf('function detailQuote(code,'));
 let replica=false,live=true,answer=()=>[fresh];
 const em={dedup:(key,fn)=>fn(),fetchBatchSnapshot:codes=>{requests.push(codes);return answer();}};
 const requireLocal=require('node:module').createRequire(path.join(root,'server.js'));
 const read=new Function('require','S','em','detailQuoteRows','detailWithin','isReplica','isContinuousTrading',
  'aShareCalendarDate','Date',action+';return analysisQuoteRows;')(requireLocal,S,em,()=>S.stocks,x=>x,
  ()=>replica,()=>live,()=>day,class extends Date{static now(){return now;}});
 const result=await read(code);
 assert.deepEqual(requests,[[code]]);
 assert.equal(require('../src/core/stock-measurements').latestQuote(result,code,now).price,44);
 const view=require('../src/core/quote-observation-view').quoteObservationView(result.at(-1),now);
 assert.equal(view.canTrade,false);assert.equal(view.canNotify,false);
 assert.deepEqual(S.stocks,[original]);
 for(const other of [{code:'600000'},{receivedAt:now+1},{quoteAt:now-15001},{tradeDate:'2026-12-21'},
                      {priceBasis:'qfq'},{quoteSource:'research'},{delayed:true}]){
  answer=()=>[{...fresh,...other}];assert.equal(await read(code),S.stocks);
 }
 answer=()=>{throw Error('offline');};assert.equal(await read(code),S.stocks);
 answer=()=>{S.stocks=[fresh];return [{...fresh,price:48}];};assert.equal(await read(code),S.stocks);
 const n=requests.length;
 await read(code);await read('600000');
 S.stocks=[original,{...original,price:42}];await read(code);
 S.stocks=[original];replica=true;await read(code);
 replica=false;live=false;await read(code);
 assert.equal(requests.length,n);
});
