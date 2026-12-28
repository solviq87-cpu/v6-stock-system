"""UI09. Default scope readback and in-flight save navigation on local editor."""
from verify_brief58 import main,local_pair
from playwright.sync_api import expect
import json

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/opportunity-radar/receiver'
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
    panel=page.locator('[data-opportunity-radar]').first
    panel.get_by_text('提醒方式',exact=True).first.click()
    level=panel.get_by_label('机会提醒级别')
    save=panel.get_by_role('button',name='保存机会提醒')
    reload=panel.get_by_role('button',name='重新读取提醒设置')
    expect(level).to_have_value('3')
    level.select_option('2')
    with page.expect_response(lambda r:r.url==url and r.request.method=='POST') as res:
        save.click()
    data=res.value.json()['result']['receiver']
    assert data['revision']==1 and data['preferences']==dict(popup=False,sound=False,desktop=False,minimumPriority=2)
    expect(panel).to_contain_text('已保存并读取权威接收状态',timeout=12000)
    level.select_option('1')
    reload.click()
    expect(panel).to_contain_text('已重新读取提醒设置',timeout=12000)
    expect(level).to_have_value('2')
    level.select_option('3')
    delayed=[]
    def delay(route):
        delayed.append((route,route.fetch()))
    page.route(url,delay,times=1)
    with page.expect_request(url):save.click()
    expect(level).to_be_disabled()
    date=panel.get_by_label('雷达历史日期')
    date.fill('2026-12-18')
    panel.get_by_role('button',name='查询历史机会').click()
    expect(panel).to_contain_text('历史查档，不作实时判断')
    with page.expect_response(url):delayed[0][0].fulfill(response=delayed[0][1])
    expect(level).to_be_enabled()
    expect(panel).not_to_contain_text('已保存并读取权威接收状态')
    expect(date).to_have_value('2026-12-18')
    saved=page.request.get(url,headers=headers).json()['result']['receiver']
    assert saved['revision']==2 and saved['preferences']==dict(data['preferences'],minimumPriority=3)
    assert not events.read_text()
    return dict(reload='2',movedWhileSaving=True,staleSuccessHidden=True,restored=saved)
if __name__=='__main__':main(verify)
