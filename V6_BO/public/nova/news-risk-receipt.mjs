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
