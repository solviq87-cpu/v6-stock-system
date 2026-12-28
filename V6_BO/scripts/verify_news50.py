"""One fresh pair of official news columns, isolated boot, no configured channels."""
import argparse
import json
import os
from pathlib import Path
import runpy
import secrets
import shutil
import socket
import tempfile
import time
from playwright.sync_api import sync_playwright


def check(page,base,password,root):
    path='/api/stock-news-risk'
    code='600418'
    url=path+'?code='+code
    api=page.request
    anon={'Origin':base}
    login=api.post(base+'/api/lock/unlock',data=dict(role='edit',password=password,fp='FAYO_NEWS_CHECK')).json()
    headers=dict(anon,Authorization='Bearer '+login['token'])
    def post(route,body):
        return api.post(base+route,headers=headers,data=body,timeout=45000)
    def get(route,h=headers):
        return api.get(base+route,headers=h)
    assert get(url,anon).json().get('locked')
    assert get(url).json()['status']=='unknown'
    assert get(url+'&code=000001').status==400 and post(url,{}).status==405
    pw=secrets.token_hex(20)
    assert post('/api/lock/setup',dict(role='view',password=pw,currentPassword=password)).json()['ok']
    pending=post('/api/lock/unlock',dict(role='view',fp='FAYO_NEWS_VIEW',password=pw)).json()
    assert post('/api/lock/pending-approve',dict(req=pending['req'],allow=True)).json()['ok']
    viewer=get('/api/lock/pending-status?req='+pending['req'],anon).json()['token']
    auth=dict(anon,Authorization='Bearer '+viewer)
    assert api.post(base+'/api/refresh',headers=auth,data={'module':'news'}).json()['readOnly']
    refresh=post('/api/refresh',dict(module='news')).json()
    for _ in range(50):
        d=get(url).json()
        if d.get('coverage',{}).get('checkedAt'):break
        time.sleep(.3)
    print('refresh',refresh.get('ok'),d.get('status'),d.get('reason'),d.get('coverage'),len(d.get('matches',[])),flush=True)
    assert d['coverage']['columnsComplete'] and d['coverageStatus']=='available'
    assert d['code']==code and d['status']=='blocked' and d['matches'] and not d['canRecommend']
    originals={x['eventHash']:x for x in (json.loads(p.read_text()) for p in (root/'data/news-evidence').glob('*.json'))}
    for m in d['matches']:
        original=originals[m['eventHash']]
        assert original['recordedAt']==m['knownAt'] and original['evidence']['publishedAt']==m['publishedAt']
        assert code in original['evidence']['securities'] and m['association']=='direct-security'
    assert get(url,auth).json()['matches']==d['matches']
    page.goto(base+'/nova/index.html#/settings/diagnostics')
    checks=[]
    for role,h in [('view',auth),('edit',headers)]:
        cards=page.evaluate("""async ({code,h,path,role})=>{
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const api=async url=>{const r=await fetch(url,{headers:h});if(!r.ok)throw Error(String(r.status));return r.json()};
          const result=await readCardEvidence({code,api,role,signal:new AbortController().signal,onlyPaths:[path]});
          return result.cards.filter(c=>c.routes.some(r=>r.path===path)).map(c=>({id:c.cardId,
            reason:c.routes.find(r=>r.path===path).reason,facts:c.facts}));
        }""",dict(code=code,h=h,path=path,role=role))
        print(role,[(x['id'],x['reason']) for x in cards],flush=True)
        assert cards and all(c['reason'].startswith('已读取') and any('暂停推荐' in x for x in c['facts']) for c in cards)
        checks.append(dict(role=role,cards=cards))
    return dict(routes={path:'已读取'},fields=[],checks=checks,code=code,coverage=d['coverage'],matches=d['matches'],
                status=d['status'],canRecommend=d['canRecommend'],denied=['anonymous','duplicate','POST','viewer-refresh'])


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    assert not args.output.exists()
    os.environ.update(NODE_USE_ENV_PROXY='1',NODE_USE_SYSTEM_CA='1')
    launch=runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
    with tempfile.TemporaryDirectory() as tmp,socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
        sock.close()
        base=f'http://127.0.0.1:{port}'
        process,password=launch(Path(tmp),None,None,None,port)
        try:
            with sync_playwright() as pl:
                browser=pl.chromium.launch(executable_path=shutil.which('chromium'))
                page=browser.new_page(service_workers='block')
                for _ in range(100):
                    try:
                        if page.request.get(base+'/api/lock/status').ok:break
                    except Exception:
                        time.sleep(.3)
                report=check(page,base,password,Path(tmp))
                args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
                browser.close()
        finally:
            process.terminate()
            process.wait(timeout=10)
