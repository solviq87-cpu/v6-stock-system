'use strict';
// Local protocol fixtures. No live requests or real archive. Run in an isolated network namespace.
const fs=require('fs'),p=require('path'),os=require('os'),A=require('assert/strict'),crypto=require('crypto');
const root=p.resolve(process.argv[2],'V6_BO'), at=f=>p.join(root,f),src=f=>require(at('src/core/'+f));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
A(Object.keys(os.networkInterfaces()).every(i=>i==='lo'));
const {fetchEastmoneyCurrentBoards:fetchBoards}=src('eastmoney-current-board-members');
const {capturePublicSectorResearch:capture,readPublicSectorResearch:read}=src('public-sector-research');
const {buildSectorRelationsCaptureInput:build}=src('sector-relations-capture-bridge');
const {fixture}=require(at('tests/helpers/sector-replay-fixture.js'));
const files=['eastmoney-current-board-members','public-sector-research','sector-relations-capture-bridge','sector-breadth-market-bridge','sector-member-identity-proof'].map(s=>'src/core/'+s+'.js').concat('tests/helpers/sector-replay-fixture.js','config/research-calendar-2026.json');
const hashes=Object.fromEntries(files.map(f=>[f,sha(fs.readFileSync(at(f)))]));
const T=Date.parse('2026-12-25T10:00:00+08:00'), day=86400000;
async function check(tag){
 const dir=fs.mkdtempSync(p.join(os.tmpdir(),'fayo-isolated-'));
 try{
 let clock=T,source=null;
 const ps=(diff,total=diff.length)=>({raw:JSON.stringify({rc:0,data:{diff,total}})});
 const board=(i,t=T)=>({f12:'BK'+(1000+i),f14:'测试行业'+i,f3:0.5,f6:15214,f124:t/1000});
 const member=(i,t=T)=>({f12:String(600001+i),f13:1,f124:t/1000});
 const pos=tag==='secondPageOnTime'?100:0;
 const selection=[{category:'industry',code:board(pos).f12}];
 const now=()=>clock;
 const requestJson=async target=>{
  const u=new URL(target),q=u.searchParams,pn=Number(q.get('pn')),kind=q.get('fs');
  if(u.pathname.includes('daykline')){
   const date=tag==='flowFuture'?'2026-12-26':tag==='flowPrevious'?'2026-12-24':'2026-12-25';
   return {raw:JSON.stringify({rc:0,data:{code:q.get('secid').slice(3),market:90,klines:[date+',1,0,-1,1,0,0,0,0,0,0,0,0,0,0']}})};
  }
  if(kind.startsWith('b:')){
   if(pn===1)return ps(Array.from({length:100},(_,i)=>member(i,tag==='memberPreviousQuote'?T-day:T)),101);
   if(tag==='memberPageMissing')return ps([],101);
   if(tag==='memberDuplicate')return ps([member(0)],101);
   if(tag==='memberTotalChanged')return ps([member(100)],102);
   if(tag==='memberVenueConflict')return ps([{...member(100),f13:0}],101);
   return ps([member(100)],101);
  }
  if(kind.includes('t:3'))return ps([board(250)],tag==='otherCategoryMissing'?2:1);
  if(pn===1){
   const t={firstPageFuture:T+1000,firstPagePrevious:T-day,clearlyFuture:T+4000}[tag]??T;
   return ps(Array.from({length:100},(_,i)=>board(i,i===0?t:T)),101);
  }
  clock=T+2000;
  if(tag==='catalogueMissing')return ps([],101);
  if(tag==='catalogueDuplicate')return ps([{...board(0),f14:'冲突行业',f3:-4}],101);
  if(tag==='catalogueChanged')return ps([board(100)],102);

  return ps([board(100,T+1000)],101);
 };
 const s=await capture(dir,{boards:selection},{now,fetchBoards:async options=>source=await fetchBoards(options,{now,requestJson})});
 const reread=read(dir,{now});
 A.deepEqual(s.historyCoverage,reread.historyCoverage);
 const c=reread.current,b=c.boards[0],refs=source.rawEvidence.filter(r=>r.kind==='catalogue'&&r.code==='industry');
 A(source.rawEvidence.every(r=>sha(Buffer.from(r.rawBase64,'base64'))===r.rawHash));
 const first=JSON.parse(Buffer.from(refs[0].rawBase64,'base64')).data.diff[0];
 A.equal(c.canTrain,false);A.equal(c.canNotify,false);A.equal(c.canTrade,false);
 return {firstFieldMs:first.f124*1000-T,rawPagesMs:refs.map(r=>r.observedAt-T),selected:selection[0].code,selectedReceiptMs:b.provenance.quoteObservedAt===null?null:b.provenance.quoteObservedAt-T,
  catalogueComplete:s.catalogue.complete,catalogueFetched:s.catalogue.categories.industry.fetchedCount,
  memberPages:b.provenance.membership.pages,memberCount:b.members?.length??null,quoteStatus:b.quoteTimeStatus,tradeDate:c.tradeDate,
  flowLatest:b.flowHistory.lastTradeDate,eligible:c.dailyHistoryEligible,admitted:c.dailyHistoryAdmission.eligible,
  frozen:reread.historyCoverage.frozenDailyCount,accepted:reread.historyCoverage.acceptedSessions,errors:c.errors.map(e=>e.message)};
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
function verify(tag){
 const f=fixture(24,3),last=f.entries.at(-1),{snapshot:s,membership:m,archive:a}=last;
 if(tag==='missingRecord')f.entries.pop();
 if(tag==='missingMiddle')f.entries.splice(4,1);
 if(tag==='duplicate')f.entries.push(structuredClone(last));
 if(tag==='membershipAfterStart')m.observedAt=Date.parse(s.startedAt)+1;
 if(tag==='membershipPrevious')m.tradeDate=f.entries.at(-2).archive.tradeDate;
 if(tag==='quotePrevious')s.stocks[0].vendorQuoteAt-=day;
 if(tag==='quoteFuture')s.stocks[0].vendorQuoteAt=a.observedAt+1;
 if(tag==='changedMembers')m.sectors[0].members[0]='601234';
 if(tag==='changedVersion')m.classificationVersion+='-v2';
 if(tag==='changedProvider')m.provider='szse:399106';
 if(tag==='quoteTruncated')s.stocks.pop();
 if(tag==='clockMismatch')s.date=f.entries.at(-2).archive.tradeDate;
 const b=build(f.entries,{asOf:f.asOf,calendar:f.calendar});
 A.equal(b.canTrain,false);A.equal(b.canNotify,false);A.equal(b.canTrade,false);
 return {status:b.status,reason:b.reason,current:!!b.sectorCurrent,historical:b.sectorHistory.length,missing:b.provenance.missingTradeDates,rejected:b.provenance.rejectedEntries};
}
(async()=>{
 const fn082={},fn083={};
 for(const t of ['sameDay','firstPageFuture','secondPageOnTime','clearlyFuture','firstPagePrevious','otherCategoryMissing','catalogueMissing','catalogueDuplicate','catalogueChanged','memberPageMissing','memberDuplicate','memberTotalChanged','memberVenueConflict','memberPreviousQuote','flowPrevious','flowFuture'])fn082[t]=await check(t);
 for(const t of ['sameDay','missingMiddle','missingRecord','duplicate','membershipAfterStart','membershipPrevious','quotePrevious','quoteFuture','changedMembers','changedVersion','changedProvider','quoteTruncated','clockMismatch'])fn083[t]=verify(t);
 A.equal(fn082.sameDay.frozen,1);A.equal(fn082.otherCategoryMissing.frozen,1);A.equal(fn082.secondPageOnTime.frozen,1);
 for(const t of ['clearlyFuture','firstPagePrevious','memberPageMissing','memberDuplicate','memberTotalChanged','memberVenueConflict'])A.equal(fn082[t].frozen,0);
 A.equal(fn083.sameDay.current,true);A.equal(fn083.missingMiddle.historical,22);A.equal(fn083.missingMiddle.current,true);
 console.log(JSON.stringify({scope:'Constructed protocol controls, no live response. Daily counts after writing to isolated scratch and independently reading back. FN083 invokes candidate fixture and its native bridge, separate from FN082.',hashes,fn082,fn083},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
