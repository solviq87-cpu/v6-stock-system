'use strict';
// Read only the four pinned gzip originals. Temporary files preserve the exact
// compressed bytes under the archive reader's private layout.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const digest=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const base=path.resolve(__dirname,'../../../../../src');
const methods={
 'research/shortline-minute-archive.js':'af870e60d05d6fc159379049f7af11da3b3d57d99bf86d7c71db2bd709df99e1',
 'core/observed-market-timing.js':'100aeef5e738f1af7955837c3b398667dcb4355a544390528e2c18a923c92d63',
 'core/market-mechanism-risk.js':'76032355abd768072c39f621d05f836834322c802a6b595dc91d6389d730ae60',
 'core/daily-turnover-sanity.js':'1cc58d39ad9dbe1cc1c29942708cd89b9e5e1ef5dc0f599bce6f01c3be1e37f2'
};
for(const [name,pin] of Object.entries(methods))assert.equal(digest(fs.readFileSync(path.join(base,name))),pin);
const {minuteEnd,readMinuteBars,readTurnoverSession}=require(path.join(base,'research/shortline-minute-archive.js'));
const {projectIntradayResponseChain}=require(path.join(base,'core/observed-market-timing.js'));
const {projectAuctionIntradayWindows}=require(path.join(base,'core/market-mechanism-risk.js'));
const {assessDailyTurnoverBar}=require(path.join(base,'core/daily-turnover-sanity.js'));
const plan=digest(fs.readFileSync(path.join(__dirname,'PLAN.md')));
assert.equal(plan,'8ce307f65d2c851a4af45fd191087aec5633f932a87550f60028cbe7d3330955');
const manifest=fs.readFileSync(process.argv[2]),manifestSHA=digest(manifest);
assert.equal(manifestSHA,'246f844ceeb6081ae6faf9f9e75d4fb5f4c03efa2ad93549345c53fb9a718b5d');
const pins=JSON.parse(manifest);
const asOf=Date.parse('2026-12-15T16:53:00+08:00'),code='603960';
const pairs=[['2026-11-20',5],['2026-11-27',1]];
const when=t=>new Date(t+28800000).toISOString().replace('Z','+08:00');
const tally=(xs,f)=>xs.filter(f).length;
const pct=(n,d)=>+((n/d-1)*100).toFixed(6);
const distinct=xs=>[...new Set(xs)];
function load(root,day,stem){
 const file=stem+'.json.gz';
 const pin=pins.find(x=>path.basename(x.path)==='minute-'+day+'-'+file);
 const raw=fs.readFileSync(pin.path),decoded=require('node:zlib').gunzipSync(raw,{maxOutputLength:2*1024*1024});
 assert.equal(raw.length,pin.bytes);assert.equal(digest(raw),pin.sha256);
 assert.equal(decoded.length,pin.decodedBytes);assert.equal(digest(decoded),pin.decodedSha256);
 const doc=JSON.parse(decoded);
 assert.equal(doc.v,1);assert.equal(doc.data.day,day);
 assert.equal(digest(JSON.stringify(doc.data)),doc.sha256);
 const dir=path.join(root,'minutes-v1',day);
 fs.mkdirSync(dir,{mode:0o700,recursive:true});
 fs.writeFileSync(path.join(dir,file),raw,{mode:0o600,flag:'wx'});
 const {bytes,sha256,decodedBytes,decodedSha256}=pin;
 return {identity:{file,bytes,sha256,decodedBytes,decodedSha256,payloadSHA:doc.sha256},data:doc.data};
}
function observe(root,day,step){
 const period=step+'m',key='stock-'+code+'-'+period;
 const links=load(root,day,'links-'+code),shard=load(root,day,key);
 assert.equal(links.data.code,code);assert.deepEqual(Object.keys(links.data.links),[key]);
 assert.equal(shard.data.key,key);
 const linkedAt=links.data.links[key];
 const options={day,code,observedAtMs:asOf,period};
 const rows=readMinuteBars(root,options);
 assert.deepEqual(rows,shard.data.rows);
 const session=readTurnoverSession(root,options);
 const expected=[];
 for(const start of [570,780])for(let j=step;j<=120;j+=step)expected.push(start+j);
 const t0=Date.parse(day+'T00:00:00+08:00');
 const bars=rows.map(r=>{
  const at=minuteEnd(r.date,day,period),minute=(at-t0)/60000;
  assert(expected.includes(minute)&&r.secid==='1.'+code&&r.role==='stock');
  assert(r.priceBasis==='unadjusted'&&r.volumeUnit==='shares');
  assert.equal(r.code,code);assert.equal(r.period,period);
  const readable=Math.max(linkedAt,r.knownAt);
  return {...r,minute,at,time:r.date.slice(11),readable,lag:readable-at};
 });
 const receipt=distinct(rows.map(r=>r.knownAt)),hashes=distinct(rows.map(r=>r.rawHash));
 assert(hashes.every(s=>/^[a-f0-9]{64}$/.test(s)));
 const allLags=bars.map(b=>b.lag);
 const seq=[];
 let tail;
 for(const b of bars){
  if(b.volume===0){tail=null;continue;}
  if(!tail||b.minute-tail.at(-1).minute!==step){tail=[];seq.push(tail);}
  tail.push(b);
 }
 const clockAudit={
  rawReceipts:receipt.map(when),linksKnown:when(linkedAt),
  firstReadable:distinct(bars.map(b=>when(b.readable))),
  lowerBoundAfterEndpointMs:[Math.min(...allLags),Math.max(...allLags)],
  visibleByMinuteEnd:tally(bars,b=>b.readable<=b.at),
  visibleWithinMinute:tally(bars,b=>b.readable<b.at+60000),
  afterCloseReceipt:tally(bars,b=>b.knownAt>t0+900*60000)
 };
 const auction=projectAuctionIntradayWindows(bars.map(b=>({
  symbol:code,date:day,minute:b.minute,knownAt:b.readable,price:b.close,volume:b.volume
 })));
 const start=seq.find(xs=>xs[0].minute===570+step);
 const opening=start?{from:start[0].time,to:start.at(-1).time,laterBars:start.length-1,
  firstBelow:start.find(b=>b.close<start[0].close)?.time??null,
  minLaterPct:start.length>1?pct(Math.min(...start.slice(1).map(b=>b.close)),start[0].close):null}:null;
 const moves=[],events=[],stateSegments=[],breaks=[];
 let draw=null;
 for(const xs of seq){
  let high=xs[0],flips=0;const states=[];
  for(let i=1;i<xs.length;i++){
   const a=xs[i-1],b=xs[i],next=xs[i+1];
   const move={from:a.time,to:b.time,ratio:b.close/a.close};
   moves.push(move);
   if(move.ratio<1)events.push({eventId:[code,day,b.time,period].join('/'),eventAt:b.at});
   const current=b.close<a.close?'down':b.close===a.close?'flat':'up';
   if(current!=='flat'&&states.length&&states.at(-1)!=='flat'&&states.at(-1)!==current)flips++;
   states.push(current);
   if(!draw||b.close/high.high<draw.ratio)draw={from:high.time,to:b.time,ratio:b.close/high.high};
   if(b.close>high.high)breaks.push({volume:b.volume>a.volume?'higher':b.volume<a.volume?'lower':'equal',
    result:!next?'unknown':next.close<=high.high?'failed':'held'});
   if(b.high>high.high)high=b;
  }
  const projection=states.length?projectIntradayResponseChain([{
   eventId:[code,day,xs[0].time,period,'quote-directions'].join('/'),
   eventAt:xs.at(-1).at,stateSequence:states}],{asOf}):null;
  stateSegments.push({first:xs[0].time,last:xs.at(-1).time,bars:xs.length,directUpDownChanges:flips,
   directionTransitions:projection?.stateChanges.totalChanges??null,
   aba:projection?.stateChanges.totalReversals??null});
 }
 const chain=projectIntradayResponseChain(events,{asOf});
 const min=moves.filter(x=>x.ratio<1).sort((a,b)=>a.ratio-b.ratio)[0];
 function describe(r){return r?{from:r.from,to:r.to,pct:pct(r.ratio,1)}:null;}
 const amountStatus=rows.map(b=>b.amount===undefined?'not-supplied':assessDailyTurnoverBar(b).status);
 return {day,code,period,files:[links.identity,shard.identity],sources:distinct(rows.map(r=>r.source)),
  rawHashClaims:hashes,barCount:bars.length,missingEndpoints:expected.filter(m=>!bars.some(b=>b.minute===m)),
  zeroVolume:tally(rows,r=>r.volume===0),stockUnadjustedShares:true,sessionFlags:{
   opened:bars.filter(b=>b.sessionOpen===true).map(b=>b.time),closed:bars.filter(b=>b.sessionClose===true).map(b=>b.time)},
  turnoverSession:session.status,amountBarChecks:Object.fromEntries(distinct(amountStatus).map(k=>[k,tally(amountStatus,x=>x===k)])),
  clockAudit,auctionTiming:{status:auction.status,reason:auction.reason,auctionEvidence:null},opening,
  steps:{comparable:moves.length,down:events.length,flat:tally(moves,r=>r.ratio===1),up:tally(moves,r=>r.ratio>1),worstDown:describe(min)},
  response:{status:chain.status,complete:tally(chain.events,e=>e.complete),partial:tally(chain.events,e=>e.status==='partial-chain-unknown-segments'),segments:chain.segmentSummary},
  maxHighToLaterCloseDrop:draw?.ratio<1?describe(draw):null,
  breakouts:['higher','equal','lower'].map(volume=>{
   const cohort=breaks.filter(b=>b.volume===volume);
   return {volume,count:cohort.length,held:tally(cohort,b=>b.result==='held'),failed:tally(cohort,b=>b.result==='failed'),unknown:tally(cohort,b=>b.result==='unknown')};
  }),stateSegments};
}
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-held-minute-'));
try{
 const sessions=pairs.map(([day,step])=>observe(temp,day,step));
 console.log(JSON.stringify({plan,methods,manifestSHA,archiveCutoff:when(asOf),sessions,
  marketInstantCertified:false,signalObserved:false,canTrade:false,canNotify:false},null,2));
}finally{fs.rmSync(temp,{recursive:true,force:true});}
