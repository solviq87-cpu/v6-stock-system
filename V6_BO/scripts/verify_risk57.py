"""Confirm isolated, account-bound risk preferences through the real workbench."""
import sys
import hashlib
import json
from pathlib import Path
import runpy
import shutil
import socket
import tempfile
import time
from urllib.request import urlopen
from playwright.sync_api import expect,sync_playwright
from verify_wash55 import local_pair


def check(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    entry=base+'/nova/index.html#/assets/risk'
    url=base+'/api/risk-workbench'
    alerts=url+'/alerts'
    events=root/'wash-events'
    events.write_text('')
    def accounts():
        return {p.relative_to(root):hashlib.sha256(p.read_bytes()).hexdigest()
                for p in (root/'accounts').rglob('*') if p.is_file() and not p.name.endswith('.lock')}
    def read(account):
        r=editor.request.get(url+'?account='+account,headers=headers).json()
        assert r['ok'] and r['result']['runtime']['privateChannel']=='unconfigured'
        return r['result']
    def post(data,auth=headers,query=''):
        return editor.request.post(alerts+query,headers=auth,data=data)
    report=read('pool')
    secondary=read('pre')
    before=accounts()
    assert report['accountEpoch'] and report['alerts'] and secondary['alerts']
    assert report['accountEpoch']!=secondary['accountEpoch']
    start=report['alerts']['revision']
    request=dict(action='mute',accountId='pool',accountEpoch=report['accountEpoch'],classification='general',
                 mutedUntil=int(time.time()*1000)+1800000,expectedRevision=start)
    for who in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        assert not post(request,who).json().get('ok')
    assert post(request,query='?account=pre').status==400
    assert post(dict(request,rootCauseId='unknown')).status==400
    assert post(dict(request,action='view')).status==400
    assert post(dict(request,accountEpoch=secondary['accountEpoch'])).status==409
    assert read('pool')['alerts']['revision']==start
    result=dict(scope='temporary unconfigured isolated accounts, no receiver or market execution',
                viewerAndAnonymousDenied=True,badScopeRejected=3,crossEpochRejected=True,widths={})
    for width in [1440,390]:
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=930),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.set_default_timeout(20000)
        page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
        page.goto(entry,wait_until='domcontentloaded')
        workbench=page.locator('[data-risk-workbench]')
        mute=workbench.get_by_role('button',name='一般信息静音30分钟',exact=True)
        restore=workbench.get_by_role('button',name='恢复一般信息通知',exact=True)
        expect(mute).to_be_enabled()
        initial=read('pool')
        observed=[]
        writes=[]
        page.on("request",lambda req:writes.append(req.method) if req.url==alerts else None)
        def interrupt_once(route):
            original=route.fetch()
            assert original.json()['ok']
            observed.append(original.json()['result']['revision'])
            route.abort('connectionreset')
        # Only the first response is lost, after the original server accepted it.
        page.route(alerts,interrupt_once,times=1)
        mute.click()
        expect(restore).to_be_enabled()
        muted=read('pool')
        assert observed==[initial['alerts']['revision']+1]==[muted['alerts']['revision']]
        assert muted['alerts']['preferences']['generalMutedUntil']>int(time.time()*1000)
        assert writes==["POST"]
        assert post(request).status==409
        assert read('pre')['alerts']['revision']==secondary['alerts']['revision']
        page.reload(wait_until='domcontentloaded')
        expect(restore).to_be_enabled()
        with page.expect_response(lambda r:r.url==alerts and r.request.method=='POST') as response:
            restore.click()
        assert response.value.json()['ok']
        expect(mute).to_be_enabled()
        final=read('pool')
        assert writes==["POST","POST"]
        assert final['alerts']['revision']==observed[0]+1 and final['alerts']['preferences']['generalMutedUntil'] is None
        for snapshot in (initial,final):
            snapshot["rules"].pop("generatedAt",None)
        assert initial['rules']==final['rules'] and initial['summary']['unknown']==final['summary']['unknown']
        assert final['recoveryReview']['riskCleared'] is False and accounts()==before
        assert not events.read_text()
        result['widths'][width]=dict(revisions=[initial['alerts']['revision'],observed[0],final['alerts']['revision']],
            posts=len(writes),persistedAfterLostReply=True,otherAccountUnchanged=True,oldRevisionDenied=True,
            originalRulesUnchanged=True,unknown=final['summary']['unknown'],riskCleared=False,pushCalls=0)
        print(width,result['widths'][width],flush=True)
        page.close()
    return result


def main():
    HERE=Path(__file__).resolve().parent
    launch = runpy.run_path(str(HERE / 'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as temp:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        process, password = launch(Path(temp), None, None, None, port, measure_wash=True)
        try:
            for _ in range(100):
                assert process.poll() is None
                try:
                    with urlopen(base + '/api/lock/status', timeout=1):
                        break
                except OSError:
                    time.sleep(.25)
            else:
                raise TimeoutError('Temporary server did not start')
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
                result = check(browser, base, password, Path(temp))
                browser.close()
            with Path(sys.argv[1]).open('x') as output:
                json.dump(result, output, ensure_ascii=False, indent=2)
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == '__main__':
    main()
