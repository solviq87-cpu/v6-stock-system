"""C13/C36. Two tabs, one browser profile. Hold an actual editor report across a role change."""
import json
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(editor,base,token)['closeScan']
    expect.set_options(timeout=22000)
    errors=[]
    context=browser.new_context(service_workers='block',viewport=dict(width=1440,height=900))
    editor=context.new_page()
    peer=context.new_page()
    peer.set_viewport_size(dict(width=390,height=900))
    for page in (editor,peer):
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+'/nova/index.html#/lab/evidence')
        if page==editor:
            page.evaluate("t=>{localStorage.setItem('qd_device',t);localStorage.setItem('qd_role','edit')}",token)
            page.reload()
        expect(page.locator('[data-deep-research]')).to_be_visible()
    def theme(page):
        return page.get_by_role('combobox',name='外观主题')
    theme(editor).select_option('dark')
    expect(theme(peer)).to_have_value('dark')
    theme(peer).select_option('light')
    expect(theme(editor)).to_have_value('light')
    assert viewer.evaluate("location.href")=='about:blank'
    viewer.goto(base+'/nova/index.html')
    assert viewer.evaluate("localStorage.getItem('fayo-ui-theme-v2')") is None
    for p in (peer,editor):
        assert p.evaluate("document.documentElement.dataset.fyTheme==='light'&&document.documentElement.scrollWidth<=innerWidth")
    held=[]
    def delay(route):
        response=route.fetch()
        assert response.ok and response.json()['result']['mode']=='fayo-deep-research'
        held.append((route,response))
    editor.route('**/api/research/deep',delay,times=1)
    editor.locator('[data-deep-research]').get_by_role('button',name='读取当前证据',exact=True).click()
    for _ in range(200):
        if held:
            break
        editor.wait_for_timeout(100)
    assert len(held)==1
    # Use another document of this origin to replace the approved device. No synthetic auth reply.
    peer.goto(base+'/nova/index.html#/pulse/market-overview')
    expect(theme(peer)).to_be_visible()
    peer.evaluate("t=>{localStorage.setItem('qd_device',t);localStorage.setItem('qd_role','view')}",visitor)
    peer.reload()
    expect(editor.locator('[data-deep-research]')).to_have_count(0)
    route,response=held.pop()
    route.fulfill(response=response)
    def identity(p):
        p.get_by_role('button',name='账户与授权',exact=True).click()
        expect(p.get_by_role('dialog',name='身份与访问')).to_contain_text('只读观察者')
        expect(theme(p)).to_have_value('light')
    identity(editor)
    identity(peer)
    expect(editor.locator('[data-deep-research]')).to_have_count(0)
    expect(editor.get_by_text('导出本次研究证据',exact=True)).to_have_count(0)
    peer.get_by_role('button',name='退出当前会话',exact=True).click()
    for p in (editor,peer):
        expect(p.locator('.fy-gate').first).to_be_visible()
        expect(p.locator('.fy-product-shell')).to_have_count(0)
        assert p.evaluate("!localStorage.getItem('qd_device')&&!localStorage.getItem('qd_role')&&localStorage.getItem('fayo-ui-theme-v2')==='light'")
    assert not errors and not events.read_text(),errors
    return dict(snapshot=meta['snapshotId'],widths=[editor.viewport_size['width'],peer.viewport_size['width']],
        held='fayo-deep-research',lateReportVisible=False,restored='view',signedOutTabs=2,
        localThemes=['dark','light'],otherProfileTheme=None,notifications=0)

if __name__=='__main__':main(verify,prepare)
