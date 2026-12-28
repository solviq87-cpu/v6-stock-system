import test from 'node:test';
import assert from 'node:assert/strict';
import {writeAccount,writeWatch} from '../public/nova/account-write.mjs';

const code='600276';
const writes=[
 ['持仓',ctx=>writeAccount(ctx,'/api/holdings',{action:'mute',code,muted:true},ctx.read),
  {ok:true,muted:true},{ok:true,items:[{code,muted:true}],summary:{count:1}}],
 ['模拟盘',ctx=>writeAccount(ctx,'/api/paper',{action:'toggle',account:'pool',expectedEnabled:false},ctx.read),
  {ok:true,enabled:true},{ok:true,paper:{pool:{enabled:true}}}],
 ['自选',ctx=>writeWatch(ctx,{code,enabled:false}),
  {ok:true,limit:20,items:[]},{ok:true,limit:20,items:[]}]
];
for(const [name,write,receipt,book] of writes){
 function fixture(){
  const session=new AbortController();
  const calls=[],wait=Promise.withResolvers();
  const read=async()=>{calls.push('GET');return book;};
  const api=async(_,{method})=>{
   if(method==='GET')return read();
   calls.push(method);
   return calls.length===1?wait.promise:receipt;
  };
  const page=()=>({role:'edit',signal:new AbortController().signal,sessionSignal:session.signal,api,read});
  return {calls,wait,session,page};
 }
 test(name+' 同一会话切换页面时只允许一次在途提交，核对完成后释放',async()=>{
  const {calls,wait,page}=fixture();
  const first=write(page());
  await assert.rejects(write(page()),/请勿重复操作/);
  assert.deepEqual(calls,['POST']);
  wait.resolve(receipt);
  await first;
  await write(page());
  assert.deepEqual(calls,['POST','GET','POST','GET']);
 });
 test(name+' 旧会话迟到回执不进入新会话回读，撤权后不再写入',async()=>{
  const {calls,wait,session,page}=fixture();
  const old=page(),first=write(old);
  session.abort();
  wait.resolve(receipt);
  await assert.rejects(first,/会话已失效/);
  await assert.rejects(write(old),/会话已失效/);
  assert.deepEqual(calls,['POST']);
 });
}
