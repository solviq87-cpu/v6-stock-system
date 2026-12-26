"""Delayed private-terminal input, never passing a secret via argv or output logs."""
import json
import os
from pathlib import Path
import pty
import secrets
import select
import subprocess as sp
import tempfile
import time
from offline_drill import BACKUP, HERE, NODE, WORK, deny_egress, env, require

AUTH = HERE/'fayo-operator-authority.cjs'


def run(base):
    key=('隔离专用-'+secrets.token_hex(24)).encode()
    store=base/'ledger'
    root=base/'v6-fayo'
    root.mkdir()
    (root/'server.js').write_text('terminal input check')
    opts=env(base,FAYO_OWNER_SEAL=str(base/'seal'),FAYO_AUTHORITY_STORE=str(store),
             FAYO_BACKUP_ROOT=str(root),FAYO_OWNER_PRIVATE_DIR='')
    def tty(script,args,secret=key):
        master,slave=pty.openpty()
        try:
            with sp.Popen([NODE,str(script),*args],stdin=slave,stdout=slave,stderr=slave,env=opts,
                          preexec_fn=deny_egress) as proc:
                try:
                    require(select.select([master],[],[],5)[0],'terminal never prompted')
                    output=os.read(master,4096)
                    time.sleep(.15)
                    os.write(master,secret+b'\r')
                    proc.wait(timeout=15)
                    while select.select([master],[],[],0)[0]:
                        chunk=os.read(master,4096)
                        if not chunk:
                            break
                        output+=chunk
                    require(key not in output and secret not in output,'input echoed')
                    return proc.returncode==0 and b'"ok": true' in output
                finally:
                    if proc.poll() is None:
                        proc.kill()
        finally:
            os.close(slave)
            os.close(master)
    require(tty(AUTH,['--init-seal']),'seal failed')
    operations=['register','issue','list','revoke','disable','enable','owner-recovery']
    for op in operations:
        args=['--admin',op,'--operatorId=dr-pc','--taskPrefix=drpc','--deviceLabel=private',
              '--capabilities=read,deploy,rollback']
        require(tty(AUTH,args),op+' failed')
    require(not tty(AUTH,['--admin','list'],b'wrong-'+secrets.token_hex(20).encode()),'wrong key accepted')
    require(key not in store.read_bytes(),'plaintext persisted')
    archive=str(base/'package.enc')
    require(tty(BACKUP,['--backup','--out',archive]),'backup failed')
    require(tty(BACKUP,['--verify','--in',archive]),'verify failed')
    return dict(terminal='Linux PTY',ownerCommands=['init-seal',*operations],wrongKeyRejected=True,
                utf8=True,delayedInput=True,noEcho=True,backupAndVerify=True)


if __name__=='__main__':
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=WORK) as folder:
        print(json.dumps(run(Path(folder)),indent=2))
