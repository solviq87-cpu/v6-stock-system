"""MD05/C12. One real, read-only monitor request in an isolated service.
Never change the clock, issue a signal, start the scheduler or retry the upstream."""
import json,subprocess,time
from pathlib import Path
from unittest.mock import patch
from playwright.sync_api import expect
from verify_brief58 import main,local_pair

def prepare(launch):
    original=subprocess.Popen
    def start(cmd,*args,**kwargs):
        if cmd==['node','server.js']:
            # Trigger the existing producer once. No edits to provider or diagnostic code.
            hook=Path(kwargs['cwd'])/'measure-focus.cjs'
            hook.write_text("""
setImmediate(async()=>{
 const fs=require('fs'),em=require('./em');
 let result;
 try{
   const rows=await em.fetchBatchSnapshot(['600519','000001','002077'],{monitor:true});
   result={returned:rows.length};
 }catch{result={failed:true};}
 fs.writeFileSync('monitor.tmp',JSON.stringify(result));
 fs.renameSync('monitor.tmp','monitor.json');
});
""")
            cmd=['node','-r','./measure-focus.cjs','server.js']
        return original(cmd,*args,**kwargs)
    def wrapped(*args,**kwargs):
        with patch.object(subprocess,'Popen',start):return launch(*args,**kwargs)
    return wrapped

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    for _ in range(300):
        if (root/'monitor.json').exists():break
        time.sleep(.2)
    run=json.loads((root/'monitor.json').read_text())
    result=dict(run=run,live=False,rows=[])
    for width in [390,1440]:
        page=browser.new_page(service_workers='block',viewport={'width':width,'height':960})
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        with page.expect_response(base+'/api/diag') as response:
            page.goto(base+'/nova/index.html#/settings/diagnostics',wait_until='domcontentloaded')
        d=response.value.json()
        assert d['focusRuntime']['isolated']
        focus=d['backoff']['focusQuotes']
        if width==390:print(json.dumps(focus),flush=True)
        assert focus['eastmoney']['requested']==3
        for name in ['eastmoney','tencent']:
            q=focus[name]
            panel=page.locator('[data-transport-source='+name+']')
            panel.locator('summary').first.click()
            section=panel.locator('[data-focus-source='+name+']')
            expect(section).to_contain_text('隔离预览已关闭定时采集')
            expect(section).to_be_visible()
            assert not section.get_by_text('最近一批时效覆盖',exact=True).count()
            if not q['batches']:
                expect(section).to_contain_text('覆盖率未知')
                continue
            assert q['batches']==1 and q['asOf']<=d['at']
            total=q['requested']
            auditable=total-q['unavailable']-q['notDispatched']-q['withheld']
            expired=q['expiredWaiting']+q['staleAtReceipt']
            assert auditable==q['inWindow']+q['conflict']+expired+q['invalid']+q['noRow']
            def pct(n):return f'{int(n*10000/total+.5)/100:g}%' if auditable else '未知'
            checked={}
            for label,value in [('逻辑请求股次',str(total)),('可核对股次',str(auditable)),
                                ('15 秒时窗覆盖',pct(q['inWindow'])),('过期占比',pct(expired)),
                                ('争议拦下占比',pct(q['conflict'])),('缺行',str(q['noRow']))]:
                field=section.get_by_text(label,exact=True).locator('..').locator('strong')
                expect(field).to_have_text(value)
                checked[label]=field.inner_text()
            result['rows'].append(dict(width=width,provider=name,receipt=q,display=checked))
        page.close()
    assert not events.read_text()
    return result

if __name__=='__main__':main(verify,prepare)
