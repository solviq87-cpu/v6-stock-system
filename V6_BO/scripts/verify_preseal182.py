"""FN007 FD214-220 FD224. Restore same-day original market files, without a collector."""
import json,sys,shutil,datetime,hashlib
from pathlib import Path
from verify_brief58 import main,local_pair,expect

files=['ztPool_snapshot.json','auction_log.json','sentinel_log.json']
def prepare(original):
    def launch(root,*args,**kwargs):
        for name in files:shutil.copyfile(Path(sys.argv[2])/name,root/name)
        return original(root,*args,**kwargs)
    return launch

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    url=base+'/api/preseal'
    assert view.request.get(url,headers=dict(origin,Authorization='Bearer '+visitor)).json()['locked']
    pool,log,sentinel=[json.loads((Path(sys.argv[2])/f).read_bytes()) for f in files]
    assert pool['day']=='20261221' and len(pool['pool'])==11
    signals={r['code']:r['auctionSignalEvidence'] for r in log if r.get('tier')!='sub'}
    def stamp(row):
        t=datetime.datetime.strptime(pool['day']+row['firstSeal'],'%Y%m%d%H%M%S')
        return int(t.replace(tzinfo=datetime.timezone(datetime.timedelta(hours=8))).timestamp()*1000)
    seals={r['code']:stamp(r) for r in pool['pool']}
    assert all(r['type']=='seal' for r in sentinel)
    prior={code:signals[code]['recordedAt'] for code,t in seals.items() if code in signals and signals[code]['recordedAt']<t}
    assert len(prior)==5
    roles=[]
    for width in (1440,390):
        page=edit if width==1440 else browser.new_page(service_workers='block',viewport={'width':390,'height':900},is_mobile=True,has_touch=True)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        with page.expect_response(lambda r:'/api/preseal?' in r.url,timeout=15000) as resp:
            page.goto(base+'/nova/index.html#/opportunities/preseal')
        data=resp.value.json()
        assert data['sealedN']==11 and data['preN']==5 and data['preRate']==45.5 and data['snapshotDay']=='2026-12-21',str(data)[:350]
        assert data['sourceRecheckPending'] is True and data['sources']==['em']
        assert {x['code']:x['priorAt'] for x in data['items'] if x['priorAt']}==prior
        assert {r['code'] for r in data['items']}==set(prior)|{r['code'] for r in sentinel}
        summary=page.locator('[data-preseal-day]')
        expect(summary).to_contain_text('在池 11 只 · 封板前发现 5 只 · 占比 45.5%')
        expect(summary).to_contain_text('保留记录，待复核')
        expect(page.locator('[data-preseal-event]')).to_have_count(len(data['items']))
        for row in data['items']:
            el=page.locator('[data-preseal-event="'+row['code']+'"]')
            expect(el).to_be_visible()
            assert row['via']+' · '+row['result'] in el.inner_text()
            assert row['result']=='封板' and row['firstSealAt']==seals[row['code']]
        page.wait_for_function('document.documentElement.scrollWidth<=innerWidth',timeout=5000)
        summary_text=summary.inner_text()
        raw_events=page.locator('[data-preseal-event]').all_inner_texts()
        page.goto(base+('/' if width==1440 else '/m'),wait_until='domcontentloaded')
        page.locator('[data-go=opp]:visible').first.click(timeout=15000)
        tab=page.locator('#poolTabs [data-pool="20"]')
        tab.click(timeout=10000) if width==1440 else tab.tap(timeout=10000)
        caption=page.locator('[data-preseal-summary]')
        expect(caption).to_be_visible()
        expect(caption).to_contain_text('在池 11 只 · 封板前发现 5 只 · 占比 45.5%')
        src=page.locator('#poolSrc')
        toggle=src.locator('..').locator('summary')
        if not src.is_visible():toggle.click()
        expect(src).to_be_visible()
        expect(src).to_contain_text('在池 11 只 · 封板前发现 5 只 · 占比 45.5%',timeout=10000)
        expect(src).to_contain_text('保留记录，待复核')
        frozen=page.locator('#poolList .face-quote').all_inner_texts()
        assert len(frozen)==len(data['items'])
        for row in data['items']:
            assert any(row['code'] in text and row['via']+' · '+row['result'] in text for text in frozen)
        page.wait_for_function('document.documentElement.scrollWidth<=innerWidth',timeout=5000)
        assert '45.5%' in src.inner_text()
        roles.append(dict(width=width,summary=summary_text,items=raw_events,frozen=src.inner_text(),checkedCards=len(frozen)))
    return dict(scope='same-day restored original market observation only',viewerLocked=True,roles=roles,response=data,
     inputHashes={f:hashlib.sha256((Path(sys.argv[2])/f).read_bytes()).hexdigest() for f in files},seals=seals,sentinel=sentinel,prior=prior)
if __name__=='__main__':main(verify,prepare)
