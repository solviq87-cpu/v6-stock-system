"""C37 and REVIEW09/10. Check Phoenix's public entry in an isolated local server.

FAYO_DATA_ROOT=/workspace/live python verify-1151-pick-review.py <new-output.json>
Use the retained 25 Dec journal only. Never fill the central list from independent signals.
"""
import hashlib
import json
import os
from pathlib import Path
import runpy
import subprocess
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from verify_brief58 import main, expect
from verify_phoenix_catalog import audit
import verify_wash185

DAY = '2026-12-25'
INDEX = 'acdd2fbe060cc13cda1008015d6361a43865130885163efbd1eb41f50cfbe7c0'
legacy = runpy.run_path(str(Path(__file__).with_name('verify-1149-pick-journal.py')))


def restore(launch):
    def start(root, *args, **kwargs):
        archive = Path(os.environ['FAYO_DATA_ROOT']).resolve()/DAY/'pm'
        raw = (archive/'journal-index.json').read_bytes()
        assert hashlib.sha256(raw).hexdigest() == INDEX
        index = json.loads(raw)
        assert not index['failed']
        dest = root/'data'
        for rel, expected in index['files'].items():
            assert not Path(rel).is_absolute() and '..' not in Path(rel).parts
            source = archive/rel
            assert source.resolve() == source
            contents = source.read_bytes()
            assert hashlib.sha256(contents).hexdigest() == expected
            (dest/rel).parent.mkdir(parents=True, exist_ok=True)
            (dest/rel).write_bytes(contents)
        (dest/'journal-index.json').write_bytes(raw)
        return launch(root, *args, **kwargs)
    return start


def offline(launch):
    def start(root, *args, **kwargs):
        tools = root/'offline-bin'
        tools.mkdir()
        (tools/'curl').write_text('#!/bin/sh\nexit 7\n')
        (tools/'curl').chmod(0o700)
        with patch.dict(os.environ, {'PATH':str(tools)+os.pathsep+os.environ['PATH']}), \
             patch.object(verify_wash185, 'prepare', restore):
            return verify_wash185.isolate(launch)(root, *args, **kwargs)
    return start


def open_review(page, base, width, day, reviewed, records, signals):
    entry = '/m' if width == 390 else '/'
    def click(button):
        button.tap() if width == 390 else button.click()
    page.route('**/*', lambda r: r.fallback() if r.request.url.startswith(base+'/') else r.abort())
    page.goto(base+entry, wait_until='domcontentloaded')
    expect(page.locator('#identityName')).to_contain_text('当前会话', timeout=28000)
    with patch.dict(os.environ, {'FAYO_PHOENIX_ONLY':'C37'}):
        receipt = audit(page, base, click, 'edit')['C37']
    assert receipt['state'] == 'readout' and len(signals) == 8
    card = page.locator('#cardData-C37')
    expect(card).to_contain_text('覆盖不足，入选数量未知')
    expect(card).to_contain_text('信号版本 8 · 回验窗口 40 · 不计入中心入选')
    click(page.locator('#card-C37 [data-go=review]'))
    date = page.locator('#reviewDay')
    expect(date).to_be_visible()
    panel = page.locator('#reviewContinuity')
    date.fill('2026-12-24')
    expect(card).not_to_contain_text('信号版本 8')
    expect(panel.locator('[data-producer-signal]')).to_have_count(0)
    date.fill(day)
    def wanted(response):
        url = urlsplit(response.url)
        return (url.path == '/api/decision-center/pick-review' and
                parse_qs(url.query).get('day') == [day] and response.request.method == 'GET')
    with page.expect_response(wanted, timeout=40000) as request:
        click(page.locator('#readReview'))
    response = request.value
    assert response.status == 200
    result = response.json()['result']
    assert result['day'] == day and not result['rows']
    proof = result['coverageGap']
    central = [r for r in records if r['data']['type']=='daily-pick-freeze']
    assert proof['freezeHash'] == central[-1]['hash'] == reviewed['coverageGap']['freezeHash']
    assert proof['reasons'] == central[-1]['data']['reasons']
    assert {t['signalId'] for t in result['producerReview']['rows']} == signals.keys()
    expect(page.locator('#reviewStamp')).to_contain_text(day+' · 覆盖不足，入选数量未知', timeout=30000)
    expect(panel).to_contain_text(day+' · 持续性复盘')
    click(page.locator('#reviewControls > summary'))
    for reason in proof['reasons']:
        expect(page.locator('#reviewControls')).to_contain_text(reason)
    return panel, dict(entry=entry, receipt=receipt, decisionHash=proof['freezeHash'],
                       reasons=proof['reasons'], querySha256=hashlib.sha256(response.body()).hexdigest(),
                       dayRoundTrip=['2026-12-24',day], http=response.status)


def verify(*args):
    result = legacy['verify'](*args, day=DAY, open_review=open_review)
    result.update(baseVersion=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),
                  ids=['C37','FD155','FD156','FD157','FD158','REVIEW09','REVIEW10'],
                  archive=DAY+'/pm', physicalDevice=False,
                  scripts={p.name:hashlib.sha256(p.read_bytes()).hexdigest()
                           for p in (Path(__file__),Path(legacy['__file__']))})
    return result


if __name__ == '__main__':
    main(verify,offline)
