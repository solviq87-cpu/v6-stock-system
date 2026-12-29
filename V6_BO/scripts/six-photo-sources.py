#!/usr/bin/env python3
"""Explicit six-photo small-sample runner. No account creation, paid requests or orders."""
import base64,hashlib,runpy
import argparse,contextlib,copy,datetime,errno,importlib.metadata,io,json,math,os,pathlib,re,signal,subprocess,sys,tempfile,threading,time,urllib.request
ROOT=pathlib.Path(__file__).resolve().parent.parent
CATALOG=json.loads((ROOT/'config/six-photo-sources.json').read_text())
ENTRIES={e['id']:e for e in CATALOG['entries']}

def validate(code,start,end,fund):
    if not re.fullmatch(r'(60|68|00|30)\d{4}',code) or not re.fullmatch(r'\d{6}',fund): raise ValueError('证券代码无效')
    a,b=datetime.date.fromisoformat(start),datetime.date.fromisoformat(end)
    if a>b or (b-a).days>31 or b>datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).date(): raise ValueError('区间无效')

def frame(df):
    if df is None or len(df)==0: raise ValueError('empty-data')
    # Project only public fields. Keep exact native names/units; normalization is separately verified.
    columns=[str(c) for c in df.columns]
    for key in ['日期','时间','date','day']:
        if key in df.columns:
            df=df.sort_values(key,kind='stable');break
    if len(columns)>80: raise ValueError('too-many-fields')
    return {'columns':columns,'records':json.loads(df.tail(200).to_json(orient='records',date_format='iso',force_ascii=False)),'truncated':len(df)>200}

def akshare_interface(sdk, preferred, legacy=None):
    # Renamed APIs have no alias in newer AKShare. Only absence selects the old
    # SDK entry point: a failed request or malformed current API must propagate.
    missing=object();method=getattr(sdk,preferred,missing);used=preferred
    if method is missing and legacy:
        method=getattr(sdk,legacy,missing);used=legacy
    if method is missing or not callable(method):raise AttributeError('unsupported-akshare-interface: '+preferred)
    return used,method

