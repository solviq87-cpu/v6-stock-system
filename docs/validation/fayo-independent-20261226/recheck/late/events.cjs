'use strict';
// Read only the checked-in 600519 research archives. No browser, requester, client or storage.
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {createHash}=require('node:crypto'), assert=require('node:assert/strict');
assert(Object.keys(os.networkInterfaces()).every(i=>i==='lo'));
const v=path.join(process.env.HEAD_PATH,'V6_BO'),code='600519';
const files={},hash=b=>createHash('sha256').update(b).digest('hex');
function input(rel){files[rel]=hash(fs.readFileSync(path.join(v,rel)));return path.join(v,rel);}
const {linkIssuerEvents}=require(input('src/strategy/issuer-event-linkage.js'));
const {optionalResearchView}=require(input('src/core/optional-research-view.js'));
const {readSixPhotoBank,selectBackup,photoQuoteFallback}=require(input('src/core/six-photo-backups.js'));
for(const rel of ['config/six-photo-sources.json','config/data-source-catalog.json','src/core/bounded-evidence-json.js','scripts/six-photo-sources.py'])input(rel);
const local=t=>new Date(t+28800000).toISOString().replace('Z','+08:00');
const entries=[],events=[];
for(const name of ['optional-live-result','optional-final-live-result']){
 const file=input('integration/'+name+'.json'), report=JSON.parse(fs.readFileSync(file));
 const observedAt=report.observedAt,src=report.sources.find(s=>s.provider==='cninfo');
 assert.equal(src.status,'observed');
 const row=src.data.announcements[0], first=row.firstObservedAt;
 const view=optionalResearchView(file,observedAt);
 const statuses=[first,observedAt-1,observedAt,observedAt+86400000,observedAt+86400001].map(at=>optionalResearchView(file,at).status);
 assert.deepEqual(statuses,['invalid-or-stale','invalid-or-stale','research-only','research-only','invalid-or-stale']);
 const [a]=view.announcements;assert.equal(view.announcements.length,1);
 const flow=view.sources.find(s=>s.provider==='efinance').flow;
 assert.equal(view.code,code);assert.equal(view.canTrade,false);assert.equal(view.verifiedLive,false);
 assert.equal(a.id,'1225652625');assert.equal(a.publicationDate,'2026-11-03');
 assert.equal(a.publicationPrecision,'date-only-or-midnight');assert.equal(a.publishedAt,null);
 assert.equal(a.providerDateValue,row.publishedAt);assert.equal(first,a.firstObservedAt);
 assert.equal(a.knownAt,observedAt);assert.equal(a.bodyVerified,false);
 assert.deepEqual(a.codes,[code]);assert.equal(a.direction,'中性');
 const source=report.sources.find(s=>s.provider==='efinance');
 const f=source.data.flows.records.at(-1);
 assert.equal(source.data.upstream,'eastmoney');assert.equal(f['股票代码'],code);
 assert.equal(f['日期'],flow.date);assert.equal(f['主力净流入'],flow.netNative);
 assert.equal(flow.netNative,-318894480);
 entries.push({name,reportAt:local(observedAt),cninfoFirstObserved:local(first),reportLagMs:observedAt-first,
  fileReadAtFirstSeenAtMinus1msAtPlus24hAndOneMsLater:statuses,firm:code,announcementId:a.id,directoryTime:local(row.publishedAt),
  precision:a.publicationPrecision,publishedAt:a.publishedAt,bodyVerified:a.bodyVerified,
  titleHash:hash(a.title),direction:a.direction,firstJointDisplayInThisReport:local(a.knownAt),
  flow:{...flow,upstream:source.data.upstream,flowClockFields:Object.keys(f).filter(k=>/时间|时刻|Time|At$/.test(k)),receivedAt:null}});
 events.push(a);
}
const [first,later]=events;
const at=first.knownAt,end=later.knownAt;
const summarize=x=>({count:x.count,duplicates:x.duplicateCount,unusable:x.unusableCount,conflicts:x.documentConflicts.length,
 withdrawn:x.withdrawnDocuments.length,firstAccepted:x.events[0]?local(x.events[0].knownAt):null,
 category:x.events[0]?.category??null,bodyVerified:x.events[0]?.verified??null,impactScore:x.events[0]?.impactScore??null});
