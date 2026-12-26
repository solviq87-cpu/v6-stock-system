"""Exercise FD092 and FD159–161 before one unmodified, read-only 40-card pass.

Run with the same archived inputs as verify-1149-core-close.py replay_matrix.
Only the isolated local browser writes preferences. No production data or delivery.
"""
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import runpy
import time
from urllib.parse import urlsplit

from verify_brief58 import expect, local_pair, main
from verify_momentum200 import replay_at
from verify_pages85 import wait_for_scan

here = Path(__file__).resolve().parent
core = runpy.run_path(str(here / 'verify-1149-core-close.py'))
at = dt.datetime.fromisoformat(os.environ['FAYO_MATRIX_REPLAY_AT'])
assert at.utcoffset() == dt.timedelta(hours=8) and at.hour >= 15 and at.timestamp() < time.time()
assert not os.environ.get('FAYO_CHECK_PUBLIC_NEWS')
origin = time.time_ns() // 1_000_000


def verify(browser, base, password, root):
    assert urlsplit(base).hostname == '127.0.0.1'
    pair = local_pair(browser, base, password)
    editor, viewer, token, visitor, _, headers = pair
    clock = (root / 'replay.cjs').read_text().replace('global.Date', 'globalThis.Date')
    page = browser.new_page(service_workers='block', viewport=dict(width=1440, height=900))
    for p in (page, editor, viewer):
        p.add_init_script('(()=>{' + clock + '})();')
    events = root / 'wash-events'
    events.write_text('')
    state = wait_for_scan(editor, base, token)
    scan = state['closeScan']
    day = scan['day']
    assert day == at.date().isoformat()
    raw = (Path(os.environ['FAYO_DATA_ROOT']) / 'fayo-history' / (day + '.json')).read_bytes()
    quotes = json.loads(raw)['snapshot']['stocks']
    source = {r['code']: r for r in quotes}
    first = page.request.get(base + '/api/v6/matches?scope=close&day=' + day + '&limit=50', headers=headers).json()
    assert first['snapshotId'] == scan['snapshotId'] and first['items']
    row = source[first['items'][0]['code']]
    assert row['tradeDate'] == day and row['price'] > 0 and row['canTrade'] is False
    page.set_default_timeout(30000)
    expect.set_options(timeout=25000)
    page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(token) + ");localStorage.setItem('qd_role','edit')")
    page.route('**/*', lambda r: r.fallback() if r.request.url.startswith(base + '/') else r.abort())
    watch = base + '/api/fast-stock-moves/watch'
    workbench = base + '/api/research/evidence-workbench'
    writes, errors = [], []
    page.on('pageerror', lambda e: errors.append(e.name))
    page.on('request', lambda r: writes.append(urlsplit(r.url).path)
            if r.method == 'POST' and r.url in (watch, workbench) else None)
    page.goto(base + '/', wait_until='domcontentloaded')
    page.get_by_role('link', name='雷达接收与异动盯盘设置').first.click()
    panel = page.locator('[data-opportunity-radar]').first
    panel.get_by_text('自定义价格观察', exact=True).click()
    expect(panel).to_contain_text('暂无自选监控')
    expires = (at + dt.timedelta(days=1)).replace(second=0, microsecond=0)
    # A local preference pegged to the archived price. No trigger is asserted.
    for label, value in [('条件股票代码', row['code']), ('观察价格', str(row['price'])), ('接近差值', '0.01'),
                         ('观察截止时间', expires.strftime('%Y-%m-%dT%H:%M'))]:
        panel.get_by_label(label, exact=True).fill(value)
    panel.get_by_label('价格方向', exact=True).select_option('below')
    with page.expect_response(lambda r: r.url == watch and r.request.method == 'POST') as post:
        panel.get_by_role('button', name='保存观察条件').click()
    expect(panel).to_contain_text('已保存并读回价格条件')
    expected = dict(code=row['code'], name=row['name'], condition=dict(
        price=row['price'], direction='below', approachDistance=0.01, expiresAt=int(expires.timestamp()*1000)))
    assert post.value.status == 200 and post.value.json()['items'] == [expected], (post.value.json().get('items'), expected)
    print('watch', row['code'], flush=True)

    page.goto(base + '/', wait_until='domcontentloaded')
    target = page.locator('.desk-groups [data-anchor=card-C24]').first
    group = target.locator('xpath=../..')
    if 'open' not in group.get_attribute('class'):
        group.locator('.dgroup-head').first.click()
    target.click()
    page.locator('#card-C24').get_by_role('link', name='共享选股条件模板').click()
    selection = page.locator('details.fy-command-selection')
    instruction = '精选评分前3且涨幅小于5%'
    selection.get_by_label('一句话选股指令', exact=True).fill(instruction)
    with page.expect_response(lambda r: r.url == workbench and r.request.method == 'POST') as saved:
        selection.get_by_role('button', name='保存本次条件', exact=True).click()
    expect(selection).to_contain_text('已取得服务器持久化回执')
    template = saved.value.json()['result']
    assert saved.value.status == 200 and template['revision'] == 1 and template['canTrade'] is False
    assert writes == [urlsplit(watch).path, urlsplit(workbench).path] and not errors and not events.read_text()
    page.close()
    print('template stored', flush=True)
    reads = {}
    def collect(r):
        if r.url in (watch, workbench+'?mode=templates') and r.request.method == 'GET':
            reads.setdefault(r.url, []).append(r)
    editor.on('response', collect)
    audit = core['matrix'](browser, base, password, root, pair=pair)
    assert audit['snapshot'] == scan['snapshotId']
    assert set(reads) == {watch, workbench+'?mode=templates'}
    assert all(len(v) == 1 and v[0].status == 200 for v in reads.values())
    assert reads[watch][0].json()['items'] == [expected]
    templates = reads[workbench+'?mode=templates'][0].json()['result']['templates']
    assert [(t['id'],t['revision'],t['raw']) for t in templates] == [(template['id'],1,instruction)]
    fields = {(c,p,f):v for c,p,f,v in audit['fields']}
    for card in ('C07','C38'):
        for k in ('code','name','condition'):
            assert fields[card, urlsplit(watch).path, 'items[].'+k] == 'ok'
    for card in ('C24','C40'):
        assert fields[card, urlsplit(workbench).path, 'result.templates[]'] == 'ok'
    assert not events.read_text()
    return dict(audit, archiveReplay=at.isoformat(), live=False, physicalDevice=False,
                radar={k: state.get('opportunityRadar',{}).get(k) for k in ('day','status','total')},
                preferences=dict(scope='isolated editor actions, not a clean initial installation',
                                 writes=writes, watch=expected, template=instruction, revision=template['revision'],
                                 sourceSha256=hashlib.sha256(raw).hexdigest(),
                                 getSha256={urlsplit(k).path:hashlib.sha256(v[0].body()).hexdigest() for k,v in reads.items()}))

if __name__ == '__main__':
    main(verify, lambda launch: replay_at(launch, int(at.timestamp()*1000), core['setup'], origin_ms=origin))
