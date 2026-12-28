"""Read existing FREE_DATA_v0 only. Retrospective master names, no as-of certification."""
import json,sys,hashlib,runpy
from pathlib import Path

reference=runpy.run_path(str(Path(__file__).with_name('verify-holding-history.py')))
days=['2010-06-30','2014-03-31']
if __name__=='__main__' and sys.argv[1]=='--extract':
    import duckdb
    db=sys.argv[2]
    with open(db,'rb') as f:
        assert hashlib.file_digest(f,'sha256').hexdigest()==reference['SHA']
    samples=[]
    with duckdb.connect(db,read_only=True,config={'enable_external_access':False}) as con:
        for day in days:
            rows=con.execute("""
            select s.security_id,s.symbol,s.name,s.list_date,s.delist_date,i.snap_date,i.industry,b.pctChg
            from security_master s join industry i using(security_id)
            join bars b on b.security_id=s.security_id and b.trade_date=i.snap_date
            where i.snap_date=? and b.adjustflag='3' and b.tradestatus=1 and b.volume>0
              and s.list_date<=i.snap_date and (s.delist_date is null or s.delist_date>i.snap_date)
              and (s.name in ('百联股份','东方明珠') or s.symbol='000002')
            order by s.security_id""",[day]).fetchall()
            stocks=[]; identities=[]
            for sid,code,name,listed,end,d,industry,pct in rows:
                stocks.append(dict(code=code,pctChange=pct,tradeDate=day))
                identities.append(dict(code=code,securityId=sid,masterName=name,listedOn=str(listed),
                    delistedOn=str(end) if end else None,industryDate=str(d),industry=industry))
            samples.append(dict(snapshot=dict(date=day,source='FREE_DATA_v0 沪深同名与跨市场样本',
                historicalOnly=True,universeSize=len(rows),stocks=stocks,identities=identities)))
    print(json.dumps(samples,ensure_ascii=False))
    sys.exit()


def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    panels=json.loads(Path(sys.argv[2]).read_bytes())
    assert [x['snapshot']['date'] for x in panels]==days
    url=base+'/api/research/observed-regime'
    for auth in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        denial=viewer.request.post(url,headers=auth,data=panels[0]).json()
        assert not denial.get('analysis') and denial.get('locked')
    views=[]
    for width in (1440,390):
        page,bench,button=open_observation(browser,base,token,width)
        for data in panels:
            snap=data['snapshot']
            raw=json.dumps(data,ensure_ascii=False).encode()
            bench.get_by_label('市场观测证据',exact=True).set_input_files(dict(name='identity.json',mimeType='application/json',buffer=raw))
            with page.expect_response(url) as response:
                button.tap() if width==390 else button.click()
            r=response.value
            assert r.request.post_data_json==data
            a=r.json()['analysis']
            assert a['historicalOnly'] and not a['usable'] and a['weights'] is a['regime'] is None
            identity=a['identities']
            assert identity['date']==snap['date'] and identity['excluded']==0
            assert [x['securityId'] for x in identity['rows']]==[x['securityId'] for x in snap['identities']]
            details=bench.get_by_text('历史证券与行业归属',exact=True)
            details.click()
            box=details.locator('..')
            query=box.get_by_label('查找历史证券')
            expect(box).to_contain_text('CN:SZSE:000002')
            for row in snap['identities']:
                query.fill(row['code'])
                expect(box).to_contain_text('匹配 1 条')
                expect(box).to_contain_text(row['securityId'])
                expect(box).to_contain_text(row['industry'])
            query.fill('东方明珠')
            expect(box).to_contain_text('匹配 2 条')
            text=box.inner_text()
            assert text.count('同名，按代码区分')==2 and '600637' in text and '600832' in text
            views.append(dict(width=width,date=snap['date'],text=text,inputSHA256=hashlib.sha256(raw).hexdigest()))
            query.fill('百联股份')
            expect(box).to_contain_text('匹配 '+('2' if snap['date']==days[0] else '1')+' 条')
        page.close()
    assert not events.read_text()
    return dict(databaseSHA256=reference['SHA'],source=reference['SOURCE'],views=views,notifications=0,
                denied=['anonymous','viewer'],retrospective=True,live=False,physicalDevice=False)


if __name__=='__main__':
    from verify_distribution import open_observation
    from verify_pages85 import local_pair,main,prepare,expect
    main(verify,prepare)
