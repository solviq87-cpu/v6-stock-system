"""C06 drawer. Two real sources. Injected faults count only as rejection checks."""
import hashlib,json,re,shutil,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect
sources={'688008':'page88/688008.json','600276':'ths-close/600276.json'}

def prepare(launch):
    def start(root,*args,**kwargs):
        rows=json.loads((Path(sys.argv[2])/'fayo-history/2026-12-21.json').read_bytes())['snapshot']['stocks']
        (root/'stocks_snapshot.json').write_text(json.dumps(dict(at=max(r['receivedAt'] for r in rows),rows=rows)))
        cache=root/'.kline_cache'
        cache.mkdir()
        for code,path in sources.items():
            shutil.copyfile(Path(sys.argv[2])/path,cache/(code+'.json'))
        return launch(root,*args,**kwargs)
    return start


def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    views=[]
    errors=[]
    expect.set_options(timeout=16000)
    for page,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.on('pageerror',lambda e:errors.append(str(e)))
        for code,path in sources.items():
            raw=(Path(sys.argv[2])/path).read_bytes()
            original=json.loads(raw)
            assert original['code']==code
            if not views or views[-1]['role']!=role:page.goto(base+'/nova/index.html#/pulse/stock',wait_until='domcontentloaded')
            page.get_by_role('button',name='查找证券',exact=True).click()
            dlg=page.get_by_role('dialog',name='全局搜索')
            with page.expect_response(lambda r:'/api/search?q='+code in r.url):
                dlg.get_by_role('searchbox').fill(code)
            def bars(r):return '/api/kline?' in r.url and code in r.url and 'n=240' in r.url
            with page.expect_response(bars) as reply:
                dlg.get_by_role('button',name=re.compile(code+'$')).first.click()
            first=reply.value.json()
            print(role,code,len(first.get('rows',[])),first.get('nextEnd'),first.get('error'),flush=True)
            drawer=page.get_by_role('dialog',name='股票研究面板')
            label=drawer.locator('.fy-chart-provenance')
            more=drawer.get_by_role('button',name='加载更早的历史')
            retry=drawer.get_by_role('button',name='重试当前周期')
            proof=dict(code=code,role=role,width=page.viewport_size['width'],sha256=hashlib.sha256(raw).hexdigest())
            rows=first['rows']
            if code=='688008':
                cursor=rows[0]['date'].replace('-','')
                assert len(rows)==240 and first['hasMore'] is True and first['nextEnd']==cursor
                expect(label).to_contain_text('更早记录截止 '+cursor+'（不含）')
                proof['first']=label.inner_text()
                faults=[]
                for fault in ['offline','badCursor','missingFlag','version']:
                    def change(route):
                        assert 'end='+cursor in route.request.url
                        if fault=='offline':return route.abort('internetdisconnected')
                        res=route.fetch()
                        data=res.json()
                        if fault=='badCursor':data['nextEnd']=cursor
                        if fault=='missingFlag':del data['hasMore']
                        if fault=='version':data['continuity']['through']='0'*64
                        route.fulfill(response=res,json=data)
                    page.route('**/api/kline?*end=*',change,times=1)
                    with page.expect_request(bars):
                        (more if not faults else retry).click()
                    if fault!='offline':
                        expect(drawer).to_contain_text('历史日线版本' if fault=='version' else '分页游标与当前记录不一致')
                    expect(retry).to_be_visible()
                    expect(label).to_contain_text(cursor)
                    faults.append(fault)
                with page.expect_response(bars) as prev:retry.click()
                second=prev.value.json()
                assert 'end='+cursor in prev.value.url and len(second['rows'])==10
                assert second['continuity']['through']==first['continuity']['preceding']
                assert second['rows'][-1]['date']<rows[0]['date']
                proof.update(faults=faults,cursor=cursor,link=second['continuity']['through'],pages=[240,10])
                rows=second['rows']+rows
            else:second=first
            assert second['hasMore'] is False and second['nextEnd'] is None
            expect(label).to_contain_text('已到当前档案起点')
            expect(more).to_have_count(0)
            expect(retry).to_have_count(0)
            method=original['amountMethod']
            assert first['dataQuality']['amountMethod']==second['dataQuality']['amountMethod']==method
            expect(label).to_contain_text('收盘价乘股数估算' if code=='688008' else '来源实报')
            for row,bar in zip(rows,original['rows'],strict=True):
                assert row['date']==bar['date'] and row['volumeShares']==bar['reportedVolumeShares']
                assert row['volume']==bar['reportedVolumeShares']/100 and row['volumeUnit']=='lots'
                assert row['amount']==bar['amount']
            plot=drawer.locator('[data-chart-period="day"] .fy-candle-inspector')
            expect(plot).to_be_visible()
            points=plot.evaluate("""host=>{
                const input=host.querySelector('input[type=range]'),points=[];
                for(let i=0;i<=Number(input.max);i++){
                    input.value=i;input.dispatchEvent(new Event('input',{bubbles:true}));
                    points.push([host.querySelector('.fy-candle-date').textContent,
                        host.querySelector('[data-candle-field=shares] strong').textContent.replaceAll(',',''),
                        host.querySelector('[data-candle-receipt]').textContent.replaceAll(',','')]);
                }
                return points;
            }""")
            print('visible',len(points),points[0],points[-1],flush=True)
            for (date,volume,amount),bar in zip(points,rows,strict=True):
                assert date==bar['date'] and volume==str(bar['volumeShares'])+' 股（原报）'
                assert ('收盘价乘量估算成交额' if code=='688008' else '供应商成交额') in amount
                assert abs(float(amount.split()[-2])-bar['amount'])<.00001
            zero=[point for point,bar in zip(points,rows,strict=True) if bar['amount']==0]
            if zero:
                assert all(bar['volumeShares']==0 and bar['amountYuan']==0 and bar['amountStatus']=='reported'
                           for bar in rows if bar['amount']==0)
                proof['zeroReadouts']=zero
            proof.update(last=label.inner_text(),points=len(points),firstBar=points[0],lastBar=points[-1],
                         checked=hashlib.sha256(json.dumps(points).encode()).hexdigest())
            views.append(proof)
            drawer.get_by_role('button',name='关闭股票研究面板').click()
            expect(drawer).not_to_be_visible()
    assert not errors and not events.read_text(),errors
    return dict(views=views,notifications=0,physicalDevice=False)
if __name__=='__main__':main(verify,prepare)
