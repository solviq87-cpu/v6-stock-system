"""C22. Original isolated server, retained close roster and daily bars, no network stubs."""
from verify_pages85 import main,local_pair,expect
import hashlib,json,os,time,shutil
from pathlib import Path

def prepare(launch):
    def start(root,*args,**kwargs):
        # Existing recovery format. The quote archive supplies names and symbols
        # only. Prices for the study all come from the original single THS file.
        archive=json.loads(Path(os.environ['FAYO_SCORE_ROSTER']).read_bytes())['snapshot']
        rows=archive['stocks']
        receipt=dict(at=max(r['receivedAt'] for r in rows),rows=rows)
        (root/'stocks_snapshot.json').write_text(json.dumps(receipt,ensure_ascii=False))
        cache=root/'.kline_cache'
        cache.mkdir()
        shutil.copyfile(os.environ['FAYO_SCORE_DAILY'],cache/'600884.json')
        return launch(root,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    return exercise(browser,base,password,root,False)

def exercise(browser,base,password,root,archive):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    if archive:
        from verify_pages85 import wait_for_scan
        meta=wait_for_scan(editor,base,token)['closeScan']
        files=sorted(Path(os.environ['V6_CLOSE_HISTORY_DIR'].split(os.pathsep)[0]).glob('*.json'))
    else:
        files=[root/'.kline_cache/600884.json']
    prices={}
    hashes={}
    hits=derived=0
    for file in files:
        raw=file.read_bytes()
        hashes[file.stem]=hashlib.sha256(raw).hexdigest()
        doc=json.loads(raw)
        history=doc.get('history',doc)
        assert history['code']==file.stem and history['src']=='ths' and history['amountMethod']=='reported'
        assert history['adjust']=='qfq' and all(b['amount']>0 for b in history['rows'])
        rows=history['rows'][:]
        if 'head' in doc:
            wire=doc['head']['raw']
            x=json.loads(wire[wire.index('(')+1:wire.rindex(')')])['items']
            assert x['5']==file.stem and x['stockStatus']=='闭市'
            rows.append(dict(date=x['updateTime'][:10],close=float(x['10'])))
            derived+=1
        if archive:assert rows[-1]['date']==meta['day']
        prices[file.stem]={a['date']:(b['date'],round(100*(b['close']/a['close']-1),2)) for a,b in zip(rows,rows[1:])}
        hits+=sum(prices[file.stem][r['date']][1]>=5 for r in rows[-40:-1])
    headers={'Origin':base,'Authorization':'Bearer '+token}
    api=base+'/api/backtest'
    saved=api+'/result'
    response=editor.request.post(api,headers=headers,data={'action':'stop'})
    assert response.status==400 and response.json().get('pending') is None
    assert editor.request.post(api+'?action=stop',headers=headers,data={}).status==400
    first=editor.request.get(saved,headers=headers).json()
    assert first['empty'] and not first['pending']
    views=[]
    run=None
    for page,key,role,width,route in [(editor,token,'edit',1440,'/'),(viewer,visitor,'view',390,'/m')]:
        page.set_default_timeout(14000)
        page.set_viewport_size(dict(width=width,height=900))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        errors=[]
        requests=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:requests.append(r.url.split('?')[0]))
        page.goto(base+route,wait_until='domcontentloaded')
        scope=page.locator('.desk-side' if width==1440 else '#sideDrawer')
        if width==390:page.locator('#menuBtn').click()
        menu=scope.locator('.dgroup').filter(has=page.locator('[data-anchor="card-C22"]'))
        if menu.locator(".dgroup-head").get_attribute("aria-expanded")!="true":menu.locator('.dgroup-head').click()
        menu.locator('[data-anchor="card-C22"]').click()
        card=page.locator('#card-C22')
        load=card.locator('[data-card-load="C22"]')
        start=card.get_by_role('button',name='启动历史评分检验')
        cancel=card.get_by_role('button',name='停止等待结果')
        with page.expect_response(lambda r:r.url==saved) as result:
            load.click()
        initial=result.value.json()
        print(role,'read',initial.get('runId'),flush=True)
        assert requests.count(api)==0 and requests.count(saved)==1
        assert await_stop(page)=='WAIT_ONLY' and requests.count(api)==0
        if role=='edit':
            assert initial['empty']
            expect(start).to_be_enabled()
            with page.expect_response(lambda r:r.url==api) as posted:
                start.click()
            run=posted.value.json()['runId']
            cancel.click()
            expect(card).to_contain_text('后台任务状态需另行查询。 · 任务 '+run)
            for _ in range(60):
                data=page.request.get(saved,headers=headers).json()
                if not data['pending']:break
                time.sleep(.5)
            print('result',data.get('总样本'),data.get('error'),flush=True)
            assert data['runId']==run and not data['pending'] and data['总样本']>0
            assert data['股票数']==len(files) and len(data['明细样本'])==30
            if archive:
                source=data['inputQuality']['archive']
                assert source['snapshotId']==meta['snapshotId'] and source['sessionCloses']==derived
                assert source['verifiedHistories']==len(files) and not source['insufficient']
            else:assert data['inputQuality'].get('archive') is None
            assert hits==sum(b['事件数'] for b in data['分数段命中率'].values())
            for detail in data['明细样本']:
                assert prices[detail['code']][detail['date']]==(detail['nextDate'],detail['nextPct'])
            assert sum(b['样本数'] for b in data['分数段命中率'].values())==data['总样本']
            assert data['股票数']*39==data['总样本']+data['unknownOutcomeCount']
            card.get_by_role('button',name='读取已保存结果').click()
        else:
            expect(start).to_be_disabled()
            assert initial['runId']==run and initial['总样本']==data['总样本']
            assert base+'/api/research/paper-account' not in requests
        for text in [run,str(data['总样本']),data['inputQuality']['scoreVersion']]:
            expect(card).to_contain_text(text)
        details=card.locator('[data-score-samples]')
        details.locator('summary').first.click()
        entries=details.locator(':scope > details')
        expect(entries).to_have_count(30)
        entries.first.locator('summary').first.click()
        for value in (data['明细样本'][0]['code'],'ths','qfq',data['明细样本'][0]['nextDate']):
            expect(entries.first).to_contain_text(value)
        assert requests.count(api)==int(role=='edit') and not errors,errors
        assert card.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
        if archive:
            expect(card).to_contain_text(str(derived)+' 只末根为同花顺盘后快照')
            page.locator('#searchBtn').click()
            page.locator('#searchInput').fill('600884')
            replies=[]
            page.on('response',lambda r:replies.append(r) if '/api/' in r.url and 'snapshot=' in r.url else None)
            page.locator('#searchResults [data-stock]').filter(has_text='600884').first.click()
            expect(page.locator('#kMeta')).to_contain_text('同花顺盘后快照',timeout=15000)
            expect(page.locator('#stockMeta')).to_contain_text(meta['snapshotId'])
            expect(page.locator('#chartReadout')).to_contain_text('9.84')
            checks={r.url.split('?')[0].split('/')[-1]:r.json() for r in replies if 'snapshot='+meta['snapshotId'] in r.url}
            assert {'analyze','kline','kline-marks'}<=checks.keys() and not errors
            chart=checks['kline']
            assert chart['historicalOnly'] and not chart['canNotify'] and not chart['canTrade']
            assert chart['closeSnapshotId']==meta['snapshotId']
            last=chart['rows'][-1]
            assert (last['date'],last['close'],last['volumeShares'],last['amountYuan'])==(meta['day'],9.84,22578198,221017650)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        views.append(dict(role=role,width=width,route=route,runId=run,samples=data['总样本'],posts=requests.count(api),
                          viewerPrivateReads=0 if role=='view' else None,waitStopped=role=='edit',stoppedId=run if role=='edit' else None,fits=True))
    assert not events.read_text()
    inputs=dict(archive=source,hashes=hashes,stock='600884',lastPrice=9.84) if archive else dict(code=history['code'],day=history['rows'][-1]['date'],observedAt=history['receivedAt'],source=history['src'],basis=history['adjust'],historyHash=hashlib.sha256(raw).hexdigest())
    return dict(**inputs,eventsChecked=hits,detailsChecked=len(data['明细样本']),runId=run,scoreVersion=data['inputQuality']['scoreVersion'],
                stocks=data['股票数'],samples=data['总样本'],unknown=data['unknownOutcomeCount'],bands=data['分数段命中率'],
                views=views,legacyStopStatus=response.status,physicalDevice=False,pushCalls=0)

def await_stop(page):
    return page.evaluate("async()=> (await TianShuAPI.research.backtest('stop')).error?.code")

if __name__=='__main__':
    if os.environ.get('FAYO_DATA_ROOT') and not os.environ.get('FAYO_SCORE_DAILY'):
        from verify_pages85 import prepare as close_prepare
        main(lambda *args:exercise(*args,True),close_prepare)
    else:main(verify,prepare)
