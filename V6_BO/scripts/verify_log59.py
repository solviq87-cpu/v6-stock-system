"""Read an isolated copy of actual non-delivery logs. No channels or notifications."""
from collections import Counter
from datetime import datetime,timezone,timedelta
import hashlib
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


def check(browser,base,password,root):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    url=base+'/api/push-log'
    events=root/'wash-events'
    events.write_text('')
    def get(suffix='',auth=headers):
        return editor.request.get(url+suffix,headers=auth)
    for who in (origin,dict(origin,Authorization='Bearer '+visitor)):
        assert not get(auth=who).json().get('ok')
    for suffix in ['?n=2x','?only=bogus','?only=sent&only=sent','?planNotice=bad&n=2']:
        assert get(suffix).status==400
    receipt=get('?n=200')
    assert 'no-store' in receipt.headers['cache-control']
    data=receipt.json()
    originals=json.loads(Path(sys.argv[1]).read_text())
    def identities(items):
        totals=Counter()
        for row in items:
            day=datetime.fromtimestamp(row['ts']/1000,timezone(timedelta(hours=8))).date()
            totals[day,row.get('title'),row.get('status')]+=row.get('n',1)
        return totals
    rows=data['log']
    assert len(rows)==data['count']==data['shown'] and rows
    assert identities(originals)<=identities(rows)
    assert all(not x.get('extra',{}).get('planNotice') for x in rows)
    assert not get('?n=200&only=sent').json()['log'] and data['sentToday']==0
    report=dict(scope='copy of retained non-delivery records, no configured receiver',viewerAndAnonymousDenied=True,
                rejectedSelectors=4,originalCount=len(originals),originalOccurrences=sum(identities(originals).values()),sentToday=data['sentToday'],planNotice=False,
                digest=hashlib.sha256(receipt.body()).hexdigest(),widths={})
    for width in [1440,390]:
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=960),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        with page.expect_response(url+'?n=200') as reply:
            page.goto(base+'/nova/index.html#/inbox/push',wait_until='domcontentloaded')
        snapshot=reply.value.json()
        rows=snapshot['log']
        assert identities(originals)<=identities(rows)
        assert snapshot['count']==snapshot['shown']==len(rows) and snapshot['sentToday']==0
        assert not any(r.get('extra',{}).get('planNotice') for r in rows)
        expect(page.get_by_text('已读取 '+str(len(rows))+' 条 · 匹配',exact=False).first).to_be_visible()
        group=page.locator('select[name=push-reading-group]')
        delivery=page.locator('select[name=push-delivery]')
        records=page.locator('article.fy-push-record')
        seen=[]
        occurrences=[]
        for name in ('','internal'):
            group.select_option(name)
            seen.extend(records.locator('h3').all_text_contents())
            occurrences.extend(records.locator('[data-push-occurrences]').evaluate_all(
                '(nodes)=>nodes.map(n=>Number(n.dataset.pushOccurrences))'))
            if records.count():
                first=records.first
                first.locator('summary').first.click()
                expect(first).to_contain_text('原始状态')
                title=first.locator('h3').inner_text()
                assert any(x['status'] in first.inner_text() and x['title']==title for x in rows)
                first.locator('summary').first.click()
        assert sorted(occurrences)==sorted(r['n'] for r in rows if r.get('n',1)>1)
        assert sorted(seen)==sorted(x['title'] for x in rows),(len(seen),len(rows))
        with page.expect_response(url+'?n=200&only=sent') as filtered:
            delivery.select_option('sent')
        assert filtered.value.json()['log']==[]
        expect(page.get_by_text('本次筛选没有匹配记录',exact=True)).to_be_visible()
        delivery.select_option('')
        group.select_option('')
        page.route(url+'?n=200',lambda r:r.abort('connectionreset'),times=1)
        page.locator('.fy-push-filters').get_by_role('button',name='重新读取').click()
        expect(page.get_by_text('历史流水读取失败或字段缺失',exact=False).first).to_be_visible()
        expect(records).to_have_count(0)
        with page.expect_response(url+'?n=200') as retried:
            page.locator('.fy-push-filters').get_by_role('button',name='重新读取').click()
        recovered=retried.value.json()['log']
        assert identities(originals)<=identities(recovered)
        expect(page.get_by_text('已读取 '+str(len(recovered))+' 条 · 匹配',exact=False).first).to_be_visible()
        field=page.evaluate("""async ()=>{
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const api=async url=>(await fetch(url,{headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')}})).json();
          const check=await readCardEvidence({api,code:'600418',role:'edit',signal:new AbortController().signal,onlyPaths:['/api/push-log']});
          return check.cards.find(c=>c.cardId==='C11').fields.filter(f=>f.route==='/api/push-log').map(f=>[f.field,f.state]);
        }""")
        print(width,field,flush=True)
        assert dict(field)['log[]']=='ok' and dict(field)['result']!='ok'
        report['widths'][width]=dict(visible=len(seen),shown=snapshot["shown"],occurrences=sum(occurrences)+len(seen)-len(occurrences),recovered=True,sentOnly=0,fields=dict(field))
        page.close()
    assert not events.read_text()
    return report
def main():
    HERE=Path(__file__).resolve().parent
    launch = runpy.run_path(str(HERE / 'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as temp:
        shutil.copyfile(sys.argv[1],Path(temp)/"pushlog.json")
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
