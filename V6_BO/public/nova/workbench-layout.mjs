// Layout is presentation metadata only. Never persist quotes, API URLs,
// credentials, roles, strategy settings, tasks or permission decisions.
export const LAYOUT_VERSION=1;
export const LAYOUT_KEY='fayo-design-workbench-v1';
export const CARD_DEFINITIONS=Object.freeze([
 {id:'market',kind:'sector',label:'市场脉搏',w:8,h:1},
 {id:'resonance',kind:'resonance',label:'多策略共振',w:4,h:1},
 {id:'chart',kind:'stock',label:'专业行情图',w:8,h:2},
 {id:'risk',kind:'risk',label:'风险哨兵',w:4,h:1,required:true},
 {id:'sector',kind:'funds',label:'板块与资金',w:8,h:1},
 {id:'delivery',kind:'delivery',label:'主动通知',w:4,h:1},
 {id:'performance',kind:'performance',label:'历史与复盘',w:8,h:1},
 {id:'health',kind:'health',label:'运行观察',w:4,h:1},
 {id:'strategy',kind:'strategy',label:'策略条件',w:6,h:1,default:false},
 {id:'opportunity',kind:'opportunity',label:'盘中机会',w:6,h:1,default:false},
 {id:'pattern',kind:'pattern',label:'技术形态',w:8,h:1,default:false}
].map(Object.freeze));
const definitions=new Map(CARD_DEFINITIONS.map(d=>[d.id,d]));
const widths=[4,6,8,12],heights=[1,2];
export const defaultLayout=(profile='b')=>({version:LAYOUT_VERSION,cards:CARD_DEFINITIONS.filter(d=>d.default!==false).map(({id,w,h})=>({id,w:profile==='a'&&id==='market'?12:profile==='c'&&id==='market'?12:profile==='c'&&['chart','resonance'].includes(id)?6:profile==='c'&&['risk','sector','delivery'].includes(id)?4:w,h}))});
export function validateLayout(input){
 if(!input||input.version!==LAYOUT_VERSION||!Array.isArray(input.cards)||input.cards.length>definitions.size)return null;
 const seen=new Set(),cards=[];
 for(const c of input.cards){
  if(!c||!definitions.has(c.id)||seen.has(c.id)||!widths.includes(c.w)||!heights.includes(c.h))return null;
  seen.add(c.id);cards.push({id:c.id,w:c.w,h:c.h});
 }
 if(CARD_DEFINITIONS.some(d=>d.required&&!seen.has(d.id)))return null;
 return {version:LAYOUT_VERSION,cards};
}
export function readLayout(raw){try{return validateLayout(JSON.parse(raw));}catch{return null;}}
export function changeLayout(layout,action){
 const next=validateLayout(layout);if(!next)return null;
 const i=next.cards.findIndex(c=>c.id===action?.id),def=definitions.get(action?.id);
 if(action?.type==='reset')return defaultLayout();
 if(action?.type==='add'){
  if(!def||i!==-1)return null;next.cards.push({id:def.id,w:def.w,h:def.h});
 }else{
  if(i<0)return null;
  if(action.type==='remove'){
   if(def.required)return null;next.cards.splice(i,1);
  }else if(action.type==='move'){
   if(!Number.isInteger(action.to)||action.to<0||action.to>=next.cards.length)return null;
   const [card]=next.cards.splice(i,1);next.cards.splice(action.to,0,card);
  }else if(action.type==='resize'){
   if(!widths.includes(action.w)||!heights.includes(action.h))return null;
   next.cards[i]={id:def.id,w:action.w,h:action.h};
  }else if(action.type==='replace'){
   const replacement=definitions.get(action.with);
   if(def.required||!replacement||next.cards.some(c=>c.id===action.with))return null;
   next.cards[i]={id:replacement.id,w:next.cards[i].w,h:next.cards[i].h};
  }else return null;
 }
 return validateLayout(next);
}
export function saveLayout(storage,layout,key=LAYOUT_KEY){
 const safe=validateLayout(layout);if(!safe)return {ok:false,reason:'布局校验失败'};
 try{storage.setItem(key,JSON.stringify(safe));return {ok:true};}
 catch{return {ok:false,reason:'浏览器未允许保存，当前布局仍可使用。'};}
}
