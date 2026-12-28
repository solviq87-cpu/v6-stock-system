"""Exercise FD092, optional FD006/101 and FD159–161 before one unmodified, read-only 40-card pass.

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
from urllib.parse import urlsplit, parse_qs

from verify_wash55 import owner_pair
from verify_brief58 import expect, main
from verify_momentum200 import replay_at
from verify_pages85 import wait_for_scan

here = Path(__file__).resolve().parent
core = runpy.run_path(str(here / 'verify-1149-core-close.py'))
at = dt.datetime.fromisoformat(os.environ['FAYO_MATRIX_REPLAY_AT'])
assert at.utcoffset() == dt.timedelta(hours=8) and at.hour >= 15 and at.timestamp() < time.time()
assert not os.environ.get('FAYO_CHECK_PUBLIC_NEWS')
origin = time.time_ns() // 1_000_000


def prepare(launch):
    if os.environ.get('FAYO_VERIFY_RESEARCH_INPUT_GAP') == '1':
        from verify_runtime218 import prepare as private_preflight
        launch = private_preflight(launch)
    start = core['setup'](launch)
    if os.environ.get('FAYO_RESTORE_CLOSE_MARKS') != '1':
        return start
    # In the temporary instance only, project the same retained rows into
    # the native recovery envelope. The file is a conversion, not a new scan.
    def boot(root, *args, **kw):
        day = at.date().isoformat()
        archive = Path(os.environ['FAYO_DATA_ROOT']) / 'fayo-history' / (day + '.json')
        saved = json.loads(archive.read_bytes())
        rows = saved['snapshot']['stocks']
        assert len({r['code'] for r in rows}) == len(rows) == saved['summary']['observed']
        assert saved['summary']['decisionUsable'] is False
        assert all(r['priceBasis']=='unadjusted' and r['tradeDate']==day and r['quoteSource']=='tencent'
                   and r['canTrade'] is False and r['canNotify'] is False
                   and 0 < r['quoteAt'] <= r['receivedAt'] <= at.timestamp()*1000 for r in rows)
        with (root/'stocks_snapshot.json').open('x') as file:
            json.dump(dict(at=max(r['receivedAt'] for r in rows),rows=rows),file,ensure_ascii=False)
        return start(root,*args,**kw)
    return boot


def verify(browser, base, password, root):
    assert urlsplit(base).hostname == '127.0.0.1'
    pair = owner_pair(browser, base, password)
    editor, phone, token, mobile_token, _, headers = pair
    clock = (root / 'replay.cjs').read_text().replace('global.Date', 'globalThis.Date')
    page = browser.new_page(service_workers='block', viewport=dict(width=1440, height=900))
    for p in (page, editor, phone):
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
    restored = os.environ.get('FAYO_RESTORE_CLOSE_MARKS') == '1'
    if restored:
        assert state['stocksAt']==max(r['receivedAt'] for r in quotes)
        assert state['snapshotDay']==day.replace('-','') and state['marketClock']['trading'] is False
        assert scan['historicalOnly'] and not scan['canTrade'] and not scan['canNotify']
        assert scan['market']['observed']==len(source)
        assert json.loads((root/'stocks_snapshot.json').read_bytes())['rows']==quotes
        second = phone.request.get(base+'/api/state',headers=dict(headers,Authorization='Bearer '+mobile_token)).json()
        assert second['sessionRole']=='edit' and second['closeScan']['snapshotId']==scan['snapshotId']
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
    # FD101 covers the manually declared collection only. Input quantity is
    # a local form choice. Neither price nor position is a broker statement.
    declaration = None
    holdings = base + '/api/holdings'
    if os.environ.get('FAYO_VERIFY_DECLARATION') == '1':
        stock = source['600276']
        assert stock['tradeDate'] == day and stock['priceBasis'] == 'unadjusted'
        assert stock['price'] > 0 and stock['canTrade'] is False
        initial = editor.request.get(holdings + '?view=declared', headers=headers).json()
        assert initial['ok'] and not initial['items'] and initial['canTrade'] is False
        assert initial['brokerVerified'] is False
        item = dict(code=stock['code'], name=stock['name'], cost=stock['price'],
                    shares=100, locked=True, mute=False)
        saved = editor.request.post(holdings, headers=headers, data=dict(
            action='add', item=item, expectedDeclaration=initial['declarationRevision']))
        assert saved.status == 200 and saved.json()['ok']
        book = editor.request.get(holdings + '?view=declared', headers=headers).json()
        assert book['declarationRevision'] != initial['declarationRevision']
        assert len(book['items']) == 1 and book['items'][0]['code'] == item['code']
        declaration = dict(scope='FD101 manual input only, disposable storage, never a broker position',
                           revision=book['declarationRevision'], item=item, sourceAt=stock['quoteAt'],
                           tradeDate=day, brokerVerified=False, canTrade=False)
        print('declaration stored', item['code'], flush=True)
    financial = None
    if os.environ.get('FAYO_DIAG_FINANCIAL'):
        payload = Path(os.environ['FAYO_DIAG_FINANCIAL']).read_bytes()
        ext = json.loads(payload)
        assert list(ext['items']) == ['financials'] and ext['ok']['financials'] is True
        f = ext['items']['financials']
        assert f['source'] == 'eastmoney' and f['coverage'] == 'provider-limited-latest-report-page'
        assert f['updated'] == day and 0 < f['receivedAt'] <= at.timestamp()*1000
        assert f['total'] == len({r['code'] for r in f['top']}) > 0
        assert all(r['receivedAt']==f['receivedAt'] and r['reportdate']==f['reportSeason'] for r in f['top'])
        assert not any(f[k] for k in ('verifiedLive','canTrade','canNotify','canTrain','decisionEligible'))
        with (root/'external_data.json').open('xb') as file:
            file.write(payload)
        financial = dict(sha256=hashlib.sha256(payload).hexdigest(), coverage=f['coverage'])
    reads = {}
    holdings_reads = []
    provenance = {}
    dependent = {'/api/kline','/api/analyze','/api/kline-marks','/api/research/strategy36'}
    linked = {}
    def collect(r):
        path = urlsplit(r.url).path
        if restored and path in dependent and r.request.method=='GET':
            linked.setdefault(path,[]).append(r)
        if path in ('/api/diag', '/api/research/deep/capital-policy', '/api/research/learning-runtime') and r.request.method == 'GET':
            provenance.setdefault(path, []).append(r)
        if declaration and r.url.split('?')[0] == holdings and r.request.method == 'GET':
            holdings_reads.append(r)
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
    if restored:
        assert set(linked)==dependent
        close = {}
        for path,replies in linked.items():
            # The initial page may also fetch a general quote. Count it
            # separately from the explicit, dated historical request.
            query = 'prefer' if path=='/api/kline' else 'snapshot'
            scoped = [r for r in replies if query in parse_qs(urlsplit(r.url).query)]
            print(path, 'GETs', len(replies), 'scoped', len(scoped), flush=True)
            assert scoped
            assert all(r.status==200 and r.json().get('closeSnapshotId')==scan['snapshotId'] for r in scoped)
            response = scoped[-1]
            body = response.json()
            close[path] = dict(reads=len(replies), otherHttp=[r.status for r in replies if r not in scoped],
                               scopedHashes=[hashlib.sha256(r.body()).hexdigest() for r in scoped],
                               http=response.status, snapshot=body.get('closeSnapshotId'),
                               code=body.get('code'), sha256=hashlib.sha256(response.body()).hexdigest())
            print(path, close[path], flush=True)
            assert response.status==200 and body['closeSnapshotId']==scan['snapshotId']
            assert audit['routes'][path]=='已读取'
            if path!='/api/research/strategy36':
                assert body['code']==audit['code'] and body['canTrade'] is False and body['canNotify'] is False
            if path=='/api/analyze':
                q = source[audit['code']]
                assert all(body[k]==q[k] for k in ['price','quoteAt','receivedAt'])
        audit['recovery'] = dict(scope='historical rows converted for isolated native recovery',
                                 rawRows=len(source), snapshotDay=state['snapshotDay'], stocksAt=state['stocksAt'],
                                 roles=[state['sessionRole'],second['sessionRole']], reads=close)
    preflight = '/api/research/learning-runtime'
    if declaration:
        runtime, = provenance[preflight]
        r = runtime.json()['result']
        assert runtime.status==200 and r['readOnly'] and r['researchOnly'] and not r['canTrade']
        assert r['model']['status']=='disabled' and not r['model']['inferenceVerified']
        configured = os.environ.get('FAYO_VERIFY_RESEARCH_INPUT_GAP')=='1'
        assert r['overall']==('needs-data' if configured else 'unconfigured')
        if configured:
            assert r['current']['missingInputs']==['history','picks','factors']
        expected_reason = '需要补充研究数据' if configured else '私有研究任务未配置'
        assert audit['routes'][preflight]=='业务条件未满足' and expected_reason in audit['routeReasons'][preflight]
        audit['preflight'] = dict(status=r['overall'], model=r['model']['status'],
                                  missing=r['current'].get('missingInputs'), trainingExecuted=False)
    if financial or declaration:
        # Settings boot and the explicit audit have separate reads. Require
        # consistency across every captured response, never select a best one.
        responses = provenance['/api/diag']
        audit['diagnoses'] = []
        for response in responses:
            d = response.json()
            assert response.status == 200 and d['ok'] and d['notificationArchive']['receiverDeliveryCertified'] is False
            m = [r['measurement'] for r in d['backoff']['marketRequests']]
            failures = {s['provider']:s['rejectedBeforeStart']+s['rejectedAfterStart'] for s in m
                        if s['rejectedBeforeStart'] or s['rejectedAfterStart']}
            if failures:
                assert f"有 {len(failures)} 个行情源记录过请求失败" in audit['routeReasons']['/api/diag']
            receipt = dict(failures=failures,at=d['at'],sha256=hashlib.sha256(response.body()).hexdigest())
            if financial:
                assert d['financial'] == dict(source=f['source'], season=f['reportSeason'], updated=f['updated'],
                                              receivedAt=f['receivedAt'], total=f['total'], stale=False)
                for card in ('C01', 'C12'):
                    for k in ('ok','at','ts','backoff','dayGuard','financial','notificationArchive.receiverDeliveryCertified'):
                        assert fields[card, '/api/diag', k] == 'ok'
                receipt.update(archive=financial, financial=d['financial'])
            audit['diagnoses'].append(receipt)
        assert audit['diagnoses']
    if declaration:
        for card in ('C07', 'C08', 'C09'):
            assert fields[card, '/api/holdings', 'items[]'] == 'ok'
        assert holdings_reads
        for reply in holdings_reads:
            b = reply.json()
            assert reply.status == 200 and b['ok'] and b['declarationRevision'] == declaration['revision']
            assert b['brokerVerified'] is False and b['canTrade'] is False
            row, = b['items']
            for key in ('code', 'cost', 'shares', 'locked'):
                assert row[key] == item[key], key
            if restored:
                quality = row['quoteQuality']
                assert row['valuationOnly'] is True and row['price']==stock['price']
                assert all(quality[k]==stock[k] for k in ('quoteSource','quoteAt','receivedAt','tradeDate'))
                assert not quality['canNotify'] and not quality['canTrade']
                assert b['valuationStatus']=='valued' and b['summary']['positionPct'] is None
                assert b['summary']['market']==stock['price']*item['shares'] and b['summary']['profit']==0
                declaration['valuation'] = dict(quality=quality, price=row['price'], market=b['summary']['market'],
                                                profit=b['summary']['profit'], positionPct=None)
        declaration['readHashes'] = [hashlib.sha256(r.body()).hexdigest() for r in holdings_reads]
        audit['declaration'] = declaration
        audit['provenance'] = {p: [dict(status=r.status, sha256=hashlib.sha256(r.body()).hexdigest())
                                   for r in replies] for p, replies in provenance.items()}
        if os.environ.get('V6_BACKGROUND_EVIDENCE_DIR'):
            background = Path(os.environ['V6_BACKGROUND_EVIDENCE_DIR'])
            audit['backgroundFiles'] = sorted(hashlib.sha256(p.read_bytes()).hexdigest()
                                              for p in background.rglob('*') if p.is_file())
    assert not events.read_text()
    return dict(audit, archiveReplay=at.isoformat(), live=False, physicalDevice=False,
                radar={k: state.get('opportunityRadar',{}).get(k) for k in ('day','status','total')},
                preferences=dict(scope='isolated editor actions, not a clean initial installation',
                                 writes=writes, watch=expected, template=instruction, revision=template['revision'],
                                 sourceSha256=hashlib.sha256(raw).hexdigest(),
                                 getSha256={urlsplit(k).path:hashlib.sha256(v[0].body()).hexdigest() for k,v in reads.items()}))

if __name__ == '__main__':
    main(verify, lambda launch: replay_at(launch, int(at.timestamp()*1000), prepare, origin_ms=origin))
