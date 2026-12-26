'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {declaredOpeningRisk}=require('../src/core/overnight-gap-risk-evaluation');
const day='2026-12-25',at=time=>Date.parse(day+'T'+time+'+08:00');
function input(now){
 const row={code:'600000',tradeDate:day,priceBasis:'unadjusted',quoteSource:'eastmoney',
  price:9.5,open:9.5,preClose:10,volume:1000,amount:9500,pct:-5,quoteAt:now-2000,receivedAt:now-1000};
 return {positions:[{code:row.code}],tradeDate:day,now,rows:[row,{...row,code:'600001'}],
  receipt:{startedAt:now-3000,stockSnapshotAt:now,received:2,canTrade:false,canNotify:false}};
}

test('independent of the strong winners list, confirmed opens only, original clock and version retained',()=>{
 const auction=at('09:25:30'),data=input(auction),row=data.rows[0];
 const initial=declaredOpeningRisk(data);
 assert.equal(initial.rows.length,1);
 assert.equal(initial.rows[0].gapPct,-5);assert.equal(initial.rows[0].level,'high');
 assert.equal(declaredOpeningRisk({...data,now:row.quoteAt+15000}).rows.length,1);
 assert.deepEqual(declaredOpeningRisk({...data,now:row.quoteAt+15001}).rows,[]);
 for(const time of ['09:24:59','09:26:00','09:29:59','10:00:01','15:00:00'])
  assert.equal(declaredOpeningRisk(input(at(time))),null);
 for(const patch of [{sourceConflict:true},{quoteAt:auction+1},{quoteAt:auction-16000},{receivedAt:auction+1},
   {tradeDate:'2026-12-24'},{priceBasis:'qfq'},{symbol:'600001'},{volume:0},{open:null},
   {amount:0},{quoteSource:'na'},{open:9.51},{suspended:true},{mock:true},{baseAnalysisAllowed:false}])
  assert.deepEqual(declaredOpeningRisk({...data,rows:[{...row,...patch},data.rows[1]]}).rows,[],JSON.stringify(patch));
 for(const patch of [{receipt:null},{receipt:{...data.receipt,received:1}},{rows:[row,row]},
   {ticks:new Map([[row.code,{quoteAt:row.quoteAt+1,p:9.5}]])},
   {ticks:new Map([[row.code,{quoteAt:row.quoteAt,p:9.51}]])},
   {ticks:new Map([[row.code,{quoteAt:row.quoteAt,p:9.5,executionFacts:{preClose:11}}]])},
   {ticks:new Map([[row.code,{quoteAt:row.quoteAt,p:9.5,incompleteWire:true}]])},
   {comparisons:new Map([[row.code,{status:'conflict'}]])}])
  assert.deepEqual(declaredOpeningRisk({...data,...patch}).rows,[]);
 const post=input(at('09:34:30'));
 Object.assign(post.rows[0],{price:9.31,pct:-6.9,amount:9420});
 const observed=declaredOpeningRisk(post);
 assert.equal(observed.phase,'post-open');
 assert.equal(observed.rows[0].gapPct,-5);
 assert.equal(observed.rows[0].moveFromOpenPct,-2);
 post.rows[0].quoteAt=auction;
 assert.deepEqual(declaredOpeningRisk(post).rows,[]);
});

