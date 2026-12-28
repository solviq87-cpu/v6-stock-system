"""Optional SYS11 phase of verify-1149-next-session. No server launch, timer override or POST refresh."""
import datetime as dt
import hashlib
import json
import shutil
import subprocess
import time

from playwright.sync_api import expect


def digest(data):
    return hashlib.sha256(data).hexdigest()


def file_bytes(path):
    if path.is_symlink() or not path.is_file():
        return None
    return path.read_bytes()


def snapshot(root,day,closed,until):
    raw=file_bytes(root/'stocks_snapshot.json')
    if not raw:return None
    value=json.loads(raw)
    at=value['at']
    if not closed<at<=until:return None
    # Reuse the application's JS serialization, in particular for binary fractions.
    subprocess.run(['node','-e',"""
      const s=JSON.parse(require('fs').readFileSync(0));
      const v=require('./src/server/market-snapshot-runtime').snapshotVersionOf(s);
      if(v!==s.snapshotVersion)process.exit(1)
    """],cwd=root,input=raw,timeout=15,check=True)
    rows=value['rows']
    roster=json.loads((root/'data/exchange-roster'/day/'roster.json').read_bytes())
    codes=[r['code'] for r in rows]
    if (not codes or roster['day']!=day or sorted(codes)!=sorted(roster['securities']) or
        any(r['tradeDate']!=day or not 0<r['quoteAt']<=r['receivedAt']<=at for r in rows)):
        raise ValueError('名册或行情时点不符')
    return raw,dict(at=at,version=value['snapshotVersion'],sha256=digest(raw),rows=len(rows),
                    receivedAfterClose=sum(r['receivedAt']>closed for r in rows))


def tracking(folder,closed,until):
    # Only count a public event advanced by a new provider tick while both pages were absent.
    records=[]
    for path in folder.rglob('*.json'):
        raw=file_bytes(path)
        if not raw:continue
        item=json.loads(raw)
        row=item.get('evidence',{}).get('inputs',{}).get('metrics',{}).get('opportunityRadar')
        if not row or row.get('publicMarketDiscovery') is not True:continue
        quote=row.get('lastAcceptedQuoteAt')
        if (row.get('revision',0)>1 and isinstance(quote,int) and
            closed<quote<=item['recordedAt']<=until):
            records.append(dict(code=row['code'],revision=row['revision'],quoteAt=quote,
                                recordedAt=item['recordedAt'],sha256=digest(raw)))
    return sorted(records,key=lambda r:r['recordedAt'])


def review_file(root,day,closed,now,zone):
    raw=file_bytes(root/'review.json')
    if not raw:return None
    review=json.loads(raw)
    if review.get('date')!=day.replace('-','') or not review.get('items'):return None
    stamp=dt.datetime.strptime(day+' '+review['time'],'%Y-%m-%d %H:%M:%S').replace(tzinfo=zone)
    at=int(stamp.timestamp()*1000)
    if stamp.hour<15 or not closed<at<=now:return None
    return raw,dict(at=at,time=review['time'],sha256=digest(raw),items=len(review['items']),codes=[r['code'] for r in review['items']])


def read_pair(pw,probe,base,password,day,after=False):
    """Open two fresh product contexts. Close the whole browser before returning."""
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
    try:
        pages=[]
        for width in [1440,390]:
            page=browser.new_page(viewport=dict(width=width,height=920),service_workers='block',
                                  has_touch=width==390,is_mobile=width==390)
            page.set_default_timeout(12000)
            pages.append(page)
        token=probe['local_edit_session'](pages[0],base,password)
        views=[]
        for page in pages:
            width=page.viewport_size['width']
            probe['prepare_local_page'](page,token)
            with page.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state' and r.request.method=='GET') as request:
                page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
            state=request.value.json()
            if state.get('sessionRole')!='edit':raise ValueError('未获编辑权限')
            expect(page.locator('#identityName')).to_contain_text('当前会话')
            a=state.get('marketAcquisition') or {}
            review=state.get('review') or {}
            row=dict(width=width,at=probe['clock'](),version=a.get('snapshotVersion'),
                     snapshotAt=a.get('stockSnapshotAt'),startedAt=a.get('startedAt'),
                     publishedAt=a.get('publishedAt'),reviewDay=review.get('date'),reviewTime=review.get('time'))
            panel=page.locator('#refreshDrawer [data-batch-timing]')
            if panel.count()==1 and after:
                row['renderedVersion']=panel.get_attribute('data-batch-timing')
                try:
                    page.locator('#refreshCapsule').click()
                    panel.locator('summary').click()
                    timing=panel.locator('p').first
                    expect(timing).to_be_visible()
                    row['renderedTime']=timing.inner_text()
                except Exception as e:
                    row['timingError']=type(e).__name__
                if page.locator('#refreshDrawer.open').count():
                    page.keyboard.press("Escape")
            if after:
                try:
                    page.locator('#card-C37 [data-go=review]').click()
                    page.locator('#reviewDay').fill(day)
                    page.locator('#readReview').click()
                    first=page.locator('#closeReport .list-item').first
                    expect(first).to_contain_text(day+' · ',timeout=18000)
                    expect(first).to_be_visible()
                    row['reviewCaption']=first.inner_text()
                    lines=page.locator('#closeReport .list-item').all_inner_texts()
                    row['renderedCodes']=[item['code'] for item in review.get('items',[])
                        if any(' · '+item['code']+' · ' in line for line in lines)]
                except Exception as e:
                    row['reviewError']=type(e).__name__
            views.append(row)
        if len(browser.contexts)!=2:raise RuntimeError('观察窗口数量异常')
        return views
    finally:
        browser.close()


