'use strict';
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),crypto=require('crypto');
assert.deepEqual(fs.readFileSync('/proc/net/dev','utf8').trim().split('\n').slice(2).map(x=>x.split(':')[0].trim()),['lo']);
const [repo,market,privateDir]=process.argv.slice(2).map(p=>path.resolve(p)),core=repo+'/V6_BO/src';
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),data=p=>JSON.parse(fs.readFileSync(p));
const {openingPrint}=require(core+'/research/auction-display');
const {openingUnits,cutoffSummary}=require(core+'/research/auction-cutoff');
const {tencentVolumeUnit}=require(core+'/core/public-market');
const day='2026-12-25',at=Date.parse(day+'T09:25:00+08:00');
const units=data(market+'/units.json'),avail=data(market+'/opening-units.json');
const rows=fs.readFileSync(market+'/opening-windows.csv','utf8').trim().split(/\r?\n/);
const header=rows.shift().split(','),windows=rows.map(r=>Object.fromEntries(r.split(',').map((x,i)=>[header[i],x])));
const sums={};let daily={};
if(privateDir){
 const a=privateDir+'/paired-quote.bin',m=data(a+'.meta'),b=fs.readFileSync(a);
 assert.equal(sha(b),m.sha256);
 for(const m of new TextDecoder('gbk').decode(b).matchAll(/v_(sh688\d{3})="([^"]*)"/g)){
  const f=m[2].split('~');assert.equal(m[1],'sh'+f[2]);daily[f[2]]=f;
 }
}
const scales=[1,10,100,1000];
for(const original of avail.cases){
 const {code,attempts}=original,star=code.startsWith('688'),name='sh'+code;
 const knownAt=attempts.at(-1).receivedAt;
 const set=windows.filter(r=>r.code===code);assert.equal(set.length,4);
 const shares=original.firstMinuteQuantity*(star?1:100);
 assert.equal(attempts.length,2);
 assert.equal(tencentVolumeUnit(code),star?'shares':'lots');
 assert.equal(new URL(attempts[0].url).searchParams.get('c'),name);assert.equal(new URL(attempts[1].url).searchParams.get('code'),name);
 assert.equal(attempts[0].status,200);assert.equal(attempts[1].status,200);
 assert.equal(new Date(knownAt+8*3600000).toISOString().slice(0,10),'2026-12-26');
 const byWindow=[];
 for(const x of set){
  const actual=+x.minuteNative*(star?1:100);
  const valid=scales.filter(n=>Math.abs(+x.displayWholeLots*n-actual)<=n*(+x.displayRows)/2);
  // Unit identification from quantities only. No cash or price term.
  assert.deepEqual(valid,[100]);if(star)assert.equal(+x.minusDisplayedYuan,0);
  byWindow.push({throughExclusive:x.before,pageLines:+x.displayRows,sharesDifference:actual-100*x.displayWholeLots,scales:valid,
   sameCumulativeAmount:+x.minusDisplayedYuan===0});
 }
 const match=original.proposed.matched;
 const start=original.firstTime;
 assert.equal(!!match,code!=='688981');
 const probe={code,day,price:+original.price,lots:original.firstLots,amountYuan:original.amountYuan,...star?{volumeShares:shares}:{}};
 assert(openingUnits(probe));
 if(star){
  assert.equal(original.at1500Native,units.star[code]);
  for(const x of [undefined,probe.lots,shares-1,shares+1,shares+0.2,null])assert(!openingUnits({...probe,volumeShares:x}));
  for(const x of [probe.amountYuan-2,probe.amountYuan+2])assert(!openingUnits({...probe,amountYuan:x}));
 }else assert(!openingUnits({...probe,volumeShares:shares}));
 if(match){
  const input={schema:1,day,cutoffAt:at,recordedAt:at,firstObservedAt:at-1,
   scope:'observed-securities-only',qualifiedCandidates:null,indicative:[],finalEvidence:[match]};
  assert.equal(cutoffSummary(input),null);
  // Change the clock in the negative-control companion only to diagnose rejection of late data.
  assert.equal(cutoffSummary({...input,finalEvidence:[{...match,knownAt:at}]}).finalEvidenceCount,1);
 }
 if(privateDir){
  const raw=attempts.map((a,i)=>{const b=fs.readFileSync(privateDir+'/opening-'+code+'-'+i+'.bin');assert.equal(a.sha256,sha(b));return b.toString('utf8');});
  const text=raw[0],payload=JSON.parse(raw[1]),item=payload.data[name],first=item.data.data[0].split(' ');
  const re=new RegExp('^\\s*v_detail_data_'+name+'=\\[0,"([^"]+)"\\];?\\s*$');
  const lines=text.match(re)[1].split('|').map(x=>x.split('/'));
  assert.equal(lines.length,70);assert(lines.every((x,i)=>+x[0]===i));
  assert.equal(lines[0][1],start);assert.equal(+lines[0][4],original.firstLots);
  assert.equal(+lines[0][5],original.amountYuan);assert.equal(+lines[0][2],+original.price);
  assert.equal(item.data.date,'20261225');assert.equal(item.qt[name][2],code);assert.equal(item.qt[name][30],original.quoteDate);
  assert.equal(first[0],'0930');assert.equal(+first[1],+lines[0][2]);assert.equal(+first[2],original.firstMinuteQuantity);assert.equal(+first[3],original.amountYuan);
  for(const [i,x] of set.entries()){
   const parts=item.data.data[i].split(' '),cut=x.before.replace(':','').slice(0,4);
   assert.equal(parts[0],cut);
   const selected=lines.filter(r=>r[1]<x.before);
   assert(lines.at(-1)[1]>=x.before);
   assert.equal(+x.displayRows,selected.length);
   assert.equal(+x.displayWholeLots,selected.reduce((t,r)=>t+(+r[4]),0));
   assert.equal(+x.displayCashYuan,selected.reduce((t,r)=>t+(+r[5]),0));
   assert.equal(+x.minuteNative,+parts[2]);assert.equal(+x.minuteCashYuan,+parts[3]);
   assert.equal(Math.round(+x.minusDisplayedYuan*100),Math.round(+parts[3]*100)-100*x.displayCashYuan);
  }
  if(star){
   const dayQty=+item.data.data.find(x=>x.startsWith('1500 ')).split(' ')[2];
   assert.equal(dayQty,+daily[code][6]);assert.equal(dayQty,units.star[code]);
   assert(daily[code][30].startsWith('20261225'));assert.equal(+daily[code][5],+first[1]);assert.equal(+daily[code][4],+item.qt[name][4]);
  }
  assert.deepEqual(openingPrint(code,day,text,payload,knownAt),match);
  const late=structuredClone(payload);late.data[name].data.date='20261224';
  assert.equal(openingPrint(code,day,text,late,knownAt),null);
  assert.equal(openingPrint(code,day,text.replace(name,'sh699999'),payload,knownAt),null);
  assert.equal(openingPrint(code,day,text,payload,at),null);
  if(match)assert.equal(openingPrint(code,day,text.replace('09:25:00','09:25:01'),payload,knownAt),null);
 }
 sums[code]={detailAndMinuteSha:attempts.map(a=>a.sha256),knownUTC:new Date(knownAt).toISOString(),
  firstTime:start,firstDisplayedLots:original.firstLots,minuteStartUnit:original.minuteUnit,
  firstPreciseShares:star?shares:null,firstDeltaShares:star?shares-100*original.firstLots:null,
  matchedNative:!!match,allowedAtOriginalCutoff:false,stored15to1530Delta:original.deltaNative,byWindow};
}
console.log(JSON.stringify({offlineBytesReparsed:!!privateDir,day,sums,
 scope:'Minute date and security, archived detail page 0 with security and wall clock, quantity and price alignment and cumulative cash checked separately. Native lot display has no printed unit label. 100 shares per displayed lot is the only tested scale fitting all paired quantities under an integer rounding bound. It is not a claim that each line conveys exact shares. The minute ledger supplies exact STAR shares. Main-board control has three unequal cumulative cash windows. No as-of projection of late observations.'},null,2));
