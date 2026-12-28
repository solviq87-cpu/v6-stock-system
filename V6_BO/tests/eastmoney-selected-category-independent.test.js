"use strict";
const assert=require("node:assert/strict"), test=require("node:test");
const {fetchEastmoneyCurrentBoards:fetchBoards}=require("../src/core/eastmoney-current-board-members");
const NOW=Date.parse("2026-12-25T10:00:00+08:00");
const page=(diff,total=diff.length)=>({raw:JSON.stringify({rc:0,data:{diff,total}})});
const board=i=>({f12:"BK"+(1000+i),f14:"测试行业"+i,f3:1,f124:NOW/1000});
test("partial selected categories cannot freeze a daily quote; other categories are independent",async()=>{
  for(const tag of ["unrelated","missing","conflict","changed"]){
    const requestJson=async target=>{
      const u=new URL(target), fs=u.searchParams.get("fs");
      if(!fs)return {raw:JSON.stringify({rc:0,data:{code:"BK1000",market:90,klines:[]}})};
      if(fs.startsWith("b:"))return page([{f12:"600001",f13:1}]);
      if(fs.includes("t:3"))return page([board(200)],tag==="unrelated"?2:1);
      if(u.searchParams.get("pn")==="1")return page(Array.from({length:100},(_,i)=>board(i)),101);
      if(tag==="missing")return page([],101);
      if(tag==="conflict")return page([{...board(0),f14:"冲突行业",f3:-4}],101);
      return page([board(100)],tag==="changed"?102:101);
    };
    const result=await fetchBoards({boards:[{category:"industry",code:"BK1000"}]},{now:NOW,requestJson});
    assert.equal(result.catalogue.complete,false);
    assert.equal(result.boards[0].membershipComplete,true);
    assert.equal(result.dailyHistoryEligible,tag==="unrelated");
    assert.equal(result.classificationVersion===null,tag!=="unrelated");
  }
});
