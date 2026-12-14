import {h,dateTime} from './ui.js';
import {PUBLISHED_RESEARCH} from './published-research-data.mjs';
import {readPublishedResearch,publicationScope,RESEARCH_FIELD_STATES} from './published-research-contract.mjs';
import {cardSurface,evidenceFacts,cardState} from './card-system.mjs';

// Read-only DTL/QS status projection over already verified sealed
// publications. It never computes research, fills missing fields, or
// promotes a sealed result into a live signal. Unknown stays unknown.
const PRODUCERS=['DTL','QS'];
const GAP_STATES=['missing','immature','insufficient-samples','sample-insufficient','not-run','unrun','failed'];

export function projectResearchStatus(records,{asOf=Date.now(),symbol=''}={}){
 const supplied=Array.isArray(records)?records:[];
 // Reuse the same cutoff contract as the publication detail view. A
 // historical summary must not count results first received afterwards.
 const scopeStatus=publicationScope({knownAt:0},{asOf,allSymbols:true});
 const rows=supplied.filter(r=>r&&Number.isSafeInteger(r.knownAt)&&r.knownAt>0&&
  publicationScope(r,{asOf,allSymbols:true})==='visible');
 const laterPublications=scopeStatus==='visible'?supplied.filter(r=>Number.isSafeInteger(r?.knownAt)&&r.knownAt>asOf).length:0;
 const byProducer={};
 for(const producer of PRODUCERS){
  const mine=rows.filter(r=>r?.entry?.producer===producer);
  const states={};
  for(const r of mine)for(const f of r.fields||[])states[f.state]=(states[f.state]||0)+1;
  const knownAts=mine.map(r=>r.knownAt).filter(Number.isFinite);
  byProducer[producer]={
   publications:mine.length,
   symbols:[...new Set(mine.map(r=>r.symbol).filter(Boolean))].sort(),
   currentSymbolPublications:symbol?mine.filter(r=>r.symbol===symbol).length:null,
   latestKnownAt:knownAts.length?Math.max(...knownAts):null,
   fieldStates:states,
   gapFields:GAP_STATES.reduce((n,s)=>n+(states[s]||0),0),
   observedFields:(states.observed||0)+(states.zero||0),
   totalFields:mine.reduce((n,r)=>n+(r.fields?.length||0),0),
  };
 }
 return {asOf,total:rows.length,byProducer,scopeStatus,laterPublications,
  // Sealed publications are historical by construction; age is disclosed,
  // never relabelled as live freshness.
  sealedHistorical:true,canTrade:false,canNotify:false};
}

function producerBlock(name,p,symbol){
 if(!p.publications)return h('section',{class:'fy-research-status-producer','data-producer':name},
  h('h4',{},name+' · 封存研究状态'),
  cardState({state:'unknown',reason:'所选截点没有已核对的 '+name+' 封存成果；不推断没有研究。',source:'published-research 合同',scope:'封存目录',at:'未知'}));
 const stateText=Object.entries(p.fieldStates).map(([s,n])=>(RESEARCH_FIELD_STATES[s]||s)+' '+n).join(' · ');
 return h('section',{class:'fy-research-status-producer','data-producer':name},
  h('h4',{},name+' · 封存研究状态'),
  evidenceFacts([
   ['已核对封存成果',p.publications+' 项'],
   ['覆盖证券',p.symbols.join('、')||'未知'],
   ['当前证券成果',symbol?(p.currentSymbolPublications+' 项'):'未选择证券'],
   ['最新收录时点',p.latestKnownAt?dateTime(p.latestKnownAt):'未知'],
   ['字段观测/零值',p.observedFields+' / '+p.totalFields],
   ['缺失/未成熟/样本不足等缺口字段',p.gapFields],
  ]),
  h('details',{},h('summary',{},'字段状态与证据边界'),
   h('p',{},stateText||'未知'),
   h('p',{class:'fy-muted'},'封存事后研究，非实时行情；缺口字段不补零、不生成曲线。摘要匹配只核对给定档案，不认证供应商、全市场、成交或策略效果。')));
}

export function createResearchStatusCard(ctx,{entries=PUBLISHED_RESEARCH,getScope=()=>({})}={}){
 const live=()=>ctx.canEdit===true&&ctx.role==='edit'&&!ctx.signal?.aborted;
 const body=h('div',{class:'fy-stack'});
 const root=cardSurface('research',{class:'fy-research-status','data-research-status':true},
  h('header',{},h('span',{class:'fy-eyebrow'},'DTL / QS · 只读状态'),h('h3',{},'数字孪生与量化研究状态')),
  h('p',{class:'fy-muted'},'核心摘要来自已核对封存成果；展开查看字段缺口与证据边界。'),
  body);
 let sourceEntries=Array.isArray(entries)&&entries.length<=20?structuredClone(entries):[];
 let records=null,turn=0;
 function paint(note){
  if(!live()){root.hidden=true;return;}
  root.hidden=false;
  const scope=getScope()||{};
  if(!records){body.replaceChildren(cardState({state:'loading',reason:note||'正在核对封存成果与回执…',source:'published-research 合同',scope:'封存目录',at:'未知'}));return;}
  const status=projectResearchStatus(records,{asOf:scope.asOf,symbol:scope.symbol||''});
  if(status.scopeStatus==='invalid-cutoff'){
   body.replaceChildren(cardState({state:'unknown',reason:'研究截点无效，未展示封存数值。',source:'published-research 合同',scope:'封存目录',at:'未知'}));
   root.dataset.researchStatus='blocked';return;
  }
  body.replaceChildren(
   ...(note?[h('p',{class:'fy-note',role:'status'},note)]:[]),
   h('p',{class:'fy-muted'},'研究截点 '+dateTime(status.asOf)+(status.laterPublications?' · 截点之后收录的成果未纳入。':'')),
   ...PRODUCERS.map(name=>producerBlock(name,status.byProducer[name],scope.symbol||'')));
  root.dataset.researchStatus='ready';
 }
 async function read(){
  if(!live())return false;
  const id=++turn;paint();
  const results=await Promise.allSettled(sourceEntries.map(readPublishedResearch));
  if(id!==turn||!live())return false;
  const accepted=results.filter(x=>x.status==='fulfilled').map(x=>x.value);
  // Failure retains the previous verified card; never blank it or mark
  // unverified publications as a new successful status.
  if(results.length&&accepted.length!==results.length||new Set(accepted.map(r=>r.entry.sourceCommit+':'+r.entry.sha256)).size!==accepted.length){
   if(records)paint('新发布未能完整核对，保留原状态卡；未作为新结果展示。');
   else{records=[];paint('封存成果未能核对，未展示研究数值。');}
   return false;
  }
  records=accepted;paint();return true;
 }
 ctx.signal?.addEventListener('abort',()=>{turn++;root.hidden=true;body.replaceChildren();records=null;},{once:true});
 if(!live())root.hidden=true;
 return {node:root,read,refresh:()=>paint(),replace:values=>{
  if(!live())return false;
  if(!Array.isArray(values)||values.length>20){if(records)paint('发布合同列表无效，保留原状态卡。');return false;}
  sourceEntries=structuredClone(values);return read();
 }};
}
