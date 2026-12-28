"""Exercise delayed real K-line and analysis responses on the native stock drawer."""
import argparse
import json
from pathlib import Path
import re
import runpy
import secrets
import shutil
import socket
import tempfile
import time
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import Error, expect, sync_playwright

launch = runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
STOCKS = ('600276', '601777', '600877')


def tap(node, width):
    (node.tap if width < 400 else node.click)()


def select(page, code, width):
    drawer = page.get_by_role('dialog', name='股票研究面板')
    if drawer.is_visible():
        tap(drawer.get_by_role('button', name='关闭股票研究面板'), width)
    tap(page.get_by_role('button', name='查找证券', exact=True), width)
    page.get_by_role('searchbox', name='搜索股票与工作空间').fill(code)
    tap(page.locator('.fy-command-results .fy-list button').filter(has_text=code), width)
    expect(drawer.locator('.fy-drawer-title')).to_contain_text(code)
    return drawer


def settled(drawer, code):
    chart = drawer.locator(f'[data-stock-chart="{code}"][data-chart-period="day"]')
    expect(chart).to_be_visible(timeout=45000)
    date = chart.locator('.fy-candle-date').inner_text()
    result = chart.locator('[data-candle-field="close"] dd').inner_text()
    expect(drawer.locator('.fy-drawer-title')).to_contain_text(code)
    assert all(other not in drawer.locator('.fy-drawer-title').inner_text() for other in STOCKS if other != code)
    assert drawer.evaluate('(node) => node.scrollWidth <= node.clientWidth + 1')
    return {'code': code, 'date': date, 'close': result, 'count': int(chart.get_attribute('data-chart-count')),
            'provenance': chart.locator('[data-candle-receipt]').inner_text()}


def wait_for_staged(page, staged, expected):
    for _ in range(150):
        if expected in staged:
            break
        page.wait_for_timeout(100)
    assert expected in staged, f'missing real delayed receipt for {expected}'


def capture(page, base, width, role, run):
    if page.url!=base+'/nova/index.html#/pulse/stock':
        page.goto(base+'/nova/index.html#/pulse/stock')
    before = {}
    staged = {}

    def delay(route):
        location = urlsplit(route.request.url)
        query = parse_qs(location.query)
        code = query.get('code', [None])[0]
        kind = location.path.rsplit('/', 1)[-1]
        key = (code,kind)
        selected = kind=='analyze' or query.get('n')==['240'] and query.get('period', ['day'])==['day']
        if code not in STOCKS[:-1] or not selected or key in staged:
            route.continue_()
            return
        response = route.fetch(timeout=25000,max_retries=2)
        body = response.json()
        assert body.get('ok') is True and body.get('code') == code, (kind,code,response.status)
        staged[key] = (route,response,time.monotonic(),{'code':code,'kind':kind,'status':response.status,
            'date':body['rows'][-1]['date'] if kind=='kline' else body.get('historyThrough'),
            'rows':len(body['rows']) if kind=='kline' else None})

    pattern = re.compile(r'/api/(?:kline|analyze)\?')
    page.route(pattern, delay)
    try:
        for code in STOCKS[:-1]:
            drawer = select(page, code, width)
            expect(drawer.locator('[data-stock-chart]')).to_have_count(0)
            wait_for_staged(page,staged,(code,'kline'))
            tap(drawer.locator('[data-detail-tab="analysis"]'),width)
            tap(drawer.get_by_role('button',name='读取分析',exact=True),width)
            wait_for_staged(page,staged,(code,'analyze'))
            before[code]=drawer.locator('.fy-drawer-title').inner_text()
        drawer = select(page, STOCKS[-1], width)
        final = settled(drawer,STOCKS[-1])
        for code in STOCKS[:-1]:
            expect(drawer.locator(f'[data-stock-chart="{code}"]')).to_have_count(0)
        released=[]
        # Reverse delivery order. Both original packets were fetched from the
        # disposable HTTP server before moving ahead to the next security.
        for route,response,held_at,report in reversed(list(staged.values())):
            report['heldMs'] = round((time.monotonic()-held_at)*1000)
            try:
                route.fulfill(response=response)
                report['release']='fulfilled'
            except Error as error:
                if not re.search(r'abort|invalid interception|already handled|target closed',str(error),re.I):
                    raise
                report['release']='browser-cancelled'
            released.append(report)
        page.wait_for_timeout(300)
        assert settled(drawer,STOCKS[-1]) == final
        expect(drawer.locator('[data-stock-chart]')).to_have_count(1)
        for code in STOCKS[:-1]:
            expect(drawer.locator(f'[data-stock-chart="{code}"]')).to_have_count(0)
        tap(drawer.locator('[data-detail-tab="analysis"]'),width)
        with page.expect_response(lambda response: urlsplit(response.url).path=='/api/analyze' and
                                  parse_qs(urlsplit(response.url).query).get('code')==[STOCKS[-1]]) as renewed:
            tap(drawer.get_by_role('button',name='读取分析',exact=True),width)
        analysis = renewed.value.json()
        assert analysis.get('ok') is True and analysis.get('code')==STOCKS[-1]
        scope=drawer.locator('.fy-drawer-body').locator('dl.fy-facts').first
        expect(scope.get_by_text(STOCKS[-1],exact=True).first).to_be_visible()
        for code in STOCKS[:-1]:
            expect(scope.get_by_text(code,exact=True)).to_have_count(0)
        tap(drawer.locator('[data-detail-tab="chart"]'),width)
        assert settled(drawer,STOCKS[-1]) == final
        return {'width':width,'role':role,'round':run,'selectionTitles':before,'released':released,'final':final,
                'renewedAnalysis':{'code':analysis['code'],'through':analysis.get('historyThrough')}}
    finally:
        page.unroute(pattern,delay)


