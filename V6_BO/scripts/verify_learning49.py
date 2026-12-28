"""Exercise the original learning and strategy APIs in a disposable browser/server."""
import argparse
import json
import runpy
import secrets
import shutil
import socket
import tempfile
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent
LEARN = '/api/learn-status'
FUSION = '/api/learn-fused'
RUNTIME = '/api/research/learning-runtime'
STATS = '/api/reference-strategy-stats'


def verify(browser, base, password):
    seed = browser.new_page(service_workers='block')
    origin = {'Origin': base}
    for _ in range(120):
        try:
            if seed.request.get(base + '/api/lock/status', timeout=700).ok:
                break
        except Exception:
            time.sleep(.25)
    edit = seed.request.post(base + '/api/lock/unlock', data={
        'password': password, 'role': 'edit', 'fp': 'FAYO_QA_LEARN49_EDIT'
    }).json()['token']
    view_password = secrets.token_hex(18)

    def headers(token=None):
        return {**origin, **({'Authorization': 'Bearer ' + token} if token else {})}

    assert seed.request.post(base + '/api/lock/setup', headers=headers(edit), data={
        'role': 'view', 'password': view_password, 'currentPassword': password
    }).json()['ok']
    pending = seed.request.post(base + '/api/lock/unlock', data={
        'role': 'view', 'password': view_password, 'fp': 'FAYO_QA_LEARN49_VIEW'
    }).json()
    if pending.get('pending'):
        assert seed.request.post(base + '/api/lock/pending-approve', headers=headers(edit),
                                 data={'req': pending['req'], 'allow': True}).json()['ok']
        pending = seed.request.get(base + '/api/lock/pending-status?req=' + pending['req']).json()
    view = pending['token']
    auth = {'anonymous': None, 'view': view, 'edit': edit}

    def call(path, role, method='GET', data=None):
        response = seed.request.fetch(base + path, method=method, headers=headers(auth[role]), data=data)
        return response.status, response.json()

    denied = []
    for path in (LEARN, FUSION, RUNTIME, STATS):
        for role in ('anonymous', 'view'):
            if role == 'view' and path == STATS:
                continue
            for method in (('GET', 'POST') if path in (LEARN, RUNTIME) else ('GET',)):
                code, result = call(path, role, method, {} if method == 'POST' else None)
                assert result.get('ok') is not True and not {'report','items','result','status'}.intersection(result), (path, role, code)
                denied.append([path, role, method, code])

    faults = []
    for path, method, data in [
        (FUSION, 'POST', {}), (FUSION+'?force=1', 'GET', None),
        (STATS, 'POST', {}), (STATS+'?limit=1', 'GET', None),
        (RUNTIME+'?probeModel=true', 'GET', None), (RUNTIME, 'POST', {'probeModel': False}),
        (LEARN+'?force=1', 'GET', None), (LEARN, 'POST', {'force': True,'limit': 61}),
    ]:
        code, result = call(path, 'edit', method, data)
        assert result.get('ok') is False, (path, method, code)
        faults.append([path, method, code])
    _, before = call(LEARN, 'edit')
    assert before['ok'] and before['status']['counts']['total'] == 0
    browser_evidence = []
    for role, width in [('edit',1440),('view',390),('view',1440),('edit',390)]:
        page = browser.new_page(service_workers='block', viewport={'width': width, 'height': 950},
                                has_touch=width==390, is_mobile=width==390)
        page.set_default_timeout(25000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(auth[role])+
                             ");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        errors=[]
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(base+'/nova/index.html#/lab/strategies')
        strategies=page.locator('section').filter(has=page.get_by_role('heading',name='四套策略的独立归属',exact=True))
        with page.expect_response(lambda r: r.url.endswith(STATS) and r.request.method=='GET') as reply:
            strategies.get_by_role('button', name='读取独立归属').click()
        attribution=reply.value.json()
        assert attribution['ok'] and len(attribution['items'])==4
        counts={key: row['count'] for key,row in attribution['items'].items()}
        if all(value is None for value in counts.values()):
            expect(strategies.get_by_text('暂无四套策略的可核验独立归属。')).to_be_visible()
        info={'role':role,'width':width,'FN011':{'counts':counts,'source':attribution['source'],
                 'day':attribution.get('day'),'sourceRows':attribution.get('sourceRows')}}
        # Abort one in-flight read in the browser and retry with the same live service.
        if role=='view' and width==390:
            page.route('**'+STATS, lambda route: route.abort('internetdisconnected'), times=1)
            strategies.get_by_role('button', name='读取独立归属').click()
            expect(strategies.get_by_text('暂无四套策略的可核验独立归属。')).to_have_count(0)
            with page.expect_response(lambda r: r.url.endswith(STATS) and r.request.method=='GET') as recovered:
                strategies.get_by_role('button', name='读取独立归属').click()
            assert recovered.value.json()['items']==attribution['items']
            info['RT052_recovered']=True
        page.goto(base+'/nova/index.html#/lab/learning')
        progress=page.get_by_role('button',name='已有学习进度',exact=True)
        if role=='view' and progress.count()==0:
            info['privateUI']='learning tab withheld'
        else:
            progress.click()
            runtime=page.get_by_role('button',name='检查当前运行条件',exact=True)
            if role=='view':
                expect(runtime).to_be_disabled()
                expect(page.get_by_role('button',name='处理已到期证据')).to_be_disabled()
                info['privateUI']='learning actions disabled'
            else:
                for label,path,method,key in [
                    ('读取学习进度',LEARN,'GET','FN098'),
                    ('读取融合学习校验',FUSION,'GET','RT024'),
                    ('检查当前运行条件',RUNTIME,'GET','FN100'),
                    ('核对本地模型摘要',RUNTIME,'POST','FN101'),
                    ('处理已到期证据',LEARN,'POST','FN099'),
                ]:
                    button=page.get_by_role('button',name=label,exact=True)
                    if width==1440 and key in ('RT024','FN100'):
                        page.route('**'+path,lambda route: route.abort('internetdisconnected'),times=1)
                        box=page.locator('.fy-signal-research-bench').filter(has=button)
                        button.click()
                        expect(box.locator('[data-research-state="error"]')).to_be_visible()
                        info[key+'_recovered']=True
                    if key=='FN099':
                        page.once('dialog',lambda dialog: dialog.accept())
                    with page.expect_response(lambda r: r.url.endswith(path) and r.request.method==method) as receipt:
                        button.click()
                    payload=receipt.value.json()
                    assert payload['ok'], (key, payload)
                    if key=='FN098':
                        info[key]=payload['status']['counts']
                    elif key=='RT024':
                        assert not payload['report']['ready'] and payload['report']['fusedN']==0
                        expect(page.get_by_text('历史样本不足，融合效果尚未验证')).to_be_visible()
                        info[key]={'ready':False,'fusedN':0}
                    elif key in ('FN100','FN101'):
                        result=payload['result']
                        assert result['overall']=='unconfigured' and result['model']['status']=='disabled'
                        assert result['model']['inferenceVerified'] is False and result['productionReady'] is None
                        expect(page.get_by_text('生产就绪 · 未验证',exact=True)).to_be_visible()
                        info[key]={'overall':result['overall'],'model':result['model']['status'],
                                   'inferenceVerified':False,'productionReady':None,'capacity':result['capacity']}
                    else:
                        assert payload['ran']=={'pending':0,'attempted':0,'fetched':0,'resolved':0}
                        expect(page.get_by_text('当前没有到期证据，未新增成熟标签')).to_be_visible()
                        info[key]=payload['ran']
                info['C32']=page.evaluate("""async () => {
                  const {createClient}=await import('/nova/client.js');
                  const {readCardEvidence}=await import('/nova/card-audit.mjs');
                  const {api}=createClient();
                  const {cards}=await readCardEvidence({api,role:'edit',code:'600519',
                    onlyPaths:['/api/research/learning-runtime','/api/research/agent-status','/api/research/capabilities'],
                    signal:new AbortController().signal});
                  return cards.find(card=>card.cardId==='C32');
                }""")
                facts=info['C32']['facts']
                assert '生产就绪 · 未验证' in facts and '推理验证 · 未验证' in facts, facts
                assert any('研究后台工作进程' in fact for fact in facts), facts
                assert any(route['path']==RUNTIME and route['reason']!='已读取'
                           for route in info['C32']['routes']), info['C32']
        assert not errors, errors
        browser_evidence.append(info)
        page.close()
    return {'browser':browser_evidence,'denials':denied,'malformedRequests':faults,
            'scope':'isolated original routes, no models or cross-day original signals mounted'}


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    args=parser.parse_args()
    launch=runpy.run_path(str(ROOT/'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as temp:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        child,password=launch(Path(temp),None,None,None,port)
        try:
            with sync_playwright() as playwright:
                browser=playwright.chromium.launch(executable_path=shutil.which('chromium'))
                evidence=verify(browser,f'http://127.0.0.1:{port}',password)
                browser.close()
            args.output.write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')
        finally:
            child.terminate()
            child.wait(timeout=20)


if __name__=='__main__':
    main()
