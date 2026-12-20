"""Verify #1149 risk reads and the native confirmed action on an isolated workbench."""
import hashlib
import json
from pathlib import Path
import re
import secrets

from playwright.sync_api import expect


def verify(page, base, token, password, directory, archive_quotes, output):
    headers = {'Authorization': 'Bearer ' + token, 'Origin': base}
    path = '/api/risk-workbench'
    holdings = '/api/holdings'
    code = archive_quotes[0]['code']

    def get(url, auth=headers):
        return page.request.get(base + url, headers=auth)

    def post(url, data, auth=headers):
        return page.request.post(base + url, headers=auth, data=data)

    def stores():
        files = [directory/'holdings.json', directory/'.holdings_ops.json']
        for folder in ('accounts', 'data/risk-evidence'):
            files.extend(p for p in (directory/folder).rglob('*') if p.is_file() and not p.name.endswith('.lock'))
        return {str(p.relative_to(directory)): hashlib.sha256(p.read_bytes()).hexdigest() for p in files if p.exists()}

    viewer_password = secrets.token_hex(24)
    assert post('/api/lock/setup', dict(role='view', password=viewer_password, currentPassword=password)).json()['ok']
    pending = post('/api/lock/unlock', dict(role='view', fp='FAYO_QA_RISK_VIEW', password=viewer_password)).json()
    assert pending['pending']
    assert post('/api/lock/pending-approve', dict(req=pending['req'], allow=True)).json()['ok']
    viewer = get('/api/lock/pending-status?req='+pending['req'], {'Origin':base}).json()['token']
    before = stores()
    denied = {}
    for role, auth in [('anonymous', {'Origin':base}), ('viewer', dict(headers, Authorization='Bearer '+viewer))]:
        denied[role] = {}
        for url in (path, '/api/research/risk-center?advanced=1', holdings):
            response = post(url, dict(action='check'), auth) if url == holdings else get(url, auth)
            body = response.json()
            assert body.get('ok') is not True and 'result' not in body and 'fired' not in body, (role,url,response.status,sorted(body))
            assert body.get('locked') or response.status in (401,403), (role,url,response.status,sorted(body))
            denied[role][url] = response.status
    invalid = {}
    for query in ('account=other', 'account=', 'code=bad', 'account=pool&account=pre', 'debug=1'):
        result = get(path+'?'+query)
        assert result.status == 400 and result.json()['ok'] is False
        invalid[query] = result.status
    wrong = post(path, {})
    assert wrong.status == 405 and wrong.json()['ok'] is False
    good = get(path+'?account=pool&code='+code)
    assert good.status == 200 and 'no-store' in good.headers['cache-control']
    result = good.json()['result']
    assert result['selectedCode']==code and result['account']['id']=='pool'
    assert result['summary']['status']=='incomplete-evidence' and result['summary']['unknown']>0
    assert result['recoveryReview']['riskCleared'] is False
    assert get(path+'?account=pre').json()['result']['account']['id']=='pre'
    assert stores()==before
    risk_http = dict(denied=denied, invalid=invalid, wrongMethod=wrong.status, unchangedStores=True,
                     status=result['summary']['status'], unknown=result['summary']['unknown'], selectedCode=code,
                     primary=result['instance']['role'], generatedAt=result['generatedAt'])

    print('RT091: policy and scoped returns checked',flush=True)
    evidence={'scope':'disposable native editor workbench; archived Tencent quotes','RT091':risk_http}
    def save():
        output.write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')
    save()

    research=[]
    for width in (390,1440):
        page.set_viewport_size(dict(width=width,height=880))
        page.goto(base+'/nova/index.html#/lab/desk')
        button=page.get_by_role('button',name='读取交叉风险证据',exact=True)
        endpoint='/api/research/risk-center?advanced=1'
        with page.expect_response(lambda r:r.url==base+endpoint) as response:
            button.click()
        r=response.value.json()['result']
        expect(page.get_by_text('历史收盘样本',exact=False)).to_be_visible(timeout=12000)
        historical=r['historicalQuoteCoverage']
        assert historical['sampleCount']==len(archive_quotes) and historical['day']==archive_quotes[0]['tradeDate']
        assert historical['latestQuoteAt']==max(q['quoteAt'] for q in archive_quotes)
        assert historical['latestReceivedAt']==max(q['receivedAt'] for q in archive_quotes)
        assert historical['asOf']==r['generatedAt'] and r['market']['quotes']['recent']==0
        assert r['riskScore'] is None and r['status']=='unknown'
        assert historical['canNotify'] is False and historical['canTrade'] is False
        research.append(dict(width=width,current=r['market']['quotes'],status=r['status'],historical=historical))

    evidence['FN091']=research
    save()
    print('FN091: original clocks and limited historical coverage matched browser',flush=True)

    # The only declared position belongs to this disposable account. Keep it
    # muted throughout the check and require an unconfigured private channel.
    assert result['runtime']['privateChannel']=='unconfigured'
    quote = archive_quotes[0]
    assert post(holdings, dict(action='add',item=dict(code=code,name=quote['name'],cost=quote['price'],shares=100))).json()['ok']
    assert post(holdings, dict(action='mute',code=code,muted='false')).json()['ok'] is False
    assert post(holdings, dict(action='mute',code=code,muted=False)).json()['muted'] is False
    muted = post(holdings, dict(action='mute',code=code,muted=True)).json()
    assert muted['ok'] and muted['muted'] is True
    saved = get(holdings+'?view=declared').json()
    assert len(saved['items'])==1 and saved['items'][0]['muted'] is True

    evidence['C09']=dict(muted=muted['muted'],readback=True,unknownRisk=result['summary']['unknown'])
    save()
    print('C09: genuine mute boolean and readback checked',flush=True)
    actions = []
    for width in (390, 1440):
        page.set_viewport_size(dict(width=width,height=880))
        page.goto(base+'/nova/index.html#/assets/risk')
        workbench = page.locator('[data-risk-workbench]')
        expect(workbench.get_by_text('当前风险证据不完整，仍需核验。', exact=True)).to_be_visible(timeout=12000)
        pages = page.locator('#fy-manual-risk-original')
        check = pages.get_by_role('button',name='立即巡检',exact=True)
        for attempt in range(3):
            if pages.get_attribute('open') is None:
                pages.locator('summary').first.click()
            try:
                expect(check).to_be_visible(timeout=2500)
                break
            except AssertionError:
                if attempt==2:
                    raise
        writes = []
        def record(request):
            if request.url==base+holdings and request.method=='POST':
                writes.append(request.post_data_json.get('action'))
        page.on('request',record)
        try:
            check.click(timeout=9000)
            dialog=pages.get_by_role('alertdialog',name='立即巡检持仓')
            dialog.get_by_role('button',name='取消',exact=True).click()
            assert writes==[]
            check.click(timeout=9000)
            with page.expect_response(lambda r:r.url==base+holdings and r.request.method=='POST') as receipt:
                dialog.get_by_role('button',name='确认执行',exact=True).click()
            reply=receipt.value.json()
            assert reply['ok'] and reply['fired']==0 and re.fullmatch(r'\d{1,2}:\d{2}:\d{2}',reply['time'])
            line=pages.locator('[data-holding-check]')
            expect(line).to_contain_text('送达情况请查看投递追踪。')
            assert writes==['check']
            actions.append(dict(width=width,cancelledWithoutPost=True,fired=reply['fired'],time=reply['time'],display=line.inner_text()))
        finally:
            page.remove_listener('request',record)

    evidence['FN032']=dict(actions=actions,channel=result['runtime']['privateChannel'],receiverConfirmed=False)
    save()
    print('FN032: cancellation and real native action checked at both widths',flush=True)
    audit=page.evaluate("""async ({headers,code})=>{
      const {readCardEvidence}=await import('/nova/card-audit.mjs');
      const api=async (url,options)=>{
        const response=await fetch(url,{headers,signal:options.signal});
        const body=await response.json();
        if(!response.ok||body.ok===false)throw Object.assign(Error(),{status:response.status});
        return body;
      };
      const batch=await readCardEvidence({api,role:'edit',code,signal:new AbortController().signal,onlyPaths:['/api/risk-workbench']});
      return batch.cards.find(card=>card.cardId==='C09');
    }""",dict(code=code,headers=headers))
    assert audit and any('风险证据不完整' in f for f in audit['facts'])
    route=next(row for row in audit['routes'] if row['path']==path)
    assert '回包未通过' in route['reason']
    risk_http['cardAudit']=dict(reason=route['reason'],facts=audit['facts'])

    save()
    print('C09: audit diagnostics and original rejection checked',flush=True)
    return evidence


