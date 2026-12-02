import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {rotationTrail,groupOpportunities} from '../public/nova/opportunity-map.mjs';
import {comparisonSeries,syncedDataset,candidateCorrelations} from '../public/nova/kline-synced-history.js';
import {changePoints,shapeDistance,archivedPatterns} from '../public/nova/opportunity-patterns.mjs';
import {parseSelectionCommand,evaluateSelectionCommand} from '../public/nova/command-selection.mjs';
const require=createRequire(import.meta.url);
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const {createOpportunityStudy}=require('../src/server/opportunity-study');
const {validateWatch,applyWatch}=require('../src/core/opportunity-watch');
const {marketFrame,scoreObservation}=require('../src/core/opportunity-visuals');
const at=Date.parse('2026-12-02T10:00:00+08:00'),day='2026-12-02';
const quote=(code='600001',t=at,more={})=>({code,name:'测试证券',price:10,pct:2,quoteSource:'eastmoney',sector:'行业甲',canNotify:true,quoteAt:t,receivedAt:t,...more});
const hit=id=>({id,label:id,reason:id,risk:'须核验',family:'trend'});
test('rotation has no trail across constituent or benchmark replacement; funds missing stay unknown',()=>{
 const a=marketFrame([quote(),quote('600002',at,{sector:'行业乙',pct:0})],at);
 const b=marketFrame([quote('600001',at+1000,{pct:4}),quote('600002',at+1000,{sector:'行业乙',pct:0})],at+1000);
 assert.equal(a.groups[0].flow,null);assert.equal(rotationTrail([a,b],'行业甲')[0].delta,1);
 assert.deepEqual(rotationTrail([a,b,marketFrame([quote()],at+2000)],'行业甲'),[]);
 const r={code:'600001',events:[],concepts:['甲','甲','乙']};
 assert.deepEqual(groupOpportunities([r],'concepts').map(x=>x.rows.length),[1,1]);assert.equal(groupOpportunities([r],'status')[0].name,'未知');
});
test('persistent confirmation, hysteresis, pool removal and risk bypass use each individual quote',()=>{
 const w={...validateWatch({name:'条件',scope:'candidate',target:'',metric:'price',value:10,op:'>=',unit:'元',band:.2,seconds:3,end:at+86400000,rearm:true},at),states:{},log:[],sequence:0};
 const ctx={focus:new Set(),duplicates:new Set(),full:false,candidates:new Set(['600001','600002'])};
 function observe(ms,px,extra={},c='600001'){applyWatch(w,[quote(c,at+ms,{price:px,...extra})],{...ctx,now:at+ms});}
 observe(0,10);observe(3000,10.01);observe(3500,9.95);observe(4000,10.02);assert.equal(w.sequence,1);
 observe(4200,10.1,{sourceConflict:true});assert.equal(w.log.at(-1).kind,'blocked');assert.equal(w.states['600001'],undefined);
 observe(6000,11);observe(9000,11);assert.equal(w.log.at(-1).kind,'entered');observe(10000,9.79);assert.equal(w.log.at(-1).kind,'cleared');
 observe(11000,10,{},'600002');observe(14000,10,{},'600002');ctx.candidates.delete('600002');observe(15000,10);assert.equal(w.log.at(-1).kind,'removed');
 assert.throws(()=>validateWatch({...w,unit:'万元'},at));
});
test('typed command minimum counts, unknown evidence and mandatory exclusions',()=>{
 const raw='组合【观察】至少1项：精选评分前10且股价>=9元且涨幅>100%且排除停牌';
 const q=parseSelectionCommand(raw);assert.equal(q.minimum,1);
 const stock=quote('600001',at,{score:81,tradeDate:day,suspended:false});
 const run=row=>evaluateSelectionCommand(raw,{day,now:at,state:{pool:[row]}}).items;
 assert.equal(run(stock).length,1);assert.equal(run({...stock,suspended:undefined}).length,0);
 assert.equal(parseSelectionCommand(raw.replace('至少1项','至少4项')).ok,false);
 assert.equal(parseSelectionCommand(raw.replace('股价>=9元','股价>=9%')).ok,false);
});
test('three-way normalization only consumes visible, consistent unadjusted receipts',()=>{
 const bars=[];
 for(const [i,date] of ['2026-11-30','2026-12-01','2026-12-02'].entries()){
  for(const [role,code,base] of [['stock','600001',10],['sector','BK',300],['index','000985',5000]]){
   const value=base*(1+i/10);bars.push({role,code,date,sector:'甲',period:'日K',knownAt:Date.parse(date+'T16:00:00+08:00'),source:'V6/tencent',priceBasis:'unadjusted',volumeUnit:'shares',open:value,high:value,low:value,close:value,volume:1000});
  }
 }
 const series=comparisonSeries(syncedDataset({bars},at),'600001');assert.equal(series.length,2);
 assert.ok(['stock','sector','index'].every(k=>series[0][k]===100&&Math.abs(series[1][k]-110)<1e-8));
 assert.deepEqual(comparisonSeries(syncedDataset({bars:bars.filter(b=>b.role!=='index')},at),'600001'),[]);
});
test('score snapshots reject mismatched original quote, preserve missing axes and model uncertainty',()=>{
 const q=quote(),c={...q,bazi:{total:71},baziDims:{trend:0}};
 assert.equal(scoreObservation(c,q,at).axes.fund,null);assert.equal(scoreObservation(c,q,at).model,null);
 assert.equal(scoreObservation({...c,quoteAt:at-1},q,at),null);
});
test('PELT SSE segmentation and banded DTW, disjoint historical outcomes never enter distance',()=>{
 assert.deepEqual(changePoints([...Array(10).fill(0),...Array(10).fill(5)],1),[10]);
 assert.equal(shapeDistance([0,1,1,2],[0,1,2,2]),0);
 const rows=Array.from({length:100},(_,i)=>({date:String(1000+i),close:20+Math.sin(i/4)}));
 const a=archivedPatterns(rows),b=archivedPatterns(rows.map((r,i)=>i===16?{...r,close:r.close*2}:r));
 const sample=x=>x.samples.find(s=>s.from===rows[0].date);
 assert.equal(sample(a).distance,sample(b).distance);assert.notEqual(sample(a).pct,sample(b).pct);
 const spans=a.samples.slice().sort((a,b)=>a.from.localeCompare(b.from));assert.ok(spans.every((s,i)=>!i||s.from>spans[i-1].outcomeDay));
});
test('graphical filters require known lot units, same-day relative-strength frame, independent funds clock',()=>{
 const q=quote('600001',at,{score:81,volume:1000,volumeUnit:'lots',tradeDate:day});
 const command='组合【板块对照】全部：精选评分前10且成交量>=1000手且个股超额>=1百分点且市场样本涨幅>=0%';
 const frame=marketFrame([q,quote('600002',at,{pct:0})],at);
 const run=(row,f)=>evaluateSelectionCommand(command,{day,now:at,state:{pool:[row]},frame:f}).items;
 assert.equal(run(q,frame).length,1);assert.equal(run({...q,volumeUnit:'shares'},frame).length,0);
 assert.equal(run(q,{...frame,at:at+1}).length,0);
 assert.equal(parseSelectionCommand(command.replace('1000手','1000元')).ok,false);
 assert.equal(evaluateSelectionCommand('精选评分前10且主力净额>=0元',{day,now:at,state:{pool:[{...q,mainInflow:100}]}}).items.length,0);
});

