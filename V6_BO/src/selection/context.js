'use strict';
// Display-only projection of a single validated generation. No network,
// independent ranks, registration, recommendations or delivery authority.
const fs=require('node:fs'),path=require('node:path');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay,iso}=require('../core/settled-calendar');
const {auctionReviewProjection,auctionFollowups}=require('../core/auction-review-read');
const {publishedBreadthCount}=require('../core/market-breadth');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {historicalInput}=require('../server/personal-risk');
const {security}=require('../server/personal-daily-store');
const usable=r=>r&&!historicalInput(r)&&!marketEvidenceAdverse(r);
const clock=t=>new Date(t+28800000).toISOString().slice(11,19);
const pct=n=>(n>0?'+':'')+Number(n.toFixed(2))+'%';
function identified(S,row){
 const name=S.roster?S.roster.names?.get(row.code):security(row.code)?.name;
 return !!name&&row.name===name;
}

// An indicative auction price alone never proves a matched opening price.
// Use only the original producer's private day file, never a request path.
function printDirectory({auctionObservationRoot:root,day}){
 if(typeof root!=='string'||!path.isAbsolute(root))return null;
 const dir=path.join(root,'data','auction-observations');
 try{
  const file=path.join(dir,day+'.json');
  const st=fs.lstatSync(file);
  if(st.isFile()&&st.nlink===1&&(st.mode&0o777)===0o600&&st.uid===process.getuid()&&
    fs.realpathSync(file)===file)return dir;
 }catch{ /* Independent opening receipts remain usable. */ }
 return null;
}
function opening(S,now){
 if(!Array.isArray(S.auctionLog)||!S.auctionLog.length)return [];
 const byCode=new Map();
 for(const row of S.auctionLog){
  if(!row||iso(row.date)!==S.day)continue;
  byCode.set(row.code,byCode.has(row.code)?null:row);
 }
 const records=[],scopes={opening:0,indicative:0};
 let minutes=0;
 for(const row of byCode.values()){
  if(!usable(row)||!usable(row.auctionSignalEvidence)||!identified(S,row))continue;
  const {reviewScope,minuteArchive}=auctionReviewProjection(row,now);
  if(reviewScope==='unknown')continue;
  scopes[reviewScope]++;
  if(minuteArchive.status==='archived')minutes++;
  records.push(row);
 }
 if(!records.length)return [];
 const details=[];
 if(scopes.indicative)details.push('撮合前指示价 '+scopes.indicative+' 条');
 if(scopes.opening)details.push('开盘价 '+scopes.opening+' 条');
 if(minutes)details.push('其中 '+minutes+' 条有分钟记录');
 const lines=[S.day+' 竞价留档中，'+details.join('，')+'。'];
 // Pass the original stock publication, including duplicate or conflicting
 // rows. Filtering the input first could make an ambiguous pair look unique.
 const later=auctionFollowups(records,S,now,scopes.indicative?printDirectory(S):null);
 const quotes=new Map((S.stocks??[]).map(q=>[q.code,q]));
 const accepted=later.filter(q=>q.status==='historical-observation'&&q.day===S.day&&
   quotes.get(q.code)?.name===byCode.get(q.code).name);
 if(accepted.length){
  lines.push('同日开盘后可比 '+accepted.length+' 条，按首次记录时间展示。');
  accepted.sort((a,b)=>byCode.get(a.code).auctionSignalEvidence.recordedAt-
    byCode.get(b.code).auctionSignalEvidence.recordedAt||a.code.localeCompare(b.code));
  for(const item of accepted.slice(0,3)){
   lines.push(item.code+' '+byCode.get(item.code).name+' · 开盘 '+item.open+' 元，'+
    clock(item.quoteAt)+' 较开盘 '+pct(item.fromOpenPct)+'。');
  }
 }else lines.push(scopes.opening?'同日开盘后可比报价待核实。':'撮合前指示价不能代替开盘成交价。');
 return lines;
}

