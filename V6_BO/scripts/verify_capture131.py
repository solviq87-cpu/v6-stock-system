"""FN078. Real public Tencent capture from C26 in a private disposable installation."""
from verify_brief58 import local_pair,main
from playwright.sync_api import expect
import json

def verify(browser,base,password,root,*,pair=None):
    page,viewer,token,visitor,origin,headers=pair or local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/observe-stock'
    posts=[]
    errors=[]
    for p,role,key in [(viewer,'view',visitor),(page,'edit',token)]:
        p.on('request',lambda r:posts.append(r.post_data_json) if r.url==url else None)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        if role=='view':
            p.locator('#bottomMore').click()
            target=p.locator('#sideDrawer [data-anchor=card-C26]').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
            target.click()
        else:p.locator('#deskDash button[data-anchor=card-C20]').first.click()
        box=p.locator('#cardData-C26')
        print('C26',role,flush=True)
        p.locator('[data-card-load=C26]').click()
        if role=='view':
            expect(box).to_contain_text('仅限编辑身份')
            assert not box.locator('input').count()
    bench=box.locator('.fy-signal-research-bench').first
    expect(bench).to_be_visible(timeout=30000)
    code=bench.get_by_label('证券代码')
    code.fill('600519')
    print('selecting source',flush=True)
    provider=bench.locator('select').first
    provider.select_option('tencent')
    capture=bench.get_by_role('button',name='采集并研究')
    page.once('dialog',lambda d:d.dismiss())
    capture.click()
    expect(bench).to_contain_text('已取消')
    assert not posts and not errors,errors
    page.once('dialog',lambda d:d.accept())
    print('capturing',flush=True)
    with page.expect_response(url,timeout=70000) as reply:
        capture.click()
    body=reply.value.json()
    print(reply.value.status,body.get('error'),posts,flush=True)
    data=body['result']
    print(data['status'],data.get('history',{}).get('errors'),data.get('workspace',{}).get('status'),flush=True)
    stock=data['stock']
    assert stock and stock['symbol']=='600519' and stock['provider']=='tencent' and stock['priceBasis']=='unadjusted'
    assert not data['canTrade'] and not data['canNotify'] and not data['verifiedLive']
    receipt=data['observation']
    expect(bench).to_contain_text('采集后已核对原档',timeout=30000)
    expect(bench).to_contain_text(receipt['observationHash'])
    expect(bench).to_contain_text(data['history']['rawHash'])
    archive=bench.get_by_role('button',name='核对原始历史')
    with page.expect_response(lambda r:'/api/research/stock-observations?' in r.url and 'provider=tencent' in r.url) as original:
        archive.click()
    stored=original.value.json()['result']
    assert stored['observation']['observationHash']==receipt['observationHash']
    assert stored['stock']['bars']==stock['bars'] and stored['history']['archiveReadOnly']
    expect(bench).to_contain_text('只读观察档案')
    provider.select_option('eastmoney')
    expect(bench).not_to_contain_text(receipt['observationHash'])
    assert len(posts)==1 and not events.read_text() and not errors,errors
    return dict(input=posts[0],priceBasis=stock['priceBasis'],bars=len(stock['bars']),day=stock['bars'][-1]['date'],
        close=stock['bars'][-1]['close'],provider=stock['provider'],rawHash=data['history']['rawHash'],
        hash=receipt['observationHash'],revision=receipt['revision'],workspace=data.get('workspace',{}).get('status'),
        readback=True,viewerBlocked=True,cancelledWrites=0,providerSwitchCleared=True,pushCalls=0)
if __name__=='__main__':
    main(verify)
