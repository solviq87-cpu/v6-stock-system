'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createPrivateNewsRelevance}=require('../src/core/private-news-relevance');
const {createFastStockWatch}=require('../src/core/fast-stock-watch');
const {createQueue}=require('../feishuq');
const {revokeNoticeAuthority}=require('../src/research/shortline-notice-scheduler');
const J=require('../src/core/news-evidence-journal'),baseDir=path.resolve(__dirname,'..');
const source=fs.readFileSync(process.env.FAYO_F493_SERVER_SOURCE||path.join(baseDir,'server.js'),'utf8');
function section(a,b){const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i,a);return source.slice(i,j);}
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'f493-news-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'news'),watch=createFastStockWatch(path.join(dir,'watch.json'));
 let clock=Date.now(),batch=[],primary=true,owner=true,configured=true,watchReads=0;const sent=[];
 class Clock extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){clock=Math.max(clock,Date.now());return clock;}}
 const c=vm.createContext({Date:Clock,fs,path,__dirname:baseDir,process:{env:{V6_NEWS_EVIDENCE_DIR:root}},Map,Set,
  require:m=>m.startsWith('./')?require(path.resolve(baseDir,m)):require(m),
  S:{stocks:[],sectors:[],news:{good:[],bad:[],goodAll:[],badAll:[],neutralAll:[],goodCodes:new Set(),badCodes:new Set(),badSectors:new Set(),goodPushed:new Set(),holidayBuf:[]}},
  HOLIDAY_BUF_CAP:1200,NEWS_ARCHIVE_CAP:300,within3Days:()=>true,isTradeDay:()=>true,isTradingTime:()=>true,
  fetchNewsPage:async()=>({data:{fastNewsList:batch}}),ensureSectorStocks:async()=>{},saveNews(){},
  pushAll:(message,force,options)=>{sent.push({message,force,options});return true;},
  console:{log(){},warn(){},error(message,error){throw Error(message+' '+error);}}});
 vm.runInContext(section('const NEWS_EVIDENCE_ROOT=','const HOLIDAY_BUF_CAP'),c);
 vm.runInContext(section('const NEWS_BAD_KW =','function saveNews()'),c);
 vm.runInContext(section('function classifyNews(','async function fetchNewsPage('),c);
 // The producer now binds the complete rendered stock scope using its original parser.
 vm.runInContext(section('function extractStockCodes(text) {','// ⛔ 2026-10-29：手机端'),c);
 vm.runInContext(section('async function refreshNews()','// 每日新闻汇总'),c);
 let adapter;
 if(source.includes('function privateNewsRelevance()')){
  Object.assign(c,{isReplica:()=>!primary,privReady:()=>configured&&owner,
   fastStockWatch:{read:()=>{watchReads++;return watch.read();}}});
  vm.runInContext('let _privateNewsRelevance=null;\n'+section('function privateNewsRelevance()','const observeFastStockMoves ='),c);
  adapter=c.privateNewsRelevance();
 }else{
  // The fixed old producer has no native decoration entry; retain real module
  // controls so the before-counterexample isolates its missing production wire.
  adapter=createPrivateNewsRelevance({isPrimary:()=>primary,ownerAuthorized:()=>owner,privateReady:()=>configured,
   sourceReady:()=>c.newsRiskSnapshotView(Clock.now()).status==='available',readWatch:()=>{watchReads++;return watch.read();},
   allowOriginalNewsItem:item=>c.newsDecisionAllowsItem(item),clock:()=>Clock.now()});
  c.privateNewsRelevance=()=>adapter;
 }
 const raw=(patch={})=>({code:'f493-source-event',title:'公司中标重大订单',summary:'原来源披露，仅作信息播报的隔离合成资料',
  showTime:new Date(clock-10000).toISOString(),stockList:['0.000001','1.600000'],...patch});
 async function refresh(rows){clock=Math.max(clock,Date.now());batch=rows;await c.refreshNews();}
 function revise(kind='retracted',patch={}){
  const row=J.readJournal(root).at(-1),now=Date.now();
  const clean=Object.fromEntries(Object.entries(row.evidence).filter(([k])=>!['bodyHash','uncertainty'].includes(k)));
  J.appendBatch(root,[{...clean,kind,sourceRevisionId:'f493-'+kind,supersedes:row.eventHash,receivedAt:now,revisedAt:now,...patch}],{now});clock=Math.max(clock,now);
 }
 function enqueue(job){let calls=0,receipt;const turns=[];
  const q=createQueue((_body,callback)=>{calls++;callback(true,'gateway accepted');},{sleep:(_ms,fn)=>turns.push(fn),minGap:0});
  q.send(job.message,(ok,msg)=>{receipt={ok,msg};},job.options);
  return {run(){while(turns.length)turns.shift()();return {calls,receipt,stats:q.stats()};}};
 }
 return {c,root,watch,sent,raw,refresh,revise,adapter,enqueue,get watchReads(){return watchReads;},
  primary:v=>{primary=v;},owner:v=>{owner=v;},configured:v=>{configured=v;},advance:ms=>{clock+=ms;},clock:()=>clock};
}
test('F49.3 actual original news producer consumes editor private watch and sends one same-event relevance block through its unchanged private options',async t=>{
 const x=fixture(t);x.watch.set('000001',true,'原自选甲');x.watch.set('600000',true,'原自选乙');await x.refresh([x.raw()]);
 assert.equal(x.sent.length,1);const job=x.sent[0];assert.equal(job.options.private,true);assert.equal(job.force,false);
 assert.match(job.message,/与你相关·原自选/);assert.match(job.message,/自选关联：000001、600000/);
 assert.equal((job.message.match(/自选关联：/g)||[]).length,1);assert.ok(x.watchReads>0);
 assert.equal(job.options.beforeSend().ok,true);assert.equal(x.enqueue(job).run().calls,1);
 await x.refresh([x.raw()]);assert.equal(x.sent.length,1,'original goodPushed owns cross-refresh dedup, no new sender');
});
test('F49.3 original source approval is distinct from research canNotify=false rows and never fabricates a paper holding context',async t=>{
 const x=fixture(t);x.watch.set('000001',true,'原自选');await x.refresh([x.raw()]);
 const journal=J.query(x.root),before=JSON.stringify(journal);assert.ok(journal.rows.every(r=>r.canNotify===false));
 const denied=x.adapter.prepare(journal.rows);assert.equal(denied.suffix,'');assert.equal(denied.beforeSend,null);
 const item=JSON.parse(JSON.stringify(x.c.S.news.goodAll[0]));item.canNotify=false;
 assert.equal(x.adapter.prepare([item]).suffix,'');assert.equal(JSON.stringify(journal),before);
 const prepared=x.adapter.prepare(x.c.S.news.goodAll);assert.equal(prepared.holdingContext,'not-selected');
 assert.doesNotMatch(prepared.suffix,/跟单盘|预选盘|持仓数量|持仓金额/);
});
test('F49.3 actual watch withdrawal after enqueue stops the original queue without sending, retrying or public fallback',async t=>{
 const x=fixture(t);x.watch.set('000001',true,'原自选');await x.refresh([x.raw()]);const pending=x.enqueue(x.sent[0]);
 x.watch.set('000001',false);const r=pending.run();assert.equal(r.calls,0);assert.equal(r.receipt.ok,false);assert.equal(r.stats.retried,0);
});
test('F49.3 original journal retraction or changed security association invalidates an already queued personalized broadcast',async t=>{
 for(const kind of ['retracted','revised']){
  const x=fixture(t);x.watch.set('000001',true,'原自选');await x.refresh([x.raw()]);const pending=x.enqueue(x.sent[0]);
  x.revise(kind,kind==='revised'?{securities:['600000']}:{});assert.equal(pending.run().calls,0,kind);
 }
});
test('F49.3 primary role ABA, owner revocation and private channel revocation are rechecked at actual dispatch',async t=>{
 for(const change of ['aba','owner','private']){
  const x=fixture(t);x.watch.set('000001',true,'原自选');await x.refresh([x.raw()]);const pending=x.enqueue(x.sent[0]);
  if(change==='aba'){x.primary(false);revokeNoticeAuthority();x.primary(true);}else if(change==='owner')x.owner(false);else x.configured(false);
  const r=pending.run();assert.equal(r.calls,0,change);assert.equal(r.receipt.ok,false);assert.equal(r.stats.retried,0);
 }
});
test('F49.3 unknown or expired original news snapshot cannot survive a private queue delay',async t=>{
 for(const change of ['unknown','expired']){
  const x=fixture(t);x.watch.set('000001',true,'原自选');await x.refresh([x.raw()]);const pending=x.enqueue(x.sent[0]);
  if(change==='unknown')x.c.S.news.riskSnapshot.status='unknown';else x.advance(300001);
  assert.equal(pending.run().calls,0,change);
 }
});
test('F49.3 native role and owner checks precede reading any private watch data',async t=>{
 const x=fixture(t);await x.refresh([x.raw()]);const items=x.c.S.news.goodAll;
 for(const change of ['owner','replica','private']){
  x.owner(true);x.primary(true);x.configured(true);
  if(change==='owner')x.owner(false);else if(change==='replica')x.primary(false);else x.configured(false);
  const reads=x.watchReads,prepared=x.adapter.prepare(items);assert.equal(x.watchReads,reads);assert.equal(prepared.suffix,'');
 }
});
test('F49.3 same event duplicates merge only identical original revisions; conflicting versions or invalid private watch fail closed',async t=>{
 const x=fixture(t);x.watch.set('000001',true,'原自选');await x.refresh([x.raw()]);
 const item=JSON.parse(JSON.stringify(x.c.S.news.goodAll[0]));assert.equal(x.adapter.prepare([item,item]).eventCount,1);
 const changed={...item,title:'无法证明的新标题'};assert.equal(x.adapter.prepare([item,changed]).suffix,'');
 const file=path.join(path.dirname(x.root),'watch.json');fs.writeFileSync(file,'{}',{mode:0o600});
 assert.equal(x.adapter.prepare([item]).suffix,'');
});
