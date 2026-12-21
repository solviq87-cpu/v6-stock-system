"""Read the retained limit map from both paths using the original public files."""
from verify_brief58 import local_pair,main,expect
from pathlib import Path
import sys,shutil,json,time

def prepare(original):
    def launch(root,*args,**kwargs):
        for name in ('stocks_snapshot','ztPool_snapshot'):
            shutil.copyfile(Path(sys.argv[2])/(name+'.json'),root/(name+'.json'))
        return original(root,*args,**kwargs)
    return launch

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    batch=json.loads((Path(sys.argv[2])/'ztPool_snapshot.json').read_text())
    rows={r['code']:r for r in batch['pool']}
    result=[]
    for page,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.set_default_timeout(20000)
        page.goto(base+'/nova/index.html#/opportunities/all',wait_until='domcontentloaded')
        directory=page.locator('.fy-signal-directory').first
        if not directory.evaluate('el=>el.open'):directory.locator('summary').first.click()
        directory.get_by_role('searchbox').fill('涨停图谱')
        directory.get_by_role('button',name='涨停图谱').click()
        data=page.request.get(base+'/api/state',headers=dict(origin,Authorization='Bearer '+token)).json()
        proof=data.get('limitMapReceipt')
        print(role,proof,len(data.get('ztPool',[])))
        assert proof and proof['reported']==len(rows) and not proof['sourceDayProbed']
        for route in ('directory','aggregate'):
            if route=='aggregate':
                page.go_back()
                tools=page.get_by_text('更多筛选与工具',exact=True).first
                expect(tools).to_be_visible()
                if not tools.evaluate('el=>el.closest("details")?.open'):tools.click()
                page.locator('select[aria-label="选择股票池"]').select_option('limits')
            page.wait_for_url('**#/opportunities/limits')
            summary=page.locator('[data-limit-map]')
            expect(summary).to_contain_text('来源待复核',timeout=10000)
            cards=page.locator('[data-limit-map-code]')
            expect(cards).to_have_count(len(rows))
            text=cards.evaluate_all('els=>Object.fromEntries(els.map(el=>[el.dataset.limitMapCode,el.closest(".fy-stock-card").innerText]))')
            assert text.keys()==rows.keys()
            for code,r in rows.items():
                seal=r['firstSeal']
                assert r['receivedAt']==proof['receivedAt'] and ':'.join((seal[:2],seal[2:4],seal[4:])) in text[code]
                assert '不能证明当前仍封板' in text[code] and '收盘记录' not in text[code] and '东方财富涨停池' in text[code]
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            result.append(dict(role=role,route=route,width=page.viewport_size['width'],at=int(time.time()*1000),
                proof=proof,summary=summary.inner_text(),text=text))
    assert not events.read_text()
    return dict(paths=result,writtenAt=batch['at'],rows=[{k:r[k] for k in ('code','receivedAt','sourceTradeDate','firstSeal')} for r in rows.values()])
if __name__=='__main__':main(verify,prepare)
