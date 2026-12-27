"""Collect original trading-session checks in a new local instance only.
No upstream account, snapshot import, alert destination or broker. Output is evidence, never sign-off.
"""
import argparse
import math
import hashlib
import datetime as dt
import re
import json
import os
from pathlib import Path
import runpy
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright

_launch=runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']


def launch(directory,*args,**kwargs):
    # The disposable owner has a pre-authorized device. No password-only fallback.
    owner=runpy.run_path(str(Path(__file__).with_name('verify_wash55.py')))['seed_owner'](directory)
    proc,_=_launch(directory,*args,restored=True,**kwargs)
    return proc,owner


ZONE=ZoneInfo('Asia/Shanghai')
POOLS={'FD182':'quant-picks','FD200':'auction-resonance','FD229':'intraday-strong'}
RECOMPUTE={'FD191':('quant','quant-picks'),'FD209':('auction','auction-resonance'),
           'FD238':('intraday','intraday-strong')}
IDS=['FN029','FD137',*POOLS,'SYS08','SYS12','MD14','MD15','MD16','MD36']


def session(at):
    stamp=dt.datetime.fromtimestamp(at/1000,ZONE)
    minute=stamp.hour*60+stamp.minute
    if stamp.weekday()<5:
        if 570<=minute<690: return stamp.date().isoformat(),'morning-continuous-window'
        if 780<=minute<897: return stamp.date().isoformat(),'afternoon-continuous-window'


def clock():
    return time.time_ns()//1000000


def counts(*values):
    return all(type(v) is int and v>=0 for v in values)


def scan_pressure(a):
    """Compare queue and compute time within one acquisition. No synthetic load."""
    cadence=a.get('cadence') or {}
    start,end=a['startedAt'],a['publishedAt']
    if (cadence.get('instantMaxAgeMs')!=15000 or cadence.get('baseMs')!=600000 or
            cadence.get('elapsedMs')!=end-start or a.get('errors')!=0): return
    samples=[]
    for t in a.get('batchTimings') or []:
        if t.get('returned')==0:continue
        p=t.get('pressure') or {}
        fields=[p.get(k) for k in ('activeResearch','waitingReads','backgroundActive','backgroundLimit','riskActive','riskLimit')]
        if not counts(*fields):return
        research,waiting,background,limit,risk,slots=fields
        if not (research<=background<=2 and limit in (1,2) and risk<=slots==1):return
        queued,work,done=(t.get(k) for k in ('enqueuedAt','workStartedAt','completedAt'))
        if (not counts(queued,work,done,t.get('returned')) or not start<=queued<=work<=done<=end or
                t.get('failed') or t.get('screening') not in ('read','quote-blocked','pending')):return
        read=t.get('strategyReadAt')
        if t['screening']=='read' and not (counts(read) and work<=read<=done):return
        samples.append(dict(waitMs=work-queued,workMs=done-work,backlog=bool(waiting and research),
                            receipt=t))
    if len(samples)!=a.get('batches') or not samples:return
    busy=[r for r in samples if r['backlog']]
    if not any(r['receipt']['screening']=='read' for r in busy):return
    return dict(batches=len(samples),backlogged=len(busy),maxWaitMs=max(r['waitMs'] for r in samples),
                maxBusyWaitMs=max(r['waitMs'] for r in busy),elapsedMs=end-start,
                withinBudget=cadence.get('withinBudget'),samples=samples)


def update_focus_evidence(result,periods,windows):
    """A rolling sample may forget a late pair. Keep the run-wide maximum."""
    found=result['evidence']
    for provider in ('eastmoney','tencent'):
        period=periods.get(provider) or {}
        t=period.get('timing') or {}
        gap=t.get('receivedGapMs') or {}
        maximum=gap.get('max')
        if counts(maximum) and maximum>10000:
            gaps=result.setdefault('focusOverruns',{})
            if maximum>gaps.get(provider,{}).get('maxMs',0):
                gaps[provider]=dict(maxMs=maximum,asOf=period.get('asOf'),pairs=gap.get('count'))
        empty=period.get('pairedEmpty')
        if counts(empty) and empty>result.get('emptyPairedWindow',{}).get('count',0):
            result['emptyPairedWindow']=dict(count=empty,batches=period.get('pairedBatches'),asOf=period.get('asOf'))
    if result.get('focusOverruns') or result.get('emptyPairedWindow') or not windows:
        found.pop('MD36',None)
    else:
        found['MD36']=windows


def inspect_market(state,diag,now):
    """Preserve denominators and failed checks, never extrapolate from one provider."""
    found={}
    expected=session(now)
    market=state.get('marketClock') or {}
    if not expected or not market.get('openDay') or not market.get('trading') or market.get('day')!=expected[0]:
        return found
    runtime=diag.get('focusRuntime') or {}
    if runtime.get('isolated') is not False:
        return found
    windows={}
    for provider,history in (diag.get('backoff',{}).get('focusQuotes') or {}).items():
        p=history.get('currentSession') or {}
        if provider not in ('eastmoney','tencent') or (p.get('day'),p.get('window'))!=expected: continue
        t=p.get('timing') or {}
        latest=p.get('latest') or {}
        if not latest or not t: continue
        gap,advance,delay=(t[k] for k in ['receivedGapMs','sourceAdvanceMs','receiveDelayMs'])
        if not (p['asOf']==history['asOf'] and p['asOf']<=p['readAt']<=runtime['readAt']<=now
                and session(p['asOf'])==expected and now-p['asOf']<=15000 and p['batches']>=2
                and counts(*[t[k] for k in ['withoutPrevious','reusedReceipt','abnormalOrder','sourceRepeated',
                    'received5To10','advancedReceived5To10','eligible','outsideSession','unverified']])
                and 0<latest['eligible15s']<=latest['auditable']<=latest['requested']<=p['requested']
                and t['eligible']+t['outsideSession']+t['unverified']==p['inWindow']
                and t['withoutPrevious']+t['reusedReceipt']+t['abnormalOrder']+gap['count']==t['eligible']
                and t['sourceRepeated']+advance['count']==gap['count'] and advance['count']==delay['count']
                and 0<t['advancedReceived5To10']<=min(t['received5To10'],advance['count'])
                and t['received5To10']<=gap['count'] and 0<gap['min']<=gap['max']<=10000 and gap['max']>=5000
                and 0<advance['min']<=advance['max'] and 0<=delay['min']<=delay['max']<=15000): continue
        windows[provider]=dict(timing=t,latest=latest,at=p['asOf'],requested=p['requested'],batches=p['batches'])
    if windows: found['MD36']=windows
    a=state.get('marketAcquisition') or {}
    c=a.get('captureSession') or {}
    l=a.get('listings') or {}
    if not (re.fullmatch('[a-f0-9]{64}',a.get('snapshotVersion') or '') and c.get('status')=='continuous' and l.get('day')==expected[0] and
            c['startWindow']==c['endWindow']==expected[1] and re.fullmatch('[a-f0-9]{64}',a.get('rosterSha256') or '') and
            l['receivedAt']<=a['startedAt']<=a['publishedAt']<=now and session(a['startedAt'])==expected
            and now-a['publishedAt']<=600000 and l['expected']>0 and l['covered']+l['missing']==l['expected']): return found
    ref={k:a[k] for k in ['snapshotVersion','rosterSha256','publishedAt']}
    dash=state.get('dashboard') or {}
    snapshot_at=a.get('stockSnapshotAt')
    if (counts(snapshot_at) and a['startedAt']<=snapshot_at<=a['publishedAt'] and
            dash.get('snapshotVersion')==a['snapshotVersion'] and dash.get('observedAt')==snapshot_at):
        found['FD137']=dict(ref,observedAt=snapshot_at)
    b,q,s=a.get('base10m'),a.get('rosterQuality'),a.get('sourceComparison')
    n=l['expected']
    if not (b and q and b['expected']==n and b['checkedAt']==a['publishedAt'] and b['maxAgeMs']==600000 and
            counts(b['eligible'],b['expired'],b['unverified'],q['outside'],q['conflict'],q['absent'],q['duplicate']) and
            b['eligible']+b['expired']+b['unverified']==n and q['absent']+q['duplicate']==l['missing']): return found
    pressure=scan_pressure(a)
    if pressure and 'FD137' in found:
        found['SYS08']=dict(ref,listings=l,cadence=a['cadence'],quality=q,base10m=b)
        found['SYS12']=dict(ref,**pressure)
    found['MD16']=dict(ref,listings=l,base10m=b,quality=q,captureSession=c,cadence=a['cadence'])
    if (s and counts(s['absent'],s['returned'],b['primaryEligible'],b['backupRecovered']) and
        s['absent']+s['returned']==n and b['primaryEligible']+b['backupRecovered']<=b['eligible']):
        found['MD15']=dict(ref,expected=n,source=s,base10m=b)
        pages={}
        repaired=[]
        for t in a.get('batchTimings') or []:
            page=t.get('page')
            if t.get('provider')!='eastmoney' or not counts(page) or not 1<=page<=60: continue
            start,end=t.get('startedAt'),t.get('attemptEndedAt')
            if not counts(start,end) or not a['startedAt']<=start<=end<=a['publishedAt']: continue
            if not t.get('repairRound'):
                pages[page]=t
                continue
            prior=pages.get(page)
            new,used=t.get('newSymbols'),t.get('recoveredAtPublication')
            if (prior and prior['attemptEndedAt']<=start and t['repairRound'] in (1,2) and
                    t.get('outcome')=='returned' and counts(new,used,t.get('returned')) and
                    0<used<=new<=t['returned']<=100):
                repaired.append(dict(initial=prior,repair=t))
        if repaired and sum(r['repair']['recoveredAtPublication'] for r in repaired)<=b['primaryEligible']:
            found['MD14']=dict(ref,expected=n,source=s,base10m=b,pages=repaired)
    return found


def pool_quote_issue(row,stamp,now):
    if not isinstance(row,dict):return 'invalid'
    proof=row.get('currentCardObservation')
    if proof is None:return 'missing'
    if not isinstance(proof,dict):return 'invalid'
    q=proof.get('quote')
    if q is None:return 'missing'
    if not isinstance(q,dict):return 'invalid'
    if proof.get('snapshotVersion')!=stamp['snapshotVersion']:return 'differentVersion'
    if not counts(q.get('quoteAt')):return 'invalid'
    if q['quoteAt']>now:return 'future'
    if now-q['quoteAt']>15000:return 'expired'
    if any(q.get(k) for k in ('sourceConflict','quoteSourceConflict','stale','simulated','missingReason')):
        return 'disputed'
    if not (isinstance(q.get('code'),str) and re.fullmatch('[0-9]{6}',q['code']) and q['code']==row.get('code')
            and type(q.get('price')) in (float,int) and math.isfinite(q['price']) and q['price']>0
            and counts(q.get('receivedAt'),q.get('publishedAt'),proof.get('publishedAt'))
            and isinstance(q.get('quoteSource'),str) and q['quoteSource'].strip()
            and q.get('quoteStatus')=='recent-unverified' and q.get('canTrade') is q.get('canNotify') is False
            and q.get('priceBasis') in (None,'unadjusted') and not q.get('verifiedLive')):return 'invalid'
    if not proof.get('snapshotVersion') or not (proof['publishedAt']==q['publishedAt']==
            stamp.get('stockSnapshotAt',stamp['publishedAt'])<=stamp['publishedAt']):return 'differentPublication'
    if not q['quoteAt']<=q['receivedAt']<=q['publishedAt']<=now:return 'invalidClock'
    current=session(now)
    if not current or q.get('tradeDate')!=current[0] or session(q['quoteAt'])!=current:return 'differentSession'


