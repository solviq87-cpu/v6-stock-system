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


def at(hour, minute, day=DAY):
    return dt.datetime.combine(dt.date.fromisoformat(day), dt.time(hour, minute), ZONE)


def git(*args):
    return subprocess.check_output(['git', *args], cwd=HERE, text=True).strip()


def preflight_seconds(live, cap, day=DAY):
    # Even a cold or broken roster must never occupy the 09:15 slot.
    if not live:
        return cap
    return max(0, min(cap, int(at(9, 14, day).timestamp() - time.time())))


def roster_check(work, live, log, day=DAY):
    # Use the selected session for the deadline. The exchange response is
    # still checked against its real Shanghai retrieval date, never re-dated.
    budget = preflight_seconds(live, 300, day)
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
                                   'incomplete SSE listing', 'incomplete BSE listing', 'wrong BSE scope',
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


QUOTES = ('tencent', 'eastmoney', 'sina')
# Neither a successful transport nor the rate governor grants source access.
def permitted_sources():
    try:
        path = HERE.parent/'config/data-source-catalog.json'
        if path.is_symlink():
            return ()
        catalog = json.loads(path.read_bytes())
        if catalog['schemaVersion'] != 1 or catalog['scope'] != 'private-research':
            return ()
        rows = catalog['sources']
        def enabled(provider):
            matches = [r for r in rows if r['id'] == provider]
            return (len(matches) == 1 and matches[0]['adapter'] == 'public-quotes'
                    and matches[0]['upstream'] == provider
                    and matches[0]['access'] == 'enabled-private-research')
        return tuple(provider for provider in QUOTES if enabled(provider))
    except (OSError, TypeError, KeyError, ValueError):
        return ()


def capture_auction(dest, branch, sha, call, log, day=DAY):
    # A failed child has been reaped by subprocess.run. Never reuse a
    # partially written segment, re-date a gap or retry a supplier denial.
    for attempt, delay in enumerate((0, 3, 10), 1):
        if time.time()+delay >= at(9,30,day).timestamp():
            return
        if delay:
            time.sleep(delay)
        ensure_version(branch,sha)
        if not set(QUOTES[:2]).intersection(permitted_sources()):
            log(step='opening', failure='permission-pending')
            return
        if time.time() >= at(9,30,day).timestamp():
            return
        fresh = attempt==1 and not (dest/'opening.jsonl').exists()
        segment='opening.jsonl' if fresh else f'opening-{time.time_ns()}.jsonl'
        log(step='opening-start',segment=segment,attempt=attempt)
        ok=call('opening',['node',HERE/'capture-opening-1228.cjs',segment,'--day',day],960)
        if (dest/segment).is_file():
            with (dest/segment).open('rb') as f:
                log(step='opening-end',segment=segment,sha256=hashlib.file_digest(f,'sha256').hexdigest())
        if ok:
            return


def capture_continuous(session, work, dest, branch, sha, log, day=DAY):
    for attempt, delay in enumerate((0, 3, 10), 1):
        if delay:
            time.sleep(delay)
        ensure_version(branch,sha)
        # The paired server is multi-source and cannot disable individual
        # quote families. Do not start it on a partially permitted route.
        if permitted_sources() != QUOTES:
            log(step='continuous', failure='permission-pending',
                missing=[p for p in QUOTES if p not in permitted_sources()])
            return False
        if time.time() >= at(9,44,day).timestamp():
            break
        log(step='continuous-start',attempt=attempt)
        try:
            session['run']('am',day,work,work,at(9,30,day),at(9,45,day),sha)
        except Exception as error:
            # run reserves am only after binding the loopback socket. Once
            # reserved, a process may have started; never start a second one.
            retry=(isinstance(error,OSError) and not (dest/'am').exists()
                   and attempt<3 and time.time()+10<at(9,44,day).timestamp())
            log(step='continuous',failure=type(error).__name__,retry=retry)
            if not retry:
                raise
            continue
        if (dest/'am/report.json').is_file():
            log(step='continuous-end',unverified=json.loads((dest/'am/report.json').read_bytes())['unverified'])
            return True
        break
    raise RuntimeError('缺连续盘报告')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('work', type=Path)
    parser.add_argument('--live', action='store_true')
    parser.add_argument('--day', default=DAY, help='明确的上海市场日期，默认仅用于回放 2026-12-28')
    args = parser.parse_args()
    try:
        if dt.date.fromisoformat(args.day).isoformat() != args.day:
            raise ValueError('invalid date label')
    except ValueError:
        parser.error('--day 必须是 YYYY-MM-DD 的真实日期')
    if args.live and args.day != dt.datetime.now(ZONE).date().isoformat():
        parser.error('实采目标日必须是当前上海日期；不得把旧日或未来日当作当前行情')
    os.umask(0o077)
    work = args.work.resolve()
    if HERE.parent.parent in (work, *work.parents) or args.work != work:
        parser.error('需仓库外独立绝对目录，不接受链接')
    work.mkdir(mode=0o700, parents=True, exist_ok=True)
    if work.stat().st_mode & 0o077 or work.stat().st_uid != os.getuid():
        parser.error('工作目录须本人独占')
    if args.live and not at(8, 0, args.day).timestamp() <= time.time() < at(9, 44, args.day).timestamp():
        parser.error('仅限目标日早盘')
    session = runpy.run_path(str(HERE/'verify-1149-next-session.py'))
    dest = work/args.day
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
        allowed=permitted_sources()
        log(step='source-access',allowed=allowed,blocked=[p for p in QUOTES if p not in allowed])
        # The browser is needed for the continuous session only. Record its
        # readiness even when a provider is blocked; never lose the opening.
        try:
            from playwright.sync_api import sync_playwright
        except ImportError as error:
            log(step='continuous-preflight', failure=type(error).__name__,
                dependency='playwright.sync_api')
        else:
            log(step='continuous-preflight', playwrightImport=True)
        if args.live and set(QUOTES[:2]).intersection(allowed):
            identity = dest/'candidate.json'
            expected = dict(commit=sha, branch=branch, day=args.day)
            if not identity.exists():
                with identity.open('x') as f:
                    json.dump(expected,f)
            elif json.loads(identity.read_bytes()) != expected:
                parser.error('禁止跨版本追加现场证据')
        budget=preflight_seconds(args.live,30,args.day)
        if budget:
            probe=dest/f'probe-{time.time_ns()}.json'
            if allowed and call('quotes',['node',HERE/'public-quote-probe.js','600000',probe,','.join(allowed)],budget):
                try:
                    log(probe=probe.name,sources=[{k:s.get(k) for k in ('id','status','httpStatus','failureKind','receivedAt')}
                             for s in json.loads(probe.read_bytes())['sources']])
                except (OSError,ValueError,TypeError,KeyError) as error:
                    log(step='quotes-read',failure=type(error).__name__)
            roster_check(work,args.live,log,args.day)
        if not args.live:
            return
        # The isolated child restricts outbound calls to the approved
        # subset. A single feed cannot start the paired continuous server.
        if not set(QUOTES[:2]).intersection(allowed):
            log(step='opening',failure='permission-pending')
            log(step='continuous',failure='permission-pending')
            raise SystemExit(3)
        session['wait_until'](at(9,15,args.day))
        capture_auction(dest,branch,sha,call,log,args.day)
        session['wait_until'](at(9,30,args.day))
        if not capture_continuous(session,work,dest,branch,sha,log,args.day):
            raise SystemExit(3)


if __name__=='__main__':
    main()