function breadth(S,now){
 const b=S.breadth,q=b?.breadthQuality;
 if(!usable(b)||!usable(q)||b.day!==S.day||!Number.isSafeInteger(b.n)||b.n<1||
   !Number.isSafeInteger(S.stocksAt)||q.decisionEligible!==true||q.status!=='observed-unverified'||!Number.isSafeInteger(b.at)||b.at<=0||
   b.at>S.stocksAt||S.stocksAt>now||aShareCalendarDate(b.at)!==S.day||
   q.scope!=='roster-bound-A-share-publication'||q.snapshotVersion!==S.stocksVersion||
   q.stockSnapshotAt!==S.stocksAt||!Number.isFinite(b.avg)||
   publishedBreadthCount({upN:b.up,downN:b.down,flatN:q.byDirection?.flat,
    snapAt:b.at,breadthQuality:q},S.stocksAt,S.stocksVersion)!==b.n)return [];
 return [S.day+' '+clock(b.at)+' 起的 '+b.n+' 只样本，上涨 '+b.up+' 只，下跌 '+b.down+
   ' 只，平盘 '+q.byDirection.flat+' 只，平均涨跌 '+pct(b.avg)+'。'];
}
function ladder(S,limits,now){
 const r=limits?.receipt,m=S.mainline;
 if(limits?.status!=='complete'||!usable(r)||r.sourceDayProbed!==true||r.tradeDate!==S.day||
   !Number.isSafeInteger(r.selected)||r.selected<=0||r.receivedAt>now||!Number.isSafeInteger(r.receivedAt)||aShareCalendarDate(r.receivedAt)!==S.day||
   iso(S.ztDay)!==S.day||S.ztGroupingSource!==S.ztPoolSourceStatus||!usable(S.ztGroupingSource)||
   r.receivedAt!==S.ztGroupingSource.receivedAt||iso(m?.sourceDay)!==S.day||
   !Array.isArray(limits.items)||!limits.items.length)return [];
 const pool=new Map();
 for(const row of limits.items){
  if(!usable(row)||!identified(S,row)||pool.has(row.code)||iso(row.tradeDate)!==S.day||
     !Number.isSafeInteger(row.receivedAt)||row.receivedAt>now)return [];
  pool.set(row.code,row);
 }
 const lines=[S.day+' '+clock(r.receivedAt)+' 涨停池收到 '+r.selected+' 只原始成分。'];
 if(m.incompleteGroups?.length)return [...lines,'连续板位不全，主线梯队待核实。'];
 // Preserve the original group's order and roles, including unresolved ties.
 for(const group of m.items.slice(0,3)){
  const members=group.stocks.map(s=>pool.get(s.code));
  if(!members.length||new Set(group.stocks.map(s=>s.code)).size!==members.length||
    members.length!==group.count||members.some((x,i)=>!x||x.sector!==group.sector||
    x.name!==group.stocks[i].name||x.level!==group.stocks[i].lb||!Number.isSafeInteger(x.level)||x.level<1))continue;
  const role=[];
  for(const [key,label] of [['leader','龙头'],['deputy','龙二'],['mid','中军']]){
   const found=members.filter(x=>x.role===key);
   if(found.length===1)role.push(label+' '+found[0].name+' '+found[0].level+' 板');
   else if(key==='leader')role.push('龙头待核实');
  }
  lines.push(group.sector+' · 涨停 '+group.count+' 只，'+role.join('，')+'。');
 }
 return lines;
}
function context(S,results,now){
 const out={auction:[],market:[]};
 if(!usable(S)||!Number.isSafeInteger(now)||now<=0||now>8e15||S.day!==aShareCalendarDate(now)||!tradeDay(S.day))return out;
 try{out.auction=opening(S,now);}catch{ /* A bad log cannot suppress an independent sector summary. */ }
 try{out.market=breadth(S,now);}catch{ /* A missing denominator cannot become a zero. */ }
 try{out.market.push(...ladder(S,results?.limits,now));}catch{ /* Keep other verified summaries. */ }
 return out;
}
module.exports={context};
