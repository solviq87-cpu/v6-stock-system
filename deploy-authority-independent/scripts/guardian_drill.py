"""Exercise the actual patched Guardian HTTP/MCP endpoints with ephemeral identities."""
import fcntl
import http.client
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess as sp
import tempfile
import time
from offline_drill import HERE, HISTORIC, NODE, REPO, WORK, deny_egress, digest, env, git, require

REFERENCE = REPO/'docs/operations/fayo-gateway-168-baseline-20261216/reference'


def drill(base):
    root = base/'v6-fayo'
    gateway = root/'deploy-gateway'
    private = base/'private'
    logs = gateway/'logs'
    tx = gateway/'tx'
    for directory in (private,logs,tx):
        directory.mkdir(parents=True)
    (root/'server.js').write_bytes(git('show',HISTORIC+':V6_BO/server.js'))
    source = REFERENCE/'guardian.js'
    require(digest(source).startswith('966c5375fad98ea8'),'historical Guardian mismatch')
    patched = sp.check_output([NODE,'-e',"""const p=require('./fayo-gateway-authority-patch.cjs');
      process.stdout.write(p.patchGuardianSource(p.patchStablePaths(require('fs').readFileSync(0,'utf8'))))"""],
      input=source.read_bytes(),cwd=HERE,env=env(base),preexec_fn=deny_egress)
    (gateway/'guardian.js').write_bytes(patched)
    shutil.copyfile(REFERENCE/'audit.js',gateway/'audit.js')
    shutil.copyfile(HERE/'fayo-operator-authority.cjs',gateway/'operator-authority.cjs')
    ledger = base/'authority.json'
    owner = secrets.token_hex(32)
    guard = secrets.token_hex(32)
    audit = secrets.token_hex(32)
    (private/'prod_audit.key').write_text(audit)
    freeze = tx/'freeze.flag'
    freeze.write_text('{"active":false}')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]

    def admin(action, operator, **extra):
        data = dict(adminKey=owner,envKey=owner,storePath=str(ledger),ownerSealPath=str(private/'seal'),
                    sealPath=str(private/'seal'),operatorId=operator,taskPrefix=operator,deviceLabel=operator,**extra)
        code = """const a=require('./fayo-operator-authority.cjs');
          const r=a[process.argv[1]](JSON.parse(require('fs').readFileSync(0)));
          process.stdout.write(JSON.stringify({ok:r.ok,ticket:r.ticket}))"""
        result = json.loads(sp.check_output([NODE,'-e',code,action],input=json.dumps(data).encode(),
                            cwd=HERE,env=env(base),preexec_fn=deny_egress))
        require(result['ok'],action+' failed')
        return dict(operatorTicket=result.get('ticket'),operatorId=operator,taskId=operator+'-handoff')

    def request(body, code, name=None, token=guard):
        path = '/action?action=probe'
        if name:
            path = '/mcp'
            body = dict(jsonrpc='2.0',id=1,method='tools/list' if name=='list' else 'tools/call',
                        params=dict(name=name,arguments=body))
        conn = http.client.HTTPConnection('127.0.0.1',port,timeout=5)
        try:
            conn.request('POST',path,json.dumps(body),{'Authorization':'Bearer '+token,
                                                       'Content-Type':'application/json'})
            res = conn.getresponse()
            require(res.status==code,f'{name or "probe"} unexpected HTTP {res.status}, expected {code}')
            doc = json.loads(res.read())
            if code == 200:
                require('error' not in doc and ('result' in doc if name else doc.get('ok')),'not successful')
            return doc
        finally:
            conn.close()

    def start():
        opts=env(base,FAYO_STABLE_ROOT=str(base),FAYO_PRIVATE_DIR=str(private),
                 FAYO_GUARDIAN_PORT=str(port),FAYO_GUARDIAN_HOST='127.0.0.1',FAYO_GUARDIAN_TOKEN=guard,
                 FAYO_AUTHORITY_STORE=str(ledger),FAYO_GUARDIAN_WATCHDOG='0')
        proc=sp.Popen([NODE,'guardian.js'],cwd=gateway,env=opts,preexec_fn=deny_egress,
                      stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
        try:
            for _ in range(100):
                require(proc.poll() is None,'Guardian exited')
                try:
                    tools=request({},200,'list')['result']['tools']
                    require(tools and all({'operatorTicket','operatorId','taskId'}<=set(t['inputSchema']['required'])
                                          for t in tools),'missing strict MCP operator input')
                    return proc
                except ConnectionRefusedError:
                    time.sleep(.05)
            raise RuntimeError('Guardian boot timeout')
        except BaseException:
            proc.kill()
            proc.wait()
            raise

    admin('createOwnerSeal','local')
    admin('registerOperator','first')
    old=admin('issue','first')
    admin('registerOperator','observer',capabilities=['read'])
    read=admin('issue','observer')
    proc=start()
    try:
        request(old,200)
        request({},401)
        request(old,401,token='')
        request(read,200)
        status=request(read,200,'recovery_status')['result']['structuredContent']
        require(status['serverSha256']==digest(root/'server.js'),'Guardian wrong application')
        request(read,401,'release_freeze')
        fd=os.open(tx,os.O_DIRECTORY)
        try:
            fcntl.flock(fd,fcntl.LOCK_EX)
            frozen=freeze.read_bytes()
            denied=request(dict(old,confirm=True,active=True),200,'release_freeze')
            require('WRITER_BUSY' in denied['result']['structuredContent']['error'] and
                    frozen==freeze.read_bytes(),'Guardian bypassed writer lock')
        finally:
            os.close(fd)
        request(dict(old,operatorId='observer',taskId='observer-handoff'),401)
        new=admin('issue','first')
        request(old,401)
        request(new,200)
        freeze.write_text('{"active":true,"owner":"release:first-handoff"}')
        request(read,401)
        request(new,200)
        admin('revoke','first')
        request(new,401)
        freeze.write_text('{"active":false}')
        rescue=admin('ownerRecovery','replacement')
        request(rescue,200)
        request(read,401)
        proc.kill()
        proc.wait()
        proc=start()
        request(rescue,200)
        request(old,401)
        request(new,401)
        freeze.write_text('{')
        request(rescue,401)
        freeze.unlink()
        request(rescue,401)
    finally:
        proc.terminate()
        proc.wait(timeout=5)
    history=(logs/'audit.jsonl').read_text()
    combined=history+(logs/'guardian.jsonl').read_text()
    require(all(s not in combined for s in [owner,audit,guard,*(d['operatorTicket'] for d in
                (old,read,new,rescue))]),'secret in audit')
    actors={v['detail']['operatorId'] for v in map(json.loads,history.splitlines())
            if v['action']=='guardian.authority.accepted'}
    require({'first','observer','replacement'}<=actors,'actor trace missing')
    proof=json.loads(sp.check_output([NODE,'-e',"""const fs=require('fs');
      const a=require('./audit').createAudit({logFile:'logs/audit.jsonl',keyHex:fs.readFileSync(0,'utf8')});
      process.stdout.write(JSON.stringify(a.verifyChain()))"""],input=audit.encode(),cwd=gateway,
      env=env(base),preexec_fn=deny_egress))
    require(proof['ok'] and proof['count']>0,'audit chain failed')
    return dict(scope='original archived Guardian + candidate patch, ephemeral local credentials, watchdog disabled',
                reference=digest(source),patched=digest(gateway/'guardian.js'),audit=proof,
                concurrentRelease="WRITER_BUSY",staticTokenOnly=401,readScopeWrite=401,crossIdentity=401,firstDevice=200,
                oldAfterRotation=401,revokedDuringFreeze=401,priorAfterRestart=401,
                replacementAfterRestart=200,brokenOrAbsentFreeze=401,secretInLogs=False)


if __name__=='__main__':
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=WORK,prefix='.guardian-dr-') as folder:
        print(json.dumps(drill(Path(folder)),indent=2))
