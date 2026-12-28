"""FN081/FN082. Read the preserved upstream failure without repeating network collection."""
import json,shutil,os
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_pages85 import prepare

def verify(browser,base,password,root):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    store=root/'data/public-sector-research'
    source=Path(os.environ['FAYO_DIRECTORY_RECEIPT'])
    shutil.copytree(source,store)
    original=list((store/'snapshots').glob('*.json'))
    assert len(original)==1
    saved=original[0].read_bytes()
    receipt=json.loads(saved)
    errors=receipt['snapshot']['errors']
    assert {e['code'] for e in errors if e['message']=='行情网关HTTP 503'}=={'industry','concept'}
    result=[]
    url=base+'/api/research/public-sectors'
    for width in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        methods=[]
        page.on('request',lambda r:methods.append(r.method) if r.url.startswith(url) else None)
        with page.expect_response(lambda r:r.url==url) as reply:
            page.goto(base+'/nova/index.html#/lab/sources',wait_until='domcontentloaded')
        data=reply.value.json()['result']
        assert data['directoryObservation']['snapshotHash']==receipt['snapshotHash']
        assert not data['catalogue']['complete'] and not data['catalogue']['records']
        assert all(not data[k] for k in ('canNotify','canTrain','canTrade'))
        panel=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('button',name='读取服务端已存板块',exact=True))
        notice=panel.locator('[data-directory-failure]')
        expect(notice).to_contain_text('行业目录 · HTTP 503')
        expect(notice).to_contain_text('概念目录 · HTTP 503')
        expect(panel.locator('[data-research-state]')).to_have_attribute('data-research-state','insufficient')
        assert set(methods)=={'GET'}
        result.append(dict(width=width,methods=methods,notice=notice.inner_text()))
        page.close()
    assert saved==original[0].read_bytes() and not events.read_text()
    return dict(rows=result,failures=data['catalogueFailures'],snapshotHash=receipt['snapshotHash'],
                retrievedAt=receipt['snapshot']['retrievedAt'],complete=False,pushCalls=0)
if __name__=='__main__':
    main(verify,prepare)
