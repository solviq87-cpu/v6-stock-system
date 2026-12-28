const fs=require('fs'),path=require('path');
const base=path.resolve('tests/news-final-recommendation-gate.test.js');
const s=fs.readFileSync(base,'utf8');
// Reuse only the isolated harness from the native test, no test changes.
const f=new Function('require',s.slice(0,s.indexOf("\ntest('"))+'\nreturn fixture;')(require('module').createRequire(base));
(async()=>{
 let missed=0;
 for(const mode of ['plain-empty','explicit-ok-empty','failure-empty','fail-one','failure-rows','ok','other','bad-shape','timeout']){
  const cleanup=[],x=f({after:fn=>cleanup.push(fn)});
  try{
   const negative=x.raw();
   x.c.fetchNewsPage=async col=>{
    if(mode==='timeout'&&col===104)throw Error('timeout');
    const rows=mode==='ok'||mode==='failure-rows'||mode==='other'?[negative]:[];
    if(mode==='bad-shape')return {data:{}};
    if(mode==='plain-empty')return {data:{fastNewsList:[]}};
    return {success:!mode.startsWith('failure')&&!(mode==='fail-one'&&col===104),data:{fastNewsList:rows}};
   };
   await x.c.refreshNews();
   const v=x.c.reviewRecommendationNews(x.row({code:mode==='other'||mode==='failure-rows'?'600000':'000001'}));
   const expected=['plain-empty','explicit-ok-empty','other'].includes(mode)?'available':mode==='ok'?'blocked':'unknown';
   const ok=v.status===expected&&v.canRecommend===(expected==='available')&&!x.sends.length;
   console.log(JSON.stringify({mode,status:v.status,canRecommend:v.canRecommend,expected,ok,memorySends:x.sends.length}));if(!ok)missed++;
  }finally{cleanup.forEach(fn=>fn())}
 }
 process.exitCode=Number(missed>0)
})();
