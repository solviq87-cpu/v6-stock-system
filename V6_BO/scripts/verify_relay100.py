"""POOL05–07, historical strategy receipts, under the original editor and viewer roles."""
import json,os,re
from pathlib import Path
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(editor,base,token)['closeScan']
    day=meta['day']
    original=json.loads(Path(os.environ['V6_REVIEW_POOL_FILE']).read_text())['result']
    source={x['symbol']:x for x in original['sealed']['records']}
    url=base+'/api/close-review-evidence?view=relay&retained=1&date='+day
    paths=[]
    expect.set_options(timeout=18000)
    result=editor.request.get(url,headers=headers).json()['result']
    s=result['strategy']
    assert s['snapshotId']==meta['snapshotId'] and s['historicalOnly'] and not any(s[k] for k in ('learnedAdjustment','canTrade','canNotify','decisionUsable'))
    assert len(source)==len(s['decisions'])==len(result['items'])
    for x in s['decisions']:
        raw=source[x['code']]
        for a,b in [('amount','amountCny'),('level','consecutiveLimits'),('turnover','turnoverPct'),
                    ('sealAmount','sealedFundsCny'),('firstSeal','firstSealTime'),('breakCount','breakCount')]:
            assert x[a]==raw[b]
        if x['status']=='ranked':assert x['score']>=s['floor'] and x['history']['bars']>=25
        if x['status']=='unknown':assert 'score' not in x
    for p,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("if(location.protocol==='http:'){localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')}")
        for route,label,title,level in [('relay-first','一进二','首板收盘记录',1),('relay-second','二进三','二板收盘记录',2),('relay-next','连板接力','连板收盘记录',None)]:
            print(role,route,flush=True)
            p.goto('about:blank')
            if role=='edit':
                p.goto(base+'/nova/index.html#/opportunities/all')
                directory=p.locator('.fy-signal-directory').first
                directory.locator('summary').first.click()
                directory.get_by_role('searchbox').fill(label)
                directory.get_by_role('button',name=re.compile('^'+label)).first.click()
                p.wait_for_url('**#/opportunities/'+route,timeout=12000)
                expect(p.get_by_role('region',name=title,exact=True)).to_be_visible()
                p.go_back()
                p.get_by_text('更多筛选与工具',exact=True).first.click()
                p.locator('select[aria-label="选择股票池"]').select_option(route)
            else:
                p.goto(base+'/nova/index.html#/opportunities/'+route)
            panel=p.get_by_role('region',name=title,exact=True)
            with p.expect_response(lambda r:r.url==url) as event:
                panel.get_by_role('button',name='核对'+title).click()
            data=event.value.json()['result']
            scope=[x for x in s['decisions'] if (x['level']==level if level else x['level']>=2)]
            if role=='view':
                assert 'strategy' not in data
                expect(panel.locator('[data-relay-decision]')).to_have_count(0)
            else:
                assert data==result
                expect(panel.locator('[data-relay-batch="'+s['snapshotId']+'"]')).to_be_visible()
                expect(panel.locator('[data-relay-decision]')).to_have_count(len(scope))
                for x in scope:
                    row=panel.locator('[data-relay-decision="'+x['code']+'"]')
                    assert row.get_attribute('data-verdict')==x['status']
                    text=row.inner_text()
                    assert x['reason'] in text and '开板 '+str(x['breakCount'])+' 次' in text
                    if 'score' in x:assert str(x['score'])+' 分' in text
                    if x['code']=='000573':assert '新浪 12.6323%' in text and x['history']['turnoverCheck']['selectedSource']=='tencent'
            panel.locator('summary').click()
            expect(panel.locator('[data-relay-close-code]')).to_have_count(len(scope))
            if role=='edit':
                sample=next(x for x in scope if x['status']=='ranked')
                panel.locator('[data-relay-decision="'+sample['code']+'"] button').click()
                expect(p.get_by_role('heading',name=re.compile(sample['code']+'$')).first).to_be_visible()
            assert not errors,errors
            paths.append(dict(route=route,role=role,width=p.viewport_size['width'],records=len(scope),decisions=len(scope) if role=='edit' else 0,
                              opened=sample['code'] if role=='edit' else None))
    assert not events.read_text()
    return dict(strategy=s,paths=paths,notifications=0,excludedBroken=result['excludedBroken'])

if __name__=='__main__':main(verify,prepare)
