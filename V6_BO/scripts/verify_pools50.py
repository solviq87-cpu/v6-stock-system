"""Verify the original opportunity pages against a disposable closing-data instance."""
import argparse
import json
import os
from pathlib import Path
import re
import runpy
import secrets
import shutil
import socket
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

HERE = Path(__file__).resolve().parent
POOLS = ('ranked quant auction intraday relay-first relay-second relay-next movement conditions focused '
         'matches trend ztpre scan steady smallyang pre buzhang limits wash preseal shortline').split()


def verify(browser, base, password, limits_only=False, navigation=False, fourteen=False):
    editor = browser.new_page(service_workers='block', viewport={'width': 1440, 'height': 900})
    viewer = browser.new_page(service_workers='block', viewport={'width': 390, 'height': 900},
                              has_touch=True, is_mobile=True)
    origin = {'Origin': base}

    def post(path, data, headers=origin):
        return editor.request.post(base + '/api/lock/' + path, data=data, headers=headers).json()

    token = post('unlock', {'role': 'edit', 'password': password, 'fp': 'FAYO_POOLS_EDITOR'})['token']
    headers = dict(origin, Authorization='Bearer ' + token)
    view_password = secrets.token_hex(24)
    assert post('setup', {'role': 'view', 'password': view_password, 'currentPassword': password}, headers)['ok']
    pending = post('unlock', {'role': 'view', 'password': view_password, 'fp': 'FAYO_POOLS_VIEWER'})
    assert pending['pending']
    assert post('pending-approve', {'req': pending['req'], 'allow': True}, headers)['ok']
    visitor = viewer.request.get(base + '/api/lock/pending-status?req=' + pending['req'], headers=origin).json()['token']

    def read(path, credential):
        return editor.request.get(base + '/api/' + path, headers=dict(origin, Authorization='Bearer ' + credential)).json()

    def open_page(page, role, credential):
        page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(credential)
                             + ");localStorage.setItem('qd_role'," + json.dumps(role) + ")")
        page.set_default_timeout(12000)

    def verify_limit(page, credential, day):
        page.get_by_role('button', name='读取收盘封板核对').click()
        limit = page.get_by_role('region', name='原涨停池收盘核对')
        expect(limit).to_contain_text('腾讯收盘价逐股吻合')
        pair = read(f'close-review-evidence?view=paired&retained=1&date={day}', credential)['result']
        assert pair['day'] == day and pair['source'] == 'eastmoney+tencent'
        assert not any(pair[k] for k in ('canTrade', 'canNotify', 'decisionUsable', 'intradayTimeVerified'))
        assert pair['sealed'] > 0 and pair['broken'] > 0
        expect(limit.locator('[data-limit-close-code]')).to_have_count(len(pair['items']))
        return {k: pair[k] for k in ('day', 'sealed', 'broken', 'poolReceivedAt', 'knownAt', 'source')}

    sessions = [(editor, 'edit', token), (viewer, 'view', visitor)]
    if limits_only:
        receipts = {}
        for page, role, credential in sessions:
            open_page(page, role, credential)
            day = read('state', credential)['closeSession']['day']
            page.goto(base + '/nova/index.html#/opportunities/limits')
            receipts[role] = verify_limit(page, credential, day)
        return {'originalId': 'POOL19', 'roles': receipts}

    for _ in range(140):
        state = read('state', token)
        if state.get('closeScan'):
            break
        time.sleep(.5)
    else:
        raise TimeoutError('The isolated server did not publish a reconciled close scan')
    meta = state['closeScan']
    day = meta['day']
    snapshot = meta['snapshotId']
    breadth = state['localCloseBreadth']
    assert all(breadth[k] == v for k, v in meta['market'].items())
    assert breadth['observed'] == meta['counts']['observed'] > 0
    assert breadth['adv'] + breadth['dec'] + breadth['flat'] == breadth['observed']
    receipts = {}
    errors = []
    for page, role, credential in sessions:
        page.on('pageerror', lambda error: errors.append(str(error)))
        open_page(page, role, credential)
        entry = base + '/nova/index.html#/'
        if fourteen:
            page.goto(entry+'opportunities/conditions')
            pool=page.locator('[data-close-fourteen="'+snapshot+'"]')
            url=f'myrules?scope=close&day={day}&snapshot={snapshot}'
            if role=='view':
                expect(page.locator('main')).to_contain_text('十四条件',timeout=45000)
                assert not read(url,credential)['ok']
                assert not pool.count()
                receipts[role]={'privateResults':False}
                continue
            assert all(not read(url+q,credential)['ok'] for q in ['&offset=1','&day='+day,'&snapshot='+snapshot,'&force=1'])
            rows=[]
            for offset in range(0,meta['counts']['scored'],25):
                with page.expect_response(lambda r:'/api/myrules?scope=close' in r.url,timeout=60000) as response:
                    pool.get_by_role('button',name='核对十四条件' if offset==0 else '继续核对',exact=True).click(timeout=45000)
                data=response.value.json()
                assert data.get('ok') and data['offset']==offset and data['snapshotId']==snapshot,data.get('error')
                assert all(data[k] is False for k in ['canTrade','canNotify','canTrain','decisionUsable'])
                if offset==0:
                    print('sample',str(data['items'][0])[:380],flush=True)
                rows.extend(data['items'])
                expect(pool.locator('[data-fourteen-code]')).to_have_count(len(rows),timeout=8000)
                print('verified',len(rows),flush=True)
            scores=[]
            cursor=''
            while True:
                reply=read(f'strategy/dashboard?scope=close&day={day}&limit=100&cursor='+cursor,credential)
                assert reply['snapshotId']==snapshot
                scores+=reply['items']
                if not reply['hasMore']:
                    break
                cursor=reply['nextCursor']
            assert len(rows)==len(scores)==len({r['code'] for r in rows})
            assert all(all(r[k]==s[k] for k in ('rank','code','quoteRecordId','price','score')) for r,s in zip(rows,scores))
            verified=[r for r in rows if r['status']=='available']
            assert verified
            checks=[r['turnoverCheck'] for r in verified if r.get('turnoverCheck')]
            for witness in checks:
                line=pool.locator('[data-fourteen-code="'+witness['code']+'"]')
                line.locator('summary').click()
                expect(line).to_contain_text(witness['rawHash'])
                analysis=read("analyze?code="+witness['code']+"&day="+day+"&snapshot="+snapshot,credential)
                assert analysis['fourteenReview']['turnoverCheck']==witness
            matched=verified[0]
            line=pool.locator('[data-fourteen-code="'+matched['code']+'"]')
            line.locator('summary').click()
            expect(line).to_contain_text(matched['quoteRecordId'])
            expect(line.locator('[data-fourteen-rule]')).to_have_count(14)
            analysis=read("analyze?code="+matched['code']+"&day="+day+"&snapshot="+snapshot,credential)
            original=analysis['fourteenReview']
            assert all(original[k]==matched[k] for k in ['quoteRecordId','verdict','hits','known','unknown','historyReceivedAt'])
            for a,b in zip(original['items'],matched['rules']):
                assert a['i']==b['i'] and a['note']==b['note'] and b['state']==('unknown' if a.get('unknown') else 'hit' if a['ok'] else 'miss')
            assert not errors,errors
            receipts[role]=dict(snapshot=snapshot,total=len(rows),checked=len(verified),unavailable=len(rows)-len(verified),
                verdicts={v:sum(x['verdict']==v for x in verified) for v in ('pass','fail','unknown')},
                counts=[{v:sum(x['rules'][i]['state']==v for x in verified) for v in ('hit','miss','unknown')} for i in range(14)],
                sample=matched,turnoverChecks=checks,wrongSelectorsDenied=4)
            continue
        if navigation:
            page.goto(entry+'opportunities/matches')
            panel=page.locator('[data-close-scan="matches"]')
            more=panel.get_by_role('button',name='加载更多')
            for expected in (100,150):
                more.click(timeout=40000)
                expect(panel).to_contain_text('已读 '+str(expected)+'/')
            target=panel.locator('[data-close-code]').nth(100)
            code=target.get_attribute('data-close-code')
            condition=target.get_attribute('data-conditions').split(',')[0]
            assert condition in list('123456')
            control=panel.get_by_role('combobox',name='按已核实命中条件筛选')
            control.select_option(condition)
            visible=panel.locator('[data-close-code]:visible')
            filtered=visible.count()
            assert 0<filtered<150 and all(condition in val.split(',') for val in visible.evaluate_all('rows=>rows.map(el=>el.dataset.conditions)'))
            row=panel.locator('[data-close-code="'+code+'"]')
            row.locator('summary').click()
            expect(row).to_contain_text(condition+' 命中')
            row.get_by_role('button',name='查看个股').click()
            expect(page.locator('#metaStock')).to_contain_text('个股 '+code,timeout=40000)
            assert snapshot in page.url
            page.go_back()
            def restored():
                expect(panel).to_contain_text('已读 150/',timeout=40000)
                expect(control).to_have_value(condition)
                expect(visible).to_have_count(filtered)
                expect(row.get_by_role('button',name='查看个股')).to_be_visible()
            restored()
            page.go_forward()
            expect(page.locator('#inCode')).to_have_value(code,timeout=40000)
            print('local route history',page.evaluate("navigation.entries().map(e=>e.url?new URL(e.url).pathname:null)"),flush=True)
            page.locator('#btnScanBack').click()
            restored()
            assert not errors,errors
            receipts[role]=dict(code=code,width=page.viewport_size['width'],condition=condition,filtered=filtered,
                                loaded=150,restored=['browser-back','forward','in-page-back'],snapshot=snapshot)
            print(role,receipts[role],flush=True)
            continue
        page.goto(entry + 'pulse/market-overview')
        market = page.locator('[data-close-market-batch="' + snapshot + '"]')
        market.get_by_role('link', name='查看同批扫描回执').click(timeout=30000)
        expect(page.get_by_role('heading', name='全市场扫描', exact=True)).to_be_visible()
        expect(page.locator('[data-close-market-batch="' + snapshot + '"]')).to_contain_text(str(breadth['observed']))
        page.get_by_role('button', name='查看本批六条件与命中').click()
        assert page.url.endswith('/opportunities/matches')
        panel = page.locator('[data-close-scan="matches"]')
        expect(panel).to_contain_text(snapshot)
        count = meta['counts']['matched']
        expect(panel).to_contain_text(f'已读 {min(count, 50)}/{count}')
        matches = read(f'v6/matches?scope=close&day={day}&limit=50', credential)
        quant = read(f'quant-picks?scope=close&day={day}&limit=50', credential)
        assert matches['snapshotId'] == quant['snapshotId'] == snapshot
        assert matches['items'] == quant['items'] and matches['totalStocks'] == count > 0
        for result in (matches, quant):
            assert not any(result[k] for k in ('canTrade', 'canNotify', 'liveCertified', 'decisionUsable', 'fullMarketVerified'))
        assert not read(f'v6/matches?scope=close&day={day}&day={day}', credential).get('ok')
        assert not read(f'quant-picks?scope=close&day={day}&cursor={matches["nextCursor"]}', credential).get('ok')
        sample = matches['items'][0]
        line = panel.locator('[data-close-code="' + sample['code'] + '"]')
        line.locator('summary').click()
        expect(line).to_contain_text(sample['quoteRecordId'])
        expect(line).to_contain_text('本批命中池')
        for hit in sample['hit']:
            expect(line).to_contain_text(hit['id'] + ' 命中 · ' + hit['text'])
        analysis = read(f'analyze?code={sample["code"]}&day={day}&snapshot={snapshot}', credential)
        assert analysis['fourteenReview']['quoteRecordId'] == sample['quoteRecordId']
        assert analysis['closeSnapshotId'] == snapshot
        panel.get_by_role('button', name='加载更多').click()
        expect(panel).to_contain_text(f'已读 {min(count, 100)}/{count}')
        page.goto(entry + 'opportunities/quant')
        quant_panel = page.locator('[data-close-scan="quant"]')
        expect(quant_panel).to_contain_text(f'已读 {min(count, 50)}/{count}')
        expect(quant_panel.locator('[data-close-code="' + sample['code'] + '"]')).to_have_count(1)
        print(role, 'same-batch market, scan and pool verified', flush=True)
        page.evaluate("location.hash='#/opportunities/limits'")
        pair = verify_limit(page, credential, day)
        routes = {}
        for i, name in enumerate(POOLS, 1):
            page.evaluate("name => location.hash = '#/opportunities/' + name", name)
            page.locator('main[data-fy-current-route="opportunities/' + name + '"] h1').first.wait_for()
            page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
            heading = page.locator('main h1').first.inner_text()
            statuses = page.locator('main [role=status], main .fy-note').all_inner_texts()
            # Only retain fixed disposition labels. Individual logs and account outputs remain inside the instance.
            status = 'entry-only'
            if name in ('quant', 'matches', 'scan', 'limits'):
                status = 'close-evidence'
            elif re.search('需要开发者权限|仅开发者|仅编辑|未开放|无权限', page.locator('main').inner_text()):
                status = 'restricted'
            elif any(re.search('尚无|待核|未完成|未取得|未知', line) for line in statuses):
                status = 'insufficient-or-archived'
            routes[f'POOL{i:02}'] = {'route': name, 'heading': heading, 'status': status}
        assert not errors, errors
        receipts[role] = {'width': page.viewport_size['width'], 'routes': routes,
                          'sample': {k: sample[k] for k in ('code', 'price', 'quoteAt', 'receivedAt', 'quoteSource', 'quoteRecordId', 'hit', 'unknown')},
                          'crossPoolIdentity': True, 'marketToScanLink': True, 'mismatchedCursorRejected': True,
                          'originalLimitPool': pair}
    if navigation or fourteen:
        return dict(day=day,roles=receipts)
    return {'day': day, 'snapshotId': snapshot, 'market': meta['market'], 'counts': meta['counts'],
            'ruleCoverage': meta['ruleCoverage'], 'roles': receipts,
            'originalIds': {
                'POOL02': '同批真实盘后六条件命中；原冻结名单仍待',
                'POOL11': '同批真实盘后命中入池、双身份分页、错批拒绝；原盘中完整范围仍待',
                'POOL14': '同页收盘扫描回执；原独立趋势扫描榜单仍待',
                'POOL19': '原东财封板和开板池与同日腾讯收盘价逐股核对，两角色可查；原盘中时点仍待',
                'FLOW01': '市场到同批六条件扫描；原盘中链路仍待',
                'FLOW02': '同股六条件盘后判断；原策略引擎实时链仍待',
                'FLOW03': '同股判断到两原入口同批历史名单；原盘中冻结入池仍待',
            }}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('quotes', 'observations', 'breadth', 'report'):
        parser.add_argument(name, type=Path)
    parser.add_argument('--limits-only', action='store_true', help='Verify the original limit pools without computing the historical scan')
    parser.add_argument('--navigation', action='store_true')
    parser.add_argument('--fourteen', action='store_true')
    args = parser.parse_args()
    assert not args.report.exists()
    if args.limits_only:
        os.environ.pop('V6_CLOSE_HISTORY_DIR', None)
    else:
        assert os.environ.get('V6_CLOSE_HISTORY_DIR')
    launch = runpy.run_path(str(HERE / 'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as directory:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        process, password = launch(Path(directory), args.quotes.resolve(), args.observations.resolve(),
                                   args.breadth.resolve(), port)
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
                result = verify(browser, base, password, args.limits_only, args.navigation, args.fourteen)
                browser.close()
            with args.report.open('x') as output:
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
