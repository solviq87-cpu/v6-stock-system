"""Operate stock search and chart workflows on a disposable real-data instance."""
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
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent
launch = runpy.run_path(str(ROOT / 'check-close-workbench.py'))['launch']


def market_params(url):
    return parse_qs(urlsplit(url).query)


def muse_search(page, code):
    page.locator('#inSearch').fill(code)
    page.locator('#btnSearch').click()
    return page.locator('#outSearch button').get_by_text(code, exact=True)


def inspect_points(page, drawer, packets, result):
    import hashlib
    for period in ('day','5m'):
        if period=='5m':
            drawer.locator('[data-period="5m"]').click()
        plot=drawer.locator('[data-chart-period="'+period+'"] .fy-candle-inspector')
        expect(plot).to_be_visible(timeout=45000)
        readouts=plot.evaluate("""root=>{
            const slider=root.querySelector('input[type=range]'), all=[];
            for(let i=0;i<=Number(slider.max);i++){
                slider.value=i; slider.dispatchEvent(new Event('input',{bubbles:true}));
                const svg=root.parentElement.querySelector('svg');
                const x=Number(svg.querySelector('circle:not([role])').getAttribute('cx'));
                if(!(x>=18&&x<svg.viewBox.baseVal.width-50)) throw Error('cursor outside chart');
                all.push([root.querySelector('.fy-candle-date').textContent,
                    ...Array.from(root.querySelectorAll('dd strong'),el=>Number(el.textContent.replaceAll(',','')))]);
            }
            return all;
        }""")
        key='minuteBars' if period=='5m' else 'rows'
        data=next(r.json() for r in packets if r.json().get('code')=='000586' and r.json().get(key))
        rows=data[key]
        if period=='day':
            source=data['dataQuality']['source']
            expected=[[r['date'],r['open'],r['high'],r['low'],r['close'],r['volume']] for r in rows]
        else:
            rows=sorted([r for r in rows if r['period']=='1m' and '09:30'<r['date'][11:]<='15:00'],key=lambda r:r['date'])
            assert len({(r['source'],r['knownAt']) for r in rows})==1
            source=rows[0]['source']
            expected=[]
            for i in range(0,len(rows),5):
                block=rows[i:i+5]
                assert len(block)==5
                expected.append([block[-1]['date'],block[0]['open'],max(r['high'] for r in block),
                                 min(r['low'] for r in block),block[-1]['close'],sum(r['volume'] for r in block)])
        assert len(readouts)==len(expected)>0,(len(readouts),len(expected))
        for actual,wanted in zip(readouts,expected):
            assert actual[0]==wanted[0] and actual[-1]==wanted[-1] and all(abs(a-b)<.00501 for a,b in zip(actual[1:5],wanted[1:5])),(actual,wanted)
        result[period]=dict(unit=plot.locator('dt').last.inner_text(),points=len(readouts),first=readouts[0],last=readouts[-1],source=source,
                            digest=hashlib.sha256(json.dumps(readouts).encode()).hexdigest())
    assert not result['errors']

def verify_native(page, base, result, points=False):
    packets=[]
    if points:
        page.on('response',lambda r:packets.append(r) if '/api/kline?' in r.url and r.ok else None)
    page.on('pageerror', lambda error: result['errors'].append(str(error)))
    page.goto(base + '/nova/index.html#/pulse/stock')
    page.get_by_role('button', name='查找证券', exact=True).click(timeout=45000)
    search = page.get_by_role('searchbox', name='搜索股票与工作空间')
    search.fill('000586')
    page.get_by_role('button', name=re.compile('000586$')).click()
    drawer = page.get_by_role('dialog', name='股票研究面板')
    expect(drawer.get_by_role('heading', name=re.compile('000586$'))).to_be_visible()
    daily = drawer.locator('[data-stock-chart="000586"][data-chart-period="day"]')
    expect(daily).to_be_visible(timeout=45000)
    if points:
        return inspect_points(page,drawer,packets,result)
    result['periods'] = {'day': int(daily.get_attribute('data-chart-count'))}
    result['dailyDate'] = daily.locator('.fy-candle-date').inner_text()
    for period in ['week', 'month', 'year', '5m', '15m', '30m', '60m']:
        control = drawer.locator(f'[data-period="{period}"]')
        control.click()
        expect(control).to_have_attribute('aria-pressed', 'true')
        plot = drawer.locator(f'[data-stock-chart="000586"][data-chart-period="{period}"]')
        if period in ['week', 'month', 'year']:
            expect(plot).to_be_visible()
        else:
            expect(drawer.locator('.fy-drawer-body')).not_to_contain_text('正在读取分时记录…', timeout=30000)
        result['periods'][period] = int(plot.get_attribute('data-chart-count')) if plot.count() else 0
    assert drawer.evaluate('(node) => node.scrollWidth <= node.clientWidth + 1')
    result['chartSource'] = drawer.locator('.fy-chart-provenance').inner_text()
    print(result['width'], 'periods', result['periods'], flush=True)