def observe(pw,probe,proc,root,dest,base,password,stop):
    clock=probe['clock']
    day=stop.date().isoformat()
    # The 15:30 scheduled review can finish after 15:40 on cold history.
    cutoff=int(stop.replace(hour=16,minute=0).timestamp()*1000)
    end=int(stop.timestamp()*1000)
    if clock()>=end:raise ValueError('已错过连续交易观察')
    before=read_pair(pw,probe,base,password,day)
    closed=clock()
    if closed>=end:raise ValueError('离线前已结束连续交易')
    out={'day':day,'before':before,'closedAt':closed,'physicalDevice':False,'cutoff':cutoff,
         'gaps':['reopen','scan','tracking','review'],
         'scope':'same isolated server; two browser contexts; observations only'}
    def save():
        tmp=dest/'sys11.tmp'
        tmp.write_text(json.dumps(out,ensure_ascii=False,indent=2))
        tmp.replace(dest/'sys11.json')
    save()
    last_mtime=None
    file=root/'stocks_snapshot.json'
    while clock()<cutoff:
        if proc.poll() is not None:raise RuntimeError('原服务已退出')
        now=clock()
        if file.is_file() and (mtime:=file.stat().st_mtime_ns)!=last_mtime:
            last_mtime=mtime
            try:
                scan=snapshot(root,day,closed,min(now,end-1))
            except (KeyError,ValueError,TypeError,subprocess.SubprocessError) as e:
                out.setdefault('scanErrors',[]).append(dict(at=now,error=type(e).__name__))
                save()
                scan=None
            if scan:
                raw,out['scan']=scan
                (dest/'sys11-stocks.json').write_bytes(raw)
                save()
        new=review_file(root,day,closed,now,stop.tzinfo)
        if new:
            raw,out['review']=new
            (dest/'sys11-review.json').write_bytes(raw)
            save()
            break
        time.sleep(10)
    until=clock()
    out['observedThrough']=until
    out['tracking']=tracking(root/'data/signal-evidence',closed,min(until,end-1))
    save()
    if proc.poll() is not None:raise RuntimeError('重新打开前原服务已退出')
    out['after']=read_pair(pw,probe,base,password,day,after=True)
    out['gaps']=gaps(out,stop.tzinfo)
    save()


def gaps(out,zone):
    if [v['width'] for v in out.get('after',[])]!=[1440,390]:return ['reopen','scan','tracking','review']
    closed,until=out['closedAt'],out['observedThrough']
    scan=out.get('scan') or {}
    rv=out.get('review') or {}
    missing=[]
    stamp=dt.datetime.fromtimestamp(scan.get('at',0)/1000,zone).strftime('%Y-%m-%d %H:%M:%S.%f')[:-3]
    if not scan or not scan['receivedAfterClose'] or any(
        v['version']==scan['version'] for v in out['before']) or not all(
        v['version']==v.get('renderedVersion')==scan['version'] and
        '快照 '+stamp in v.get('renderedTime','') and v['snapshotAt']==scan['at'] and
        closed<(v['startedAt'] or 0)<=scan['at']<=(v['publishedAt'] or 0)<=until
        for v in out['after']):missing.append('scan')
    if not out.get('tracking'):missing.append('tracking')
    if not rv or not all(v.get('reviewCaption') and v['reviewDay']==out['day'].replace('-','') and
                         v['reviewTime']==rv['time'] and set(v.get('renderedCodes',[])).intersection(rv['codes'])
                         for v in out['after']):missing.append('review')
    return missing
