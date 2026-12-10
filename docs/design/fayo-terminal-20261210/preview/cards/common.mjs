import {h} from '/nova/ui.js';
export {h};
export const subtitle=text=>h('p',{class:'card-subtitle'},text);
export const row=(label,value)=>h('div',{class:'line-row'},h('span',{},label),h('small',{},value));
export const scope=selection=>selection?selection.market+' · '+selection.code:'尚未选择证券';
export const brief=(title,text)=>h('div',{class:'empty-brief'},h('h3',{},title),h('p',{},text));
