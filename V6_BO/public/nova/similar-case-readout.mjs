import {h,format,dateTime} from './ui.js';
const dims={shape:'K线形态',volume:'量能',turnover:'换手',indexTrend:'全A趋势',themeCycle:'题材周期',position:'位置',amountState:'成交额',relativeStrength:'相对强弱',auctionState:'竞价',intradayState:'盘中结构',knownNews:'当时已知消息'};
const count=n=>Number.isSafeInteger(n)&&n>=0;
const code=s=>typeof s==='string'&&/^\d{6}$/.test(s);
const text=s=>typeof s==='string'&&s.trim()&&s.length<=200;
const finite=n=>typeof n==='number'&&Number.isFinite(n);
export function readSimilarCases(value,{symbol,asOf}={}){
 const c=value?.coverage;
 if(!code(symbol)||!Number.isSafeInteger(asOf)||asOf<=0||asOf>Date.now()||value?.version!=='causal-similarity-2'||
  !['eligible','comparable','incomplete','matched','mature','unavailable'].every(k=>count(c?.[k]))||
  c.comparable+c.incomplete!==c.eligible||c.matched>c.comparable||c.mature+c.unavailable!==c.matched||
  !Array.isArray(value.neighbours)||!Array.isArray(value.dimensions))return null;
 const rows=value.neighbours.filter(r=>code(r?.code)&&text(r.id)&&typeof r.date==='string'&&/^\d{4}-\d{2}-\d{2}/.test(r.date)&&finite(r.similarity)&&r.similarity>=0&&r.similarity<=1);
 return {symbol,asOf,coverage:c,dimensions:value.dimensions.filter(text),rows,omitted:value.neighbours.length-rows.length,
  missing:Array.isArray(value.missing)?value.missing.filter(text):[],optionalMissing:Array.isArray(value.optionalMissing)?value.optionalMissing.filter(text):[]};
}
export function similarCaseReadout(value,scope,ctx,{onResearch}={}){
 const view=readSimilarCases(value,scope),node=h('section',{class:'fy-similar-cases','data-similar-cases':true,'data-fy-card-kind':'research'},h('h3',{},'五维历史相似案例'));
 const live=()=>ctx.canEdit===true&&ctx.role==='edit'&&!ctx.signal?.aborted;
 if(!live()){node.append(h('p',{},'需要研究编辑权限'));return node;}
 if(!view){node.append(h('p',{class:'fy-muted'},value?.reason||'尚无可核对的五维检索结果；不以其他历史均值代替相似样本。'));return node;}
 const c=view.coverage,host=h('div',{class:'fy-similar-case-list'});let limit=20;
 node.append(h('p',{},view.symbol+' · 研究截点 '+dateTime(view.asOf)),
  h('p',{},'可比 '+c.comparable+' / '+c.eligible+' · 匹配 '+c.matched+' · 五日已成熟 '+c.mature+' · 未成熟或不合格 '+c.unavailable),
  h('p',{class:'fy-muted'},'原检索维度：'+view.dimensions.map(id=>dims[id]||id).join('、')),
  h('p',{class:'fy-muted'},'相似度是原引擎的检索值，不是上涨概率。价格变动未认证交易净收益；同源案例不视为独立共振。'),host);
 if(view.missing.length)node.append(h('p',{},'必要维度缺失：'+view.missing.join('、')));
 if(view.optionalMissing.length)node.append(h('p',{class:'fy-muted'},'可选维度未取得：'+view.optionalMissing.join('、')));
 function paint(){
  if(!live()){host.replaceChildren();return;}
  host.replaceChildren(...view.rows.slice(0,limit).map(row=>{
   const o=row.outcome,observed=row.available===true&&o&&['close','high','low'].every(k=>finite(o[k]));
   const open=h('button',{type:'button',class:'fy-button quiet',onClick:e=>{if(live())ctx.selectStock?.(row.code,ctx.findStock?.(row.code),e.currentTarget);}},row.code+' '+(row.name||'')+' · 查看当前证券');
   const study=typeof onResearch==='function'?h('button',{type:'button',class:'fy-button quiet',onClick:()=>{if(live())onResearch(row.code);}},'在当前截点研究该股'):null;
   return h('article',{class:'fy-similar-case','data-similar-id':row.id,'data-fy-card-kind':'research'},
    h('header',{},h('strong',{},row.code+' · '+row.date),h('span',{},'原相似度 '+format(row.similarity*100,1)+'%')),
    h('p',{},observed?'五日价格变动 '+format(o.close,2)+'% · 区间最高 '+format(o.high,2)+'% / 最低 '+format(o.low,2)+'%':'五日结果未知：原标签未成熟或不合格'),
    h('div',{class:'fy-toolbar'},open,study),
    h('details',{},h('summary',{},'原案例身份与检索覆盖'),h('p',{},'原样本 '+row.id),
     h('p',{},'匹配维度 '+(count(row.coverage?.matched)?row.coverage.matched:'未知')+' / '+(count(row.coverage?.total)?row.coverage.total:'未知')),
     h('p',{},'本接口未提供原runId、首次可知时间和逐条来源，不构造G17正式相似引用；跳转仅查看当前证券或保留当前研究截点。')));
  }));
  if(view.rows.length>limit&&limit<200)host.append(h('button',{type:'button',class:'fy-button quiet',onClick:()=>{limit+=20;paint();}},'显示更多原案例'));
  if(view.rows.length>200&&limit>=200)host.append(h('p',{},'本页最多展开200例；原结果与工作台导出保留。'));
  if(!view.rows.length)host.append(h('p',{},view.missing.length?'必要维度不足，尚未形成可比检索。':'原引擎在该截点未返回匹配案例；不推断全市场没有相似走势。'));
  if(view.omitted)host.append(h('p',{},view.omitted+' 条案例身份不完整，未冒补展示；原计数不改变。'));
 }
 ctx.signal?.addEventListener('abort',()=>{node.replaceChildren();node.hidden=true;},{once:true});paint();return node;
}
