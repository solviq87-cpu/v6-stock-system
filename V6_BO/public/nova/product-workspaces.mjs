// Each workspace opens the existing authenticated feature or a projection of the same snapshot.
export const PRODUCT_GROUPS = [
 ['决策与市场', [
  ['home','决策首页','pulse','overview','pulse'],
  ['market','市场行情','pulse','market-overview','pulse'],
  ['sector','板块与主线','pulse','sectors','bars'],
  ['etf','ETF 及大资金','pulse','etf','assets'],
  ['events','政策事件','pulse','events','bell']]],
 ['机会与研究', [
  ['picks','智能选股','opportunities','ranked','spark'],
  ['stock','个股研究','pulse','stock','search'],
  ['strategy','策略竞争','lab','strategies','lab'],
  ['research','AI 研究与因子','lab','models','lab'],
  ['backtest','历史回测','lab','backtest','clock'],
  ['evolution','复盘与进化','pulse','review','refresh']]],
 ['资产与风控', [
  ['portfolio','资产持仓','assets','holdings','assets','edit'],
  ['risk','独立风险','assets','risk','shield','edit'],
  ['paper','模拟交易','assets','paper','assets','edit'],
  ['notice','资讯与推送','inbox','all','bell']]],
 ['系统管理', [
  ['data','金融数据','lab','sources','bars'],
  ['ops','运维与安全','settings','diagnostics','settings','edit']]]
];
export const productRows = PRODUCT_GROUPS.flatMap(([,items])=>items);
export function visibleProductRows(role) {
 return role!=='edit'?[]:productRows.filter(([, , , , , access])=>!access || access===role);
}
// Deduplicate by destination, not label. Matching precedes deduplication so
// old synonyms remain searchable; filter roles before accepting a route.
export function distinctDestinations(rows,role,{query='',seen=new Set()}={}){
 if(role!=='edit')return [];
 const q=String(query).trim().toLocaleLowerCase('zh-CN');
 return rows.filter(row=>{
  const [label,view,sub,access]=row;
  if(access&&access!==role||q&&!label.toLocaleLowerCase('zh-CN').includes(q))return false;
  const key=view+'/'+sub;if(seen.has(key))return false;seen.add(key);return true;
 });
}
export function activeProduct(view, sub) {
 sub=typeof sub==='string'?sub:'';
 if(view==='pulse'&&!sub)sub='overview';
 if(view==='assets'&&sub==='overview')sub='holdings';
 const exact=productRows.find(([, ,v,s])=>view===v && sub===s);
 if(exact)return exact;
 let group;
 if(view==='opportunities')group='picks';
 else if(view==='settings')group='ops';
 else if(view==='assets')group=({ledger:'paper',authority:'risk','daily-review':'evolution',closure:'evolution'})[sub]||'portfolio';
 else if(view==='inbox')group='notice';
 else if(view==='lab')group=sub.includes('backtest')?'backtest':['sources','shortline-import'].includes(sub)?'data':sub==='evolution'||sub.includes('review')||sub==='learning'?'evolution':sub==='strategies'?'strategy':'research';
 else group=sub==='chart'?'stock':sub==='plans'?'picks':sub.includes('review')?'evolution':'market';
 return productRows.find(([key])=>key===group);
}

// Only use a permitted original destination label. This is presentation, not authorization.
export function workspaceSubLabel(rows,role,view,sub){
 if(!Array.isArray(rows)||role!=='edit')return null;
 const row=rows.find(item=>Array.isArray(item)&&item[1]===view&&item[2]===sub&&(!item[3]||item[3]===role));
 return typeof row?.[0]==='string'&&row[0].trim()?row[0]:null;
}

// Session-only, one-use navigation intent. It carries no quote, plan, account,
// source credential, private archive payload or execution permission.
export function researchNavigationIntent(target,input,{role,now=Date.now()}={}){
 if(role!=='edit'||!['lab/records','assets/daily-review','lab/evolution'].includes(target)||
  typeof input?.code!=='string'||!/^\d{6}$/.test(input.code)||typeof input.day!=='string'||
  !/^\d{4}-\d{2}-\d{2}$/.test(input.day)||!Number.isSafeInteger(now)||now<=0||now>=8e15)return null;
 const start=Date.parse(input.day+'T00:00:00+08:00');
 if(!Number.isFinite(start)||new Date(start+28800000).toISOString().slice(0,10)!==input.day||start>now)return null;
 const cutoff=Math.min(now,start+86399999);
 return Object.freeze({target,code:input.code,day:input.day,cutoff,role:'edit'});
}
export function createResearchNavigation(){
 let pending=null;
 return {prepare(target,input,options){pending=researchNavigationIntent(target,input,options);return pending;},
  take(target,role){const value=pending;pending=null;return value?.target===target&&value.role===role?value:null;},
  clear(){pending=null;}};
}
export function researchCutoffInput(intent){
 const value=intent?.cutoff;
 return Number.isSafeInteger(value)&&value>0&&value<8e15?new Date(value+28800000).toISOString().slice(0,23):'';
}
