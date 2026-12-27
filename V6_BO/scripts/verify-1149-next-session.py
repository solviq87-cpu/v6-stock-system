"""One trading date, two isolated sessions. No external account, writes or alerts."""
import argparse
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen
from zoneinfo import ZoneInfo

HERE=Path(__file__).resolve().parent
ZONE=ZoneInfo('Asia/Shanghai')
BRANCHES=('feat/muse-frontend-wiring-20261218','integration/fayo-wb129-phoenix-20261226')


def wait_until(at):
    while (left:=at.timestamp()-time.time())>0:
        time.sleep(min(left,120))


# Capture only research journals from the disposable server. Never carry them
# back into a later session or a production directory as live inputs.
JOURNALS=('signal-evidence','news-evidence','daily-pick-research','auction-observations','fund-batch-archive')


def retain_roster(data,dest,day):
    """Save the server's actual day archive after shutdown, even on seed failure."""
    if dt.date.fromisoformat(day).isoformat()!=day:
        raise ValueError('非标准日期')
    source=data/'exchange-roster'/day
    if source.parent.is_symlink() or source.is_symlink():
        raise ValueError('名册目录不能是链接')
    manifest=source/'roster.json'
    if manifest.is_symlink() or not manifest.is_file():
        raise ValueError('缺失原始名册')
    receipt=json.loads(manifest.read_bytes())
    names=['roster.json']
    for item in receipt['sources']:
        if not re.fullmatch('[a-z0-9-]+',item['label']):
            raise ValueError('非法名册来源')
        names.append(item['label']+'.gz')
    parent=dest/'exchange-roster'
    parent.mkdir(mode=0o700)
    digests={}
    with tempfile.TemporaryDirectory(dir=parent) as temp:
        stage=Path(temp)
        for name in names:
            path=source/name
            if path.is_symlink() or not path.is_file():
                raise ValueError('缺少交易所原始来源')
            with path.open('rb') as src,(stage/name).open('xb') as out:
                shutil.copyfileobj(src,out)
            digests[str(path.relative_to(data))]=hashlib.sha256((stage/name).read_bytes()).hexdigest()
        # Reconstruct membership offline from exactly the compressed copies we keep.
        runpy.run_path(str(HERE/'exchange-roster.py'))['verified_archive'](stage,day)
        stage.rename(parent/day)
    return digests


def retain_journals(data,dest,*,isolated_run=False,day=None):
    manifest={'files':{},'absent':[],'failed':[]}

    def retain_file(path,relative):
        if path.is_symlink() or not path.is_file():
            manifest['failed'].append(str(relative))
            return
        out=dest/relative
        out.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
        digest=hashlib.sha256(path.read_bytes()).hexdigest()
        with out.open('xb') as stream:
            with path.open('rb') as original:
                shutil.copyfileobj(original,stream)
        if hashlib.sha256(out.read_bytes()).hexdigest()!=digest:
            manifest['failed'].append(str(relative))
        else:
            manifest['files'][str(relative)]=digest

    for name in JOURNALS:
        source=data/name
        if source.is_symlink():
            manifest['failed'].append(name)
            continue
        if not source.is_dir():
            manifest['absent'].append(name)
            continue
        try:
            (dest/name).mkdir(mode=0o700)
            for path in sorted(source.rglob('*.json')):
                retain_file(path,path.relative_to(data))
        except OSError:
            manifest['failed'].append(name)
    # Only the isolated collector creates these local learning and auction
    # journals. Never import them as seed data for another session.
    if isolated_run:
        for name in ('stats.json','auction_log.json','auction_snapshot.json'):
            path=data.parent/name
            try:
                if path.exists() or path.is_symlink():
                    retain_file(path,Path('research')/name)
                else:
                    manifest['absent'].append('research/'+name)
            except OSError:
                manifest['failed'].append('research/'+name)
        if day is not None:
            try:
                manifest['files'].update(retain_roster(data,dest,day))
                report=dest/'report.json'
                if report.is_file():
                    expected=manifest['files']['exchange-roster/'+day+'/roster.json']
                    if any(o.get('rosterSha256')!=expected for o in json.loads(report.read_bytes())['observations']
                           if o.get('stockSnapshotAt') and o.get('base10m') is not None):
                        raise ValueError('实采名册摘要不一致')
            except Exception as error:
                manifest['failed'].append('exchange-roster/'+day)
                manifest['rosterError']=str(error)[:120]
    with (dest/'journal-index.json').open('x') as output:
        json.dump(manifest,output,sort_keys=True)
    if manifest['failed']:
        raise OSError('盘中归档存在未通过项，见 journal-index.json')
    return manifest