def verify_muse(page, base, result, token):
    page.goto(base + '/nova/muse-live.html')
    expect(page.locator('#pillRole')).to_have_class(re.compile(r'\bok\b'),timeout=45000)
    expect(page.locator('#inSearch')).to_be_visible()
    delayed = []

    def postpone(route):
        if market_params(route.request.url).get('q') == ['000586']:
            delayed.append((route, route.fetch(timeout=15000)))
        else:
            route.continue_()

    search_route = re.compile(r'/api/search\?')
    page.route(search_route, postpone)
    try:
        muse_search(page, '000586')
        for _ in range(100):
            if delayed:
                break
            page.wait_for_timeout(100)
        assert len(delayed) == 1 and delayed[0][1].json()['items'][0]['code'] == '000586', 'missing genuine first search response'
        last = muse_search(page, '600000')
        expect(last).to_be_visible()
        delayed[0][0].fulfill(response=delayed[0][1])
        page.wait_for_timeout(200)
        expect(last).to_be_visible()
        expect(page.locator('#outSearch button').get_by_text('000586', exact=True)).to_have_count(0)
    finally:
        page.unroute(search_route, postpone)
    result['lateSearch'] = ['000586', '600000']
    muse_search(page, '000586').click()
    expect(page.locator('#inCode')).to_have_value('000586')
    basis = page.locator('#metaKline')
    expect(basis).to_contain_text('周期=day', timeout=45000)
    result['stockAnalysis'] = page.locator('#metaStock').inner_text()
    date = re.search(r'末根=(\d{4}-\d{2}-\d{2})',basis.inner_text()).group(1)
    focus = page.locator('#chartFocusDate')
    if focus.is_visible():
        days = focus.locator('option').evaluate_all("(nodes) => nodes.map(n => n.value).filter(Boolean)")
        selected = days[1] if len(days)>1 else days[0]
        with page.expect_response(lambda response: '/api/kline-marks?' in response.url) as mark:
            focus.select_option(selected)
        marks = mark.value.json()
        if marks.get('ok'):
            assert marks['code']=='000586' and marks['asOf']==selected
            if result['role']=='view':
                assert marks['canSeePaper'] is False and 'paper' not in marks
            readout = page.locator('#chartFocusResult')
            expect(readout).to_contain_text(selected)
            expect(readout).not_to_contain_text('核对同日依据…')
            result['selectedMark'] = {'date':selected, 'readout':readout.inner_text(),
                                      'paperAvailable':marks['canSeePaper']}

    kline_route = re.compile(r'/api/kline\?')
    def fail_kline(route):
        route.abort('failed')

    page.route(kline_route, fail_kline)
    page.locator('#selPeriod').select_option('month')
    retry = page.get_by_role('button', name='重试当前周期', exact=True)
    expect(retry).to_be_visible()
    expect(basis).to_contain_text('K线查询失败')
    expect(basis).not_to_contain_text('周期=day')
    page.unroute(kline_route, fail_kline)
    retry.click()
    expect(basis).to_contain_text('周期=month', timeout=45000)
    result['failedMonthRecovered'] = True
    result['month'] = basis.inner_text()
    headers={'Authorization':'Bearer '+token,'Origin':base}
    dates = [date, '2026-12-17'] if date=='2026-12-18' else [date]
    result['dateMarks'] = []
    for day in dates:
        response = page.request.get(base + f'/api/kline-marks?code=000586&date={day}',headers=headers).json()
        if response.get('ok'):
            assert response['code'] == '000586' and response['asOf'] == day
            if result['role'] == 'view':
                assert response['canSeePaper'] is False and 'paper' not in response
            result['dateMarks'].append({'date':day,'paperAvailable':response['canSeePaper'],
              'flowAvailable':bool(response.get('flow') or response.get('flowObservation'))})
    return result


