import { stripSensitive, redactText } from './muse-wiring-sensitive.mjs';
// 第四批：17卡补契约（仅绑仓库 note 有字段名证据者，无证据如实留0）
// 证据源：muse-wiring-registry 卡片 note（源自 integration/cards.csv）
export const EVIDENCED_BINDINGS = Object.freeze({
  C04: ['code','date','signal','outcome'],
  C10: ['sim','paper.pool','paper.pre'],
  C19: ['symbol','asOf','offset','limit','retrievalCoverage'],
  C22: ['pending','empty','error','recordedAt'],
  C27: ['action'],
  C28: ['action'],
  C29: ['catalog'],
  C30: ['stale'],
  C31: ['codes','limit','skipped','verifiedLive'],
  C32: ['probeModel'],
  C39: ['preferences','deliveryReadiness','runtime','historyCoverage'],
});
export const NO_EVIDENCE_CARDS = Object.freeze(['C20','C21','C26','C34','C35','C36']);
export function batch4Coverage(){
  const bound=Object.keys(EVIDENCED_BINDINGS);
  return {previouslyZero:17, nowBound:bound.length, stillZero:NO_EVIDENCE_CARDS.length,
    boundCards:bound, stillZeroCards:[...NO_EVIDENCE_CARDS],
    fieldCount:Object.values(EVIDENCED_BINDINGS).flat().length,
    note:'仅绑定note有字段名证据者；无证据6卡如实留0待主工程补契约，不虚构'};
}
const get=(o,p)=>p.split('.').reduce((a,k)=>a==null?a:a[k],o);
const isPresent=v=>v!==undefined&&v!==null&&
  !(typeof v==='string'&&v.trim()==='')&&
  !(Array.isArray(v)&&v.length===0)&&
  !(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===0)&&
  !(typeof v==='number'&&!Number.isFinite(v));
export const isRejectedOk=p=>'ok' in p&&!(p.ok===true||p.ok===1||
  ['true','1','yes','ok'].includes(String(p.ok).trim().toLowerCase()));
export function validateBoundCard(cardId,payload){
 try{
  const fields=EVIDENCED_BINDINGS[cardId];
  if(!fields) return {cardId,status:'no-contract',note:'无字段证据，不判定'};
  if(!payload||typeof payload!=='object'||Array.isArray(payload))
    return {cardId,status:'missing',present:0,total:fields.length,
      fields:fields.map(f=>({field:f,status:'missing',value:null}))};
  if(payload.locked) return {cardId,status:'locked',
    error:redactText(payload.error||'locked')};
  if(isRejectedOk(payload)||payload.error) return {cardId,status:'rejected',
    error:redactText(payload.error||'rejected')};
  const rows=fields.map(f=>{const v=get(payload,f);const present=isPresent(v);
    return {field:f,status:present?'present':'missing',
      value:present?stripSensitive(v):null};});
  const present=rows.filter(r=>r.status==='present').length;
  if(payload.stale) return {cardId,status:'stale',present,
    total:fields.length,missing:fields.length-present,fields:rows,
    note:'过期回包不显正常'};
  return {cardId,status:present?'partial':'missing',
    present,total:fields.length,missing:fields.length-present,fields:rows,
    note:'null/空串/NaN算missing；全present也只到partial，正式验收归主工程'};
 }catch(e){return {cardId,status:'error',error:redactText(e?.message||e),note:'回包校验异常不显正常'};}
}
// 真实接口隔离接线：新浪免费行情，超时/失败如实，字段标native，日期校验防旧冒充
export function parseSinaQuote(text,expectedDate){
  const out={};
  for(const m of String(text||'').matchAll(/hq_str_(\w+)="([^"]*)"/g)){
    const p=m[2].split(',');
    if(p.length<32||!p[30]){out[m[1]]={status:'missing'};continue;}
    const num=i=>{const v=Number(p[i]);return Number.isFinite(v)?v:null;};
    const inconsistent=(num(4)!=null&&num(5)!=null&&num(4)<num(5))||
      [1,2,4,5,8,9].some(i=>num(i)!=null&&num(i)<0)||
      (num(3)>0&&(!(num(1)>0)||!(num(2)>0)||!(num(4)>0)||!(num(5)>0)||!(num(8)>0)||!(num(9)>0)||num(3)>num(4)||num(3)<num(5)||num(1)>num(4)||num(1)<num(5)))||
      !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(p[31]||'')||!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(p[30]||'')||new Date(p[30]+'T00:00:00Z').toISOString().slice(0,10)!==p[30];
    out[m[1]]={status:inconsistent?'invalid':!(num(3)>0)?'halted-or-missing':expectedDate&&p[30]!==expectedDate?'stale':'ok',kind:'native',
      open:num(1),prevClose:num(2),price:num(3),high:num(4),low:num(5),
      volume:num(8),amount:num(9),date:p[30],time:p[31]};
  }
  return out;
}
export async function fetchSinaQuotes(codes,{fetchImpl,timeoutMs=8000,expectedDate}={}){
  if(typeof fetchImpl!=='function') return {status:'missing',note:'未注入fetch，不假执行'};
  if(!Array.isArray(codes)||!codes.length||
    codes.some(c=>!/^(sh|sz|bj)\d{6}$/.test(String(c))))
    return {status:'rejected',note:'代码须sh/sz/bj+六位，拒绝拼接注入'};
  const ctrl=new AbortController();const t=setTimeout(()=>ctrl.abort(),timeoutMs);
  try{
    const r=await fetchImpl(`https://hq.sinajs.cn/list=${codes.join(',')}`,
      {signal:ctrl.signal,headers:{Referer:'https://finance.sina.com.cn'}});
    if(!r.ok) return {status:'error',httpStatus:r.status};
    const buf=await r.arrayBuffer();
    const text=new TextDecoder('gbk').decode(buf);
    return {status:'ok',source:'sina-free',quotes:parseSinaQuote(text,expectedDate)};
  }catch(e){return {status:'error',error:e.name==='AbortError'?'timeout':redactText(e.message||e)};}
  finally{clearTimeout(t);}
}
