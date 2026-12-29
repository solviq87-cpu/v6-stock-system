'use strict';
// Run from an isolated checkout, never against a server URL. Emits only allowlisted fixture fields.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createRequire}=require('node:module'),{execFileSync}=require('node:child_process');
const assert=require('node:assert/strict'),vm=require('node:vm');
const sha=process.argv.includes('--baseline')?'62173e76e5444f167160ac534e5da738b634b6b8':'b2704df11009c71d2f2a99e7f50339cf87352e5b';
const root=path.resolve(__dirname,'../../../..'),v6=path.join(root,'V6_BO');
const req=createRequire(path.join(v6,'server.js'));
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'});
const patched=process.argv.includes('--patch');
const {createFixture}=req('./tests/helpers/v6-studio-fixture');
const day='2026-12-29',now=Date.parse(day+'T10:17:00+08:00');
const firstCodes=[0,1,2,3,4].map(i=>String(600000+i));
const fields=(o,keys)=>Object.fromEntries(keys.map(k=>[k,o?.[k]??null]));
const block=(s,a,b)=>{
 const start=s.indexOf(a),end=s.indexOf(b,start);
 assert.ok(start>=0&&end>start,a);
 return s.slice(start,end);
};
function roles(s){
 const S={ztDay:'20261229'},c=vm.createContext({S,todayStr:()=>S.ztDay,t:now});
 const fn=n=>block(s,'function '+n+'(','\n}')+'\n}';
 vm.runInContext(['Date.now=()=>t;',fn('boardHeight'),fn('classifySectorRoles'),fn('buildZTRoleMap'),
  block(s,'let _ztRoleCache =','function ztFollowOf('),fn('ztFollowOf'),
  block(s,'const GEO_PREFIX =','\n// ── 板块冷热'),block(s,'const BOARD_BLACKLIST =','\n// 正则级排除'),
  block(s,'function fundsNumber(','\n'),fn('computeMainlineFor')].join('\n'),c);
 const group=(counts,amounts)=>counts.map((limitUpCount,i)=>({code:String(601001+i),sector:'隔离行业',limitUpCount,amount:amounts[i]}));
 const tied=group([1,1,1,1],[null,null,null,null]),a=group([3,2,1,1],[1e8,1e8,2e8,1e8]);
 const classify=x=>Object.fromEntries([...c.classifySectorRoles(x).map].sort());
 const normal=classify(a),unknownHeight=classify([{...a[0],streakCont:false},...a.slice(1)]);
 assert.deepEqual(Object.values(normal),['leader','deputy','mid','follow']);
 assert.equal(Object.keys(unknownHeight).length,0);
 const same=classify(tied),reversed=classify([...tied].reverse());
 const samples=[];
 S.ztBySector={group:a};
 for(const seconds of [0,5,60,61]){
  if(seconds===5)S.ztBySector={group:group([1,2,1,3],[1e8,1e8,2e8,1e8])};
  c.t=now+seconds*1000;
  samples.push({seconds,fromCache:c.ztFollowOf('601001'),fromGroup:c.buildZTRoleMap().get('601001').role});
 }
 const ztPool=[...a,...['隔离行业乙','浙江板块','未知','融资融券'].map((sector,i)=>({code:String(601011+i),sector,limitUpCount:5}))];
 const main=c.computeMainlineFor({ztPool,ztDay:S.ztDay});
 const missing=c.computeMainlineFor({ztPool:[...ztPool,{sector:'隔离行业乙',code:'601019',streakCont:false}],ztDay:S.ztDay});
 assert.deepEqual(Array.from(main.items,x=>x.count*2+x.lbSum),[15,7]);
 assert.equal(missing.items.length,0);
 return {same,reversed,normal,unknownHeight,samples,mainline:main.items.map(x=>fields(x,['sector','count','lbSum','inflow'])),missing:missing.reason};
}
function harness(name,names){
 const file=req.resolve('./tests/fayo-1151-'+name+'-receipt.test.js'),s=fs.readFileSync(file,'utf8');
 const end=s.indexOf("\ntest('");assert.ok(end>0);
 return Function('require','__dirname',s.slice(0,end)+'\nreturn {'+names+'}')(createRequire(file),path.dirname(file));
}
async function scanners(){
 const m=harness('momentum','scanner,tick,day,now'),w=harness('wash','setup,stock,day');
 const caps=[45,50,300,501,72].map((total,i)=>({code:String(600001+i),mktcap:total*1e8,mktcapUnit:'CNY',floatCap:i===4?29e8:40e8}));
 const mom=await m.scanner(caps.map(r=>m.tick(r.code,r)))(),wash=await w.setup({stocks:caps.map(r=>w.stock(r))}).scan();
 const ids=r=>Array.from(r.items,x=>x.code).sort();
 for(const batch of [mom,wash])assert.deepEqual(ids(batch),caps.slice(0,4).map(r=>r.code));
 assert.equal(mom.momentumScope.excludedBy.floatCap,1);assert.equal(wash.washCoverage.belowCap,1);
 const {emptyPoolOutcome}=await import(path.join(v6,'public/nova/pool-receipt.mjs'));
 const {quantUniverse,quantCoverage}=req('./src/core/candidate-scan-coverage');
 const {createV6MatchesSnapshotStore}=req('./src/core/v6-matches-snapshot');
 const supply=fs.readFileSync(req.resolve('./tests/fayo-1151-p1a-scan-supply.test.mjs'),'utf8');
 const batch=Function('assert','quantUniverse','quantCoverage','createV6MatchesSnapshotStore',
  block(supply,'const day=','function published(')+'\nreturn scan(0);')(assert,quantUniverse,quantCoverage,createV6MatchesSnapshotStore);
 const {closedPoolArchiveState}=await import(path.join(v6,'public/nova/pool-receipt.mjs'));
 const controls={};
 for(const [key,data] of [['quant',batch.quant],['matches',batch.first]]){
  const read=d=>emptyPoolOutcome(d,key,closedPoolArchiveState(d,'2026-12-18'),d.asOf).state;
  const incomplete=structuredClone(data);incomplete.scanCoverage.missingHistory=1;incomplete.completeForScope=false;
  controls[key]={expected:data.scanCoverage.expectedListed,evaluated:data.scanCoverage.evaluated,complete:read(data),incomplete:read(incomplete)};
  assert.equal(read(data),'zero-hit');assert.equal(read(incomplete),'unjudged');
 }
 const {stockMinutePeriod}=await import(path.join(v6,'public/nova/stock-chart-periods.mjs'));
 const code='600001',closeTime=Date.parse(day+'T15:00:00+08:00'),archive={};
 const bars=Array.from({length:48},(_,i)=>{
  const t=(i<24?570:780)+(i%24+1)*5;
  const time=[Math.floor(t/60),t%60].map(n=>('0'+n).slice(-2)).join(':');
  return {code,role:'stock',source:'synthetic-control',period:'5m',priceBasis:'unadjusted',volumeUnit:'shares',volume:100,
   open:10,high:10.5,low:9.9,close:10.3,knownAt:closeTime,date:day+' '+time};
 });
 for(const period of ['5m','15m','30m','60m']){
  const project=rows=>stockMinutePeriod(rows,{code,day,period,now:closeTime+60000}).rows;
  const projected=project(bars),short=project(bars.slice(1)),wrong=project(bars.map(x=>({...x,code:'600005'})));
  archive[period]={complete:projected.length,omitFirst:short.length,wrongSecurity:wrong.length};
  assert.equal(projected.length,240/parseInt(period,10));assert.equal(short.length,projected.length-1);assert.equal(wrong.length,0);
  assert.equal(projected.reduce((n,r)=>n+r.volume,0),4800);
 }
 const breakdown={};
 for(const [k,patch] of Object.entries({allExcluded:{pct:8},missingSpeed:{speed:null},negativeSpeed:{speed:-.1},lowAmount:{amount:1e8},lowTurnover:{turnover:1},good:{}})){
  const d=await m.scanner([m.tick('600009',patch)])();
  const result={input:patch,status:d.status,items:ids(d),count:d.count,completeForScope:d.completeForScope,
   ...fields(d.momentumScope,['excludedBy','undetermined','zeroHitsVerified','expectedListed','receivedRows','missingInputs'])};
  if(!d.items.length)result.outcome=emptyPoolOutcome(d,'intraday',{day:m.day,state:'live'},m.now);
  assert.equal(d.items.length,k==='good'?1:0);
  breakdown[k]=result;
 }
 const {quantHistoryConditions:quant}=req('./src/core/quant-history-conditions');
 const history=Array.from({length:6},()=>({close:10,turnover:6}));
 const moderate=[[3.1,6],[7,6],[4,4.5],[4,10],[4,6]].map(([pct,turnover])=>({pct,turnover,hit:quant(history,pct,turnover).moderate}));
 assert.deepEqual(moderate.map(x=>x.hit),[false,false,false,false,true]);
 return {caps,controls,archive,momentum:{day:m.day,items:ids(mom),excludedBy:mom.momentumScope.excludedBy},wash:{day:w.day,items:ids(wash),belowCap:wash.washCoverage.belowCap},breakdown,moderate};
}
const seed=`
S.stocksVersion='a'.repeat(64);
S.ztDay='20261229';S.ztDayProbed=true;
S.ztPool=[0,1,2,3].map((i)=>({code:String(601001+i),name:'分组测试'+(i+1),sector:'隔离行业',limitUpCount:1,amount:null,price:11,pct:10,sourceTradeDate:'2026-12-29',receivedAt:Date.now()-500}));
S.ztBySector={'隔离行业':S.ztPool};
S.yierList=[{...S.ztPool[0],level:1,targetLevel:2}];S.yierAsOf='20261229';
S.lianbanList=[{code:'601021',name:'接力测试甲',level:2,targetLevel:3},{code:'601022',name:'接力测试乙',level:3,targetLevel:4}];S.lianbanAsOf='20261229';
`;
async function apiData(f){
 const get=async url=>{const r=await f.request(url);assert.equal(r.status,200,url);return r.body;};
 const q=await get('/api/quant-picks?board=all&max=50'),matches=await get('/api/v6/matches?limit=50');
 const auction=await get('/api/auction-resonance?board=all&max=50'),intraday=await get('/api/intraday-strong?board=all&max=50');
 assert.ok(q.snapshotId&&q.snapshotId===matches.snapshotId);
 assert.deepEqual(q.items.map(x=>x.code).sort(),firstCodes);
 assert.deepEqual(matches.items.map(x=>x.code).sort(),firstCodes);
 const rows=[];
 for(const x of q.items){
  const z=matches.items.find(y=>x.code===y.code);
  for(const row of [x,z]){
   assert.deepEqual(row.hit.map(h=>String(h.id)),['3']);
   assert.deepEqual([row.price,row.pct,row.turnover,row.turnoverRatio,row.quoteAt,row.receivedAt],[10.4,4,6,1,now-1000,now-500]);
  }
  assert.equal(x.canTrade,false);assert.equal(x.canNotify,false);
  const chart=await get('/api/kline?code='+x.code+'&n=600');
  assert.equal(chart.code,x.code);
  const prior5=chart.rows.slice(-6,-1);assert.equal(prior5.length,5);
  const ratio=x.turnover/(prior5.reduce((n,r)=>n+r.turnover,0)/5);
  assert.equal(ratio,x.turnoverRatio);
  assert.ok(x.pct>3.1&&x.pct<7&&ratio>=.7&&ratio<=1.92&&x.turnover>4.5&&x.turnover<10);
  const analysis=await get('/api/analyze?code='+x.code),search=(await get('/api/search?q='+x.code)).items;
  assert.deepEqual(search.map(y=>y.code),[x.code]);
  for(const r of [analysis.currentQuote,chart.currentQuote,search[0].currentQuote]){
   assert.deepEqual([r.code,r.price,r.pct,r.turnover,r.quoteAt,r.verifiedLive],[x.code,10.4,4,6,now-1000,false]);
  }
  const ma={};
  for(const n of [5,10,20,60]){
   const avg=Number((chart.rows.slice(-n).reduce((a,b)=>a+b.close,0)/n).toFixed(4));
   assert.equal(avg,analysis.ma['ma'+n]);ma['ma'+n]=avg;
  }
  rows.push({...fields(x,['code','price','pct','turnover','turnoverRatio','quoteAt','receivedAt','hit','canTrade','canNotify','volumeShares','amountYuan']),
   missingVolume:x.volumeStats.reason,prior5:prior5.map(r=>r.turnover),ma,lastDay:chart.rows.at(-1).date,verifiedLive:analysis.verifiedLive});
 }
 const minute=await get('/api/kline?code=600001&period=minute&day='+day);
 return {sameSnapshot:q.snapshotId===matches.snapshotId,scope:fields(q.scanCoverage,['receivedRows','evaluated','reportedHits','completeForScope','missingVolumeHistory','zeroHitsVerified','fullMarketCertified']),
  rows,auction:fields(auction,['candidateCount','count','screening','completeForScope','note']),intraday:fields(intraday,['count','status','note']),
  minute:fields(minute,['code','day','status','minuteBars'])};
}
async function app(f){
 const {chromium}=req('playwright');
 const origin='http://127.0.0.1:'+f.port;
 const browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium'});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  p.setDefaultTimeout(10000);
  await p.clock.setFixedTime(new Date(now));
  await p.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.token);
  await p.route('**/*',r=>new URL(r.request().url()).origin===origin&&r.request().method()==='GET'?r.continue():r.abort());
  await p.goto(origin+'/m');await p.locator('body:not(.booting) #view-home').waitFor();
  const out=await p.evaluate(async state=>{
   const m=await import('/nova/market.js'),api=window.TianShuAPI,pools=[];
   for(const [id,name,,route]of m.POOLS){
    const env=await api.opportunities(id,state),pool=env.data?.pool;
    const items=(pool?.idx||[]).map(i=>{
     const row=pool.evidence[i],keys=['code','price','pct','why','quoteAt','quoteSource','pickMeasures','invalid','risk'];
     return Object.fromEntries(keys.map(k=>[k,row[k]??null]));
    });
    pools.push({id,name,route,status:env.status,outcome:pool?.outcome?.label||env.error?.message||null,note:pool?.note,items});
   }
   return {pathname:location.pathname,pools,board:m.sectorRoleCards(state,'2026-12-29',{selectStock(){}}).textContent};
  },(await f.request('/api/state')).body);
  assert.equal(new Set(out.pools.map(x=>x.id)).size,22);
  for(const id of ['quant','matches']){
   const {items}=out.pools.find(x=>x.id===id);assert.deepEqual(items.map(x=>x.code).sort(),firstCodes);
   for(const row of items){assert.match(row.why,/条件\s*3/);assert.equal(row.price,10.4);assert.equal(row.quoteAt,now-1000);}
  }
  await p.locator('.bottomnav [data-go="opp"]').click();
  async function choose(id){
   const tab=p.locator('[data-pool-key="'+id+'"]');
   await tab.waitFor({state:'attached'});
   if(!await tab.isVisible())await p.locator('details.pool-group').filter({has:tab}).locator('summary').click();
   await tab.click();
  }
  await choose('auction');await p.locator('#poolList').filter({hasText:'未判定'}).waitFor();
  out.auctionDOM={stamp:await p.locator('#poolStamp').textContent(),text:await p.locator('#poolList').innerText()};
  await choose('quant');
  const card=p.locator('#poolList .face-quote').filter({hasText:'600001'});
  await card.waitFor();
  out.quoteDOM=await card.textContent();
  out.cardDOM=await card.evaluate(el=>el.parentElement.textContent);
  await card.click();
  await p.locator('#kTabs').waitFor();
  await p.waitForFunction(()=>document.querySelector('#kline')?.children.length>0);
  out.chartDOM={};
  for(const period of ['day','week','month','5m','15m','30m','60m']){
   const btn=p.locator('#kTabs [data-k="'+period+'"]');
   const response=p.waitForResponse(r=>r.url().startsWith(origin+'/api/kline?code=600001'));
   await btn.click();
   const raw=await (await response).json();
   await p.waitForFunction(()=>{const text=document.querySelector('#chartReadout')?.textContent;return text&&!text.includes('正在读取');});
   out.chartDOM[period]={status:raw.status||null,inputCount:(raw.rows||raw.minuteBars||[]).length,
    meta:await p.locator('#kMeta').textContent(),text:await p.locator('#chartReadout').textContent(),
    drawn:await p.locator('#kline').evaluate(el=>el.children.length>0)};
  }
  return out;
 }finally{await browser.close();}
}
async function main(){
 assert.equal(git('rev-parse',sha).trim(),sha);
 assert.equal(git('diff','--name-only',sha,'--','V6_BO').trim(),'','Use a disposable worktree at the target version');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pool-probe-')),clockFile=path.join(tmp,'time');
 let f;
 try{
  fs.writeFileSync(clockFile,String(now));
  if(patched){
   for(const name of ['server.js','public/nova/tianshu.html']){
    fs.mkdirSync(path.dirname(path.join(tmp,'V6_BO',name)),{recursive:true});
    fs.copyFileSync(path.join(v6,name),path.join(tmp,'V6_BO',name));
   }
   execFileSync('git',['apply',path.join(__dirname,'role-cache.patch'),path.join(__dirname,'readouts.patch')],{cwd:tmp});
  }
  const src=fs.readFileSync(path.join(patched?path.join(tmp,'V6_BO'):v6,'server.js'),'utf8');
  const out={sha,fixtureOnly:true,patched,now,roles:roles(src),scanners:await scanners()};
  assert.equal(out.roles.samples[1].fromCache,patched?'follow':'leader');
  assert.notDeepEqual(out.roles.same,out.roles.reversed);
  const serverSource=src.replace('let _quantPicksCache =',seed+'\nlet _quantPicksCache =');
  f=await createFixture({count:5,clockFile,withQuoteClock:true,barEndAtLatestSession:true,serverSource});
  if(patched)fs.copyFileSync(path.join(tmp,'V6_BO/public/nova/tianshu.html'),path.join(f.tmp,'public/nova/tianshu.html'));
  out.api=await apiData(f);out.app=await app(f);
  assert.equal(out.api.auction.screening.unjudged,5);
  assert.equal(out.app.auctionDOM.stamp,'未判定');
  assert.match(out.app.auctionDOM.text,patched?/候选数待核实/:/候选 0 只/);
  for(const [k,v] of Object.entries(out.app.chartDOM)){
   assert.equal(v.drawn,!k.endsWith('m'));
   if(!v.drawn){assert.equal(v.status,'no-closed-session');assert.match(v.text,patched?/仅读取收盘归档/:/请点周期重试/);}
  }
  if(patched){
   process.stdout.write(JSON.stringify({sha,fixtureOnly:true,patched,roleCache:out.roles.samples,auctionDOM:out.app.auctionDOM,chartDOM:out.app.chartDOM},null,2)+'\n');
   return;
  }
  process.stdout.write(JSON.stringify(out,null,2)+'\n');
 }finally{await f?.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1});