if __name__ == '__main__':
    import argparse
    import os
    import runpy
    import shutil
    import socket
    import tempfile
    import time

    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--quotes',type=Path,required=True,help='Tencent quote and K-line archive directory')
    parser.add_argument('--observations',type=Path,required=True,help='original observations directory')
    parser.add_argument('--breadth',type=Path,required=True,help='original close breadth directory')
    parser.add_argument('--close-history',type=Path,action='append',required=True,help='original closing history directory, repeatable')
    parser.add_argument('--close-review',type=Path,required=True,help='original close review receipt')
    parser.add_argument('--background',type=Path,required=True,help='original background evidence directory')
    parser.add_argument('--output',type=Path,required=True,help='destination of the JSON verification evidence')
    args=parser.parse_args()
    root=Path(__file__).resolve().parents[1]
    from playwright.sync_api import sync_playwright
    launcher=runpy.run_path(str(root/'scripts/check-close-workbench.py'))['launch']
    os.environ.update(V6_REVIEW_POOL_FILE=str(args.close_review.resolve()),
                      V6_CLOSE_HISTORY_DIR=os.pathsep.join(str(path.resolve()) for path in args.close_history),
                      V6_BACKGROUND_EVIDENCE_DIR=str(args.background.resolve()))
    with tempfile.TemporaryDirectory() as temporary, socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
        sock.close()
        directory=Path(temporary)
        process,password=launcher(directory,args.quotes.resolve(),args.observations.resolve(),args.breadth.resolve(),port)
        base=f'http://127.0.0.1:{port}'
        try:
            with sync_playwright() as pl:
                browser=pl.chromium.launch(executable_path=shutil.which('chromium'))
                page=browser.new_page(service_workers='block',viewport=dict(width=1440,height=880))
                for _ in range(90):
                    try:
                        if page.request.get(base+'/api/lock/status',timeout=750).ok:
                            break
                    except Exception:
                        time.sleep(.4)
                else:
                    raise RuntimeError('isolated server did not start')
                token=page.request.post(base+'/api/lock/unlock',data=dict(password=password,role='edit',fp='FAYO_QA_RISK')).json()['token']
                page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
                quotes=json.loads((args.quotes/'quotes.json').read_text())
                verify(page,base,token,password,directory,quotes,args.output)
        finally:
            process.terminate()
            process.wait(timeout=15)
