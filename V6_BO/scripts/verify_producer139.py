"""C37/STR07. Replay archived publication receipts, never substitute central picks."""
import json,os,shutil
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import local_pair,main

DAY='2026-12-18'
def verify(browser,base,password,root):
    directory=root/'data/daily-pick-research'/DAY
    original=Path(os.environ['FAYO_DATA_ROOT'])/'candidate/data/daily-pick-research'/DAY
    directory.mkdir(parents=True,exist_ok=True)
    mature=os.environ.get('FAYO_VERIFY_MATURE')=='1'
    checks=[]
    for i in range(1,345 if mature else 258):
        shutil.copy2(original/f'{i:06}.json',directory)
    def load():
        return [json.loads(p.read_bytes()) for p in sorted(directory.glob('*.json'))]
    records=load()
    publications=[r for r in records if r['data']['type']=='daily-pick-producer-freeze']
    unique={}
    for event in publications:
        p=event['data']
        if p['producer']!='trendScan':continue
        context=p['sourceContext'].get('publication')
        for row in p['rows']:
            raw=row['raw'].copy()
            if context is None:
                unique.setdefault(row['signalId'],[]).append((event['hash'],row['signalId'],[t['id'] for t in row['tasks']]))
                continue
            assert raw.pop('trendScannedAt')==context['scannedAt']
            key=json.dumps([p['strategyVersion'],p['ruleFingerprint'],context['model'],raw],sort_keys=True)
            unique.setdefault(key,[]).append((event['hash'],row['signalId'],[t['id'] for t in row['tasks']]))
    print(len(unique),len(publications))
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/decision-center/pick-review'
    assert editor.request.get(url,headers=dict(origin,Authorization='Bearer '+visitor)).json()['locked']
    widths=[]
    for width in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.on('pageerror',lambda e:print('pageerror',str(e)))
        page.goto(base+'/nova/index.html#/assets/daily-review',wait_until='domcontentloaded')
        panel=page.locator('.fy-pick-review').first
        with page.expect_response(lambda r:r.url.startswith(url),timeout=40000) as response:
            panel.locator('details.fy-pick-review-detail > summary').first.click(timeout=18000)
        data=response.value.json()
        print(width,str(data)[:195])
        r=data['result']
        assert r['day']==DAY and not r['rows'] and r['status']=='no-freeze'
        report=r['producerReview']
        counts=report['producerCounts']['trendScan']
        assert report['sourceHashes']==[e['hash'] for e in publications]
        assert counts['uniqueSignalVersions']==len(unique)
        assert counts['repeatedRows']==sum(len(v)-1 for v in unique.values())
        indexed={row['signalId']:row for row in report['rows'] if row['producer']=='trendScan'}
        for versions in unique.values():
            first,sid,tasks=versions[0]
            row=indexed[sid]
            assert row['firstFreezeHash']==first
            assert [v['freezeHash'] for v in row['versions']]==[v[0] for v in versions]
            assert [t['id'] for t in row['tasks']]==tasks
        expect(panel.locator('[data-producer-review]')).to_contain_text('重复发布 '+str(counts['repeatedRows'])+' 行，保留首次登记',timeout=10000)
        if mature:
            coverage=counts['windowCoverage']
            saved=[t['status'] for row in records[-1]['data']['facts'] if row['producer']=='trendScan' for t in row['tasks']]
            assert len(saved)==len(unique)*5 and saved.count('awaiting-original-evidence')==len(unique)
            assert coverage==dict(total=len(saved),verified=0,pendingClose=saved.count('pending-close'),
                missingOriginal=len(unique),unresolved=saved.count('calendar-unknown')),coverage
            expect(panel.locator('[data-producer-summary="trendScan"]')).to_contain_text('原发布缺证 '+str(len(unique)))
            first=report['rows'][0]
            due=next(t for t in first['tasks'] if t['days']==1)
            assert due['status']=='awaiting-original-evidence' and due['target']=='2026-12-21'
            assert due['changePct'] is None and 'ORIGINAL_PRICE_BASIS_UNVERIFIED' in due['missingOriginal']
            details=panel.locator('[data-producer-signal="'+first['signalId']+'"]').first
            details.locator('summary').click()
            readout=details.locator('[data-producer-window="1"]')
            expect(readout).to_contain_text('原记录价未核实为未复权价')
            expect(readout).to_contain_text('原来源不支持同源原价回验')
            expect(readout).to_contain_text('原价变动未知')
            expect(details.locator('[data-producer-window="3"]')).to_contain_text('等待对应交易日收盘')
            checks.append(dict(width=width,code=first['code'],signal=first['signalId'],shown=readout.inner_text(),
                windowsDue=sum(t['days']==1 and t['status']=='awaiting-original-evidence' for row in report['rows'] for t in row['tasks'])))
        widths.append(width)
        page.close()
    assert records==load() and not events.read_text()
    return dict(**(dict(matureChecks=checks) if mature else {}),widths=widths,day=DAY,lastHash=records[-1]['hash'],unchanged=True,viewerDenied=True,
      publications=len(publications),counts=counts,firstRegistrations=len(unique),notifications=0,central='no-freeze')
if __name__=='__main__':main(verify)
