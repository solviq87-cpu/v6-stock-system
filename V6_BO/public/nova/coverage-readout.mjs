import {receiptOk} from './muse-wiring-state.mjs';
// Coverage is a diagnostic result. It cannot establish readiness or a stock signal.
const modules=['事件影响','业绩预期','关系网络','盘口深度','分时效果','题材拥挤'];
const states=new Map([['normal','正常'],['failed','运行失败'],['unverified','未核实'],['missing-data','缺数据'],['historical-snapshot','仅历史'],['unconfigured','未配置']]);
const count=n=>Number.isSafeInteger(n)&&n>=0;
function valid(ok){if(!ok)throw Error('诊断报告范围或时点不符');}
export function coverageFacts(path,data,now=Date.now()){
 const r=data?.result;
 valid(receiptOk(data)===true&&r?.schemaVersion===1&&r.readOnly===true&&r.writesAccount===false&&
  r.canTrade===false&&r.canNotify===false&&count(r.asOf)&&r.asOf>0&&r.asOf<=now);
 const time=new Date(r.asOf+28800000).toISOString().slice(0,19).replace('T',' ');
 if(path==='/api/research/deep'){
  valid(r.kind==='research-coverage'&&count(r.revision)&&Array.isArray(r.modules)&&r.modules.length===6);
  const rows=r.modules.map((m,i)=>{
   valid(m.task===67+i&&count(m.observations)&&count(m.gaps)&&m.condition===(m.observations?'observed-research':'unknown'));
   return modules[i]+' · '+(m.observations?m.observations+' 条研究观察':'暂无观察')+' · 缺项 '+m.gaps;
  });
  return ['主研究档案版本 '+r.revision+' · '+time+' 北京时间 · 全库范围，不能作为个股结论',...rows];
 }
 valid(path==='/api/system/readiness'&&r.kind==='runtime-coverage'&&Array.isArray(r.components));
 const ids=new Set(),totals=new Map(),failed=[];
 for(const row of r.components){
  valid(typeof row.id==='string'&&/^[a-zA-Z0-9/_-]{1,96}$/.test(row.id)&&!ids.has(row.id)&&states.has(row.condition)&&
   Array.isArray(row.reasons)&&row.reasons.length&&row.reasons.every(c=>typeof c==='string'&&/^[A-Z0-9_-]{1,100}$/.test(c))&&
   [row.lastAttemptAt,row.lastSuccessAt].every(t=>t===null||count(t)&&t>0&&t<=r.asOf));
  ids.add(row.id);
  totals.set(row.condition,(totals.get(row.condition)||0)+1);
  if(row.condition==='failed')failed.push('运行失败 · '+row.id+' · '+row.reasons.join('、'));
 }
 valid(['quotes','scheduler','worker-budget'].every(k=>ids.has(k)));
 return ['组件 '+ids.size+' 项 · '+time+' 北京时间 · 仅核对回执，不能推断系统全部就绪',
  [...totals].map(([k,n])=>states.get(k)+' '+n+' 项').join(' · '),...failed];
}
