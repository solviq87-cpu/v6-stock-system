"""UI08. Cancel real workers through the product, using only temporary local inputs.
The disposable workers pause before computation to keep cancellation deterministic."""
import json,sys,subprocess,hashlib
from datetime import datetime,timezone
from pathlib import Path
from unittest.mock import patch
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_strategy_scope import INPUT,ROOT

def prepare(launch):
    original=subprocess.Popen
    def start(cmd,*args,**kwargs):
        if cmd==['node','server.js']:
            for name in ('adaptive-research-job','research-worker'):
                source=Path(kwargs['cwd'])/'src/server'/(name+'.js')
                data=source.read_text()
                assert data.startswith("'use strict';")
                source.write_text(data.replace("'use strict';","""'use strict';
if(!require('node:worker_threads').isMainThread){
  require('fs').appendFileSync('started-workers',require('path').basename(__filename)+'\\n');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,12000);
}""",1))
        return original(cmd,*args,**kwargs)
    def wrapped(*args,**kwargs):
        with patch.object(subprocess,'Popen',start):return launch(*args,**kwargs)
    return wrapped

def iso(ms):
    return datetime.fromtimestamp(ms/1000,timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    observations=Path(sys.argv[2]).resolve()
    history=json.loads(subprocess.check_output(['node','-e',INPUT,str(observations)],cwd=ROOT))
    record=json.loads(next((observations/'600519').glob('*/*.json')).read_text())
    stock=record['stock']
    assert stock['bars']==history['history']['stocks'][1]['bars']
    adaptive=dict(schemaVersion=1,source='imported',version='v6-observation-1',provider=stock['provider'],
        asOf=stock['bars'][-1]['date'],decisionAt=iso(record['observedAt']),
        stocks=[dict(stock,bars=[dict(b,knownAt=iso(b['knownAt'])) for b in stock['bars']])])
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.on('dialog',lambda dialog:dialog.accept())
    page.set_default_timeout(10000)
    out=[]
    for width,name,tab,label,payload in [(390,'adaptive-market','strategies','运行自适应研究',adaptive),
                                         (1440,'complete-run','backtest','原策略同条件回放',history)]:
        page.set_viewport_size({'width':width,'height':960})
        path='/api/research/'+name
        url=base+path
        status=url+'?job=status'
        cancel=url+'?job=cancel'
        raw=json.dumps(payload,ensure_ascii=False).encode()
        page.goto(base+'/nova/index.html#/lab/'+tab,wait_until='domcontentloaded')
        line=page.locator('[data-research-run="'+path+'"]')
        expect(line).to_contain_text('当前会话没有')
        page.get_by_label('带来源与可用时点的自适应证据' if tab=='strategies' else '导入历史研究数据',exact=True).set_input_files(
            dict(name='history.json',mimeType='application/json',buffer=raw))
        with page.expect_response(lambda r:r.url==url and r.request.method=='POST') as result:
            page.get_by_role('button',name=label,exact=True).click()
            expect(line).to_contain_text('运行中')
            run=page.request.get(status,headers=headers).json()['result']['run']
            assert run['state']=='running' and run['finishedAt'] is None
            assert run['id'][:8] in line.inner_text()
            button=line.locator('..').get_by_role('button',name='取消本次计算')
            with page.expect_response(cancel) as response:button.click()
            ack=response.value.json()
            assert ack==dict(ok=True,cancelled=True,id=run['id'])
            expect(line).to_contain_text('已取消')
            expect(button).to_be_disabled()
        assert result.value.status==422 and not result.value.json()['ok']
        final=page.request.get(status,headers=headers).json()['result']['run']
        assert final['id']==run['id'] and final['state']=='cancelled' and final['finishedAt']>=run['startedAt']
        assert page.request.post(cancel,data={'id':run['id']},headers=headers).status==409
        page.reload(wait_until='domcontentloaded')
        expect(line).to_contain_text('已取消')
        assert run['id'][:8] in line.inner_text()
        out.append(dict(width=width,job=name,inputHash=hashlib.sha256(raw).hexdigest(),run=run,final=final,
                        replayRejected=True,display=line.inner_text()))
    workers=(root/'started-workers').read_text().splitlines()
    assert workers==['adaptive-research-job.js','research-worker.js'] and not events.read_text()
    return dict(rows=out,workers=workers,control='temporary worker startup pause before computation',live=False)

if __name__=='__main__':main(verify,prepare)
