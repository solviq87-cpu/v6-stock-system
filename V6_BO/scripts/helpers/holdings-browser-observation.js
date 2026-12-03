'use strict';
// Serialized by Playwright into the fixture page. Keep this function closed
// over no Node state: it observes one route's declared-view GETs, not old reads
// or user mutations which happen to share the same pathname.
function holdingsReadCalls(scope){
 return window.calls.filter(call=>{
  if(call.routeEpoch!==scope.routeEpoch||call.id<=scope.afterId||call.method!=='GET')return false;
  const url=new URL(call.path,location.origin);
  return url.pathname==='/api/holdings'&&url.searchParams.get('view')==='declared';
 }).map(call=>({id:call.id,outcome:call.outcome}));
}
module.exports={holdingsReadCalls};
