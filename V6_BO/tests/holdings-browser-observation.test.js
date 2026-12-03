'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {holdingsReadCalls}=require('../scripts/helpers/holdings-browser-observation');
function read(calls,scope={routeEpoch:3,afterId:4}){
 const result=vm.runInNewContext('('+holdingsReadCalls.toString()+')(scope)',{window:{calls},scope,URL,location:{origin:'http://127.0.0.1'}});
 return JSON.parse(JSON.stringify(result));
}
test('holdings witness rejects old routes, earlier calls, writes and other views; query order remains compatible',()=>{
 const call={id:5,routeEpoch:3,path:'/api/holdings?view=declared',method:'GET',outcome:'fulfilled'};
 assert.deepEqual(read([
  {...call,id:1},{...call,routeEpoch:2},{...call,method:'POST'},
  {...call,path:'/api/holdings'},{...call,path:'/api/holdings?view=authority'},
  {...call,path:'/api/holdings/ops?view=declared'},
 ]),[],'cumulative pathname matches cannot manufacture a successful current read');
 assert.deepEqual(read([{...call,path:'/api/holdings?force=1&view=declared'}]),[{id:5,outcome:'fulfilled'}]);
});
test('holdings witness preserves pending/rejected outcomes instead of treating a request start as completion',()=>{
 const call={id:5,routeEpoch:3,path:'/api/holdings?view=declared',method:'GET',outcome:'pending'};
 assert.deepEqual(read([call]),[{id:5,outcome:'pending'}]);
 call.outcome='rejected';assert.deepEqual(read([call]),[{id:5,outcome:'rejected'}]);
 call.outcome='fulfilled';assert.deepEqual(read([call]),[{id:5,outcome:'fulfilled'}]);
});
