// Run from repository root with Node 22. Output goes to a caller-supplied
// directory. Optional --browser uses the existing Playwright QA runner.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {createFixture}=require('../../../V6_BO/tests/helpers/v6-studio-fixture');
const store=require('../../../V6_BO/src/core/research-workspace-store');
const {ohlcVolatilityResearch}=require('../../../V6_BO/src/core/ohlc-volatility-research');
const {performance}=require('node:perf_hooks');
(async()=>{
 const out=path.resolve(process.argv[2]), file=path.resolve(__dirname,'../fayo-strategy-comparison-20261128/history.json');
 fs.mkdirSync(out,{recursive:true});const raw=fs.readFileSync(file),archive=JSON.parse(raw),stock=archive.stocks[0];
 const options={asOf:archive.retrievedAt,symbol:stock.symbol,source:archive.source,priceBasis:archive.priceBasis};
 const measure=()=>ohlcVolatilityResearch(stock.bars,options).sequenceResearch;
 const original=measure(),windows=[];
 for(let end=41;end<=stock.bars.length;end++){
  const rows=stock.bars.slice(end-41,end),sequence=ohlcVolatilityResearch(rows,options).sequenceResearch;
  if(sequence.status==='descriptive-only')windows.push({end:rows.at(-1).date,netLogReturn:Math.log(rows.at(-1).close/rows[0].close),flipFraction:sequence.flipFraction,entropy:sequence.permutationEntropy.normalized,longestPositive:sequence.longestPositive,withoutLargest:sequence.logReturnExcludingLargestGain});
 }
 const correlation=name=>{
  const use=windows.filter(w=>Number.isFinite(w[name])&&Number.isFinite(w.netLogReturn));
  const mean=k=>use.reduce((acc,row)=>acc+row[k],0)/use.length,x=mean(name),y=mean('netLogReturn');
  let xy=0,xx=0,yy=0;
  for(const row of use){const a=row[name]-x,b=row.netLogReturn-y;xy+=a*b;xx+=a*a;yy+=b*b;}
  return {windows:use.length,correlation:xx&&yy?xy/Math.sqrt(xx*yy):null};
 };
 for(let i=0;i<5;i++)measure();
 const cpu=process.cpuUsage(),t=performance.now();
 for(let i=0;i<50;i++)measure();
 const ms=performance.now()-t,used=process.cpuUsage(cpu);
 const fixture=await createFixture({count:1});let browser;
 try{
  const importedAt=Date.now();
  store.appendEvent(path.join(fixture.tmp,'data/research-workspace'),'analysis',{symbol:stock.symbol,name:'',priceBasis:stock.priceBasis,asOf:archive.retrievedAt,provider:stock.provider,bars:stock.bars},{requestId:'phase3_close_path_ingestion',now:importedAt});
  const denied=await fixture.request('/api/research/evolution?symbol='+stock.symbol,'GET',null,fixture.viewerToken);
  assert.equal(denied.status,403);
  const job=await fixture.request('/api/research/evolution','POST',{action:'diagnostics',requestId:'phase3_close_path_study',symbol:stock.symbol});
  assert.equal(job.status,200);const stored=await fixture.request('/api/research/evolution?symbol='+stock.symbol);
  const saved=stored.body.result.statistics.diagnostics.volatilityResearch[0],seq=saved.sequenceResearch;
  assert.equal(stored.body.result.sources.diagnosticRecord,job.body.recordId);
  assert.equal(seq.observations,119);assert.equal(seq.firstAvailableAt,importedAt);
  const normalized=structuredClone(seq);
  normalized.firstAvailableAt=original.firstAvailableAt;
  for(const [name,rule] of Object.entries(normalized.responseReplay.rules)){
   if(!rule.firstStart)continue;
   assert.equal(rule.firstStart.asReportedKnownAt,importedAt);
   rule.firstStart.asReportedKnownAt=original.responseReplay.rules[name].firstStart.asReportedKnownAt;
  }
  assert.deepEqual(normalized,original);
  const tencentPath=path.resolve(__dirname,'../fayo-intelligence-quality-20261130/live-intake/history-response.json');
  const histories=[file,tencentPath].map((sourcePath,i)=>{
   const bytes=fs.readFileSync(sourcePath),data=JSON.parse(bytes);
   const symbols=i===1?Object.keys(data.data).filter(symbol=>/^(sh|sz)\d{6}$/.test(symbol)).map(symbol=>symbol.slice(2)):data.stocks.map(item=>item.symbol);
   return {file:path.relative(path.resolve(__dirname,'../../..'),sourcePath),sha256:crypto.createHash('sha256').update(bytes).digest('hex'),symbols};
  });
  const distinctSymbols=[...new Set(histories.flatMap(row=>row.symbols))].sort();
  assert.deepEqual(distinctSymbols,[stock.symbol]);
  const peerCoverage={scope:'two archived public daily-history inputs',histories,distinctSymbols,
    possibleDistinctSecurityPairs:distinctSymbols.length*(distinctSymbols.length-1)/2,
    matchedIndustryGroups:null,reason:'same stock across archives; no contemporaneous cross-stock membership or matched peer outcomes'};
  const data={peerCoverage,source:'archived-sina-unadjusted; retrospective calculation at known receipt',inputFile:'docs/validation/fayo-strategy-comparison-20261128/history.json',inputSha256:crypto.createHash('sha256').update(raw).digest('hex'),
   originalRetrievedAt:archive.retrievedAt,original,contemporaneousCorrelation:{windowReturns:40,overlapping:true,securityCount:1,
     byMetric:Object.fromEntries(['flipFraction','entropy','longestPositive','withoutLargest'].map(name=>[name,correlation(name)]))},
   benchmark:{node:process.version,warmups:5,iterations:50,elapsedMs:ms,cpuUserMs:used.user/1000,cpuSystemMs:used.system/1000,
   scope:'complete OHLC diagnostic with calendar validation, 120 archived bars, one machine'},
   worker:{post:job.status,get:stored.status,unauthorized:denied.status,archiveId:job.body.recordId,serverReceipt:seq.firstAvailableAt,rights:{canTrade:saved.canTrade,canNotify:saved.canNotify},historicalDecisionVerified:saved.pointInTimeCertified},browser:[]};
  if(process.argv.includes('--browser')){
   const {chromium}=require('playwright');browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
   const origin='http://127.0.0.1:'+fixture.port;
   for(const width of [1440,390]){
    const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',hasTouch:width===390});
    await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},fixture.token);
    const page=await context.newPage();await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin+(width===390?'/m':'/')+'#/lab/evolution');
    const research=page.locator('details[data-section="research"]');await research.locator('summary').first().click();
    await research.getByText('波动与价格路径研究',{exact:true}).click();
    const summary=research.locator('summary').filter({hasText:'600000 ·'}).first();await summary.click();
    await research.getByText('连续交易日的收益结构',{exact:true}).click();
    const panel=research.getByText('连续交易日的收益结构',{exact:true}).locator('..');
    const visible=await panel.innerText();assert.match(visible,/连续正收益段/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await panel.screenshot({path:path.join(out,'AD-'+width+'.png')});data.browser.push({width,route:new URL(page.url()).hash,text:visible.slice(0,200)});
    await context.close();
   }
  }
  fs.writeFileSync(path.join(out,'AD-archive.json'),JSON.stringify(data,null,2)+'\n');
 }finally{await browser?.close();await fixture.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
