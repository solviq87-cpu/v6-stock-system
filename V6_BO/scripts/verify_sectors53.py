"""Exercise the original research page using the retained close review packet."""
import argparse
import json
import os
from pathlib import Path
import runpy
import shutil
import socket
import subprocess
import tempfile
import time

from playwright.sync_api import expect, sync_playwright

SCRIPTS = Path(__file__).resolve().parent
PATH = '/api/research/public-sectors'


def verify(browser, base, password, output, directory_proof):
    auth = browser.new_page()
    for _ in range(120):
        try:
            if auth.request.get(base + '/api/lock/status', timeout=1000).ok:
                break
        except Exception:
            time.sleep(.25)
    token = auth.request.post(base + '/api/lock/unlock', data={
        'password': password, 'role': 'edit', 'fp': 'FAYO_QA_SECTORS53'
    }).json()['token']
    headers = {'Origin': base, 'Authorization': 'Bearer ' + token}
    for _ in range(160):
        state = auth.request.get(base + '/api/state', headers=headers, timeout=20000).json()
        if state.get('closeScan', {}).get('sectorLeaders'):
            break
        time.sleep(.25)
    assert state['closeScan']['sectorLeaders'], 'No retained dated close sectors projected'
    scan = state['closeScan']
    proof = {'scope': 'retained close review in disposable browser', 'widths': {},
             'directoryOnlyTransport': directory_proof,
             'remaining': {'FN081': 'original complete current board archive absent',
                           'FN082': 'authentic current directory response absent',
                           'FN083': 'same-time complete constituent archive absent',
                           'FN086': 'same-day cited board and individual flow archives absent'}}
    for width in (1440, 390):
        page = browser.new_page(service_workers='block', viewport={'width':width,'height':960},
                                has_touch=width==390, is_mobile=width==390)
        page.set_default_timeout(45000)
        page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(token) +
                             ");localStorage.setItem('qd_role','edit')")
        errors, writes = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda request: writes.append(request.url.split('?')[0])
                if request.method != 'GET' and '/api/research/' in request.url else None)
        page.goto(base+'/nova/index.html#/lab/sources', wait_until='domcontentloaded')
        with page.expect_response(lambda r:r.url==base+PATH and r.request.method=='GET') as read:
            page.get_by_role('button', name='读取服务端已存板块', exact=True).click()
        catalog = read.value.json()['result']
        assert catalog['catalogue']['records']==[] and catalog['current'] is None
        with page.expect_response(lambda r:r.url.startswith(base+PATH+'?scope=close&day=') and
                                  r.request.method=='GET') as read:
            page.get_by_role('button', name='读取收盘行业摘录', exact=True).click()
        raw = read.value.json()
        evidence = raw['result']
        assert raw['snapshotId'] == scan['snapshotId'] and evidence['day'] == scan['day']
        assert evidence['source']=='eastmoney+tencent' and evidence['historicalOnly'] is True
        assert not any(evidence[key] for key in ('canTrade','canNotify','fullMarketVerified'))
        assert len({r['code'] for r in evidence['members']}) == len(evidence['members'])
        visible = page.get_by_role('heading', name=evidence['day']+' · 收盘行业摘录', exact=True)
        expect(visible).to_be_visible()
        panel = visible.locator('xpath=ancestor::section[1]')
        sector = evidence['top'][0]['sector']
        matching = [m for m in evidence['members'] if m['sector']==sector]
        expect(panel.get_by_role('row')).to_have_count(len(evidence['members'])+1)
        receipt = proof['widths'][str(width)] = dict(day=evidence['day'], snapshotId=raw['snapshotId'],
                                                   source=evidence['source'], knownAt=evidence['knownAt'],
                                                   sealed=evidence['sealed'], broken=evidence['broken'],
                                                   members=len(evidence['members']),
                                                   originalDirectoryStatus=catalog['status'])
        output.write_text(json.dumps(proof,ensure_ascii=False,indent=2)+'\n')
        panel.get_by_role('combobox',name='筛选摘录行业',exact=True).select_option(sector)
        expect(panel.get_by_role('row')).to_have_count(len(matching)+1)
        for member in matching:
            expect(panel.get_by_role('cell',name=member['code'],exact=True)).to_be_visible()
        assert not errors and not writes, (errors,writes)
        receipt.update(filteredIndustry=sector,filteredMembers=[m['code'] for m in matching],researchPosts=0)
        output.write_text(json.dumps(proof,ensure_ascii=False,indent=2)+'\n')
        page.close()
    assert proof['widths']['1440'] == proof['widths']['390'], 'Dated evidence differs between browser widths'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive-root',type=Path,required=True)
    parser.add_argument('--pool-receipt',type=Path,required=True)
    parser.add_argument('--output',type=Path,required=True)
    args = parser.parse_args()
    root = args.archive_root
    os.environ.update(V6_REVIEW_POOL_FILE=str(args.pool_receipt.resolve()),
                      V6_CLOSE_HISTORY_DIR=os.pathsep.join(str(root/p) for p in ('ths1149','scan1149')))
    launch = runpy.run_path(str(SCRIPTS/'check-close-workbench.py'))['launch']
    fixture = json.loads(subprocess.check_output(['node',str(SCRIPTS/'verify-sector-directory53.cjs')]))
    with tempfile.TemporaryDirectory() as temp, socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port = sock.getsockname()[1]
        sock.close()
        child,password = launch(Path(temp),root/'fayo-quotes',root/'ob36'/'observations',root/'fayo-history',port)
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
                verify(browser,f'http://127.0.0.1:{port}',password,args.output,fixture)
        finally:
            child.terminate()
            child.wait(timeout=20)


if __name__=='__main__':
    main()
