'use strict';

function compareTrend(a,b){
 return ((b.trendScore||0)-(a.trendScore||0))||((b.fund3dSum||0)-(a.fund3dSum||0));
}
function capPref(v){
 if(v==null)return 1;
 if(v>=50&&v<=300)return 4;
 if(v>300&&v<=800)return 3;
 if(v>800&&v<=2000)return 2;
 return 0;
}
function smallYangBoard(rows){
 const rejected={bank:0,volatile:0,capital:0};
 const items=rows.filter(x=>{
  if(/银行/.test(x.sector||'')||/银行/.test(x.name||''))rejected.bank++;
  else if(x.jumpy)rejected.volatile++;
  else if(x.capOk===false||x.capYi!=null&&x.capYi<50)rejected.capital++;
  else return true;
  return false;
 });
 items.sort((a,b)=>capPref(b.capYi)-capPref(a.capYi)||b.runMax-a.runMax||(a.capYi||9e9)-(b.capYi||9e9));
 return {rejected,items};
}
module.exports={compareTrend,smallYangBoard};
