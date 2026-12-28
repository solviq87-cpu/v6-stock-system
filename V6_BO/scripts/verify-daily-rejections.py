"""C06 negative controls only. No injected value is a market observation."""
from pathlib import Path
import json,re,runpy
from verify_brief58 import main,local_pair,expect
prepare=runpy.run_path(str(Path(__file__).with_name('verify-daily-cursor.py')))['prepare']


def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    checks=[]
    for page,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/pulse/stock',wait_until='domcontentloaded')
        def fault(route):
            response=route.fetch()
            body=response.json()
            assert body['code']=='600276' and body['dataQuality']['amountMethod']=='reported'
            body['rows'][-1]['volume']=None
            body['rows'][-2]['volumeUnit']='shares'
            body['rows'][-2]['amountMethod']='close-times-volume-estimate'
            body['rows'][-1]['amount']=None
            route.fulfill(response=response,json=body)
        page.route('**/api/kline?code=600276&n=240*',fault,times=1)
        page.get_by_role('button',name='查找证券',exact=True).click()
        dlg=page.get_by_role('dialog',name='全局搜索')
        dlg.get_by_role('searchbox').fill('600276')
        dlg.get_by_role('button',name=re.compile('600276$')).first.click()
        drawer=page.get_by_role('dialog',name='股票研究面板')
        plot=drawer.locator('[data-chart-period="day"] .fy-candle-inspector')
        expect(drawer.locator('.fy-chart-provenance')).to_contain_text('成交额口径待核验',timeout=15000)
        for offset,label in [(0,'未知'),(1,'单位或数量冲突')]:
            if offset:plot.get_by_role('button',name='上一根K线').click()
            expect(plot.locator('[data-candle-field=shares] strong')).to_have_text(label)
            expect(plot.locator('[data-candle-receipt]')).to_contain_text('成交额未知')
            checks.append(dict(role=role,width=page.viewport_size['width'],volume=label,amount='未知',
                               date=plot.locator('.fy-candle-date').inner_text()))
    assert not events.read_text()
    return dict(negativeControlsOnly=True,checks=checks,notifications=0)


if __name__=='__main__':main(verify,prepare)
