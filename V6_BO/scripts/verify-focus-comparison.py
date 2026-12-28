"""One manual public quote check, then read its actual C12 comparison denominator."""
from verify_brief58 import main,local_pair,expect
import json

def verify(browser,base,password,root):
    edit,view,key,visitor,_,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    edit.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
    edit.goto(base+'/nova/index.html#/lab/sources',wait_until='domcontentloaded')
    edit.get_by_label('核对股票代码').fill('600519',timeout=20000)
    with edit.expect_response(base+'/api/quote-cross-check?code=600519') as resp:
        edit.get_by_role('button',name='核对报价',exact=True).click()
    r=resp.value.json()
    assert r['ok'] and r['code']=='600519' and r['canTrade'] is False and r['canNotify'] is False and r['certifiedLive'] is False
    result={k:r.get(k) for k in ('status','code','checkedAt','maxAgeMs','timeGapMs','cataloguedPublisherCandidates','canTrade','canNotify','certifiedLive')}
    result['sources']=[{k:s.get(k) for k in ('provider','quoteAt','status','upstreamGroup','publisherCandidate','failureKind','httpStatus','observedPrice','receivedAt')} for s in r['sourceStatuses']]
    result['views']=[]
    for mobile,token,role in [(False,key,'edit'),(True,visitor,'view')]:
        p=browser.new_page(viewport=dict(width=390 if mobile else 1440,height=920),is_mobile=mobile,has_touch=mobile,service_workers='block')
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        def click(b):b.tap() if mobile else b.click()
        with p.expect_response(base+'/api/diag') as response:
            p.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        d=response.value.json()
        q=d['publicComparisons']
        assert q['retained']==1 and q['unknown']+q['compared']==1
        expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=20000)
        if mobile:
            click(p.locator('#bottomMore'))
            click(p.locator('#sideDrawer .dgroup-head').filter(has_text='检测中心').first)
        click(p.locator('#sideDrawer .dgroup.open button[data-go=detect]' if mobile else '#deskDash button[data-go=detect]').first)
        box=p.locator('[data-diag-card=C12]')
        click(box.locator(':scope > summary'))
        panel=box.locator('[data-focus-source=comparisons]')
        click(panel.locator('summary'))
        line=panel.locator('p').first
        expect(line).to_be_visible()
        rate='未知' if not q['compared'] else '100%' if r['status']=='source-price-or-time-conflict' else '0%'
        assert '有效比较 '+str(q['compared']) in line.inner_text() and '核价冲突率 '+rate in line.inner_text()
        result['views'].append(dict(role=role,width=p.viewport_size['width'],summary=q,text=line.inner_text()))
        p.close()
    assert not events.read_text()
    return result

if __name__=='__main__':main(verify)
