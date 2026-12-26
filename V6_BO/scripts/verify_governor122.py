"""MD09/10. Exercise the real em.get admission and diagnostic path using loopback faults.
Controlled HTTP failures, a historical Tencent record and real cooldown clocks.
Optional --reference uses one original read after reopening. No live trading."""
import json,subprocess,sys,time
from pathlib import Path
from unittest.mock import patch
from verify_brief58 import local_pair,main
from verify_diag115 import stamp,expect

HARNESS=r"""
const fs=require('node:fs'),http=require('node:http'),https=require('node:https'),em=require('./em');
const wait=ms=>new Promise(done=>setTimeout(done,ms));
const touch=name=>fs.writeFileSync(name,'');
const until=async name=>{while(!fs.existsSync(name))await wait(40)};
const tx='https://qt.gtimg.cn/controlled-read',sina='https://hq.sinajs.cn/controlled-read';
const marks=[];
const server=http.createServer(async(req,res)=>{
  marks.push({path:req.url,at:Date.now()});
  if(req.url==='/limit'){res.writeHead(429,{'Retry-After':'90'});return res.end();}
  if(marks.filter(m=>m.path==='/history').length<=3){res.writeHead(503);return res.end();}
  touch('probing');
  await until('release-probe');
  res.end(fs.readFileSync('original.json'));
});
server.listen(0,'127.0.0.1',async()=>{
 const original=https.get;
 https.get=function(url,options,cb){
  if(url!==tx&&url!==sina)return original.apply(this,arguments);
  return http.get('http://127.0.0.1:'+server.address().port+(url===tx?'/history':'/limit'),cb);
 };
 try{
   await until('begin-read');
   const read=url=>em.get(url,25000).catch(e=>e.restrictionOrigin||e.message);
   const errors=[];
   for(let i=0;i<3;i++)errors.push(await read(tx));
   const blocked=await Promise.all(Array.from({length:8},()=>read(tx)));
   const limits=[await read(sina),await read(sina)];
   const circuit=em.backoffStats().marketRequests.find(x=>x.provider==='tencent').measurement.circuit;
   if(process.env.FAYO_VERIFY_REFERENCE==='1'){
     if(process.env.FAYO_VERIFY_PROXY)process.env.HTTPS_PROXY=process.env.FAYO_VERIFY_PROXY;
     fs.writeFileSync('ref-ready',JSON.stringify({marks,blocked,errors,limits}));
     return;
   }
   touch('held');
   await wait(Math.max(0,circuit.resumeAt-Date.now()+25));
   const recovered=await read(tx);
   fs.writeFileSync('exercise.json',JSON.stringify({errors,blocked,limits,marks,recovered}));
 }catch(e){fs.writeFileSync('exercise-error',String(e))}
 finally{https.get=original;server.close()}
});
"""

def prepare(launch):
    original=subprocess.Popen
    def start(cmd,*args,**kwargs):
        if cmd==['node','server.js']:
            root=Path(kwargs['cwd'])
            kwargs['env']['V6_MARKET_REQUEST_STATE_DIR']=str(root/'governor-private')
            quote=json.loads(Path(sys.argv[2]).read_text())[0]
            assert quote['quoteSource']=='tencent' and quote['canTrade'] is False
            (root/'original.json').write_text(json.dumps(quote))
            (root/'loopback.cjs').write_text(HARNESS)
            for k in list(kwargs['env']):
                if k.lower() in ('https_proxy','all_proxy'):
                    kwargs['env']['FAYO_VERIFY_PROXY']=kwargs['env'].pop(k)
            if '--reference' in sys.argv:kwargs['env']['FAYO_VERIFY_REFERENCE']='1'
            with (root/'server.js').open('a') as f:f.write("\n;require('./loopback.cjs');\n")
        return original(cmd,*args,**kwargs)
    def wrapped(*args,**kwargs):
        with patch.object(subprocess,'Popen',start):return launch(*args,**kwargs)
    return wrapped

def verify(browser,base,password,root):
    p,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    p.goto(base+'/')
    p.locator('#deskDash button[data-go=detect]').first.click(timeout=12000)
    run=p.locator('#runAllDetect')
    rows=[]
    (root/'begin-read').touch()
    reference='--reference' in sys.argv
    phases=[('ref-ready','暂停'),('ref-ready','未熔断')] if reference else [('held','暂停'),('probing','试读中'),('exercise.json','未熔断')]
    for file,label in phases:
        deadline=time.monotonic()+38
        while not (root/file).exists():
            if (root/'exercise-error').exists():raise Exception((root/'exercise-error').read_text())
            assert time.monotonic()<deadline,file
            p.wait_for_timeout(100)
        if reference and rows:
            p.wait_for_timeout(max(0,rows[0]['circuit']['resumeAt']-time.time()*1000+50))
            index=p.request.get(base+'/api/reference-indexes',headers=headers,timeout=24000).json()
            print(index.get('source'),list(index.get('items',{})),flush=True)
        with p.expect_response(base+'/api/diag') as resp:run.click()
        expect(run).to_be_enabled(timeout=12000)
        d=resp.value.json()
        providers={r['provider']:r for r in d['backoff']['marketRequests']}
        c=providers['tencent']['measurement']['circuit']
        limit=providers['sina']
        print(label,c,limit['restrictionStatus'],flush=True)
        panel=p.locator('#detectList .detect-item')
        tx=panel.filter(has_text='行情源退避 · tencent')
        expect(tx).to_contain_text(label)
        assert c['openings']==1 and c['refused']==8 and c['recoveries']==int(label=='未熔断')
        expect(tx).to_contain_text(f"熔断 1 次 · 拦截 8 次 · 恢复 {c['recoveries']} 次")
        expect(tx).to_contain_text('同目录共享熔断和恢复，拦截仅计本进程')
        if file=='held':expect(tx).to_contain_text('最早试读 UTC '+stamp(c['resumeAt']))
        assert limit['responses429']==1 and limit['restrictionStatus']==429
        expect(panel.filter(has_text='行情源退避 · sina')).to_contain_text('HTTP 429 限制至 UTC '+stamp(limit['cooldownUntil']))
        rows.append(dict(scope=providers['tencent']['measurement']['circuitScope'],phase=label,at=d['at'],circuit=c,until=limit['cooldownUntil'],http429=limit['responses429']))
        if reference:
            m=providers['tencent']['measurement']
            rows[-1].update(submitted=m['submitted'],dispatched=m['dispatched'],transports=m['transports'])
        if file=='probing':(root/'release-probe').touch()
    if reference:
        assert index['ok'] and index['source']=='tencent-qt' and len(index['items'])==4
        assert rows[1]['dispatched']==rows[0]['dispatched']+1 and not events.read_text()
        return dict(control='controlled loopback failures followed by one normal reference-index request',
                    live=False,rows=rows,index=index,**json.loads((root/'ref-ready').read_text()))
    result=json.loads((root/'exercise.json').read_text())
    quote=json.loads((root/'original.json').read_text())
    assert result.pop('recovered')==quote
    assert result['blocked']==['transport-circuit']*8 and result['errors']==['market HTTP 503']*3
    assert [x['path'] for x in result['marks']]==['/history']*3+['/limit','/history']
    assert rows[0]['until']-result['marks'][3]['at']>=90000 and not events.read_text()
    return dict(control='loopback HTTP 503 and 429, retained Tencent record only',live=False,
                quoteAt=quote['quoteAt'],code=quote['code'],rows=rows,**result)

if __name__=='__main__':main(verify,prepare)