const link=(arr,now)=>summarize(linkIssuerEvents({symbol:code,announcements:arr,now}));
const cutoffs=[first.providerDateValue,first.firstObservedAt,at-1,at,later.firstObservedAt,end-1,end];
const transitions=cutoffs.map(now=>{
 const x=link(events,now);assert.deepEqual(x,link(events.slice().reverse(),now));
 assert.equal(x.count,Number(now>=at));assert.equal(x.duplicates,Number(now>=end));
 if(x.count){assert.equal(x.firstAccepted,local(at));assert.equal(x.category,'neutral-review');assert.equal(x.impactScore,null);}
 return {at:local(now),...x};
});
const controls={};
for(const [id,delta] of Object.entries({newTitle:{title:later.title+'（隔离对照）'},withdrawn:{withdrawn:true},
 wrongCode:{codes:['600000']},future:{firstObservedAt:end+1},conflictingCode:{symbol:'600000'}})){
 const arr=[first,{...later,...delta}];const x=link(arr,end-1),y=link(arr,end);
 assert.equal(x.count,1);assert.equal(x.category,'neutral-review');
 if(id==='newTitle')assert.equal(y.conflicts,1);
 else if(id==='withdrawn'){assert.equal(y.count,0);assert.equal(y.withdrawn,1);}
 else {assert.equal(y.count,1);assert.equal(y.duplicates,0);assert.equal(y.firstAccepted,local(at));}
 controls[id]={justBeforeLater:x,atLater:y};
}
const banks=[];
for(const name of ['live','final-live','active-probe']){
 const file=input('integration/six-photo-'+name+'-20261106bi.json'),r=JSON.parse(fs.readFileSync(file));
 const now=r.generatedAt,bank=readSixPhotoBank(file,now);
 assert.equal(readSixPhotoBank(file,now-1).status,'invalid');assert.equal(bank.status,'research-bank');
 assert.equal(bank.availableCount,7);assert.equal(bank.canTrade,false);assert.equal(bank.verifiedLive,false);
 const source=(id,items=bank.sources)=>items.find(s=>s.id===id);
 const select=(kind,excludeUpstreams=[])=>selectBackup(bank,{kind,code,excludeUpstreams,now});
 const a=source('cninfo.announcements'),d=source(a.id,r.sources).data.records[0];
 assert.equal(d.secCode,code);assert.equal(d.announcementId,first.id);assert.equal(d.announcementTitle,first.title);
 assert.equal(d.announcementTime,first.providerDateValue);assert.equal('https://static.cninfo.com.cn/'+d.adjunctUrl,first.url);
 assert.equal(select('announcements').records[0].id,first.id);assert.equal(select('announcements',['cninfo']),null);
 const q=source('easyquotation.realtime'),tick=q.records[0];
 assert.equal(tick.freshness,'stale');assert.equal(tick.volume,null);
 assert.equal(select('quote'),null);assert.deepEqual(photoQuoteFallback([code],file,now),[]);
 const minute=select('minute',['eastmoney']),day=select('daily');
 assert.equal(minute.upstream,'sina');assert.equal(day.upstream,'eastmoney');
 assert.equal(select('minute',['eastmoney','sina']),null);assert.equal(select('daily',['eastmoney']),null);
 const kept={};for(const s of bank.sources.filter(s=>s.records.length&&s.kind!=='fund-nav')){
  kept[s.id]={observedAt:local(s.observedAt),upstream:s.upstream,n:s.records.length,truncated:s.truncated,
   sourceSubsetHash:hash(JSON.stringify(source(s.id,r.sources).data.records)),normalizedVolumeUnit:s.unitStatus};
 }
 banks.push({name,generatedAt:local(now),availableCount:bank.availableCount,kept,
  quote:{sourceAt:local(tick.timestamp),receiptLagMs:q.observedAt-tick.timestamp,status:tick.freshness,
   price:tick.price,previousClose:tick.previousClose,projectedVolume:tick.volume,eligibleFallback:0},
  dayWithoutEastmoney:null,minuteWithoutEastmoney:minute.id,minuteWithoutEastmoneyAndSina:null});
}
const counts={};
for(const id of Object.keys(banks[0].kept)){
 const all=banks.map(b=>b.kept[id]);counts[id]={distinctReceiptClocks:new Set(all.map(s=>s.observedAt)).size,
  distinctRecordArrays:new Set(all.map(s=>s.sourceSubsetHash)).size};
}
assert.equal(counts['cninfo.announcements'].distinctReceiptClocks,2);
assert.equal(counts['cninfo.announcements'].distinctRecordArrays,1);
console.log(JSON.stringify({node:process.version,head:'14f8c342c683ac91c04c73a39988521ff708d72e',files,entries,transitions,
 isolatedModifiedCopiesOnly:controls,banks,counts,noClaimOfProviderNewsOrFlowFirstPublication:true},null,2));
