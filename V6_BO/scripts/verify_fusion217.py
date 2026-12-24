"""RT024: isolate public market signals and compare both learning projections."""
from collections import Counter
from pathlib import Path
import hashlib,json,sys
from verify_brief58 import main,local_pair
from playwright.sync_api import expect


def prepare(original):
    def start(root,*args,**kwargs):
        records=json.loads(Path(sys.argv[2]).read_bytes())['signals']
        assert all(s['type'] in ('zt','ztsent','auczt','histzt') for s in records)
        (root/'stats.json').write_text(json.dumps(dict(signals=records,buckets={}),ensure_ascii=False))
        return original(root,*args,**kwargs)
    return start


def verify(browser,base,password,root):
    raw=Path(sys.argv[2]).read_bytes()
    records=json.loads(raw)['signals']
    totals=Counter(s['type'] for s in records)
    assert all(not s.get('resolved') and not s.get('nd') for s in records if s['type']=='auczt')
    page,view,token,visitor,origin,headers=local_pair(browser,base,password)
    url=base+'/api/learn-fused'
    events=root/'wash-events'
    events.write_text('')
    for h in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        response=view.request.get(url,headers=h).json()
        assert 'report' not in response and not response.get('ok')
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    page.goto(base+'/nova/index.html#/lab/learning',wait_until='domcontentloaded')
    page.get_by_role('button',name='已有学习进度',exact=True).click()
    state=page.request.get(base+'/api/learn-status',headers=headers).json()['status']
    counts=state['counts']
    print(counts,flush=True)
    assert counts['total']==len(records) and counts['backtest']==totals['histzt']
    assert counts['pending']==totals['auczt'] and counts['posthoc']==totals['zt']+totals['ztsent']
    btn=page.get_by_role('button',name='读取融合学习校验',exact=True)
    box=page.locator('.fy-signal-research-bench').filter(has=btn)
    with page.expect_response(url) as res:
        btn.click()
    report=res.value.json()['report']
    a=report['audit']
    assert a['total']==len(records) and a['included']==report['fusedN']==0 and report['ready'] is False
    assert a['historical']==counts['backtest'] and a['posthoc']==counts['posthoc'] and a['otherTarget']==counts['pending']
    fields={'登记记录':'total','历史回测':'historical','事后记录':'posthoc','其他目标或未归属':'otherTarget','进入融合统计':'included'}
    for label,key in fields.items():
        expect(box.get_by_text(label,exact=True).locator('xpath=following-sibling::dd[1]')).to_have_text(str(a[key]))
    expect(box).to_contain_text('历史样本不足')
    assert not events.read_text()
    return dict(inputSha256=hashlib.sha256(raw).hexdigest(),counts=counts,byType=totals,report=report,
                rendered=list(fields),denied=['anonymous','view'],pushCalls=0,live=False)


if __name__=='__main__':
    main(verify,prepare)
