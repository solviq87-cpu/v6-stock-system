"""POOL09/EV02. Exercise both original navigation paths and compare the late evidence to stock detail."""
from verify_pages85 import prepare,wait_for_scan
from verify_brief58 import local_pair,main
from playwright.sync_api import expect
import json,sys
from pathlib import Path

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(editor,base,token)['closeScan']
    first=json.loads(Path(sys.argv[1]).with_name('pool96.json').read_text())
    day,snapshot=meta['day'],meta['snapshotId']
    assert snapshot==first['snapshot']
    expect.set_options(timeout=25000)
    paths=[]
    for p,role,key in [(viewer,'view',visitor),(editor,'edit',token)]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+'/nova/index.html#/opportunities/all',wait_until='domcontentloaded')
        directory=p.locator('.fy-signal-directory').first
        directory.locator('summary').first.click()
        directory.get_by_role('searchbox').fill('十四条件')
        directory.get_by_role('button',name='十四条件').click()
        p.wait_for_url('**#/opportunities/conditions')
        if role=='view':expect(p.locator('[data-close-fourteen]')).to_have_count(0)
        p.go_back()
        p.get_by_text('更多筛选与工具',exact=True).first.click()
        p.locator('select[aria-label="选择股票池"]').select_option('conditions')
        p.wait_for_url('**#/opportunities/conditions')
        paths.append(dict(role=role,directory=True,aggregate=True,width=p.viewport_size['width']))
    expect(viewer.locator('[data-close-fourteen]')).to_have_count(0)
    panel=editor.locator('[data-close-fourteen="'+snapshot+'"]')
    with editor.expect_response(lambda r:'/api/myrules?scope=close' in r.url) as response:
        panel.get_by_role('button',name='核对十四条件').click()
    data=response.value.json()
    r=next(x for x in data['items'] if x['code']=='002931')
    expected=r['turnoverCheck']['receivedAt']
    assert expected==r['availableAt']>max(r['receivedAt'],r['historyReceivedAt'])
    row=panel.locator('[data-fourteen-code="002931"]')
    row.locator('summary').click()
    expect(row).to_contain_text('新浪接收')
    expect(row.locator('[data-fourteen-rule="1"]')).to_contain_text('104.53 <= 100 亿元')
    with editor.expect_response(lambda x:'/api/analyze?' in x.url and '002931' in x.url and snapshot in x.url) as detail:
        row.get_by_role('link',name='核对同批个股与日线').click()
    review=detail.value.json()['fourteenReview']
    assert review['availableAt']==expected and review['quoteRecordId']==r['quoteRecordId']
    assert all(x['branches']==y['branches'] and x['at']==y['at'] for x,y in zip(r['rules'],review['items'],strict=True))
    assert not events.read_text()
    return dict(**first,paths=paths,late=r,detailMatched=True,evaluatedAt=data['evaluatedAt'])
if __name__=='__main__':
    main(verify,prepare)
