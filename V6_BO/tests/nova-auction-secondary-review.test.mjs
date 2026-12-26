import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {auctionCardRow,arMinutes,arFollowup,arAggregate} from '../public/nova/auction-review-summary.mjs';

const stamp=Date.parse('2026-12-21T09:27:00+08:00');
const primary={date:'20261221',code:'600000',name:'主档对照',score:47,auctionPct:4,
  why:['竞价4%黄金区'],reviewScope:'opening',auctionSignalEvidence:{status:'observed-unverified',
   phase:3,price:10.4,source:'eastmoney',receivedAt:stamp-22000,observedAt:stamp,recordedAt:stamp},
  outcome:{date:'20261222',pending:false,sigClose:10,close:9.9,highPct:0.01,closePct:-0.01,nd_p3:false,nd_limit:false}};
const secondary={...primary,code:'600001',name:'观察对照',tier:'sub',score:null,
  why:['次强档：竞价温和高开留档（漏网学习）'],risk:['保留风险说明'],
  outcome:{...primary.outcome,close:11,highPct:0.1,closePct:0.1,nd_p3:true,nd_limit:true}};
function h(tag,attrs,...children){
 return {tag,attrs,append(...more){children.push(...more)},
  get text(){return children.flat().filter(Boolean).map(x=>x.text??x).join(' ')}};
}
test('C04 labels sub-tier history before opening its detail without changing the archive, identity or measured T+1',()=>{
 const source=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
 const start=source.indexOf('function renderAuctionRows()'),end=source.indexOf('\nrenderAuctionRows();',start);
 assert.ok(start>0&&end>start);
 const held=structuredClone(secondary),row=auctionCardRow(secondary);
 assert.equal(row.code,'600001');assert.equal(row.name,'观察对照');assert.equal(row.nextPct,10);
 assert.deepEqual(secondary,held);
 const render=item=>{
  const tbody={};
  runInNewContext(source.slice(start,end)+'\nrenderAuctionRows();',{AUCTION:[item],$:()=>tbody,
    esc:String,isLive:()=>true,pctCls:()=>'',fmtPrice:String,fmtPct:String});
  return tbody.innerHTML;
 };
 const research=render(row),regular=render(auctionCardRow(primary));
 assert.match(research,/次强档/);assert.match(research,/研究/);
 assert.doesNotMatch(research,/冻结信号|入选依据/);
 assert.match(regular,/冻结信号/);assert.doesNotMatch(regular,/次强档/);
});
test('secondary archive retains observations and risks without claiming admission, even if quote time is unknown',()=>{
 for(const reviewScope of ['opening','unknown']){
  const detail=arMinutes(h,{signal:secondary,reviewScope},String).text;
  assert.match(detail,/次强档/);assert.match(detail,/仅供研究/);assert.doesNotMatch(detail,/入选依据/);
  if(reviewScope==='opening'){
   assert.match(detail,/留档说明/);assert.match(detail,/保留风险说明/);
  }
 }
 const detail=arMinutes(h,{signal:primary,reviewScope:'opening'},String).text;
 assert.match(detail,/入选依据/);assert.doesNotMatch(detail,/次强档/);
 const followup=arFollowup(h,secondary,{status:'unknown',reason:'same-day-required'},String);
 assert.match(followup.text,/次强档/);assert.match(followup.text,/缺少同日行情批次/);
});
test('a later touch on a sub-tier observation cannot turn the primary miss into a hit',()=>{
 const report=arAggregate([primary,secondary]);
 assert.match(report,/次强档另列 1 条/);
 assert.match(report,/\(0\/1\)/);assert.doesNotMatch(report,/\(1\/2\)/);
});
