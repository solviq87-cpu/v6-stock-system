"""Actual wall-clock operation of two local Node workers. Zero network calls."""
import json,tempfile,subprocess,hashlib,datetime,socket,sys,os
from pathlib import Path
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'},'execute via unshare -Urn'
base=Path(sys.argv[1]).resolve();source=base/'V6_BO/src/core/market-request-governor.js'
js=r"""
const {marketRequests:g}=require(process.argv[1]);
const i=Number(process.argv[2]);
const aliases=[['qt.gtimg.cn','web.ifzq.gtimg.cn'],['push2.eastmoney.com','push2his.eastmoney.com'],['hq.sinajs.cn','finance.sina.com.cn'],['www.10jqka.com.cn','quantapi.51ifind.com']];
async function check(pair){
 const host=pair[i],target='https://'+host+'/',out=[];
 for(let round=1;round<=2;round++){
  const requested=Date.now();
  try{
   const entered=await g.run(target,()=>Date.now());
   const {provider,lastStartAt,stateUnavailable}=g.state(target);
   out.push({worker:i,host,round,provider,requested,lastStartAt,entered,stateUnavailable});
  }catch(e){out.push({worker:i,host,round,requested,error:e.code||e.name});}
 }
 return out;
}
Promise.all(aliases.map(check)).then(r=>console.log(JSON.stringify(r.flat())));
"""
with tempfile.TemporaryDirectory() as d:
 env={'PATH':os.environ['PATH'],'HOME':d,'V6_MARKET_REQUEST_STATE_DIR':d}
 start=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds')
 ps=[subprocess.Popen(['node','-e',js,str(source),str(i)],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE) for i in range(2)]
 try:vals=[p.communicate(timeout=35) for p in ps]
 finally:
  for p in ps:
   if p.poll() is None:p.kill();p.wait()
 end=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds')
assert all(p.returncode==0 for p in ps)
out=[q for data,err in vals for q in json.loads(data)]
assert len(out)==16 and all('error' not in r for r in out),out
families={}
for key in sorted({r['provider'] for r in out}):
 rows=sorted((r for r in out if r['provider']==key),key=lambda r:r['entered'])
 assert len(rows)==4
 gaps=lambda k:[v[k]-p[k] for p,v in zip(rows,rows[1:])]
 families[key]=dict(operations=rows,recordedStartGapsMs=gaps('lastStartAt'),callbackGapsMs=gaps('entered'))
print(json.dumps(dict(start=start,end=end,sha256=hashlib.sha256(source.read_bytes()).hexdigest(),node=subprocess.check_output(['node','-v']).decode().strip(),processes=2,networkRequests=0,families=families,scope='Original default singleton with isolated shared state. Each task reads Date.now() and returns immediately. Callback arrival and internal admission clocks are kept separate. No transport, private credential, external quota or billing event.'),indent=2))