function exerciseCard(book,now){
 const html=fs.readFileSync(require.resolve('../public/nova/tianshu.html'),'utf8');
 const start=html.indexOf('var openingRiskTimer;'),end=html.indexOf('function renderModeUI()',start);
 assert.ok(start>0&&end>start);
 const el={style:{}},context={document:{hidden:false,addEventListener(){}},_risk:{raw:book},muteRevision:book.declarationRevision,
  isLive:()=>true,editorMenu:()=>true,$:selector=>selector==='#openingRisk09'?el:null,
  Date:class extends Date{static now(){return now;}},clearTimeout(){},
  setTimeout(fn,ms){context.expire=fn;context.delay=ms;}};
 vm.runInNewContext(html.slice(start,end)+'renderOpeningRisk09();',context);
 assert.equal(el.hidden,false);assert.match(el.textContent,/600000 已低开 -5\.00%/);
 assert.match(el.textContent,/东方财富 09:25:28/);assert.doesNotMatch(el.textContent,/600001/);
 assert.equal(context.delay,13001);
 context.document.hidden=true;context.renderOpeningRisk09();assert.equal(el.textContent,'');
 context.document.hidden=false;context.renderOpeningRisk09();assert.match(el.textContent,/600000/);
 now+=context.delay;context.expire();
 assert.match(el.textContent,/已核 0\/1/);assert.doesNotMatch(el.textContent,/600000/);
 context.editorMenu=()=>false;context.renderOpeningRisk09();
 assert.equal(el.hidden,true);assert.equal(el.textContent,'');
}

test('native declared-book route and C09 observation use original clocks and do not expose holdings to viewers',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-gap-clock-')),clockFile=path.join(dir,'time');
 const now=at('09:25:30'),data=input(now);
 fs.writeFileSync(clockFile,String(now));
 const original=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const seed=`
   S.stocks=${JSON.stringify(data.rows)};
   S.stocksAt=Date.now();S.stocksVersion='a'.repeat(64);
   S.marketAcquisition={...${JSON.stringify(data.receipt)},snapshotVersion:S.stocksVersion,publishedAt:S.stocksAt};
   em.fetchBatchSnapshot=async()=>[];em.fetchThsActiveBatch=async()=>new Map();em.fetchKline=async()=>null;
   Object.defineProperty(S,'stocksVersion',{get(){return fs.existsSync(path.join(__dirname,'replace-snapshot'))?'b'.repeat(64):'a'.repeat(64)}});
 `;
 assert.ok(original.includes(anchor));
 let f;
 t.after(async()=>{try{await f?.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}});
 f=await createFixture({count:2,clockFile,serverSource:original.replace(anchor,anchor+seed)});
 const endpoint='/api/holdings?view=declared',item={code:'600000',name:'隔离甲',cost:10,shares:100};
 assert.equal((await f.request('/api/holdings','POST',{action:'add',item})).body.ok,true);
 const viewer=await f.request(endpoint,'GET',null,f.viewerToken);
 assert.equal(viewer.status,403);assert.equal(viewer.body.locked,true);assert.equal(viewer.body.items,undefined);
 assert.equal(viewer.body.openingRisk,undefined);
 const editor=await f.request(endpoint);
 assert.equal(editor.status,200);assert.equal(editor.body.ok,true);
 const risk=editor.body.openingRisk;
 assert.equal(risk?.mode,'declared-opening-observation');
 assert.equal(risk.canTrade,false);assert.equal(risk.canNotify,false);assert.equal(risk.researchOnly,true);
 assert.deepEqual(risk.rows,[{code:item.code,open:9.5,prevClose:10,gapPct:-5,level:'high',quoteSource:'eastmoney',
  quoteAt:now-2000,receivedAt:now-1000,validUntil:now+13000}]);
 exerciseCard(editor.body,now);
 fs.writeFileSync(path.join(f.tmp,'replace-snapshot'),'1');
 assert.deepEqual((await f.request(endpoint)).body.openingRisk.rows,[]);
 fs.unlinkSync(path.join(f.tmp,'replace-snapshot'));
 assert.deepEqual((await f.request(endpoint)).body.openingRisk.rows,risk.rows);
 fs.writeFileSync(clockFile,String(now+16000));
 const stale=await f.request(endpoint);
 assert.deepEqual(stale.body.openingRisk.rows,[]);
 assert.equal(stale.body.declarationRevision,editor.body.declarationRevision);
 assert.equal(stale.body.items[0].shares,item.shares);
});
