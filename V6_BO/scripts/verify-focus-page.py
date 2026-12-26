"""C12. One public request, both frozen pages, no background scheduler or external messages."""
import json,time,runpy
from pathlib import Path
from verify_focus77 import prepare
from verify_brief58 import main,local_pair,expect

session=runpy.run_path(str(Path(__file__).with_name('verify-1149-intraday.py')))['session']


def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    for _ in range(300):
        if (root/'monitor.json').exists():break
        time.sleep(.2)
    report=dict(request=json.loads((root/'monitor.json').read_text()),scheduler=False,views=[])
    for width,key,role in [(1440,token,'edit'),(390,visitor,'view')]:
        mobile=width==390
        p=browser.new_page(viewport=dict(width=width,height=920),is_mobile=mobile,has_touch=mobile,service_workers='block')
        p.set_default_timeout(20000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        def click(b):b.tap() if mobile else b.click()
        with p.expect_response(base+'/api/diag') as response:
            p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        d=response.value.json()
        assert d['focusRuntime']['isolated'] and session(d['at'])
        expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=20000)
        if mobile:
            click(p.locator('#bottomMore'))
            click(p.locator('#sideDrawer .dgroup-head').filter(has_text='检测中心').first)
        click(p.locator('#sideDrawer .dgroup.open button[data-go=detect]' if mobile else '#deskDash button[data-go=detect]').first)
        box=p.locator('[data-diag-card=C12]')
        click(box.locator(':scope > summary'))
        view=dict(width=width,role=role,at=d['at'],providers={})
        for name in ('eastmoney','tencent'):
            q=d['backoff']['focusQuotes'][name]
            panel=box.locator('[data-focus-source='+name+']')
            click(panel.locator('summary'))
            expect(panel.locator('p').first).to_be_visible()
            text=panel.inner_text()
            assert '隔离预览已关闭定时采集' in text and '最近一批时效覆盖' not in text
            if q['batches']==0:
                assert '覆盖率未知' in text
                continue
            assert q['batches']==1 and session(q['asOf'])==session(d['at']) and q['asOf']<=d['at']
            total=q['requested']
            auditable=total-q['unavailable']-q['notDispatched']-q['withheld']
            expired=q['expiredWaiting']+q['staleAtReceipt']
            assert total==3 and auditable==q['inWindow']+q['conflict']+expired+q['invalid']+q['noRow']
            def pct(n):return f'{int(n*10000/total+.5)/100:g}%' if auditable else '未知'
            values={'逻辑请求股次':total,'可核对股次':auditable,'过期占比':pct(expired),
                '15 秒时窗覆盖':pct(q['inWindow']),'争议拦下占比':pct(q['conflict'])}
            assert all(k+' '+str(v) in text for k,v in values.items()),text
            assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
            view['providers'][name]=dict(receipt={k:q[k] for k in ('asOf','requested','inWindow','conflict','expiredWaiting',
                'staleAtReceipt','invalid','noRow','notDispatched','unavailable','withheld','lastRoute')},display=values)
        panel=box.locator('[data-focus-source=comparisons]')
        click(panel.locator('summary'))
        expect(panel).to_contain_text('冲突率')
        view['comparison']=panel.inner_text()
        report['views'].append(view)
        p.close()
    assert report['views'][0]['providers']==report['views'][1]['providers'] and not events.read_text()
    return report


if __name__=='__main__':main(verify,prepare)