def pool_sample(payload,stamp,now):
    if not isinstance(payload,dict):return
    rows=payload.get('items')
    if (not session(now) or not isinstance(rows,list) or not rows or payload.get('marketFrozen')
            or payload.get('snapshotRetained') or payload.get('locked') or payload.get('ok') is False
            or payload.get('stockSnapshotVersion',stamp['snapshotVersion'])!=stamp['snapshotVersion']
            or payload.get('stockSnapshotAt',stamp.get('stockSnapshotAt',stamp['publishedAt']))!=
               stamp.get('stockSnapshotAt',stamp['publishedAt'])):return
    if any(pool_quote_issue(row,stamp,now) for row in rows) or len({r['code'] for r in rows})!=len(rows):return
    return dict(version=stamp['snapshotVersion'],rows=len(rows),at=now,
        quotes=[r['currentCardObservation']['quote'] for r in rows])


def matched_recompute(data,stamp,now,cards):
    """A partial, duplicated or expired screen is not proof of a matching batch."""
    sample=pool_sample(data,stamp,now)
    if not sample or len(cards)!=sample['rows'] or len({c['code'] for c in cards})!=len(cards):
        return None
    by_code={c['code']:c for c in cards}
    for row,q in zip(data['items'],sample['quotes']):
        card=by_code.get(row['code'])
        if (not card or card.get('visible') is not True or q.get('verifiedLive') is not False or q.get('priceBasis') not in (None,'unadjusted')
                or not isinstance(row.get('price'),(float,int)) or row['price']<=0
                or card['current']!=q['price'] or card['record']!=row['price']):
            return None
    return dict(sample,cards=cards)


def seed_roster(source,root,day):
    """Copy public exchange archives only. Rebuild membership offline before boot."""
    directory=root/'data'/'exchange-roster'
    for date in sorted(source.glob('????-??-??'),reverse=True):
        if date.name>day or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',date.name):continue
        if date.is_symlink():raise ValueError('无效名册目录')
        target=directory/date.name
        target.mkdir(parents=True)
        for path in [date/'roster.json',*date.glob('*.gz')]:
            if path.is_symlink() or not path.is_file():raise ValueError('无效名册归档')
            shutil.copyfile(path,target/path.name)
        manifest=json.loads((target/'roster.json').read_bytes())
        received=manifest.get('receivedAt') if isinstance(manifest,dict) else None
        if type(received) is not int or not 0<received<=clock():
            raise ValueError('名册接收时点无效')
        subprocess.run([sys.executable,'-I','-B',str(Path(__file__).with_name('exchange-roster.py')),
                        str(directory),'--verify-day',date.name],check=True,timeout=45,stdout=subprocess.DEVNULL)
        if date.name<day:break
    if not (directory/day/'roster.json').is_file():raise ValueError('缺少当日名册')


def storage_sample(read):
    # Observe failed collections even when no new version was published.
    report=read('system/readiness')['result']
    row=next((r for r in report['components'] if r['id']=='market-storage'),None)
    if row is None:return {'status':'unobserved'}
    sample={k:row.get(k) for k in ('status','reasonCodes','lastAttemptAt','lastCollectionSuccessAt',
        'lastSaveAttemptAt','lastSaveSuccessAt','lastFailureAt','pendingFetches','consecutiveFailures',
        'persistedVersion','consumerVersion','consumerKind','acceptedRows')}
    # Keep the market timer's observed deadline separate from collection
    # and persistence. Do not synthesize a timer from the snapshot time.
    plans=[r for r in report.get('callbackDeadlines') or []
           if r.get('layer')=='allMarket' and r.get('businessSuccessCertified') is False]
    if len(plans)==1:
        sample['allMarketCallback']={k:plans[0].get(k) for k in ('lastStartedAt','nextDueAt','status')}
    return sample


def shortline_screen(page,base,token,width,version):
    """After priority samples, read the original private pool once. No write or re-scan."""
    mobile=width==390
    view=page.context.browser.new_page(service_workers='block',viewport=dict(width=width,height=910),
                                       has_touch=mobile,is_mobile=mobile)
    try:
        view.set_default_timeout(15000)
        view.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        view.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        view.locator('[data-go=opp]:visible').first.click()
        from phoenix_pool_dom import pool_tab
        tab=pool_tab(view,'shortline')
        with view.expect_response(lambda r:r.url.split('?')[0]==base+'/api/shortline' and
                                  r.request.method=='GET',timeout=12000) as pending:
            tab.tap() if mobile else tab.click()
        response=pending.value
        assert response.ok and 'no-store' in response.headers.get('cache-control','')
        data=response.json()
        screening=data.get('screening') or {}
        rows=data.get('candidates')
        if not rows or screening.get('snapshotVersion')!=version:return None
        assert not data.get('marketFrozen') and not data.get('snapshotRetained')
        assert screening['bound'] is True and screening['source'] in ('candidatePool','preselect')
        assert screening['qualified']==len(rows)+screening['truncated']
        assert screening['submitted']==screening['qualified']+screening['unjudged']+screening['excluded']
        assert len(rows)==len({r['code'] for r in rows})<=10
        view.locator('#poolList .face-quote .cd').first.wait_for()
        visible=view.locator('#poolList .face-quote').evaluate_all("""nodes=>nodes.map(n=>
          ['.cd','.pr','.pc'].map(k=>n.querySelector(k).innerText.trim()).concat(n.innerText.includes('入选时行情')))""")
        now=clock()
        assert len(visible)==len(rows) and session(now) and session(now)==session(data['generatedAt'])
        out=[]
        for row,shown in zip(rows,visible):
            assert row['canNotify'] is row['canTrade'] is False and re.fullmatch('[0-9]{6}',row['code'])
            assert row['tradeDate']==session(now)[0] and session(row['quoteAt'])==session(now)
            assert now-600000<=row['quoteAt']<=row['receivedAt']<=screening['stockSnapshotAt']<=row['evidenceAt']<=data['generatedAt']<=now
            assert shown[0]==row['code'] and shown[3] and shown[2].endswith('%')
            assert abs(float(shown[1])-row['price'])<=.00501 and abs(float(shown[2][:-1])-row['pct'])<=.00501
            assert isinstance(row['quoteSource'],str) and re.fullmatch('[A-Za-z0-9_.+-]{1,60}',row['quoteSource'])
            out.append(dict(shown=shown,**{k:row[k] for k in ('code','quoteAt','receivedAt','evidenceAt','quoteSource','price','pct')}))
        return dict(width=width,readAt=now,version=version,rows=out,source=screening['source'],
                    generatedAt=data['generatedAt'],submitted=screening['submitted'],qualified=screening['qualified'])
    finally:
        view.close()


def nomination_screen(page,base,token,width,version,*,interrupt=False):
    """Read the visible nomination decision and its original public refresh."""
    mobile=width==390
    view=page.context.browser.new_page(service_workers='block',viewport=dict(width=width,height=920),
                                       has_touch=mobile,is_mobile=mobile)
    try:
        view.set_default_timeout(18000)
        view.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        section=view.locator('[data-fast-stock-moves] [data-fast-section=cadence]')
        endpoint=base+'/api/fast-stock-moves'
        interrupted=[]
        if interrupt:
            def drop(route):
                interrupted.append(clock())
                route.abort('connectionreset')
            view.route(endpoint,drop,times=1)
        with view.expect_response(endpoint,timeout=28000 if interrupt else 18000) as response:
            view.goto(base+'/nova/index.html#/opportunities/movement',wait_until='domcontentloaded')
        raw=response.value.json()
        assert response.value.request.method=='GET' and response.value.status==200 and raw['schemaVersion']==1
        assert 'no-store' in response.value.headers['cache-control'] and 'providerLimits' in raw
        if interrupt:assert len(interrupted)==1 and interrupted[0]<=raw['servedAt']

        assert raw['trading'] and not raw['isSnapshot']
        moves=raw['fastStockMoves']
        review=moves['confirmation']
        assert review['checkedAt']==moves['checkedAt']<=raw['servedAt']
        assert session(review['checkedAt'])==session(raw['servedAt']) and session(raw['servedAt'])
        n,a,w,p,m=[review[k] for k in ('nominated','admitted','withdrawn','pending','missingDispatch')]
        assert counts(n,a,w,p,m) and 0<n==a+w+p<=moves['requested'] and m<=p
        summary=section.locator('summary')
        summary.wait_for()
        if not section.evaluate('e=>e.open'):
            summary.tap() if mobile else summary.click()
        expected=f'本轮公开提名 {n} 只，复核准入 {a}，撤回 {w}，待核 {p}。其中 {m} 只回包缺少本轮请求发起凭据。准入仅表示可进入策略判断。'
        line=section.locator('p').first
        line.wait_for()
        displayed=line.inner_text()
        assert displayed==expected
        return dict(width=width,observedVersion=version,interruptedAt=interrupted[0] if interrupted else None,
                    readHash=hashlib.sha256(response.value.body()).hexdigest(),noStore=True,servedAt=raw['servedAt'],confirmation=review,
                    requested=moves['requested'],observed=moves['observed'],cadence=moves['cadence'],display=displayed)
    finally:
        view.close()


def c12_readout(view, response, diag):
    """Read one C12 diagnostic batch without exporting any delivery details."""
    panel=view.locator('#detectList .detect-item')
    def line(name, prefix):
        item=panel.filter(has_text=name)
        if item.count()!=1 or not item.is_visible():return ''
        return next((s for s in item.inner_text().splitlines() if s.startswith(prefix)), '')
    a=diag['notificationArchive']
    # Do not export the free-text archive failure reason or provider error bodies.
    archive={key:a.get(key) for key in ('ready','lastSuccessAt','lastFailureAt','rejectedCalls','receiverDeliveryCertified')}
    text=line('通知归档','就绪 ').partition('不证明用户实收')
    archive['display']=text[0]+text[1] if text[1] else ''
    providers={}
    for source in diag['backoff']['marketRequests']:
        name=source['provider']
        recent=source['measurement']['recent']
        providers[name]=dict(cooldownLeftMs=source.get('cooldownLeftMs'),queued=source.get('queued'),
            recent={key:recent.get(key) for key in ('completed','count','consecutiveFailures')},
            display=line('行情源退避 · '+name,'冷却 '))
    return dict(status=response.status,sha256=hashlib.sha256(response.body()).hexdigest(),
                at=diag['at'],ts=diag['ts'],archive=archive,providers=providers)


