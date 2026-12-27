'use strict';
// Direct, read-only replay of the original market observations. Temporary files hold only matched prints from the earlier committed exports.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),a=require('node:assert/strict'),c=require('node:crypto'),{isDeepStrictEqual:eq}=require('node:util')
const R=p.resolve(process.argv[2]),O=__dirname,raw=f=>fs.readFileSync(f),hash=f=>c.createHash('sha256').update(raw(f)).digest('hex'),plan=JSON.parse(raw(p.join(O,'plan.json')))
const get=k=>{const f=p.join(R,'docs/validation/fayo-1149-'+k+'.json');a.equal(hash(f),plan.source[k]);return JSON.parse(raw(f))}
const req=require('node:module').createRequire(p.join(R,'V6_BO/server.js'))
const {auctionReviewProjection,auctionReviewScope,auctionFollowups}=req('./src/core/auction-review-read')
const output={pin:plan.pin,plan:hash(p.join(O,'plan.json')),sources:{},scope:'Reconstruct only the known signal, available quote fields and exported print fields. No imported production state or service. The quote row is projected from the historical summary. Unexported flags cannot be inferred. Negative controls intentionally mutate one field at a time.'}
for(const f of ['core/auction-review-read.js','core/quote-observation-view.js','core/refresh-cadence.js','research/auction-cutoff.js'])output.sources[f]=hash(p.join(R,'V6_BO/src',f))
const first=get('review181').rows,second=get('auction199').rows,signals=[...new Map([...first,...second].map(x=>[x.code,x])).values()]
const by=Object.fromEntries(signals.map(x=>[x.code,x])),batches=get('followup201').batches,day='2026-12-21',cut=t=>Date.parse(day+'T'+t+'+08:00')
a.equal(signals.length,26)
const tmp=fs.mkdtempSync(p.join(os.tmpdir(),'sparse-auction-'))
try{
 const file=p.join(tmp,day+'.json')
 const prints=Object.entries(batches[0].points).filter(([,x])=>x.matchedPrint).map(([code,x])=>({code,day,...x.matchedPrint}))
 const put=rows=>fs.writeFileSync(file,JSON.stringify(rows),{mode:0o600})
 put(prints)
 const quote=x=>({code:x.code,quoteSource:x.source,tradeDate:x.day,quoteAt:x.quoteAt,receivedAt:x.receivedAt,priceBasis:x.priceBasis,preClose:x.preClose,price:x.price,open:x.open})
 const asSnapshot=(b,stocks=Object.values(b.points).map(quote))=>({stocks,stocksAt:b.at,stocksVersion:b.version})
 const count=rows=>rows.reduce((o,x)=>{o[x.reason??x.direction]=(o[x.reason??x.direction]??0)+1;return o},{})
 output.detail=signals.map(s=>{
   const time=s.auctionSignalEvidence.recordedAt
   const v=auctionReviewProjection(s,time)
   a.equal(auctionReviewScope(s,time-1),'unknown')
   return {code:s.code,scopeAtRecord:v.reviewScope,minuteStatus:v.minuteArchive.status,bars:v.minuteArchive.minutes?.length??0,clockKnownAtOpen:auctionReviewScope(s,cut('09:30:00'))!=='unknown'}
 })
 output.replay=batches.map((b,idx)=>{
  const members=signals.filter(s=>s.code in b.points),snap=asSnapshot(b),end=Math.max(...Object.values(b.points).map(v=>v.availableAt))
  const early=auctionFollowups(members,snap,b.at-1,tmp)
  const asof=auctionFollowups(members,snap,b.at,tmp), eventually=auctionFollowups(members,snap,end,tmp)
  let same=0;const invalid=[]
  const changed=[]
  for(const [i,s]of members.entries()){
   const expected=b.points[s.code]
   if(eq(eventually[i],expected))same++
   else invalid.push({code:s.code,reason:eventually[i].reason??null,diff:Object.keys(expected).filter(k=>!eq(eventually[i][k],expected[k]))})
   if(!eq(asof[i],eventually[i]))changed.push({code:s.code,reason:asof[i].reason,lateBy:expected.availableAt-b.at})
   a(early[i].status==='unknown');a(asof[i].availableAt==null||asof[i].availableAt<=b.at)
  }
  const missing=auctionFollowups([by['603069']],snap,end,tmp)[0]
  a.equal(missing.status,'unknown')
  return {idx,retained:members.length,fullSignals:signals.length,atPublication:count(asof),earlier:count(early),later:count(eventually),same,invalid,changed,missing603069:missing.reason}
 })
 output.panel=[]
 for(const [idx,b] of batches.entries()){
  const member=signals.filter(s=>s.code in b.points),end=Math.max(...Object.values(b.points).map(x=>x.availableAt))
  for(const [key,mutate] of Object.entries({valid:(x)=>({day,knownAt:x.receivedAt,sourceAt:x.quoteAt,availableAt:b.at}),day:()=>({day:'2026-12-22'}),earlierReceipt:x=>({sourceAt:x.receivedAt+1}),lateKnown:()=>({knownAt:end+1}),lateAvailability:()=>({availableAt:b.at+1}),wrongMarket:x=>({eastmoneyMarketId:x.code[0]==='6'?0:1})})){
   const source=Object.values(b.points).map(quote).map(x=>({...x,...mutate(x)}))
   const results=auctionFollowups(member,asSnapshot(b,source),end,tmp)
   output.panel.push({idx,key,retained:member.length,exact:results.filter((x,i)=>eq(x,b.points[member[i].code])).length,unknown:results.filter(x=>x.status==='unknown').length})
  }
 }
 const b=batches[0],id='002617',base=by[id],opening=b.points[id],q=quote(opening),tick=prints.find(x=>x.code===id),end=tick.knownAt
 const tests={}
 const one=(name,{signal=base,row=q,now=end,print=tick,clock=b.at,dupe=false}={})=>{
  put(print?[print]:[])
  const [z]=auctionFollowups([signal],{...asSnapshot(b,dupe?[row,row]:[row]),stocksAt:clock},now,tmp)
  tests[name]={state:z.status,reason:z.reason??null,exact:eq(z,opening),late:z.availableAt>now}
 }
 one('base');one('beforePrint',{now:end-1});one('beforePublication',{now:b.at-1});one('noPrint',{print:null})
 one('duplicate',{dupe:true});one('postdatedReceipt',{row:{...q,receivedAt:b.at+1}})
 one('wrongBasis',{row:{...q,priceBasis:'qfq'}});one('priceConflict',{row:{...q,open:q.open+.01}})
 one('wrongTradeDate',{row:{...q,tradeDate:'2026-12-22'}});one('wrongIssuer',{row:{...q,code:'000888'}})
 one('beforeSignal',{row:{...q,quoteAt:base.auctionSignalEvidence.recordedAt,receivedAt:base.auctionSignalEvidence.recordedAt}})
 one('wrongPrintDay',{print:{...tick,day:'2026-12-22'}});one('futurePrint',{print:{...tick,knownAt:end+1}})
 one('withdrawn',{row:{...q,withdrawn:true}});one('wrongAliasDay',{row:{...q,day:'2026-12-22'}})
 one('laterSource',{row:{...q,sourceAt:b.at+1}});one('marketConflict',{row:{...q,eastmoneyMarketId:1}})
 one('laterKnown',{row:{...q,knownAt:end+1}})
 one('unchangedAliases',{row:{...q,day,sourceAt:q.quoteAt,eastmoneyMarketId:0,knownAt:q.receivedAt,availableAt:b.at}})
 one('compactDay',{row:{...q,day:'20261221'}})
 one('wrongAliasDate',{row:{...q,date:'2026-12-20'}})
 one('futureAvailability',{row:{...q,availableAt:b.at+1}})
 one('knownBeforeReceipt',{row:{...q,knownAt:q.receivedAt-1}})
 const withE=delta=>({...base,auctionSignalEvidence:{...base.auctionSignalEvidence,...delta}})
 one('futureSignalTime',{signal:withE({knownAt:base.auctionSignalEvidence.recordedAt+1})})
 one('lateSignalSource',{signal:withE({sourceAt:base.auctionSignalEvidence.receivedAt+1})})
 one('signalDayConflict',{signal:withE({day:'2026-12-19'})})
 one('signalMarketConflict',{signal:withE({eastmoneyMarketId:1})})
 one('retainedSignalAliases',{signal:withE({sourceAt:base.auctionSignalEvidence.quoteAt,knownAt:base.auctionSignalEvidence.recordedAt,eastmoneyMarketId:0})})
 output.controls=tests
 fs.writeFileSync(p.join(O,process.argv[3]??'native.json'),JSON.stringify(output,null,2)+'\n')
 console.log(output.replay.map(x=>[x.retained,x.same,x.invalid[0],x.changed.length,x.missing603069]),Object.entries(tests).filter(([,v])=>v.state!=='unknown').map(([k])=>k))
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
