"""C08/C09. Only an isolated declared book, with no delivery channel or broker."""
import json,os
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    p,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    quote=next(r for r in json.loads((Path(os.environ['FAYO_DATA_ROOT'])/'fayo-quotes/quotes.json').read_text()) if r['code']=='600519')
    code=quote['code']
    assert quote['tradeDate']=='2026-12-18' and quote['priceBasis']=='unadjusted'
    url=base+'/api/holdings'
    auth=dict(origin,Authorization='Bearer '+token)
    watch=dict(origin,Authorization='Bearer '+visitor)
    def book():
        data=p.request.get(url+'?view=declared',headers=auth).json()
        assert data['ok'] and len(data['declarationRevision'])==64
        return data
    def paper():
        books=p.request.get(base+'/api/paper',headers=auth).json()['paper']
        assert all(not x['positions'] and not x['tradesTotal'] for x in books.values())
        return {k:(x['cash'],x['initial'],x['realized']) for k,x in books.items()}
    first=book()
    assert not first['items']
    balance=paper()
    guard={'action':'capital','capital':320000,'expectedDeclaration':first['declarationRevision']}
    assert not viewer.request.post(url,data=guard,headers=watch).json()['ok']
    assert not viewer.request.get(url+'?view=declared',headers=watch).json()['ok']
    def post(page,click,act):
        with page.expect_response(lambda r:r.url==url and r.request.method=='POST') as rr:
            click()
        data=rr.value.json()
        sent=rr.value.request.post_data_json
        assert sent['action']==act and (act=='check' or len(sent['expectedDeclaration'])==64)
        print(act,data.get('ok'),data.get('code'),flush=True)
        return data
    expect.set_options(timeout=20000)
    other=browser.new_page(viewport=dict(width=390,height=900),is_mobile=True,has_touch=True,service_workers='block')
    for page in (p,other):
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    p.goto(base+'/nova/index.html#/assets/holdings')
    p.get_by_role('button',name='记录持仓',exact=True).first.click()
    form=p.locator('form').filter(has_text='记录一笔持仓')
    for name,value in [('code',code),('name',quote['name']),('cost',quote['price']),('shares',100)]:
        form.locator('[name='+name+']').fill(str(value))
    form.locator('[name=mute]').check()
    assert post(p,form.get_by_role('button',name='加入资产簿').click,'add')['ok']
    card=p.locator('[data-holding-code="'+code+'"]').first
    expect(card).to_contain_text('恢复提醒')
    card.get_by_role('button',name='编辑',exact=True).click()
    draft=p.locator('form').filter(has_text='调整持仓')
    draft.locator('[name=shares]').fill('200')
    other.goto(base+'/nova/index.html#/assets/risk')
    panel=other.locator('#fy-manual-risk-original')
    panel.locator('summary').first.click()
    panel.locator('[name=capital]').fill('320000')
    assert post(other,panel.get_by_role('button',name='保存边界').click,'capital')['ok']
    expect(panel.locator('[name=capital]')).to_have_value('320000')
    rejected=post(p,draft.get_by_role('button',name='保存调整').click,'update')
    assert rejected['ok'] is False and rejected['code']=='DECLARATION_CHANGED'
    expect(draft).to_contain_text('申报资产簿已变化')
    assert not p.request.post(url,headers=auth,data=guard).json()['ok']
    p.reload()
    expect(card).to_contain_text('恢复提醒')
    for muted in (False,True):
        name='暂停提醒' if muted else '恢复提醒'
        response=post(p,card.get_by_role('button',name=name,exact=True).click,'mute')
        assert response['ok'] and response['muted'] is muted
        expect(card).to_contain_text('恢复提醒' if muted else '暂停提醒')
        assert book()['items'][0]['muted'] is muted
    other.reload()
    if panel.get_attribute('open') is None:panel.locator('summary').first.click()
    def inspect():
        panel.get_by_role('button',name='立即巡检',exact=True).click()
        panel.get_by_role('alertdialog',name='立即巡检持仓').get_by_role('button',name='确认执行',exact=True).click()
    receipt=post(other,inspect,'check')
    assert receipt['ok'] and receipt['fired']==0
    expect(panel.locator('[data-holding-check]')).to_contain_text(receipt['time'])
    saved=book()
    row=saved['items'][0]
    assert saved['summary']['capital']==320000 and saved['summary']['count']==1
    assert row['code']==code and row['shares']==100 and row['muted'] and row['cost']==quote['price']
    assert saved['valuationStatus']=='incomplete' and saved['summary']['positionPct'] is None
    assert saved['summary']['market'] is None and saved['summary']['profit'] is None
    assert paper()==balance and not events.read_text()
    return dict(scope='isolated manual declaration',code=code,cost=row['cost'],quoteAt=quote['quoteAt'],shares=row['shares'],
                capital=saved['summary']['capital'],valuation=saved['valuationStatus'],viewerDenied=True,
                stale=rejected['code'],muted=row['muted'],fired=receipt['fired'],time=receipt['time'],
                unchangedPaper=sorted(balance),notifications=0)

if __name__=='__main__':main(verify)
