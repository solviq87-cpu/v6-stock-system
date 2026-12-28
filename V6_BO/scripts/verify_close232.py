"""C37/STR07. Fresh publications over retained rows, never backdate outcomes."""
import os,sys,shutil,json,time
from pathlib import Path
from verify_brief58 import main,local_pair,expect

day='2026-12-21'
def prepare(launch):
    def start(directory,*args,**kw):
        context=Path(sys.argv[2])
        shutil.copy2(context/'stocks_snapshot.json',directory)
        shutil.copytree(context/'settled-tx',directory/'.kline_cache')
        for name in ['learnall.json','ztpre.json']:
            shutil.copy2(Path(sys.argv[3])/name,directory)
        return launch(directory,*args,**kw)
    return start

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    journal=root/'data/daily-pick-research'/day
    def records():
        return [json.loads(p.read_bytes()) for p in sorted(journal.glob('*.json'))]
    for path in ['/api/trend-scan','/api/steady-up','/api/ztpre']:
        response=editor.request.post(base+path,headers=headers,data={'token':token},timeout=60000)
        print(path,response.status,str(response.json().get('ok')))
        assert response.ok
    for _ in range(80):
        pubs=[e for e in records() if e['data']['type']=='daily-pick-producer-freeze']
        if len(pubs)>=3:break
        time.sleep(.25)
    seen={}
    for e in pubs:
        p=e['data']
        c=p['sourceContext']
        seen[p['producer']]=dict(rows=len(p['rows']),originals=len(c.get('originalCloses',{})),day=c['day'],stale=c['stale'],freeze=e['hash'])
    print(seen)
    url=base+'/api/decision-center/pick-review?day='+day
    assert editor.request.get(url,headers=dict(origin,Authorization='Bearer '+visitor)).json()['locked']
    r=editor.request.get(url,headers=headers).json()['result']['producerReview']
    bound=[x for x in r['rows'] if x.get('originalClose')]
    print('bound',len(bound),'of',len(r['rows']))
    assert bound and len(seen)==3
    for x in bound:
        q=x['originalClose']
        assert x['price']==q['price']==q['adjustedClose'] and q['quoteAt']<=q['receivedAt']<=x['firstCapturedAt']
        assert x['source']==q['source']=='tencent' and x['priceBasis']=='unadjusted'
        assert all(t['changePct'] is None for t in x['tasks'])
    editor.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    editor.goto(base+'/nova/index.html#/assets/daily-review',wait_until='domcontentloaded')
    panel=editor.locator('.fy-pick-review').first
    panel.locator('details.fy-pick-review-detail > summary').first.click(timeout=18000)
    date=panel.get_by_label('冻结名单日期')
    expect(date).to_have_value('2026-12-18',timeout=18000)
    with editor.expect_response(lambda response:url in response.url,timeout=20000):
        date.fill(day)
    expect(panel.locator('[data-producer-summary="trendScan"]')).to_contain_text('信号版本 '+str(seen['trendScan']['rows']),timeout=12000)
    for key,item in seen.items():
        row=next(x for x in bound if x['producer']==key)
        panel.get_by_label('独立发布策略筛选').select_option(key)
        panel.get_by_label('独立发布股票筛选').fill(row['code'])

        details=panel.locator('[data-producer-signal="'+row['signalId']+'"]')
        details.locator('summary').click(timeout=4500)
        quote=row['originalClose']
        expect(details.locator('[data-close-receipt="'+quote['quoteRecordId']+'"]')).to_contain_text('同源收盘核对')
        expect(details.locator('[data-producer-window="1"]')).to_contain_text('等待对应交易日收盘')
        item.update(code=row['code'],signal=row['signalId'],close=quote,capturedAt=row['firstCapturedAt'])
    assert not events.read_text()
    return dict(producers=seen,originals=len(bound),symbols=len({x["code"] for x in bound}),day=day,verifiedOutcomes=0,live=False,viewerDenied=True,notifications=0)
if __name__=='__main__':main(verify,prepare)
