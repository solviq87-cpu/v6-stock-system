"""Follow C26 into the original workbook preview with retained exchange rows."""
import argparse
import hashlib
import json
from pathlib import Path
import runpy
import shutil
import socket
import tempfile
import time
from urllib.parse import urlparse

from openpyxl import Workbook
from playwright.sync_api import expect, sync_playwright

API = '/api/research/import-workbook'
FOCUS = '/nova/index.html#/lab/sources?focus=workbook'


def build_workbook(retained, target):
    source = json.loads(retained.read_text())
    original = {row['code']: row for row in source['roster']['entries']}
    quotes = {row['code']: row for row in source['snapshot']['stocks']}
    workbook = Workbook()
    codes = ['600000', '600519']
    for i, code in enumerate(codes):
        roster, quote = original[code], quotes[code]
        sheet = workbook.active if i == 0 else workbook.create_sheet()
        sheet.title = '收盘摘录 ' + code
        assert roster['name'] and quote['code'] == code and quote['tradeDate'] == source['snapshot']['date']
        sheet.append(['代码', '名称', '原收盘价', '原交易日'])
        sheet.append([code, roster['name'], quote['price'], quote['tradeDate']])
    workbook.save(target)
    return {'tradeDate': source['snapshot']['date'], 'codes': codes,
            'rosterSource': source['roster']['source'], 'quoteSource': 'tencent',
            'archiveSha256': hashlib.sha256(retained.read_bytes()).hexdigest(),
            'uploadedSha256': hashlib.sha256(target.read_bytes()).hexdigest(),
            'workbookOrigin': 'isolated worksheet built from unmodified historical listing and price rows'}


def run(browser, base, password, sample_path, source, output, *, native=False, editor_token=None):
    auth = browser.new_page()
    for _ in range(120):
        try:
            if auth.request.get(base + '/api/lock/status', timeout=700).ok:
                break
        except Exception:
            time.sleep(.25)
    report = {'source': source, 'widths': {}}
    for width in (1440, 390):
        page = browser.new_page(service_workers='block', viewport={'width':width,'height':960},
                                has_touch=width==390, is_mobile=width==390)
        page.set_default_timeout(45000)
        token = editor_token or auth.request.post(base + '/api/lock/unlock', data={
            'password': password, 'role': 'edit', 'fp': 'FAYO_QA_BOOK55_' + str(width)
        }).json()['token']
        page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(token) +
                             ");localStorage.setItem('qd_role','edit')")
        errors, api_posts = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda req: api_posts.append(urlparse(req.url).path)
                if req.method=='POST' and urlparse(req.url).path.startswith('/api/') else None)
        if native:
            page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
            if width==390:page.locator('#menuBtn').click()
            menu=page.locator('#sideDrawer' if width==390 else '.desk-groups')
            group=menu.locator('.dgroup').filter(has=page.locator('[data-go="research"]')).first
            if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
            group.locator('[data-go="research"]').first.click()
            page.locator('[data-card-load="C26"]').click()
            anchor=page.locator('#cardData-C26').get_by_role('link',name='预览股票清单')
        else:
            page.goto(base + '/nova/muse-live.html', wait_until='domcontentloaded')
            expect(page.locator('#pillRole')).to_contain_text('身份：编辑')
            page.locator('#inCardId').fill('C26')
            page.locator('#btnCard').click()
            anchor = page.locator('#outCard a[data-original-card="C26"]')
        expect(anchor).to_have_attribute('href', FOCUS)
        anchor.click()
        page.wait_for_url(base + FOCUS)
        original = page.locator('[data-research-workspace="sources"]')
        workbook = original.locator('section').filter(
            has=page.get_by_role('heading',name='股票清单入口',exact=True)).last
        upload = workbook.get_by_label('股票清单文件',exact=True)
        expect(upload).to_be_visible()
        expect(workbook.locator('details').first).to_have_attribute('open','')
        assert API not in api_posts
        report['widths'][str(width)] = dict(c26Href=FOCUS, openedForm=True)
        output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
        upload.set_input_files(str(sample_path))
        submit = workbook.get_by_role('button',name='预览清单',exact=True)
        choice = workbook.get_by_role('button',name='选择研究',exact=True)

        def preview():
            with page.expect_response(lambda r:r.url==base+API and r.request.method=='POST') as read:
                submit.click()
            response=read.value.json()
            assert response.get('ok') is True, response.get('error')
            return response['result']

        catalogue = preview()
        assert catalogue['selected'] is None and catalogue['preview'] is None
        assert [s['name'] for s in catalogue['sheets']] == ['收盘摘录 ' + code for code in source['codes']]
        sheet = workbook.get_by_label('工作表',exact=True)
        first = source['codes'][0]
        sheet.select_option('收盘摘录 ' + first)
        first_result = preview()
        assert [row['code'] for row in first_result['preview']['items']] == [first]
        expect(choice).to_be_visible()
        second = source['codes'][1]
        sheet.select_option('收盘摘录 ' + second)
        expect(choice).to_have_count(0)
        # Send a real request for the exact second sheet; substitute the earlier
        # genuine response to exercise the client-side scope check only.
        def stale(route):
            reply = route.fetch()
            assert reply.json()['result']['selected'] == '收盘摘录 ' + second
            route.fulfill(response=reply,json={'ok':True,'result':first_result})
        page.route(base + API, stale, times=1)
        rejected = preview()
        assert rejected['selected'] == '收盘摘录 ' + first
        expect(workbook.get_by_text('预览回执与所选工作表不一致，请重新读取',exact=True)).to_be_visible()
        expect(choice).to_have_count(0)
        selected = preview()
        assert selected['selected'] == '收盘摘录 ' + second
        assert selected['persisted'] is False and selected['canTrade'] is False
        assert [row['code'] for row in selected['preview']['items']] == [second]
        assert not {'原收盘价','原交易日','quantity'}.intersection(selected['preview']['items'][0])
        expect(choice).to_be_visible()
        choice.click()
        drawer = page.get_by_role('dialog',name='股票研究面板',exact=True)
        expect(drawer.get_by_role('heading',name='浦发银行 / 600000',exact=True)).to_have_count(0)
        expect(drawer.locator('.fy-drawer-title')).to_contain_text(second)
        assert [p for p in api_posts if p==API] == [API]*4 and not errors, errors
        report['widths'][str(width)] = dict(c26Href=FOCUS, openedForm=True,
                                            sheets=[first,second], staleSheetRejected=True,
                                            selectedCode=second, importRequests=4,
                                            persisted=False, canTrade=False)
        output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
        page.close()
    assert report['widths']['1440'] == report['widths']['390']


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive-root', type=Path, required=True)
    parser.add_argument('--close-archive', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    launch = runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
    root = args.archive_root
    with tempfile.TemporaryDirectory() as temp, socket.socket() as sock:
        directory = Path(temp)
        sock.bind(('127.0.0.1',0))
        port = sock.getsockname()[1]
        sock.close()
        sample = directory / 'retained-listing-sample.xlsx'
        source = build_workbook(args.close_archive,sample)
        child,password = launch(directory,root/'fayo-quotes',root/'ob36'/'observations',root/'fayo-history',port)
        try:
            with sync_playwright() as pl:
                run(pl.chromium.launch(executable_path=shutil.which('chromium')),f'http://127.0.0.1:{port}',
                    password,sample,source,args.output)
        finally:
            child.terminate()
            child.wait(timeout=20)


if __name__=='__main__':
    main()