def verify_stock_race(page,result):
    delayed=[]
    pending={'600276','601777'}
    path=re.compile(r'/api/analyze\?')
    def hold(route):
        code=market_params(route.request.url).get('code',[''])[0]
        if code in pending:
            pending.remove(code)
            delayed.append((code,route,route.fetch(timeout=15000)))
        else:
            route.continue_()
    page.route(path,hold)
    try:
        for code in ['600276','601777','600877']:
            page.locator('#inCode').fill(code)
            page.locator('#btnStock').click()
            if code!='600877':
                expect(page.locator('#metaStock')).to_contain_text('查询 '+code)
        expect(page.locator('#inCode')).to_have_value('600877')
        expect(page.locator('#metaKline')).to_contain_text('代码=600877',timeout=45000)
        assert len(delayed)==2, 'missing genuine delayed stock responses'
        for code,route,response in reversed(delayed):
            assert response.json()['code']==code
            route.fulfill(response=response)
        page.wait_for_timeout(250)
        expect(page.locator('#metaStock')).to_contain_text('个股 600877')
        expect(page.locator('#metaKline')).to_contain_text('代码=600877')
        result['lateStockRace']=['600276','601777','600877']
    finally:
        page.unroute(path,hold)


def main():
    parser = argparse.ArgumentParser()
    for arg in ('quotes', 'observations', 'breadth', 'report', 'close-history', 'output'):
        parser.add_argument('--'+arg, required=True)
    parser.add_argument('--points',action='store_true')
    parser.add_argument('--skip-native', action='store_true')
    parser.add_argument('--skip-muse', action='store_true')
    parser.add_argument('--width', type=int, choices=(375,1440))
    args = parser.parse_args()
    os.environ.update(V6_REVIEW_POOL_FILE=args.report, V6_CLOSE_HISTORY_DIR=args.close_history)
    proof = []
    with tempfile.TemporaryDirectory() as scratch:
        with socket.socket() as connection:
            connection.bind(('127.0.0.1', 0))
            port = connection.getsockname()[1]
        process, password = launch(Path(scratch), Path(args.quotes), Path(args.observations), Path(args.breadth), port)
        base = f'http://127.0.0.1:{port}'
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
                admin = browser.new_page(service_workers='block')
                for _ in range(90):
                    try:
                        if admin.request.get(base + '/api/lock/status', timeout=1000).ok:
                            break
                    except Exception:
                        time.sleep(.4)
                edit = admin.request.post(base+'/api/lock/unlock', data=dict(password=password,role='edit',fp='FAYO_CHARTS_QA_EDIT')).json()['token']
                auth = {'Authorization':'Bearer '+edit,'Origin':base}
                viewer_password = secrets.token_hex(16)
                assert admin.request.post(base+'/api/lock/setup', headers=auth,
                    data=dict(role='view',password=viewer_password,currentPassword=password)).json()['ok']
                approval = admin.request.post(base+'/api/lock/unlock', data=dict(
                    role='view',password=viewer_password,fp='FAYO_CHARTS_QA_VIEW')).json()['req']
                assert admin.request.post(base+'/api/lock/pending-approve',headers=auth,data=dict(req=approval,allow=True)).json()['ok']
                viewer = admin.request.get(base+'/api/lock/pending-status?req='+approval).json()['token']
                for width, role, token in [(1440, 'edit', edit), (375, 'view', viewer)]:
                    if args.width and args.width != width:
                        continue
                    page = browser.new_page(viewport={'width':width,'height':960},has_touch=width<400,service_workers='block')
                    page.set_default_timeout(12000)
                    page.add_init_script(f"localStorage.setItem('qd_device',{json.dumps(token)});localStorage.setItem('qd_role',{json.dumps(role)})")
                    receipt = {'width': width, 'role': role, 'errors': []}
                    proof.append(receipt)
                    try:
                        if not args.skip_native:
                            verify_native(page, base, receipt, args.points)
                        if not args.skip_muse:
                            verify_muse(page, base, receipt, token)
                        print(width, role, 'verified', flush=True)
                    except Exception as error:
                        receipt['failure'] = (str(error) or type(error).__name__).splitlines()[0]
                        receipt['gateVisible'] = page.locator('.fy-gate').count() > 0
                        print(width, role, str(error), flush=True)
                    if 'failure' not in receipt and not args.skip_muse:
                        for name,scenario in [('lateStockRace',verify_stock_race)]:
                            try:
                                scenario(page,receipt)
                            except Exception as error:
                                receipt[name+'Failure']=(str(error) or type(error).__name__).splitlines()[0]
                                print(width, name, str(error), flush=True)
                    Path(args.output).write_text(json.dumps(proof, ensure_ascii=False, indent=2)+'\n')
                    page.close()
        finally:
            process.terminate()
            process.wait()
    return any(any(key.lower().endswith('failure') for key in item) for item in proof)


if __name__ == '__main__':
    raise SystemExit(main())
