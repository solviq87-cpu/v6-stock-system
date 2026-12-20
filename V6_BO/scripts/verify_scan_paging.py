import json
import re
import secrets
import hashlib
from playwright.sync_api import expect


def check(browser,page,base,password,token,meta):
    edit={'Origin':base,'Authorization':'Bearer '+token}
    viewer=secrets.token_hex(18)
    assert page.request.post(base+'/api/lock/setup',headers=edit,data=dict(role='view',password=viewer,currentPassword=password)).json()['ok']
    pending=page.request.post(base+'/api/lock/unlock',data=dict(role='view',password=viewer,fp='FAYO_QA_SCAN')).json()
    assert page.request.post(base+'/api/lock/pending-approve',headers=edit,data=dict(req=pending['req'],allow=True)).json()['ok']
    visitor=page.request.get(base+'/api/lock/pending-status?req='+pending['req']).json()['token']
    out=dict(snapshotId=meta['snapshotId'],day=meta['day'],pages={})
    for role,key,width in [('view',visitor,375),('edit',token,1440)]:
        tab=browser.new_page(service_workers='block',viewport=dict(width=width,height=850),has_touch=width==375)
        tab.set_default_timeout(14000)
        tab.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        errors=[]
        tab.on('pageerror',lambda e:errors.append(str(e)))
        for kind,path in [('matches','opportunities/matches'),('quant','opportunities/quant'),('scores','lab/strategies')]:
            tab.goto(base+'/nova/index.html#/'+path)
            panel=tab.locator('[data-close-scan="'+kind+'"]').first
            total=meta['counts']['scored' if kind=='scores' else 'matched']
            rows=panel.locator('summary')
            expect(rows).to_have_count(50,timeout=14000)
            action='tap' if width==375 else 'click'
            getattr(rows.first,action)()
            expect(panel.locator('details[open]')).to_have_count(1)
            more=panel.get_by_text('加载更多',exact=True)
            pattern='**/*cursor='+kind+'-'+meta['snapshotId']+'-50'
            tab.route(pattern,lambda r:r.abort(),times=1)
            with tab.expect_event('requestfailed') as fail:
                getattr(more,action)()
            expect(rows).to_have_count(50)
            with tab.expect_response(pattern) as retry:
                getattr(panel.get_by_text('重试',exact=True),action)()
            assert retry.value.url==fail.value.url and retry.value.json()['offset']==50
            for offset in range(50,total,50):
                if offset>50:getattr(more,action)()
                expect(rows).to_have_count(min(offset+50,total))
            expect(more).to_be_hidden()
            expect(panel.locator('details[open]')).to_have_count(1)
            titles=rows.all_text_contents()
            codes=[re.search(r'(?<!\d)\d{6}(?!\d)',t)[0] for t in titles]
            assert len(set(codes))==total and not errors,errors
            if kind=='scores':assert all(t.startswith(str(i+1)+' · ') for i,t in enumerate(titles))
            receipt=dict(count=total,first=codes[0],last=codes[-1],sha256=hashlib.sha256(','.join(codes).encode()).hexdigest(),retriedOffset=50)
            assert out['pages'].setdefault(kind,receipt)==receipt
        tab.close()
    assert out['pages']['quant']==out['pages']['matches']
    return dict(**out,widths=[375,1440],roles=['view','edit'])