def focus_screen(page,base,token,width):
    """Check C12 against the exact diagnostic response the page received."""
    mobile=width==390
    view=page.context.browser.new_page(service_workers='block',viewport=dict(width=width,height=920),
                                       has_touch=mobile,is_mobile=mobile)
    def click(control):
        control.tap() if mobile else control.click()
    try:
        view.set_default_timeout(15000)
        view.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        view.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        view.locator('#identityName').filter(has_text='当前会话').wait_for()
        if mobile:
            click(view.locator('#bottomMore'))
            click(view.locator('#sideDrawer .dgroup-head').filter(has_text='检测中心').first)
        click(view.locator('#sideDrawer .dgroup.open button[data-go=detect]' if mobile else '#deskDash button[data-go=detect]').first)
        # Boot rows are idle. Read all C12 projections from one explicit read-only check.
        with view.expect_response(base+'/api/diag') as response:
            click(view.locator('#runAllDetect'))
        view.locator('#runAllDetect:enabled').wait_for()
        diag=response.value.json()
        assert diag['focusRuntime']['isolated'] is False and session(diag['at'])
        box=view.locator('[data-diag-card=C12]')
        click(box.locator(':scope > summary'))
        providers={}
        for name in ('eastmoney','tencent'):
            panel=box.locator('[data-focus-source='+name+']')
            click(panel.locator('summary'))
            panel.locator('p').first.wait_for()
            text=panel.inner_text().split('重点股 · 最近最多 128 批')[0]
            assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
            source,=[s for s in diag['backoff']['marketRequests'] if s['provider']==name]
            metric=source['measurement']
            health={}
            for key,label in [('circuit','供应商整体'),('historyCircuit','历史行情接口')]:
                breaker=metric[key]
                if breaker is None and metric.get('circuitScope')=='shared-provider-directory':
                    assert '共享熔断记录不可读，状态待核' in text
                    health[key]=None
                    continue
                health[key]={k:breaker[k] for k in ('openings','refused','recoveries','resumeAt','probing')}
                state='试读中' if breaker['probing'] else ('未熔断' if breaker['resumeAt'] is None else
                    '暂停' if breaker['resumeAt']>diag['at'] else '等待试读')
                assert f"{label} {state}，累计熔断 {breaker['openings']:,} 次，拦截 {breaker['refused']:,} 次，恢复 {breaker['recoveries']:,} 次" in text
            current=diag['backoff']['focusQuotes'][name]['currentSession']
            assert (current['day'],current['window'])==session(diag['at'])
            t=current['timing']
            latest=current['latest']
            pairs=t['receivedGapMs']['count']
            values={'最近一批请求':latest['requested'],'最近一批可核对':latest['auditable'],
                    '读取时仍在 15 秒内':latest['eligible15s'] if latest['auditable'] else None,
                    '实收间隔样本':pairs,'实收间隔超过 10 秒':t['receivedOver10'] if pairs else None,
                    '5–10 秒内且源时间推进':t['advancedReceived5To10'] if pairs else None}
            fields=set(text.replace('\n',' · ').split(' · '))
            assert all(k+' '+('未知' if v is None else format(v,',')) in fields for k,v in values.items()),name
            providers[name]=dict(asOf=current['asOf'],readAt=current['readAt'],batches=current['batches'],
                                 latest=latest,timing=t,display=text,health=health,pairedEmpty=current['pairedEmpty'],
                                 pairedBatches=current['pairedBatches'])
        return dict(width=width,at=diag['at'],providers=providers,
                    readout=c12_readout(view,response.value,diag))
    finally:
        view.close()


def batch_screen(page,base,token,width,a,*,offline_replay=False):
    mobile=width==390
    view=page.context.browser.new_page(service_workers='block',viewport=dict(width=width,height=920),
                                       has_touch=mobile,is_mobile=mobile)
    try:
        view.set_default_timeout(15000)
        view.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        view.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        view.locator('#identityName').filter(has_text='当前会话').wait_for()
        cap=view.locator('#refreshCapsule')
        cap.tap() if mobile else cap.click()
        panel=view.locator('#refreshDrawer [data-batch-timing="'+a['snapshotVersion']+'"]')
        summary=panel.locator('summary')
        summary.tap() if mobile else summary.click()
        timing=panel.locator('p').first
        coverage=panel.locator('p').nth(1)
        coverage.scroll_into_view_if_needed()
        if not timing.is_visible() or not coverage.is_visible():return
        stamp=dt.datetime.fromtimestamp(a['stockSnapshotAt']/1000,ZONE).strftime('%Y-%m-%d %H:%M:%S.%f')[:-3]
        l,b,q=a['listings'],a['base10m'],a['rosterQuality']
        fields=[('发布时名册',l['expected']),('覆盖',l['covered']),('缺失',l['missing']),('名册外',q['outside']),('冲突',q['conflict']),
                ('10分钟初筛有效',b['eligible']),('过期',b['expired']),('未核',b['unverified'])]
        if a.get('sourceComparison'):
            fields.extend([('主源缺报',a['sourceComparison']['absent']),('主源有效',b['primaryEligible']),('备源补回',b['backupRecovered'])])
        text=coverage.inner_text()
        line=timing.inner_text()
        if ('快照 '+stamp in line and all(re.search(label+' '+str(n)+r'(?!\d)',text) for label,n in fields)
                and (offline_replay or session(clock())==session(a['publishedAt']))):
            return dict(width=width,version=a['snapshotVersion'],at=clock(),timing=line,coverage=text)
    finally:view.close()


def pool_gap(payload,stamp,at):
    """Only classify failed observations. Never turn a partial read into a pass."""
    if not isinstance(payload,dict):return dict(reason='invalid-response',rows=0)
    rows=payload.get('items')
    if not isinstance(rows,list) or not rows:
        gap=dict(reason='empty-or-unavailable',rows=0)
        for key in ('ok','completeForScope','marketFrozen','snapshotRetained','locked','needAuth'):
            if type(payload.get(key)) is bool:gap[key]=payload[key]
        if isinstance(payload.get('status'),str) and re.fullmatch(r'[a-z-]{1,40}',payload['status']):
            gap['status']=payload['status']
        return gap
    counts=dict(missing=0,differentVersion=0,expired=0)
    for row in rows:
        issue=pool_quote_issue(row,stamp,at)
        if issue:counts[issue]=counts.get(issue,0)+1
        if issue=='missing' and (row.get('currentCardObservation') or {}).get('baseQuote'):
            counts['baseOnly']=counts.get('baseOnly',0)+1
    if payload.get('stockSnapshotVersion',stamp['snapshotVersion'])!=stamp['snapshotVersion']:
        counts['otherPoolVersion']=True
    if 'stockSnapshotAt' in payload and payload['stockSnapshotAt']!=stamp.get('stockSnapshotAt',stamp.get('publishedAt')):
        counts['otherPoolPublication']=True
    return dict(reason='unverified',rows=len(rows),**counts)


def observed_post_rows(rows):
    """Public fields only. Preserve source clocks and the reasons for each POST row."""
    def project(row,keys):
        return {k:row[k] for k in keys.split() if k in row and type(row[k]) in (str,int,float,bool,type(None))}
    result=[]
    for row in rows:
        record=project(row,'code price quoteAt quoteSource score canTrade canNotify quoteUse historyThrough historyScope historySource historyReceivedAt')
        speed=row.get('speedObservation')
        if isinstance(speed,dict):
            record['speedObservation']=project(speed,'kind source field unit code price priceBasis value quoteAt receivedAt recordId priceRecordId supplemented')
        opening=row.get('openingEvidence')
        if isinstance(opening,dict):
            record['openingEvidence']=project(opening,'code price quoteAt receivedAt amount source')
        for key,kind in [('hitIds',int),('reasons',str)]:
            values=row.get(key)
            if isinstance(values,list) and len(values)<=36 and all(type(x) is kind for x in values):
                record[key]=values
        hits=row.get('hit')
        if isinstance(hits,list) and len(hits)<=36 and all(isinstance(h,dict) for h in hits):
            record['hit']=[project(h,'id text') for h in hits]
        result.append(record)
    return result


def visible_post_fields(data,rows,panel):
    # Record disagreements and unknowns, never infer zero from an empty result.
    checks={}
    for key,label in [('boardFallback','范围回退'),('marketFrozen','收盘冻结'),
                      ('freezeUnavailable','归档缺失'),('snapshotRetained','保留快照')]:
        flag=data.get(key)
        checks[key]=type(flag) is bool and label+(' 是' if flag else ' 否') in panel
    n=data.get('count')
    checks['count']=type(n) is int and n>=len(rows)>0 and f'接口报告数量 {n} 只 · 返回 {len(rows)} 行' in panel
    note=data.get('note')
    checks['note']=isinstance(note,str) and bool(note.strip()) and note.strip() in panel
    day=data.get('snapshotDay')
    day=day.replace('-','') if isinstance(day,str) else ''
    checks['snapshotDay']=bool(re.fullmatch('[0-9]{8}',day)) and f'{day[:4]}-{day[4:6]}-{day[6:]}' in panel
    return checks


def recompute_receipt(data,stamp,now,panel,cards):
    """Record the actual POST and visible rows, never infer a fresh quote from them."""
    fields=('stockSnapshotAt','stockSnapshotVersion','asOf','board','boardFallback','count','total',
            'note','marketFrozen','freezeUnavailable','snapshotRetained','snapshotDay','completeForScope')
    raw={k:data[k] for k in fields if k in data and type(data[k]) in (int,str,bool,type(None))}
    rows=data.get('items')
    if not isinstance(rows,list) or len(rows)>50 or any(not isinstance(r,dict) for r in rows):return None
    records=observed_post_rows(rows)
    observed=data.get('auctionEvidence')
    if isinstance(observed,dict):
        raw['auctionEvidence']={k:observed[k] for k in ('auctionDay','stockSnapshotDay','capturedAt','publishedAt','verifiedLive')
                                if k in observed and type(observed[k]) in (str,int,bool,type(None))}
    codes=[r.get('code') for r in records]
    batch=(raw.get('stockSnapshotVersion')==stamp['snapshotVersion'] and
           counts(raw.get('stockSnapshotAt'),raw.get('asOf'),stamp.get('stockSnapshotAt')) and
           raw['stockSnapshotAt']==stamp['stockSnapshotAt']<=raw['asOf']<=now and
           session(now) is not None and session(now)==session(stamp['publishedAt'])==session(raw['stockSnapshotAt']))
    return dict(raw=raw,records=records,rendered=cards,readout=panel,observedAt=now,sameBatch=batch,
                fieldComparisons=visible_post_fields(raw,rows,panel),
                sameCodes=bool(codes) and all(isinstance(c,str) and re.fullmatch(r'[0-9]{6}',c) for c in codes)
                and len(set(codes))==len(codes)==len(cards) and set(codes)=={c.get('code') for c in cards},
                bodySha256=hashlib.sha256(json.dumps(data,sort_keys=True,separators=(',',':')).encode()).hexdigest())


