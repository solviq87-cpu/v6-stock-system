"""RT016 and FD159–166. Local authorized edit and view devices. No receiver or push change."""
import json,hashlib,os,re
from pathlib import Path
from datetime import datetime,timedelta,timezone
from verify_brief58 import main,local_pair,expect
raw=(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history/2026-12-21.json').read_bytes()
stocks=json.loads(raw)['snapshot']['stocks']


def prepare(launch):
    def start(root,*args,**kwargs):
        (root/'stocks_snapshot.json').write_text(json.dumps(dict(at=max(r['receivedAt'] for r in stocks),rows=stocks)))
        return launch(root,*args,**kwargs)
    return start


def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    file=root/'data/fast-stock-watch.json'
    endpoint=base+'/api/fast-stock-moves/watch'
    assert not file.exists()
    def read():
        result=edit.request.get(endpoint,headers=headers)
        assert result.status==200 and result.headers['cache-control']=='no-store'
        data=result.json()
        assert data['ok'] and data['limit']==20
        assert data['items']==(json.loads(file.read_bytes())['items'] if file.exists() else [])
        return data['items']
    def post(data):
        return edit.request.post(endpoint,headers=headers,data=data).json()
    names={r['code']:r['name'] for r in stocks if r.get('name') and re.fullmatch('(?:00|30|60|68)[0-9]{4}',r['code'])}
    code='600276'
    others=[k for k in names if k!=code][:20]
    errors=[]
    checks=[]
    for p,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        p.set_default_timeout(12000)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
    def page_start(p,entry):
        p.goto(base+entry,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=18000)
    def open_push(p):
        if p.viewport_size['width']==390:
            p.locator('#menuBtn').tap()
            menu=p.locator('#sideDrawer .dgroup').filter(has=p.locator('[data-go=push]'))
            menu.locator('.dgroup-head').tap()
            menu.locator('[data-go=push]').first.tap()
        else:p.get_by_role('button',name='推送记录与偏好',exact=True).first.click()
        expect(p.locator('#selfSubCard')).to_be_visible()
        return p.locator('#selfSubList')
    page_start(edit,'/')
    assert not read()
    watch=open_push(edit)
    expect(watch).to_contain_text('0 / 20')
    edit.locator('#selfSubPreviewBox a').click()
    panel=edit.locator('[data-opportunity-radar]').first
    panel.get_by_text('自定义价格观察',exact=True).click()
    expect(panel).to_contain_text('0 / 20')
    expires=(datetime.now(timezone(timedelta(hours=8)))+timedelta(days=1)).replace(second=0,microsecond=0)
    for name,value in [('条件股票代码',code),('观察价格','45.17'),('接近差值','0'),('观察截止时间',expires.strftime('%Y-%m-%dT%H:%M'))]:
        panel.get_by_label(name,exact=True).fill(value)
    panel.get_by_label('价格方向',exact=True).select_option('below')
    save=panel.get_by_role('button',name='保存观察条件')
    with edit.expect_response(lambda r:r.url==endpoint and r.request.method=='POST') as put:
        save.click()
    expect(panel).to_contain_text('已保存并读回价格条件')
    saved=read()
    expected=dict(code=code,name=names[code],condition=dict(price=45.17,direction='below',approachDistance=0,expiresAt=int(expires.timestamp()*1000)))
    assert saved==[expected]==put.value.json()['items'] and put.value.json()['limit']==20
    print('saved',saved,flush=True)
    for other in others[:19]:
        result=post(dict(code=other,enabled=True))
        assert result['ok'] and result['items'][-1]==dict(code=other,name=names[other])
    full=read()
    assert len(full)==20
    before=file.read_bytes()
    invalid=post(dict(code=code,enabled=True,condition=dict(expected['condition'],approachDistance=45.17)))
    assert invalid['ok'] is False and file.read_bytes()==before
    panel.get_by_label('条件股票代码',exact=True).fill(others[-1])
    save.click()
    expect(panel).to_contain_text('自选监控最多 20 只')
    assert file.read_bytes()==before and read()==full
    panel.get_by_role('button',name='重新读取条件').click()
    expect(panel).to_contain_text('20 / 20')
    expect(panel).to_contain_text('不高于 45.17 元 · 接近差值 0 元')
    for device,auth in [('anonymous',origin),('view',dict(origin,Authorization='Bearer '+visitor))]:
        for method in ('GET','POST'):
            options={} if method=='GET' else dict(data=dict(code=code,enabled=False))
            res=view.request.fetch(endpoint,method=method,headers=auth,**options)
            body=res.json()
            print(device,method,res.status,list(body),flush=True)
            assert body.get('locked') or body.get('readOnly') or body.get('needPassword')
            assert not body.get('ok') and 'items' not in body and file.read_bytes()==before
            if device=='view':assert res.status==403 and body['readOnly']
            checks.append([device,method,res.status,sorted(body)])
    page_start(view,'/m')
    expect(view.locator('#selfSubCard')).not_to_be_visible()
    assert names[code] not in view.locator('#selfSubList').inner_text()
    for p,entry in [(edit,'/'),(browser.new_page(viewport=dict(width=390,height=920),is_mobile=True,has_touch=True,service_workers='block'),'/m')]:
        if p!=edit:
            p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page_start(p,entry)
        watch=open_push(p)
        expect(watch).to_contain_text('20 / 20')
        expect(watch).to_contain_text('不高于 45.17 元 · 接近差值 0 元')
        expect(watch).to_contain_text(expires.strftime('%Y-%m-%d %H:%M:%S 北京时间'))
        for row in full:expect(watch).to_contain_text(row['name']+' '+row['code'])
        p.locator('#selfSubStock').select_option(label=names[code]+' '+code)
        with p.expect_response(lambda r:r.url==endpoint and r.request.method=='GET') as reread:
            with p.expect_response(lambda r:r.url==endpoint and r.request.method=='POST') as posted:
                p.locator('#selfSubForm button[type=submit]').click()
        assert posted.value.json()==reread.value.json()==dict(ok=True,items=full,limit=20)
        expect(watch).to_contain_text('20 / 20')
        assert read()==full
        expect(watch).to_contain_text('仅自选，未设价格条件')
        assert p.locator('#selfSubCond').input_value()=='watch'
        assert p.locator('#selfSubPreview').is_disabled()
        checks.append([entry,'editor',len(full)])
    # Mobile C38 reads the same condition and all 20 unmodified names.
    p.locator('#selfSubPreviewBox a').tap()
    mobile=p.locator('[data-opportunity-radar]').first
    mobile.get_by_text('自定义价格观察',exact=True).tap()
    expect(mobile).to_contain_text('20 / 20')
    expect(mobile).to_contain_text(expires.strftime('%Y/%-m/%-d %H:%M:%S'))
    for row in full:expect(mobile).to_contain_text(row['code']+' '+row['name'])
    expect(mobile).to_contain_text('不高于 45.17 元 · 接近差值 0 元')
    expect(mobile).to_contain_text('仅自选，未设价格条件')
    def mismatch(route):
        response=route.fetch()
        if route.request.method=='POST':return route.fulfill(response=response)
        data=response.json()
        data['items'][0]['name']='wrong-name'
        route.fulfill(response=response,json=data)
    watch=edit.locator('#selfSubList')
    edit.route(endpoint,mismatch)
    item=watch.locator('.list-item').filter(has_text=others[0])
    item.get_by_role('button',name='删除').click()
    expect(watch).to_contain_text('自选监控待核')
    expect(watch).not_to_contain_text(code)
    edit.unroute(endpoint,mismatch)
    remaining=read()
    assert remaining==[x for x in full if x['code']!=others[0]]
    edit.get_by_role('button',name='重新读取自选',exact=True).click()
    expect(watch).to_contain_text('19 / 20')
    expect(watch).not_to_contain_text(others[0])
    expect(watch).to_contain_text(names[code])
    edit.locator('#selfSubStock').select_option(label=names[others[0]]+' '+others[0])
    edit.locator('#selfSubForm button[type=submit]').click()
    expect(watch).to_contain_text('20 / 20')
    assert read()==remaining+[dict(code=others[0],name=names[others[0]])]
    mobile.get_by_role('button',name='重新读取条件').tap()
    expect(mobile).to_contain_text(others[0]+' '+names[others[0]])
    mobile.get_by_role('button',name='移除条件').tap()
    expect(mobile).to_contain_text('已移除条件，保留自选')
    removed=next(row for row in read() if row['code']==code)
    assert removed==dict(code=code,name=names[code])
    edit.get_by_role('button',name='重新读取自选',exact=True).click()
    expect(watch).not_to_contain_text('不高于')
    expect(watch).to_contain_text('20 / 20')
    assert not errors and not events.read_text(),errors
    return dict(inputHash=hashlib.sha256(raw).hexdigest(),saved=saved,checks=checks,limit=20,full=full,notifications=0,
                roles=['desktop-edit','mobile-edit','mobile-view'],capacityRejected=True,
                invalidConditionUnchanged=True,readbackMismatchCleared=True,manualRecovery=[19,20],
                removedConditionOnly=removed,cards=['C07','C38'],scope='isolated watch configuration, no send')
if __name__=='__main__':main(verify,prepare)
