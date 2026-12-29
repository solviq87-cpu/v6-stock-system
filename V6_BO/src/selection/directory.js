'use strict';
// Original POOL_DEFS labels and opportunityPoolGroups. The server owns
// membership. Clients neither recompute nor reinterpret an empty set.
const directory=[
 {id:'ranked',label:'系统精选',group:'精选与扫描'},
 {id:'quant',label:'量化发现',group:'精选与扫描'},
 {id:'auction',label:'竞价引力',group:'盘中与短线'},
 {id:'intraday',label:'盘中动量',group:'盘中与短线'},
 {id:'relay-first',label:'一进二',group:'连板接力'},
 {id:'relay-second',label:'二进三',group:'连板接力'},
 {id:'relay-next',label:'连板接力',group:'连板接力'},
 {id:'movement',label:'异动轨迹',group:'盘中与短线'},
 {id:'conditions',label:'十四条件',group:'精选与扫描'},
 {id:'focused',label:'重点跟踪',group:'盘中与短线'},
 {id:'matches',label:'全部命中',group:'精选与扫描'},
 {id:'trend',label:'趋势轨道',group:'趋势形态'},
 {id:'ztpre',label:'形态前沿',group:'趋势形态'},
 {id:'scan',label:'全市场扫描',group:'精选与扫描'},
 {id:'steady',label:'稳态上行',group:'趋势形态'},
 {id:'smallyang',label:'小阳线',group:'趋势形态'},
 {id:'pre',label:'蓄势池',group:'趋势形态'},
 {id:'buzhang',label:'补涨链',group:'连板接力'},
 {id:'limits',label:'涨停图谱',group:'连板接力'},
 {id:'wash',label:'洗盘观察',group:'趋势形态'},
 {id:'preseal',label:'封板前哨',group:'盘中与短线'},
 {id:'shortline',label:'短线信号',group:'盘中与短线'},
];
const restrictions=Object.freeze({canNotify:false,canRecommend:false,canTrade:false,learningEligible:false});
function empty(day,status='idle'){
 const reason={idle:'尚未扫描',running:'本批次尚未完成',expired:'批次过期，等待重新核验',error:'原始凭证或批次校验未通过'};
 return {ok:true,day,status,version:null,completedAt:null,...restrictions,plans:null,
  pools:directory.map(p=>({...p,day,status:['expired','error'].includes(status)?status:'unavailable',
   missing:[reason[status]||'等待原始数据'],count:null,items:[]}))};
}
module.exports={directory,restrictions,empty};
