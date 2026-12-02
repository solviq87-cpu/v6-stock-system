// Presentation-only keyboard occlusion detection. Never alter zoom or prevent
// native browser scrolling. Geometry is in CSS pixels, not device model offsets.
export function keyboardViewport({mobile,editable,layoutHeight,baselineHeight,visibleHeight,offsetTop=0,scale=1}={}){
 if(!mobile||!editable||![layoutHeight,visibleHeight,offsetTop,scale].every(Number.isFinite)||
    layoutHeight<=0||visibleHeight<=0||offsetTop<0||Math.abs(scale-1)>.02)return null;
 const top=Math.min(layoutHeight,offsetTop),height=Math.min(visibleHeight,layoutHeight-top);
 if(height<=0)return null;
 const overlap=Math.max(0,layoutHeight-top-height);
 const resized=Number.isFinite(baselineHeight)?Math.max(0,baselineHeight-layoutHeight):0;
 // Ignore ordinary browser chrome changes and pinch zoom. Android may resize
 // the layout viewport, while Safari can leave it behind the soft keyboard.
 if(overlap<96&&resized<96)return null;
 return {top,height,inset:overlap};
}
export function attachMobileViewport(win=window,doc=document){
 // Embedded readers and partial browser environments may omit viewport APIs.
 // This optional presentation enhancement must never prevent app startup.
 if(!doc?.documentElement||typeof win?.matchMedia!=='function'||typeof win.requestAnimationFrame!=='function'||typeof win.cancelAnimationFrame!=='function')return ()=>{};
 const root=doc.documentElement,viewport=win.visualViewport;
 const media=win.matchMedia('(max-width:820px), (max-width:1024px) and (pointer:coarse)');
 const editable=()=>{const node=doc.activeElement;return !!node&&!node.disabled&&!node.readOnly&&
   (node.matches?.('textarea,input:not([type]),input:is([type=text],[type=search],[type=password],[type=email],[type=url],[type=tel],[type=number])')||node.isContentEditable===true);};
 let width=root.clientWidth,baseline=root.clientHeight,queued=null,stopped=false;
 const clear=()=>{delete root.dataset.fyKeyboard;for(const key of ['--fy-visible-top','--fy-visible-height','--fy-keyboard-inset'])root.style.removeProperty(key);};
 function sync(){
  queued=null;if(stopped)return;
  const focused=editable(),layoutHeight=root.clientHeight;
  if(root.clientWidth!==width){width=root.clientWidth;baseline=layoutHeight;}
  if(!focused||!media.matches)baseline=layoutHeight;
  const v=keyboardViewport({mobile:media.matches,editable:focused,layoutHeight,baselineHeight:baseline,
    visibleHeight:viewport?.height??layoutHeight,offsetTop:viewport?.offsetTop??0,scale:viewport?.scale??1});
  if(!v){clear();return;}
  root.dataset.fyKeyboard='open';
  root.style.setProperty('--fy-visible-top',v.top+'px');
  root.style.setProperty('--fy-visible-height',v.height+'px');
  root.style.setProperty('--fy-keyboard-inset',v.inset+'px');
 }
 function schedule(){if(!stopped&&queued===null)queued=win.requestAnimationFrame(sync);}
 const registrations=[[win,'resize'],[doc,'focusin'],[doc,'focusout'],[viewport,'resize'],[viewport,'scroll']];
 for(const [target,event] of registrations)target?.addEventListener(event,schedule);
 sync();
 return ()=>{stopped=true;if(queued!==null)win.cancelAnimationFrame(queued);for(const [target,event] of registrations)target?.removeEventListener(event,schedule);clear();};
}
