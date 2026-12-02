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
 // Keep the original conservative counts, then assess bounds for profiles that
 // used to be unknown. No text, data attributes, URLs, screenshots or HTML.
 const profiles=new Map();
 const structure=node=>[node.localName,...[...node.classList].filter(x=>/^fy-[a-z-]{1,60}$/.test(x)).slice(0,4)].join('.');
 function imageDescription(value){
  if(value==='none')return null;
  // Serialized colors/angles are safe. Images, element references, custom
  // color-space expressions and URLs are neither recorded nor evaluated.
  if(!/^(?:linear|radial|conic)-gradient\(/.test(value)||/url\(|var\(|image\(|["'#\\]/i.test(value))return 'other-image';
  return value.slice(0,450);
 }
 function gradientRange(image){
  if(!image||!/^linear-gradient\(/.test(image)||image.match(/gradient\(/g).length!==1)return null;
  const stops=[...image.matchAll(/rgb\([\d.,\s]+\)/g)].map(m=>parse(m[0]));
  // Restrict to legacy opaque sRGB stops and simple serialized stop offsets.
  const shape=image.slice('linear-gradient('.length,-1).replace(/rgb\([\d.,\s]+\)/g,'C');
  if(!/^(?:(?:-?[\d.]+deg|to (?:left|right|top|bottom)(?: (?:left|right|top|bottom))?),\s*)?C(?: -?[\d.]+%)?(?:,\s*C(?: -?[\d.]+%)?)+$/.test(shape)||
     stops.length<2||stops.some(c=>!c||c[3]!==1))return null;
  return [Math.min,Math.max].map(fn=>[0,1,2].map(i=>fn(...stops.map(c=>c[i]))).concat(1));
 }
 function addProfile(el,kind,s,originalReason){
  const fg=parse(kind==='svg-text'?s.fill:s.webkitTextFillColor||s.color);
  const size=parseFloat(s.fontSize),weight=parseInt(s.fontWeight,10),threshold=size>=24||size>=18.6667&&weight>=700?3:4.5;
  const layers=[],signature=[],obstacles=[];
  let bounds=null,base='unknown';
  for(let node=el;node;node=node.parentElement){
   const style=css(node),color=parse(style.backgroundColor),image=imageDescription(style.backgroundImage);
   const effects=[];
   if(style.opacity!=='1')effects.push('opacity '+style.opacity);
   if(style.filter!=='none')effects.push('filter');
   if(style.mixBlendMode!=='normal')effects.push('blend');
   if(style.textShadow!=='none')effects.push('text-shadow');
   const filteredBackdrop=style.backdropFilter&&style.backdropFilter!=='none';
   if(style.backgroundBlendMode!=='normal')effects.push('background-blending');
   if(style.backgroundClip==='text')effects.push('background-clipped-to-ink');
   if(effects.length)obstacles.push(...effects);
   if(effects.length||!bounds&&(image||color?.[3]>0||filteredBackdrop))signature.push({node:structure(node),color,image,effects,filteredBackdrop:!!filteredBackdrop});
   if(bounds||base==='complex')continue;
   if(image){
    bounds=gradientRange(image);
    base=bounds?'opaque-gradient':'complex';
   }else if(color?.[3]===1){
    bounds=[color,color];base='opaque-solid';
   }else if(filteredBackdrop&&color){
    // The filtered backdrop may be any sRGB color. Bound all of them,
    // including the alpha of the layer actually painted on top of it.
    bounds=[[0,0,0,1],[255,255,255,1]].map(c=>over(color,c));base='bounded-filtered-backdrop';
   }else if(color?.[3]>0)layers.push(color);
  }
  if(kind==='svg-text')obstacles.push('svg-paint-order');
  let status='unresolved',minRatio=null,maxRatio=null;
  if(bounds&&obstacles.length===0&&fg?.[3]===1){
   for(const layer of layers.reverse())bounds=bounds.map(c=>over(layer,c));
   const lo=luminance(bounds[0]),hi=luminance(bounds[1]),ink=luminance(fg);
   const range=bounds.map(c=>ratio(fg,c));
   const worst=ink>=lo&&ink<=hi?1:Math.min(...range),best=Math.max(...range);
   status=worst>=threshold?'pass':best<threshold?'fail':'unresolved';
   minRatio=Math.round(worst*1000)/1000;maxRatio=Math.round(best*1000)/1000;
  }
  const meta={node:structure(el),kind,originalReason,foreground:fg,threshold,base,
   obstacles:[...new Set(obstacles)],layers:signature,status,minRatio,maxRatio};
  const key=JSON.stringify(meta),prior=profiles.get(key);
  if(prior)prior.count++;else profiles.set(key,{...meta,count:1});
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
  if(reason){addProfile(el,kind,s,reason);report.unresolved++;report.unresolvedReasons[reason]=(report.unresolvedReasons[reason]||0)+1;store(el,kind,'unresolved',{reason});return;}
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
  if(el.namespaceURI!=='http://www.w3.org/1999/xhtml'){if(el.localName==='svg')report.svgElements++;
   if(['text','tspan','textPath'].includes(el.localName)&&[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))addProfile(el,'svg-text',s,'svg-paint');
   continue;} // charts require separate visual review
  if([...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))assess(el,'text',s);
  if(el.matches('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select')){
   if(el.matches('input,textarea')&&!el.value&&el.hasAttribute('placeholder'))assess(el,'placeholder',getComputedStyle(el,'::placeholder'));
   else if(el.matches('select')||el.value)assess(el,'control',s);
  }
 }
 report.surfaceProfiles=[...profiles.values()];
 return report;
}
module.exports={collectTextContrast};
