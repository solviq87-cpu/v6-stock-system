"""FN038/FN039. Disposable, empty paper accounts only. Never configure remote sync."""
import json
from pathlib import Path
import shutil
import socket
import sys
import tempfile
import time

from playwright.sync_api import expect, sync_playwright
from verify_paper50 import launch, NOVA, PAPER

ACTIONS = {'repairPositions':'核对并修复仓位','archivePhantomTrades':'归档多余流水'}


def exercise(browser, base, token, replica, width):
    page=browser.new_page(viewport={'width':width,'height':900},has_touch=width<500,service_workers='block')
    page.set_default_timeout(15000)
    page.context.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    headers={'Authorization':'Bearer '+token,'Origin':base}
    def read():
        book=page.request.get(base+PAPER,headers=headers).json()['paper']
        assert all(not row['positions'] and not row['tradesTotal'] for row in book.values())
        return {key:{k:row.get(k) for k in ('cash','initial','enabled','realized','trackingRevision','trackingFingerprint')} for key,row in book.items()}
    original=read()
    writes=[]
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('request',lambda req:writes.append(req.post_data_json['action']) if req.method=='POST' and req.url==base+PAPER else None)
    page.goto(base+NOVA+'paper?focus=maintenance-pre')
    controls=page.locator('main details[data-paper-maintenance=pre]')
    expect(controls).to_be_visible(timeout=20000)
    hit=lambda x:x.tap() if width<500 else x.click()
    dialog=page.get_by_role('alertdialog')
    results={}
    for kind,label in ACTIONS.items():
        button=controls.get_by_role('button',name=label)
        if not controls.evaluate('el=>el.open'):
            hit(controls.locator(':scope > summary'))
        body={'action':kind,'account':'pre'}
        def submit(extra):
            return page.request.post(base+PAPER,headers=headers,data={**body,**extra}).json()
        if replica:
            expect(button).to_be_disabled()
            expect(controls).to_contain_text('副本不能修复仓位或归档流水')
            for extra in [{},{'expectedRevision':1,'expectedEnabled':False,'expectedFingerprint':'0'*64}]:
                rejected=submit(extra)
                assert rejected['ok'] is False and rejected['replica'] is True
            assert not writes
            results[kind]={'legacyAndVersionedRefused':True,'controlsDisabled':True}
        else:
            assert not submit({'positions':[]})['ok']
            assert not submit({'expectedRevision':0})['ok']
            assert submit({})['changed']==0
            before=len(writes)
            hit(button)
            hit(dialog.get_by_role('button',name='取消'))
            assert len(writes)==before
            # Drop only the response after the actual server executed the request.
            def lose(route):
                if route.request.method=='POST':
                    response=route.fetch()
                    assert response.json()['changed']==0
                    return route.abort()
                route.continue_()
            page.route(base+PAPER,lose)
            hit(button)
            hit(dialog.get_by_role('button',name='确认执行'))
            expect(page.get_by_text('请核对最新账本，勿重复提交',exact=False).first).to_be_visible()
            expect(dialog).to_have_count(0)
            assert writes[before:]==[kind]
            page.unroute(base+PAPER,lose)
            hit(button)
            with page.expect_response(lambda r:r.url==base+PAPER and r.request.method=='POST') as response:
                hit(dialog.get_by_role('button',name='确认执行'))
            receipt=response.value.json()
            assert receipt['ok'] and receipt['changed']==0 and receipt['accountId']=='pre'
            expect(dialog).to_have_count(0)
            expect(page.get_by_text('已回读核对',exact=False).first).to_be_visible()
            results[kind]={'legacyNoChange':True,'staleOrForeignRejected':True,'lostReplyPosts':1,
                           'retryAfterFreshConfirmation':True,'changed':receipt['changed'],'revision':receipt['revision']}
        assert read()==original
    assert not errors,errors
    page.close()
    return {'replica':replica,'width':width,'actions':results,'bothBooksUnchanged':True,'pagePosts':writes}


def run(browser,replica):
    with tempfile.TemporaryDirectory() as tmp,socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
        sock.close()
        base=f'http://127.0.0.1:{port}'
        # A passive loopback listener reports any unintended upstream connection.
        with socket.socket() as listener:
            listener.bind(('127.0.0.1',0))
            listener.listen()
            if replica:
                upstream={'enabled':True,'url':'http://127.0.0.1:'+str(listener.getsockname()[1]),'token':'local-only'}
                (Path(tmp)/'config.json').write_text(json.dumps({'pushRole':'replica','syncUpstream':upstream}))
            process,password=launch(Path(tmp),None,None,None,port)
            try:
                context=browser.new_context()
                for _ in range(90):
                    try:
                        if context.request.get(base+'/api/lock/status',timeout=1000).ok:
                            break
                    except Exception:
                        time.sleep(.25)
                token=context.request.post(base+'/api/lock/unlock',data={'password':password,'role':'edit','fp':'PAPER62_EDITOR'}).json()['token']
                result=[exercise(browser,base,token,replica,width) for width in [1440,390]]
                context.close()
                listener.settimeout(.25)
                try:
                    connection,_=listener.accept()
                except socket.timeout:
                    return result
                connection.close()
                raise AssertionError('unexpected upstream connection')
            finally:
                process.terminate()
                process.wait()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        rows=run(browser,True)+run(browser,False)
        Path(sys.argv[1]).write_text(json.dumps({'rows':rows,'upstreamConnections':0,'nonemptyAnomaliesVerified':False},ensure_ascii=False,indent=2)+'\n')