test('original public and private journal receipts replay at their recorded times, including after restart',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'study-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let now=at;const opts={root:path.join(dir,'journal'),file:path.join(dir,'study','index.json'),clock:()=>now,canWrite:()=>true};
 const study=createOpportunityStudy(opts),radar=createOpportunityRadar(opts),make=(code,privateWatch=false)=>{
  const q=quote(code,now,{quoteMode:'public-live-unverified',canTrade:true});
  const s={...q,ts:now,type:'趋势票',publicMarketDiscovery:!privateWatch,signalId:(privateWatch?'b':'a').repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原条件',invalidWhen:'源撤回',
   ...(privateWatch?{watchCondition:{price:10,direction:'above',expiresAt:at+16000,key:'private',state:'confirmed'}}:{})};
  radar.observe({signals:[s],quotes:[q]});
 };
 make('600001');study.publish({quotes:[quote()],now,full:true});
 const before=study.research({day,until:at});
 assert.equal(before.rows.length,1);assert.equal(before.rows[0].events[0].kind,'discovery');assert.equal(before.rows[0].events[0].evidence.signalId.length,64);
 now+=2000;make('600002',true);study.publish({quotes:[quote('600002',now)],now,full:true});
 assert.equal(study.research({day,until:now,publicOnly:true}).rows.length,1);
 assert.equal(study.research({day,until:now,publicOnly:false}).rows.length,2);
 assert.deepEqual(createOpportunityStudy(opts).research({day,until:at}),before);
 assert.equal(study.research({day,until:at,step:'next'}).until,now);
 assert.throws(()=>study.research({day,until:now+1}));assert.throws(()=>study.research({day,fromDay:'2001-01-01'}));
});

