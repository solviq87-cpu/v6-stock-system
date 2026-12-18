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
export function validateBoundCard(cardId,payload){
  const fields=EVIDENCED_BINDINGS[cardId];
  if(!fields) return {cardId,status:'no-contract',note:'无字段证据，不判定'};
  if(!payload||typeof payload!=='object') return {cardId,status:'missing',fields:fields.map(f=>({field:f,status:'missing'}))};
  if(payload.ok===false) return {cardId,status:'rejected',error:payload.error||'rejected'};
  const rows=fields.map(f=>{const v=get(payload,f);
    return {field:f,status:v===undefined?'missing':'present',value:v===undefined?null:v};});
  const present=rows.filter(r=>r.status==='present').length;
  return {cardId,status:present===fields.length?'partial':present?'partial':'missing',
    present,total:fields.length,fields:rows,note:'全present也只到partial，正式验收归主工程'};
}
// 真实接口隔离接线：新浪免费行情，超时/失败如实，字段标native，日期校验防旧冒充
export function parseSinaQuote(text,expectedDate){
  const out={};
  for(const m of String(text||'').matchAll(/hq_str_(\w+)="([^"]*)"/g)){
    const p=m[2].split(',');
    if(p.length<32||!p[30]){out[m[1]]={status:'missing'};continue;}
    const num=i=>{const v=Number(p[i]);return Number.isFinite(v)?v:null;};
    out[m[1]]={status:expectedDate&&p[30]!==expectedDate?'stale':'ok',kind:'native',
      open:num(1),prevClose:num(2),price:num(3),high:num(4),low:num(5),
      volume:num(8),amount:num(9),date:p[30],time:p[31]};
  }
  return out;
}
export async function fetchSinaQuotes(codes,{fetchImpl,timeoutMs=8000,expectedDate}={}){
  if(typeof fetchImpl!=='function') return {status:'missing',note:'未注入fetch，不假执行'};
  const ctrl=new AbortController();const t=setTimeout(()=>ctrl.abort(),timeoutMs);
  try{
    const r=await fetchImpl(`https://hq.sinajs.cn/list=${codes.join(',')}`,
      {signal:ctrl.signal,headers:{Referer:'https://finance.sina.com.cn'}});
    if(!r.ok) return {status:'error',httpStatus:r.status};
    const buf=await r.arrayBuffer();
    const text=new TextDecoder('gbk').decode(buf);
    return {status:'ok',source:'sina-free',quotes:parseSinaQuote(text,expectedDate)};
  }catch(e){return {status:'error',error:e.name==='AbortError'?'timeout':String(e.message||e)};}
  finally{clearTimeout(t);}
}
