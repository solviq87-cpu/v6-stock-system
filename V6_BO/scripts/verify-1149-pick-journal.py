"""C23/C37: verify original producer publications independently of a central decision."""
from collections import Counter
import hashlib,json,runpy,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect

retain=runpy.run_path(str(Path(__file__).with_name('verify-1149-next-session.py')))['retain_journals']
day='2026-12-22'


def prepare(launch):
    def start(root,*args,**kwargs):
        dest=root/'data'
        dest.mkdir()
        retained=retain(Path(sys.argv[2]),dest)
        assert not retained['failed']
        return launch(root,*args,**kwargs)
    return start


def verify(browser,base,password,root,*,day=day,open_review=None):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    data=root/'data'
    index=json.loads((data/'journal-index.json').read_text())
    journal=data/'daily-pick-research'/day
    records=[json.loads(p.read_text()) for p in sorted(journal.glob('*.json'))]
    producers={r['hash']:r['data'] for r in records if r['data']['type']=='daily-pick-producer-freeze'}
    signals={r['signalId']:(x['producer'],r['code']) for x in producers.values() for r in x['rows']}
    central=[r['data'] for r in records if r['data']['type']=='daily-pick-freeze']
    assert central and all(x['status']=='unavailable' and not x['selected'] for x in central)
    url=base+'/api/decision-center/pick-review?day='+day
    assert editor.request.get(url,headers=dict(origin,Authorization='Bearer '+visitor)).json()['locked']
    reviewed=editor.request.get(url,headers=headers).json()['result']
    batch=reviewed['producerReview']
    assert not reviewed['rows'] and set(batch['sourceHashes'])==set(producers)
    assert {r['signalId']:(r['producer'],r['code']) for r in batch['rows']}==signals
    def windows(rows):
        return {(r['signalId'],w['days']):(w['target'],w['dueAt']) for r in rows for w in r['tasks']}
    originals=[row for raw in producers.values() for row in raw['rows']]
    dates=windows(originals)
    assert len(dates)==5*len(signals) and dates==windows(batch['rows'])
    counts=Counter((w['days'],w['status'],w['target'],w['dueAt']) for r in originals for w in r['tasks'])
    horizons=[dict(days=n,registeredStatus=s,target=dt,dueAt=due,signals=count)
              for (n,s,dt,due),count in sorted(counts.items())]
    result=[]
    for w in (1440,390):
        page=browser.new_page(viewport={'width':w,'height':900},has_touch=w==390,service_workers='block')
        page.set_default_timeout(14000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        receipt={}
        if open_review is None:
            page.goto(base+'/nova/index.html#/assets/daily-review',wait_until='domcontentloaded')
            panel=page.locator('.fy-pick-review').first
            panel.locator('details.fy-pick-review-detail > summary').first.click()
            date=panel.get_by_label('冻结名单日期')
            expect(date).to_be_visible()
            expect(date).not_to_have_value('')
            if date.input_value()!=day:date.fill(day)
        else:
            panel,receipt=open_review(page,base,w,day,reviewed,records,signals)
        checked=[]
        for name in dict.fromkeys(x[0] for x in signals.values()):
            selector=panel.locator('[data-producer-summary="'+name+'"]')
            expect(selector).to_contain_text('信号版本 '+str(sum(v[0]==name for v in signals.values())))
            if open_review is None:expect(panel).to_contain_text('扫描覆盖不完整，入选总数未知')
            panel.get_by_label('独立发布策略筛选').select_option(name)
            for key,(producer,symbol) in signals.items():
                if producer!=name:continue
                detail=panel.locator('[data-producer-signal="'+key+'"]')
                detail.locator('summary').click()
                expect(detail.locator('[data-producer-window]')).to_have_count(5)
                for n in (1,3,5,10,20):
                    win=detail.locator(f'[data-producer-window="{n}"]')
                    expect(win).to_contain_text(dates[key,n][0] or '日期未知')
                    expect(win).to_contain_text('原价变动未知')
                checked.append(key)
        assert set(checked)==set(signals)
        if open_review is not None:
            page.locator('#reviewDay').fill('2026-12-24')
            expect(panel.locator('[data-producer-signal]')).to_have_count(0)
            expect(page.locator('#cardData-C37')).not_to_contain_text('信号版本 '+str(len(checked)))
            receipt.update(dateInvalidated=True,checked=checked)
        result.append(dict(width=w,versions=len(checked),windows=len(checked)*5,**receipt))
        page.close()
    for k,digest in index['files'].items():
        assert hashlib.sha256((data/k).read_bytes()).hexdigest()==digest
    assert not events.read_text()
    return dict(day=day,retained=dict(Counter(x.split('/')[0] for x in index['files'])),absent=index['absent'],
                centralFreezes=len(central),centralStatus=reviewed['status'],centralReasons=central[-1]['reasons'],
                producers={k:dict(producer=x['producer'],count=len(x['rows'])) for k,x in producers.items()},
                windows=horizons,indexSha256=hashlib.sha256((data/"journal-index.json").read_bytes()).hexdigest(),viewerDenied=True,unchanged=True,views=result,live=False,notifications=0)

if __name__=='__main__':main(verify,prepare)
