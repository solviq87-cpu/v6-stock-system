import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';
const time=n=>Number.isSafeInteger(n)&&n>0&&n<8e15;
const stamp=n=>new Date(n+28800000).toISOString().slice(0,19).replace('T',' ');
const exact=(x,keys)=>x&&Object.keys(x).sort().join(',')===keys.split(' ').sort().join(',');
// The primary news decision is independent of issuer PDF coverage. Preserve
// vetoes and distinguish absent supplementary sources from transport errors.
export function newsRiskReceipt(raw,code,now=Date.now()){
 const scope='direct-security-and-explicit-sector';
 if(raw?.ok!==true||raw.code!==code||!/^\d{6}$/.test(code)||raw.schemaVersion!==1||raw.verified!==false||
    raw.scope!==scope||!time(raw.checkedAt)||raw.checkedAt>now||raw.coverageStatus!=='available'||
    raw.coverageRequired!==true||!Array.isArray(raw.matches)||simulatedMarker(raw))return null;
 const {issuerDisclosureReview:pdf,sectorAssociation:sector,status,verified,coverage,...rest}=raw;
 if(!coverage)return null;
 const {verified:coverageVerified,...coverageData}=coverage;
 // Both native "verified" flags denote independent certification, not
 // authentication. Retain both negative assertions in the checked view.
 const checked={...rest,independentlyCertified:verified,coverage:{...coverageData,independentlyCertified:coverageVerified}};
 const veto=raw.matches.length>0;
 if(payloadRejection(checked)||status!==(veto?'blocked':'available')||raw.canRecommend!==!veto||
    raw.reason!==(veto?'CURRENT_NEGATIVE_NEWS':'NO_CURRENT_NEGATIVE_NEWS'))return null;
 const c=raw.coverage;
 if(c?.source!=='eastmoney-fast-news'||c.schemaVersion!==1||c.status!=='available'||c.columnsComplete!==true||
    c.verified!==false||c.decisionScope!==scope||c.sourceCoverage!=='two-configured-news-columns-only'||
    !time(c.checkedAt)||c.checkedAt!==raw.snapshotCheckedAt||c.checkedAt>raw.checkedAt||
    c.validUntil!==c.checkedAt+300000||c.validUntil<now)return null;
 if(!exact(sector,'status values basis')||!Array.isArray(sector.values)||!Array.isArray(sector.basis)||
    sector.values.length!==sector.basis.length||sector.status!==(sector.values.length?'available-unverified':'unknown')||
    payloadRejection(sector.basis)||sector.basis.some((b,i)=>b?.evaluatedAt!==raw.checkedAt||b.value!==sector.values[i]))return null;
 if(!exact(pdf,'status documentCount documents limited complete riskConfirmed canTrade canNotify scope')||
    pdf.scope!=='direct-security-current-original-disclosure-three-calendar-days'||pdf.canTrade!==false||pdf.canNotify!==false||
    pdf.riskConfirmed!==false||pdf.complete!==false||pdf.limited!==false||pdf.documentCount!==0||
    !Array.isArray(pdf.documents)||pdf.documents.length||!['not-observed','unavailable'].includes(pdf.status))return null;
 const seen=new Set();
 for(const m of raw.matches){
  if(m?.source!==c.source||typeof m.eventId!=='string'||!m.eventId||seen.has(m.eventId)||
    !/^[a-f0-9]{64}$/.test(m.eventHash)||![m.publishedAt,m.receivedAt,m.knownAt].every(time)||
    m.publishedAt>m.receivedAt||m.receivedAt>m.knownAt||m.knownAt>raw.checkedAt||
    !['direct-security','explicit-sector'].includes(m.association)||!Array.isArray(m.sectors)||
    (m.association==='explicit-sector'&&!m.sectors.length)||m.sectors.some(x=>!sector.values.includes(x)))return null;
  seen.add(m.eventId);
 }
 return {...checked,newsVeto:veto,issuerCoverage:pdf.status,sectorCount:sector.values.length};
}

