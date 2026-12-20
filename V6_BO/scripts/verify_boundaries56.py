"""Use only a new, disposable loopback copy. No content, tokens or downloads in the report."""
import json
from pathlib import Path
import runpy
import shutil
import socket
import sys
import tempfile
import time
from urllib.request import urlopen
from playwright.sync_api import expect, sync_playwright
from verify_wash55 import local_pair


def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    view=dict(origin,Authorization='Bearer '+visitor)
    url=base+'/api/'
    entry=base+'/nova/index.html#/settings/source'
    result=dict(scope='isolated loopback copy only; no executed changes or production files',pools={},widths={})
    for client,role,cred in [(page,'edit',token),(viewer,'view',visitor)]:
        client.add_init_script("localStorage.setItem('qd_device',"+json.dumps(cred)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        client.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        client.set_default_timeout(25000)
    (root/'wash-events').write_text('')
    req=page.request
    for route in ('quant-picks','intraday-strong','auction-resonance'):
        path=url+route
        assert req.get(path,headers=origin).json().get('locked')
        assert req.post(path,headers=view,data={}).json().get('readOnly')
        for bad in ['?max=0','?board=main&board=gem','?force=0&force=1','?archiveOnly=0','?publishedOnly=1']:
            assert req.get(path+bad,headers=headers).status==400
        assert req.post(path+'?archiveOnly=1',headers=headers,data={}).status==400
        assert req.put(path,headers=headers,data={}).status==405
        for role in (view,headers):
            read=req.get(path+'?board=main&max=30',headers=role)
            body=read.json()
            assert 'no-store' in read.headers['cache-control']
            assert body['board']=='main' and body['freezeUnavailable'] and body['items']==[] and 'count' not in body
        result['pools'][route]=dict(anonymousLocked=True,viewWriteDenied=True,invalidRejected=7,
            recoveredReads=['view','edit'],missingArchiveNotZero=True)
    print('closed pool checks complete',flush=True)
    selected='themeMap.json'
    target=root/selected
    initial=target.read_bytes()
    single=url+'source?file='+selected
    bulk=url+'source-all'
    for who in (origin,view):
        for path in (single,bulk):
            denied=req.get(path,headers=who).json()
            assert not denied.get('ok') and not any(k in denied for k in ('source','content'))
        assert not req.post(url+'source',headers=who,data=dict(file=selected,content='{}')).json().get('ok')
        assert target.read_bytes()==initial
    assert not req.get(single+'&file='+selected,headers=headers).json()['ok']
    assert not req.get(bulk+'?file='+selected,headers=headers).json()['ok']
    assert not req.post(bulk,headers=headers,data={}).json()['ok']
    viewer.goto(entry)
    expect(viewer.locator('[name=source-file]')).to_have_count(0)
    result['source']=dict(anonymousDenied=True,viewDenied=True,ambiguousDenied=True,viewerEditorHidden=True)
    page.goto(entry)
    selector=page.locator('select[name=source-file]')
    content=page.get_by_label('源文件内容',exact=True)
    button=lambda name:page.get_by_role('button',name=name,exact=True)
    def read():
        with page.expect_response(lambda r:r.url.startswith(url+'source?file=')) as info:
            button('读取文件').click()
        response=info.value
        assert 'no-store' in response.headers['cache-control']
        data=response.json()
        assert data['file']==selected and data['ok'] and len(data['revision'])==64
        assert data['content'].encode()==target.read_bytes()
        page.wait_for_function("document.querySelector('textarea[aria-label=源文件内容]')?.value.length>0")
        assert content.input_value()==data['content']
        return data['revision']
    def save():
        button('预览保存').click()
        with page.expect_response(lambda r:r.url==url+'source' and r.request.method=='POST') as info:
            button('确认执行').click()
        return info.value.json()
    for width in (1440,390):
        page.set_viewport_size(dict(width=width,height=890))
        selector.select_option(selected)
        revision=read()
        before=target.read_bytes()
        # Change only whitespace in the temporary JSON mapping. Never execute or export code.
        draft=before.decode()+' '
        content.fill(draft)
        with page.expect_download() as dl:
            button('下载已读取文件').click()
        download=dl.value
        assert download.path().read_bytes()==before
        download.delete()
        button('预览保存').click()
        page.get_by_role('alertdialog').get_by_role('button',name='取消').click()
        assert target.read_bytes()==before
        saved=save()
        assert saved['ok'] and saved['file']==selected and saved['revision']!=revision
        assert target.read_bytes()==draft.encode() and (root/(selected+'.bak')).read_bytes()==before
        assert read()==saved['revision']
        invalid=req.post(url+'source',headers=headers,data=dict(file=selected,content='{',expectedRevision=saved['revision'])).json()
        assert invalid['ok'] is False and target.read_bytes()==draft.encode()
        stale=req.post(url+'source',headers=headers,data=dict(file=selected,content=before.decode(),expectedRevision=revision)).json()
        assert stale['code']=='SOURCE_CHANGED' and target.read_bytes()==draft.encode()
        assert (root/(selected+'.bak')).read_bytes()==before
        assert read()==saved['revision']
        with page.expect_download() as dl:
            with page.expect_response(lambda r:r.url==bulk) as res:
                button('下载源代码汇总').click()
        download=dl.value
        assert 'no-store' in res.value.headers['cache-control']
        report=res.value.json()
        assert report['complete'] and report['expectedCount']==report['count'] and not report['missing']
        assert download.path().read_bytes()==report['source'].encode()
        download.delete()
        result['widths'][width]=dict(file=selected,downloadMatchesRead=True,cancelUnchanged=True,
            changedOnlyWhitespace=True,saveReadback=True,backupVerified=True,staleRejected=True,invalidRejected=True,
            fullCount=report['count'],exportMatches=True)
        print('verified',width,flush=True)
    assert json.loads(initial)==json.loads(target.read_bytes())
    assert not (root/'wash-events').read_text()
    return result


def recovery(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.set_default_timeout(20000)
    view=dict(origin,Authorization='Bearer '+visitor)
    api=base+'/api/'
    page.goto(base+'/nova/muse-live.html',wait_until='domcontentloaded')
    expect(page.locator('#pillRole')).to_contain_text('身份：编辑')
    page.locator('#inCardId').fill('C34')
    page.locator('#btnCard').click()
    link=page.locator('#outCard a[data-original-card="C34"]')
    expect(link).to_have_attribute('href','/nova/index.html#/settings/source')
    link.click()
    page.wait_for_url(base+'/nova/index.html#/settings/source')
    page.locator('[name=source-file]').select_option('themeMap.json')
    req=page.request
    original=(root/'themeMap.json').read_bytes()
    requests=['source?file=themeMap.json','source-all','opportunity-radar']
    probe="""async routes=>Promise.all(routes.map(async path=>{
      try{
       const response=await fetch('/api/'+path,{headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')},cache:'no-store'});
       const x=await response.json();
       return x.ok===true&&(path==='source-all'?x.complete&&x.count===x.expectedCount&&x.size===x.source.length:
        path==='opportunity-radar'?Number.isSafeInteger(x.result.revision):x.file==='themeMap.json'&&x.content.length>0)?'confirmed':'unverified';
      }catch{return 'transport-error';}
    }))"""
    page.context.set_offline(True)
    try:
        assert page.evaluate(probe,requests)==['transport-error']*3
    finally:
        page.context.set_offline(False)
    assert page.evaluate(probe,requests)==['confirmed']*3
    page.get_by_role('button',name='读取文件',exact=True).click()
    expect(page.get_by_text('已读取 themeMap.json',exact=True)).to_be_visible()
    assert page.get_by_label('源文件内容',exact=True).input_value().encode()==original
    # A missing file in a disposable source collection must make the export partial.
    file=root/'themeMap.json'
    removed=root/'public/nova/mark.svg'
    backup=removed.read_bytes()
    try:
        removed.unlink()
        partial=req.get(api+'source-all',headers=headers).json()
        assert not partial['complete'] and 'public/nova/mark.svg' in partial['missing']
    finally:
        removed.write_bytes(backup)
    assert page.evaluate(probe,['source-all'])==['confirmed']
    assert file.read_bytes()==original
    for suffix,data in [('auth/code',dict(role='view')),('lock/revoke',dict(id='12345678'))]:
        for who in [origin,view]:
            denied=req.post(api+suffix,headers=who,data=data).json()
            assert 'code' not in denied and not denied.get('ok') and not denied.get('revoked')
    devices=lambda:req.get(api+'lock/devices',headers=headers).json()['items']
    d=devices()
    target=next(x for x in d if x['role']=='view')['id']
    for role in [None,True,'invalid']:
        bad=req.post(api+'auth/code',headers=headers,data=dict(role=role)).json()
        assert not bad['ok'] and 'code' not in bad
    for key in ['',target[:7]]:
        assert not req.post(api+'lock/revoke',headers=headers,data=dict(id=key)).json()['ok']
    assert {x['id'] for x in devices()}=={x['id'] for x in d}
    issued=req.post(api+'auth/code',headers=headers,data=dict(role='view')).json()
    assert issued['ok'] and issued['code']
    revoke=lambda:req.post(api+'lock/revoke',headers=headers,data=dict(id=target)).json()
    assert revoke()['revoked']==1
    again=revoke()
    assert not again['ok'] and again.get('revoked')==0
    assert req.get(api+'lock/status',headers=view).json().get('role') is None
    assert req.get(api+'lock/status',headers=headers).json()['role']=='edit'
    return dict(scope='isolated loopback account; Chromium offline transport and reconnect; temporary export omission restored',
                C34='settings/source',disconnected=requests,recovered=requests,partialExportRestored=True,
                viewerAndAnonymousDenied=['auth/code','lock/revoke'],invalidRolesRejected=3,
                devicesPreservedAfterInvalid=True,issuedAfterRefusal=True,revokedOnce=True,repeatedRevokeDenied=True,
                editorStillValid=True,viewerInactive=True)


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
                test = recovery if '--recovery' in sys.argv[2:] else verify
                result = test(browser, base, password, Path(temp))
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
