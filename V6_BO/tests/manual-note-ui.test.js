'use strict';

const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../public/nova/operations.js'),'utf8');
const start=source.indexOf('function messageComposer(ctx) {'),end=source.indexOf('\n// Load editor-only state',start);
assert.ok(start>=0&&end>start);
function fixture(response){
  const f={calls:[],preview:null};
  const deps={editor:()=>true,privateView(){},el:()=>({append(){}}),input(){},select(){},field(){},toggle(){},
    form:(_title,_description,_fields,_label,submit)=>{f.submit=submit;},
    review:(_ctx,_host,title,description,run)=>{f.preview={title,description,run};},
    mutation:async(_ctx,url,body)=>{f.calls.push({url,body});if(response instanceof Error)throw response;return response;}};
  const composer=new Function(...Object.keys(deps),source.slice(start,end)+'\nreturn messageComposer;')(...Object.values(deps));
  composer({role:'edit',api:async(url,options)=>{f.calls.push({url,...options});if(response instanceof Error)throw response;return response;}});
  f.open=()=>f.submit(new Map([['title','原标题'],['text','原正文']]));return f;
}

test('manual composer previews exact private content and displays a queued receipt without a delivery claim',async()=>{
  const f=fixture({ok:true,status:'queued',gatewayAccepted:null,receiverConfirmed:false});await f.open();
  assert.equal(f.calls.length,0);assert.equal(f.preview.title,'发送到本人私密飞书');assert.equal(f.preview.description,'原标题\n\n原正文');
  const response=await f.preview.run();assert.equal(f.calls.length,1);assert.equal(f.calls[0].body.private,true);
  assert.equal(f.calls[0].body.force,false);assert.match(response.msg,/已排队.*尚未确认网关受理/);
  assert.doesNotMatch(response.msg,/已送达|发送成功/);
});

test('manual composer keeps a definite blocked response visible instead of claiming a successful submission',async()=>{
  const f=fixture({ok:false,status:'blocked',error:'通知总开关已暂停'});await f.open();
  await assert.rejects(f.preview.run(),/通知总开关已暂停/);assert.equal(f.calls.length,1);
});

test('an already-known gateway acceptance is shown without upgrading it to a phone receipt',async()=>{
  const f=fixture({ok:true,status:'accepted',gatewayAccepted:true,receiverConfirmed:false});await f.open();
  const result=await f.preview.run();assert.match(result.msg,/网关已受理.*手机实际接收仍待确认/);
  assert.equal(f.calls.length,1);assert.doesNotMatch(result.msg,/已送达|手机.*已收到/);
});

test('lost or ambiguous manual-note responses close the send confirmation with no automatic resend',async()=>{
  for(const response of [new Error('network disconnected'),undefined,{ok:true},{ok:true,status:'queued',gatewayAccepted:true}]){
    const f=fixture(response);await f.open();const result=await f.preview.run();
    assert.match(result.msg,/状态待核对.*勿重复发送/);
    await f.preview.run();assert.equal(f.calls.length,1);
  }
});

test('the same manual confirmation cannot resend after known rejection or duplicate activation',async()=>{
  const failure=Object.assign(new Error('blocked'),{body:{ok:false,status:'rejected'}});
  const f=fixture(failure);await f.open();
  const [first,second]=await Promise.all([f.preview.run(),f.preview.run()]);
  assert.match(first.msg,/网关已拒绝/);assert.match(second.msg,/勿重复发送/);
  assert.equal(f.calls.length,1);
});
