'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {createFixture}=require('./v6-studio-fixture');

// Private disposable mailbox only. The ordinary fixture still denies every
// external HTTP/HTTPS/fetch request; production never imports this helper.
async function createPrivateMailboxFixture(options={}){
  const source=options.serverSource??fs.readFileSync(path.resolve(__dirname,'../../server.js'),'utf8');
  // Both the authorized probe wrapper and the OTP queue reach this raw
  // provider. Keep their real authority checks and shared scheduling intact.
  const declaration='function feishuProbeSend(';
  const start=source.indexOf(declaration),end=source.indexOf('\n}',start);
  assert.equal(source.split(declaration).length,2,'one isolated provider anchor');
  assert.ok(start>=0&&end>start);
  const transport=`function feishuProbeSend(id, secret, text) {
    const code=/(?:确认码 |本次验证码：)([0-9]{6})/.exec(text)?.[1];
    if(code)fs.writeFileSync(path.join(__dirname,'qa-mailbox'),code,{mode:0o600});
    fs.appendFileSync(path.join(__dirname,'qa-mailbox-deliveries.jsonl'),JSON.stringify({
      at:Date.now(),kind:/授权码登录/.test(text)?'device-code':/确认码 /.test(text)?'candidate':/本次验证码：/.test(text)?'otp':'notice'
    })+'\\n',{mode:0o600});
    return Promise.resolve({ok:true,status:'accepted'});
  }`;
  const server=await createFixture({privateRoute:true,count:0,...options,
    serverSource:source.slice(0,start)+transport+source.slice(end+2)});
  const mailbox=path.join(server.tmp,'qa-mailbox');
  return {...server,
    readCode(){const value=fs.readFileSync(mailbox,'utf8');fs.unlinkSync(mailbox);return value;},
    readDeliveries(){
      const file=path.join(server.tmp,'qa-mailbox-deliveries.jsonl');
      return fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
    }
  };
}

// Anonymous OTP requests keep their original request cookie across status,
// code exchange and redemption, as the native browser does.
function createMailboxHttpClient(server){
  let cookie='';
  return {request(url,method='GET',body=null,token=''){
    return new Promise((resolve,reject)=>{
      const data=body===null?'':JSON.stringify(body);
      const req=http.request({hostname:'127.0.0.1',port:server.port,path:url,method,timeout:5000,
        headers:{...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{}),
          ...(cookie?{Cookie:cookie}:{}),...(token?{Authorization:'Bearer '+token}:{})}},res=>{
        const issued=res.headers['set-cookie'];
        if(issued?.length)cookie=issued.map(value=>value.split(';')[0]).join('; ');
        const chunks=[];res.on('data',data=>chunks.push(Buffer.from(data)));
        res.on('end',()=>{try{resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks).toString('utf8'))});}catch(error){reject(error);}});
      });
      req.once('error',reject);req.once('timeout',()=>req.destroy(Error('private mailbox HTTP timeout')));req.end(data);
    });
  }};
}

// Preserve the actual HTTP requester's cookie. Only the terminal provider
// is replaced above. Waiting for its receipt prevents stale-code reuse.
async function privateGrant(server, client, request, token=''){
  const {purpose,fp}=request;
  const start=server.readDeliveries().filter(d=>d.kind==='otp').length;
  const issued=await client.request('/api/lock/forgot','POST',request,token);
  assert.equal(issued.body.ok,true,'private OTP admitted: '+(issued.body.error || ''));
  const until=Date.now()+10000;
  let status;
  do {
    status=await client.request('/api/lock/otp-delivery','POST',{purpose,fp,ticket:issued.body.ticket},token);
    if(status.body.deliveryStatus!=='pending')break;
    await new Promise(resolve=>setTimeout(resolve,30));
  } while(Date.now()<until);
  assert.equal(status.body.deliveryStatus,'accepted');
  assert.equal(server.readDeliveries().filter(d=>d.kind==='otp').length,start+1,'exactly one private challenge');
  const reply=await client.request('/api/lock/verify-code','POST',
    {purpose,fp,ticket:issued.body.ticket,code:server.readCode()},token);
  assert.equal(reply.body.ok,true,'private grant for original requester');
  return reply.body.otpToken;
}
async function authorizeDevice(server,fp,password=server.password){
  const client=createMailboxHttpClient(server);
  const body={role:'edit',fp,password,name:fp};
  const first=await client.request('/api/lock/unlock','POST',body);
  assert.equal(first.body.code,'OTP_REQUIRED');
  const otpToken=await privateGrant(server,client,{purpose:'new-device',password,fp});
  const result=await client.request('/api/lock/unlock','POST',{...body,otpToken});
  assert.equal(result.body.ok,true,'verified device enrollment');
  return result.body;
}
module.exports={createPrivateMailboxFixture,createMailboxHttpClient,privateGrant,authorizeDevice};
