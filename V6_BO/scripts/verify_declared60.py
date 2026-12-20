"""Check empty and nonempty declared holdings in the three editor card contexts."""
import json
from pathlib import Path
import runpy
import shutil
import socket
import sys
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright
from verify_wash55 import local_pair


def check(browser,base,password,root):
    editor,_,token,viewer,origin,headers=local_pair(browser,base,password)
    selection=next(x for x in json.loads(Path(sys.argv[1]).read_text()) if x['code']=='600519')
    assert selection['tradeDate']=='2026-12-18' and selection['priceBasis']=='unadjusted'
    code=selection['code']
    events=root/'wash-events'
    events.write_text('')
    result=dict(scope='temporary editor manual declaration, never a broker position or a trade',
                code=code,source=selection['quoteSource'],quoteAt=selection['quoteAt'],
                day=selection['tradeDate'],cost=selection['price'],declaredShares=100,widths={})
    def read(page):
        return page.evaluate("""async code=>{
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          let book;
          const api=async url=>{
           const r=await fetch(url,{headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')}});
           const data=await r.json();
           if(url.startsWith('/api/holdings'))book=data;
           return data;
          };
          const audit=await readCardEvidence({api,code,role:'edit',signal:new AbortController().signal,onlyPaths:['/api/holdings']});
          return {book,cards:audit.cards.map(c=>({id:c.cardId,facts:c.facts,
                    reason:c.routes.find(x=>x.path==='/api/holdings').reason,
                    fields:c.fields.filter(x=>x.route==='/api/holdings').map(x=>[x.field,x.state])}))};
        }""",code)
    for width in [1440,390]:
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=960),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.goto(base+'/nova/index.html#/assets/holdings',wait_until='domcontentloaded')
        panel=page.locator('.fy-signal-declared-book').first
        if width==1440:
            expect(panel).to_contain_text('暂无手工申报持仓')
            before=read(page)
            assert before['book']['items']==[] and before['book']['valuationStatus']=='empty'
            assert all('暂无手工申报持仓' in r['facts'] for r in before['cards'])
            page.get_by_role('button',name='记录持仓',exact=True).first.click()
            form=page.locator('form').filter(has_text='记录一笔持仓')
            for name,value in [('code',code),('name',selection['name']),('cost',selection['price']),('shares',100)]:
                form.locator('[name='+name+']').fill(str(value))
            for name in ['locked','mute']:
                form.locator('[name='+name+']').check()
            with page.expect_response(lambda r:r.url==base+'/api/holdings' and r.request.method=='POST') as response:
                form.get_by_role('button',name='加入资产簿').click()
            assert response.value.json()['ok']
            page.reload(wait_until='domcontentloaded')
        expect(panel).to_contain_text(code,timeout=25000)
        expect(panel).to_contain_text('恢复提醒')
        page.goto(base+'/nova/index.html#/settings/preferences')
        scope=page.locator('[data-declared-notices]')
        expect(scope.locator('summary')).to_contain_text('手工申报持仓提醒 · 1 只，暂停 1 只',timeout=18000)
        scope.locator('summary').click()
        expect(scope).to_contain_text(code+' · 已暂停提醒')
        scope.get_by_role('button',name='管理持仓提醒').click()
        expect(panel).to_contain_text(code)
        page.goto(base+'/nova/index.html#/assets/risk')
        risk=page.locator('#fy-manual-risk-original')
        risk.locator('summary').first.click()
        risk.locator('[data-other-declarations] > summary').click()
        expect(risk.locator('[data-holding-code="'+code+'"]')).to_be_visible()
        expect(risk).to_contain_text(code,timeout=18000)
        expect(risk).to_contain_text('恢复提醒')
        data=read(page)
        book=data['book']
        assert book['brokerVerified'] is False and book['canTrade'] is False
        assert len(book['items'])==book['summary']['count']==1
        item=book['items'][0]
        assert item['shares']==100 and item['cost']==selection['price'] and item['code']==code
        assert item['locked'] and item['muted']
        assert {c['id'] for c in data['cards']}=={'C07','C08','C09'}
        print(width,book['valuationStatus'],data['cards'],flush=True)
        for card in data['cards']:
            assert dict(card['fields'])['items[]']=='ok' and card['reason'].startswith('已读取')
            assert any(code in f and '未经券商确认' in f for f in card['facts'])
        result['widths'][width]=dict(checkedPages=['settings/preferences','assets/holdings','assets/risk'],cards=data['cards'],valuation=book['valuationStatus'],muted=True,positionLocked=True)
        page.close()
    for auth in (origin,dict(origin,Authorization='Bearer '+viewer)):
        reply=editor.request.get(base+'/api/holdings',headers=auth).json()
        assert not reply.get('ok') and 'items' not in reply
    assert not events.read_text()
    result.update(pushCalls=0,anonymousAndViewerDenied=True)
    return result
def main():
    HERE=Path(__file__).resolve().parent
    launch = runpy.run_path(str(HERE / 'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as temp:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        process, password = launch(Path(temp), None, None, None, port, measure_wash=True)
        try:
            for _ in range(100):
                assert process.poll() is None
                try:
                    with urlopen(base + '/api/lock/status', timeout=1):
                        break
                except OSError:
                    time.sleep(.25)
            else:
                raise TimeoutError('Temporary server did not start')
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
                result = check(browser, base, password, Path(temp))
                browser.close()
            with Path(sys.argv[2]).open('x') as output:
                json.dump(result, output, ensure_ascii=False, indent=2)
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == '__main__':
    main()
