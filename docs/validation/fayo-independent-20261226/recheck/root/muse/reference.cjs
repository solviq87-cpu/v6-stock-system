'use strict';
// Run offline only, in a disposable loopback namespace. The reference harness
// creates its own page and local UI fixture. Never open real accounts.
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
assert.deepEqual(Object.keys(os.networkInterfaces()),['lo']);
const file=path.resolve(process.argv[2],'V6_BO/scripts/ui-reference-browser-check.js');
const code=fs.readFileSync(file,'utf8');
const output=process.env.V6_UI_QA_DIR;
assert(output&&!fs.existsSync(path.join(output,'inspect.jsonl')));
const audit=f=>fs.appendFileSync(path.join(output,'inspect.jsonl'),JSON.stringify(f)+'\n');
audit({node:process.version,playwright:require('playwright/package.json').version,scriptHash:crypto.createHash('sha256').update(code).digest('hex')});
const loc="await page.locator('[data-vx-filter=\"bazi\"]').last().click();";
assert.equal(code.split(loc).length,2);
// Capture only geometric metadata and fixture class names, exercise ordinary
// scrolling and hit testing, then restore before the original filter action.
async function inspect(page,label,audit){
 const data=await page.evaluate(async()=>{
  const stats=[];
  const id=e=>[e.tagName,e.id,e.className?.baseVal||e.className].filter(x=>x&&typeof x==='string').join(' ');
  const clipped=[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1);
  const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
  for(const e of clipped){
   const before=e.getBoundingClientRect();let p=e.parentElement;const parents=[];
   while(p){const css=getComputedStyle(p);
    if(css.overflowX!=='visible')parents.push(p);
    p=p.parentElement;
   }
   const parent=parents.find(p=>/^(scroll|auto)$/.test(getComputedStyle(p).overflowX)&&p.scrollWidth>p.clientWidth);
   const report={node:id(e),left:before.left,right:before.right,width:before.width,parents:parents.map(p=>({id:id(p),mode:getComputedStyle(p).overflowX,visible:p.clientWidth,scroll:p.scrollWidth})),container:parent?id(parent):null};
   if(parent){
    const start=[scrollX,scrollY,parent.scrollLeft];
    parent.scrollIntoView({block:'center',behavior:'instant'});
    parent.scrollLeft+=Math.ceil(before.right-parent.getBoundingClientRect().right+2);await settle();
    const b=e.getBoundingClientRect(),pr=parent.getBoundingClientRect();
    report.scrolled=parent.scrollLeft-start[2];report.rightAfter=b.right;report.visible=b.right<=Math.min(innerWidth,pr.right)+1&&b.left>=Math.max(0,pr.left)-1;
    report.hit=e.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));
    parent.scrollLeft=start[2];window.scrollTo({top:start[1],left:start[0],behavior:'instant'});await settle();
   }
   stats.push(report);
  }
  return {width:innerWidth,documentWidth:document.documentElement.scrollWidth,stats};
 });
 audit({label,...data});
}
const injected=code.replace(loc,'await inspect(page,label,audit);'+loc);
vm.compileFunction(injected,['require','__dirname','inspect','audit'],{filename:file})(require,path.dirname(file),inspect,audit);
