'use strict';
// Post-receipt price-path observation. No strategies or labels are evaluated.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'../../../../..'),HERE=__dirname;
const {readBoundedJsonEvidence,readBoundedEvidenceBytes}=require(path.join(ROOT,'V6_BO/src/core/bounded-evidence-json'));
const {verifyHistoryReceipt}=require(path.join(ROOT,'V6_BO/src/core/history-receipt-projection'));
const {ohlcVolatilityResearch}=require(path.join(ROOT,'V6_BO/src/core/ohlc-volatility-research'));
const {maOf}=require(path.join(ROOT,'V6_BO/myrules'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const H=[1,3,5,10,20],PATHS=['underwater-up','underwater-flat','underwater-down','at-window-peak'],VOLS=['below','equal','above'];
const GROUPS=[...PATHS.flatMap(p=>VOLS.map(v=>p+'-volume-'+v)),'insufficient-prior20-or-volume'];
const FLAGS={researchOnly:true,canTrade:false,canNotify:false,canTrain:false,autoPromotion:false,productionApproved:false,sourceAuthenticated:false,pointInTimeCertified:false,corporateActionsCertified:false,calendarCoverageCertified:false,executionCertified:false,outOfSample:false};
const completed=[];
function read(file,pin,max=2*1024*1024){const r=readBoundedJsonEvidence(file,{maxBytes:max});assert.equal(r.raw.length,pin.bytes);assert.equal(sha(r.raw),pin.sha256);return r.data;}
function guard(plan,head,planSha){
 assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd:ROOT,encoding:'utf8'}).trim(),head);
 execFileSync('git',['merge-base','--is-ancestor',plan.sourceBaseHead,head],{cwd:ROOT,stdio:'ignore'});
 assert.equal(execFileSync('git',['status','--porcelain'],{cwd:ROOT,encoding:'utf8'}).trim(),'','freeze clean source first');
 const records=[...plan.sources,...plan.tools,{path:path.relative(ROOT,path.join(HERE,'plan.json')),sha256:planSha}];
 const captured=records.map(p=>{const b=readBoundedEvidenceBytes(path.join(ROOT,p.path),{maxBytes:2*1024*1024}).raw;assert.equal(sha(b),p.sha256,p.path);if(p.bytes!==undefined)assert.equal(b.length,p.bytes);return b;});
 const batch=execFileSync('git',['cat-file','--batch'],{cwd:ROOT,input:records.map(p=>head+':'+p.path).join('\n')+'\n',maxBuffer:32*1024*1024,stdio:['pipe','pipe','ignore']});
 let offset=0;for(let i=0;i<records.length;i++){const end=batch.indexOf(10,offset),header=/^[a-f0-9]{40} blob (\d+)$/.exec(batch.subarray(offset,end).toString('ascii'));assert.ok(header);const length=Number(header[1]);offset=end+1;assert.equal(length,captured[i].length);assert.ok(batch.subarray(offset,offset+length).equals(captured[i]),records[i].path);offset+=length;assert.equal(batch[offset++],10);}assert.equal(offset,batch.length);
}
function stats(values){const v=[...values].sort((a,b)=>a-b),n=v.length;return {n,up:v.filter(x=>x>0).length,down:v.filter(x=>x<0).length,flat:v.filter(x=>x===0).length,meanPct:n?v.reduce((a,b)=>a+b,0)/n:null,medianPct:n?(n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2):null,minPct:n?v[0]:null,maxPct:n?v.at(-1):null};}
function trace(bars){
 let peak=0,age=0,maxAge=0,maxDD=0,active=null;const episodes=[],rows=[],durations=[];
 for(let i=0;i<bars.length;i++){
  const b=bars[i],oldPeak=peak,recovery=i>0&&b.close>=bars[peak].close&&age>0;
  if(b.close>=bars[peak].close){
   if(active){active.completed=true;active.recoveryIndex=i;active.recoveryDate=b.date;durations.push(age);episodes.push(active);active=null;}
   peak=i;age=0;
  }else{
   age++;maxAge=Math.max(maxAge,age);
   if(!active)active={episodeId:episodes.length+1,peakIndex:oldPeak,peakDate:bars[oldPeak].date,firstUnderwaterIndex:i,firstUnderwaterDate:b.date,troughIndex:i,troughDate:b.date,lastUnderwaterIndex:i,lastUnderwaterDate:b.date,underwaterObservedBars:0,upObservationsWhileUnderwater:0,completed:false,recoveryIndex:null,recoveryDate:null,maxDrawdownPct:0,baselineScope:'window-only-prior-peak; earlier-history-unknown'};
   if(b.close<bars[active.troughIndex].close){active.troughIndex=i;active.troughDate=b.date;}
   active.lastUnderwaterIndex=i;active.lastUnderwaterDate=b.date;active.underwaterObservedBars=age;
   if(i>0&&b.close>bars[i-1].close)active.upObservationsWhileUnderwater++;
  }
  const drawdown=100*(1-b.close/bars[peak].close);maxDD=Math.max(maxDD,drawdown);if(active)active.maxDrawdownPct=Math.max(active.maxDrawdownPct,drawdown);
  const dir=i===0?'unknown':b.close>bars[i-1].close?'up':b.close<bars[i-1].close?'down':'flat';
  const previous=bars.slice(Math.max(0,i-20),i),eligible=i>=20&&Number.isSafeInteger(b.volume)&&b.volume>0&&previous.every(x=>Number.isSafeInteger(x.volume)&&x.volume>0);
  const mean=eligible?maOf(bars.slice(0,i),20,'volume'):null;
  if(eligible)assert.ok(Number.isFinite(mean)&&mean>0);
  const relation=!eligible?'unknown':b.volume<mean?'below':b.volume===mean?'equal':'above';
  const state=age>0?'underwater-'+dir:'at-window-peak',group=eligible?state+'-volume-'+relation:'insufficient-prior20-or-volume';assert.ok(GROUPS.includes(group));
  rows.push({index:i,date:b.date,prefixLength:i+1,windowPeakIndex:peak,windowPeakDate:bars[peak].date,underwater:age>0,underwaterObservedBars:age,drawdownPct:drawdown,closeDirection:dir,recoveredAtThisClose:recovery,volumeReference:eligible?{priorCount:20,excludesCurrent:true,totalPriorShares:previous.reduce((s,x)=>s+x.volume,0),meanPriorShares:mean}:null,volumeRelation:relation,group,scope:'window-prefix-only; not historical decision evidence'});
 }
 if(active)episodes.push(active);
 return {rows,episodes,pathSummary:{maxDrawdownPct:maxDD,maxUnderwaterObservedBars:maxAge,ongoingUnderwaterObservedBars:age,completedUnderwaterObservedBars:durations},leftBoundary:'initial observed close is window anchor, earlier peak/history unknown; no pre-window duration imputed',rightBoundary:age>0?'unfinished episode right-censored at last supplied observation':'no open window episode'};
}
async function main(args){
 assert.equal(process.env.DTL14_UNDERWATER_AUTHORIZED,'reviewed-once');assert.equal(args.length,4,'manifest output frozen-head approved-plan-sha');
 const [mf,out,head,planSha]=args,pr=readBoundedJsonEvidence(path.join(HERE,'plan.json'),{maxBytes:2*1024*1024});assert.equal(sha(pr.raw),planSha);const plan=pr.data;
 guard(plan,head,planSha);const manifest=read(mf,plan.privateInputMapping);assert.deepEqual(manifest.cases.map(c=>c.symbol),plan.symbols);
 assert.ok(path.isAbsolute(out));const s=fs.lstatSync(out);assert.ok(s.isDirectory()&&!s.isSymbolicLink());assert.equal(s.mode&0o777,0o700);
 const inputHashes=[];
 for(const pin of plan.inputs){
  const c=manifest.cases.find(x=>x.symbol===pin.symbol);assert.ok(c);
  const input=read(c.inputPath,pin.input),labels=read(c.labelPath,pin.labels),bars=input.stock?.bars;
  inputHashes.push([c.inputPath,pin.input.sha256],[c.labelPath,pin.labels.sha256]);
  assert.equal(input.stock.symbol,pin.symbol);assert.equal(input.provider,'tencent');assert.equal(input.status,'observed-unverified');assert.equal(input.priceBasis,'unadjusted');assert.equal(input.retrievedAt,pin.firstKnownAt);assert.equal(input.rawHash,pin.rawSha256);assert.equal(input.researchOnly,true);assert.equal(input.canTrade,false);assert.equal(input.canNotify,false);
  assert.equal(bars.length,500);assert.equal(labels.rows.length,500);assert.equal(labels.plan.symbol,pin.symbol);assert.equal(labels.plan.sourceCommit,plan.labelProducerCommit);assert.equal(labels.plan.inputReceiptSha256,pin.input.sha256);assert.equal(labels.plan.providerRawSha256,pin.rawSha256);assert.equal(labels.plan.firstKnownAt,pin.firstKnownAt);assert.deepEqual(labels.plan.horizons,H);
  for(let i=0;i<bars.length;i++){
   const b=bars[i],l=labels.rows[i];assert.equal(b.knownAt,pin.firstKnownAt);assert.equal(l.date,b.date);assert.equal(l.sourceFirstKnownAt,b.knownAt);assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(b.date)&&(!i||b.date>bars[i-1].date));
   assert.ok([b.open,b.high,b.low,b.close].every(x=>Number.isFinite(x)&&x>0)&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close),'invalid original OHLC');
   assert.deepEqual(l.labels.map(x=>x.horizon),H);
   for(const x of l.labels){assert.ok(['available-provided-observation','beyond-provided-window'].includes(x.state));if(x.state==='available-provided-observation'){assert.ok(Number.isFinite(x.priceChangePct));assert.equal(x.targetDate,bars[i+x.horizon]?.date);}else{assert.equal(x.priceChangePct,null);assert.equal(x.targetDate,null);assert.ok(i+x.horizon>=500);}}
  }
  await verifyHistoryReceipt(fs.readFileSync(c.inputPath),{maxBytes:30*1024*1024}); // Original local raw adapter; zero HTTP.
  const memoryBefore=sha(JSON.stringify({bars,labelRows:labels.rows}));
  // Classification takes bars only and finishes before forward-label grouping.
  const t=trace(bars);
  const original=ohlcVolatilityResearch(bars,{asOf:pin.firstKnownAt,priceBasis:input.priceBasis,source:input.provider,symbol:pin.symbol});
  assert.equal(original.status,'descriptive-only','original whole-window gate failed: '+original.reason);
  for(const k of Object.keys(t.pathSummary))assert.deepEqual(t.pathSummary[k],original.pathRisk[k],'trace/full-window check '+k);
  const labelStates={};for(const row of labels.rows)for(const l of row.labels)labelStates[l.state]=(labelStates[l.state]||0)+1;
  assert.equal(labelStates['available-provided-observation'],2461);assert.equal(labelStates['beyond-provided-window'],39);
  const horizons=H.map(h=>({horizon:h,byGroup:Object.fromEntries(GROUPS.map(group=>{
   const ls=t.rows.flatMap((row,i)=>row.group===group?[labels.rows[i].labels.find(l=>l.horizon===h)]:[]),states={};for(const l of ls)states[l.state]=(states[l.state]||0)+1;
   return [group,{formationRows:ls.length,labelStates:states,...stats(ls.filter(l=>l.state==='available-provided-observation').map(l=>l.priceChangePct))}];
  }))}));
  assert.equal(memoryBefore,sha(JSON.stringify({bars,labelRows:labels.rows})),'input or labels mutated');
  const recent=t.rows.filter(r=>r.date>=plan.recentFrom);
  const recentSlice={requestedFrom:plan.recentFrom,actualFrom:recent[0]?.date??null,actualThrough:recent.at(-1)?.date??null,providedRows:recent.length,groupCounts:Object.fromEntries(GROUPS.map(g=>[g,recent.filter(r=>r.group===g).length])),terminalState:recent.at(-1)??null,scope:'same frozen classifications, not a separate scan or market health sample'};
  completed.push({symbol:pin.symbol,recentSlice,source:{inputSha256:pin.input.sha256,labelsSha256:pin.labels.sha256,rawSha256:pin.rawSha256,firstKnownAt:pin.firstKnownAt,provider:input.provider,priceBasis:input.priceBasis,usagePermission:'private-research permission-pending',from:bars[0].date,through:bars.at(-1).date},...t,originalWholeWindowCheck:{status:original.status,pathRisk:original.pathRisk,scope:'window-end cross-check only; never used in an earlier row classification'},horizons,labelReuse:{uniqueSlots:2500,states:labelStates,priceLabelsRecomputed:0,sourceCommit:plan.labelProducerCommit},inputAndLabelMemoryUnchanged:true});
 }
 const bound=new Map([...plan.sources,...plan.tools].map(p=>[p.path,p.sha256]));
 const loaded=Object.keys(require.cache).filter(f=>f.startsWith(ROOT+path.sep)).map(f=>({path:path.relative(ROOT,f),sha256:sha(fs.readFileSync(f))}));
 for(const f of loaded)assert.equal(bound.get(f.path),f.sha256,'unbound loaded source '+f.path);
 guard(plan,head,planSha);assert.equal(sha(fs.readFileSync(mf)),plan.privateInputMapping.sha256);
 for(const [file,h] of inputHashes)assert.equal(sha(fs.readFileSync(file)),h,'input changed during group');
 const result={schemaVersion:1,methodId:plan.methodId,sourceCommit:head,planSha256:planSha,groups:GROUPS,horizons:H,cases:completed,sourceLoadedFiles:loaded,classification:'exploratory-post-receipt-window-underwater-price-volume-association',limitations:plan.scientificLimits,labelMeaning:'after H-th provided observation gross unadjusted quote change; not certified exchange T+H or executable return',flags:FLAGS,primaryTraceComplete:true,independentVerified:false,old600000Calls:0,originalFivePatternCalls:0,originalSixRiskCalls:0,evaluateOneCalls:0,wholeWindowOhlcCalls:4,priceLabelsRecomputed:0,newMarketRequests:0,formalRecommendationsEvaluated:0,marketWideProfitabilityEffectEvaluated:false,condition14aAccepted:false,condition14bAccepted:false};
 const b=Buffer.from(JSON.stringify(result,null,2)+'\n');assert.ok(b.length<=8*1024*1024);fs.writeFileSync(path.join(out,'result.json'),b,{flag:'wx',mode:0o600});console.log(JSON.stringify({status:'primary-complete-independent-pending',symbols:plan.symbols,groups:GROUPS.length,wholeWindowOhlcCalls:4,priceLabelsRecomputed:0,...FLAGS}));
}
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e.stack||String(e));const out=process.argv[3];if(out)try{fs.writeFileSync(path.join(out,'primary-failure.json'),JSON.stringify({status:'failed-preserved',error:{name:e.name,message:e.message},completedCases:completed,flags:FLAGS},null,2)+'\n',{flag:'wx',mode:0o600});}catch(x){console.error('failure-save: '+x.message);}process.exitCode=1;});
module.exports={trace,stats};
