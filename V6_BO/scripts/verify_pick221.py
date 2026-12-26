"""Verify the original incomplete central decisions without borrowing producer rows."""
from pathlib import Path
import sys,json,shutil
from verify_brief58 import local_pair,main,expect

DAY='2026-12-21'


def verify(browser,base,password,root):
    directory=root/'data/daily-pick-research'/DAY
    directory.mkdir(parents=True,exist_ok=True)
    originals=Path(sys.argv[2])/DAY
    files=[f'{n:06}.json' for n in range(1,10)]
    for name in files:
        shutil.copy2(originals/name,directory/name)
    records=[json.loads((directory/name).read_bytes()) for name in files]
    gaps=[r for r in records if r['data']['type']=='daily-pick-freeze']
    assert len(gaps)==3 and all(not r['data']['selected'] and r['data']['status']=='unavailable' for r in gaps)
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/decision-center/pick-review'
    for h in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        assert 'result' not in editor.request.get(url+'?day='+DAY,headers=h).json()
    for width in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.goto(base+'/nova/index.html#/assets/daily-review',wait_until='domcontentloaded')
        panel=page.locator('.fy-pick-review').first
        with page.expect_response(lambda r:r.url.startswith(url),timeout=40000) as response:
            panel.locator('details.fy-pick-review-detail > summary').first.click(timeout=18000)
        date=panel.locator('input[aria-label="冻结名单日期"]')
        expect(date).to_be_visible()
        if response.value.json()['result']['day']!=DAY:
            with page.expect_response(lambda r:r.url.startswith(url+'?day='+DAY),timeout=40000) as response:
                date.fill(DAY)
                date.press('Tab')
        r=response.value.json()['result']
        assert r['day']==DAY and r['status']=='coverage-incomplete' and not r['rows']
        proof=r['coverageGap']
        assert proof['incomplete']==r['freezeCount']==len(gaps)
        assert proof['freezeHash']==gaps[-1]['hash'] and proof['reasons']==gaps[-1]['data']['reasons']
        block=panel.locator('[data-review-gap="'+proof['freezeHash']+'"]')
        for text in ['入选数未知',*proof['reasons']]:
            expect(block).to_contain_text(text)
        expect(panel.locator('[data-review-count=selected] strong')).to_have_text('未知')
        page.close()
    assert not events.read_text()
    assert all((directory/f).read_bytes()==(originals/f).read_bytes() for f in files)
    return dict(widths=[1440,390],gap=proof,sourceHead=records[-1]['hash'],selected=None,
                unchanged=True,denied=['anonymous','view'],pushCalls=0,live=False)


if __name__=='__main__':
    main(verify)