def rendered_pool_cards(view):
    return view.locator('.fy-stock-card[data-code]').evaluate_all("""els=>els.map(el=>{
            const price=role=>{
                const node=el.querySelector('[data-price-role='+role+'] strong');
                if(!node?.checkVisibility({visibilityProperty:true,opacityProperty:true}))return null;
                const raw=node.innerText.trim().replaceAll(',','');
                return raw&&Number.isFinite(Number(raw))?Number(raw):null;
            };
            const speed=el.querySelector('[data-native-speed]');
            const opening=el.querySelector('[data-opening-code]');
            return {code:el.dataset.code,current:price('current'),record:price('record'),
                visible:el.getClientRects().length>0,
                nativeSpeed:speed?.dataset.nativeSpeed===el.dataset.code&&speed.getClientRects().length?speed.innerText:null,
                opening:opening?.dataset.openingCode===el.dataset.code?opening.innerText:null,
                reasons:[...el.querySelectorAll('.fy-reason-tags .fy-tag')].map(t=>t.innerText)};

        })""")


def alternate_layout(view,panel,data,stamp,width,first):
    """Observe only responsive layout. Never use this as another POST or fresh price."""
    other=1440 if width==390 else 390
    view.set_viewport_size(dict(width=other,height=900))
    actual=view.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(innerWidth))))")
    if actual!=other or not panel.is_visible():return
    text=panel.inner_text(timeout=1000)
    cards=rendered_pool_cards(view)
    now=clock()
    if not 0<=now-stamp['stockSnapshotAt']<=600000:return
    second=recompute_receipt(data,stamp,now,text,cards)
    if (second and second['sameBatch'] and second['sameCodes'] and first['readout']==text
            and first['bodySha256']==second['bodySha256'] and all(c['visible'] for c in cards)):
        return dict(width=other,observedAt=now,rendered=cards,readout=text,
                    fieldComparisons=second['fieldComparisons'],mode='same-page-resize')


def native_screen(data,stamp,now,cards):
    # Trigger only on a visible native receipt for this publication. A price
    # movement or a valid current quote by itself cannot certify f22.
    sample=matched_recompute(data,stamp,now,cards)
    if not sample or data.get('stockSnapshotVersion')!=stamp['snapshotVersion'] or data.get('stockSnapshotAt')!=stamp.get('stockSnapshotAt'):
        return
    shown={c['code']:c for c in cards}
    for row in data['items']:
        p=row.get('speedObservation') or {}
        card=shown[row['code']]
        line=re.match(r'^东财 f22 原生涨速 ([0-9]+(?:[.][0-9]+)?)%',card.get('nativeSpeed') or '')
        if not (isinstance(p,dict) and card.get('visible') and line and float(line[1])==p.get('value')
                and p.get('kind')=='native' and p.get('source')=='eastmoney' and p.get('field')=='f22'
                and p.get('unit')=='percent' and p.get('code')==row['code'] and p.get('price')==row['price']
                and p.get('priceBasis')==row.get('priceBasis')=='unadjusted'
                and all(isinstance(p.get(k),str) and re.fullmatch(r'[a-f0-9]{64}',p[k]) for k in ('recordId','priceRecordId'))
                and type(p.get('value')) in (float,int) and math.isfinite(p['value']) and p['value']>=0
                and counts(p.get('quoteAt'),p.get('receivedAt'),stamp.get('stockSnapshotAt'))
                and row.get('quoteAt')==p['quoteAt']<=p['receivedAt']<=now
                and now-p['quoteAt']<=15000 and session(p['quoteAt'])==session(now)):return
    return dict(sample,records=observed_post_rows(data['items']))


def recompute_screen(page,base,token,width,name,path,stamp,*,read_only=False,gaps=None,paired_post=None):
    mobile=width==390
    view=page.context.browser.new_page(service_workers='block',viewport=dict(width=width,height=900),
                                       has_touch=mobile,is_mobile=mobile)
    try:
        view.set_default_timeout(15000)
        view.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        def matching(response,method):
            return response.request.method==method and response.url.split('?')[0]==base+'/api/'+path
        entry=base+'/nova/index.html#/opportunities/'+name
        panel=view.locator('[data-pool-receipt="'+name+'"]')
        if read_only:
            with view.expect_response(lambda r:matching(r,'GET')) as initial:
                view.goto(entry,wait_until='domcontentloaded')
            data=initial.value.json()
            now=clock()
            if not pool_sample(data,stamp,now):
                if gaps is not None:
                    gaps.append(dict(version=stamp['snapshotVersion'],at=now,width=width,**pool_gap(data,stamp,now)))
                return None
        else:
            with view.expect_response(lambda r:matching(r,'GET'),timeout=60000) as initial:
                view.goto(entry,wait_until='domcontentloaded')
            publication=initial.value.json()
            if name=='wash' and not wash_ready(publication,stamp,clock()):
                if gaps is not None:gaps.append(wash_gap(publication,stamp,clock(),width))
                return None
        if read_only:
            panel.filter(has_text='读取结果').wait_for()
        if session(clock())!=session(stamp['publishedAt']):return None
        def capture(read_only,data,panel,gaps):
            if not read_only:
                if paired_post is not None:
                    oldest=min(min(q['quoteAt'] for q in initial_sample['quotes']),
                               min(r['speedObservation']['quoteAt'] for r in initial_sample['records']))
                    remaining=15000-(clock()-oldest)
                    if remaining<=0:return
                with view.expect_response(lambda r:matching(r,'POST'),timeout=60000) as ack:
                    view.get_by_role('button',name='盘中重算本池',exact=True).click(timeout=remaining if paired_post is not None else 15000)
                data=ack.value.json()
                now=clock()
                if ack.value.status!=200 or data.get("locked") or data.get("ok") is False:
                    if gaps is not None:
                        gaps.append(dict(version=stamp['snapshotVersion'],at=now,width=width,http=ack.value.status,
                                         **pool_gap(data,stamp,now)))
                    return None
                panel=panel.filter(has_text='主动重算')
                try:
                    panel.wait_for(timeout=2000)
                    panel.locator('summary').evaluate("el=>{if(!el.parentElement.open)el.click()}")
                    panel.locator('p').first.wait_for(timeout=1000)
                    readout=panel.inner_text()
                except Exception:
                    if gaps is not None:
                        issue=view.locator('.fy-note:visible').filter(has_text='竞价共振未判定 · 当日竞价证据不可用')
                        reason=issue.first.inner_text()[:180] if name=='auction' and issue.count() else None
                        gaps.append(dict(version=stamp['snapshotVersion'],at=now,width=width,missingReceipt=True,
                                         displayedReason=reason,
                                         **pool_gap(data,stamp,now)))
                    return None
            cards=rendered_pool_cards(view)
            now=clock()
            if name=='wash':
                receipt=recompute_receipt(data,stamp,now,readout,cards)
                if receipt:
                    receipt.update(width=width,coverage=data.get('washCoverage'),until=data.get('baseResearchUntil'))
                return receipt
            sample=(native_screen if name=='intraday' else matched_recompute)(data,stamp,now,cards)
            receipt={} if read_only else dict(postReceipt=recompute_receipt(data,stamp,now,readout,cards))
            if not read_only:
                post=receipt.get('postReceipt')
                if not post or not post['sameBatch'] or not post['sameCodes']:sample=None
            if not sample and gaps is not None:
                first=receipt.get('postReceipt')
                if first and first['sameBatch'] and first['sameCodes'] and now-stamp['publishedAt']>15000:
                    # The instant window has closed. Keep the original even if resizing fails.
                    try:
                        layout=alternate_layout(view,panel,data,stamp,width,first)
                        if layout:first['alternateLayout']=layout
                    except Exception as error:
                        first['layoutError']=type(error).__name__
                gaps.append(dict(version=stamp['snapshotVersion'],at=now,width=width,screenRows=len(cards),
                                 **receipt,**pool_gap(data,stamp,now)))
            return dict(sample,width=width,**receipt) if sample else None
        initial_sample=capture(read_only,data if read_only else None,panel,gaps)
        if (initial_sample and paired_post is not None and name=='intraday' and read_only
                and re.fullmatch(r'http://127[.]0[.]0[.]1:[0-9]+',base)):
            try:
                paired_post['screen']=capture(False,None,panel,paired_post['gaps'])
            except Exception as exc:
                paired_post['gaps'].append(dict(version=stamp['snapshotVersion'],width=width,at=clock(),error=type(exc).__name__))
        return initial_sample
    finally:
        view.close()


def radar_publication_stamp(acquisition,radar,read_at):
    """Record a public queue observation, never infer a signal's origin from co-presence."""
    if not isinstance(acquisition,dict) or not isinstance(radar,dict):return None
    scan=radar.get('scanProgress')
    c=scan.get('publicationCoverage') if isinstance(scan,dict) else None
    listing=acquisition.get('listings')
    if not isinstance(c,dict) or not isinstance(listing,dict) or radar.get('error'):return None
    def digest(v):return isinstance(v,str) and bool(re.fullmatch('[a-f0-9]{64}',v))
    if any(not digest(c.get(k)) or c[k]!=acquisition.get(k) for k in ('snapshotVersion','rosterSha256')):return None
    if (c.get('scope')!='original-market-publication-dated-listing' or c.get('schemaVersion')!=1
            or any(c.get(k) is not False for k in ('canTrade','fullMarketCertified','allRulesCertified'))):return None
    stamps=[c.get(k) for k in ('rosterReceivedAt','receivedAt','checkedAt')]+[read_at]
    if (not counts(*stamps) or stamps!=sorted(stamps) or not 0<read_at<4102444800000
            or c['receivedAt']!=acquisition.get('stockSnapshotAt') or c['rosterReceivedAt']!=listing.get('receivedAt')):return None
    window=session(read_at)
    if (not window or session(c['receivedAt'])!=window or not window[0]==listing.get('day')==radar.get('day')==c.get('day')
            or dt.datetime.fromtimestamp(c['rosterReceivedAt']/1000,ZONE).date().isoformat()!=window[0]):return None
    numbers=c.get('counts')
    if not isinstance(numbers,dict):return None
    counters={k:numbers.get(k) for k in ('pending','evaluated','reused','duplicate','quote-blocked','older-quote','superseded','abandoned')}
    totals={k:c.get(k) for k in ('listed','receivedListed','processedListed','evaluatedListed')}
    if (not counts(*counters.values(),*totals.values()) or totals['listed']!=listing.get('expected')
            or not 0<totals['listed']<=6500 or sum(counters.values())!=totals['receivedListed']
            or totals['receivedListed']>totals['listed'] or totals['evaluatedListed']!=counters['evaluated']
            or totals['processedListed']!=sum(counters[k] for k in ('evaluated','reused','duplicate','quote-blocked','older-quote'))):return None
    return dict(snapshotVersion=c['snapshotVersion'],rosterSha256=c['rosterSha256'],day=c['day'],
                receivedAt=c['receivedAt'],checkedAt=c['checkedAt'],counts=counters,**totals)


