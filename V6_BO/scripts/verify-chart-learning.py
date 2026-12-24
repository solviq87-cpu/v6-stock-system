"""C06 native daily history from retained provider cache and an isolated settlement recovery."""
import hashlib,json,re,shutil,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect
sources={'000586':'tx/000586.json','600036':'c06-54/600036.json'}

def prepare(launch):
    def start(root,*args,**kwargs):
        rows=json.loads((Path(sys.argv[2])/'fayo-history/2026-12-21.json').read_bytes())['snapshot']['stocks']
        (root/'stocks_snapshot.json').write_text(json.dumps(dict(at=max(r['receivedAt'] for r in rows),rows=rows)))
        cache=root/'.kline_cache'
        cache.mkdir()
        for code,path in sources.items():
            shutil.copyfile(Path(sys.argv[2])/path,cache/(code+'.json'))
        return launch(root,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    views=[]
    errors=[]
    expect.set_options(timeout=16000)
    for page,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.on('pageerror',lambda e:errors.append(str(e)))
        for code,path in sources.items():
            raw=(Path(sys.argv[2])/path).read_bytes()
            original=json.loads(raw)
            page.goto(base+'/nova/index.html#/pulse/stock',wait_until='domcontentloaded')
            page.get_by_role('button',name='查找证券',exact=True).click()
            dlg=page.get_by_role('dialog',name='全局搜索')
            with page.expect_response(lambda r:'/api/search?q='+code in r.url) as search:dlg.get_by_role('searchbox').fill(code)
            print(str(search.value.json())[:155],flush=True)
            with page.expect_response(lambda r:'/api/kline?' in r.url and code in r.url and 'n=240' in r.url) as reply:
                dlg.get_by_role('button',name=re.compile(code+'$')).first.click(timeout=7000)
            result=reply.value.json()
            q=result.get('dataQuality',{})
            print(role,code,reply.value.url,result.get('n'),q.get('learningEligible'),result.get('error'),flush=True)
            assert result['code']==code and result['ok'] and q['receivedAt']==original['receivedAt']
            assert result['hasMore'] is False and result['nextEnd'] is None
            assert q['quoteAt'] is None and q['securityIdentity']=='matched'
            assert q['learningEligible'] is (code=='000586')
            assert q.get('rebuiltTail',False) is (code=='600036')
            assert q['amountMethod']==original['amountMethod']
            for row,bar in zip(result['rows'],original['rows'],strict=True):
                assert all(row[k]==bar[k] for k in ['date','open','close','high','low'])
            drawer=page.get_by_role('dialog',name='股票研究面板')
            label=drawer.locator('.fy-chart-provenance')
            expect(label).to_contain_text('日线学习资格 '+('符合数据门槛' if code=='000586' else '不符合'))
            expect(label).to_contain_text('已到当前档案起点')
            expect(label).to_contain_text('收盘价乘股数估算' if code=='000586' else '来源实报')
            expect(drawer.get_by_role('button',name='加载更早的历史')).to_have_count(0)
            assert drawer.evaluate('x=>x.scrollWidth<=x.clientWidth+1')
            views.append(dict(code=code,width=page.viewport_size['width'],role=role,rows=len(result['rows']),
                quality=q,hasMore=result['hasMore'],nextEnd=result['nextEnd'],label=label.inner_text(),
                archiveHash=hashlib.sha256(raw).hexdigest()))
            page.keyboard.press('Escape')
    assert not errors and not events.read_text(),errors
    return dict(views=views,notifications=0,physicalDevice=False)
if __name__=='__main__':main(verify,prepare)
