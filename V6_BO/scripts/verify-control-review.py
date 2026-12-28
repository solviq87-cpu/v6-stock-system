"""C37. Preserve an absent central freeze even after a real independent scan."""
import json,os,hashlib,shutil,time
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    edit,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    archive=json.loads((Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-close-partial.json').read_bytes())
    histories=Path(os.environ['FAYO_DATA_ROOT'])/'tx'
    cache=root/'.kline_cache'
    cache.mkdir(exist_ok=True)
    day=archive['day']
    for code,digest in archive['historyFiles'].items():
        src=histories/(code+'.json')
        assert hashlib.sha256(src.read_bytes()).hexdigest()==digest
        shutil.copy2(src,cache)
    response=edit.request.post(base+'/api/steady-up',headers=headers,data={'n':12})
    assert response.json()['pending']
    for _ in range(100):
        state=edit.request.get(base+'/api/state',headers=headers).json()
        if state['dailyPoolRuns']['steadyUp'] in ('empty','published','matched','ready'):break
        time.sleep(.2)
    basis=state['steadyUpBasis']
    print(state['dailyPoolRuns'],basis,flush=True)
    assert basis['day']==day and basis['freshN']==len(archive['historyFiles'])
    url=base+'/api/decision-center/pick-review?day='
    assert edit.request.get(url+day,headers=dict(origin,Authorization='Bearer '+visitor)).json()['locked']
    views=[]
    for width in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        page.locator('[data-go=review]:visible').first.click(timeout=20000)
        for at in (day,'2026-12-18',day):
            page.locator('#reviewDay').fill(at)
            with page.expect_response(url+at) as read:
                page.locator('#readReview').click()
            r=read.value.json()['result']
            assert r['day']==at and r['status']=='no-freeze' and r['counts'] is None and not r['rows']
            expect(page.locator('#reviewStamp')).to_have_text(at+' · 当日没有冻结名单，入选数量未知')
            expect(page.locator('#reviewRows')).to_contain_text('入选数量未知')
            panel=page.locator('#reviewControls')
            panel.locator('summary').click()
            expect(panel.locator('div')).to_contain_text('成功、漏选及正确拒绝数量未知')
            expect(page.locator('#reviewStats')).to_be_empty()
            views.append(dict(width=width,day=at,status=r['status'],counts=r['counts'],stamp=page.locator('#reviewStamp').inner_text()))
        page.close()
    assert not events.read_text()
    return dict(source='close-partial',independentScan=basis,views=views,viewerDenied=True,notifications=0,physicalDevice=False)
if __name__=='__main__':main(verify)
