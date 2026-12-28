"""RT096. Native radar archive drill-down against retained public records only."""
import json,sys,hashlib,shutil
from pathlib import Path
from verify_brief58 import main,local_pair,expect

day,code='2026-12-22','601360'
folder=Path('signal-evidence')/day/code
def prepare(launch):
    def start(root,*args,**kwargs):
        dest=root/'data'/folder
        dest.mkdir(parents=True)
        (root/'data/signal-evidence').chmod(0o700)
        for p in (Path(sys.argv[2])/folder).glob('*.json'):
            assert json.loads(p.read_text())['evidence']['inputs']['metrics']['opportunityRadar']['publicMarketDiscovery']
            shutil.copyfile(p,dest/p.name)
            (dest/p.name).chmod(0o600)
        return launch(root,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    source=root/'data'/folder
    originals=sorted([json.loads(p.read_text()) for p in source.glob('*.json')],key=lambda x:(-x['evidence']['triggerAt'],x['evidence']['signalId']))
    event=originals[0]
    e=event['evidence']
    signal=e['signalId']
    assert len(originals)==64
    url=base+'/api/signals/evidence?code='+code+'&date='+day
    item=url+'&id='+signal
    for auth in (origin,dict(origin,Authorization='Bearer '+visitor)):
        denied=view.request.get(item,headers=auth).json()
        assert denied['locked'] and 'records' not in denied
    failures=[]
    for method,endpoint,expected in [('GET',item+'&id='+signal,400),('POST',item,405),
                                      ('GET',item.replace(code,'600797'),422),('GET',item.replace(day,'2026-12-21'),422)]:
        r=edit.request.fetch(endpoint,method=method,headers=headers)
        assert r.status==expected and 'records' not in r.json() and 'no-store' in r.headers['cache-control']
        failures.append(r.status)
    first=edit.request.get(url+'&limit=1',headers=headers).json()
    assert first['records']==[event] and first['total']==64
    data=edit.request.get(url,headers=headers).json()
    assert data.get('records')==originals and data['total']==64 and data['canTrade'] is False,str(data)[:180]
    pageurl=base+'/nova/index.html?symbol='+code+'&day='+day+'&signal='+signal+'#/opportunities/intraday'
    results=[]
    for width in (1440,390):
        p=browser.new_page(viewport=dict(width=width,height=900),is_mobile=width==390,has_touch=width==390,service_workers='block')
        p.set_default_timeout(9000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        p.goto(pageurl,wait_until='domcontentloaded')
        btn=p.get_by_role('button',name='读取通知引用的冻结依据',exact=True)
        def read():
            with p.expect_response(lambda r:'/api/signals/evidence?' in r.url) as response:
                btn.tap() if width==390 else btn.click()
            return response.value
        response=read()
        assert response.json()['records']==[event]
        status=btn.locator('xpath=following-sibling::p[1]')
        expect(status).to_contain_text(e['strategyVersion'])
        original=source/(signal+'.json')
        raw=original.read_bytes()
        try:
            original.write_bytes(raw[:-1])
            assert read().status==422
            expect(status).not_to_contain_text(e['strategyVersion'])
            expect(status).not_to_contain_text('正在读取')
            expect(status).to_contain_text('完整性校验失败')
        finally:
            original.write_bytes(raw)
        assert read().json()['records']==[event]
        expect(status).to_contain_text(e['strategyVersion'])
        results.append(dict(width=width,shown=status.inner_text(),badArchive=422,recovered=True))
        p.close()
    assert edit.request.get(url,headers=headers).json()==data
    assert not events.read_text()
    return dict(views=results,day=day,code=code,signal=signal,versions=len(originals),notifications=0,
                evidenceSha256=hashlib.sha256(raw).hexdigest(),triggerAt=e['triggerAt'],version=e['strategyVersion'],
                anonymousAndViewerDenied=True,negativeResponses=failures,limitedReturned=1,
                fullReadUnchanged=True,physicalDevice=False,live=False)

if __name__=='__main__':main(verify,prepare)
