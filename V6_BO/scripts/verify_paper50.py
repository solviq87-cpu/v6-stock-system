#!/usr/bin/env python3
"""Replay #1149 paper and settlement controls on a cold, disposable server."""
import argparse
from datetime import datetime, timedelta
import json
from pathlib import Path
import runpy
import secrets
import shutil
import socket
import tempfile
import time
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright

launch = runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
PAPER = '/api/paper'
AUTHORITY = '/api/research/order-account'
NOVA = '/nova/index.html#/assets/'


def operate(browser, base, password, width, skip_dated_reads=False, principal_only=False):
    print('browser width', width, flush=True)
    touch = width < 500
    page = browser.new_page(viewport={'width': width, 'height': 900}, has_touch=touch, service_workers='block')
    viewer = browser.new_page(viewport={'width': width, 'height': 900}, has_touch=touch, service_workers='block')
    hit = lambda button: button.tap() if touch else button.click()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    for context in [page.context,viewer.context]:
        context.route('**/*',lambda route: route.continue_() if route.request.url.startswith(base+'/') else route.abort())

    token = page.request.post(base+'/api/lock/unlock', data={
        'password': password, 'role': 'edit', 'fp': 'PAPER50_EDITOR_'+str(width)}).json()['token']
    auth = {'Authorization': 'Bearer '+token, 'Origin': base}
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    guest_password = secrets.token_hex(20)
    assert page.request.post(base+'/api/lock/setup', headers=auth, data={
        'role': 'view', 'password': guest_password, 'currentPassword': password}).json()['ok']
    pending = viewer.request.post(base+'/api/lock/unlock', data={
        'password': guest_password, 'role': 'view', 'fp': 'PAPER50_VIEW_'+str(width)}).json()['req']
    assert page.request.post(base+'/api/lock/pending-approve', headers=auth, data={'req': pending, 'allow': True}).json()['ok']
    guest = viewer.request.get(base+'/api/lock/pending-status?req='+pending).json()['token']
    viewer.add_init_script("localStorage.setItem('qd_device',"+json.dumps(guest)+");localStorage.setItem('qd_role','view')")
    private_requests = []
    viewer.on('request', lambda request: private_requests.append(request.url) if '/api/paper' in request.url or AUTHORITY in request.url else None)
    for sub in ['paper','ledger','authority']:
        viewer.goto(base+NOVA+sub)
        expect(viewer.locator('main')).to_contain_text('这是你的私人工作区')
    print('viewer checked', flush=True)
    assert not private_requests
    view_auth = {'Authorization': 'Bearer '+guest, 'Origin': base}
    for path, data in [(PAPER, {'action': 'reset', 'account': 'pre'}), (AUTHORITY, {'action': 'settle', 'accountId': 'pre'})]:
        for headers in [{'Origin': base}, view_auth]:
            assert viewer.request.post(base+path, headers=headers, data=data).json().get('ok') is not True
    viewer.close()

    def read(path=PAPER):
        d = page.request.get(base+path, headers=auth).json()
        assert d['ok'], d
        return d['paper']

    def check_account(d, key):
        return {k: d[key][k] for k in ('accountId', 'cash', 'initial', 'enabled', 'tradesTotal', 'trackingRevision', 'trackingFingerprint')}

    account_id = 'pre'
    original = read()
    assert all(a['tradesTotal']==0 and not a['positions'] and a['cash']==a['initial'] for a in original.values())
    writes = []
    page.on('request', lambda request: writes.append(request.post_data_json) if request.method=='POST' and request.url in [base+PAPER, base+AUTHORITY] else None)
    page.goto(base+NOVA+'paper?focus=maintenance-pre')
    preview = page.locator('main [data-signal-account-scope=pre]')
    expect(preview).to_be_visible(timeout=45000)
    day = datetime.now(ZoneInfo('Asia/Shanghai')).date()
    while day.weekday()>=5:
        day-=timedelta(days=1)
    evidence_date=day.isoformat()
    archive=None
    if not skip_dated_reads:
        preview.locator('[data-paper-evidence-day]').fill(evidence_date)
        with page.expect_response(lambda r: '/api/paper/execution-score?date=' in r.url) as score:
            hit(preview.get_by_role('button', name='核对该日执行'))
        score_data = score.value.json()
        assert score_data['day']==evidence_date and score_data['paper']['pre']['day']==evidence_date
        expect(preview.get_by_role('heading', name='机会预选账户执行核对 · '+evidence_date)).to_be_visible()
        a = page.locator('main [data-signal-account-scope=pool]')
        a.locator('[data-paper-evidence-day]').fill(evidence_date)
        with page.expect_response(lambda r: '/api/paper/execution-report?date=' in r.url) as report:
            hit(a.get_by_role('button', name='读取归档日报'))
        archive = report.value.json()
        assert archive['day']==evidence_date and archive['dailyReport']['day']==evidence_date
        expect(a.locator('[data-execution-evidence]')).to_have_attribute('data-day', evidence_date)
        switcher=page.get_by_role('group',name='模拟盘账户切换')
        hit(switcher.get_by_role('button',name='模拟盘 A',exact=True))
        expect(preview).to_have_count(0)
        hit(switcher.get_by_role('button',name='模拟盘 B',exact=True))
        expect(a).to_have_count(0)

    panel = page.locator('main [data-signal-account-scope=pre]')
    controls = panel.locator('details[data-paper-maintenance=pre]')
    if not controls.evaluate('el=>el.open'):
        hit(controls.locator(':scope > summary'))
    if original['pre']['enabled']:
        hit(panel.get_by_role('button', name='暂停策略跟踪'))
        hit(page.get_by_role('alertdialog').get_by_role('button', name='确认执行'))
        expect(panel.get_by_role('button', name='恢复策略跟踪')).to_be_visible()
    print('dated reads checked', flush=True)
    result = {}
    initial_amount = 120000+width
    clear_amount = 130000+width
    for action, label, amount, cash in [
        ('setInitialKeep','预览本金调整',initial_amount,original['pre']['cash']),
        ('reset','重新开始账户',initial_amount,initial_amount),
        ('setInitial','改本金并清空记录',clear_amount,clear_amount),
        ('repairPositions','核对并修复仓位',clear_amount,clear_amount),
        ('archivePhantomTrades','归档多余流水',clear_amount,clear_amount),
    ]:
        if principal_only and action=='repairPositions':
            assert not errors and len(result)==3
            return dict(width=width,touch=touch,actions=result,unchanged_other=True,
                        viewer_anonymous_mutations='rejected',lostReplies=3 if touch else 0,brokerConnected=False)
        if label in ['预览本金调整','改本金并清空记录']:
            controls.locator('input[name=amount]').fill(str(amount))
        hit(controls.get_by_role('button', name=label))
        dialog = page.get_by_role('alertdialog')
        count=len(writes)
        old=check_account(read(),'pre') if principal_only else None
        if principal_only and touch:
            # Lose the actual POST response after the isolated server commits.
            committed=[]
            def intercept(route):
                if route.request.method!='POST':
                    return route.continue_()
                committed.append(route.fetch().json())
                route.abort()
            page.route(base+PAPER,intercept)
            with page.expect_response(lambda r:r.url==base+PAPER and r.request.method=='GET' and bool(committed)) as fresh:
                hit(dialog.get_by_role('button',name='确认执行'))
            page.unroute(base+PAPER,intercept)
            receipt,=committed
            assert fresh.value.json()['paper']['pre']['trackingRevision']==receipt['revision']
            expect(page.get_by_text('请核对最新账本，勿重复提交。',exact=False).first).to_be_visible()
        else:
            with page.expect_response(lambda r: r.url==base+PAPER and r.request.method=='POST') as response:
                hit(dialog.get_by_role('button', name='确认执行'))
            receipt = response.value.json()
        if principal_only:
            assert len(writes)==count+1 and writes[-1]['action']==action
            assert writes[-1]['expectedRevision']==old['trackingRevision']
            assert writes[-1]['expectedFingerprint']==old['trackingFingerprint']
            assert receipt['revision']==old['trackingRevision']+1
        assert receipt['ok'], receipt
        expect(dialog).to_have_count(0)
        data = read()
        current = check_account(data, account_id)
        assert current['cash']==cash and current['initial']==amount and current['enabled'] is False
        assert check_account(data,'pool')==check_account(original,'pool')
        if principal_only:
            assert receipt['fingerprint']==current['trackingFingerprint']
            assert receipt['revision']==current['trackingRevision']
            assert page.request.post(base+PAPER,headers=auth,data=writes[-1]).json()['ok'] is False
            assert check_account(read(),'pre')==current
        result[action] = {'receipt':receipt, 'readback':current}
    print('maintenance checked', {k:(v['readback']['cash'],v['readback']['initial']) for k,v in result.items()}, flush=True)
    assert result['repairPositions']['receipt']['changed']==result['archivePhantomTrades']['receipt']['changed']==0

    page.goto(base+NOVA+'ledger')
    ledger = page.locator('main [data-signal-account-kind=ledger][data-signal-account-scope=pre]')
    expect(ledger).to_contain_text(f'{clear_amount:,}.00')
    expect(page.locator('main [data-signal-account-kind=ledger][data-signal-account-scope=pool]')).not_to_contain_text(f'{clear_amount:,}.00')
    assert read(PAPER+'/ledger')['pre']['tradesTotal']==0
    page.goto(base+NOVA+'authority?focus=settlement-pre')
    work = page.locator('main')
    hit(work.get_by_role('button', name='读取拒单审计'))
    expect(work).to_contain_text('审计记录 0 条')
    main = page.locator('main')
    expect(main.locator('select[name=accountId]')).to_have_value('pre')
    fields = main.locator('input[name=settlement]')
    now = datetime.now(ZoneInfo('Asia/Shanghai'))
    settlement = {'eventId':'paper50-'+str(width), 'actionId':'paper50-action', 'sourceRecordId':'paper50-local-row',
                  'symbol':'600000', 'kind':'cash-dividend', 'source':'imported', 'provider':'isolated-test-not-official',
                  'effectiveDate':now.strftime('%Y-%m-%d'), 'publishedAt':(now-timedelta(days=2)).isoformat(timespec='seconds'),
                  'expectedQuantity':0,'expectedCostBasis':0,'cashDelta':10,'shareDelta':0,'basisDelta':0}
    def authority_read(key):
        return page.request.get(base+AUTHORITY, headers=auth, params={'accountId':key,'view':'read'}).json()['result']
    prior = authority_read('pre')
    other = authority_read('pool')
    for case, data in [('invalid',{}),('first',settlement),('duplicate',settlement)]:
        fields.set_input_files({'name':'paper50.json','mimeType':'application/json','buffer':json.dumps(data).encode()})
        hit(main.get_by_role('button', name='预览权益结算'))
        dialog = page.get_by_role('alertdialog',name='导入权益结算')
        with page.expect_response(lambda r: r.url==base+AUTHORITY and r.request.method=='POST' and r.request.post_data_json['action']=='settle') as response:
            hit(dialog.get_by_role('button', name='确认执行'))
        receipt = response.value.json()
        if case=='invalid':
            assert receipt.get('ok') is not True, receipt
            expect(dialog).to_contain_text(receipt['error'])
            hit(dialog.get_by_role('button', name='取消'))
            assert authority_read('pre')['revision']==prior['revision']
        else:
            assert receipt['ok'] and receipt['paperOnly'] and not receipt['brokerConnected'], receipt
            expect(dialog).to_have_count(0)
            current = authority_read('pre')
            assert current['revision']==prior['revision']+1
            entry = current['corporateEvents']
            assert len(entry)==1 and entry[0]['eventId']==settlement['eventId']
            assert current['account']['cash']==prior['account']['cash']+10
            result[case] = {'revision':current['revision'],'cash':current['account']['cash'],'event':entry[0]}
    assert authority_read('pool')['fingerprint']==other['fingerprint']
    reject_id='paper50-order-'+str(width)
    before_rejection=authority_read('pre')
    refusal=page.request.post(base+AUTHORITY,headers=auth,data={'accountId':'pre','action':'submit',
        'order':{'orderId':reject_id,'symbol':'600000','side':'buy','quantity':1,'limitPrice':1,'tradeDate':evidence_date}})
    assert refusal.status==400 and refusal.json()['ok'] is False
    assert authority_read('pre')['fingerprint']==before_rejection['fingerprint']
    hit(main.get_by_role('button',name='读取拒单审计'))
    expect(main).to_contain_text(reject_id)
    audit=page.request.get(base+AUTHORITY,headers=auth,params={'accountId':'pre','view':'audit'}).json()['result']
    order_event=next(row for row in audit['events'] if row['request'].get('orderId')==reject_id)
    assert order_event['accountRevision']==before_rejection['revision'] and order_event['reasonCodes']
    select_account=main.locator('select[name=accountId]')
    select_account.select_option('pool')
    expect(main.get_by_text(reject_id,exact=True)).to_have_count(0)
    hit(main.get_by_role('button',name='读取拒单审计'))
    expect(main).to_contain_text('审计记录 0 条')
    result['rejectedOrder']=order_event
    assert not errors, errors
    page.close()
    return {'width':width, 'touch':touch, 'actions':result, 'viewer_private_requests':len(private_requests),
            'viewer_anonymous_mutations':'rejected', 'date':evidence_date,'archiveStatus':archive['dailyReport']['status'] if archive else None,
            'unchanged_other':True, 'simulated_fills':0, 'brokerConnected':False}


def main():
    args=argparse.ArgumentParser()
    args.add_argument('--out', type=Path, required=True)
    args.add_argument('--width', type=int, action='append')
    args.add_argument('--skip-dated-reads', action='store_true')
    args.add_argument('--principal-only',action='store_true')
    parsed=args.parse_args()
    results=[]
    for width in (parsed.width or [1440,390]):
        with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
            sock.close()
            process,password=launch(Path(tmp),None,None,None,port)
            base=f'http://127.0.0.1:{port}'
            try:
                with sync_playwright() as playwright:
                    browser=playwright.chromium.launch(executable_path=shutil.which('chromium'))
                    request=browser.new_page().request
                    for _ in range(90):
                        try:
                            if request.get(base+'/api/lock/status',timeout=1000).ok:
                                break
                        except Exception:
                            time.sleep(.25)
                    results.append(operate(browser,base,password,width,parsed.skip_dated_reads,parsed.principal_only))
                    parsed.out.write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n')
            finally:
                process.terminate()
                process.wait()


if __name__=='__main__':
    main()
