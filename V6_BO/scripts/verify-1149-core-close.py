"""One isolated server, one close scan, one 40-card matrix, two roles. No cross-run filling."""
import hashlib,json,os,runpy,time,shutil,datetime
from pathlib import Path
from verify_pages85 import prepare,wait_for_scan,main,local_pair

here=Path(__file__).resolve().parent
matrix=runpy.run_path(str(here/'verify-card-pass.py'))['verify']
scan_pages=runpy.run_path(str(here/'verify-two-scan-routes.py'))['verify']

def setup(launch):
    start=prepare(launch)
    def with_journal(root,*args,**kwargs):
        if os.environ.get('FAYO_CLOSE_RADAR_DIR'):
            source=Path(os.environ['FAYO_CLOSE_RADAR_DIR'])
            day=datetime.date.fromisoformat(source.name).isoformat()
            assert day==source.name and source.is_absolute() and not source.is_symlink()
            assert not any(x.is_symlink() for x in source.rglob('*'))
            shutil.copytree(source,root/'data/signal-evidence'/day)
        return start(root,*args,**kwargs)
    return with_journal


def verify(browser,base,password,root):
    pair=local_pair(browser,base,password)
    editor,viewer,token,_,_,headers=pair
    state=wait_for_scan(editor,base,token)
    meta=state['closeScan']
    day=meta['day']
    source=Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')
    summary=json.loads(source.read_bytes())['summary']
    assert summary['usable'] and summary['date']==day
    assert summary['observed']==meta['counts']['observed']
    radar=state.get('opportunityRadar') or {}
    if os.environ.get('FAYO_CLOSE_RADAR_DIR'):
        assert Path(os.environ['FAYO_CLOSE_RADAR_DIR']).name==day==radar['day']
    margin=state.get('external',{}).get('items',{}).get('margin') or {}
    events=root/'wash-events'
    events.write_text('')
    news={}
    if os.environ.get('FAYO_CHECK_PUBLIC_NEWS')=='1':
        refresh=editor.request.post(base+'/api/refresh',headers=headers,data={'module':'news'},timeout=45000)
        news['accepted']=refresh.ok and refresh.json().get('ok') is True
        if news['accepted']:
            for _ in range(45):
                reply=editor.request.get(base+'/api/stock-news-risk?code=600884',headers=headers)
                cov=reply.json().get('coverage') or {}
                news.update({k:cov.get(k) for k in ('checkedAt','validUntil','columnsComplete')})
                if news['checkedAt']:break
                time.sleep(.3)
    assert not events.read_text()
    from urllib.parse import urlsplit
    from collections import Counter
    responses=[]
    def collect(response):
        if urlsplit(response.url).path=='/api/research/strategy36' and response.request.method=='GET':
            responses.append(response)
    editor.on('response',collect)
    checked=matrix(browser,base,password,root,pair=pair)
    editor.remove_listener('response',collect)
    rules={}
    for resp in responses:
        if not resp.ok:continue
        raw=resp.json()
        result=raw['result']
        if result.get('code')!='600884' or not result.get('originalHistory'):continue
        assert raw['closeSnapshotId']==checked['snapshot'] and result['tradeDate']==day
        assert result['retrospective'] and result['researchOnly']
        assert all(result[k] is False for k in ('canTrade','canNotify','canTrain'))
        rows=result['evaluations']
        assert len(rows)==len({r['id'] for r in rows})==36
        rules={k:result[k] for k in ('code','tradeDate','originalHistory','matched','inputHash','configHash','retrospective','canTrade','canTrain','canNotify')}
        rules.update(snapshot=raw['closeSnapshotId'],statuses=dict(Counter(r['status'] for r in rows)),
                     measures={k:result['evidence'][k] for k in ('price','volumeShares','historyVolumeShares','volumeComparison','quoteAt','receivedAt')})
    print(day,checked['totals'],flush=True)
    editor.set_viewport_size(dict(width=1440,height=900))
    editor.goto('about:blank')
    detail=scan_pages(browser,base,password,root,pair=pair)
    assert checked['snapshot']==detail['snapshot']==meta['snapshotId']
    assert not events.read_text()
    return dict(checked,ruleReceipt=rules,productScan=detail,publicNewsRefresh=news,
                independentRadar={k:radar.get(k) for k in ('day','status','total')},
                margin={k:margin.get(k) for k in ('date','receivedAt','note','partial','sourceQuoteAt')},
                breadthSha256=hashlib.sha256(source.read_bytes()).hexdigest(),
                breadth={k:summary[k] for k in ('observed','universeSize','up','flat','down','decisionUsable','fullMarketVerified')})

def replay_matrix(iso):
    """Rerun only the card matrix against retained inputs. Never refresh news on a historical clock."""
    from verify_momentum200 import replay_at
    start=datetime.datetime.fromisoformat(iso)
    assert start.utcoffset()==datetime.timedelta(hours=8) and start.hour>=15
    at=int(start.timestamp()*1000)
    origin=time.time_ns()//1000000
    assert at<origin and not os.environ.get('FAYO_CHECK_PUBLIC_NEWS')
    def exercise(browser,base,password,root):
        pair=local_pair(browser,base,password)
        clock=(root/'replay.cjs').read_text()
        for page in pair[:2]:
            page.add_init_script('(()=>{'+clock.replace('global.Date','globalThis.Date')+'})();')
        state=wait_for_scan(pair[0],base,pair[2])
        radar=state.get('opportunityRadar') or {}
        assert state['closeScan']['day']==start.date().isoformat()
        if os.environ.get('FAYO_CLOSE_RADAR_DIR'):
            assert Path(os.environ['FAYO_CLOSE_RADAR_DIR']).name==radar['day']==state['closeScan']['day']
        if os.environ.get('FAYO_REPLAY_RANKS')=='1':
            result=scan_pages(browser,base,password,root,pair=pair,batch_read=True)
            assert result['snapshot']==state['closeScan']['snapshotId']
            return dict(result,archiveReplay=iso,batchRead=True,live=False)
        result=matrix(browser,base,password,root,pair=pair)
        assert result['snapshot']==state['closeScan']['snapshotId']
        return dict(result,archiveReplay=iso,live=False,physicalDevice=False,
                    radar={k:radar.get(k) for k in ('day','status','total')})
    main(exercise,lambda original:replay_at(original,at,setup,origin_ms=origin))

if __name__=='__main__':
    if os.environ.get('FAYO_MATRIX_REPLAY_AT'):replay_matrix(os.environ['FAYO_MATRIX_REPLAY_AT'])
    else:main(verify,setup)
