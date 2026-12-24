"""FN106/109. Verify that actual adjusted charts cannot be used as execution prices."""
import os,json,shutil
from pathlib import Path
from verify_brief58 import main,local_pair
from playwright.sync_api import expect

codes=['002045','600519']
def seed(launch):
    def start(directory,*args,**kwargs):
        cache=directory/'.kline_cache'
        cache.mkdir()
        for code in codes:
            path=Path(os.environ['FAYO_DATA_ROOT'])/'scan1149'/(code+'.json')
            record=json.loads(path.read_text())
            assert record['adjust']=='qfq' and record['src']=='tx'
            shutil.copy2(path,cache)
        return launch(directory,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/'
    for code in codes:
        line=editor.request.get(base+'/api/kline',headers=headers,params=dict(code=code,n=60)).json()
        assert line['ok'] and line['dataQuality']['receivedAt']==json.loads((root/'.kline_cache'/(code+'.json')).read_text())['receivedAt']
    saved=editor.request.post(url+'disk-save',headers=headers,data=dict(codes=codes)).json()
    print(str(saved)[:380])
    assert len(saved['saved'])==2
    result=[]
    for width in (390,1440):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.on('requestfailed',lambda r:print('failed',r.url,r.failure) if '/api/research/' in r.url else None)
        page.on('pageerror',lambda e:print('pageerror',str(e)))
        page.goto(base+'/nova/index.html#/lab/backtest',wait_until='domcontentloaded')
        panel=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='服务端历史库',exact=True))
        expect(panel.get_by_role('heading',name='研究容量',exact=True)).to_be_visible()
        panel.get_by_placeholder('600519,000001',exact=True).fill(','.join(codes))
        def activate(name):
            btn=panel.get_by_role('button',name=name,exact=True)
            if width==390:btn.tap()
            else:btn.press('Enter')
        for kind,label in [('cache','内存'),('disk','磁盘')]:
            for attempt in range(2):
                with page.expect_request(lambda r:r.url==url+kind+'-scan') as scan:
                    activate(label+'形态扫描')
                response=scan.value.response()
                if response:break
                expect(panel.locator('output')).to_contain_text('证据或权威状态已变化')
                print('invalidated',width,kind,flush=True)
                # The admitted job may still be completing after the page stopped waiting.
                page.wait_for_timeout(1200)
            data=response.json()
            print(width,kind,data.get('ok'),data.get('error'))
            assert data['ok'] and data['accepted']==2
            output=panel.locator('.fy-signal-research-output')
            expect(output).to_contain_text(codes[0])
            with page.expect_response(lambda r:r.url==url+kind+'-ledger') as reply:
                activate(label+'账本实验')
            denial=reply.value.json()
            print(str(denial)[:370])
            assert not denial['ok'] and not denial.get('result') and [x['code'] for x in denial['skipped']]==codes
            expect(output).to_be_empty()
            expect(panel.locator('output')).to_contain_text(codes[0],timeout=8000)
            result.append(dict(width=width,kind=kind,invalidated=attempt,inputs=data['cacheEvidence'],denied=denial['skipped'],cleared=True))
        page.close()
    assert not events.read_text()
    assert all(not row["invalidated"] for row in result), "initial state cancelled a submitted query"
    return dict(pages=result,notifications=0)
if __name__=='__main__':main(verify,seed)
