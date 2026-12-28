"""Link original stock observations, news veto and account scope without dispatching alerts."""
import json
import os
from pathlib import Path
import re
import shutil
import socket
import sys
import tempfile
import time
from playwright.sync_api import expect, sync_playwright
from verify_switch55 import launch, select, tap
from verify_wash55 import local_pair


def check(browser,base,password,root,stocks):
    editor,_,edit,view,_,headers=local_pair(browser,base,password)
    old,code='600276','600418'
    events=root/'wash-events'
    events.write_text('')
    path='/api/stock-news-risk?code='+code
    results=[]
    for width,role,token in [(1440,'edit',edit),(390,'edit',edit),(390,'view',view)]:
        page=browser.new_page(service_workers='block',viewport={'width':width,'height':970},has_touch=width==390)
        page.add_init_script(f"localStorage.setItem('qd_device',{json.dumps(token)});localStorage.setItem('qd_role',{json.dumps(role)});")
        page.set_default_timeout(17000)
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.goto(base+'/nova/index.html#/pulse/stock',wait_until='domcontentloaded')
        calls=[]
        held=[]
        def capture(route):
            data=route.fetch()
            report=data.json()['result']
            calls.append(report['selectedCode'])
            if report['selectedCode']==old:
                held.append((route,data))
            else:
                assert report['selectedCode']==code
                assert report['account']['id']=='pool'
                assert report['securitySummary']==dict(code=code,roots=[],counts=None)
                assert report['accountSummary']['unknown']>0
                route.fulfill(response=data)
        page.route(re.compile('/api/risk-workbench[?].*code='),capture)
        if role=='edit':
            select(page,old,width)
            for _ in range(80):
                if held:break
                page.wait_for_timeout(100)
            assert held
        drawer=select(page,code,width)
        risk=drawer.locator('[data-risk-summary]')
        if role=='edit':
            expect(risk).to_contain_text(code+' · 暂无本股专属风险记录')
            held[0][0].fulfill(response=held[0][1])
            expect(risk).to_contain_text('全账户需处理')
            expect(risk).not_to_contain_text(old)
            assert calls==[old,code]
        else:
            expect(risk).to_be_hidden()
        tap(drawer.locator('[data-detail-tab="sources"]'),width)
        action=drawer.get_by_role('button',name='读取推送避险状态',exact=True)
        if not results:
            with page.expect_response(base+path) as cold:
                tap(action,width)
            assert cold.value.json()['status']=='unknown'
            expect(drawer).to_contain_text('快讯覆盖或证据不足')
            refresh=editor.request.post(base+'/api/refresh',headers=headers,data={'module':'news'},timeout=45000)
            assert refresh.json()['ok']
            for _ in range(60):
                if editor.request.get(base+path,headers=headers).json().get('coverage',{}).get('checkedAt'):break
                time.sleep(.35)
        with page.expect_response(base+path) as response:
            tap(action,width)
        news=response.value.json()
        print(role,width,news['status'],len(news['matches']),flush=True)
        assert news['code']==code and news['status']=='blocked' and news['matches'] and not news['canRecommend']
        expect(drawer).to_contain_text('暂停推荐')
        originals={x['eventHash']:x for x in (json.loads(p.read_text()) for p in (root/'data/news-evidence').glob('*.json'))}
        for match in news['matches']:
            src=originals[match['eventHash']]
            assert src['recordedAt']==match['knownAt'] and src['evidence']['publishedAt']==match['publishedAt']
            assert code in src['evidence']['securities'] and match['association']=='direct-security'
            expect(drawer).to_contain_text(match['eventHash'][:12])
        assert role=='edit' or not calls
        results.append(dict(width=width,role=role,scopeRequests=calls,code=code,coverage=news['snapshotCheckedAt'],
                            matches=news['matches'],canRecommend=news['canRecommend']))
        page.close()
    assert not events.read_text()
    return dict(browser=results,archivedQuote=stocks[code],noCrossDayJoin=True,pushCalls=0,coldUnknown=True)


def main():
    data=Path(sys.argv[1])
    os.environ.update(NODE_USE_ENV_PROXY='1',NODE_USE_SYSTEM_CA='1')
    with tempfile.TemporaryDirectory() as tmp,socket.socket() as sock:
        root=Path(tmp)
        stocks={x['code']:x for x in json.loads((data/'fayo-history/2026-12-18.json').read_text())['snapshot']['stocks']
                if x['code'] in ['600418','600276']}
        quotes=root/'retained'
        (quotes/'.kline_cache').mkdir(parents=True)
        for code in stocks:
            shutil.copy(data/'ths1149'/(code+'.json'),quotes/'.kline_cache')
        (quotes/'quotes.json').write_text(json.dumps(list(stocks.values())))
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
        sock.close()
        base=f'http://127.0.0.1:{port}'
        child,password=launch(root,quotes,data/'ob36/observations',data/'fayo-history',port,measure_wash=True)
        try:
            with sync_playwright() as pl:
                browser=pl.chromium.launch(executable_path=shutil.which('chromium'))
                admin=browser.new_page()
                for _ in range(120):
                    try:
                        if admin.request.get(base+'/api/lock/status',timeout=700).ok:break
                    except Exception:time.sleep(.25)
                evidence=check(browser,base,password,root,stocks)
                with open(sys.argv[2],'x') as output:
                    json.dump(evidence,output,ensure_ascii=False,indent=2)
        finally:
            child.terminate()
            child.wait(timeout=20)


if __name__=='__main__':
    main()
