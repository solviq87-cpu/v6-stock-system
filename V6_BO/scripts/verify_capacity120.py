"""C32 in the editor menu with ordinary and paused local worker admission."""
import json,subprocess,sys
from unittest.mock import patch
from playwright.sync_api import expect
from verify_brief58 import local_pair,main

def prepare(launch):
    original=subprocess.Popen
    def start(cmd,*args,**kwargs):
        if cmd==['node','server.js'] and sys.argv[2]=='paused':
            kwargs['env']['V6_PAUSED_OPTIONAL_RESEARCH_WORKERS']='learning-runtime'
        return original(cmd,*args,**kwargs)
    def wrapped(*args,**kwargs):
        with patch.object(subprocess,'Popen',start):return launch(*args,**kwargs)
    return wrapped

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    result=[]
    for width in [390,1440]:
        page=browser.new_page(viewport=dict(width=width,height=960),service_workers='block')
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        calls=[]
        url=base+'/api/research/learning-runtime'
        page.on('request',lambda r:calls.append(r.method) if r.url==url else None)
        page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        if width==390:page.locator('#bottomMore').click()
        target=page.locator(('#sideDrawer' if width==390 else '.desk-groups')+' [data-anchor=card-C32]').first
        group=target.locator('xpath=../..')
        if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
        target.click()
        expect(page.get_by_role('link',name='预检与本地模型摘要')).to_be_visible()
        startup=list(calls)
        assert all(m=='GET' for m in startup)
        calls.clear()
        with page.expect_response(url,timeout=10000) as response:page.locator('[data-card-load=C32]').click()
        receipt=response.value.json()
        paused=sys.argv[2]=='paused'
        assert response.value.status==(503 if paused else 200),receipt
        source=receipt if paused else receipt['result']
        assert source['capacity']['paused']==paused and source['lastSuccessfulCheck'] is None
        if paused:assert receipt['reason']=='paused'
        else:assert source['overall']=='unconfigured'
        card=page.locator('#cardData-C32')
        facts=['研究运行检查已暂停' if paused else '私有研究任务未配置','上次通过预检 · 无记录',
               '研究后台工作进程','生产就绪 · 未验证','推理验证 · 未验证','研究试验 ·','磁盘证券文件']
        if paused:facts.append('预检未完成')
        for fact in facts:expect(card).to_contain_text(fact)
        assert calls==['GET'],calls
        result.append(dict(width=width,startup=startup,card=calls,readOnly=True,status=response.value.status,facts=facts,
                           capacity=source['capacity'],lastSuccessfulCheck=source['lastSuccessfulCheck']))
        page.close()
    assert not events.read_text()
    return result

if __name__=='__main__':
    assert sys.argv[2] in ['normal','paused']
    main(verify,prepare)
