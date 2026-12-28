"""Frozen C18 with original, locally archived SZSE March and April 2025 reports."""
from verify_brief58 import main,local_pair,expect
import json,datetime,os
from functools import partial
from pathlib import Path

def verify(browser,base,password,root):
    _,_,token,visitor,origin,headers=local_pair(browser,base,password)
    url=base+'/api/research/deep/capital-policy'
    results=[]
    for width in (1440,390):
        for role,key in [('edit',token),('view',visitor)]:
            mobile=width==390
            page=browser.new_page(service_workers='block',viewport=dict(width=width,height=960),has_touch=mobile,is_mobile=mobile)
            page.set_default_timeout(12000)
            responses=[]
            page.on('response',lambda r:responses.append(r) if r.url==url else None)
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
            page.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
            page.locator('#identityName').filter(has_text='当前会话').wait_for()
            assert not responses
            button=page.locator('button[data-go=opp]:visible').first
            button.tap() if mobile else button.click()
            card=page.locator('article.card').filter(has=page.locator('.card-id',has_text='C18'))
            expect(card).to_be_visible()
            card.scroll_into_view_if_needed()
            if role=='edit':
                expect(card).to_contain_text('仅研究',timeout=12000)
            print(width,role,len(responses),card.inner_text()[:155],flush=True)
            if role=='view':
                assert not responses
                expect(card).to_contain_text('当前身份不能读取资金研究')
                expect(card.locator('dd,a')).to_have_count(0)
                results.append(dict(width=width,role=role,requests=0,restricted=True))
            else:
                assert len(responses)==1 and responses[0].status==200 and responses[0].request.method=='GET'
                r=responses[0].json()['result']
                assert r['mode']=='capital-policy-readout-v1' and r['researchOnly'] is True and r['canTrade'] is False and r['canNotify'] is False
                months=sorted(r['monthly'],key=lambda m:m['month'])
                assert [m['month'] for m in months]==['2025-03','2025-04']
                clock=lambda t:datetime.datetime.fromtimestamp(t/1000,datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S 北京时间')
                fields=card.locator('dd').all_text_contents()
                assert fields[:7]==[r['mode'],clock(r['asOf']),'仅研究','禁止','禁止',*[clock(m['availableAt']) for m in months]]
                assert '159915 · 2025-03 成交 5254497.96 万元 · 2025-04 成交 6684564.1 万元 · 环比 27.22%' in fields
                for left,right in zip(*[m['records'] for m in months],strict=True):
                    assert left['symbol']==right['symbol'] and left['index']==right['index']
                    ratio=(right['turnoverWan']/left['turnoverWan']-1)*100
                    assert any(line.startswith(left['symbol']+' · ') and line.endswith(f'{ratio:.2f}%') for line in fields)
                expect(card).not_to_contain_text('当前缺深交所月报')
                expect(card).to_contain_text('不能推断净申赎')
                expect(card.get_by_role('link')).to_have_attribute('href','/nova/index.html#/pulse/etf')
                button.tap() if mobile else button.click()
                assert len(responses)==1
                results.append(dict(width=width,role=role,requests=1,fields=fields,
                    contract={k:r[k] for k in ('mode','asOf','researchOnly','canTrade','canNotify')},
                    sources=[{k:m[k] for k in ('documentId','archiveHash','availableAt','month')} for m in months]))
            page.close()
    # A deliberately corrupted capability is a negative control only.
    page=browser.new_page(service_workers='block')
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.route(url,lambda route:route.fulfill(json=dict(ok=True,result=dict(r,canTrade=True))))
    page.goto(base+'/',wait_until='domcontentloaded')
    page.locator('#identityName').filter(has_text='当前会话').wait_for()
    page.locator('button[data-go=opp]:visible').first.click()
    card=page.locator('article.card').filter(has=page.locator('.card-id',has_text='C18'))
    expect(card).to_contain_text('未取得有效的只读研究回执')
    expect(card.locator('dd,a')).to_have_count(0)
    page.close()
    return dict(views=results,physicalDevice=False,negativeControl='canTrade=true rejected')
if __name__=='__main__':main(verify,lambda launch:partial(launch,background_archive=Path(os.environ['V6_BACKGROUND_EVIDENCE_DIR'])))