def main():
    p=argparse.ArgumentParser()
    for arg in ('quotes','observations','breadth','output'):
        p.add_argument('--'+arg,required=True,type=Path)
    p.add_argument('--rounds',type=int,choices=(1,2),default=2)
    args=p.parse_args()
    results=[]
    with tempfile.TemporaryDirectory() as directory:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        proc,password=launch(Path(directory),args.quotes,args.observations,args.breadth,port)
        base=f'http://127.0.0.1:{port}'
        try:
            with sync_playwright() as playwright:
                browser=playwright.chromium.launch(executable_path=shutil.which('chromium'))
                admin=browser.new_page(service_workers='block')
                for _ in range(100):
                    try:
                        if admin.request.get(base+'/api/lock/status',timeout=1000).ok:
                            break
                    except Exception:
                        time.sleep(.3)
                edit=admin.request.post(base+'/api/lock/unlock',data={'password':password,'role':'edit','fp':'FAYO_QA_SWITCH55_EDIT'}).json()['token']
                headers={'Authorization':'Bearer '+edit,'Origin':base}
                view_password=secrets.token_hex(16)
                assert admin.request.post(base+'/api/lock/setup',headers=headers,data={
                    'role':'view','password':view_password,'currentPassword':password}).json()['ok']
                pending=admin.request.post(base+'/api/lock/unlock',data={
                    'role':'view','password':view_password,'fp':'FAYO_QA_SWITCH55_VIEW'}).json()['req']
                assert admin.request.post(base+'/api/lock/pending-approve',headers=headers,data={'req':pending,'allow':True}).json()['ok']
                view=admin.request.get(base+'/api/lock/pending-status?req='+pending).json()['token']
                for width,role,token in [(1440,'edit',edit),(390,'view',view)]:
                    page=browser.new_page(viewport={'width':width,'height':960},has_touch=width<400,service_workers='block')
                    page.add_init_script(f"localStorage.setItem('qd_device',{json.dumps(token)});localStorage.setItem('qd_role',{json.dumps(role)});")
                    page.set_default_timeout(15000)
                    for iteration in range(1,args.rounds+1):
                        try:
                            results.append(capture(page,base,width,role,iteration))
                        except Exception as error:
                            results.append({'width':width,'role':role,'round':iteration,
                                            'failure':(str(error) or type(error).__name__).splitlines()[0]})
                            print(error,flush=True)
                        args.output.write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n')
                    page.close()
        finally:
            proc.terminate()
            proc.wait()
    return any('failure' in result for result in results)


if __name__=='__main__':
    raise SystemExit(main())
