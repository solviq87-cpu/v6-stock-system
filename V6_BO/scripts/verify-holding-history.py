"""Replay a fixed, unadjusted main-board panel through the original comparison UI."""
import hashlib
import json
import sys
from pathlib import Path

SHA = '95601e2f1f5b62595a80e735a52da3a64c7446ebe7f8c984e3394b96f90e4778'
SOURCE = 'noblechang/a-share-data/releases/download/FREE_DATA_v0/ashare_pit.duckdb'
CODES = '600000 600004 600006 600007 600008 600009 600010 600011 600884 000586'.split()


def extract(db):
    import duckdb
    with open(db, 'rb') as f:
        assert hashlib.file_digest(f, 'sha256').hexdigest() == SHA
    stocks = []
    with duckdb.connect(db, read_only=True, config={'enable_external_access': False}) as con:
        for code in CODES:
            key = ('CN:SSE:' if code.startswith('6') else 'CN:SZSE:') + code
            rows = con.execute("""
                select trade_date, open, high, low, close, volume, amount, adjustflag, tradestatus, isST, preclose
                from bars where security_id=? and trade_date between '2026-01-12' and '2026-05-31'
                order by trade_date""", [key]).fetchall()
            bars = []
            for date, op, hi, lo, close, volume, amount, flag, status, st, prev in rows:
                assert (flag, status, st) == ('3', 1, 0) and volume > 0
                assert not bars or bars[-1]['close'] == prev
                bars.append(dict(date=str(date), open=op, high=hi, low=lo, close=close,
                                 volume=volume, amount=amount, priceBasis='unadjusted'))
            stocks.append(dict(symbol=code, market='main', bars=bars))
    return dict(source='imported', provider=SOURCE, asOf=bars[-1]['date'], stocks=stocks)


if __name__ == '__main__' and sys.argv[1] == '--extract':
    print(json.dumps(dict(history=extract(sys.argv[2]))))
    sys.exit()


def verify(browser, base, password, root):
    panel = Path(sys.argv[2]).read_bytes()
    assert hashlib.sha256(panel).hexdigest() == '0a5e186e03631b23e4d3b9a216ebd8175cf54d2033b45939779423c4ea798576'
    page, _, token, *_ = local_pair(browser, base, password)
    events = root/'wash-events'
    events.write_text('')
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/lab/backtest', wait_until='domcontentloaded')
    page.get_by_label('导入历史研究数据', exact=True).set_input_files(str(Path(sys.argv[2]).resolve()))
    page.once('dialog', lambda dialog: dialog.accept())
    with page.expect_response(lambda r: r.url == base+'/api/research/complete-run'
                              and r.request.method == 'POST', timeout=90000) as receipt:
        page.get_by_role('button', name='多期限原回测', exact=True).click()
    body = receipt.value.json()
    assert body.get('ok'), str(body)[:200]
    study = body['result']['holdingPeriodComparison']
    h = json.loads(panel)['history']
    dates = [b['date'] for b in h['stocks'][0]['bars']]
    assert study['sessionDates'] == dates and not study['canTrade']
    assert [p['holdDays'] for p in study['periods']] == [1, 3, 5, 10, 20]
    rows = []
    for p in study['periods']:
        d = p['report']['signalExecution']
        c = d['scanCoverage']
        assert c['sessions'] == len(dates)-28 and c['observations'] == len(CODES)*c['sessions']
        assert not (c['stale'] or c['unusable'] or d['rankedSignals'] or p['buyFills'])
        assert p['drawdownPct'] is None and p['markedAccountReturnPct'] is None
        rows.append(dict(days=p['holdDays'], coverage=c, ranked=d['rankedSignals'],
                         fills=p['buyFills'], status=p['status'], fingerprint=p['evidenceFingerprint']))
    cards = page.locator('.fy-signal-period-grid article')
    expect(cards).to_have_count(5, timeout=20000)
    panels = []
    for width in [1440, 390]:
        page.set_viewport_size(dict(width=width, height=900))
        for card in cards.all():
            expect(card).to_be_visible()
            expect(card).to_contain_text('无买入成交')
            expect(card).to_contain_text(f"可评估 {c['observations']}/{c['observations']} 股日")
            expect(card).to_contain_text('入围 0')
            assert card.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
        panels.append(dict(width=width, visible=cards.count(), first=cards.first.inner_text()))
    assert not events.read_text()
    return dict(source=SOURCE, sha256=SHA, codes=CODES, first=dates[0], last=dates[-1],
                bars=len(dates)*len(CODES), dataset=study['datasetFingerprint'], rows=rows, panels=panels)


if __name__ == '__main__':
    from verify_brief58 import expect, local_pair, main
    main(verify)
