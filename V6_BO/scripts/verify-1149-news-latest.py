"""RT076. Compare historical and latest queries on an immutable copy of real local news."""
import hashlib
from zoneinfo import ZoneInfo
from datetime import datetime, timezone
from pathlib import Path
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
    def post(name,body,key=None):
        return request(port,LOCK+name,'POST',body,key)[1]
    archive=root/"data/news-evidence"
    shutil.copytree(Path(sys.argv[1]),archive)
    with server(root,setup) as port:
        assert post('setup',dict(password=password,role='edit',setupToken=setup))['ok']
        editor=post('unlock',dict(role='edit',password=password,fp=secrets.token_hex(12)))['deviceToken']
        assert post('change',dict(role='view',password=password,newPassword=viewer),editor)['ok']
        pending=post('trust',dict(password=viewer,role='view',fp=secrets.token_hex(12),name='Viewer'))
        assert post('pending-approve',dict(req=pending['req'],allow=True),editor)['ok']
        reader=request(port,LOCK+'pending-status?req='+pending['req'])[1]['token']
        base='http://127.0.0.1:'+str(port)
        route='/api/research/news-evidence'
        def digest():
            return hashlib.sha256(b''.join(p.read_bytes() for p in sorted(archive.glob('*.json')))).hexdigest()
        before=digest()
        records=[json.loads(p.read_bytes()) for p in sorted(archive.glob('*.json'))]
        rows=[r for r in records if '600418' in r['evidence']['securities']]
        cutoff=max(r['recordedAt'] for r in rows)
        stamp=datetime.fromtimestamp(cutoff/1000,ZoneInfo('Asia/Shanghai')).replace(tzinfo=None).isoformat(timespec='milliseconds')
        hashes={r['eventHash'] for r in rows}
        for token in (None,reader):
            rejected=request(port,route+'?symbol=600418',token=token)[1]
            assert rejected.get('locked') and 'result' not in rejected
        results=[]
        for width in (1440,390):
            page=browser.new_page(viewport={'width':width,'height':950},has_touch=width==390,service_workers='block')
            page.set_default_timeout(9000)
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(editor)+");localStorage.setItem('qd_role','edit')")
            page.goto(base+'/nova/index.html#/lab/evidence',wait_until='domcontentloaded')
            group=page.locator('section').filter(has=page.get_by_role('heading',name='原文证据室',exact=True)).last
            code=group.get_by_label('证券代码（留空查看全部）',exact=True)
            code.fill('600418')
            time=group.locator('input[type=datetime-local]').first
            time.fill(stamp)
            def fetch(label='读取新闻与公告证据'):
                with page.expect_response(lambda r:r.url.startswith(base+route+'?')) as response:
                    group.get_by_role('button',name=label,exact=True).click()
                payload=response.value.json()
                assert payload['ok'],payload.get('error')
                data=payload['result']
                assert data['attention']['symbol']=='600418' and {x['eventHash'] for x in data['rows']}==hashes
                for row in rows:
                    expect(group).to_contain_text(row['evidence']['title'])
                return data['asOf']
            assert fetch()==cutoff
            expect(group).to_contain_text('历史研究截点')
            now=fetch('刷新至最新')
            assert now>cutoff and not time.input_value(),(cutoff,now,time.input_value())
            expect(group).not_to_contain_text('历史研究截点')
            page.route('**/api/research/news-evidence?*',lambda r:r.abort(),times=1)
            with page.expect_event('requestfailed',predicate=lambda r:r.url.startswith(base+route+'?')):
                group.get_by_role('button',name='读取新闻与公告证据',exact=True).click()
            expect(group).not_to_contain_text(rows[0]['evidence']['title'])
            assert fetch()==now
            code.fill('600519')
            expect(group).not_to_contain_text(rows[0]['evidence']['title'])
            results.append(dict(width=width,latest=now,cleared=True,retrySameCutoff=True))
            page.close()
        assert before==digest() and not inbox(root)
        return dict(archive=before,unchanged=True,symbol='600418',records=len(records),events=sorted(hashes),
                    historical=cutoff,views=results,viewerAnonymousLocked=True,notifications=0,live=False)
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        result=check(Path(folder),browser)
        browser.close()
    with open(sys.argv[2],'x') as out:
        json.dump(result,out,ensure_ascii=False,indent=2)
        out.write('\n')