def record_prior_history(history,dest):
    """Audit optional history separately. Never import an older market snapshot."""
    if history is None:return None
    try:
        if (not history.is_absolute() or history.resolve(strict=True)!=history or
                os.pathsep in str(history) or not history.is_dir() or history.stat().st_mode & 0o077 or
                any(part.lower() in ('public','www','htdocs') for part in history.parts)):
            raise ValueError('需要独立私有日线目录')
        digest=hashlib.sha256()
        files=sorted(history.iterdir())
        if not files or len(files)>10000:raise ValueError('日线文件数无效')
        for f in files:
            if (not re.fullmatch(r'[0-9]{6}\.json',f.name) or f.is_symlink() or not f.is_file() or
                    f.stat().st_mode & 0o077 or not 0<f.stat().st_size<=2*1024*1024):
                raise ValueError('日线目录须仅包含独立证券原档')
            digest.update(f.name.encode()+hashlib.sha256(f.read_bytes()).digest())
        (dest/'prior-history.json').write_text(json.dumps(dict(files=len(files),sha256=digest.hexdigest(),
                scope='prior-session-cache-only',liveQuote=False)))
        return history
    except (OSError,ValueError) as exc:
        (dest/'prior-history.failed').write_text(type(exc).__name__)
        return None


def service_start(block,start):
    # The original server takes its own 09:15–09:25 auction observations.
    # Do not start the continuous-trading validator during that interval.
    return start-dt.timedelta(minutes=17) if block=='am' else start


