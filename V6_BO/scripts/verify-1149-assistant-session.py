"""C39, RT020, RT021. Native clock, real disposable initial archive and persisted preferences."""
from datetime import datetime, timezone
from pathlib import Path
import base64
import json
import secrets
import shutil
import sys
import tempfile
from playwright.sync_api import expect, sync_playwright
from verify_external50 import ROOT, TRANSPORT, LOCK, server, request, inbox


def check(root, browser):
    for name in ('public','src','config','scripts','strategies','server'):
        shutil.copytree(ROOT/name,root/name)
    for path in (*ROOT.glob('*.js'),ROOT/'package.json'):
        shutil.copyfile(path,root/path.name)
    (root/'fixture.cjs').write_text(TRANSPORT)
    setup,password,viewer=(secrets.token_hex(18) for _ in range(3))
    preview='/api/investment-assistant'
    history=preview+'/history'
    archive=root/'pushgov.json'
    def post(name,body,key=None):
        return request(port,LOCK+name,'POST',body,key)[1]
    def read(path):
        status,value,headers=request(port,path,token=editor)
        assert status==200 and value['ok'] and 'no-store' in headers['Cache-Control'],(path,status,value.get('code'))
        return value
    with server(root,setup) as port:
        assert post('setup',dict(password=password,role='edit',setupToken=setup))['ok']
        editor=post('unlock',dict(role='edit',password=password,fp=secrets.token_hex(12)))['deviceToken']
        assert post('change',dict(role='view',password=password,newPassword=viewer),editor)['ok']
        pending=post('trust',dict(password=viewer,role='view',fp=secrets.token_hex(12),name='Viewer'))
        assert post('pending-approve',dict(req=pending['req'],allow=True),editor)['ok']
        reader=request(port,LOCK+'pending-status?req='+pending['req'])[1]['token']
        original=archive.read_bytes()
        initial=read('/api/config')
        for path in (preview,history):
            for token in (None,reader):
                blocked=request(port,path,token=token)[1]
                assert blocked.get('locked') or blocked.get('ok') is False
                assert not set(blocked)&{'history','preferences','rows'}
            assert request(port,path,'POST',{},editor)[0]==405
            assert request(port,path+'?limit=1&limit=1',token=editor)[0]==400
        first=read(history)
        assert first['matchedTransitions']==0 and first['rows']==[] and first['priorHistory']=='unknown'
        assert not first['receiverConfirmed'] and not first['wholeHistoryComplete']
        assert archive.read_bytes()==original
        base='http://127.0.0.1:'+str(port)
        def open_page(width,token=editor,role='edit'):
            page=browser.new_page(viewport={'width':width,'height':940},has_touch=width==390,service_workers='block')
            page.set_default_timeout(10000)
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
            page.goto(base+'/nova/index.html#/inbox/assistant',wait_until='domcontentloaded')
            return page
        def form(page):
            return page.locator('[data-investment-assistant] form[data-setting-form]')
        def cap(page):
            return form(page).get_by_label('普通消息每日上限',exact=True)
        def save(page):
            form(page).get_by_role('button',name='保存',exact=True).click()
            with page.expect_response(lambda r:r.url==base+'/api/config' and r.request.method=='POST') as result:
                form(page).get_by_role('button',name='确认保存',exact=True).click()
            return result.value.status
        def query(page):
            with page.expect_response(lambda r:r.url.startswith(base+history+'?')) as result:
                page.get_by_role('button',name='查询已保存历史',exact=True).click()
            return result.value
        def status(page):
            return page.locator('[data-assistant-history-status]')
        pages=[open_page(w) for w in (1440,390)]
        desktop,mobile=pages
        for page in pages:
            expect(cap(page)).to_have_value(str(initial['investmentAssistant']['maxOrdinaryPerDay']))
            assert query(page).json()['archiveDigest']==first['archiveDigest']
            expect(status(page)).to_contain_text('已保存区间内没有匹配')
            # Use the real handler with a deliberately mismatched cursor, never fabricated delivery rows.
            bad=dict(schemaVersion=1,digest='0'*64,query='0'*64,offset=100)
            cursor=base64.urlsafe_b64encode(json.dumps(bad).encode()).decode().rstrip('=')
            page.route('**/api/investment-assistant/history?*',
                       lambda r:r.continue_(url=r.request.url+'&cursor='+cursor),times=1)
            assert query(page).status==409
            expect(status(page)).to_contain_text('历史记录已更新')
            expect(status(page)).not_to_contain_text('没有匹配')
            assert query(page).json()['archiveDigest']==first['archiveDigest']
            page.route('**/api/investment-assistant/history?*',lambda r:r.abort(),times=1)
            page.get_by_role('button',name='查询已保存历史',exact=True).click()
            expect(status(page)).to_contain_text('尚无已核验的查询结果')
            assert query(page).json()['archiveDigest']==first['archiveDigest']
        assert read('/api/config')==initial
        cap(mobile).fill('9')
        cap(desktop).fill('0')
        assert save(desktop)==200
        expect(form(desktop)).to_have_attribute('data-dirty','false')
        saved=read(preview)
        assert saved['preferences']['maxOrdinaryPerDay']==0 and not saved['channel']['receiverConfirmed']
        assert save(mobile)==409
        expect(form(mobile)).to_contain_text('另一端已修改配置')
        expect(cap(mobile)).to_have_value('9')
        mobile.once('dialog',lambda d:d.accept())
        form(mobile).get_by_role('button',name='同步最新版本并保留草稿').click()
        expect(form(mobile)).to_contain_text('已同步最新版本')
        assert read(preview)['revision']==saved['revision']
        assert save(mobile)==200
        expect(form(mobile)).to_have_attribute('data-dirty','false')
        final=read(preview)
        assert final['preferences']['maxOrdinaryPerDay']==9 and final['revision']!=saved['revision']
        for page in pages:
            page.route('**/api/investment-assistant',lambda r:r.abort(),times=1)
            page.reload(wait_until='domcontentloaded')
            expect(page.get_by_role('button',name='重新读取',exact=True).first).to_be_visible()
            assert not form(page).count()
            page.get_by_role('button',name='重新读取',exact=True).first.click()
            expect(cap(page)).to_have_value('9')
        assert archive.read_bytes()==original and not inbox(root)
        archive.write_bytes(original+b' ')
        for page in pages:
            assert query(page).status==503
            expect(status(page)).to_contain_text('尚无已核验的查询结果')
            expect(status(page)).not_to_contain_text('没有匹配')
            page.close()
        archive.write_bytes(original)
    with server(root,setup) as port:
        base='http://127.0.0.1:'+str(port)
        assert read(preview)['revision']==final['revision'] and read(history)==first
        for w in (1440,390):
            page=open_page(w)
            expect(cap(page)).to_have_value('9')
            assert query(page).json()['archiveDigest']==first['archiveDigest']
            page.close()
            page=open_page(w,reader,'view')
            expect(page.get_by_role('button',name='账户与授权')).to_be_visible()
            assert not form(page).count() and not status(page).count()
            page.close()
        assert not inbox(root)
    return dict(at=datetime.now(timezone.utc).isoformat(),widths=[1440,390],localOnly=True,
                revisions=[initial['revision'],saved['revision'],final['revision']],limits=[0,9],
                stale=409,anonymousViewerDenied=True,invalid=400,postRejected=405,retry=True,
                archiveDigest=first['archiveDigest'],coverage=first['coverage'],priorHistory='unknown',
                persistedRows=0,cursorConflict=409,changedStorage=503,restored=True,actualDelivery=False)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        result=check(Path(folder),browser)
        browser.close()
    with open(sys.argv[1],'x') as out:
        json.dump(result,out,ensure_ascii=False,indent=2)
        out.write('\n')
