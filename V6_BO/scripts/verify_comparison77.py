"""MD05. Passive first-open diagnostic verification. No quote probe."""
from verify_brief58 import main,local_pair
from playwright.sync_api import expect
import json

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    with page.expect_response(base+'/api/diag') as response:
        page.goto(base+'/nova/index.html#/settings/diagnostics',wait_until='domcontentloaded')
    d=response.value.json()
    summary=d['publicComparisons']
    assert summary['retained']==summary['compared']==0 and summary['conflictPct'] is None
    panel=page.locator('[data-comparison-summary]')
    expect(panel.get_by_text('核价冲突率',exact=True).locator('..').locator('strong')).to_have_text('未知')
    for name in ['eastmoney','tencent']:
        page.locator('[data-transport-source='+name+'] summary').first.click()
        expect(page.locator('[data-focus-source='+name+']')).to_contain_text('覆盖率未知')
    assert not events.read_text()
    return dict(summary=summary,display=panel.inner_text(),live=False)

if __name__=='__main__':main(verify)
