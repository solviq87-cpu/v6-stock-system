'use strict';
const fs=require('fs'),A=require('assert/strict'),path=require('path'),C=require('crypto'),os=require('os');
A(Object.keys(os.networkInterfaces()).every(x=>x==='lo'));
const root=path.resolve(process.argv[2],'V6_BO/src/core');
const files=['market-sector-stock-linkage.js','research-interaction-workbench.js','stock-observation-research.js','eastmoney-current-board-members.js','public-sector-research.js'];
const [link,book,obs,boards,disk]=files.map(f=>require(path.join(root,f)));
const sha=b=>C.createHash('sha256').update(b).digest('hex');
const date='2026-12-25',prior='2026-12-24';
const at=d=>Date.parse(d+'T15:00:00+08:00'),D=86400000;
const symbols=['600001','600002','600003','600004','600005'];
async function probe(tag){
 const q=at(date)-(tag==='staleQuote'?D:0);
 const now=at(date)+60000+(tag==='nextSessionMembership'?D:0);
 const page=diff=>({raw:JSON.stringify({rc:0,data:{total:diff.length,diff}})});
 const sel={category:'industry',code:'BK1034'};
 const generated=await boards.fetchEastmoneyCurrentBoards({boards:[sel]},{now,requestJson:async t=>{
  const u=new URL(t);const f=u.searchParams.get('fs');
  if(!f)return {raw:JSON.stringify({rc:0,data:{code:'BK1034',market:90,klines:[]}})};
  if(f.startsWith('b:'))return page(symbols.map(f12=>({f12,f13:1})));
  if(f.includes('t:2'))return page([{f12:'BK1034',f14:'测试行业',f3:1.5,f62:1287,f124:q/1000}]);
  return page([]);
 }});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'controlled-sector-frozen-'));
 let cur;
 try {
   await disk.capturePublicSectorResearch(dir,{boards:[sel]},{now,fetchBoards:async()=>generated});
   cur=disk.readPublicSectorResearch(dir,{now}).current;
 } finally {fs.rmSync(dir,{recursive:true,force:true})}
 if(tag==='priorMemberMutation')cur.boards[0].membersObservedAt=q-D;
 if(tag==='futureMemberMutation')cur.boards[0].membersObservedAt=now+1;
 if(tag==='otherVersionMutation')cur.tradeDate=prior;
 if(tag==='rejectedMutation')cur.dailyHistoryAdmission.eligible=false;
 const sectorContext={current:cur,provider:cur.provider};
 const make=(symbol,i)=>{
  const bars=[{date:prior,close:10,knownAt:at(prior)},{date,close:10+i/10,knownAt:at(date),corporateAction:false,corporateActionKnownAt:at(date)}];
  const data={symbol,asOf:now,tradeDate:date,tradeDates:[prior,date],provider:'tencent',priceBasis:'unadjusted',bars,context:{sectorContext}};
  return {hash:sha(JSON.stringify(data)),kind:'analysis',sequence:i+1,recordedAt:now,data};
 };
 const events=symbols.map(make),chosen=events.at(-1);
 const r=link.buildMarketSectorStockLinkage(events,{selectedEvent:chosen,asOf:now});
 const series=book.dailySeries([chosen],chosen,[date],now,'BK1034');
 const observed=obs.buildObservationResearch({stock:{symbol:chosen.data.symbol,provider:'tencent',bars:chosen.data.bars,priceBasis:'unadjusted'},asOf:now,evidenceBundle:{sectorContext},marketContext:{tradeDate:date}},
  {readCalendar:()=>({status:'unavailable',reason:'offline projection exercise'})});
 const m=observed.linkage.memberBoards[0];
 A.equal(observed.canTrade,false);A.equal(observed.canNotify,false);
 return {providerSourceDay:cur.boards[0].quoteDate,membersObservedAt:cur.boards[0].membersObservedAt,providerEligible:cur.dailyHistoryEligible,
  localAdmitted:cur.dailyHistoryAdmission.eligible,fallbackCount:r.boards.length,fallbackReturn:r.boards[0]?.return??null,fallbackRank:r.boards[0]?.stock.rank??null,
  dailyPct:series.rows[0].sector?.value??null,dailyScope:series.rows[0].comparison,observedMembership:m?.membershipScope??null,observedPct:m?.changePct??null,observedFlow:m?.mainNetInflow??null};
}
(async()=>{
 const result={scope:'First three cases use native temporary write and readback with local protocol fixtures and controlled clocks. Other cases deliberately modify individual downstream fields. No provider capture, market observation or historical fill is claimed.',sourceHashes:Object.fromEntries(files.map(f=>[f,sha(fs.readFileSync(path.join(root,f)))])),cases:{}};
 for(const tag of ['sameDay','nextSessionMembership','staleQuote','priorMemberMutation','futureMemberMutation','otherVersionMutation','rejectedMutation'])result.cases[tag]=await probe(tag);
 console.log(JSON.stringify(result,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
