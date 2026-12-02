'use strict';
// This function runs in the real browser, not in Node's DOM approximation.
// Only solid sRGB backgrounds with a known opaque base are measured.
// Gradients, translucent groups and composited effects are explicitly unresolved.
// Never collect text, input values, HTML, URLs, account identifiers or credentials.
function collectTextContrast({limit=12000,exampleLimit=80}={}){
 const parse=v=>{
  const match=/^rgba?\(([^)]+)\)$/.exec(v||'');if(!match)return null;
  const parts=match[1].split(/[,\s/]+/).map(Number);
  if(![3,4].includes(parts.length)||parts.some(x=>!Number.isFinite(x)))return null;
  const [r,g,b,a=1]=parts;
  return [r,g,b,a].every((x,i)=>x>=0&&x<=(i===3?1:255))?[r,g,b,a]:null;
 };
 const over=(front,back)=>{
  const a=front[3]+back[3]*(1-front[3]);
  return a?[...front.slice(0,3).map((v,i)=>(v*front[3]+back[i]*back[3]*(1-front[3]))/a),a]:[0,0,0,0];
 };
 const luminance=c=>c.slice(0,3).map(v=>{const x=v/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
 const ratio=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
 const styles=new WeakMap();
 const css=el=>{if(!styles.has(el))styles.set(el,getComputedStyle(el));return styles.get(el);};
 const complicated=s=>s.opacity!=='1'||s.mixBlendMode!=='normal'||s.filter!=='none'||
  (s.backdropFilter&&s.backdropFilter!=='none')||s.textShadow!=='none';
 function background(el){
  const layers=[];let opaque=false,base=null;
  for(let node=el;node;node=node.parentElement){
   const s=css(node);
   if(complicated(s))return {reason:'composited-effect'};
   if(opaque)continue; // outer opacity/filter still matters, but not outer colors
   if(s.backgroundImage!=='none')return {reason:'image-or-gradient'};
   const c=parse(s.backgroundColor);if(!c)return {reason:'unsupported-color'};
   if(c[3]===1){base=c;opaque=true;}else layers.push(c);
  }
  if(!base)return {reason:'no-known-opaque-base'};
  for(const layer of layers.reverse())base=over(layer,base);
  return {color:base};
 }
 const report={checked:0,pass:0,fail:0,unresolved:0,exempt:0,truncated:false,unresolvedReasons:{},failExamples:[],unresolvedExamples:[],svgElements:0};
 const store=(el,kind,status,details)=>{
  const examples=status==='fail'?report.failExamples:report.unresolvedExamples;
  if(examples.length>=exampleLimit)return;
  // Only known structural class tokens: no text, dynamic IDs or dataset values.
  const classes=[...el.classList].filter(s=>/^fy-[a-z-]{1,60}$/.test(s)).slice(0,4);
  examples.push({tag:el.tagName.toLowerCase(),classes,kind,status,...details});
 };
 function assess(el,kind,s){
  if(el.matches(':disabled')||el.closest('[inert]')){report.exempt++;return;}
  report.checked++;
  const bg=background(el),fg=parse(s.webkitTextFillColor||s.color);
  const reason=bg.reason||(!fg?'unsupported-text-color':fg[3]===0?'transparent-text':complicated(s)?'composited-effect':null);
  if(reason){report.unresolved++;report.unresolvedReasons[reason]=(report.unresolvedReasons[reason]||0)+1;store(el,kind,'unresolved',{reason});return;}
  const size=parseFloat(s.fontSize),weight=parseInt(s.fontWeight,10);
  const threshold=size>=24||size>=18.6667&&weight>=700?3:4.5;
  const actual=ratio(over(fg,bg.color),bg.color),rounded=Math.round(actual*1000)/1000;
  if(actual>=threshold)report.pass++;
  else{report.fail++;store(el,kind,'fail',{ratio:rounded,threshold,foreground:fg,background:bg.color,fontSize:size,fontWeight:weight});}
 }
 const all=document.querySelectorAll('body *');
 report.truncated=all.length>limit;report.elementsVisited=Math.min(all.length,limit);
 for(let i=0;i<report.elementsVisited;i++){
  const el=all[i],s=css(el),rect=el.getBoundingClientRect();
  if(!rect.width||!rect.height||s.visibility!=='visible'||s.display==='none'||s.opacity==='0')continue;
  if(el.namespaceURI!=='http://www.w3.org/1999/xhtml'){if(el.tagName.toLowerCase()==='svg')report.svgElements++;continue;} // charts require separate visual review
  if([...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))assess(el,'text',s);
  if(el.matches('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select')){
   if(el.matches('input,textarea')&&!el.value&&el.hasAttribute('placeholder'))assess(el,'placeholder',getComputedStyle(el,'::placeholder'));
   else if(el.matches('select')||el.value)assess(el,'control',s);
  }
 }
 return report;
}
module.exports={collectTextContrast};
