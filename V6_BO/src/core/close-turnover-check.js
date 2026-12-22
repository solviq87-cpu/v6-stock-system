'use strict';
const {sameTencentCloseAmount}=require('./public-market');
// Sina hs_a has a time of day, not a vendor date. It is only a cross-check
// of a dated Tencent close AND a dated THS bar, never a historical quote.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {readBoundedJson}=require('./bounded-evidence-json');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {readResearchCalendar}=require('./research-calendar-source');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const url=p=>'https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page='+p+'&num=100&sort=symbol&asc=1&node=hs_a';
const conflict=(a,b)=>Math.abs(a-b)>0.011+Number.EPSILON*Math.max(1,a,b);
function closingWindow(day,now){
 const calendar=readResearchCalendar({symbol:'600000',asOf:now});
 if(calendar.status!=='available')return null;
 const dates=calendar.tradeDates,i=dates.indexOf(day);
 if(i<0||!dates[i+1])return null;
 return [Date.parse(day+'T15:10:00+08:00'),Date.parse(dates[i+1]+'T09:15:00+08:00')];
}
function pageRows(record,page,codes,window,now){
 if(!window||!Number.isSafeInteger(record?.retrievedAt)||record.retrievedAt>now||
    record.retrievedAt<window[0]||record.retrievedAt>=window[1]||record.url!==url(page)||
    typeof record.data!=='string'||record.data.length>700000||
    Object.keys(record).sort().join()!=='data,retrievedAt,sha256,url')throw Error('名册回执不可核验');
 const raw=Buffer.from(record.data,'base64');
 if(raw.toString('base64')!==record.data||hash(raw)!==record.sha256)throw Error('名册原响应已变化');
 const rows=JSON.parse(raw);
 if(!Array.isArray(rows)||!codes.length||rows.length!==codes.length||
   !rows.every((r,i)=>r?.code===codes[i]&&r.symbol===(/^[03]/.test(r.code)?'sz':/^6/.test(r.code)?'sh':'bj')+r.code))
  throw Error('新浪名册分页面与收盘名册无法逐项对应');
 return rows;
}
function reconcile(q,k,r,receipt,page){
 const b=k?.rows?.at(-1),rate=r?.turnoverratio;
 if(!r||marketEvidenceAdverse(r)||!b||k.src!=='ths'||k.code!==q.code||q.code!==r.code||r.name!==q.name||
    b.date!==q.tradeDate||q.quoteSource!=='tencent'||q.turnoverConflict||q.floatCapConflict||q.amountConflict||
    ![q.turnover,b.turnover].every(v=>Number.isFinite(v)&&v>=0&&v<=100)||!conflict(q.turnover,b.turnover)||
    !/^1[56]:[0-5]\d:[0-5]\d$/.test(r.ticktime)||Date.parse(b.date+'T'+r.ticktime+'+08:00')>receipt.retrievedAt||
    !['open','high','low'].every(key=>Number(r[key])===b[key]&&q[key]===b[key])||
    Number(r.trade)!==b.close||q.price!==b.close||Number(r.settlement)!==q.preClose||
    !Number.isSafeInteger(r.volume)||r.volume<=0||r.volume!==b.reportedVolumeShares||
    k.amountMethod!=='reported'||k.amountUnit!=='CNY'||q.amountUnit!=='CNY'||q.amountMethod!=='reported'||
    !Number.isFinite(r.amount)||r.amount<=0||!Number.isFinite(b.amount)||b.amount<=0||
    !sameTencentCloseAmount(q.code,q.amount,r.amount)||!sameTencentCloseAmount(q.code,q.amount,b.amount)||
    Math.abs(r.amount-b.amount)>Math.max(1,b.amount*1e-7)||
    !Number.isFinite(r.nmc)||r.nmc<=0||!Number.isFinite(rate)||rate<=0||rate>100||
    Math.abs(r.volume*q.price/(r.nmc*100)-rate)>0.00000501)return null;
 // Compare independently to each source at its reported precision. Never
 // average ratios or synthesize a historical denominator from today's float.
 const tx=Math.round(rate*100)===Math.round(q.turnover*100);
 // THS prints three decimals and may truncate. Require a difference
 // strictly below one THS reporting step, not a two-decimal match.
 const ths=Math.abs(rate-b.turnover)<0.001-Number.EPSILON*Math.max(1,rate);
 if(tx===ths)return null;
 return {code:q.code,tradeDate:q.tradeDate,source:'sina-hs_a',page,rawHash:receipt.sha256,
   receivedAt:receipt.retrievedAt,volumeShares:r.volume,amountYuan:r.amount,floatCapYuan:r.nmc*10000,
   quoteTurnover:q.turnover,historyTurnover:b.turnover,sinaTurnover:rate,
   selectedSource:tx?'tencent':'ths',turnover:tx?q.turnover:b.turnover};
}
function resolver(dirs,day,now,codes){
 const pages=new Map(),positions=new Map(codes.map((c,i)=>[c,i]));
 let window;
 return (q,k)=>{
  const i=positions.get(q.code);
  if(i==null||q.tradeDate!==day)return null;
  const page=Math.floor(i/100)+1;
  if(!pages.has(page)){
   pages.set(page,null);
   for(const dir of dirs)try{
    const receipt=readBoundedJson(path.join(dir,'sina-'+day+'-'+page+'.json'),{maxBytes:720000,localOnly:true,rejectPublic:true,requireMode600:true});
    window??=closingWindow(day,now);
    pages.set(page,{receipt,rows:pageRows(receipt,page,codes.slice((page-1)*100,page*100),window,now)});
    break;
   }catch(e){if(e.code!=='ENOENT')break;}
  }
  const saved=pages.get(page);
  return saved?reconcile(q,k,saved.rows[i%100],saved.receipt,page):null;
 };
}
async function collect(dir,day,codes,symbols){
 const now=Date.now(),window=closingWindow(day,now);
 if(!window||now<window[0]||now>=window[1]||!path.isAbsolute(dir)||fs.realpathSync(dir)!==path.resolve(dir)||
   dir.split(path.sep).some(s=>/^(public|www|htdocs)$/i.test(s))||!fs.lstatSync(dir).isDirectory()||
   fs.statSync(dir).mode&0o077)throw Error('须在收盘至下一场集合竞价之间写入私有目录');
 const pages=new Set(symbols.map(c=>Math.floor(codes.indexOf(c)/100)+1));
 if(pages.has(0))throw Error('证券不在收盘名册内');
 for(const p of pages){
  const file=path.join(dir,'sina-'+day+'-'+p+'.json'),slice=codes.slice((p-1)*100,p*100);
  if(fs.existsSync(file)){
   pageRows(readBoundedJson(file,{maxBytes:720000,localOnly:true,rejectPublic:true,requireMode600:true}),p,slice,window,now);
   continue;
  }
  const {raw,status}=await require('./research-curl-bytes').requestResearchBytes(url(p),{maxBytes:512*1024,timeoutMs:7000});
  if(status!==200)throw Error('名册页不可用');
  const receipt={url:url(p),retrievedAt:Date.now(),sha256:hash(raw),data:raw.toString('base64')};
  pageRows(receipt,p,slice,window,Date.now());
  const tmp=file+'.'+crypto.randomUUID()+'.tmp';
  try{fs.writeFileSync(tmp,JSON.stringify(receipt),{mode:0o600,flag:'wx',flush:true});fs.linkSync(tmp,file);}
  finally{fs.rmSync(tmp,{force:true});}
 }
 return {day,pages:pages.size,requested:symbols.length};
}
module.exports={resolver,collect,conflict};
