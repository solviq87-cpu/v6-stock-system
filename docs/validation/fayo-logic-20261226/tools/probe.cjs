'use strict';
const fs=require('fs'),vm=require('vm'),req=require('module').createRequire(process.cwd()+'/server.js');
const src=fs.readFileSync('server.js','utf8'),A=req('./analysis'),I=req('./src/core/learning-outcome-integrity'),R=req('./src/core/overnight-gap-risk-evaluation'),C=req('./src/core/research-calendar-source');
function cut(a,b){let i=src.indexOf(a),j=src.indexOf(b,i);if(i<0||j<i)throw Error(a);return src.slice(i,j)}
let fail=0;
function check(k,got,want){let ok=JSON.stringify(got)===JSON.stringify(want);console.log(JSON.stringify({k,got,want,ok}));if(!ok)fail++}
const ctx={require:req,process:{env:{}},Date,A,LearningIntegrity:I,OvernightGapRisk:R,S:{learn:{signals:[]}},_pushLearnCache:{t:0,map:{}},todayStr:()=>'20261225'};
vm.runInNewContext(cut('const MARKET_HOLIDAYS =','// 存量迁移执行点')+cut('const POST_HOC_TYPES =','// ⛔ done 标记')+cut('function pushLearnStats()', 'function pushIntensityOf(')+cut('function overnightGapRiskOf','const SignalEvidence')+cut('async function enrichHigh20','\n}')+'\n}',ctx);
for(const y of [2026,2027]){
 let missed=req('./config/research-calendar-'+y+'.json').sessions.filter(r=>ctx.isTradeDay(new Date(r.date+'T12:00:00'))!==r.open);
 check('server '+y,missed,[]);
}
for(const symbol of ['600000','000001','920001']){
 for(const [d,next,open] of [['2026-12-31','2027-01-04',true],['2027-01-01','2027-01-04',false],['2027-05-03','2027-05-06',false],['2027-05-04','2027-05-06',false],['2027-05-05','2027-05-06',false],['2027-05-06','2027-05-07',true]]){
 const r=C.readResearchCalendar({asOf:d+'T09:00:00+08:00',symbol});
 check(symbol+' '+d,[r.status,r.nextTradeDate,r.tradeDates.includes(d)],symbol==='920001'?['unavailable',null,false]:['available',next,open])
 }}
