import {readLayout} from './workbench-layout.mjs';

// C36 reads only the two settings consumed by ui.js and research-workbench.mjs.
// Never enumerate storage, echo malformed values, or probe writes on a read.
export function preferencesCardCheck(){
 // C36 live 语义：本机偏好是真实本机读取，不是演示数据；无后端、不云同步。
 const rows=['来源 · 本机偏好（live 真实本机读取，非演示信封；不进后端、未同步云端）'];
 const themes=new Map([['dark','深色'],['light','浅色'],['system','跟随系统']]);
 const modes=new Map([['plain','普通模式'],['professional','专业模式']]);
 const doc=globalThis.document;
 const selected=doc?.querySelector?.('.fy-theme-select')?.value;
 const current=themes.get(selected);
 if(current)rows.push('当前外观 · '+current);
 try{
  const saved=globalThis.localStorage.getItem('fayo-ui-theme-v2');
  if(saved===null)rows.push('外观偏好 · 本机未保存，默认跟随系统');
  else if(!themes.has(saved))rows.push('外观偏好 · 本机记录无效');
  else rows.push('外观偏好 · 已回读'+themes.get(saved)+(current&&selected!==saved?'，与当前选择不一致':''));
 }catch{rows.push('外观偏好 · 无法读取本机存储');}
 try{
  const raw=globalThis.localStorage.getItem('fayo-live-research-workbench-v1');
  const layout=readLayout(raw);
  rows.push(raw===null?'研究工作台 · 本机未保存布局，默认布局可用':
   layout?'研究工作台 · 已回读有效布局，共 '+layout.cards.length+' 张卡片，含风险哨兵':
   '研究工作台 · 布局校验失败，使用默认布局');
 }catch{rows.push('研究工作台 · 无法读取本机存储');}
 const mode=modes.get(doc?.querySelector?.('.fy-product-shell')?.dataset?.readingMode);
 if(mode)rows.push('当前阅读方式 · '+mode+'，仅本次会话');
 const root=doc?.documentElement;
 const width=root?.clientWidth,content=root?.scrollWidth;
 if(Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(content)&&content>0)
  rows.push('当前视口 · '+width+' 像素，'+(content>width?'页面横向溢出 '+(content-width)+' 像素':'页面未检测到横向溢出'));
 else rows.push('当前视口 · 无法核对页面宽度');
 return rows;
}
