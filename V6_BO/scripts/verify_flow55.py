"""Verify the historical market-to-scan and scan-to-judgment chain in Nova."""
import argparse
import json
import os
from pathlib import Path
import runpy
import secrets
import shutil
import socket
import tempfile
import time
from urllib.parse import parse_qs, urlsplit
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

HERE = Path(__file__).resolve().parent
EVIDENCE = HERE.parents[1] / 'docs' / 'validation'
MATCHES = '/api/v6/matches'
SCORES = '/api/strategy/dashboard'
LIMIT = 50


def wait_for_scan(page, base, credential):
    auth = {'Origin': base, 'Authorization': 'Bearer ' + credential}
    end = time.monotonic() + 185
    while time.monotonic() < end:
        state = page.request.get(base + '/api/state', headers=auth).json()
        if state.get('closeScan'):
            return state
        time.sleep(.75)
    raise TimeoutError('No reconciled local closing scan was published')


def is_close_response(response, path, day):
    url = urlsplit(response.url)
    query = parse_qs(url.query)
    return url.path == path and query.get('scope') == ['close'] and query.get('day') == [day]


def checked_receipt(response, meta):
    assert response.ok and 'no-store' in response.headers['cache-control']
    data = response.json()
    assert data['ok'] and data['snapshotId'] == meta['snapshotId']
    assert data['scan']['market'] == meta['market'] and data['scan']['counts'] == meta['counts']
    assert data['scan']['day'] == meta['day'] and data['asOf'] == meta['knownAt']
    assert data['historicalOnly'] and not any(data[k] for k in (
        'canTrade', 'canNotify', 'decisionUsable', 'liveCertified', 'fullMarketVerified', 'completeForScope'))
    return data


def select_row(page, panel, path, first, code, meta):
    offset, current = 0, first
    while True:
        assert current['offset'] == offset and current['limit'] == LIMIT
        end = offset + len(current['items'])
        total = current['totalStocks']
        expect(panel).to_contain_text(f'已读 {end}/{total}')
        picked = next((record for record in current['items'] if record['code'] == code), None)
        if picked:
            locator = panel.locator(f'[data-close-code="{code}"]')
            expect(locator).to_have_count(1)
            locator.locator('summary').click()
            expect(locator).to_contain_text(picked['quoteRecordId'])
            expect(locator).to_contain_text(f'收盘 {picked["price"]} 元')
            expect(locator).to_contain_text(f'截至 {meta["day"]}')
            for hit in picked['hit']:
                expect(locator).to_contain_text(hit['id'] + ' 命中 · ' + hit['text'])
            for condition in picked['unknown']:
                expect(locator).to_contain_text(str(condition) + ' 待判定')
            return locator, picked, offset
        assert current['hasMore'] and current['nextCursor'] and end < total
        with page.expect_response(lambda r: is_close_response(r, path, meta['day'])) as next_page:
            panel.get_by_role('button', name='加载更多', exact=True).click()
        assert parse_qs(urlsplit(next_page.value.url).query)['cursor'] == [current['nextCursor']]
        current = checked_receipt(next_page.value, meta)
        offset = end


def recheck_stock(page, locator, code, meta, row):
    def reads_stock(response):
        request = urlsplit(response.url)
        query = parse_qs(request.query)
        return (request.path == '/api/analyze' and query.get('code') == [code]
                and query.get('day') == [meta['day']] and query.get('snapshot') == [meta['snapshotId']])

    with page.expect_response(reads_stock, timeout=40000) as review:
        locator.get_by_role('button', name='查看个股', exact=True).click()
    result = review.value.json()
    assert result['code'] == code and result['asOf'] == meta['day'] and result['closeSnapshotId'] == meta['snapshotId']
    proof = result['fourteenReview']
    assert proof['quoteRecordId'] == row['quoteRecordId'] and not proof['canTrade']
    expect(page.locator('#metaStock')).to_contain_text('个股 ' + code, timeout=40000)
    expect(page.locator('#metaKline')).to_contain_text('实报成交额', timeout=40000)
    return {'code': code, 'day': result['asOf'], 'snapshotId': result['closeSnapshotId'],
            'quoteRecordId': proof['quoteRecordId'], 'reportedBarsVisible': True}


