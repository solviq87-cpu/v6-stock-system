"""Compare individual drawer readings with original, dated market files in Chromium."""
import argparse
from decimal import Decimal, ROUND_HALF_UP
import json
from pathlib import Path
import runpy
import secrets
import shutil
import socket
import tempfile
import time

from playwright.sync_api import expect, sync_playwright

launch = runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']


def number(text):
    return Decimal(text.split()[0].removesuffix('%').replace(',', ''))


def inspect(page, base, code, original):
    url=base+'/nova/index.html#/pulse/stock'
    if page.url!=url:
        page.goto(url)
    close_drawer=page.get_by_role('button',name='关闭股票研究面板')
    if close_drawer.is_visible():
        close_drawer.click()
    page.get_by_role('button', name='查找证券', exact=True).click(timeout=45000)
    page.get_by_role('searchbox', name='搜索股票与工作空间').fill(code)
    page.locator('.fy-command-results .fy-list button').filter(has_text=code).click(timeout=30000)
    chart = page.locator(f'[data-stock-chart="{code}"][data-chart-period="day"]')
    expect(chart).to_be_visible(timeout=45000)
    inspector = chart.get_by_role('region',name='历史K线逐根核对')
    fields = {key:inspector.locator(f'[data-candle-field="{key}"] dd') for key in
              ('close','previous','change','changePct','amplitude','shares')}
    checks = []
    reference = original['rows']
    for row, prior in zip(reversed(reference[-2:]), reversed(reference[-3:-1])):
        expect(inspector.locator('.fy-candle-date')).to_have_text(row['date'])
        readout = {key:field.inner_text() for key,field in fields.items()}
        close, before, high, low = (Decimal(str(x)) for x in (row['close'],prior['close'],row['high'],row['low']))
        expected = {'close':close,'previous':before,'change':close-before,
                    'changePct':(100*(close-before)/before).quantize(Decimal('.01'),rounding=ROUND_HALF_UP),
                    'amplitude':(100*(high-low)/before).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)}
        for key, value in expected.items():
            assert number(readout[key]) == value, (code,row['date'],key,readout[key],str(value))
        if 'reportedVolumeShares' in row:
            assert '股（原报）' in readout['shares'] and number(readout['shares'])==row['reportedVolumeShares']
        else:
            source, shares=readout['shares'].split(' · ')
            assert '手（原报）' in source and number(source)==Decimal(str(row['volume']))
            assert number(shares)==100*Decimal(str(row['volume']))
        receipt=inspector.locator('[data-candle-receipt]').inner_text()
        assert '前复权' in receipt and '原取得' in receipt and original['src'] in receipt
        assert inspector.evaluate('(node) => node.scrollWidth <= node.clientWidth + 1')
        checks.append({'symbol':code,'date':row['date'],'readout':readout,'receipt':receipt,'source':original['src']})
        chart.get_by_role('button', name='上一根K线').click()
    inspector.get_by_role('slider').press('Home')
    if inspector.locator('.fy-candle-date').inner_text() == reference[0]['date']:
        expect(fields['previous']).to_have_text('未知')
        expect(fields['changePct']).to_have_text('未知')
        checks.append({'symbol':code,'date':reference[0]['date'],'missingPreviousClose':'visible'})
    return checks


def main():
    p=argparse.ArgumentParser()
    for arg in ('quotes','observations','breadth','output'):
        p.add_argument('--'+arg,required=True,type=Path)
    a=p.parse_args()
    results=[]
    with tempfile.TemporaryDirectory() as directory:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        proc,password=launch(Path(directory),a.quotes,a.observations,a.breadth,port)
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
                edit=admin.request.post(base+'/api/lock/unlock',data={'password':password,'role':'edit','fp':'FAYO_QA_PRICE53_EDIT'}).json()['token']
                headers={'Authorization':'Bearer '+edit,'Origin':base}
                view_password=secrets.token_hex(16)
                assert admin.request.post(base+'/api/lock/setup',headers=headers,data={
                    'role':'view','password':view_password,'currentPassword':password}).json()['ok']
                pending=admin.request.post(base+'/api/lock/unlock',data={
                    'role':'view','password':view_password,'fp':'FAYO_QA_PRICE53_VIEW'}).json()['req']
                assert admin.request.post(base+'/api/lock/pending-approve',headers=headers,data={'req':pending,'allow':True}).json()['ok']
                view=admin.request.get(base+'/api/lock/pending-status?req='+pending).json()['token']
                for width,role,token in [(1440,'edit',edit),(375,'view',view)]:
                    page=browser.new_page(viewport={'width':width,'height':950},has_touch=width<400,service_workers='block')
                    page.add_init_script(f"localStorage.setItem('qd_device',{json.dumps(token)});localStorage.setItem('qd_role',{json.dumps(role)});")
                    record={'width':width,'role':role,'checks':[],'failures':[]}
                    results.append(record)
                    for code in ('000586','688049','600000'):
                        try:
                            original=json.loads((a.quotes/'.kline_cache'/f'{code}.json').read_text())
                            record['checks'].extend(inspect(page,base,code,original))
                        except Exception as error:
                            record['failures'].append({'code':code,'error':(str(error) or type(error).__name__).splitlines()[0]})
                        a.output.write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n')
                    page.close()
        finally:
            proc.terminate()
            proc.wait()
    return any(record['failures'] for record in results)


if __name__=='__main__':
    raise SystemExit(main())
