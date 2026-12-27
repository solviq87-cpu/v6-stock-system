"""One-off opening observation followed by the original paired intraday check."""
import argparse
import datetime as dt
import fcntl
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import time
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
DAY = '2026-12-28'
ZONE = ZoneInfo('Asia/Shanghai')


def at(hour, minute):
    return dt.datetime(2026, 12, 28, hour, minute, tzinfo=ZONE)


def git(*args):
    return subprocess.check_output(['git', *args], cwd=HERE, text=True).strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('work', type=Path)
    parser.add_argument('--live', action='store_true')
    args = parser.parse_args()
    os.umask(0o077)
    work = args.work.resolve()
    if HERE.parent.parent in (work, *work.parents) or args.work != work:
        parser.error('需仓库外独立绝对目录，不接受链接')
    work.mkdir(mode=0o700, parents=True, exist_ok=True)
    if work.stat().st_mode & 0o077 or work.stat().st_uid != os.getuid():
        parser.error('工作目录须本人独占')
    if args.live and not at(8, 0).timestamp() <= time.time() < at(9, 44).timestamp():
        parser.error('仅限指定交易日早盘')
    session = runpy.run_path(str(HERE/'verify-1149-next-session.py'))
    dest = work/DAY
    dest.mkdir(exist_ok=True)
    os.environ.update(NODE_USE_ENV_PROXY='1', NODE_USE_SYSTEM_CA='1',
                      V6_MARKET_REQUEST_STATE_DIR=str(work/'market-requests'))
    with (dest/'watch.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.live and (dest/'am').exists():
            parser.error('本次已经启动过连续盘')
        sha = git('rev-parse', 'HEAD')
        branch = git('branch', '--show-current')
        if args.live and (branch not in (*session['BRANCHES'], 'candidate/fayo-1227') or git('status','--porcelain')):
            parser.error('仅允许干净的指定开发分支')
        def log(**fields):
            row = json.dumps(dict(at=dt.datetime.now(ZONE).isoformat(), **fields),ensure_ascii=False)
            with (dest/'checks.jsonl').open('a') as f:
                print(row,file=f)
            print(row,flush=True)
        def call(label, cmd, timeout):
            try:
                subprocess.run(cmd,cwd=dest,check=True,timeout=timeout)
                log(step=label,exit=0)
                return True
            except (subprocess.SubprocessError,OSError) as error:
                log(step=label,exit=getattr(error,'returncode',None),failure=type(error).__name__)
                return False
        log(commit=sha,branch=branch,chromium=shutil.which('chromium'),live=args.live,
            node=subprocess.check_output(['node','-v'],text=True).strip())
        if not args.live or time.time()<at(9,14).timestamp():
            probe=dest/f'probe-{time.time_ns()}.json'
            if call('quotes',['node',HERE/'public-quote-probe.js','600000',probe,'tencent,eastmoney,sina'],30):
                log(sources=[{k:s.get(k) for k in ('id','status','httpStatus','failureKind','receivedAt')}
                             for s in json.loads(probe.read_bytes())['sources']])
            if call('roster',[sys.executable,HERE/'exchange-roster.py',work/'roster'],300):
                today=dt.datetime.now(ZONE).date().isoformat()
                rows=runpy.run_path(str(HERE/'exchange-roster.py'))['verified_archive'](work/'roster'/today,today)
                log(rosterDay=today,listed=len(rows))
        if not args.live:
            return
        session['wait_until'](at(9,15))
        if time.time()<at(9,30).timestamp() and not (dest/'opening.jsonl').exists():
            call('opening',['node',HERE/'capture-opening-1228.cjs'],960)
        session['wait_until'](at(9,30))
        if git('rev-parse','HEAD')!=sha or git('status','--porcelain'):
            raise RuntimeError('候选版本已变更')
        log(step='continuous-start')
        session['run']('am',DAY,work,work,at(9,30),at(9,45),sha)
        if not (dest/'am/report.json').is_file():
            raise RuntimeError('缺连续盘报告')
        log(step='continuous-end',unverified=json.loads((dest/'am/report.json').read_bytes())['unverified'])


if __name__=='__main__':
    main()
