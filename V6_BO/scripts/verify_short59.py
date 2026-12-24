"""Read actual market archive on isolated shortline review and recover lost note acknowledgements."""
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


def check(browser, base, password, root):
    editor, _, token, visitor, origin, headers = local_pair(browser, base, password)
    url = base+'/api/research/shortline'
    file = root/'data/shortline-research/research.json'
    events = root/'wash-events'
    events.write_text('')
    source = file.read_bytes()
    state = json.loads(source)['state']
    start = state['revision']
    market = next(x for x in state['market'] if x['date']=='2026-12-18')
    assert market['shClose'] == 3619.74
    example = {'revision':start,'action':'review:note',
               'payload':dict(kind='annotation',date=market['date'],text='临时核验')}
    for auth in [origin, dict(origin, Authorization='Bearer '+visitor)]:
        for method in ('GET','POST'):
            r = editor.request.fetch(url,method=method,headers=auth,data=example if method=='POST' else None)
            assert not r.json().get('ok') and 'state' not in r.json()

    def read():
        response = editor.request.get(url,headers=headers)
        assert response.ok and 'no-store' in response.headers['cache-control']
        doc = response.json()['state']
        assert doc['book']['id']=='main' and doc['permissions']['canWrite'] and doc['permissions']['role']=='edit'
        assert doc['market']==state['market'] and doc['canTrade'] is False and doc['canNotify'] is False
        return doc

    denied = [
        editor.request.get(url+'?view=home',headers=headers),
        editor.request.get(url,headers=dict(headers,**{'X-V6-Research-Book':'wrong'})),
        editor.request.get(url,headers=dict(headers,**{'X-V6-Research-View':'wrong'})),
        editor.request.post(url,headers=headers,data=dict(example,extra=True)),
        editor.request.post(url,headers=headers,data=dict(example,payload={})),
        editor.request.post(url,headers=headers,data=dict(example,revision=start-1)),
    ]
    print([r.status for r in denied],flush=True)
    assert [r.status for r in denied]==[400,400,400,400,422,409]
    assert all(not r.json()['ok'] and 'state' not in r.json() for r in denied)
    assert read()['revision']==start and file.read_bytes()==source
    report=dict(scope='temporary native shortline review, annotations only, no trading or notices',
                day=market['date'],shClose=market['shClose'],digest=hashlib.sha256(source).hexdigest(),
                rejected=[r.status for r in denied],deniedUnchanged=True,excludedReadsAndWrites=4,widths={})
    for width in (1440,390):
        before = read()
        page = browser.new_page(service_workers='block',viewport=dict(width=width,height=960),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.set_default_timeout(18000)
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.goto(base+'/nova/index.html#/lab/shortline-review',wait_until='domcontentloaded')
        add = page.get_by_role('button',name='添加批注',exact=True)
        expect(add).to_be_visible(timeout=35000)
        expect(page.get_by_label('复盘截止日期')).to_have_value(market['date'])
        calls=[]
        def lose(route):
            req=route.request
            if req.method=='GET':
                if not req.headers.get('x-v6-research-view'):
                    calls.append('GET')
                route.continue_()
                return
            calls.append(req.post_data_json['action'])
            if calls==['review:note']:
                web=route.fetch()
                assert web.json()['ok'] and web.json()['state']['revision']==before['revision']+1
                route.abort('connectionreset')
            else:
                route.continue_()
        page.route(url,lose)
        note='临时复核 '+str(width)+' · '+market['date']+' 上证收盘 '+str(market['shClose'])
        dialog = page.get_by_role('dialog',name='添加复盘批注')
        submit = dialog.get_by_role('button',name='确认保存')
        def save(text):
            add.click()
            dialog.locator('textarea[name=text]').fill(text)
            submit.click()
        save(note)
        expect(dialog).to_contain_text('已重读当前账户',timeout=20000)
        expect(submit).to_be_disabled()
        dialog.get_by_role('button',name='取消').click()
        expect(page.locator('[data-notes]')).to_contain_text(note)
        assert calls==['review:note','GET'],calls
        second=note+' · 补充核验'
        save(second)
        expect(dialog).to_have_count(0,timeout=15000)
        expect(page.locator('[data-notes]')).to_contain_text(second)
        assert calls==['review:note','GET','review:note'],calls
        page.reload(wait_until='domcontentloaded')
        expect(add).to_be_visible(timeout=35000)
        expect(page.locator('[data-notes]')).to_contain_text(second)
        final=read()
        assert final['revision']==before['revision']+2
        assert final['notes'][:len(before['notes'])]==before['notes']
        added=final['notes'][len(before['notes']):]
        assert [n['text'] for n in added if n['kind']=='annotation']==[note,second]
        assert all(n['date']==market['date'] and (n['kind']=='annotation' or
                   n['kind']=='brief' and n['source']=='V6 自动复盘') for n in added)
        assert any(n['kind']=='brief' and n['date']==market['date'] for n in final['notes'])
        assert not events.read_text()
        report['widths'][width]=dict(start=before['revision'],end=final['revision'],annotationsAdded=2,automaticBriefsAdded=len(added)-2,
            mutationCalls=calls[:3],modalBlocked=True,reloaded=True,marketUnchanged=True,pushCalls=0)
        print(width,report['widths'][width],flush=True)
        page.close()
    return report


def main():
    HERE=Path(__file__).resolve().parent
    launch = runpy.run_path(str(HERE / 'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as temp:
        destination=Path(temp)/"data/shortline-research/research.json"
        destination.parent.mkdir(parents=True)
        shutil.copyfile(sys.argv[1], destination)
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
            with Path(sys.argv[2]).open('x') as output:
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