def worker(ident,code,start,end,fund,minute_slot=None):
    e=ENTRIES[ident]
    if e['requires']!='public': return {'status':'client-required' if e['requires']=='client' else 'credentials-required','requestAttempted':False,'reason':'本批不创建账号、使用付费额度或连接交易客户端'}
    if e['provider']=='akshare':
        import akshare as ak
        if ident=='akshare.daily':
            used,method=akshare_interface(ak,'stock_zh_a_hist_em','stock_zh_a_hist')
            df=method(symbol=code,period='daily',start_date=start.replace('-',''),end_date=end.replace('-',''),adjust='')
        elif ident=='akshare.minute.em':
            used,method=akshare_interface(ak,'stock_zh_a_hist_min_em')
            df=method(symbol=code,start_date=start+' 09:30:00',end_date=end+' 15:00:00',period='5',adjust='')
        else:
            used,method=akshare_interface(ak,'stock_zh_a_hist_min_sina','stock_zh_a_minute')
            df=method(symbol=('sh' if code.startswith('6') else 'sz')+code,period='5',adjust='')
        # All three APIs must keep the requested bars before frame() applies its 200-record cap.
        if df is not None and len(df):
            time_field = next((key for key in ('日期', '时间', 'date', 'day') if key in df.columns), None)
            if time_field is not None:
                try:
                    dates = [datetime.date.fromisoformat(str(value)[:10]).isoformat() for value in df[time_field]]
                except ValueError:
                    return {'status': 'unavailable', 'reason': 'invalid-bar-source-date', 'interfaceUsed': used}
                df = df[[start <= day <= end for day in dates]]
                if not len(df):
                    return {'status': 'unavailable', 'reason': 'no-bars-in-requested-window', 'interfaceUsed': used}
        data=frame(df)
        contract={'schemaVersion':1,'purpose':'research-only','upstream':e['upstream'],
            'frequencyRequested':'1d' if e['kind']=='daily' else '5min','adjustmentRequested':'none',
            'adjustmentVerified':None,'volumeUnit':None,'amountUnit':None,'delayed':None,'delayMs':None,
            'sourceTimeField':next((key for key in ['日期','时间','date','day'] if key in data['columns']),None),
            'sourceTimeKind':'bar-date' if e['kind']=='daily' else 'bar-time',
            'sourceTimeVerified':None,'originalQuoteAt':None,'canTrade':False}
        return {'status':'returned','data':data,'sdkVersion':importlib.metadata.version('akshare'),
            'interfaceUsed':used,'legacyInterfaceUsed':used!=e['interface'],'dataContract':contract}
    if e['provider']=='efinance':
        import efinance as ef
        if ident=='efinance.daily': df=ef.stock.get_quote_history(code,beg=start.replace('-',''),end=end.replace('-',''),klt=101,fqt=0)
        elif ident=='efinance.fund.nav': df=ef.fund.get_quote_history(fund)
        else: df=ef.stock.get_realtime_quotes()
        if ident=='efinance.realtime':
            if '股票代码' not in df.columns: raise ValueError('missing-stock-code')
            df=df[df['股票代码'].astype(str)==code]
        return {'status':'returned','data':frame(df),'sdkVersion':importlib.metadata.version('efinance')}
    if e['provider']=='baostock':
        import baostock as bs
        from baostock_transport import install_baostock_transport
        install_baostock_transport()
        with contextlib.redirect_stdout(io.StringIO()):
            if minute_slot and minute_gate(start)[0]!=minute_slot:raise ValueError('slot-changed')
            lg=bs.login()
            if lg.error_code!='0': raise ValueError('login-failed')
            try:
                minute=e['kind']=='minute';fields='date,time,code,open,high,low,close,volume,amount,adjustflag' if minute else 'date,code,open,high,low,close,volume,amount,adjustflag,tradestatus'
                rs=bs.query_history_k_data_plus(('sh.' if code.startswith('6') else 'sz.')+code,fields,start_date=start,end_date=end,frequency='5' if minute else 'd',adjustflag='3')
                if rs.error_code!='0':raise ValueError('query-failed')
                rows=[]
                while rs.next():
                    if len(rows)>=200:break
                    rows.append(dict(zip(rs.fields,rs.get_row_data())))
                if not rows:raise ValueError('empty-data')
            finally:bs.logout()
        return {'status':'returned','data':{'records':rows,'columns':rs.fields,'truncated':len(rows)==200},'sdkVersion':importlib.metadata.version('baostock')}
    if e['provider']=='easyquotation':
        import easyquotation
        # Exact provider from photo 06; no silent switch to Tencent and claim Sina success.
        result=easyquotation.use('sina').real([code])
        row=result.get(code) or result.get(('sh' if code.startswith('6') else 'sz')+code)
        if not isinstance(row,dict) or not row:raise ValueError('empty-data')
        return {'status':'returned','data':{'records':[{'code':code,**row}],'columns':list(row),'truncated':False},'sdkVersion':importlib.metadata.version('easyquotation')}
    if e['provider']=='cninfo':
        import urllib.parse
        fields={'pageNum':1,'pageSize':5,'tabName':'fulltext','column':'sse' if code.startswith('6') else 'szse','searchkey':code,'seDate':start+'~'+end,'sortName':'time','sortType':'desc','isHLtitle':'false'}
        req=urllib.request.Request('https://www.cninfo.com.cn/new/hisAnnouncement/query',data=urllib.parse.urlencode(fields).encode())
        with urllib.request.urlopen(req,timeout=10) as r:
            raw=r.read(1024*1024+1)
            if len(raw)>1024*1024:raise ValueError('size')
            payload=json.loads(raw)
        rows=payload.get('announcements')
        if not isinstance(rows,list) or not rows:raise ValueError('empty-data')
        rows=[{k:x.get(k) for k in ['secCode','announcementId','announcementTitle','announcementTime','adjunctUrl']} for x in rows if x.get('secCode')==code]
        if not rows:raise ValueError('wrong-symbol-or-empty')
        return {'status':'returned','data':{'records':rows,'columns':list(rows[0]),'truncated':False},'structuredApiTested':False}
    raise ValueError('unimplemented')

