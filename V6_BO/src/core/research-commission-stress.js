'use strict';
const {validateFeeSchedules}=require('./trading-fees');
function doubleCommission(schedules){
 validateFeeSchedules(schedules);
 // With a dated schedule the ledger ignores the flat commission. Create a
 // separately named research scenario instead of silently omitting stress.
 // Keep the original effective dates, taxes, transfer charges and time gates.
 const stressedFees=schedules?.map(row=>({...row,version:row.version+':research-commission-x2',
  source:'derived-research-stress',feeBps:row.feeBps*2,minFee:row.minFee*2}))??null;
 if(stressedFees)try{validateFeeSchedules(stressedFees);}catch{throw Error('两倍佣金压力情景超出原费用配置范围，拒绝静默截断');}
 return stressedFees;
}
module.exports={doubleCommission};