def verify(browser, base, password, breadth_directory, *, role_check=None):
    prior = json.loads((EVIDENCE / 'fayo-1149-pool-workspaces.json').read_text())
    fourteen = json.loads((EVIDENCE / 'fayo-1149-fourteen-receipts.json').read_text())
    navigation = json.loads((EVIDENCE / 'fayo-1149-scan-navigation.json').read_text())
    # The previously verified match 688049 is outside the original score
    # prescreen. This stock is a positive observation in both native scopes.
    code = '002432'
    pages = {'edit': browser.new_page(service_workers='block', viewport={'width': 1440, 'height': 900}),
             'view': browser.new_page(service_workers='block', viewport={'width': 390, 'height': 900},
                                      has_touch=True, is_mobile=True)}
    editor = pages['edit']
    origin = {'Origin': base}

    def post(path, data, headers=origin):
        result = editor.request.post(base + '/api/lock/' + path, data=data, headers=headers).json()
        assert result.get('ok') or result.get('pending')
        return result

    token = post('unlock', {'role': 'edit', 'password': password, 'fp': 'FAYO_QA_FLOW55_EDITOR'})['token']
    editor_auth = dict(origin, Authorization='Bearer ' + token)
    view_password = secrets.token_hex(24)
    post('setup', {'role': 'view', 'password': view_password, 'currentPassword': password}, editor_auth)
    pending = post('unlock', {'role': 'view', 'password': view_password, 'fp': 'FAYO_QA_FLOW55_VIEWER'})
    post('pending-approve', {'req': pending['req'], 'allow': True}, editor_auth)
    visitor = editor.request.get(base + '/api/lock/pending-status?req=' + pending['req'], headers=origin).json()['token']

    state = wait_for_scan(editor, base, token)
    meta = state['closeScan']
    market = state['localCloseBreadth']
    assert meta['day'] == prior['day'] == fourteen['day'] == navigation['day']
    assert meta['market'] == prior['market'] == {key: market[key] for key in meta['market']}
    assert all(record['snapshot'] == prior['snapshotId'] for record in navigation['roles'].values())
    assert market['observed'] == market['adv'] + market['dec'] + market['flat'] == meta['counts']['observed']
    assert market['total'] == meta['counts']['roster']
    day, snapshot = meta['day'], meta['snapshotId']
    archive = json.loads((breadth_directory / (day + '.json')).read_text())
    source = archive['snapshot']
    assert source['date'] == day and source['source'] == 'tencent' and len(source['stocks']) == market['observed']
    quote, = [record for record in source['stocks'] if record['code'] == code]
    source_fields = ('code', 'tradeDate', 'price', 'quoteAt', 'receivedAt', 'quoteSource')
    market_sample = {key: quote[key] for key in source_fields}
    roles = {}
    entry = base + '/nova/index.html#/'
    for role, credential in [('edit', token), ('view', visitor)]:
        page = pages[role]
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(credential)
                             + ");localStorage.setItem('qd_role'," + json.dumps(role) + ")")
        page.set_default_timeout(20000)
        page.goto(entry + 'pulse/market-overview')
        anchor = page.locator(f'[data-close-market-batch="{snapshot}"]')
        expect(anchor).to_contain_text(f"{market['observed']} / {market['total']} 只")
        anchor.get_by_role('link', name='查看同批扫描回执', exact=True).click(timeout=40000)
        scan = page.locator(f'[data-close-market-batch="{snapshot}"]')
        expect(scan).to_contain_text('同批收盘扫描回执')
        expect(scan).to_contain_text(f"日线通过 {meta['counts']['evaluated']}")
        with page.expect_response(lambda r: is_close_response(r, MATCHES, day)) as matches_response:
            scan.get_by_role('button', name='查看本批六条件与命中', exact=True).click()
        matches = page.locator('[data-close-scan="matches"]')
        expect(matches).to_contain_text(snapshot)
        match_page = checked_receipt(matches_response.value, meta)
        match_ui, match, match_offset = select_row(page, matches, MATCHES, match_page, code, meta)
        assert match_page['totalSignals'] > 0 and match['hit']
        assert all(match[key] == value for key, value in market_sample.items())
        identity = ('code', 'tradeDate', 'price', 'quoteAt', 'receivedAt', 'quoteSource', 'quoteRecordId',
                    'historyThrough', 'historyReceivedAt', 'historySource', 'barCount', 'hit', 'unknown')
        match_review = recheck_stock(page, match_ui, code, meta, match)

        with page.expect_response(lambda r: is_close_response(r, SCORES, day), timeout=40000) as score_response:
            page.goto(entry + 'lab/strategies')
        scores = page.locator('[data-close-scan="scores"]')
        expect(scores).to_contain_text('候选池独立综合评分')
        expect(scores).to_contain_text(snapshot)
        score_page = checked_receipt(score_response.value, meta)
        assert score_page['evidence']['source'] == 'scoreStock' and score_page['evidence']['weighting'] == 'observed-only'
        score_ui, score, score_offset = select_row(page, scores, SCORES, score_page, code, meta)
        assert all(match[k] == score[k] for k in identity)
        assert score['basis']['avail'] > 0 and score['rank'] > 0 and score['indicators']
        expect(score_ui.locator('summary')).to_contain_text('可用权重 ' + str(score['basis']['avail']))
        expect(score_ui).to_contain_text(score['indicators'][0]['label'] + ' ' + str(score['indicators'][0]['value']))
        score_review = recheck_stock(page, score_ui, code, meta, score)
        assert match_review == score_review

        auth = dict(origin, Authorization='Bearer ' + credential)
        wrong = ('0' if snapshot[0] != '0' else '1') + snapshot[1:]
        result = page.request.get(base + f'/api/analyze?code={code}&day={day}&snapshot={wrong}', headers=auth).json()
        assert result.get('ok') is False and 'fourteenReview' not in result and 'currentQuote' not in result
        cross = page.request.get(base + SCORES + '?scope=close&day=' + day + '&cursor=' + match_page['nextCursor'],
                                 headers=auth).json()
        assert cross.get('ok') is False and 'items' not in cross
        if role_check:
            role_check(page, base, role, auth)
        page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        roles[role] = {'width': page.viewport_size['width'], 'marketToScan': True, 'scanToSixConditions': True,
                       'sameStockIndependentScore': True, 'stockReceiptsMatched': match_review,
                       'matchPageOffset': match_offset, 'scorePageOffset': score_offset,
                       'sixConditionRawScore': match['score'], 'score': score['score'], 'rank': score['rank'],
                       'basis': score['basis'], 'indicators': score['indicators'],
                       'wrongSnapshotRejected': True, 'crossScopeCursorRejected': True,
                       'identity': {k: match[k] for k in identity}}
        print(role, code, 'rank', score['rank'], 'batch', snapshot, flush=True)
    assert roles['edit']['identity'] == roles['view']['identity']
    return {'day': day, 'snapshotId': snapshot, 'market': meta['market'], 'marketSample': market_sample, 'counts': meta['counts'], 'roles': roles,
            'sourceReceipts': ['fayo-1149-pool-workspaces.json', 'fayo-1149-fourteen-receipts.json',
                               'fayo-1149-scan-navigation.json'],
            'sampleSelection': {'previousMatches': prior['roles']['edit']['sample']['code'],
                                'previousFourteen': fourteen['roles']['edit']['sample']['code'],
                                'previousNavigation': navigation['roles']['edit']['code'],
                                'sharedCurrentSample': code},
            'FLOW01': '市场概览 → 全市场扫描页同批收盘回执 → 原六条件扫描',
            'FLOW02': '同批同股六条件判断和独立 scoreStock 评分，两端均可回到同一原始报价凭证及实报K线',
            'remaining': '原盘中市场批次、实时策略引擎与全范围认证仍待原标准验证'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('quotes', 'observations', 'breadth', 'report'):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    assert not args.report.exists() and os.environ.get('V6_CLOSE_HISTORY_DIR')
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
                result = verify(browser, base, password, args.breadth.resolve())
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
