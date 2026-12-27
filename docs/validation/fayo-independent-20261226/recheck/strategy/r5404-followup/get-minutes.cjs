'use strict';
// One bounded, serial research intake. Refuse unapproved source, invalid response, cooldown or earlier failed receipt.
// FAYO_PRIVATE/relay and the previous private metadata must already be available. No poll, notification or retry.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict'),crypto=require('node:crypto');
const O=__dirname,D=p.join(process.env.FAYO_PRIVATE,'relay'),R=p.resolve(process.argv[2]);
const req=require('node:module').createRequire(p.join(R,'V6_BO/server.js'));
const {requestResearchBytes}=req('./src/core/research-curl-bytes.js');
const get=f=>JSON.parse(fs.readFileSync(f)),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),H=f=>sha(fs.readFileSync(f));
const calendar=get(p.join(R,'V6_BO/config/research-calendar-2026.json')).sessions.filter(r=>r.open&&r.date>='2026-12-21'&&r.date<='2026-12-25').map(r=>r.date);
a.equal(calendar.length,5);
const prev=p.resolve(process.argv[3]),prior=get(prev+'.receipt'),u=new URL(prior.url);
a.equal(prior.status,200);a.equal(prior.sha256,H(prev));a.equal(prior.scale,5);
a.equal(u.hostname,'quotes.sina.cn');a.equal(u.protocol,'https:');a.equal(u.pathname,'/cn/api/openapi.php/CN_MarketDataService.getKLineData');a.equal(u.username+u.password,'');
const plan=get(p.join(O,'plan.json')),cohort=get(p.join(O,'observed.json')),file=p.join(O,'symbols.csv');
a.equal(cohort.plan,H(p.join(O,'plan.json')));a.equal(cohort.symbolsFile,H(file));
const f='fayo-1149-followup201.json',fn=p.join(R,'docs/validation',f);a.equal(H(fn),plan.source.followup201);
const old=get(p.join(O,'../r5404/minutes.json'));a.equal(H(p.join(R,'V6_BO/src/core/market-request-governor.js')),old.manifest.governor);
a.equal(H(p.join(R,'V6_BO/src/core/research-curl-bytes.js')),old.manifest.boundSource);
const lines=fs.readFileSync(file,'utf8').trim().split('\n').map(v=>v.split(','));
const col=lines[0].indexOf('strongOpening');a(col>0);a.equal(lines.length,44);
const selected=lines.slice(1).filter(r=>r[col]==='True').map(r=>r[0]);a.equal(selected.length,8)
const names=selected.filter(k=>!old.manifest.names.includes(k))
a.deepEqual(names,['000573','000888','002045','002583','600611','601515','603360']);
const info=p.join(D,'high-open-minutes.json');
const data={target:calendar[0],names,base:H(prev),priorMetadata:H(prev+'.receipt'),trigger:cohort.symbolsFile,archive:H(fn),boundSource:old.manifest.boundSource,governor:old.manifest.governor};
if(fs.existsSync(info))a.deepEqual(get(info),data);else fs.writeFileSync(info,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
(async()=>{
 let last=Math.max(...old.receipts.map(x=>Date.parse(x.receivedAt)));
 for(const c of names){
  a.match(c,/^(?:60|00)\d{4}$/);const symbol=(c.startsWith('6')?'sh':'sz')+c;
  const url=new URL(u.href);url.searchParams.set('symbol',symbol);url.searchParams.set('datalen',String(calendar.length*48));
  const raw=p.join(D,symbol+'-m5.raw'),rec=raw+'.json';
  if(fs.existsSync(rec)){
   const old=get(rec);a.equal(old.status,200);a.equal(old.valid,true);a.equal(old.url,url.href);a.equal(old.sha256,H(raw));last=old.receivedAt;continue;
  }
  a(!fs.existsSync(raw));const spacing=last+20000-Date.now();if(spacing>0)await new Promise(r=>setTimeout(r,spacing));
  const meta={symbol,url:url.href,requestAt:Date.now(),status:null,valid:false};
  try{
   const result=await requestResearchBytes(url.href);last=Date.now();a.equal(result.status,200);
   Object.assign(meta,{status:result.status,receivedAt:last,sha256:sha(result.raw),bytes:result.raw.length});
   fs.writeFileSync(raw,result.raw,{mode:0o600,flag:'wx'});
   const payload=JSON.parse(result.raw.toString('utf8')).result;a.equal(payload.status.code,0);
   const rows=payload.data;a(Array.isArray(rows)&&rows.length>0&&rows.length<=240);
   a(rows.every(r=>/^2026-\d\d-\d\d \d\d:\d\d:00$/.test(r.day)&&r.day.slice(0,10)<=calendar.at(-1)));
   Object.assign(meta,{valid:true,n:rows.length,first:rows[0].day,last:rows.at(-1).day});
   console.log(symbol,rows.length,meta.first,meta.last);
  }catch(err){Object.assign(meta,{failedAt:Date.now(),reason:err.code||err.name,http:err.status??err.response?.status??null});throw err}
  finally{fs.writeFileSync(rec,JSON.stringify(meta,null,2)+'\n',{flag:'wx',mode:0o600})}
 }
})().catch(e=>{console.error(e.code||e.name,e?.status??e?.response?.status??null);process.exitCode=1;});
