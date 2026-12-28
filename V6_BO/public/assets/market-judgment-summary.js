// Read-only bridge for the original /research.html live-market workbench.
// It only consumes the {status,title,description,metrics,sections} projection
// exposed through the global bridge; text-only DOM writes, no network calls,
// no markup injection, no scores.
(function(root){
 'use strict';
 const doc=root.document;
 const el=id=>doc?.getElementById?.(id);
 const isText=x=>typeof x==='string'&&x.length>0;
 const pairs=xs=>Array.isArray(xs)&&xs.every(row=>Array.isArray(row)&&row.length===2&&isText(row[0])&&isText(row[1]));
 function node(tag,value,parent){const n=doc.createElement(tag);if(value!==undefined)n.textContent=String(value);if(parent)parent.appendChild(n);return n;}
 function unknown(host,reason){
  host.replaceChildren();
  node('h4','市场判断链待核验',host);
  node('p','未知 · '+reason,host);
  node('p','同源采样现象与日广度积累投影未通过核验；本次不展示指标数值，不补零、不跨缺口插值，不显示概率，也不生成交易、通知或晋级入口。未知项保留未知，仅供描述性只读研究。',host);
 }
 function check(view){
  if(!view||typeof view!=='object')return '投影返回值缺失或不是回执对象';
  if(view.status==='unknown')return '投影状态为 unknown（同源采样现象或日广度积累未通过核验）';
  if(view.status!=='descriptive-unverified')return '投影状态不是描述性未验证回执';
  if(!isText(view.title))return '投影标题字段缺失';
  if(!isText(view.description))return '投影描述字段缺失';
  if(!pairs(view.metrics))return '投影指标字段缺失或格式不符';
  if(!Array.isArray(view.sections))return '投影分区字段缺失';
  for(const section of view.sections){
   if(!section||typeof section!=='object'||!isText(section.title)||!isText(section.note)||!pairs(section.rows))
    return '投影分区字段缺失或格式不符';
  }
  return null;
 }
 function render(market){
  const host=el('liveMarketJudgment');if(!host)return;
  const project=root.V6MarketJudgmentProjection;
  if(typeof project!=='function'){unknown(host,'缺少同源投影桥接函数 V6MarketJudgmentProjection，未产出指标');return;}
  let view=null;
  try{view=project(market);}catch{view=null;}
  const reason=check(view);
  if(reason){unknown(host,reason);return;}
  host.replaceChildren();
  node('h4',view.title,host);
  node('p',view.description,host);
  node('p','仅为描述性只读观察：不补零、不跨缺口插值、不显示概率或成功率，不生成交易、通知或晋级入口；未知项保留未知，不改变正式评分或股票池。',host);
  const metrics=node('div',undefined,host);
  for(const [label,value] of view.metrics)node('p',label+'：'+value,metrics);
  for(const section of view.sections){
   const box=node('section',undefined,host);
   node('h5',section.title,box);
   node('p',section.note,box);
   for(const [label,value] of section.rows)node('p',label+'：'+value,box);
  }
 }
 root.V6MarketJudgmentSummary={render};
})(globalThis);
