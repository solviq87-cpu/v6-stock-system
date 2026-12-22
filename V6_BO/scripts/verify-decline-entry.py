"""11.a. Read-only FREE_DATA_v0 historical cross-sections, no as-of inference.
Use --extract DB with DuckDB, then OUTPUT PANEL with the isolated product.
"""
import json,sys,math,hashlib
from pathlib import Path

days=['2025-04-03','2025-04-07','2025-04-08']
if __name__=='__main__' and sys.argv[1]=='--extract':
    import duckdb
    db=duckdb.connect(sys.argv[2],read_only=True)
    panel=[]
    for day in days:
        rows=db.execute("""
          select s.symbol,b.close,b.preclose,b.pctChg,b.volume,b.tradestatus
          from security_master s left join bars b
          on b.security_id=s.security_id and b.trade_date=? and b.adjustflag='3'
          where s.exchange in ('SSE','SZSE') and s.list_date<=?
          and (s.delist_date is null or s.delist_date>?) order by s.symbol
        """,[day,day,day]).fetchall()
        assert len(rows)==len({r[0] for r in rows}) and all(r[-1] in (0,1) for r in rows)
        stocks=[]
        for code,price,previous,pct,volume,status in rows:
            if not status or not volume:continue
            assert volume>0 and price>0 and previous>0 and abs(100*(price/previous-1)-pct)<=.000051
            stocks.append(dict(code=code,pctChange=pct,tradeDate=day))
        panel.append(dict(date=day,historicalOnly=True,source='FREE_DATA_v0 沪深未复权日线（回溯名册，不含北交所）',
                          universeSize=len(rows),stocks=stocks))
    print(json.dumps(panel,separators=(',',':')))
    sys.exit()


def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    panel=json.loads(Path(sys.argv[2]).read_bytes())
    assert [s['date'] for s in panel]==days
    views=[]
    url=base+'/api/research/observed-regime'
    for width in [1440,390]:
        page,bench,button=open_observation(browser,base,token,width)
        for snap in panel:
            stocks=snap['stocks']
            excluded=[x for x in stocks if abs(x['pctChange'])>100]
            changes=[x['pctChange'] for x in stocks if abs(x['pctChange'])<=100]
            assert len(excluded)==int(snap['date']=='2025-04-08')
            downs=[x for x in changes if x<0]
            up=sum(x>0 for x in changes)
            n=len(changes)
            total=snap['universeSize']
            expected=reference(changes,total)
            raw=json.dumps(dict(snapshot=snap),separators=(',',':')).encode()
            assert len(raw)<1024*1024
            bench.get_by_label('市场观测证据',exact=True).set_input_files(dict(name=snap['date']+'.json',mimeType='application/json',buffer=raw))
            with page.expect_response(url) as response:
                button.tap() if width==390 else button.click()
            r=response.value
            assert r.request.post_data_json==dict(snapshot=snap)
            result=r.json()
            a=result['analysis']
            b=a['breadth']
            assert result['ok'] and not result['verifiedLive'] and a['historicalOnly'] and not a['usable']
            assert a['regime'] is a['weights'] is None and not b['decisionUsable'] and b['qualifiedObserved']==0
            assert b['invalid']==len(excluded)
            assert (b['observed'],b['universeSize'],b['up'],b['down'],b['flat'])==(n,total,up,len(downs),n-up-len(downs))
            assert all(math.isclose(b['distribution'][k],v,abs_tol=1e-10) for k,v in expected.items())
            expect(bench).to_contain_text('导入历史样本涨跌分布')
            expect(bench).to_contain_text(snap['date'])
            expect(bench).to_contain_text(snap['source'])
            expect(bench).to_contain_text('不参与判断或评分')
            expect(bench).to_contain_text(f'{up} / {len(downs)}')
            for key,label in [('limitUp','样本涨停'),('limitDown','样本跌停')]:
                assert b[key] is None and b[key+'FlagObserved']==0
                expect(bench.locator('.fy-metric').filter(has_text=label).locator('strong')).to_have_text(f'未判定（标记 0 / {n}）')
            labels=verify_distribution(bench,expected)
            if excluded:
                expect(bench).to_contain_text('603257 386.8421%')
                assert b['outsideRange']==[dict(code=x['code'],pctChange=x['pctChange']) for x in excluded]
            else:expect(bench).not_to_contain_text('超出统计区间')
            views.append(dict(width=width,day=snap['date'],total=total,observed=n,excluded=excluded,down=len(downs),up=up,
                              limits={k:b[k] for k in ('limitUp','limitDown','limitUpFlagObserved','limitDownFlagObserved')},
                              inputSHA256=hashlib.sha256(raw).hexdigest(),display=labels,qualified=0,distribution=expected))
            print(width,snap['date'],n,len(downs),flush=True)
        page.close()
    assert not events.read_text()
    return dict(source=panel[0]['source'],views=views,physicalDevice=False,notifications=0,historicalOnly=True,
                scope='回溯日线按各交易日名册统计，缺首次可知时点，不作为全市场或策略失效证明')


if __name__=='__main__':
    from verify_distribution import open_observation,reference,verify_distribution
    from verify_pages85 import prepare,local_pair,main,expect
    main(verify,prepare)
