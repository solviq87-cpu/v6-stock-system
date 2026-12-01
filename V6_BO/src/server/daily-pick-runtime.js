'use strict';
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {digest}=require('../core/research-workspace-store');
function createDailyPickRuntime({enabled,session,decision,job,collect,indices=()=>[],options,now=Date.now}){
 const attempts=new Map();
 let busy=false,lastKey=null,cursor='',lastSweep=0,prioritySlot=0;
 async function tick(){
  if(busy||!enabled())return;
  busy=true;
  try{
   const at=now(),s=session(at),active=s.openDay&&(s.minute>=570&&s.minute<690||s.minute>=780&&s.minute<897);
   if(active){
    const board=await decision();
    if(!enabled()||!board.sessionOpen)return;
    const key=digest([board.day,board.weather.status,board.ruleVersion,board.ruleFingerprint||null,board.scan,board.reviewStudy||null,board.cards.map(c=>[c.decisionId,c.reason,c.sharedQuoteGroups||[],(c.council?.views||[]).map(v=>[v.vote,v.missing])]),board.reviewControls]);
    if(key===lastKey)return;
    const result=await job({...options(),action:'daily-pick-freeze',board,guardWorkspaceWrite:true},{authorize:enabled});
    if(!result.ok)throw Error('当次选股尚未冻结');
    lastKey=key;
   }else if(at-lastSweep>=60000){
    const result=await job({...options(),action:'daily-pick-update',after:cursor,prioritySlot,through:aShareCalendarDate(at),indexSeries:indices(),guardWorkspaceWrite:true},{authorize:enabled});
    if(!result.ok)throw Error('到期观察尚未补齐');
    if(result.result.backlog)cursor=result.result.day||'';
    prioritySlot=(prioritySlot+1)%4;lastSweep=at;
    for(const [key,until] of attempts)if(until<=at)attempts.delete(key);
    const due=result.result.needed?.find(row=>!attempts.has(row.provider+'/'+row.symbol));
    if(due&&collect&&enabled()){
     attempts.set(due.provider+'/'+due.symbol,at+6*3600000);
     await collect(due);
    }
   }
  }finally{busy=false;}
 }
 return {tick};
}
module.exports={createDailyPickRuntime};
