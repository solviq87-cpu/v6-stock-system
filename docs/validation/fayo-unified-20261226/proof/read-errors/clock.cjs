'use strict'
const {createFixture}=require(process.cwd()+'/tests/helpers/v6-studio-fixture')
const {latestIndexObservations}=require(process.cwd()+'/src/core/closing-card-snapshot')
const {marketDistribution}=require(process.cwd()+'/src/research/shortline-breadth-fallback')
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const day='2026-11-16',now=Date.parse(day+'T10:30:00+08:00')
const sourceSha=cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
function dist(at,adv,known=at+500,final=false,raw=false){
 const names=['limit_up','over_7','up_5_7','up_3_5','up_0_3','flat','down_0_3','down_3_5','down_5_7','below_7','limit_down']
 const dec=5480-adv,values=[30,0,0,0,adv-30,20,dec-20,0,0,0,20]
 const html='<h2 id="home-market-distribution-title">全市场涨跌分布</h2><span>'+day+'</span>截至 '+day+' '+new Date(at+28800000).toISOString().slice(11,19)+' 沪深京 A 股 · 含 ST <strong class="home-market-state is-'+(final?'final':'live')+'">'+(final?'收盘数据':'盘中数据')+'</strong> 有效 5500 / 5580 </header>'+
  '<span class="market-total-rise">上涨 <strong>'+adv+'</strong></span><span class="market-total-flat">平盘 <strong>20</strong></span><span class="market-total-fall">下跌 <strong>'+dec+'</strong></span>'+
  names.map((name,i)=>'<div class="short-pool-bar-row market-bucket-'+name+'"><span>区间</span><strong>'+values[i]+'</strong></div>').join('')+'</section>'
 if(raw)return {raw:Buffer.from(html),receivedAt:known}
 const row=marketDistribution(html,day,known,{intraday:!final})
 assert.deepEqual([row?.observed,row?.adv,row?.dec,row?.quoteAt],[5500,adv,dec,at])
 return row
}
function ticks(at,t){
 const data=latestIndexObservations([],['1.000001','0.399001','0.399006','1.000688'].map((code,i)=>({code,name:['上证指数','深证成指','创业板指','科创50'][i],price:3210+i,pct:-1,quoteAt:at,quoteSource:'tencent-index',tradeDate:day,receivedAt:at+100})),t)
 assert.equal(data.length,4)
 return data
}
const {createWorkingDistribution}=require(process.cwd()+'/src/research/shortline-breadth-fallback')
const {createSessionIndexFeed}=require(process.cwd()+'/src/core/session-index-feed')
const {dashboardView}=require(process.cwd()+'/src/core/dashboard-view')
const {createRequire}=require('node:module'), vm=require('node:vm')
function projectMood(){
 const codes=['600001','600002','600003']
 const roster={day,identity:{verifiedMembership:true},codes:new Set(codes),boards:new Map(codes.map(code=>[code,'沪市主板'])),counts:{'沪市主板':3},receivedAt:now-20000,sha256:'a'.repeat(64)}
 const marketAcquisition={snapshotVersion:'b'.repeat(64),stockSnapshotAt:now-500,rosterSha256:roster.sha256,startedAt:now-14500,publishedAt:now-450,
  listings:{day,expected:3,covered:3,missing:0,receivedAt:roster.receivedAt},captureSession:{status:'continuous'},canTrade:false,canNotify:false,fullMarketCertified:false}
 const stocks=codes.map((code,i)=>({code,name:'隔离回拨观测',price:10,pct:i===0?1:-1,volume:100,quoteAt:now-[14000,6000,1000][i],receivedAt:now-[13900,5900,900][i],
   priceBasis:'unadjusted',tradeDate:day,quoteSource:'eastmoney',quoteMode:'public-live-unverified',canTrade:true}))
 const S={marketAcquisition,stocksVersion:marketAcquisition.snapshotVersion,stocksAt:marketAcquisition.stockSnapshotAt,global:[],stocks,ztPool:[]}
 const serverPath=process.cwd()+'/server.js',source=fs.readFileSync(serverPath,'utf8')
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const env=vm.createContext({Date:Clock,require:createRequire(serverPath),S,exchangeRoster:{forDay:d=>d===day?roster:null},
  A:{isLimitUp:()=>false,limitPctOf:()=>10},sectorMktFlow:()=>null,idxRtLine:()=>null,todayStr:()=>day.replaceAll('-','')})
 vm.runInContext(source.slice(source.indexOf('function boardQualityOf('),source.indexOf('// ═══ go 轮 C2')),env)
 const mood=env.marketMood(), d=dashboardView(S,mood,now)
 assert.equal(d.mood.scope.quality.decisionEligible,true)
 assert.deepEqual([d.mood.scope.snapAt,d.mood.scope.quality.newestQuoteAt,d.mood.verdict],[now-14000,now-1000,'今天谨慎'])
 return {mood:d.mood,source:d.source,observedAt:d.observedAt}
}
async function producer(){
 const session={openDay:true,trading:true,day:day.replaceAll('-',''),minute:629}
 let clock=now-70000,stockIndex=ticks(now-36000,now-35900).map(q=>({...q,quoteMode:'index-observation'}))
 const scheduled=[dist(now-70000,1100,now-69500,false,true),dist(now-4000,3300,now-3500,false,true)]
 const nextDistribution=createWorkingDistribution({clock:()=>clock,request:async()=>scheduled.shift()})
 const feed=createSessionIndexFeed({clock:()=>clock,primary:async()=>stockIndex,backup:async()=>[]})
 const drain=()=>new Promise(r=>setImmediate(r))
 clock=now-69500;assert.equal(nextDistribution(session),null);await drain()
 clock=now-35900;feed.read(session);await drain()
 clock=now-3500
 const first=nextDistribution(session);await drain()
 clock=now
 const second=nextDistribution(session)
 const liveFeed=feed.read(session);const stale=latestIndexObservations([],liveFeed.indices,clock);console.log(liveFeed.indices[0],stale[0])
 assert.equal(stale.length,4);assert.ok(stale.every(q=>q.mode==='index-observation'&&q.missingReason==='observation-only-source'&&q.quoteAt===now-36000))
 assert.deepEqual([first.adv,second.adv],[1100,3300])
 // Same request clock; prior saved distribution is returned until the async read settles.
 return {first,second,stale}
}
const close=Date.parse(day+'T15:00:00+08:00')
const dash=projectMood(),fixed=ticks(now-11000,now)
const source=dist(now-3000,3300,now-2500)
const sampleCases=[
 ['risk-both',now,fixed,source,dash],
 ['risk-rollback',now-2000,null,null,null],
 ['risk-recover',now,fixed,source,dash],
 ['risk-boundary',now+1000,null,null,null],
 ['risk-expired',now+1001,null,null,null],
 ['sample',now,fixed,null,dash],
 ['sample-rollback',now-2000,null,null,null],
 ['sample-recover',now,fixed,null,dash],
 ['distribution-withdrawn',now,fixed,{...source,withdrawn:true},dash],
 ['sample-withdrawn',now,fixed,source,{...dash,mood:{...dash.mood,withdrawn:true}}],
 ['both-withdrawn',now,fixed,{...source,withdrawn:true},{...dash,mood:{...dash.mood,withdrawn:true}}],
 ['older-index-later-distribution',now,ticks(now-12000,now),source,null],
 ['fresh-index-older-distribution',now,ticks(now-4000,now),dist(now-32000,1100,now-30500),null],
 ['distribution-rollback',now-2501,null,null,null]
]
;(async()=>{
 const {first,second,stale}=await producer()
 const cases=[['stale-boot',now,stale,first,null],['stale-refresh',now,stale,second,null],...sampleCases]
 const {pulseBreadth}=await import(process.cwd()+'/public/nova/market-evidence.js')
 const sampleAt=t=>pulseBreadth({marketClock:{day,trading:true},trading:true,dashboard:dash},null,t)
 assert.equal(sampleAt(now-2000),null)
 assert.equal(sampleAt(now+1000).risk,'今天谨慎')
 assert.equal(sampleAt(now+1001).risk,'未判定')
 const clock=path.join(__dirname,'clock-'+process.pid)
 fs.writeFileSync(clock,String(now))
 let f
 try{
  const actual=Date.now
  try{Date.now=()=>now;f=await createFixture({clockFile:clock,count:3})}finally{Date.now=actual}
  const hashes=Object.fromEntries(['tianshu.html','market-evidence.js'].map(n=>[n,crypto.createHash('sha256').update(fs.readFileSync(path.join(f.tmp,'public/nova/',n))).digest('hex')]))
  const ret=cp.spawnSync('python3',[path.join(__dirname,'clock.py'),process.argv[2]],{input:JSON.stringify({sourceSha,hashes,day,now,cases,base:'http://127.0.0.1:'+f.port,edit:f.token,view:f.viewerToken}),stdio:['pipe','inherit','inherit'],timeout:100000})
  assert.equal(ret.status,0,ret.error?.message)
 }finally{await f?.close();fs.rmSync(clock,{force:true})}
})().catch(e=>{console.error(e.message);process.exitCode=1})
