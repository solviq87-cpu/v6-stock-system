"""MD10. Temporary HOME only. Exercise a future shared start without calling an upstream."""
import json,subprocess,time
from pathlib import Path
from unittest.mock import patch
from verify_brief58 import main,local_pair
from verify_diag115 import stamp,expect

PROBE="""
const fs=require('node:fs'),path=require('node:path');
const g=require('./src/core/market-request-governor').marketRequests;
const target='https://push2.eastmoney.com/local-only';
const dir=path.join(process.cwd(),'.v6-private','market-requests');
if(require('node:os').homedir()!==process.cwd()||process.env.V6_MARKET_REQUEST_STATE_DIR)throw Error('expected isolated HOME');
fs.mkdirSync(dir,{recursive:true,mode:0o700});
const marker=path.join(dir,'cooldown.json.eastmoney.start');
const future=Date.now()+35000;
fs.writeFileSync(marker,String(future),{mode:0o600,flag:'wx'});
let calls=0;
g.run(target,()=>++calls).catch(async e=>{
 const until=e.earliestStartAt;
 fs.writeFileSync('wait.json',JSON.stringify({until,future,calls,reason:e.reason,code:e.code}));
 if(!until)return;
 setTimeout(async()=>{
   const original=Number(fs.readFileSync(marker,'utf8'));
   await g.run(target,()=>{calls++});
   fs.writeFileSync('after.json',JSON.stringify({at:Date.now(),calls,original}));
 },Math.max(0,until-Date.now()+30));
});
"""
def prepare(launch):
    original=subprocess.Popen
    def start(cmd,*args,**kwargs):
        if cmd==['node','server.js']:
            with (Path(kwargs['cwd'])/'server.js').open('a') as f:
                f.write('\n;(()=>{'+PROBE+'})();\n')
        return original(cmd,*args,**kwargs)
    def wrapped(*args,**kwargs):
        with patch.object(subprocess,'Popen',start):
            return launch(*args,**kwargs)
    return wrapped

def verify(browser,base,password,root):
    page,viewer,token,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    before=json.loads((root/'wait.json').read_text())
    assert before['reason']=='shared-start-in-future' and before['calls']==0
    assert before['until']==before['future']+1000
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/')
    page.locator('#deskDash button[data-go=detect]').first.click(timeout=12000)
    run=page.locator('#runAllDetect')
    checks=[]
    for waiting in (True,False):
        if not waiting:
            deadline=time.monotonic()+40
            while not (root/'after.json').exists():
                assert time.monotonic()<deadline
                page.wait_for_timeout(150)
        with page.expect_response(base+'/api/diag') as resp:
            run.click()
        expect(run).to_be_enabled(timeout=12000)
        d=resp.value.json()
        s=next(x for x in d['backoff']['marketRequests'] if x['provider']=='eastmoney')
        panel=page.locator('#detectList .detect-item').filter(has_text='行情源退避 · eastmoney')
        expect(panel).to_contain_text('未熔断')
        if waiting:
            assert s['sharedStartDeferredUntil']==before['until'] and s['sharedStartWaitMs']>0
            expect(panel).to_contain_text('共享限频等待至 UTC '+stamp(before['until']))
        else:
            assert 'sharedStartDeferredUntil' not in s and 'sharedStartWaitMs' not in s
            expect(panel).not_to_contain_text('共享限频等待')
        assert s['responses403']==s['responses429']==s['cooldownLeftMs']==0
        checks.append(dict(at=d['at'],remaining=s.get('sharedStartWaitMs'),text=panel.inner_text()))
        print(checks[-1],flush=True)
    after=json.loads((root/'after.json').read_text())
    assert after['calls']==1 and after['at']>=before['until'] and after['original']==before['future']
    assert not events.read_text()
    return dict(control='isolated future marker, local callback only',upstreamRequests=0,
                before=before,after=after,checks=checks,notifications=0)
if __name__=='__main__':
    main(verify,prepare)