export function newsRiskFacts(raw,code){
 const r=newsRiskReceipt(raw,code);
 if(!r)return [];
 const rows=r.matches.slice().sort((a,b)=>b.knownAt-a.knownAt);
 return [code+' · 东方财富两栏快讯（未经独立认证） · '+stamp(r.snapshotCheckedAt)+' 北京时间',
  r.newsVeto?'利空命中 '+rows.length+' 条，暂停推荐':'两栏中未匹配到当前利空，不能据此判定安全',
  (r.sectorCount?'板块归属未独立核实':'板块归属未知')+' · '+(r.issuerCoverage==='not-observed'?'未观察到公告原件':'公告覆盖不可用'),
  ...rows.map(m=>(m.association==='direct-security'?'个股':'板块 '+m.sectors.join('、'))+' · 发布 '+stamp(m.publishedAt)+
   ' · 本地可知 '+stamp(m.knownAt)+' · 凭证 '+m.eventHash.slice(0,12))];
}

// One refresh loop per authenticated client and security. Only the server may
// renew supplier evidence. Other subscribers share reads and expiry together.
const issuerGroups=new WeakMap();
function issuerLink(x,code){
 if(x.code!==code||x.bodyVerified!==false||x.publishedAt!==null||x.publicationPrecision!=='date-only'||
   typeof x.title!=='string'||!x.title.trim()||!/^\d{4}-\d\d-\d\d$/.test(x.publicationDate)||
   new Date(x.publicationDate+'T00:00:00Z').toJSON()?.slice(0,10)!==x.publicationDate||x.publicationDate>stamp(x.queriedAt).slice(0,10)||!/^[0-9a-f]{64}$/.test(x.rawHash))return false;
 const pdf=/^https:\/\/www\.sse\.com\.cn\/disclosure\/listedinfo\/announcement\/c\/new\/(\d{4}-\d\d-\d\d)\/(\d{6})_(\d{8})_[A-Za-z0-9]+\.pdf$/.exec(x.url);
 if(pdf)return x.source==='上海证券交易所'&&pdf[1]===x.publicationDate&&pdf[2]===code&&pdf[3]===pdf[1].replaceAll('-','');
 return x.source==='新浪财经公告目录'&&/^https:\/\/money\.finance\.sina\.com\.cn\/corp\/view\/vCB_AllBulletinDetail\.php\?stockid=(\d{6})&id=\d+$/.exec(x.url)?.[1]===code;
}
function usableDirectory(x,code,now){
 const c=x?.comparison;
 if(!x||x.phase!=='ready'||x.code!==code||x.canTrade!==false||x.canNotify!==false||x.canTrain!==false||
    x.researchOnly!==true||!time(x.queriedAt)||!time(x.generatedAt)||x.queriedAt>x.generatedAt||x.generatedAt>now||
    !time(x.expiresAt)||x.expiresAt<=now||x.expiresAt-x.queriedAt>600000||
    !/^[a-f0-9]{64}$/.test(x.version)||!Array.isArray(x.items)||x.items.length>15||
    !Array.isArray(x.links)||x.links.length!==x.items.length||x.links.some((v,i)=>v?.index!==i)||
    !x.items.every(row=>row?.queriedAt===x.queriedAt&&row.source===x.source&&issuerLink(row,code))||
    new Set(x.items.map(row=>row.url)).size!==x.items.length)return false;
 if(!c)return c===null&&x.snapshotId===null;
 return c.snapshotId===x.snapshotId&&/^[a-f0-9]{24}$/.test(x.snapshotId)&&
   /^[a-f0-9]{64}$/.test(c.quoteRecordId)&&time(c.quoteAt)&&time(c.knownAt)&&
   stamp(c.quoteAt).slice(0,10)===c.day&&c.quoteAt<=c.knownAt&&c.knownAt<=x.generatedAt&&
   c.priceBasis==='unadjusted'&&Number.isFinite(c.price)&&c.price>0;
}
// The F10 receipt describes the latest revision observed now, independent
// of whether a historical close snapshot was paired with the directory.
export function issuerFinancialLines(x){
 const f=x?.financial,v=f?.values;
 const day=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&new Date(d+'T00:00:00Z').toJSON()?.slice(0,10)===d;
 if(!v||f.code!==x.code||f.source!=='eastmoney-financials'||f.verifiedExternal!==false||
    !/^[a-f0-9]{64}$/.test(f.sha256)||!time(f.receivedAt)||!time(x.generatedAt)||!time(x.queriedAt)||
    f.receivedAt<x.queriedAt||f.receivedAt>x.generatedAt||!day(f.reportDate)||!day(f.publicationDate)||
    !day(f.updatedDate)||!/(03-31|06-30|09-30|12-31)$/.test(f.reportDate)||f.reportDate>f.publicationDate||
    f.publicationDate>f.updatedDate||f.updatedDate>stamp(f.receivedAt).slice(0,10)||
    !Object.values(v).every(Number.isFinite)||simulatedMarker(f))return [];
 const facts=[],changes=[];
 for(const [key,name,unit,precision] of [['roePct','加权净资产收益率','%',2],['debtAssetsPct','资产负债率','%',2],
  ['grossMarginPct','毛利率','%',2],['operatingCashPerShare','每股经营现金流',' 元',4]]){
  const n=v[key],prior=v[key+'PriorYear'];
  if(!Number.isFinite(n))continue;
  facts.push(name+' '+n.toFixed(precision)+unit);
  if(Number.isFinite(prior)&&Number.isFinite(n-prior))
   changes.push(name+'较上年同期变化 '+(n-prior).toFixed(precision)+(unit==='%'?' 个百分点':unit));
 }
 const {parentNetProfitCny:a,adjustedParentNetProfitCny:b,excludedProfitCny:c}=v;
 if([a,b,c].some(n=>n!==undefined)){
  if(![a,b,c].every(n=>Number.isSafeInteger(Math.round(n*100))&&Math.round(n*100)/100===n)||
     Math.round(a*100)-Math.round(b*100)!==Math.round(c*100))return [];
  const yi=n=>(n/1e8).toFixed(3)+' 亿元';
  facts.push('归母净利润 '+yi(a),'扣非归母净利润 '+yi(b));
  changes.push('归母与扣非差额 '+yi(c));
 }
 if(!facts.length)return [];
 return ['东方财富 F10 · '+f.reportDate+' 累计报告期，披露于 '+f.publicationDate+'，修订日期 '+f.updatedDate+
  '，取得于 '+stamp(f.receivedAt)+' 北京时间。未核验财报原件，不回填历史判断。',
  '披露数据 · '+facts.join('，')+'。',...(changes.length?['系统计算 · '+changes.join('，')+'。']:[])];
}
function paintIssuer(el,x,binding){
 if(el.dataset.issuerVersion===x.version)return;
 const c=x.comparison;
 const aligned=!c||((!binding.day||binding.day===c.day)&&(!binding.snapshot||binding.snapshot===x.snapshotId)&&
   (!binding.quoteId||binding.quoteId===c.quoteRecordId));
 const details=document.createElement('details'),summary=document.createElement('summary');
 details.open=el.querySelector('details')?.open===true;
 summary.textContent=x.code+' · '+x.source+' · '+x.items.length+' 条公告目录记录，查询于 '+stamp(x.queriedAt)+' 北京时间。';
 details.append(summary,'近90天首屏，仅作当前线索。披露时间精确到日，正文和影响未核实，不回填历史信号。未见记录不代表无风险。');
 const analysis=document.createElement('p');
 analysis.textContent=aligned?x.conclusion:'当前目录与所选收盘批次未对齐，不关联历史判断。';
 details.append(analysis);
 for(const line of issuerFinancialLines(x)){
  const p=document.createElement('p');
  p.dataset.issuerFinancial=x.financial.sha256;
  p.textContent=line;
  details.append(p);
 }
 const t=x.supplement;
 if(t&&t.code===x.code&&t.edition===x.items[0]?.url&&t.publicationDate===x.items[0]?.publicationDate&&
    time(t.receivedAt)&&t.receivedAt>=x.queriedAt&&t.receivedAt<=x.generatedAt&&
    /^[0-9a-f]{64}$/.test(t.sha256)&&typeof t.excerpt==='string'&&t.excerpt.length>=25&&t.excerpt.length<=200&&
    !/[<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(t.excerpt)&&
    /^https:\/\/money\.finance\.sina\.com\.cn\/corp\/view\/vCB_AllBulletinDetail\.php\?stockid=(\d{6})&id=\d{1,20}$/.exec(t.url)?.[1]===x.code){
  const source=document.createElement('a'),p=document.createElement('p');
  source.href=t.url;source.target='_blank';source.rel='noopener noreferrer';
  source.textContent=t.publicationDate+' · 新浪财经转载段落';
  p.dataset.issuerExcerpt=t.sha256;
  p.append(source,' · 取得于 '+stamp(t.receivedAt)+' 北京时间。转载与目录标题、日期一致，尚未核对原件。','“'+t.excerpt+'”');
  details.append(p);
 }
 for(const [i,item] of x.items.entries()){
  const a=document.createElement('a'),p=document.createElement('p');
  a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=item.publicationDate+' · '+item.title;
  p.append(a,' · '+x.links[i].label,aligned?' · '+x.links[i].timeBasis:'');details.append(p);
 }
 el.replaceChildren(details);
 el.dataset.issuerVersion=x.version;
}
function issuerGroup(api,code,groups){
 const views=new Map(),delays=[500,1000,2000,4000,8000,12000];
 let timer,expiry,busy=false,attempt=0,current=null;
 function active(){
  for(const el of views.keys())if(!el.isConnected||el.dataset.issuer!==code)views.delete(el);
  if(views.size)return true;
  clearTimeout(timer);clearTimeout(expiry);
  document.removeEventListener('visibilitychange',visible);
  if(groups.get(code)===group)groups.delete(code);
  return false;
 }
 function clear(message){
  current=null;clearTimeout(expiry);
  for(const el of views.keys()){
   delete el.dataset.issuerVersion;
   el.replaceChildren(message);
  }
 }
 function schedule(delay){
  clearTimeout(timer);timer=setTimeout(update,delay);
 }
 function visible(){
  if(document.hidden||!active())return;
  if(current?.expiresAt<=Date.now())clear('公告已过期，正在核对。');
  if(!busy)schedule(0);
 }
 async function update(){
  if(busy||!active()||document.hidden)return;
  busy=true;
  try{
   const r=await api('/api/analyze?view=issuer&code='+code),x=r?.issuer;
   if(!active())return;
   if(r?.ok!==true||r.code!==code||x?.code!==code)throw Error();
   if(x.phase==='disabled'){clear('本实例未开启外部公告读取。');return;}
   if(['queued','running'].includes(x.phase)&&attempt<delays.length){
    if(current)clear('原研究版本已失效，正在核对新资料。');
    schedule(delays[attempt++]);return;
   }
   if(!usableDirectory(x,code,Date.now()))throw Error();
   attempt=0;current=x;
   for(const [el,binding] of views)paintIssuer(el,x,binding);
   clearTimeout(expiry);
   expiry=setTimeout(()=>{
    if(!active())return;
    clear('原目录已过期，正在重新核对。');
    if(!busy)schedule(0);
   },x.expiresAt-Date.now());
   // Recheck local event revisions without forcing a supplier refresh.
   if(x.expiresAt-Date.now()>60000)schedule(60000);
  }catch{
   if(active()){
    clear('外部公告暂不可用，消息催化和公告风险未判定。');
    attempt=0;
    if(!document.hidden)schedule(60000);
   }
  }finally{busy=false;}
 }
 const group={add(el,binding){
  // Do not replay stale contents when every previous card has been replaced.
  if(current&&![...views.keys()].some(v=>v.isConnected)){
   clearTimeout(expiry);current=null;
  }
  views.set(el,binding);
  if(current&&current.expiresAt>Date.now())paintIssuer(el,current,binding);
  else if(!busy)schedule(0);
 }};
 document.addEventListener('visibilitychange',visible);
 return group;
}
export function issuerNote(api,code,binding={}){
 const el=document.createElement('div');
 el.dataset.issuer=code;
 el.textContent='正在核对近期公告目录，内部分析独立有效。';
 if(!/^(?:60|68|00|30)\d{4}$/.test(code)){
  el.textContent='该证券的公开目录暂不可用。';return el;
 }
 let groups=issuerGroups.get(api);
 if(!groups)issuerGroups.set(api,groups=new Map());
 if(!groups.has(code))groups.set(code,issuerGroup(api,code,groups));
 groups.get(code).add(el,binding);
 return el;
}
export function stockResearchLines(data,code){
 const r=data?.stockResearch;
 if(!r||data.code!==code||r.code!==code||r.day!==data.asOf||r.day!==data.historyThrough||
   r.researchOnly!==true||r.canTrade!==false||r.canNotify!==false||!time(r.generatedAt)||r.generatedAt>Date.now()||
   r.snapshotId!==(data.closeSnapshotId??null)||!Array.isArray(r.lines))return [];
 return r.lines.map(x=>x.kind+' · '+x.text);
}

// A closed daily bar may support a dated study without certifying a quote.
// Project only the research text. Never return price, account, hit or order fields.
export function historicalStudy(data,code,now=Date.now()){
 if(!/^\d{6}$/.test(code)||data?.ok!==true||data.code!==code||data.currentQuote!==null||
    data.mode!=='historical-bars'||data.quoteStatus!=='unavailable'||data.quoteAt!==null||
    data.priceSource!=='daily-bar'||data.priceBasis!=='qfq'||data.historyPriceBasis!=='qfq'||
    data.priceAsOf!==data.asOf||data.closeSnapshotId!=null||
    data.canTrade!==false||data.canNotify!==false||data.verifiedLive!==false)return null;
 const {mode,quoteStatus,fourteenReview:f,...rest}=data;
 if(!exact(f,'status reason retrospective canTrain canNotify canTrade')||f.status!=='unavailable'||
    f.retrospective!==true||f.canTrade!==false||f.canNotify!==false||f.canTrain!==false||
    typeof f.reason!=='string'||!f.reason.trim()||payloadRejection(rest)||simulatedMarker(rest))return null;
 const r=data.stockResearch,p=r?.position;
 if(!p||r.canTrain!==false||r.snapshotId!==null||p.day!==data.asOf||p.source!==data.historySource||
    !time(p.receivedAt)||p.receivedAt!==data.historyReceivedAt||p.receivedAt>r.generatedAt||r.generatedAt>now||
    !/^\d{4}-\d\d-\d\d$/.test(p.day)||new Date(p.day+'T00:00:00Z').toJSON()?.slice(0,10)!==p.day||
    !Number.isFinite(p.close)||p.close<=0||p.close!==data.price||
    !Array.isArray(r.lines)||!r.lines.length||!r.lines.every(x=>typeof x?.kind==='string'&&typeof x.text==='string'))return null;
 const observed=stamp(p.receivedAt);
 const provisional=data.dailyFinality==='after-close-time-gate-not-certified';
 if(p.day>observed.slice(0,10)||(p.day===observed.slice(0,10)&&observed.slice(11,16)<'15:10'))return null;
 if(provisional ? p.day!==stamp(r.generatedAt).slice(0,10) :
    data.dailyFinality!=='prior-market-date'||p.day>=stamp(r.generatedAt).slice(0,10))return null;
 const lines=stockResearchLines(data,code);
 return lines.length?{code,day:p.day,lines,provisional}:null;
}

// The short label is for human comparison only. Bind on full identities.
export function holdingNewsReceipt(row,report){
 const ref=row?.references;
 if(!row?.rootCauseId?.startsWith('news/holding/')||!ref||!report?.accountEpoch||
    report.accountEpoch!==ref.accountEpoch||row.canTrade!==false||row.canNotify!==false||
    !/^[a-f0-9]{64}$/.test(ref.eventHash)||typeof ref.eventHash!=='string'||
    !time(ref.recordedAt)||!time(ref.receivedAt)||!time(report.generatedAt)||
    ref.receivedAt>ref.recordedAt||ref.recordedAt!==row.sourceAt||ref.recordedAt>report.generatedAt||
    !Array.isArray(ref.holdingSymbols)||!ref.holdingSymbols.length||
    !ref.holdingSymbols.every(code=>typeof code==='string'&&/^\d{6}$/.test(code))||
    (report.selectedCode!=null&&!ref.holdingSymbols.includes(report.selectedCode)))return null;
 return '原文凭证 '+ref.eventHash.slice(0,12)+' · 归档可知 '+stamp(ref.recordedAt)+' · 仅供核对';
}
