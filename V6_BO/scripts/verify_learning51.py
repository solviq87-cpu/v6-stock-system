"""Replay retained historical records through the original isolated learning workflow."""
import argparse
import hashlib
import json
from pathlib import Path
import runpy
import shutil
import socket
import tempfile
import time

from playwright.sync_api import expect, sync_playwright

SCRIPTS = Path(__file__).resolve().parent
STATUS = '/api/learn-status'
FUSION = '/api/learn-fused'


def select_records(source):
    records = json.loads(source.read_text())['signals']
    taken = {}
    for row in records:
        if row.get('hist') is True and row.get('type') == 'histzt' and row['code'] == '002077':
            if row.get('date') in ('2026-11-27', '2026-12-15') and row.get('nd'):
                taken.setdefault(row['date'], row)
    assert len(taken) == 2
    return list(taken.values())


def make_evidence(browser, base, password, directory, source, history_path, output):
    page = browser.new_page(service_workers='block', viewport={'width': 1440, 'height': 960})
    page.set_default_timeout(45000)
    for _ in range(120):
        try:
            if page.request.get(base + '/api/lock/status', timeout=700).ok:
                break
        except Exception:
            time.sleep(.25)
    token = page.request.post(base + '/api/lock/unlock', data={
        'password': password, 'role': 'edit', 'fp': 'FAYO_QA_LEARN51'
    }).json()['token']
    page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(token) +
                         ");localStorage.setItem('qd_role','edit')")
    headers = {'Origin': base, 'Authorization': 'Bearer ' + token}
    page.goto(base + '/nova/index.html#/lab/learning', wait_until='domcontentloaded')
    page.get_by_role('button', name='已有学习进度', exact=True).click()
    confirmed = page.get_by_role('button', name='处理已到期证据', exact=True)
    before = page.request.get(base + STATUS, headers=headers).json()['status']['counts']
    assert before['total'] == before['backtest'] == 2 and before['matured'] == 0

    def run():
        page.once('dialog', lambda dialog: dialog.accept())
        with page.expect_response(lambda r: r.url.endswith(STATUS) and r.request.method == 'POST') as request:
            confirmed.click()
        response = request.value.json()
        assert response.get('ok') is True, response.get('error')
        return response['ran'], response['status']['operation']

    first, operation = run()
    assert first == dict(pending=2, attempted=0, fetched=0, resolved=2), first
    assert operation['newOutcomes'] == 0
    expect(page.get_by_text('本次未新增成熟标签', exact=True).last).to_be_visible()
    expect(confirmed).to_be_enabled()
    stats_path = directory / 'stats.json'
    stored = json.loads(stats_path.read_text())['signals']
    assert len(stored) == 2
    rows = {r['date']: r for r in json.loads(history_path.read_text())['rows']}
    audit = []
    for actual, original in zip(stored, source):
        label = actual['nd']
        target = original['nd']['integrity']['targetDate'] if 'integrity' in original['nd'] else original['nd']['date']
        if len(target) == 8:
            target = target[:4] + '-' + target[4:6] + '-' + target[6:]
        entry = rows[original['date']]['close']
        bar = rows[target]
        assert actual['hist'] is True and actual['type'] == 'histzt'
        assert label['integrity']['targetDate'] == target
        assert label['closeGain'] == round((bar['close'] - entry) / entry * 100, 2)
        assert label['maxGain'] == round((bar['high'] - entry) / entry * 100, 2)
        audit.append(dict(symbol=actual['code'], signalDay=actual['date'], targetDay=target,
                          entryClose=entry, targetClose=bar['close'], maxGain=label['maxGain'],
                          closeGain=label['closeGain'], archivedAsBacktest=True))
    before_bytes = hashlib.sha256(stats_path.read_bytes()).hexdigest()
    second, again = run()
    assert second == dict(pending=0, attempted=0, fetched=0, resolved=0) and again['newOutcomes'] == 0
    assert hashlib.sha256(stats_path.read_bytes()).hexdigest() == before_bytes
    path = page.get_by_role('button', name='读取融合学习校验', exact=True)
    with page.expect_response(lambda r: r.url.endswith(FUSION)) as read:
        path.click()
    report = read.value.json()['report']
    assert report['fusedN'] == 0 and not report['ready']
    assert all(x['rawN'] == x['fusedN'] == 0 for x in report['rows'])
    expect(page.get_by_text('历史样本不足，融合效果尚未验证', exact=True)).to_be_visible()
    assert hashlib.sha256(stats_path.read_bytes()).hexdigest() == before_bytes
    recorded = json.loads(history_path.read_text())
    evidence = dict(
        scope='disposable browser, original historical backtest rows and retained daily bars',
        input=dict(provider=recorded['src'], priceBasis=recorded['adjust'],
                   receivedAt=recorded['receivedAt'], replayCopies=2,
                   originalOutcomesRemovedOnlyInTemp=True),
        FN099=dict(first=first, second=second, newMaturedLive=operation['newOutcomes'],
                   recomputed=audit, browserWidth=1440),
        RT024=dict(backtestRowsExcluded=len(stored), rawCount=0, fusedCount=report['fusedN'],
                   independentHoldout=report['independentHoldout'], noWrites=True),
        unresolved=dict(FN099='original cross-day live signal archive absent',
                        RT024='nonempty mature live cohort with original and fused scores absent',
                        RT052='retained snapshots have no original four-strategy attribution',
                        RT075='no original configured model found',
                        FN101='no original configured model or inference receipt found')
    )
    output.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + '\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stats', required=True, type=Path)
    parser.add_argument('--history', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    raw = select_records(args.stats)
    launch = runpy.run_path(str(SCRIPTS / 'check-close-workbench.py'))['launch']
    server_source = (SCRIPTS.parent / 'server.js').read_text()
    assert 'resolveCachedLearningHistory(pend' in server_source, 'Original server integration is required'
    with tempfile.TemporaryDirectory() as temp, socket.socket() as sock:
        directory = Path(temp)
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
        sock.close()
        replay = [{k: x for k, x in row.items() if k != 'nd'} for row in raw]
        (directory / 'stats.json').write_text(json.dumps({'signals': replay, 'scoreThreshold': 75}))
        (directory / '.kline_cache').mkdir()
        shutil.copy(args.history, directory / '.kline_cache' / '002077.json')
        process, password = launch(directory, None, None, None, port)
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
                make_evidence(browser, f'http://127.0.0.1:{port}', password, directory, raw,
                              args.history, args.output)
        finally:
            process.terminate()
            process.wait(timeout=20)


if __name__ == '__main__':
    main()