def collect(ident,code,start,end,fund,timeout=25,minute_slot=None):
    entry=ENTRIES[ident];base={**entry,'instrument':{'kind':'fund' if entry['kind']=='fund-nav' else 'stock','code':fund if entry['kind']=='fund-nav' else code}}
    if entry['requires']!='public': return {**base,**worker(ident,code,start,end,fund),'observedAt':int(time.time()*1000)}
    try:
        r=subprocess.run([sys.executable,str(pathlib.Path(__file__).resolve()),'--worker',ident,'--code',code,'--start',start,'--end',end,'--fund-code',fund,
            *(['--minute-slot',minute_slot] if minute_slot else [])],capture_output=True,timeout=timeout)
        received=int(time.time()*1000)
        if r.returncode or len(r.stdout)>2*1024*1024:raise ValueError('worker-failed')
        result=json.loads(r.stdout)
        # Save the actual isolated SDK worker output, not a re-serialized bar
        # or a claimed exchange network packet. Existing full banks are unchanged.
        proof=({'workerBytes':base64.b64encode(r.stdout).decode('ascii'),
                'workerSha256':hashlib.sha256(r.stdout).hexdigest()} if minute_slot and result.get('status')=='returned' else {})
        return {**base,**result,**proof,'requestAttempted':result.get('status')!='dependency-missing','observedAt':received}
    except subprocess.TimeoutExpired:return {**base,'status':'timeout','requestAttempted':True,'observedAt':int(time.time()*1000)}
    except Exception:return {**base,'status':'unavailable','requestAttempted':True,'observedAt':int(time.time()*1000)}

def safe_path(file):
    p=pathlib.Path(file).absolute()
    if any(x.is_symlink() for x in [p,*p.parents]):raise ValueError('symlink')
    return p

def sync_directory(directory):
    # Windows cannot reliably open/fsync a directory through Python. Keep file
    # fsync and atomic publication mandatory; tolerate only bounded unsupported
    # directory-entry sync errors on this platform and preserve all other I/O errors.
    try:d=os.open(directory,os.O_RDONLY)
    except OSError as error:
        if sys.platform=='win32' and error.errno in (errno.EACCES,errno.EPERM,errno.EINVAL,errno.EISDIR):return False
        raise
    try:
        try:os.fsync(d)
        except OSError as error:
            if sys.platform=='win32' and error.errno in (errno.EACCES,errno.EPERM,errno.EINVAL,errno.EISDIR):return False
            raise
    finally:os.close(d)
    return True

def publish(file,data):
    dest=safe_path(file);dest.parent.mkdir(parents=True,exist_ok=True)
    fd,temp=tempfile.mkstemp(prefix='.six-photo-',dir=dest.parent)
    try:
        with os.fdopen(fd,'w',encoding='utf8') as f:json.dump(data,f,ensure_ascii=False,allow_nan=False);f.write('\n');f.flush();os.fsync(f.fileno())
        os.link(temp,dest)
        sync_directory(dest.parent)
    finally:os.unlink(temp)

def refresh_quote(report,code,start,end,fund,collector=None):
    if report.get('schemaVersion')!=1 or report.get('mode')!='six-photo-source-backups' or report.get('scope')!=CATALOG['scope'] or report.get('code')!=code or report.get('start')!=start or report.get('end')!=end or report.get('canTrade') is not False or report.get('paidServicesUsed') is not False or report.get('verifiedLive') is not False: raise ValueError('refresh-base')
    rows=report.get('sources')
    if not isinstance(rows,list) or len(rows)!=len(ENTRIES) or {x.get('id') for x in rows}!=set(ENTRIES):raise ValueError('refresh-rows')
    result=(collector or collect)('easyquotation.realtime',code,start,end,fund)
    updated=copy.deepcopy(report)
    updated['sources']=[result if x['id']=='easyquotation.realtime' else x for x in updated['sources']]
    updated['generatedAt']=int(time.time()*1000)
    return updated

def activate(file,data):
    dest=safe_path(file);dest.parent.mkdir(parents=True,exist_ok=True)
    if dest.exists() and not dest.is_file():raise ValueError('active-type')
    fd,temp=tempfile.mkstemp(prefix='.six-photo-active-',dir=dest.parent)
    try:
        with os.fdopen(fd,'w',encoding='utf8') as f:json.dump(data,f,ensure_ascii=False,allow_nan=False);f.write('\n');f.flush();os.fsync(f.fileno())
        os.replace(temp,dest)
        sync_directory(dest.parent)
    finally:
        if os.path.exists(temp):os.unlink(temp)

def plan():
    # Publish the cheap timestamped quote last; a slow historical/market call must not age it out.
    return [ident for ident in ENTRIES if ident!='easyquotation.realtime']+['easyquotation.realtime']

# Optional, explicit one-shot capture. No automatic loop, activation, network
# roster refresh, other SDK or overwrite of the operator's multi-source bank.
CHINA=datetime.timezone(datetime.timedelta(hours=8))
def private_minutes_dir(directory):
    p=safe_path(directory)
    if not pathlib.Path(directory).is_absolute() or p!=p.resolve() or ROOT.parent in [p,*p.parents] or any(
            part.lower() in ('public','www','htdocs') for part in p.parts):raise ValueError('private-root')
    p.mkdir(mode=0o700,exist_ok=True)
    st=p.stat()
    if not p.is_dir() or hasattr(os,'getuid') and (st.st_mode&0o077 or st.st_uid!=os.getuid()):raise ValueError('private-mode')
    return p

