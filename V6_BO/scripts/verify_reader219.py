"""RT091: first open of both empty paper books against a stale market archive."""
from pathlib import Path
import hashlib,json,shutil,sys
from playwright.sync_api import expect
from verify_brief58 import main,local_pair


def prepare(original):
    def launch(root,*args,**kwargs):
        shutil.copyfile(sys.argv[2],root/'stocks_snapshot.json')
        return original(root,*args,**kwargs)
    return launch


def verify(browser,base,password,root):
    raw=Path(sys.argv[2]).read_bytes()
    rows=json.loads(raw)['rows']
    latest=max(q.get('quoteAt') or 0 for q in rows)
    page,view,token,visitor,origin,headers=local_pair(browser,base,password)
    url=base+'/api/risk-workbench'
    events=root/'wash-events'
    events.write_text('')
    statuses={}
    market=page.request.get(base+'/api/research/risk-center',headers=headers).json()['result']['market']
    coverage=market['quotes']
    print(coverage,flush=True)
    assert coverage['total']==len(rows) and coverage['recent']==0 and market['verifiedLive'] is False
    for book in ['pool','pre']:
        target=url+'?account='+book
        for h in [origin,dict(origin,Authorization='Bearer '+visitor)]:
            refused=view.request.get(target,headers=h).json()
            assert not refused.get('ok') and 'result' not in refused
        report=page.request.get(target,headers=headers).json()['result']
        risk=next(r for r in report['risks'] if r['rootCauseId']=='system/quote-reader-failed')
        assert risk['status']=='unknown' and risk['riskContract']['dataAt'] is None
        assert risk['sourceAt']>latest+15000 and not risk.get('recoveryEvidence')
        assert risk['authorityEvidence']['detected'] is False
        statuses[book]=dict(status=risk['status'],facts=risk['facts'],dataAt=None,recovered=False)
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    page.goto(base+'/nova/index.html#/assets/risk',wait_until='domcontentloaded')
    box=page.locator('[data-risk-workbench]')
    expect(box.get_by_role('button',name='一般信息静音30分钟',exact=True)).to_be_enabled()
    expect(box).to_contain_text('原报价读取已完成')
    assert not events.read_text()
    return dict(coverage=coverage,sha256=hashlib.sha256(raw).hexdigest(),rows=len(rows),latest=latest,books=statuses,
                live=False,pushCalls=0,denied=['anonymous','view'])


if __name__=='__main__':
    main(verify,prepare)
