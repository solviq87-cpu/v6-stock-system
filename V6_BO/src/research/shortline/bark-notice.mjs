// The provider receives only a device key and a generic research inbox prompt.
export function barkKey(value){
  if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{8,128}$/.test(value))throw Error('请输入 Bark 设备密钥');
  return value;
}

export async function sendBarkNotice(key,request=fetch){
  const response=await request('https://api.day.app/push',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({device_key:barkKey(key),title:'绯曜研究提醒',body:'请登录绯曜，在短线研究的通知设置中查看最新复盘与提醒。'})
  });
  if(!response.ok){
    await response.body?.cancel();
    return response.status;
  }
  const reader=response.body?.getReader();
  if(!reader)return 0;
  let size=0;
  const parts=[];
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>4096){await reader.cancel();return 0;}
      parts.push(value);
    }
    const receipt=JSON.parse(Buffer.concat(parts).toString('utf8'));
    return receipt?.code===200?response.status:0;
  }finally{reader.releaseLock();}
}