def minute_gate(day):
    if os.environ.get('V6_LOCAL_READONLY_MARKET')=='1' or os.environ.get('V6_ISOLATED_BOOT_SMOKE')=='1':
        raise PermissionError('read-only')
    for filename,scope,access,key in [
            ('data-source-catalog.json','private-research','enabled-private-research','upstream'),
            ('data-source-registry-2026.json','source-discovery-and-research-governance','guarded-research','upstreamGroup')]:
        policy=json.loads(safe_path(ROOT/'config'/filename).read_text(encoding='utf8'))
        rows=[r for r in policy['sources'] if r['id']=='baostock']
        if (policy['schemaVersion']!=1 or policy['scope']!=scope or len(rows)!=1 or rows[0][key]!='baostock'
            or rows[0]['access']!=access or key=='upstream' and rows[0]['adapter']!='optional-python'):
            raise PermissionError('minute-permission')
    e=ENTRIES['baostock.minute']
    if (e['provider'],e['upstream'],e['requires'],e['kind'],e['interface'])!=('baostock','baostock','public','minute','query_history_k_data_plus'):
        raise PermissionError('minute-adapter')
    calendar_path=os.environ.get('V6_TRADING_CALENDAR_FILE') or ROOT/'config'/('research-calendar-'+day[:4]+'.json')
    calendar=json.loads(safe_path(calendar_path).read_text(encoding='utf8'))
    days=[r for r in calendar['sessions'] if r['date']==day]
    if (calendar['schemaVersion']!=1 or not calendar['from']<=day<=calendar['to'] or
        len(days)!=1 or days[0]['open'] is not True):raise ValueError('closed-day')
    now=time.time_ns()//1000000
    china=datetime.datetime.fromtimestamp(now/1000,CHINA)
    minute=china.hour*60+china.minute
    if china.date().isoformat()!=day or not (575<=minute<695 or 785<=minute<905):raise ValueError('not-closed-slot')
    return f'{china.hour:02d}{china.minute//5*5:02d}',now

