"""C20 EV02 FN011. Keep post-close review evidence separate from original strategy attribution."""
import json,collections
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_pages85 import prepare,wait_for_scan

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(page,base,token)['closeScan']
    day,snapshot,total=scan['day'],scan['snapshotId'],scan['counts']['scored']
    stats=base+'/api/reference-strategy-stats'
    def read():
        return page.request.get(stats,headers=headers).json()
    before=read()
    assert before['ok'] and 'closeReview' not in before
    seen={}
    path=base+'/api/myrules'
    def check(offset):
        response=page.request.get(path,headers=headers,params=dict(scope='close',day=day,snapshot=snapshot,offset=offset)).json()
        assert response['ok'] and response['offset']==offset
        for r in response['items']:
            seen[r['code']]=r.get('verdict','unavailable')
    check(0)
    check(0)
    part=read()['closeReview']
    assert part['reviewed']==len(seen)==25
    for offset in reversed(range(25,total,25)):
        check(offset)
    assert len(seen)==total
    assert 'closeReview' not in viewer.request.get(stats,headers=dict(origin,Authorization='Bearer '+visitor)).json()
    expect.set_options(timeout=20000)
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    with page.expect_response(lambda r:r.url==stats) as response:
        page.goto(base+'/nova/index.html#/lab/strategies',wait_until='domcontentloaded')
    data=response.value.json()
    r=data['closeReview']
    print(r,flush=True)
    assert r['reviewed']==total and r['snapshotId']==snapshot and r['day']==day
    assert all(collections.Counter(seen.values())[key]==v for key,v in r['counts'].items())
    assert all(before[k]==data[k] for k in ('items','candidatePoolSize','explicitUnique','unresolvedRows'))
    panel=page.locator('[data-reviewed-fourteen]')
    expect(panel).to_contain_text(str(total)+' / '+str(total))
    sample=r['examples'][0]['code']
    assert seen[sample]=='pass'
    with page.expect_response(lambda x:'/api/analyze?' in x.url and 'snapshot=' in x.url) as analysis:
        panel.get_by_text(sample,exact=False).click()
    detail=analysis.value.json()
    assert detail['code']==sample and detail['closeSnapshotId']==snapshot and detail['fourteenReview']['verdict']=='pass'
    expect(page.locator('#outBasis')).to_contain_text('/14')
    assert not events.read_text()
    return dict(previous=['fayo-1149-close-context.json','fayo-1149-learn-workflow.json'],partial=part['reviewed'],full=r,readback=sample,viewerIsolated=True,originalUnchanged=True,pushCalls=0)
if __name__=='__main__':
    main(verify,prepare)
