"""Replay archived unadjusted bars through the native private backtest page."""
import argparse
import json
import os
import runpy
import shutil
import socket
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
INPUT = """
const {readObservedStock}=require('./src/core/stock-observation-store');
const stocks=['002077','600519'].map(code=>{
  const {stock}=readObservedStock(process.argv[1],code,{provider:'tencent',priceBasis:'unadjusted'});
  return {code,bars:stock.bars};
});
const dates=stocks[0].bars.map(x=>x.date);
if(stocks.some(({bars})=>bars.length!==dates.length||bars.some((b,i)=>b.date!==dates[i])))
 throw Error('Sample calendars differ.');
console.log(JSON.stringify({history:{source:'imported',provider:'tencent',asOf:dates.at(-1),
 priceBasis:'unadjusted',splitDay:75,rosterCalendar:dates,stocks}}));
"""


def verify(archive):
    prepare = runpy.run_path(str(ROOT / 'scripts/check-close-workbench.py'))
    observations = archive / 'ob36/observations'
    history = subprocess.check_output(['node', '-e', INPUT, str(observations)], cwd=ROOT)
    with tempfile.TemporaryDirectory() as temp, socket.socket() as sock:
        directory = Path(temp)
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
        sock.close()
        # The harness reads its original supplier archive roots from the
        # temporary subprocess environment. Keep the recorded sources local.
        os.environ['V6_CLOSE_HISTORY_DIR'] = str(archive / 'ths1149')
        process, password = prepare['launch'](directory, archive / 'fayo-quotes',
                                              observations, archive / 'fayo-history', port)
        base = 'http://127.0.0.1:' + str(port)
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
                page = browser.new_page(service_workers='block', viewport={'width': 390, 'height': 850})
                page.set_default_timeout(15000)
                route = '/api/research/complete-run'
                for _ in range(80):
                    if process.poll() is not None:
                        raise RuntimeError('Temporary research server exited')
                    try:
                        with urlopen(base + '/api/lock/status', timeout=.5) as response:
                            if response.status == 200:
                                break
                    except OSError:
                        time.sleep(.15)
                else:
                    raise TimeoutError('Temporary research server did not start')
                login = page.request.post(base+'/api/lock/unlock',
                                          data=dict(password=password, role='edit', fp='FAYO_QA_STRATEGY_SCOPE'))
                token = login.json()['token']
                page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+
                                     ");localStorage.setItem('qd_role','edit');")
                page.goto(base+'/nova/index.html#/lab/backtest')
                page.get_by_label('导入历史研究数据', exact=True).set_input_files({
                    'name': 'strategy-scope.json', 'mimeType': 'application/json', 'buffer': history})
                page.once('dialog', lambda dialog: dialog.accept())
                with page.expect_response(lambda r: r.url == base+route and r.request.method=='POST', timeout=45000) as receipt:
                    page.get_by_role('button', name='原策略同条件回放', exact=True).click()
                body = receipt.value.json()
                assert body['ok'], body.get('error')
                comparison = body['result']['strategyComparison']
                assert comparison.get('scopeReview'), comparison.get('reason')
                report = comparison['scopeReview']
                assert report['mode'] == 'native-backtest-scope-review'
                assert len(report['roster']['missingDates']) == 120
                listed = report['roster']['listedSample']
                assert listed['day'] == json.loads(history)['history']['asOf']
                assert listed['rosterCount'] >= listed['quotedCount'] > 0
                view = page.get_by_role('heading', name='回测样本与适用范围', exact=True)
                expect(view).to_be_visible()
                expect(page.get_by_text('尚无同日、同费用且双方都有样本的比较窗口。', exact=True).last).to_be_visible()
                expect(page.get_by_text('上证上涨日', exact=True).last).to_be_visible()
                page.set_viewport_size({'width': 1440, 'height': 850})
                expect(view).to_be_visible()
                return {'source': 'tencent-unadjusted-archive', 'reportDate': listed['day'],
                        'roster': {**listed, 'missingHistoricalDays': len(report['roster']['missingDates'])},
                        'windows': {key: {
                            'market': value['market']['index'],
                            'strata': [{k: row[k] for k in ['name', 'dates', 'signals', 'matured']}
                                       for row in value['market']['environments']],
                            'resonance': value['resonance']['counts']
                        } for key, value in report['windows'].items()}}
        finally:
            process.terminate()
            process.wait(timeout=10)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('archive', type=Path)
    args = parser.parse_args()
    print(json.dumps(verify(args.archive.resolve()), ensure_ascii=False))