def radar_score_matches(receipt,shown):
    """A matched strategy label alone is not a score or a factor contribution."""
    value=receipt.get('score')
    return (receipt.get('matched') is True and receipt.get('sameVersion') is True
            and type(value) in (float,int) and math.isfinite(value)
            and [v['width'] for v in receipt.get('views',[])]==[1440,390]
            and all(v['visible'] and (v.get('score') or '').split(' · ',1)[0]=='原策略分数 '+shown
                    for v in receipt['views']))


def pending_radar_scores(items,attempts):
    return {(r['code'],r['revision']) for r in items if isinstance(r,dict)
            and isinstance(r.get('code'),str) and re.fullmatch(r'\d{6}',r['code'])
            and type(r.get('revision')) is int and r['revision']>0
            and r.get('strategyEvidence') and isinstance(r.get('scoreReview'),dict)
            and type(r['scoreReview'].get('value')) in (int,float) and math.isfinite(r['scoreReview']['value'])
            and attempts.get((r['code'],r['revision']),0)<2}


def radar_queue_panel(view):
    """Read the existing public panel atomically. No navigation or additional market request."""
    return view.evaluate("""()=>{
      const host=document.querySelector('[data-radar-receipt-panel]');
      const queue=host?.querySelector('[data-radar-queue]');
      if(!queue||!queue.getClientRects().length)return null;
      const version=queue.dataset.radarQueue;
      if(!/^[0-9a-f]{64}$/.test(version))return null;
      const levels=Array.from(host.querySelectorAll('[data-radar-publication-progress] progress'),p=>[p.value,p.max]);
      const log=host.querySelector('[data-radar-runtime-log]');
      return {version,levels,logContainsBatch:!!log?.textContent.includes('批次 '+version.slice(0,12))};
    }""")


def same_radar_panel(before,after,views):
    if not before or before!=after or [v['width'] for v in views]!=[1440,390]:return False
    levels=[[before[k],before['listed']] for k in ('evaluatedListed','processedListed')]
    return all(isinstance(v.get('queue'),dict) and v['queue'].get('version')==before['snapshotVersion']
               and v['queue'].get('levels')==levels for v in views)


def radar_screens(page,base,token,window,targets=None):
    """Read the two original radar panels without marking items read or changing preferences."""
    views=[]
    try:
        for width in (1440,390):
            mobile=width==390
            view=page.context.browser.new_page(service_workers='block',viewport=dict(width=width,height=920),
                                               has_touch=mobile,is_mobile=mobile)
            views.append(view)
            view.set_default_timeout(9000)
            view.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
            view.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
            view.locator('[data-opportunity-radar] [data-radar-code]').first.wait_for()
        endpoint=base+'/api/state'
        def snapshot():
            response=page.request.get(endpoint,headers={'Authorization':'Bearer '+token},timeout=10000)
            state=response.json()
            response.dispose()
            assert state['marketClock']['trading'] and session(clock())==window
            radar=state['opportunityRadar']
            assert radar['day']==window[0] and not radar.get('error')
            stamp=radar_publication_stamp(state.get('marketAcquisition') or {},radar,clock())
            return {r['code']:r for r in radar['items']},stamp
        initial,prior_queue=snapshot()
        codes=[v.locator('[data-opportunity-radar] [data-radar-code]').evaluate_all(
            'nodes=>nodes.map(n=>n.dataset.radarCode)') for v in views]
        eligible=[c for c in codes[0] if c in codes[1] and initial.get(c,{}).get('strategyEvidence')]
        if not eligible:return dict(visible=codes,reason='no-shared-strategy')
        if targets:
            eligible=[c for c in eligible if (c,initial[c].get('revision')) in targets]
            if not eligible:return dict(reason='scored-revision-not-visible')
        code=next((c for c in eligible if type((initial[c].get('scoreReview') or {}).get('value')) in (float,int)),eligible[0])
        row=initial[code]
        results=[]
        for view in views:
            card=view.locator('[data-opportunity-radar] [data-radar-code="'+code+'"]').first
            def expand(label):
                el=card.get_by_text(label,exact=True).first
                if not el.evaluate('el=>el.closest("details").open'):
                    if view.viewport_size['width']==390:el.tap()
                    else:el.click()
            expand('依据、条件与跟踪历史')
            expand('各来源的首次发现与策略')
            lines=card.locator('[data-radar-rule]').all_inner_texts()
            expand('评分与依据变化')
            text=card.inner_text()
            score=next((line for line in text.splitlines() if '原策略分数' in line),None)
            results.append(dict(width=view.viewport_size['width'],at=clock(),code=code,lines=lines,score=score,
                                missingFactorArchive='逐因子分值贡献待原模型归档' in text,
                                confirmed='确认所用报价' in text,visible=card.is_visible()))
            results[-1]['queue']=radar_queue_panel(view)
        latest,last_queue=snapshot()
        current=latest.get(code)
        same=bool(current and all(current.get(k)==row.get(k) for k in
                    ('rootSignalId','revision','firstQuoteAt','lastConfirmedAt','strategyEvidence','scoreReview')))
        rules=[{k:r.get(k) for k in ('id','version','source','quoteAt','firstSeenAt')} for r in row['strategyEvidence']]
        matched=same and all(v['visible'] and v['confirmed'] and v['score'] and len(v['lines'])==len(rules)
            and all(any(r['id'] in line and r['version'] in line and r['source'] in line
                        for line in v['lines']) for r in rules) for v in results)
        receipt=dict(code=code,revision=row['revision'],sameVersion=same,matched=matched,rules=rules,views=results,
                    score=(row.get('scoreReview') or {}).get('value'),firstQuoteAt=row.get('firstQuoteAt'),
                    lastConfirmedAt=row.get('lastConfirmedAt'))
        shown=page.evaluate('v=>Number.isFinite(v)?v.toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2}):null',receipt['score'])
        receipt['samePublicationPanel']=same_radar_panel(prior_queue,last_queue,results)
        if receipt['samePublicationPanel']:receipt['publication']=prior_queue
        receipt['scoreVerified']=bool(shown and radar_score_matches(receipt,shown))
        return receipt
    finally:
        for view in views:view.close()


def switch_sample(code,analysis,chart,marks,screen,now):
    """Read-only natural switch. Never admit close replays or a mixed chart."""
    window=session(now)
    if not window or any(v.get('ok') is not True or v.get('code')!=code or v.get('historicalOnly')
                         or v.get('closeSnapshotId') or v.get('quoteReview',{}).get('status')=='conflict'
                         for v in (analysis,chart,marks)):return
    q=analysis.get('currentQuote') or {}
    if (q.get('code')!=code or not q.get('quoteSource') or q.get('tradeDate')!=window[0] or
            q.get('quoteStatus')!='recent-unverified' or q.get('missingReason') or q.get('priceBasis')!='unadjusted' or
            not counts(q.get('quoteAt'),q.get('receivedAt')) or
            not q['quoteAt']<=q['receivedAt']<=now or session(q['quoteAt'])!=window or now-q['quoteAt']>15000 or
            not isinstance(q.get('price'),(float,int)) or q['price']<=0 or screen['code']!=code or
            screen['price']!='%.2f'%q['price']):return
    rows=chart.get('rows')
    quality=chart.get('dataQuality') or {}
    if (not rows or quality.get('securityIdentity')!='matched' or not quality.get('source') or
            quality['source']!=marks.get('historySource') or not quality.get('receivedAt') or
            quality['receivedAt']!=marks.get('historyReceivedAt') or not quality.get('priceBasis') or
            quality['priceBasis']!=marks.get('priceBasis') or screen['pending']):return
    last=rows[-1]
    if (last['date']!=marks.get('asOf') or last['date'] not in screen['bar'] or
            '收 %.2f'%last['close'] not in screen['bar'] or
            any(last[k]!=marks['focusBar'].get(k) for k in ('date','open','high','low','close'))):return
    return dict(screen,checkedAt=now,quoteAt=q['quoteAt'],receivedAt=q['receivedAt'],source=q['quoteSource'],
                historySource=quality['source'],historyAt=quality['receivedAt'],basis=quality['priceBasis'])


check_volume=runpy.run_path(str(Path(__file__).with_name('verify-volume-readout.py')))['check_values']


def intraday_volume(q,chart,text,now):
    window=session(now)
    stats=q.get('volumeStats') or {}
    quality=chart.get('dataQuality') or {}
    if (not window or q.get('code')!=chart.get('code') or q.get('tradeDate')!=window[0] or
            q.get('quoteStatus')!='recent-unverified' or q.get('missingReason') or not q.get('quoteSource') or
            not counts(q.get('quoteAt'),q.get('receivedAt'),q.get('volumeShares'),stats.get('historyReceivedAt')) or
            not stats['historyReceivedAt']<=q['quoteAt']<=q['receivedAt']<=now or now-q['quoteAt']>15000 or
            session(q['quoteAt'])!=window or q.get('volumeUnitConflict') or q.get('turnover') is None or
            stats.get('status')!='intraday' or stats.get('dayVolumeMultiple') is not None or
            quality.get('securityIdentity')!='matched' or quality.get('priceBasis')!='qfq' or
            not stats.get('historySource') or quality.get('source')!=stats['historySource'] or
            quality.get('receivedAt')!=stats['historyReceivedAt']):return
    stamp=dt.datetime.fromtimestamp(q['quoteAt']/1000,ZONE)
    elapsed=stamp.hour*3600+stamp.minute*60+stamp.second-(570 if stamp.hour<12 else 660)*60
    if elapsed<=0:return
    prior=[r for r in chart['rows'] if r['date']<window[0]][-5:]
    proof=check_volume(q,stats,prior,elapsed/60,text,True)
    if proof:
        return dict(proof,checkedAt=now,elapsedSeconds=elapsed,source=q['quoteSource'],
                    shares=q['volumeShares'],turnover=q['turnover'],quoteReceivedAt=q['receivedAt'])


