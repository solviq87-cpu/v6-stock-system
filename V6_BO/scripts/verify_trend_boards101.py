"""POOL12/16. Check both original pool routes against their common close scan."""
import json,re
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    state=wait_for_scan(editor,base,token)
    meta=state['closeScan']
    result=state['closeTrendBoards']
    print(meta['snapshotId'],result['scope'],result['trend']['matched'],result['smallyang']['matched'],flush=True)
    assert meta['snapshotId']==result['snapshotId'] and result['knownAt']==meta['knownAt']
    assert result['scope']==meta['counts']['prescreened']==result['evaluated']+result['unjudged']
    assert result['historicalOnly'] and not any(result[k] for k in ('liveCertified','canTrade','canNotify','decisionUsable'))
    paths=[]
    expect.set_options(timeout=16000)
    for p,role,key in [(viewer,'view',visitor),(editor,'edit',token)]:
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("if(location.protocol==='http:'){localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')}")
        actual=p.request.get(base+'/api/state',headers=dict(origin,Authorization='Bearer '+key)).json()
        assert actual['closeTrendBoards']==result
        for route,label,limit in [('trend','趋势轨道',50),('smallyang','小阳线',15)]:
            print(role,route,flush=True)
            b=result[route]
            assert b['matched']+sum(b['rejected'].values())==result['evaluated']
            assert len(b['items'])==min(limit,b['matched'])>0
            p.goto('about:blank')
            p.goto(base+'/nova/index.html#/opportunities/all')
            directory=p.locator('.fy-signal-directory').first
            directory.locator('summary').first.click()
            directory.get_by_role('searchbox').fill(label)
            directory.get_by_role('button',name=re.compile('^'+label)).first.click()
            p.wait_for_url('**#/opportunities/'+route,timeout=12000)
            panel=p.locator('[data-trend-close-batch="'+result['snapshotId']+'"]')
            expect(panel).to_be_visible()
            assert '入选 '+str(b['matched'])+' 只' in panel.inner_text()
            p.go_back()
            p.get_by_text('更多筛选与工具',exact=True).first.click()
            p.locator('select[aria-label="选择股票池"]').select_option(route)
            expect(panel).to_be_visible()
            cards=p.locator('[data-close-trend-code]')
            expect(cards).to_have_count(len(b['items']))
            texts=cards.all_inner_texts()
            for i,x in enumerate(b['items']):
                assert cards.nth(i).get_attribute('data-close-trend-code')==x['code']
                for metric in ('trendScore','ma20','dd60','yang8','sum8','runMax','amp20','capYi'):
                    assert str(x[metric]) in texts[i],(x['code'],metric,texts[i])
                if route=='trend':
                    assert x['inTrend'] and x['proxy'] and x['amount']>x['previousAmount']*.98 and x['barPct']>=0
                else:
                    assert x['steadyRun'] and x['runMax']>=4 and x['yang8']>=5 and 2<=x['sum8']<=15 and '银行' not in x['name']
                assert not x['jumpy'] and x['capYi']>=50 and x['historyReceivedAt']<=result['knownAt']
            code=b['items'][0]['code']
            cards.first.click()
            expect(p.get_by_role('heading',name=re.compile(code+'$')).first).to_be_visible()
            assert not errors,errors
            paths.append(dict(route=route,role=role,width=p.viewport_size['width'],directory=True,aggregate=True,checked=len(texts),opened=code))
    assert not events.read_text()
    return dict(boards=result,paths=paths,notifications=0)

if __name__=='__main__':main(verify,prepare)
