"""FN087. Exercise historical evidence on two screens in an isolated local account."""
import json
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(editor,base,token)['closeScan']
    auth=dict(origin,Authorization='Bearer '+token)
    api=base+'/api/research/'
    endpoint=api+'linked-intelligence'
    archive=api+'stock-memory?symbol='
    data=editor.request.get(api+'stock-observations?view=bars&provider=tencent&symbol=002077',headers=auth).json()['result']
    stock=data['stock']
    dates=[b['date'] for b in stock['bars']]
    payload=dict(schemaVersion=1,asOf=data['asOf'],tradeDates=dates,stocks=[stock])
    assert len(dates)==120 and dates[-1]==scan['day']
    denied=viewer.request.post(endpoint,headers=dict(origin,Authorization='Bearer '+visitor),data=payload)
    assert denied.json()['locked'] and denied.json()['readOnly'] and not denied.json()['ok'] and 'result' not in denied.json()
    assert editor.request.post(endpoint+'?symbol=600519',headers=auth,data=payload).status==400
    wrong=editor.request.post(endpoint,headers=auth,data=dict(payload,persist=True,selectedDay=dates[-2]))
    assert wrong.status==422 and '所选交易日' in wrong.json()['error'],wrong.text()[:150]
    assert editor.request.get(archive+'002077',headers=auth).json()['result']['totalRevisions']==0
    paths=[]
    errors=[]
    expect.set_options(timeout=14000)
    mobile=browser.new_page(viewport={'width':390,'height':900},is_mobile=True,has_touch=True,service_workers='block')
    for page in (editor,mobile):
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html?sym=002077#/lab/memory')
        screen=page.locator('[data-research-workspace="memory"]')
        def panel(name):
            return screen.locator('section').filter(has=page.get_by_role('heading',name=name,exact=True)).last
        group=panel('个股研究记忆')
        code=group.get_by_label('证券代码',exact=True)
        code.fill('002077')
        group.locator('input[type=date]').fill(dates[-1])
        link=panel('市场、板块与个股联动')
        link.get_by_text('补充自己的历史资料（可选）',exact=True).click()
        link.get_by_text('或粘贴完整证据',exact=True).click()
        link.locator('textarea').fill(json.dumps(payload))
        link.get_by_label('保存本次研究版本',exact=True).check()
        submit=link.get_by_role('button',name='分析联动证据',exact=True)
        with page.expect_response(lambda r:r.url.startswith(endpoint) and r.request.post_data_json.get('persist')) as response:
            submit.click()
        assert response.value.request.post_data_json['selectedDay']==dates[-1]
        row=response.value.json()['result']['stocks'][0]
        m=row['memory']
        assert m['revision']==1 and m['reused']==bool(paths)
        expect(link).to_contain_text(('复用' if paths else '')+'已保存版本 1')
        expect(link).to_contain_text('002077 · 逐项联动依据')
        for value in (stock['source'],stock['priceBasis'],dates[-1]):
            expect(link).to_contain_text(value)
        def read(symbol):
            with page.expect_response(lambda r:r.url.startswith(archive+symbol)) as res:
                group.get_by_role('button',name='读取已归档记忆',exact=True).click()
            return res.value.json()['result']
        saved=read('002077')
        assert saved['totalRevisions']==1 and saved['revisions'][0]['eventHash']==m['eventHash']
        if page==mobile:
            page.route('**/api/research/linked-intelligence*',lambda route:route.fulfill(
                status=422,json=dict(ok=False,code='LINKED_TIMEOUT',error='联动研究超过时限')),times=1)
            submit.click()
            expect(link).to_contain_text('保存状态未知')
            expect(link).not_to_contain_text('已保存版本 1')
        code.fill('600519')
        expect(link).not_to_contain_text('002077 · 逐项联动依据')
        assert read('600519')['totalRevisions']==0
        paths.append(dict(width=page.viewport_size['width'],receipt=m,otherRevisions=0))
    assert not errors and not events.read_text()
    assert paths[0]['receipt']['eventHash']==paths[1]['receipt']['eventHash']
    return dict(snapshotId=scan['snapshotId'],paths=paths,forecast=row['forecast'],conditions=row['conditions'],
                viewerLocked=True,ambiguous=400,wrongDay=422,timeoutInjected=True,notifications=0)

if __name__=='__main__':main(verify,prepare)
