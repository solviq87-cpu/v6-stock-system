import {h,dateTime} from './ui.js';
import {researchDigest,publicationScope} from './published-research-contract.mjs';
import {publishedResearchValue} from './published-research-view.mjs';
import {SEALED_RESEARCH} from './sealed-research-data.mjs';

// The legacy studies have no 30-field contract. Preserve their own schema and
// receipts rather than invent a new study or promote them into formal signals.
export async function readSealedResearch(entry){
 const trusted=SEALED_RESEARCH.find(x=>x.id===entry?.id);
 if(!trusted||['sourceCommit','sourcePath','receiptPath','publishedAt','observedAt','bytes','sha256','receiptSha256','kind'].some(k=>entry[k]!==trusted[k])||
  typeof entry.body!=='string'||typeof entry.receipt!=='string'||entry.body.length>131072||entry.receipt.length>16384||
  new TextEncoder().encode(entry.body).length!==entry.bytes||await researchDigest(entry.body)!==trusted.sha256||await researchDigest(entry.receipt)!==trusted.receiptSha256)
  throw Error('原封存研究身份或完整回执不符，未展示数值。');
 const result=JSON.parse(entry.body),receipt=JSON.parse(entry.receipt),source=result.source||result.sources;
 if(result.researchId!==entry.id||receipt.researchId!==entry.id||receipt.resultSha256!==entry.sha256||receipt.resultBytes!==entry.bytes||
  receipt.status!=='arithmetic-reproduced-on-supplied-archive'||receipt.sourceIndependentlyAuthenticated!==false||receipt.causalEffectVerified!==false||
  source?.symbol!=='600000'||source.supplierFinalityConfirmed!==false||result.researchOnly!==true||result.canTrade!==false||result.canNotify!==false||
  result.sourceIndependentlyAuthenticated!==false||result.clocks?.retrospective!==true||result.coverage?.independentMatureEffectSamples!==0)
  throw Error('原描述性研究的范围或未认证状态不能核对。');
 return {entry:structuredClone(entry),result,receipt,symbol:source.symbol,knownAt:Math.max(Date.parse(entry.publishedAt),Date.parse(entry.observedAt))};
}
const fieldNames={open:'开盘',high:'最高',low:'最低',close:'收盘'};
function summary(record){
 const {entry,result:r}=record;
 if(entry.kind==='distribution')return h('div',{class:'fy-stack'},
  h('p',{},'原119组提供日期邻接：正变化 '+r.statistics.positive+'，负变化 '+r.statistics.negative+'，零变化 '+r.statistics.unchanged+'；这不是选股胜负。'),
  h('p',{},'原均值 '+r.statistics.meanPctPoints+' 个百分点；各预声明区块结果全部保留，不将条件区间解释为预测概率。'),
  h('details',{},h('summary',{},'原价格变化分布及分位数'),publishedResearchValue(r.statistics)),
  h('details',{},h('summary',{},'全部原条件均值区间'),...r.conditionalMeanIntervals.map(x=>h('p',{},'区块长度 '+x.blockLength+'；原区间 ['+x.interval.join('，')+'] 个百分点；原重复数 '+x.replications))));
 if(entry.kind==='volume')return h('div',{},h('p',{},r.metric.label+'：'+r.metric.value+'（无量纲）；原配对数 '+r.coverage.providedDatePairs+'。'),
  h('p',{},r.metric.meaning),h('p',{},r.uncertainty.reason));
 return h('div',{class:'fy-publication-table',tabindex:'0',role:'region','aria-label':'原多源价格比较，可横向滚动'},
  h('p',{},'原共同日期 '+r.coverage.actualCommonDates+'，原字段比较 '+r.coverage.fieldComparisons+'；相同价格不能证明供应商独立或正确。'),
  h('table',{},h('thead',{},h('tr',{},['原字段','比较日期数','相同日期数','不同日期数','最大原价差（元）'].map(x=>h('th',{scope:'col'},x)))),
   h('tbody',{},r.summary.map(x=>h('tr',{},h('th',{scope:'row'},fieldNames[x.field]||x.field),...[x.comparedDates,x.equalDates,x.differentDates,x.absoluteDifferenceCny.max].map(v=>h('td',{},String(v))))))));
}
export function createSealedResearchCatalogue(ctx,{getScope=()=>({})}={}){
 const live=()=>ctx.role==='edit'&&ctx.canEdit===true&&!ctx.signal?.aborted;
 const status=h('p',{role:'status'}),host=h('div',{class:'fy-stack'});
 const root=h('details',{class:'fy-details','data-sealed-research':true},h('summary',{},'三份封存中文研究 · 价格分布、量价及多源比较'),
  h('p',{},'这是原档案的事后描述，尚未成为30字段标准发布、全市场结论、独立有效策略或持续更新成果。原失败、缺数及未认证范围保留。'),status,host);
 let started=false,records=[],nodes=[],epoch=0;
 function refresh(){
  if(!live()){root.hidden=true;host.replaceChildren();records=[];nodes=[];epoch++;return;}
  const scope=getScope();let visible=0;
  nodes.forEach((node,i)=>{node.hidden=publicationScope(records[i],scope)!=='visible';if(!node.hidden)visible++;});
  if(started&&records.length)status.textContent=visible?'显示 '+visible+' 份原封存研究；跟随证券与历史截点，不代表当前行情。':'当前证券或历史截点无可见原成果，不能回填成当时可知证据。';
 }
 async function read(){
  if(started||!live())return;started=true;const turn=++epoch;status.textContent='正在核对完整原文和独立回执…';
  try{
   const values=await Promise.all(SEALED_RESEARCH.map(readSealedResearch));if(turn!==epoch||!live())return;
   records=values;nodes=records.map(r=>{
    const {entry,result}=r;
    const source=result.source||result.sources;
    const sourceAt=source.receivedAt||source.tencent?.analysisRecordedAt;
    const download=()=>{if(!live()||publicationScope(r,getScope())!=='visible')return;const url=URL.createObjectURL(new Blob([entry.body],{type:'application/json;charset=utf-8'}));
     const a=h('a',{href:url,download:entry.id+'.json'});a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    return h('article',{class:'fy-publication-card','data-sealed-id':entry.id},h('h3',{},result.name),
     h('p',{},'证券 '+r.symbol+' · 原资料取得 '+dateTime(sourceAt)+' · 本目录收录 '+dateTime(Date.parse(entry.observedAt))),
     h('p',{class:'fy-note'},'原文与原独立算术回执匹配；未认证供应商、独立样本、因果、预测、成交或净收益。'),summary(r),
     h('details',{},h('summary',{},'原覆盖及局限'),publishedResearchValue(result.coverage),publishedResearchValue(result.limits||result.uncertainty)),
     h('details',{},h('summary',{},'原来源与取得时点'),publishedResearchValue(source),publishedResearchValue(result.clocks),h('p',{},'原文 SHA256 '+entry.sha256),h('p',{},'原回执 SHA256 '+entry.receiptSha256)),
     h('div',{class:'fy-toolbar'},h('a',{href:'https://github.com/solviq87-cpu/v6-stock-system/blob/'+entry.sourceCommit+'/'+entry.sourcePath.replace('result.json','RESULTS.md'),target:'_blank',rel:'noopener noreferrer'},'原中文报告与完整历史版本'),
      h('button',{type:'button',class:'fy-button quiet',onClick:download},'下载原研究正文（原字节）')));
   });host.replaceChildren(...nodes);root.dataset.sealedStatus='ready';refresh();
  }catch{if(turn===epoch&&live()){status.textContent='原成果未能完整核对，未展示研究数值。';root.dataset.sealedStatus='failed';}}
 }
 root.addEventListener('toggle',()=>{if(root.open)void read();});
 ctx.signal?.addEventListener('abort',refresh,{once:true});if(!live())refresh();return {node:root,refresh};
}