def collect_minute(root,roster,code,day,fund):
    slot,_=minute_gate(day)
    directory=safe_path(pathlib.Path(roster)/day)
    manifest=directory/'roster.json'
    if not safe_path(manifest).is_file() or manifest.stat().st_size>8000000:raise ValueError('invalid-roster')
    for file in directory.glob('*.gz'):
        if not safe_path(file).is_file() or file.stat().st_size>8010000:raise ValueError('invalid-archive')
    raw=manifest.read_bytes()
    data=json.loads(raw)
    archive=runpy.run_path(str(ROOT/'scripts/exchange-roster.py'))
    members=archive['verified_archive'](directory,day)
    if code not in members or (data.get('changes') or {}).get('status')=='differences-pending' or manifest.read_bytes()!=raw:
        raise ValueError('membership')
    target=private_minutes_dir(private_minutes_dir(root)/day)
    dest=private_minutes_dir(target/code)/(slot+'.json')
    guard=target/'.baostock-lock'
    # A durable slot reservation survives a failed worker. Keep providers
    # serialized across codes and retain failed attempts for diagnosis.
    with guard.open('x'):pass
    try:
        current,started=minute_gate(day)
        if current!=slot or type(data['receivedAt']) is not int or data['receivedAt']>started or dest.exists():
            raise ValueError('slot-or-roster')
        last=safe_path(target/'.baostock-last')
        if last.exists() and (not last.is_file() or last.stat().st_size>32 or started-int(last.read_text())<15000):
            raise ValueError('rate-limit')
        publish(dest.with_suffix('.attempt'),{'day':day,'code':code,'slot':slot,'startedAt':started})
        activate(last,started)
        result=collect('baostock.minute',code,day,day,fund,minute_slot=slot)
        report={'schemaVersion':1,'mode':'six-photo-source-backups','scope':CATALOG['scope'],'code':code,'start':day,'end':day,
            'selection':'baostock.minute','slot':slot,'startedAt':started,'rosterHash':hashlib.sha256(raw).hexdigest(),
            'generatedAt':time.time_ns()//1000000,'canTrade':False,'verifiedLive':False,'paidServicesUsed':False,'sources':[result]}
        publish(dest,report)
        print(json.dumps({'id':'baostock.minute','code':code,'day':day,'slot':slot,'status':result['status'],
            'observedAt':result['observedAt'],'verifiedLive':False}),flush=True)
    finally:guard.unlink()

def main():
    p=argparse.ArgumentParser();p.add_argument('--code',required=True);p.add_argument('--fund-code',default='161725');p.add_argument('--start',required=True);p.add_argument('--end',required=True);p.add_argument('--output');p.add_argument('--refresh-quote-from');p.add_argument('--active-output');p.add_argument('--interval-seconds',type=int,default=0);p.add_argument('--worker',choices=list(ENTRIES))
    p.add_argument('--minute-only',metavar='PRIVATE_ROOT',help='单股当日已闭合的 BaoStock 五分钟研究回执，只写独立私有目录')
    p.add_argument('--roster-root',help='已核实的本地交易所名册根目录')
    p.add_argument('--minute-slot',help=argparse.SUPPRESS)
    a=p.parse_args();validate(a.code,a.start,a.end,a.fund_code)
    if a.minute_only is not None:
        if not a.minute_only or a.start!=a.end or a.worker or a.minute_slot or a.output or a.active_output or a.refresh_quote_from or a.interval_seconds:
            raise ValueError('minute-only-mode')
        os.umask(0o077)
        collect_minute(a.minute_only,a.roster_root or ROOT/'data/exchange-roster',a.code,a.start,a.fund_code)
        return
    if a.roster_root is not None or a.minute_slot is not None and (a.worker!='baostock.minute' or a.start!=a.end or minute_gate(a.start)[0]!=a.minute_slot):
        raise ValueError('invalid-worker-slot')
    if a.interval_seconds!=0 and not 15<=a.interval_seconds<=3600:raise ValueError('interval')
    if a.refresh_quote_from:
        if a.worker or a.output or not a.active_output:raise ValueError('refresh-mode')
        source=safe_path(a.refresh_quote_from);target=safe_path(a.active_output)
        if source==target or not source.is_file() or source.stat().st_size>8*1024*1024:raise ValueError('refresh-path')
        report=json.loads(source.read_text(encoding='utf8'));stopping=threading.Event()
        signal.signal(signal.SIGTERM,lambda *args:stopping.set());signal.signal(signal.SIGINT,lambda *args:stopping.set())
        while not stopping.is_set():
            report=refresh_quote(report,a.code,a.start,a.end,a.fund_code)
            activate(target,report)
            print(json.dumps({'mode':'quote-refresh','generatedAt':report['generatedAt'],'quoteStatus':next(x['status'] for x in report['sources'] if x['id']=='easyquotation.realtime')},ensure_ascii=False),flush=True)
            if not a.interval_seconds or stopping.wait(a.interval_seconds):break
        return
    if a.active_output or a.interval_seconds:raise ValueError('refresh-required')
    if a.worker:
        try:
            with contextlib.redirect_stdout(io.StringIO()):r=worker(a.worker,a.code,a.start,a.end,a.fund_code,a.minute_slot)
        except ModuleNotFoundError:r={'status':'dependency-missing','error':'需要隔离环境安装对应SDK'}
        except Exception as e:r={'status':'unavailable','errorType':type(e).__name__}
        print(json.dumps(r,ensure_ascii=False,allow_nan=False));return
    if not a.output:raise ValueError('output-required')
    dest=safe_path(a.output)
    if dest.exists():raise ValueError('no-overwrite')
    # Serial workers avoid competing BaoStock sessions and unbounded full-market requests.
    results_by_id={}
    for ident in plan():
        result=collect(ident,a.code,a.start,a.end,a.fund_code);results_by_id[ident]=result
        print(json.dumps({'id':ident,'status':result['status']},ensure_ascii=False),flush=True)
    results=[results_by_id[ident] for ident in ENTRIES]
    report={'schemaVersion':1,'mode':'six-photo-source-backups','scope':CATALOG['scope'],'code':a.code,'start':a.start,'end':a.end,'generatedAt':int(time.time()*1000),'canTrade':False,'verifiedLive':False,'paidServicesUsed':False,'sources':results,'photo08Checks':CATALOG['photo08Checks']}
    publish(dest,report)
if __name__=='__main__':
    try:main()
    except Exception:print('六图取数参数或发布失败，旧文件未覆盖',file=sys.stderr);sys.exit(1)
