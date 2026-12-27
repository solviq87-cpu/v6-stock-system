"""One-off opening observation followed by the original paired intraday check."""
import argparse
import datetime as dt
import fcntl
import json
import hashlib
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


def preflight_seconds(live, cap):
    # Even a cold or broken roster must never occupy the 09:15 slot.
    if not live:
        return cap
    return max(0, min(cap, int(at(9, 14).timestamp() - time.time())))


def roster_check(work, live, log):
    budget = preflight_seconds(live, 300)
    if budget < 1:
        log(step='roster', failure='preflight-window-ended')
        return False
    root = work/'roster'
    today = dt.datetime.now(ZONE).date().isoformat()
    script = HERE/'exchange-roster.py'
    try:
        # Existing valid directories return without network access. A corrupt
        # one is preserved by the original archive writer after replacement.
        subprocess.run([sys.executable, '-I', '-B', script, root, '--recover'],
                       capture_output=True, timeout=budget, check=True)
        archive = runpy.run_path(str(script))
        members = archive['verified_archive'](root/today, today)
        body = (root/today/'roster.json').read_bytes()
        stamp = json.loads(body)['receivedAt']
        if type(stamp) is not int or stamp > time.time_ns()//1000000 or not members:
            raise ValueError('invalid-roster-clock-or-count')
        log(step='roster', rosterDay=today, listed=len(members), receivedAt=stamp,
            sha256=hashlib.sha256(body).hexdigest(), exit=0)
        return True
    except subprocess.CalledProcessError as exc:
        # Persist a bounded diagnostic, never a URL, header or source payload.
        reason = next((v for v in ('stale SZSE report', 'oversize or different-day response',
                                   'incomplete SSE listing', 'incomplete BSE listing',
                                   'incomplete SZSE workbook', 'HTTP Error 429', 'HTTP Error 403',
                                   'HTTP Error 502', 'HTTP Error 503', 'timed out')
                       if v.encode() in (exc.stderr or b'')), 'exchange-read-failed')
        log(step='roster', failure=reason, exit=exc.returncode)
    except Exception as exc:
        log(step='roster', failure=type(exc).__name__)
    return False


def ensure_version(branch, sha):
    if (git('branch','--show-current') != branch or git('rev-parse','HEAD') != sha
            or git('status','--porcelain')):
        raise RuntimeError('候选版本已变更')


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
    if dest.is_symlink() or dest.stat().st_mode & 0o077:
        parser.error('行情档案须为独立私有目录')
    os.environ.update(NODE_USE_ENV_PROXY='1', NODE_USE_SYSTEM_CA='1',
                      V6_MARKET_REQUEST_STATE_DIR=str(work/'market-requests'))
    with (dest/'watch.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.live and (dest/'am').exists():
            parser.error('本次已经启动过连续盘')
        sha = git('rev-parse', 'HEAD')
        branch = git('branch', '--show-current')
        if args.live and (branch not in session['BRANCHES'] or git('status','--porcelain')):
            parser.error('仅允许干净的指定开发分支')
        def log(**fields):
            row = json.dumps(dict(at=dt.datetime.now(ZONE).isoformat(), **fields),ensure_ascii=False)
            with (dest/'checks.jsonl').open('a') as f:
                print(row,file=f)
            print(row,flush=True)
        def call(label, cmd, timeout):
            try:
                # A still-running collector must keep the lock if its parent exits.
                subprocess.run(cmd,cwd=dest,check=True,timeout=timeout,pass_fds=(lock.fileno(),))
                log(step=label,exit=0)
                return True
            except (subprocess.SubprocessError,OSError) as error:
                log(step=label,exit=getattr(error,'returncode',None),failure=type(error).__name__)
                return False
        log(commit=sha,branch=branch,chromium=shutil.which('chromium'),live=args.live,
            node=subprocess.check_output(['node','-v'],text=True).strip())
        if args.live:
            identity = dest/'candidate.json'
            expected = dict(commit=sha, branch=branch, day=DAY)
            if not identity.exists():
                with identity.open('x') as f:
                    json.dump(expected,f)
            elif json.loads(identity.read_bytes()) != expected:
                parser.error('禁止跨版本追加现场证据')
        budget=preflight_seconds(args.live,30)
        if budget:
            probe=dest/f'probe-{time.time_ns()}.json'
            if call('quotes',['node',HERE/'public-quote-probe.js','600000',probe,'tencent,eastmoney,sina'],budget):
                try:
                    log(probe=probe.name,sources=[{k:s.get(k) for k in ('id','status','httpStatus','failureKind','receivedAt')}
                             for s in json.loads(probe.read_bytes())['sources']])
                except (OSError,ValueError,TypeError,KeyError) as error:
                    log(step='quotes-read',failure=type(error).__name__)
            roster_check(work,args.live,log)
        if not args.live:
            return
        session['wait_until'](at(9,15))
        ensure_version(branch,sha)
        if time.time()<at(9,30).timestamp():
            # Resume only future slots. A truncated last line stays in its
            # original file; no synthetic fill and no overwrite on restart.
            segment='opening.jsonl' if not (dest/'opening.jsonl').exists() else f'opening-{time.time_ns()}.jsonl'
            log(step='opening-start',segment=segment)
            call('opening',['node',HERE/'capture-opening-1228.cjs',segment],960)
            if (dest/segment).is_file():
                with (dest/segment).open('rb') as f:
                    log(step='opening-end',segment=segment,sha256=hashlib.file_digest(f,'sha256').hexdigest())
        session['wait_until'](at(9,30))
        ensure_version(branch,sha)
        log(step='continuous-start')
        session['run']('am',DAY,work,work,at(9,30),at(9,45),sha)
        if not (dest/'am/report.json').is_file():
            raise RuntimeError('缺连续盘报告')
        log(step='continuous-end',unverified=json.loads((dest/'am/report.json').read_bytes())['unverified'])


if __name__=='__main__':
    main()
