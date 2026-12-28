"""MD10 SYS10. Exit during a local reservation, then read the ordinary diagnostic page."""
import json,os,subprocess,time
from pathlib import Path
from unittest.mock import patch
from verify_brief58 import main,local_pair
from playwright.sync_api import expect

START="""
const g=require('./src/core/market-request-governor').marketRequests;
g.run('https://qt.gtimg.cn/controlled-read',()=>process.exit(19));
"""
PROBE="""
const fs=require('node:fs'),g=require('./src/core/market-request-governor').marketRequests;
const began=Date.now();
g.run('https://qt.gtimg.cn/controlled-read',()=>{
 const raw=fs.readFileSync('delayed.json','utf8');
 const q=JSON.parse(raw);
 fs.writeFileSync('probe.json',JSON.stringify({began,at:Date.now(),code:q.code,quoteAt:q.quoteAt,price:q.price}));
});
"""

def prepare(launch):
    original=subprocess.Popen
    def start(cmd,*args,**kwargs):
        if cmd==['node','server.js']:
            root=Path(kwargs['cwd'])
            q=json.loads((Path(os.environ['FAYO_DATA_ROOT'])/'fayo-quotes/quotes.json').read_text())[0]
            assert q['quoteSource']=='tencent' and q['canTrade'] is False
            (root/'delayed.json').write_text(json.dumps(q))
            child=original(['node','-e',START],cwd=root,env=kwargs['env'])
            assert child.wait(timeout=5)==19
            with (root/'server.js').open('a') as f:f.write('\n;(()=>{'+PROBE+'})();\n')
        return original(cmd,*args,**kwargs)
    def wrapped(*args,**kwargs):
        with patch.object(subprocess,'Popen',start):return launch(*args,**kwargs)
    return wrapped

def verify(browser,base,password,root):
    page,viewer,token,*_=local_pair(browser,base,password)
    deadline=time.monotonic()+10
    while not (root/'probe.json').exists():
        assert time.monotonic()<deadline
        time.sleep(.1)
    probe=json.loads((root/'probe.json').read_text())
    assert probe['at']-probe['began']>=1000
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    with page.expect_response(base+'/api/diag') as response:
        page.goto(base+'/nova/index.html#/settings/diagnostics',wait_until='domcontentloaded')
    sources=response.value.json()['backoff']['marketRequests']
    m=next(x['measurement'] for x in sources if x['provider']=='tencent')
    assert m['rearmedStarts']==1 and m['ownerTimeouts']==0
    panel=page.locator('[data-transport-source="tencent"]').first
    panel.locator('summary').first.click()
    expect(panel.get_by_text('中断后重新计时',exact=True)).to_be_visible()
    expect(panel).to_contain_text('1 次')
    return dict(probe=probe,rearmed=m['rearmedStarts'],timeouts=m['ownerTimeouts'],scope='isolated-local-read',
        upstreamRequests=0,childExit=19,visible=True)
if __name__=='__main__':main(verify,prepare)