def switch_view(page,base,token,width,window,volumes,*,tech="601777",observations=None):
    mobile=width==390
    view=page.context.browser.new_page(service_workers='block',viewport=dict(width=width,height=920),
                                       has_touch=mobile,is_mobile=mobile)
    try:
        view.set_default_timeout(15000)
        view.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        view.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        view.locator('#identityName').filter(has_text='当前会话').wait_for()
        def click(node):
            node.tap() if mobile else node.click()
        click(view.locator('#searchBtn'))
        cases=[]
        for code in ('600276',tech,'600877'):
            if session(clock())!=window:return
            view.locator('#searchInput').fill(code)
            def response(path):
                return view.expect_response(lambda r:r.url.startswith(base+'/api/'+path+'?code='+code))
            with response('analyze') as a,response('kline') as k,response('kline-marks') as m:
                click(view.locator('#searchResults [data-stock]').filter(has_text=code).first)
            view.locator('#stockCode').filter(has_text=code).wait_for()
            view.locator('#kline [data-candle]').first.wait_for()
            screen=view.evaluate("""()=>({code:document.querySelector('#stockCode').textContent,
                price:document.querySelector('#stockPrice').textContent,bar:document.querySelector('#chartReadout').textContent,
                pending:document.querySelector('#kMeta').textContent.includes('标记待核')})""")
            analysis,chart=a.value.json(),k.value.json()
            marks=m.value.json()
            at=clock()
            row=switch_sample(code,analysis,chart,marks,screen,at)
            if observations is not None:
                q=analysis.get('currentQuote') or {}
                quality=chart.get('dataQuality') or {}
                observations.append(dict(width=width,code=code,at=at,matched=bool(row),screen=screen,
                    returned=[v.get('code') for v in (analysis,chart,marks)],
                    clocks=[q.get(k) for k in ('quoteAt','receivedAt','quoteStatus','missingReason')],
                    barSources=[quality.get('source'),marks.get('historySource')],
                    barReceipts=[quality.get('receivedAt'),marks.get('historyReceivedAt')]))
            if not row or session(row['checkedAt'])!=window:continue
            cases.append(row)
            try:
                proof=intraday_volume(analysis['currentQuote'],chart,view.locator('#stockVolume').inner_text(),clock())
                if proof:volumes.append(dict(proof,width=width))
            except (ValueError,TypeError,KeyError,ArithmeticError):
                # Missing inputs must not invalidate the separate security switch.
                continue
        if len(cases)==3:return dict(width=width,role='edit',cases=cases)
    finally:
        view.close()


def lock_once(page,root,base,code):
    # Authority to write is scoped to an empty, throwaway instance created below.
    path=root/'holdings.json'
    if path.exists() or not base.startswith('http://127.0.0.1:'): raise RuntimeError('非空临时申报簿')
    page.goto(base+'/nova/index.html#/assets/holdings')
    def button(name):return page.get_by_role('button',name=name,exact=True).first
    button('锁定一笔仓位').click()
    quick=page.locator('form').filter(has_text='快速锁仓')
    quick.locator('[name=code]').fill(code)
    quick.locator('[name=shares]').fill('100')
    with page.expect_response(lambda r:r.url==base+'/api/holdings' and r.request.method=='POST') as ack:
        button('确认锁仓').click()
    if not ack.value.json().get('ok'):return
    row,=json.loads(path.read_text())['items']
    obs=row['costObservation']
    now=clock()
    if (row['locked'] and row['code']==obs['code']==code and row['shares']==100 and
        row['cost']==round(obs['price'],4)>0 and obs['priceBasis']=='unadjusted' and obs['quoteSource'] and
        obs['quoteAt']<=obs['receivedAt']<=obs['observedAt']<=now and obs['observedAt']-obs['quoteAt']<=15000
        and session(obs['quoteAt'])==session(now) and session(now)):
        page.reload()
        page.get_by_text(code,exact=False).first.wait_for()
        return dict(scope='temporary-manual-declaration',costObservation=obs,cost=row['cost'])


def matched_pair(samples,version):
    current=[x for x in samples if x.get('version')==version]
    if sorted(x['width'] for x in current)!=[390,1440]:return
    def identity(sample):
        return sorted((q['code'],q['quoteSource'],q['price'],q['quoteAt'],q['receivedAt'],q.get('publishedAt')) for q in sample['quotes'])
    if not current[0]['quotes'] or identity(current[0])!=identity(current[1]):return
    if any('cards' in s for s in current):
        def prices(s):
            return sorted((c['code'],c['record'],c['current']) for c in s.get('cards',[]))
        if prices(current[0])!=prices(current[1]):return
    if any('postReceipt' in s for s in current):
        if not all((s.get('postReceipt') or {}).get('sameBatch') and s['postReceipt'].get('sameCodes')
                   for s in current):return
    if any('records' in s for s in current):
        # For momentum, both screens must also agree on the original speed observation.
        def speeds(screen):
            return {r['code']:r.get('speedObservation') for r in screen.get('records',[])}
        a,b=map(speeds,current)
        if not a or a!=b or not all(a.values()):return
    return dict(version=version,verifiedWidths=[390,1440],screens=current)


def wash_ready(data,stamp,now):
    if not isinstance(data,dict) or data.get('locked') or data.get('ok') is False:return False
    rows=data.get('items')
    until=data.get('baseResearchUntil')
    return (data.get('publishedOnly') is True and data.get('marketFrozen') is False and data.get('board')=='all'
            and stamp.get('snapshotVersion') and data.get('stockSnapshotVersion')==stamp['snapshotVersion']
            and counts(data.get('stockSnapshotAt'),data.get('asOf'),stamp.get('publishedAt'),data.get('count'))
            and data['stockSnapshotAt']==stamp.get('stockSnapshotAt')<=stamp['publishedAt']<=now
            and data['stockSnapshotAt']<=data['asOf']<=now
            and session(now) is not None and session(now)==session(data['stockSnapshotAt'])
            and counts(until) and now<=until
            and isinstance(rows,list) and 0<len(rows)==min(30,data['count'])
            and all(isinstance(r,dict) and re.fullmatch('[0-9]{6}',str(r.get('code',''))) for r in rows))


def wash_gap(data,stamp,now,width=None):
    # The scheduled publication can arrive after the first read. Keep its
    # non-sensitive counters without claiming a POST or inferring a zero hit.
    data=data if isinstance(data,dict) else {}
    coverage=data.get('washCoverage')
    gap=dict(at=now,width=width,version=stamp['snapshotVersion'])
    for k in ('asOf','stockSnapshotAt','baseResearchUntil','count'):
        if counts(data.get(k)):gap[k]=data[k]
    if isinstance(coverage,dict):
        gap['coverage']={k:coverage[k] for k in ('matched','unjudged','judged','deep') if counts(coverage.get(k))}
    if data.get('locked') or data.get('ok') is False:reason='unavailable'
    elif data.get('status')=='not-ready':reason='not-published'
    elif data.get('marketFrozen') is True:reason='frozen'
    elif data.get('stockSnapshotVersion')!=stamp['snapshotVersion'] or data.get('stockSnapshotAt')!=stamp.get('stockSnapshotAt'):reason='batch-mismatch'
    elif gap.get('baseResearchUntil',now)<now:reason='expired'
    elif gap.get('coverage',{}).get('unjudged') and not data.get('items'):reason='unjudged'
    elif data.get('items')==[] and gap.get('count')==0:reason='reported-empty'
    else:reason='invalid-publication'
    return dict(gap,reason=reason)


def wash_window(result,page,base,token,stamp,read):
    # FD251/252 are base research, not an immediate quotation or a trading signal.
    if not re.fullmatch(r'http://127[.]0[.]0[.]1:[0-9]+',base) or result.get('washPair'):return
    version=stamp['snapshotVersion']
    attempts=result.setdefault('washAttempts',{})
    if version in attempts:return
    data=read('wash-trend?publishedOnly=1&board=all&max=30')
    now=clock()
    if not wash_ready(data,stamp,now):
        result.setdefault('washReadGaps',[]).append(wash_gap(data,stamp,now))
        return
    attempt=attempts[version]=dict(screens=[],gaps=[])
    for width in (1440,390):
        now=clock()
        if not wash_ready(data,stamp,now):
            attempt['gaps'].append(wash_gap(data,stamp,now,width))
            return
        try:
            item=recompute_screen(page,base,token,width,'wash','wash-trend',stamp,gaps=attempt['gaps'])
            if not item:return
            attempt['screens'].append(item)
            if (read('state').get('marketAcquisition') or {}).get('snapshotVersion')!=version:return
            if not (counts(item.get('until'),item.get('observedAt')) and item['observedAt']<=item['until']
                    and item['sameBatch'] and item['sameCodes'] and item['fieldComparisons']['count']
                    and item['raw']['count']==len(item['records'])):return
        except Exception as error:
            attempt['gaps'].append(dict(width=width,error=type(error).__name__,at=clock()))
            return
    first,second=attempt['screens']
    if first['records']==second['records']:
        result['washPair']=version  # candidate receipts only, never stored in evidence


def paired_window(result,page,base,token,stamp,read,post_first):
    """At most one manual operation per width and pool in this publication."""
    version=stamp['snapshotVersion']
    reads=[(key,next(n for n,p in RECOMPUTE.values() if p==path),path,True) for key,path in POOLS.items()]
    posts=[(key,*RECOMPUTE[key],False) for key in ('FD191','FD209') if key in result.get('ids',RECOMPUTE)]
    for key,name,path,readonly in (posts+reads if post_first else reads+posts):
        strong=key=='FD229' and 'FD238' in result.get('ids',[]) and 'FD238' not in result['evidence']
        if key in result['evidence'] and not strong:continue
        group='pool' if readonly else 'recompute'
        screens=result.setdefault(group+'Screens',{}).setdefault(key,[])
        gaps=result.setdefault(group+'Gaps',{}).setdefault(key,[])
        for width in ((390,1440) if post_first else (1440,390)):
            now=clock()
            if session(now)!=session(stamp['publishedAt']):return
            # Publication can lag the stock batch. No quote can be newer than that batch.
            batch_at=stamp.get('stockSnapshotAt',stamp['publishedAt'])
            if not counts(batch_at) or not batch_at<=stamp['publishedAt']<=now or now-batch_at>15000:
                gaps.append(dict(version=version,at=now,width=width,stockSnapshotAt=batch_at,
                                 publishedAt=stamp['publishedAt'],reason='no-current-quote-window'))
                return
            try:
                before=len(gaps)
                extra={'gaps':result.setdefault('recomputeGaps',{}).setdefault('FD238',[])} if strong else None
                item=recompute_screen(page,base,token,width,name,path,stamp,read_only=readonly,gaps=gaps,paired_post=extra)
                if (read('state').get('marketAcquisition') or {}).get('snapshotVersion')!=version:
                    gaps.append(dict(version=version,at=clock(),width=width,reason='publication-changed'))
                    return
                if extra and extra.get('screen'):
                    posted=result.setdefault('recomputeScreens',{}).setdefault('FD238',[])
                    posted.append(extra['screen'])
                    pair=matched_pair(posted,version)
                    if pair:result['evidence']['FD238']=pair
                if not item:
                    # A missing instant quote does not invalidate the independent
                    # POST field observations. Keep both widths if time permits.
                    if (not readonly and len(gaps)>before and gaps[-1].get('version')==version
                            and gaps[-1].get('width')==width and (gaps[-1].get('postReceipt') or {}).get('sameBatch')):continue
                    break
                screens.append(item)
                pair=matched_pair(screens,version)
                if pair:result['evidence'].setdefault(key,pair)
            except Exception as exc:
                gaps.append(dict(version=version,width=width,at=clock(),error=type(exc).__name__))
                break


