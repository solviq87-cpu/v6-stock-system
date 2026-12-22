"""Verify the original local risk page with an Eastmoney archive and an isolated paper lot.

Run with output path, raw fastNewsList response path and symbol. No external
requests or real accounts. The symbol must be beyond the default journal page.
"""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time

from playwright.sync_api import expect
from verify_brief58 import local_pair, main


def verify(browser, base, password, root):
    page, viewer, token, visitor, origin, headers = local_pair(browser, base, password)
    assert base.startswith("http://127.0.0.1:")
    events = root / "wash-events"
    events.write_text("")
    symbol = sys.argv[3]
    assert len(symbol) == 6 and symbol.isdigit()
    raw = Path(sys.argv[2]).read_bytes()
    # Import unchanged through the original append-only reader. Its local
    # receipt clocks describe this replay, not the original live release.
    evidence = json.loads(subprocess.check_output(["node", "-e", """
      const fs=require('node:fs'), path=require('node:path');
      const j=require('./src/core/news-evidence-journal');
      const input=JSON.parse(fs.readFileSync(0)),root=path.resolve('data/news-evidence');
      const now=Date.now(),symbol=process.argv[1];
      const imported=j.captureProviderBatch(root,input.data.fastNewsList,{now});
      const ordinary=j.query(root,{now});
      if(ordinary.rows.some(row=>row.current&&row.evidence.securities.includes(symbol)))throw Error('visible in ordinary page');
      const current=j.query(root,{symbol,now}).rows.find(row=>row.current&&row.associated);
      if(!current)throw Error('no original event');
      const {source,eventId,publishedAt,receivedAt}=current.evidence;
      console.log(JSON.stringify({now,source,eventId,publishedAt,receivedAt,recordedAt:current.recordedAt,
        eventHash:current.eventHash,total:ordinary.total,generalWindow:ordinary.rows.length,rejected:imported.rejected}));
    """, symbol], input=raw, cwd=root))

    simulated_lot(page,base,headers,symbol)
    path = '/api/risk-workbench?account='
    for h in [origin, dict(origin, Authorization='Bearer '+visitor)]:
        response = viewer.request.get(base+path+'pool', headers=h).json()
        assert not response.get('ok') and 'result' not in response

    def digests():
        return {str(file.relative_to(root)): hashlib.sha256(file.read_bytes()).hexdigest()
                for name in ['accounts', 'data/news-evidence'] for file in (root/name).glob('*.json')}

    def report(account):
        res = page.request.get(base+path+account, headers=headers)
        assert 'no-store' in res.headers['cache-control']
        body = res.json()['result']
        assert body['account']['id'] == account.split("&")[0] and body['readOnly'] and not body['canTrade']
        return body

    def matches(body):
        return [r for r in body['risks'] if r['rootCauseId'].startswith('news/holding/') and
                r['references']['eventHash'] == evidence['eventHash']]

    before = digests()
    result = report('pool')
    row, = matches(result)
    assert row['status'] == 'unknown' and not row['canNotify'] and not row['canTrade']
    assert row['references']['holdingSymbols'] == [symbol]
    assert row['references']['publishedAt'] == evidence['publishedAt']
    assert matches(report('pre')) == []
    assert len(matches(report('pool&code='+symbol))) == 1
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    for width in [390, 1440]:
        page.set_viewport_size({'width':width,'height':880})
        page.goto(base+'/nova/index.html#/assets/risk', wait_until='domcontentloaded')
        box = page.locator('[data-risk-workbench]')
        card = box.locator('[data-risk-root="'+row['rootCauseId']+'"]')
        expect(card).to_have_count(1, timeout=12000)
        if not card.is_visible():
            box.locator('#risk-other-evidence > summary').press('Enter')
        expect(card).to_be_visible()
        if not card.get_by_text(row['facts'][2], exact=False).is_visible():
            card.locator('details > summary').first.press('Enter')
        expect(card.get_by_text(row['facts'][2], exact=False).first).to_be_visible()
        expect(card.get_by_text(symbol, exact=False).first).to_be_visible()
    assert before and digests()==before and not events.read_text()
    return dict(scope='real Eastmoney fast news, disposable simulated lot only', symbol=symbol,
                evidence=evidence, rawSha256=hashlib.sha256(raw).hexdigest(), generalPageContainsEvent=False,
                status=result['summary']['status'], unknown=result['summary']['unknown'], verifiedLive=False,
                viewerAndAnonymousDenied=True, preIsolated=True, readDidNotChangeStores=True,
                visibleWidths=[390,1440], pushCalls=0, canTrade=False)


def simulated_lot(page,base,headers,symbol):
    assert base.startswith('http://127.0.0.1:')
    def post(data):
        reply = page.request.post(base + '/api/research/order-account', headers=headers,
                                  data=dict(data, accountId='pool')).json()
        assert reply.get('ok') is True, reply.get('error')
        return reply['result']

    # This is a synthetic execution only. Never label it an observed fill.
    day = time.strftime('%Y-%m-%d', time.gmtime(time.time() + 28800))
    post(dict(action='read'))
    post(dict(action='submit', order=dict(orderId='isolatedRisk', symbol=symbol, quantity=100,
                                         side='buy', limitPrice=10, tradeDate=day)))
    fill = post(dict(action='fill', orderId='isolatedRisk', eventId='isolatedFill', quote=dict(
        symbol=symbol, source='simulated', tradeDate=day, timestamp=int(time.time()*1000),
        volumeUnit='shares', volume=100000, price=10, upperLimit=11, lowerLimit=9, suspended=False, tradable=True)))
    assert fill['account']['positions'][symbol]['quantity'] == 100
    return fill


if __name__ == '__main__':
    main(verify)