test('candidate correlation pairs require shared return intervals and variation',()=>{
 const rows=Array.from({length:32},(_,i)=>({date:new Date(Date.UTC(2026,8,1+i)).toISOString().slice(0,10),close:30+i+Math.sin(i),source:'V6/tencent',learningEligible:true}));
 const data={stocks:new Map([['600001',rows],['600002',rows.map(r=>({...r,close:r.close*2}))],['600003',rows.map(r=>({...r,close:10}))]])};
 const pairs=candidateCorrelations(data,[...data.stocks.keys()],'2026-10-31');assert.equal(pairs.length,1);assert.ok(pairs[0].r>.9999);assert.equal(pairs[0].n,31);
 assert.deepEqual(candidateCorrelations(data,['600001','600002'],'2026-09-08'),[]);
});

test('cleared and risk-blocked watches reject delayed quotes after a serialized restart',()=>{
 let watch={...validateWatch({name:'回撤',scope:'stock',target:'600001',metric:'price',value:10,op:'>=',unit:'元',band:0,seconds:0,end:at+86400000,rearm:true},at),states:{},log:[],sequence:0};
 const send=(time,quoted,overrides)=>applyWatch(watch,[quote('600001',at+quoted,overrides)],{now:at+time,focus:new Set(),candidates:new Set(),duplicates:new Set(),full:false});
 send(100,100,{});send(500,500,{price:9});watch=JSON.parse(JSON.stringify(watch));
 send(600,200,{});assert.deepEqual(watch.log.map(x=>x.kind),['entered','cleared']);
 send(800,800,{});send(1000,1000,{sourceConflict:true});
 send(1200,900,{});assert.equal(watch.log.at(-1).kind,'blocked');
 send(1400,1400,{});assert.equal(watch.log.at(-1).kind,'entered');
});

test('replay cutoff selects the last visible quote while discovery price and latency stay frozen',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'study-cutoff-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let now=at;
 const opts={root:path.join(dir,'journal'),file:path.join(dir,'index.json'),clock:()=>now,canWrite:()=>true};
 const radar=createOpportunityRadar(opts),study=createOpportunityStudy(opts);
 function observe(price,pct,id){
  const q=quote('600001',now-100,{receivedAt:now-50,price,pct,canTrade:true});
  radar.observe({signals:[{...q,ts:now,type:'趋势票',publicMarketDiscovery:true,signalId:id.repeat(64),evidenceArchiveStatus:'archived'}],quotes:[q]});
 }
 observe(10,0,'a');now+=1000;observe(11,10,'b');
 const before=study.research({day,until:at}),after=study.research({day,until:now});
 assert.equal(before.rows[0].liveQuote.price,10);
 assert.deepEqual(after.rows[0].discoveryQuote,before.rows[0].discoveryQuote);
 assert.equal(after.rows[0].liveQuote.price,11);assert.equal(after.rows[0].liveQuote.pct,10);
 assert.equal(after.quality.meanIdentificationMs,50);
});
test('many later original records do not displace an earlier replay cutoff',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'long-journal-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const opts={root:path.join(root,'journal'),file:path.join(root,'study','index.json'),clock:()=>now,canWrite:()=>true};
 let now=at;const radar=createOpportunityRadar(opts),study=createOpportunityStudy(opts);
 const publish=i=>{
  now=at+i;const q=quote('600001',now,{quoteMode:'public-live-unverified',canTrade:true});
  radar.observe({now,quotes:[q],signals:[{...q,ts:now,type:'原趋势',publicMarketDiscovery:true,
   evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},signalId:i.toString(16).padStart(64,'0'),logic:'原条件',invalidWhen:'撤回'}]});
 };
 publish(1);const first=study.research({day,until:now});
 for(let i=2;i<=205;i++)publish(i);
 assert.deepEqual(study.research({day,until:at+1}),first);
 assert.equal(new Set(study.research({day,until:now}).rows[0].events.map(e=>e.evidence.signalId)).size,205);
});