check('before observed',C.readResearchCalendar({asOf:'2026-12-25T08:12:03.464Z'}).calendar.to,'2026-12-31');
check('learning next',I.nextDay('20261231'),'2027-01-04');
const at=s=>Date.parse('2026-12-25T'+s+'+08:00'),t=at('09:25:15'),code='600000',tradeDate='2026-12-25';
const auctionEvidence={code,open:9.5,volume:10000,amount:95000,quoteAt:t-1000,receivedAt:t,preClose:10,price:9.5,quoteSource:'eastmoney',auctionEvidenceKind:'provider-opening-field-before-continuous'};
const auction={code,phase:'auction-0925',tradeDate,asOf:t,knownAt:t,prevClose:10,openGapPct:-5,auctionEvidence};
const pre={...auction,phase:'pre-close',knownAt:at('15:00:00'),asOf:at('15:00:00'),auctionEvidence:undefined};
const risk=(label,o,want='unknown')=>check(label,R.evaluateOvernightGapRisk(o).level,want);
risk('pre leaking next gap',pre);risk('pre leaking reversal',{...pre,openGapPct:null,factors:{reversalAfterSpikePct:5}});
risk('label without opening volume',{...auction,auctionEvidence:{...auctionEvidence,volume:undefined}});
risk('bare',{...auction,auctionEvidence:undefined});risk('verified boundary',auction,'high');
risk('minus three',{...auction,openGapPct:-3,auctionEvidence:{...auctionEvidence,open:9.7,price:9.7,amount:97000}},'elevated');
risk('conflict',{...auction,openGapPct:1});risk('wrong code',{...auction,auctionEvidence:{...auctionEvidence,code:'000001'}});
risk('future',{...auction,auctionEvidence:{...auctionEvidence,receivedAt:t+1}});
risk('duplicate',{...auction,previous:R.evaluateOvernightGapRisk(auction)});
risk('backwards',{...auction,previous:{code,phase:'pre-close',knownAt:t+5}});
risk('wrong prior',{...auction,previous:{code:'000001',phase:'pre-close',knownAt:t-5000}});
risk('post bare',{...auction,phase:'post-open',asOf:at('09:35:00'),knownAt:at('09:35:00'),auctionEvidence:undefined,openPrice:9.5});
check('server invented 0925',ctx.overnightGapRiskOf({code,price:9.5,pct:-5},null,{},false,-5,tradeDate)?.level,'unknown');
check('server retained receipt',ctx.overnightGapRiskOf({...auctionEvidence,pct:-5},null,{},false,-5,tradeDate)?.knownAt,t);
const sig={type:'trend',code,date:'20261224',ts:at('16:00:00'),nd:{date:'20261225',integrity:{version:'calendar-final-ohlcv-v1',targetDate:tradeDate},nextPct:2,hit:true,maxGain:3,closeGain:2,openGap:0}};
ctx.S.learn.signals=[sig,{...sig,ts:at('09:20:00')-86400000}];
check('learning late',I.validNext(sig,at('16:30:00')),false);
check('pushLearnStats.n',ctx.pushLearnStats().trend?.n,1);
const days=req('./config/research-calendar-2026.json').sessions.filter(x=>x.open&&x.date<=tradeDate).slice(-25);
const bars=days.map(({date},i)=>({date,close:[5.2,5.35,5.49,5.64,5.78,5.96][i-19]??5.2,volume:i===24?400:100,pct:2,high:i===24?6.4:5.84,open:i===24?6.28:5.2,low:5.1}));
const price=5.96;
function br(x){return A.hasBreakoutConditions({code,price,rows:bars,...x})}
check('positive',br({}),true);
check('stale price + volume',br({price:5.83}),false);
check('negative day 6.28 to 5.83',br({price:5.83,rows:[...bars.slice(0,-1),{...bars.at(-1),close:5.83,pct:-5}]}),false);
check('infinite price',br({price:Infinity}),false);
check('missing volumes',br({rows:bars.map((r,i)=>({...r,volume:i===24?100:null}))}),false);
check('not consecutive',br({rows:bars.map((r,i)=>i===23?{...r,close:5.6}:r)}),false);
ctx.klineRows=async()=>bars;
(async()=>{for(const [when,pct,want] of [[at('10:00:00')-86400000,2,false],[at('10:00:00'),-2,false],[at('10:00:00'),2,true],[t,2,false],[null,2,false]]){
const x={code,price,quoteAt:when,pct,receivedAt:when};await ctx.enrichHigh20([x]);check('enrichHigh20 '+when+' '+pct,x.breakoutReady,want)}
process.exitCode=Number(fail>0)})()
const pt=at('09:36:00'),post={...auction,phase:'post-open',auctionEvidence:undefined,previous:R.evaluateOvernightGapRisk(auction),postOpenEvidence:{code,preClose:10,open:9.5,price:9.45,volume:100,quoteSource:'tencent',receivedAt:pt,quoteAt:pt-1000,knownAt:pt},openPrice:9.5,knownAt:pt,asOf:pt};
risk('post valid on same day',post,'high');
risk('post no volume',{...post,postOpenEvidence:{...post.postOpenEvidence,volume:null}});
risk('post cross day previous',{...post,previous:{code,phase:'auction-0925',tradeDate,knownAt:t-86400000}});
risk('prior session pre-close',{...auction,previous:{code,phase:'pre-close',tradeDate:'2026-12-24',knownAt:at('15:00:00')-86400000}},'high');
risk('weekend',{...auction,tradeDate:'2026-12-26',asOf:t+86400000,knownAt:t+86400000,auctionEvidence:{...auctionEvidence,quoteAt:t-1000+86400000,receivedAt:t+86400000}});
risk('unit fraction',{...auction,openGapPct:undefined,openGap:-.05,openGapUnit:'fraction'},'high');