def local_edit_session(page,base,password):
    # Only the disposable verifier knows this password. Never persist its token.
    if not re.fullmatch(r'http://127[.]0[.]0[.]1:[0-9]+',base):
        raise ValueError('仅允许隔离本机实例')
    login=page.request.post(base+'/api/lock/unlock',data={'password':password,'role':'edit','fp':'FAYO_WASH_EDITOR'},
        headers={'Origin':base,'Authorization':'Bearer '+password.desktop},max_redirects=0)
    try:
        result=login.json() if login.ok else {}
        token=result.get('token')
        if not result.get('ok') or not result.get('deviceToken'):raise ValueError('隔离设备未授权')
        password.desktop=result['deviceToken']
        if not isinstance(token,str) or not token:raise ValueError('隔离编辑登录失败')
        return token
    finally:
        login.dispose()


def prepare_local_page(page,token):
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")


def collect(page,root,base,password,live,seconds,*,recompute=False,switch=False,checkpoint=None,skip_lock=False,pool_get=False,mobile_first=False,focus_page=False,nominations=False,tech="601777",paired=False):
    token=local_edit_session(page,base,password)
    renew_at=time.monotonic()+55*60
    page.set_default_timeout(12000)
    def read(url):
        r=page.request.get(base+'/api/'+url,headers={'Authorization':'Bearer '+token},timeout=18000)
        data=r.json()
        r.dispose()
        if data.get('locked') or data.get('needPassword'):raise ValueError('未获编辑权限')
        return data
    start=clock()
    ids=IDS+list(RECOMPUTE) if recompute else list(IDS)
    pending=[(key,width) for width in ((390,1440) if mobile_first else (1440,390)) for key in RECOMPUTE] if recompute else []
    widths=[1440,390] if switch else []
    if switch:ids=ids+["ACT13","MD24"]
    result=dict(start=start,live=live,session=session(start),evidence={},errors={},ids=ids)
    if recompute:result['recomputeScreens']={}
    found=result['evidence']
    version=None
    visited=set()
    shortline_attempts=set()
    radar_attempts={}
    next_radar_check=0
    next_wash_check=0
    if paired:
        pending=[]
        ids.append('R17')
    if skip_lock:ids.remove('FN029')
    attempted=skip_lock
    def issue(key,err):
        result['errors'][key]=type(err).__name__
    while True:
        if live and session(clock())!=session(start):break
        # Editor sessions last one hour. Refresh between samples, never replay a POST.
        if live and time.monotonic()>=renew_at:
            try:
                token=local_edit_session(page,base,password)
            except Exception as exc:
                issue('session-renewal',exc)
                break
            result.setdefault('sessionRenewals',[]).append(clock())
            renew_at=time.monotonic()+55*60
            if session(clock())!=session(start):break
        try:
            began=clock()
            before=read('state')
            read_state=clock()
            diag=read('diag')
            read_diag=clock()
            if not live:
                assert diag['focusRuntime']['isolated'] is True and before['sessionRole']=='edit'
                assert not inspect_market(before,diag,clock())
                prepare_local_page(page,token)
                page.goto(base+'/nova/index.html#/assets/holdings')
                page.get_by_role('button',name='锁定一笔仓位',exact=True).first.click()
                page.locator('form').filter(has_text='快速锁仓').locator('[name=shares]').wait_for()
                result['prepared']=True
                break
            if not session(start) or session(clock())!=session(start):break
            acquisition=before.get('marketAcquisition') or {}
            market=before.get('marketClock') or {}
            samples=result.setdefault('observations',[])
            if not samples or samples[-1].get('snapshotVersion')!=acquisition.get('snapshotVersion'):
                sample={k:acquisition[k] for k in ('snapshotVersion','rosterSha256','startedAt','stockSnapshotAt',
                    'publishedAt','listings','captureSession','base10m','rosterQuality','sourceComparison','cadence',
                    'primarySkipped','baseInputs','previousContinuous') if k in acquisition}
                sample['batches']=[{k:t.get(k) for k in ('provider','requested','returned','outcome',
                    'startedAt','attemptEndedAt','strategyReadAt','completedAt')} for t in acquisition.get('batchTimings',[]) if isinstance(t,dict)]
                samples.append(dict(sample,at=clock(),market={k:market.get(k) for k in ('day','openDay','trading')}))
            if checkpoint and (not result.get('checkpointAt') or clock()-result['checkpointAt']>=30000):
                result['checkpointAt']=clock()
                try:
                    receipt=storage_sample(read)
                    history=result.setdefault('storageChanges',[])
                    if not history or history[-1]['receipt']!=receipt:
                        history.append(dict(at=clock(),receipt=receipt))
                except Exception as error:
                    issue('market-storage',error)
                # Keep observed request latency separate from provider queue and wire samples.
                timings={}
                for item in (diag.get('backoff') or {}).get('marketRequests') or []:
                    metric=item.get('measurement') or {}
                    provider=metric.get('provider')
                    if provider in ('eastmoney','tencent'):
                        timings[provider]=dict(metric.get('recent') or {})
                        timings[provider].update({k:item.get(k) for k in (
                            'active','queued','cooldownLeftMs','responses403','responses429')})
                        timings[provider].update({k:metric.get(k) for k in (
                            'queueRejected','cooldownRejected','stateRejected')})
                        for scope in ('circuit','historyCircuit'):
                            circuit=metric.get(scope) or {}
                            timings[provider][scope]={k:circuit.get(k) for k in (
                                'openings','recoveries','refused','failures','lastFailureStatus','resumeAt')}
                result.setdefault('readTimings',[]).append(dict(at=began,stateMs=read_state-began,
                    diagMs=read_diag-read_state,readinessMs=clock()-read_diag,recent=timings))
                window={}
                for supplier,history in ((diag.get('backoff') or {}).get('focusQuotes') or {}).items():
                    if supplier not in ('eastmoney','tencent'):continue
                    stats=history.get('currentSession') or {}
                    if stats:
                        window[supplier]={k:stats.get(k) for k in ('day','window','asOf','readAt','batches','requested','inWindow','notDispatched','unavailable','noRow','staleAtReceipt','expiredWaiting','timing','pairedBatches','pairedEmpty','consecutiveEmpty')}
                if window:result.setdefault('focusSamples',[]).append(dict(at=result['checkpointAt'],providers=window))
                with tempfile.NamedTemporaryFile(mode='w',dir=checkpoint.parent,delete=False) as tmp:
                    json.dump(dict(result,partial=True,unverified=sorted(set(ids)-found.keys())),tmp,ensure_ascii=False)
                os.replace(tmp.name,checkpoint)
            batch=inspect_market(before,diag,clock())
            periods={k:v.get('currentSession') for k,v in ((diag.get('backoff') or {}).get('focusQuotes') or {}).items()}
            update_focus_evidence(result,periods,batch.get('MD36'))
            a=before.get('marketAcquisition') or {}
            if nominations and 'FD137' in batch:
                # Same local state receipt. Never copy identities, device data,
                # trading accounts, watch lists or user preferences.
                radar=before.get('opportunityRadar') or {}
                items=radar.get('items')
                rows=None if not isinstance(items,list) else [
                    {key:r[key] for key in ('code','quoteAt','receivedAt','confirmedAt','score','status','revision')
                     if type(r.get(key)) in (str,int,float) and len(str(r[key]))<=64}
                    for r in items if isinstance(r,dict)]
                # The first pass over each publication belongs to the 15-second
                # pool checks. Never hold those behind two radar navigations.
                if paired and a.get('snapshotVersion') in visited:
                    pending_scores=pending_radar_scores(items or [],radar_attempts)
                    if pending_scores and clock()>=next_radar_check:
                        # Verify only the chosen revision. A failure may retry once;
                        # the rest remain eligible even if several arrived together.
                        target=min(pending_scores,key=lambda k:(radar_attempts.get(k,0),k))
                        radar_attempts[target]=radar_attempts.get(target,0)+1
                        try:
                            evidence=radar_screens(page,base,token,session(start),{target})
                            result.setdefault('radarScreens',[]).append(dict(evidence,target=target))
                            if evidence.get('scoreVerified'):radar_attempts[target]=2
                        except Exception as error:issue('R17',error)
                        next_radar_check=clock()+30000
                stamp=radar_publication_stamp(a,radar,read_state)
                if stamp is not None:
                    progress=result.setdefault('radarPublicationReads',[])
                    if not progress or progress[-1]['receipt']!=stamp:
                        progress.append(dict(firstReadAt=read_state,lastReadAt=read_state,receipt=stamp))
                    else:progress[-1]['lastReadAt']=read_state
                radar_log=result.setdefault('radarWindows',[])
                fingerprint=hashlib.sha256(json.dumps([a['snapshotVersion'],rows],sort_keys=True).encode()).hexdigest()
                if radar_log and radar_log[-1]['sha256']==fingerprint:
                    radar_log[-1]['lastReadAt']=read_state
                    radar_log[-1]['reads']+=1
                else:
                    radar_log.append(dict(firstReadAt=read_state,lastReadAt=read_state,reads=1,
                                          version=a['snapshotVersion'],rows=rows,sha256=fingerprint))
            # Background publication may lag the initial scan. Only read its local cache
            # on later passes, after the time-sensitive pool and radar checks.
            if (paired and recompute and 'FD137' in batch and a['snapshotVersion'] in visited
                    and clock()>=next_wash_check and session(clock())==session(start)):
                next_wash_check=clock()+30000
                try:wash_window(result,page,base,token,a,read)
                except Exception as error:issue('wash-publication',error)
            if 'FD137' in batch and a['snapshotVersion']!=version:
                version=a['snapshotVersion']
                # Capture whole receipts; never combine counts from two roster versions.
                # Preserve the first successful repair with its own snapshot and roster.
                if 'SYS12' in batch and 'SYS12' not in found:
                    for key in ('SYS08','SYS12'):found[key]=batch[key]
                if 'MD14' in batch and 'MD14' not in found:found['MD14']=batch['MD14']
                if 'MD15' in batch or 'MD15' not in found:
                    for key in ['MD15','MD16','FD137']:
                        if key in batch:found[key]=batch[key]
                        else:found.pop(key,None)
                cards={}
                if paired and version not in visited:
                    visited.add(version)
                    paired_window(result,page,base,token,a,read,(len(visited)%2==0)!=mobile_first)
                for key,path in (() if paired else POOLS.items()):
                    if key in found:continue
                    try:
                        if pool_get:
                            name=next(n for n,p in RECOMPUTE.values() if p==path)
                            reads=result.setdefault('poolScreens',{}).setdefault(key,[])
                            gaps=result.setdefault('poolGaps',{}).setdefault(key,[])
                            order=(390,1440) if mobile_first else (1440,390)
                            width=next(w for w in order if w!=reads[0]['width']) if reads else order[len(gaps)%2]
                            screen=recompute_screen(page,base,token,width,name,path,a,read_only=True,gaps=gaps)
                            if screen and (read('state').get('marketAcquisition') or {}).get('snapshotVersion')==version:
                                reads.append(screen)
                                if len(reads)==2:found[key]=dict(verifiedWidths=[x['width'] for x in reads],versions=[x['version'] for x in reads])
                            continue
                        sample=pool_sample(read(path),a,clock())
                        if sample:cards[key]=sample
                    except Exception as error:issue(key,error)
                if paired and checkpoint:
                    try:
                        raw=(root/'stocks_snapshot.json').read_bytes()
                        snapshot=json.loads(raw)
                        if snapshot['snapshotVersion']==version and snapshot['at']==a['stockSnapshotAt']:
                            destination=checkpoint.parent/('stocks-'+str(snapshot['at'])+'.json')
                            with destination.open('xb') as out:out.write(raw)
                            result.setdefault('publications',[]).append(dict(version=version,at=snapshot['at'],
                                file=destination.name,sha256=hashlib.sha256(raw).hexdigest()))
                    except (OSError,ValueError,KeyError) as error:issue('publication',error)
                if nominations:
                    for width in (1440,390):
                        try:
                            # After one normal dual-width round, interrupt just one local
                            # GET. Keep the original server and supplier loop running.
                            history=result.get('nominationScreens',[])
                            test_retry=paired and width==390 and {r['width'] for r in history}=={390,1440} and not result.get('retryRequested')
                            if test_retry:result['retryRequested']=clock()
                            screen=nomination_screen(page,base,token,width,version,interrupt=test_retry)
                            result.setdefault('nominationScreens',[]).append(screen)
                        except Exception as error:
                            issue('nomination-'+str(width),error)
                if 'MD16' in batch and not result.get('batchScreens'):
                    screens=[]
                    for width in (1440,390):
                        try:
                            screen=batch_screen(page,base,token,width,a)
                            if screen:screens.append(screen)
                        except Exception as error:issue('coverage-'+str(width),error)
                    if len(screens)==2:result['batchScreens']=screens
                after=read('state')
                if (after.get('marketAcquisition') or {}).get('snapshotVersion')==version:
                    found.update(cards)
                    # One explicit click per pool and width, at most one per generation.
                    # Do not retry writes on timeout or combine values across screens.
                    if pending and session(clock())==session(start) and clock()-start<seconds*1000:
                        key,width=pending.pop(0)
                        try:
                            gaps=result.setdefault('recomputeGaps',{}).setdefault(key,[])
                            sample=recompute_screen(page,base,token,width,*RECOMPUTE[key],a,gaps=gaps)
                            latest=read('state').get('marketAcquisition') or {}
                            if sample and latest.get('snapshotVersion')==version:
                                screens=result['recomputeScreens'].setdefault(key,[])
                                screens.append(sample)
                                if sorted(x['width'] for x in screens)==[390,1440]:
                                    found[key]=dict(verifiedWidths=[x['width'] for x in screens],versions=[x['version'] for x in screens])
                        except Exception as error:issue(key+'-'+str(width),error)
                if nominations and pool_get and any(isinstance(r,dict) and r.get('strategyEvidence')
                                                     for r in (radar.get('items') or [])):
                    try:
                        result.setdefault('radarScreens',[]).append(radar_screens(page,base,token,session(start)))
                    except Exception as error:issue('radarScreens',error)
            if widths and 'FD137' in batch and before.get('marketClock',{}).get('trading') and diag['focusRuntime']['isolated'] is False:
                width=widths.pop(0)
                try:
                    view=switch_view(page,base,token,width,session(start),result.setdefault('volumeViews',[]),
                                     tech=tech,observations=result.setdefault('switchObservations',[]))
                    if view:
                        views=result.setdefault('switchViews',[])
                        views.append(view)
                        if len(views)==2:found['ACT13']=dict(widths=[1440,390],session=session(start))
                except Exception as error:issue('ACT13-'+str(width),error)
                samples=result.get('volumeViews',[])
                for symbol in {v['code'] for v in samples}:
                    pair=[v for v in samples if v['code']==symbol]
                    if [v['width'] for v in pair]==[1440,390]:
                        found['MD24']=pair
                        break
            # Spare time only, after the first pass over each publication.
            if (live and paired and version in visited and 'FD137' in batch and
                version==a.get('snapshotVersion') and version not in shortline_attempts and
                (before.get('pool') or (isinstance(before.get('preselect'),dict) and before['preselect'].get('items'))) and
                30000<=clock()-a['publishedAt']<=240000 and clock()+45000<start+seconds*1000 and
                not result.get('shortlineScreens')):
                shortline_attempts.add(version)
                screens=[]
                try:
                    for width in ((390,1440) if mobile_first else (1440,390)):
                        screen=shortline_screen(page,base,token,width,version)
                        if not screen:break
                        screens.append(screen)
                    if screens and (read('state').get('marketAcquisition') or {}).get('snapshotVersion')==version:
                        result.setdefault('shortlineAttempts',[]).extend(screens)
                        if len(screens)==2 and screens[0]['rows']==screens[1]['rows']:
                            result['shortlineScreens']=screens
                except Exception as error:issue('FD116',error)
            if not attempted and before.get('marketClock',{}).get('openDay') and before['marketClock'].get('trading') and diag['focusRuntime']['isolated'] is False:
                attempted=True
                try:
                    prepare_local_page(page,token)
                    row=lock_once(page,root,base,'600519')
                    if row:found['FN029']=row
                except Exception as error:issue('FN029',error)
        except Exception as error:
            if not live:raise
            issue('market',error)
        if len(found)==len(ids) or clock()-start>=seconds*1000 or session(clock())!=session(start):break
        time.sleep(5)
    if focus_page and 'session-renewal' not in result['errors'] and session(clock())==session(start):
        for width in (1440,390):
            try:
                screen=focus_screen(page,base,token,width)
                result.setdefault('focusScreens',[]).append(screen)
                update_focus_evidence(result,screen['providers'],found.get('MD36'))
            except Exception as error:
                issue('C12-'+str(width),error)
    result.update(end=clock(),unverified=sorted(set(ids)-found.keys()))
    return result


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--live',action='store_true')
    parser.add_argument('--seconds',type=int,default=1350)
    parser.add_argument('--pool-post',action='store_true',help='连续竞价隔离实例额外核对三池双宽重算')
    parser.add_argument('--switch',action='store_true',help='自然连续竞价双宽切股，各执行一次，不延迟原响应')
    parser.add_argument('--roster-root',type=Path,help='离线复核当日与上期交易所名册后启动')
    parser.add_argument('--checkpoint',type=Path,help='独立保存未完成的盘中观测')
    parser.add_argument('--skip-lock',action='store_true',help='保留空簿，仅验行情及指定交互，跳过 FN029')
    parser.add_argument('--pool-get',action='store_true',help='每版每池只读页面一次，按宽度留存独立同批回执')
    parser.add_argument('--tech',choices=['601777','600410'],default='601777',help='切股时的科技样本，医药和半导体保持原代码')
    parser.add_argument('--mobile-first',action='store_true',help='优先补核触控宽度，单版每池仍只读一次')
    parser.add_argument('--focus-page',action='store_true',help='观察结束后核对双宽 C12 实收间隔和发布时效')
    parser.add_argument('--nominations',action='store_true',help='双宽核对原异动轨迹公开提名与定向复取回执')
    args=parser.parse_args()
    if args.nominations and not (args.live and args.skip_lock):parser.error('--nominations 仅用于盘中只读验证')
    if args.focus_page and not args.live:parser.error('--focus-page 仅用于盘中实测')
    if args.mobile_first and not (args.pool_get or args.pool_post):parser.error('--mobile-first 仅适用于股票池验证')
    if args.pool_get and (not args.live or args.pool_post or not args.skip_lock):parser.error('--pool-get 仅用于独立只读盘中验证，请同时指定 --live --skip-lock')
    if args.skip_lock and not args.live:parser.error('--skip-lock 仅可配合 --live')
    if (args.roster_root or args.checkpoint) and not args.live:parser.error('仅盘中采集可指定名册或中间记录')
    if args.checkpoint and (args.checkpoint.exists() or args.checkpoint.resolve()==args.output.resolve()):
        parser.error('请指定独立的新文件')
    if args.switch and not args.live:parser.error('--switch 仅可配合 --live')
    if args.pool_post and not args.live:parser.error('--pool-post 仅可配合 --live')
    if args.output.exists() or not 30<=args.seconds<=2400:parser.error('请使用新文件及 30 至 2400 秒窗口')
    if args.live and not session(clock()):parser.error('仅限北京时间工作日连续竞价，另核服务端交易日')
    with tempfile.TemporaryDirectory() as folder,socket.socket() as sock:
        root=Path(folder)
        sock.bind(('127.0.0.1',0))
        base='http://127.0.0.1:'+str(sock.getsockname()[1])
        port=sock.getsockname()[1]
        sock.close()
        if args.roster_root:seed_roster(args.roster_root,root,session(clock())[0])
        server,password=launch(root,None,None,None,port,intraday=args.live)
        try:
            for _ in range(300):
                if server.poll() is not None:raise RuntimeError('临时实例启动失败')
                try:
                    with urlopen(base+'/api/lock/status',timeout=1):break
                except OSError:time.sleep(.2)
            else:raise TimeoutError('服务响应超时')
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
                page=browser.new_page(service_workers='block')
                report=collect(page,root,base,password,args.live,args.seconds,recompute=args.pool_post,switch=args.switch,checkpoint=args.checkpoint,skip_lock=args.skip_lock,pool_get=args.pool_get,mobile_first=args.mobile_first,focus_page=args.focus_page,nominations=args.nominations,tech=args.tech)
                browser.close()
            with os.fdopen(os.open(args.output,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),'w') as file:
                json.dump(report,file,indent=2,ensure_ascii=False)
            print('unverified',report['unverified'])
        finally:
            server.terminate()
            try:server.wait(timeout=6)
            except subprocess.TimeoutExpired:server.kill();server.wait()


if __name__=='__main__':main()
