import test from 'node:test';
import assert from 'node:assert/strict';
import {scanStatusRows} from '../public/nova/phoenix-card-readouts.mjs';
import {dailyEmptyReceipt} from '../public/nova/pool-receipt.mjs';

const day='2026-03-11', scannedAt=Date.parse(day+'T16:00:00+08:00');
const pools=[['trendScan','trendScan',2289,30],['steadyUp','steadyUp',66,12],['ztPre','ztpre',4612,20]];
function state([key,id,total,limit],empty=false) {
  const n=empty?0:total, shown=empty?0:limit;
  const codes=Array.from({length:shown},(_,i)=>String(600000+i));
  const publication={scannedAt,codes,screened:n,scanned:n+2,excluded:2,unjudged:0,
    n:100,ver:2,model:'a'.repeat(64),skipped:{trJunk:2},reasons:[{key:'trJunk',count:2,label:'已剔除'}]};
  return {
    marketClock:{day},dailyPoolRuns:{[key]:empty?'empty':'unconfirmed'},
    [key]:codes.map(code=>({code,trendScannedAt:scannedAt,researchEvidence:{tradeDate:day}})),
    [key+'Basis']:{day,expect:day,stale:false,totalN:n+2,freshN:n+2,publication},
    ...(key==='steadyUp'?{}:{[key+'Prog']:{ok:true,total:n,scanned:n+2,t:scannedAt+1}}),
    taskState:{[id]:{ok:true,n,t:scannedAt+1,done:empty?'empty':'yield'}},outN:{[id]:{n,shown}}
  };
}

for (const [index,pool] of pools.entries()) {
  const [key,id,total,shown]=pool;
  const read=s=>scanStatusRows(s)[index][1];
  test(key+' reports the screened total separately from the returned list',()=>{
    const s=state(pool);
    assert.match(read(s),new RegExp('结果 '+total+' 只 · 列出前 '+shown+' 只 · 状态 上轮完成'));
    assert.match(read({...s,staleState:{[key]:{kind:'held'}}}),/结果 未判定/);
    assert.match(read({...s,marketClock:{day:'2026-03-12'}}),/结果 未判定/);
    s.taskState[id].n=shown;
    assert.match(read(s),/结果 未判定/);
    s.taskState[id].n=total;
    s[key][0].trendScannedAt--;
    assert.match(read(s),/结果 未判定/);
  });
  test(key+' cannot promote a retained board or failed task to a successful result',()=>{
    const s=state(pool);
    s.taskState[id]={ok:false,done:'fail',n:key==='steadyUp'?null:total,error:'扫描失败 token=PRIVATE'};
    if(s[key+'Prog'])s[key+'Prog']={ok:false,total:null,error:'扫描失败'};
    const line=read(s);
    assert.match(line,new RegExp('结果 未判定 · 保留列表 '+shown+' 只 · 状态 上轮失败'));
    assert.doesNotMatch(line,/扫描失败|PRIVATE|结果 \d+ 只|上轮完成/);
    s.dailyPoolRuns[key]='computing';
    assert.match(read(s),/扫描中/);
    assert.doesNotMatch(read(s),/结果 \d+ 只|上轮失败/);
  });
  test(key+' requires a complete empty receipt for this session, distinct from no run or no data',()=>{
    const s=state(pool,true);
    assert.equal(dailyEmptyReceipt(s,key)?.count,0);
    assert.match(read(s),/结果 0 只 · 状态 上轮完成/);
    assert.match(read({...s,closeSession:{day},marketClock:{day:'2026-03-12'}}),/结果 0 只/);
    assert.match(read({[key]:[],dailyPoolRuns:{[key]:'not-run'}}),/结果 未判定 · 状态 未运行/);
    for (const patch of [
      {},{[key]:[]},{...s,[key]:undefined},{...s,marketClock:null},{...s,freezeUnavailable:true},
      {...s,closeSession:{day:'2026-03-12'}},{...s,dailyPoolRuns:{[key]:'unconfirmed'}},
      {...s,taskState:{[id]:{ok:false,done:'fail',n:0}}},{...s,outN:{}},
      {...s,[key+'Basis']:{...s[key+'Basis'],stale:true}},
      {...s,[key+'Basis']:{...s[key+'Basis'],freshN:1}}
    ]) assert.match(read(patch),/结果 未判定/);
  });
}
