import {h} from './ui.js';

// Presentation vocabulary only. Renderers supply their own body and retain the
// original accepted data, permissions, detail actions and risk gates.
export const CARD_KINDS=Object.freeze({
 stock:'个股',strategy:'策略',opportunity:'实时机会',resonance:'多策略共振',
 funds:'资金异动',sector:'板块强度',pattern:'技术形态',risk:'风险提示',
 delivery:'推送状态',performance:'历史表现',health:'系统健康',
 market:'市场概览',research:'研究证据',account:'资产账务',settings:'设置配置',news:'新闻事件',workspace:'工作区'
});
export function cardSurface(kind,attrs,...content){
 if(!Object.hasOwn(CARD_KINDS,kind))throw new TypeError('Unknown card kind');
 return h('article',{...attrs,'data-fy-card-kind':kind},...content);
}
// No inferred freshness: a timestamp is not proof that a quote is live.
// Keep missing fields visible, and preserve legitimate numeric zero.
export function evidenceFactValue(value){
 if(typeof value==='boolean')return value?'是':'否';
 if(typeof value==='number')return Number.isFinite(value)?value:'未知';
 if(typeof value==='string')return value.trim()?value:'未知';
 if(typeof globalThis.Node==='function'&&value instanceof globalThis.Node)return value;
 return '未知';
}
export function evidenceFacts(fields,{className=''}={}){
 return h('dl',{class:'fy-card-facts '+className},fields.map(([label,value])=>
  h('div',{},h('dt',{},label),h('dd',{},evidenceFactValue(value)))));
}
export function cardState({state='unknown',reason,source,scope,at}={}){
 const labels={loading:'读取中',empty:'暂无记录',error:'读取失败',stale:'历史或过期',ready:'已有数据',unknown:'待核验'};
 if(!Object.hasOwn(labels,state))throw new TypeError('Unknown card state');
 return h('div',{class:'fy-card-state','data-card-state':state},
  h('strong',{},labels[state]),h('p',{},reason||'尚未提供状态依据'),
  evidenceFacts([['数据来源',source],['统计范围',scope],['原始时点',at]]));
}