def run(block,day,work,source,start,stop,sha,prior_history=None,*,sys11=False):
    from playwright.sync_api import sync_playwright
    probe=runpy.run_path(str(HERE/'verify-1149-intraday.py'))
    clock=probe['clock']
    session=probe['session']
    if not service_start(block,start).timestamp()<=time.time()<stop.timestamp():return
    # Explicit PM tradeoff: reserve the last natural scan, never launch another collector.
    detach=stop.replace(hour=14,minute=44)
    detached=sys11 and block=='pm' and time.time()<detach.timestamp()-120
    roster=work/'roster'
    dest=work/day/block
    with tempfile.TemporaryDirectory() as folder:
        root=Path(folder)
        if (roster/day/'roster.json').is_file():
            try:probe['seed_roster'](roster,root,day)
            except (ValueError,OSError,subprocess.SubprocessError):
                shutil.rmtree(root/'data/exchange-roster',ignore_errors=True)
        # Carry only vendor history and throttle state. No credentials, old stock publications or orders.
        caches={'.kline_cache':'.kline_cache','.v6-private/market-requests':'market-requests'}
        for target,seed in caches.items():
            if (source/seed).is_dir():shutil.copytree(source/seed,root/target)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        # Bind failure leaves no claimed session. Reserve exclusively
        # before launch, so a live/uncertain prior process cannot be duplicated.
        dest.mkdir(mode=0o700)
        (dest/'source.json').write_text(json.dumps(dict(commit=sha,day=day,window=block,serviceStart=clock(),validationStart=start.isoformat())))
        base='http://127.0.0.1:'+str(port)
        selected=record_prior_history(prior_history,dest)
        proc,password=probe['launch'](root,None,None,None,port,intraday=True,prior_history=selected)
        try:
            for _ in range(300):
                if proc.poll() is not None:raise RuntimeError('启动失败')
                try:
                    with urlopen(base+'/api/lock/status',timeout=1):break
                except OSError:time.sleep(.2)
            else:raise TimeoutError('启动超时')
            wait_until(start)
            if proc.poll() is not None:raise RuntimeError('竞价观察进程意外退出')
            if not session(clock()) or session(clock())[0]!=day:return
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
                page=browser.new_page(service_workers='block')
                seconds=int((detach if detached else stop).timestamp()-time.time())-35
                if seconds<30 or not session(clock()):return
                result=probe['collect'](page,root,base,password,True,seconds,recompute=True,skip_lock=True,
                    paired=True,mobile_first=block=='pm',nominations=True,focus_page=True,checkpoint=dest/'partial.json')
                browser.close()
                with (dest/'report.json').open('x') as out:json.dump(result,out,ensure_ascii=False)
                if detached:
                    try:
                        observe=runpy.run_path(str(HERE/'verify-sys11-detached.py'))['observe']
                        observe(pw,probe,proc,root,dest,base,password,stop)
                    except Exception as error:
                        (dest/'sys11.failed').write_text(type(error).__name__)
        finally:
            proc.terminate()
            try:proc.wait(timeout=10)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()
            try:
                retain_journals(root/'data',dest,isolated_run=True,day=day)
            finally:
                for target,seed in caches.items():
                    if (root/target).is_dir():shutil.copytree(root/target,dest/seed)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('date',type=dt.date.fromisoformat)
    parser.add_argument('work',type=Path)
    parser.add_argument('--seed',type=Path,required=True)
    parser.add_argument('--prior-history',type=Path,help='只读上个交易日的独立日线目录，不带入行情快照')
    parser.add_argument('--arm',action='store_true')
    parser.add_argument('--sys11',action='store_true',help='仅下午提前至14:44结束页面轮询，双端关闭后原进程观察至复盘落盘或16:00')
    args=parser.parse_args()
    os.umask(0o077)
    os.environ.update(NODE_USE_ENV_PROXY='1',NODE_USE_SYSTEM_CA='1')
    if args.date.weekday()>=5:parser.error('周末禁止启动')
    day=args.date.isoformat()
    work=args.work.resolve(strict=True)
    if HERE.parent.parent in (work,*work.parents):parser.error('不要将行情保存在仓库内')
    def at(h,m):return dt.datetime.combine(args.date,dt.time(h,m),ZONE)
    def git(*args):
        return subprocess.check_output(['git',*args],cwd=HERE,text=True).strip()
    branch=git('branch','--show-current')
    if branch not in BRANCHES:parser.error('不是指定开发分支')
    windows=[('am',at(9,30),at(11,30)),('pm',at(13,0),at(14,57))]
    daydir=work/day
    seed=args.seed.resolve(strict=True)
    print('plan',day,[(k,str(service_start(k,t)),str(t),str(end)) for k,t,end in windows],flush=True)
    if args.sys11:print('SYS11: 14:44 双端关闭观察，16:00 截止；仅当下午及时启动',flush=True)
    if not args.arm:return
    daydir.mkdir(mode=0o700,exist_ok=True)
    with (daydir/'watch.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        for block,start,stop in windows:
            if time.time()>=stop.timestamp() or (daydir/block).exists():continue
            boot=service_start(block,start)
            wait_until(boot-dt.timedelta(minutes=6))
            if git('branch','--show-current')!=branch:raise RuntimeError('分支已变动')
            if not (work/'roster'/day/'roster.json').exists():
                try:
                    subprocess.run([sys.executable,'-I','-B',str(HERE/'exchange-roster.py'),str(work/'roster')],
                                   timeout=300,check=True)
                except subprocess.SubprocessError:print('名册未就绪，保留服务端原渠道复取',flush=True)
            wait_until(boot)
            if time.time()>=stop.timestamp() or git('branch','--show-current')!=branch:continue
            if block=='pm' and (daydir/'am/market-requests').exists():seed=daydir/'am'
            try:run(block,day,work,seed,start,stop,git('rev-parse','HEAD'),args.prior_history,sys11=args.sys11)
            except Exception as error:
                print(block,type(error).__name__,flush=True)
                (daydir/(block+'.failed')).write_text(type(error).__name__)
        print('finished',day,flush=True)


if __name__=='__main__':main()
