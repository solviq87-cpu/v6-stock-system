"""Read a dated public close report through the existing recovery file in isolation."""
import hashlib,json,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect

raw=Path(sys.argv[2]).read_bytes()
report=json.loads(raw)
day=report['day']
sealed=report['sealed']
assert sealed['dateMatched'] and sealed['complete'] and sealed['tradeDate']==day
assert not sealed['invalidCount'] and sealed['totalCount']==len(sealed['records'])
reasons={x['code']:x for x in report['reasons']}
assert len(reasons)==len(report['reasons'])==len(sealed['records'])
assert set(reasons)=={x['symbol'] for x in sealed['records']}

def prepare(launch):
    def start(root,*args,**kwargs):
        items=[]
        for r in sealed['records']:
            code=r['symbol']
            reason=reasons[code]
            clock=r['firstSealTime']
            items.append(dict(code=code,name=r['name'],level=r['consecutiveLimits'],breakCount=r['breakCount'],
                              firstSeal=':'.join([clock[:2],clock[2:4],clock[4:]]),reasonRaw=reason['text'],
                              reasonSource=reason['source'],reasonDateStatus='matched',reasonTradeDate=day,
                              reasonKnownAt=report['receivedAt']))
        watch=dict(day=day,complete=True,knownAt=report['receivedAt'],source=report['source'],items=items)
        (root/'data').mkdir()
        (root/'data/market-recovery-public.json').write_text(json.dumps(dict(format=1,state=dict(
            history=[],sources=[],referenceDay=day,closeWatch=watch)),ensure_ascii=False))
        return launch(root,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    qualified=[r for r in sealed['records'] if r['consecutiveLimits']>1 or
               r['breakCount']==0 and r['firstSealTime']<='103000']
    ordered=sorted(qualified,key=lambda r:(-r['consecutiveLimits'],r['breakCount'],r['firstSealTime'],r['symbol']))
    codes=[r['symbol'] for r in ordered[:3]]
    views=[]
    for p,role,key,entry in [(editor,'edit',token,'/'),(viewer,'view',visitor,'/m')]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        with p.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state') as state:
            p.goto(base+entry,wait_until='domcontentloaded')
        d=state.value.json()
        w=d['marketRecovery']['closeWatch']
        assert w['day']==day and len(w['items'])==len(reasons)
        p.locator('[data-go=opp]:visible').first.click()
        box=p.locator('#poolList')
        observed=box.locator('[aria-label="收盘研究候选"]')
        expect(observed).to_be_visible(timeout=12000)
        expect(box.locator('[data-stock]')).to_have_count(0)
        expect(p.locator('#poolStamp')).to_have_text('未判定')
        text=observed.inner_text()
        assert day in text and '不计入系统精选' in text
        lines=observed.locator('p').all_inner_texts()
        assert [line.split()[0] for line in lines]==codes
        for line,r in zip(lines,ordered[:3],strict=True):
            assert reasons[r['symbol']]['text'] in line and reasons[r['symbol']]['source'] in line
            assert r['name'] in line and str(r['consecutiveLimits'])+' 板' in line and '首封' in line
        p.locator('#poolTabs [data-pool="9"]').click()
        expect(observed).to_have_count(0)
        expect(box.locator('[data-stock]')).to_have_count(0)
        expect(p.locator('#poolStamp')).to_have_text('未判定')
        views.append(dict(width=p.viewport_size['width'],role=role,entry=entry,lines=lines,
                          selected=None,focused=None,cleared=True))
    assert 'push' not in events.read_text()
    return dict(day=day,reportSHA256=hashlib.sha256(raw).hexdigest(),receivedAt=report['receivedAt'],
                total=len(reasons),codes=codes,views=views,notifications=0,
                scope='public report projected into isolated closeWatch, no intraday decision archive')

if __name__=='__main__':main(verify,prepare)
