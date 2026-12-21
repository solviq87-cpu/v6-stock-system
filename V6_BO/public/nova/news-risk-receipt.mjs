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

// One in-flight read per security and authenticated page context. The server
// owns expiry and issuer revisions. Never use this supplement to clear a veto.
const pendingIssuer=new WeakMap();
async function issuerRead(api,code){
 let jobs=pendingIssuer.get(api);
 if(!jobs)pendingIssuer.set(api,jobs=new Map());
 if(jobs.has(code))return jobs.get(code);
 const work=(async()=>{
  for(const delay of [0,500,1000,2000,4000,8000,12000]){
   if(delay)await new Promise(done=>setTimeout(done,delay));
   const r=await api('/api/analyze?view=issuer&code='+code),x=r?.issuer;
   if(r?.ok!==true||r.code!==code||x?.code!==code)return null;
   if(!['queued','running'].includes(x.phase))return x;
  }
  return null;
 })().finally(()=>jobs.delete(code));
 jobs.set(code,work);
 return work;
}
function issuerLink(x,code){
 if(x.code!==code||x.bodyVerified!==false||x.publishedAt!==null||x.publicationPrecision!=='date-only'||
   typeof x.title!=='string'||!x.title.trim()||!/^\d{4}-\d\d-\d\d$/.test(x.publicationDate)||
   x.publicationDate>stamp(x.queriedAt).slice(0,10)||!/^[0-9a-f]{64}$/.test(x.rawHash))return false;
 const pdf=/^https:\/\/www\.sse\.com\.cn\/disclosure\/listedinfo\/announcement\/c\/new\/(\d{4}-\d\d-\d\d)\/(\d{6})_(\d{8})_[A-Za-z0-9]+\.pdf$/.exec(x.url);
 if(pdf)return x.source==='上海证券交易所'&&pdf[1]===x.publicationDate&&pdf[2]===code&&pdf[3]===pdf[1].replaceAll('-','');
 return x.source==='新浪财经公告目录'&&/^https:\/\/money\.finance\.sina\.com\.cn\/corp\/view\/vCB_AllBulletinDetail\.php\?stockid=(\d{6})&id=\d+$/.exec(x.url)?.[1]===code;
}
export function issuerNote(api,code){
 const el=document.createElement('div');
 el.dataset.issuer=code;
 el.textContent='正在核对近期公告目录，内部分析独立有效。';
 const update=async()=>{
  if(!el.isConnected)return;
  try{
   const x=await issuerRead(api,code);
   if(!el.isConnected)return;
   if(!x||x.phase!=='ready'||!time(x.queriedAt)||x.queriedAt>Date.now()||!time(x.expiresAt)||x.expiresAt<=Date.now()||
     x.expiresAt-x.queriedAt>600000||x.canTrade!==false||x.canNotify!==false||x.researchOnly!==true||
     !/^[a-f0-9]{64}$/.test(x.version)||!Array.isArray(x.items)||x.items.length>15||
     !x.items.every(row=>row.queriedAt===x.queriedAt&&row.source===x.source&&issuerLink(row,code)))throw Error();
   if(!Array.isArray(x.links)||x.links.length!==x.items.length||!time(x.generatedAt)||x.generatedAt>Date.now()||
     x.generatedAt<x.queriedAt||x.links.some((v,i)=>v.index!==i))throw Error();
   el.dataset.issuerVersion=x.version;
   const details=document.createElement('details'),summary=document.createElement('summary');
   summary.textContent=code+' · '+x.source+' · '+x.items.length+' 条公告目录记录，查询于 '+stamp(x.queriedAt)+' 北京时间。';
   details.append(summary,'近90天首屏，仅作当前线索。披露时间精确到日，正文和影响未核实，不回填历史信号。未见记录不代表无风险。');
   const analysis=document.createElement('p');
   analysis.textContent=x.conclusion;
   details.append(analysis);
   for(const [i,item] of x.items.entries()){
    const a=document.createElement('a'),p=document.createElement('p');
    a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=item.publicationDate+' · '+item.title;
    p.append(a,' · '+x.links[i].label+' · '+x.links[i].timeBasis);details.append(p);
   }
   el.replaceChildren(details);
   setTimeout(()=>{
    if(!el.isConnected)return;
    el.replaceChildren('原目录已过期，正在重新核对。');delete el.dataset.issuerVersion;
    update();
   },Math.max(0,x.expiresAt-Date.now()));
  }catch{el.textContent='外部公告暂不可用，消息催化和公告风险未判定。';}
 };
 setTimeout(update,0);
 return el;
}
export function stockResearchLines(data,code){
 const r=data?.stockResearch;
 if(!r||data.code!==code||r.code!==code||r.day!==data.asOf||r.day!==data.historyThrough||
   r.researchOnly!==true||r.canTrade!==false||r.canNotify!==false||!time(r.generatedAt)||r.generatedAt>Date.now()||
   r.snapshotId!==(data.closeSnapshotId??null)||!Array.isArray(r.lines))return [];
 return r.lines.map(x=>x.kind+' · '+x.text);
}
