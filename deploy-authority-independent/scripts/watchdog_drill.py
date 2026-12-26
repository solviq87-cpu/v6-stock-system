"""Real Guardian watchdog and server.js, constrained to private copies and loopback."""
import fcntl
import json
import os
from pathlib import Path
import secrets
import signal
import socket
import subprocess as sp
import tempfile
import time
from guardian_drill import REFERENCE
from offline_drill import App, HERE, HISTORIC, NODE, WORK, deny_egress, digest, env, require, seed, snapshot


def drill(base):
    password=secrets.token_hex(30)
    root=base/'source'/'v6-fayo'
    state=seed(root,password,HISTORIC)
    gateway=root/'deploy-gateway'
    tx=gateway/'tx'
    tx.mkdir(parents=True)
    logs=gateway/'logs'
    logs.mkdir()
    freeze=tx/'freeze.flag'
    source=REFERENCE/'guardian.js'
    patched=sp.check_output([NODE,'-e',"""const p=require('./fayo-gateway-authority-patch.cjs');
      process.stdout.write(p.patchGuardianSource(p.patchStablePaths(require('fs').readFileSync(0,'utf8'))))"""],
      input=source.read_bytes(),cwd=HERE,env=env(base),preexec_fn=deny_egress)
    (gateway/'guardian.js').write_bytes(patched)
    app=App(root)
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        port=s.getsockname()[1]
    guardToken=secrets.token_hex(32)
    opts=env(base,FAYO_STABLE_ROOT=str(base),FAYO_PRIVATE_DIR=str(base),
             FAYO_GUARDIAN_PORT=str(port),FAYO_GUARDIAN_HOST='127.0.0.1',FAYO_GUARDIAN_TOKEN=guardToken,
             V6_ISOLATED_BOOT_SMOKE='1',V6_AUTO_STOCK_OBSERVATIONS='0',FAYO_DR_LOOPBACK_PORT=str(app.port),
             FAYO_GUARDIAN_WATCHDOG='1',FAYO_GUARDIAN_WATCHDOG_MS='250')
    def guardian():
        return sp.Popen([NODE,'guardian.js'],cwd=gateway,env=opts,preexec_fn=deny_egress,
                        stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL)

    def launches():
        f=logs/'guardian.jsonl'
        if not f.exists():
            return []
        return [v['pid'] for v in map(json.loads,f.read_text().splitlines())
                if v.get('action')=='guardian.watchdog.scheduled']

    def owned(pid):
        try:
            return Path('/proc',str(pid),'cwd').resolve(strict=True)==root
        except FileNotFoundError:
            return False

    def stop(pid):
        try:
            fd=os.pidfd_open(pid)
        except ProcessLookupError:
            return
        try:
            if owned(pid):
                signal.pidfd_send_signal(fd,signal.SIGKILL)
        finally:
            os.close(fd)

    def wait_app(count):
        for _ in range(160):
            pids=launches()
            if len(pids)==count and owned(pids[-1]):
                try:
                    require(snapshot(app,password)==state,'watchdog application data drift')
                    require(guardToken.encode() not in Path('/proc',str(pids[-1]),'environ').read_bytes(),
                            'Guardian credential inherited')
                    return pids[-1]
                except ConnectionRefusedError:
                    pass
            time.sleep(.1)
        raise RuntimeError('watchdog restart failed, scheduled='+str(len(launches())))

    proc=guardian()
    try:
        for content in (None,'{','{"active":true,"owner":"release:device1-release"}'):
            if content is not None:
                freeze.write_text(content)
            time.sleep(1.1)
            require(proc.poll() is None and not launches(),'watchdog bypassed freeze gate')
        directory=os.open(tx,os.O_DIRECTORY)
        try:
            fcntl.flock(directory,fcntl.LOCK_EX)
            freeze.write_text('{"active":false}')
            time.sleep(1.1)
            require(not launches(),'watchdog raced an active release')
        finally:
            os.close(directory)
        first=wait_app(1)
        proc.kill()
        proc.wait()
        proc=guardian()
        time.sleep(1.2)
        require(proc.poll() is None and launches()==[first] and owned(first),'duplicate startup')
        stop(first)
        second=wait_app(2)
        require(first!=second and not owned(first) and len(launches())==2,'bad process recovery')
        return dict(scope='real isolated historical server + patched reference watchdog, 250 ms test interval',
                    patched=digest(gateway/'guardian.js'),missingFreezeBlocked=True,corruptFreezeBlocked=True,
                    frozenBlocked=True,activeWriterBlocked=True,afterGuardianKill='single original writer',
                    afterServerKill='new PID, native login, same configuration and strategy',
                    scheduled=len(launches()),guardianSecretInherited=False)
    finally:
        proc.terminate()
        proc.wait(timeout=5)
        for pid in launches():
            stop(pid)


if __name__=='__main__':
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=WORK,prefix='.guardian-watch-') as folder:
        print(json.dumps(drill(Path(folder)),indent=2))
