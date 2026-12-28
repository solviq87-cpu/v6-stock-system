'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createRequire}=require('node:module');
const source=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8'),serverRequire=createRequire(path.resolve(__dirname,'../server.js'));
function temporary(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'integration-observer-news-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
function queueFunction(root){
 const start=source.indexOf('function queuePushedStockObservations('),end=source.indexOf('// Funds evidence:',start);
 return new Function('getStockObservationMonitor','process','require','path','__dirname',source.slice(start,end)+'\nreturn queuePushedStockObservations;')(
  ()=>({start(){},wake(){}}),{env:{V6_STOCK_OBSERVATION_QUEUE_DIR:root}},serverRequire,path,path.resolve(__dirname,'..'));
}
test('actual push observer retains the frozen signal hash in the durable queue and preserves legacy unknown identity',t=>{
 const root=path.join(temporary(t),'queue'),enqueue=queueFunction(root),at=Date.now()-1000,id='a'.repeat(64);
 enqueue('fixture body',['600000'],{signalRefs:[{code:'600000',type:'pool',ts:at,signalId:id},{code:'600000',type:'trend',ts:at}]});
 const file=path.join(root,'intents','000001.json'),record=JSON.parse(fs.readFileSync(file));
 assert.equal(record.intent.signalRefs.find(r=>r.type==='pool').id,id);
 assert.equal(record.intent.signalRefs.find(r=>r.type==='trend').id,undefined);
 const queue=require('../src/core/stock-observation-queue').readStockObservationQueue(root);assert.equal(queue.counts.total,1);
 assert.equal(queue.completed.length,0);assert.equal(record.canTrade,false);
});
const newsQuoteAt=Date.parse('2026-11-16T10:00:00+08:00');
class NewsFixtureDate extends Date { static now(){return newsQuoteAt+1000;} }
function newsViews(stocks,secStocks=new Map()){
 const stateStart=source.indexOf('function buildDashboardState'),clockStart=source.indexOf('const asOf=Date.now();',stateStart);
 const clockEnd=source.indexOf('// 精选池附',clockStart),start=source.indexOf('const relCodeMap =',clockEnd),end=source.indexOf('\n    return {',start);
 // These two declarations supply the exact timestamp and day comparison.
 // Pool publication work between them now needs the complete server state.
 const nowEnd=source.indexOf('\n',clockStart);
 const quoteStart=source.indexOf('const isSnapshotQuote=',clockStart);
 assert.ok(clockStart>=0&&nowEnd>clockStart&&quoteStart>nowEnd&&clockEnd>quoteStart&&start>clockEnd&&end>start);
 return new Function('D','A','fundsNumber','display','Date',source.slice(clockStart,nowEnd)+'\n'+source.slice(quoteStart,clockEnd)+source.slice(start,end)+'\nreturn {statOf,relatedOf};')(
  {stocks:stocks.map(row=>({quoteAt:newsQuoteAt,...row})),secStocks},
  {isLimitUp:(_code,_name,pct)=>pct>=10,isJunkName:()=>false},v=>typeof v==='number'&&Number.isFinite(v)?v:null,
  {meta:{snapshotDay:'20261116'}},NewsFixtureDate);
}
test('actual news statistics preserve missing pct/funds while true zero remains valid',()=>{
 let stats=newsViews([{code:'600000',price:10,pct:null,mainInflow:null}]).statOf(['600000']);
 assert.equal(stats.avgPct,null);assert.equal(stats.mainSum,null);assert.equal(stats.up,null);assert.equal(stats.limit,null);
 assert.deepEqual(stats.availability,{pctKnown:0,fundsKnown:0,total:1,pctComplete:false,fundsComplete:false});
 stats=newsViews([{code:'600000',price:10,pct:0,mainInflow:0}]).statOf(['600000']);
 assert.equal(stats.avgPct,0);assert.equal(stats.mainSum,0);assert.equal(stats.up,0);assert.equal(stats.availability.fundsComplete,true);
 stats=newsViews([{code:'600000',price:10,pct:2,mainInflow:100},{code:'000001',price:5,pct:null,mainInflow:null}]).statOf(['600000','000001']);
 assert.equal(stats.avgPct,null);assert.equal(stats.mainSum,null);assert.equal(stats.availability.pctKnown,1);assert.equal(stats.availability.fundsKnown,1);
});
test('actual related-news rows retain null pct rather than inventing a zero return',()=>{
 const related=newsViews([{code:'600000',price:10,pct:null}],new Map([['fixture',{list:[{code:'000001',price:5,pct:null}]}]])).relatedOf;
 assert.equal(related({codes:['600000'],sectors:[]}).direct[0].pct,null);
 assert.equal(related({codes:[],sectors:['fixture']}).indirect[0].pct,null);
});
test('current news keeps known affected codes but excludes prior-day prices from this snapshot',()=>{
 const {statOf,relatedOf}=newsViews([{code:'600000',price:10,pct:1,mainInflow:100},
  {code:'000001',price:5,pct:99,mainInflow:500,quoteAt:newsQuoteAt-3*86400000}]);
 const codes=['600000','000001','000002'];
 const stats=statOf(codes);
 assert.equal(stats.tradeDate,'20261116');assert.equal(stats.total,1);
 assert.equal(stats.availability.total,3);assert.equal(stats.avgPct,null);assert.equal(stats.mainSum,null);
 const {direct}=relatedOf({codes,sectors:[]});
 assert.deepEqual(direct.map(row=>row.code),codes);
 assert.deepEqual(direct.map(row=>row.price),[10,null,null]);
});
test('shared dashboard state removes retracted code/sector flags without rewriting raw history',t=>{
 const root=path.join(temporary(t),'news'),journal=require('../src/core/news-evidence-journal'),now=Date.now();
 const original={schemaVersion:1,source:'eastmoney-fast-news',eventId:'withdrawn',sourceRevisionId:'first',kind:'original',supersedes:null,url:null,title:'fixture',body:'fixture',securities:['600000'],publishedAt:null,receivedAt:now,revisedAt:null};
 const id=journal.appendBatch(root,[original],{now}).results[0].eventHash;
 journal.appendBatch(root,[{...original,kind:'retracted',sourceRevisionId:'withdrawal',supersedes:id}],{now});
 const item={id:'withdrawn',codes:['600000'],sectors:['fixture']},state={news:{goodAll:[item],badAll:[item],neutralAll:[item],goodCodes:new Set(['600000']),badCodes:new Set(['600000']),badSectors:new Set(['fixture'])}};
 const start=source.indexOf('let newsEvidenceCache='),end=source.indexOf('const HOLIDAY_BUF_CAP',start);
 const visible=new Function('fs','NEWS_EVIDENCE_ROOT','S','require',source.slice(start,end)+'\nreturn newsEvidenceVisibleState;')(fs,root,state,serverRequire)();
 assert.equal(visible.news.goodAll.length,0);assert.equal(visible.news.badCodes.has('600000'),false);assert.equal(visible.news.badSectors.size,0);
 assert.equal(state.news.goodAll.length,1);assert.equal(state.news.badCodes.has('600000'),true);
});
test('actual legacy news renderer labels unknown values and retains genuine zero',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../public/assets/app.js'),'utf8'),start=app.indexOf('const newsKnown ='),end=app.indexOf('// wecom / mail',start);
 assert.ok(start>0&&end>start);const nodes={};
 const document={getElementById:id=>nodes[id]||(nodes[id]={})},esc=s=>String(s??'').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const fmtY=n=>{assert.equal(typeof n,'number');return n+'元';};
 const render=new Function('document','esc','fmtY','s',app.slice(start,end));
 const item={type:'good',title:'<script>fixture</script>',stocks:[],why:'fixture',stat:{total:1,up:null,down:null,limit:null,avgPct:null,mainSum:null},related:{direct:[{code:'600000',name:'fixture',pct:null}],indirect:[]}};
 render(document,esc,fmtY,{goodNews:{items:[item],hotSectors:[],hotStocks:[]},badNews:{items:[item],sectors:[],codes:[]}});
 assert.match(nodes.gnList.innerHTML,/均幅未知/);assert.match(nodes.gnList.innerHTML,/主力净流入未知/);assert.match(nodes.bnList.innerHTML,/主力净流出未知/);assert.doesNotMatch(nodes.gnList.innerHTML,/<script>|null%|0\.0%/);
 item.stat={total:1,up:0,down:0,limit:0,avgPct:0,mainSum:0};item.related.direct[0].pct=0;
 render(document,esc,fmtY,{goodNews:{items:[item],hotSectors:[],hotStocks:[]}});
 assert.match(nodes.gnList.innerHTML,/均幅0\.0%/);assert.match(nodes.gnList.innerHTML,/主力净流入0元/);
});
