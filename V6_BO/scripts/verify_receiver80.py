"""UI09. Native radar archive and preference write/readback on an empty temporary installation.
Browser controls corrupt only copies of authentic responses. All reminder channels remain off."""
import json
from playwright.sync_api import expect
from verify_brief58 import local_pair,main

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    day='2026-12-18'
    endpoint=base+'/api/opportunity-radar/receiver'
    archive=endpoint+'?day='+day
    rows=[]
    expect.set_options(timeout=12000)
    for page,role,key,other,level in [(editor,'edit',token,visitor,'2'),(viewer,'view',visitor,token,'1')]:
        errors=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
        panel=page.locator('[data-opportunity-radar]').first
        date=panel.get_by_label('雷达历史日期')
        query=panel.get_by_role('button',name='查询历史机会')
        today=panel.get_by_role('button',name='返回当日机会')
        minimum=panel.get_by_label('机会提醒级别',exact=True)
        save=panel.get_by_role('button',name='保存机会提醒')
        reread=panel.get_by_role('button',name='重新读取提醒设置')
        def read(credential):
            return page.request.get(archive,headers=dict(origin,Authorization='Bearer '+credential)).json()['result']['receiver']
        before=read(key)
        counterpart=read(other)
        assert before['preferences']==dict(popup=False,sound=False,desktop=False,minimumPriority=3)
        date.fill(day)
        with page.expect_response(archive) as got:query.click()
        current=got.value.json()['result']
        assert current['day']==day and current['status']=='not-yet-observed' and current['items']==[]
        expect(panel).to_contain_text(day+' · 历史查档')
        panel.get_by_text('提醒方式',exact=True).first.click()
        minimum.select_option(level)
        page.route(archive,lambda r:r.abort('connectionreset'),times=1)
        reread.click()
        expect(panel).to_contain_text('查询失败')
        expect(minimum).to_have_value(level)
        assert read(key)==before
        def corrupt(route):
            response=route.fetch()
            data=response.json()
            data['result']['receiver']['preferences']['sound']='false'
            route.fulfill(response=response,json=data)
        page.route(archive,corrupt,times=1)
        save.click()
        expect(panel).to_contain_text('保存回执与提交内容不一致')
        saved=read(key)
        assert saved['revision']==before['revision']+1 and saved['preferences']==dict(before['preferences'],minimumPriority=int(level))
        with page.expect_response(archive) as conflict:save.click()
        assert conflict.value.status==409
        expect(panel).to_contain_text('接收状态已变化')
        expect(minimum).to_have_value(level)
        assert read(key)==saved
        reread.click()
        expect(panel).to_contain_text('已重新读取提醒设置')
        expect(minimum).to_have_value(level)
        # Hold the original history request and return to today's scope first.
        delayed=[]
        page.route(archive,lambda r:delayed.append(r),times=1)
        with page.expect_request(archive):query.click()
        expect(panel).to_contain_text('正在读取 '+day)
        today.click()
        expect(date).to_have_value('')
        with page.expect_response(archive):delayed[0].continue_()
        expect(panel).not_to_contain_text('历史查档，不作实时判断')
        date.fill(day)
        query.click()
        expect(panel).to_contain_text(day+' · 历史查档')
        minimum.select_option('3')
        save.click()
        expect(panel).to_contain_text('已保存并读取权威接收状态')
        restored=read(key)
        assert restored==dict(before,revision=before['revision']+2)
        assert read(other)==dict(counterpart,revision=restored['revision'])
        today.click()
        expect(date).to_have_value('')
        page.reload(wait_until='domcontentloaded')
        panel.get_by_text('提醒方式',exact=True).first.click()
        expect(minimum).to_have_value('3')
        assert not errors,errors
        rows.append(dict(role=role,width=page.viewport_size['width'],archiveStatus=current['status'],draft=level,
                         disconnectedDraftKept=True,malformedAckRejected=True,staleStatus=conflict.value.status,
                         lateArchiveIgnored=True,peerUnchanged=True,revisions=[x['revision'] for x in [before,saved,restored]],
                         restored=restored['preferences']))
    assert not events.read_text()
    return dict(day=day,rows=rows,live=False,pushCalls=0)

if __name__=='__main__':main(verify)
