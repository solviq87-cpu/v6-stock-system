"""Offline-only continuity proof for an owner-approved, already detached v6-fayo tree."""
import argparse
import getpass
import json
import os
from pathlib import Path
import secrets
import sys
import tempfile
from offline_drill import (App, WORK, digest, fingerprint, inventory, package, require,
                           restore, seed, HISTORIC)

KNOWN={'f6f8540ec638461bf2cc4011f520420b2159fb98cbd8915285ef2f2e1f322d96':'20261212am',
       '9ded5b29fe42781df49b594fd39c4fbb29647ea23326fd68fdac4025e26173fb':'20261217ao'}


def readback(root, password):
    app=App(root)
    status=app.start()
    try:
        require(status['hasPassword'] and status['appVer']==KNOWN[digest(root/'server.js')], 'wrong instance')
        result=app.request('/api/lock/unlock',{'password':password})
        require(result.get('ok') and result.get('role')=='edit','isolated login not verified')
        cfg=app.request('/api/config',token=result['token'])
        state=app.request('/api/state',token=result['token'])
        require(cfg.get('ok') and cfg['revision']==state['configRevision'],'revision mismatch')
        require(state['cfgSet'] and state['cfgRange'],'strategy not loaded')
        return dict(version=status['appVer'],revision=cfg['revision'],
                    settings=fingerprint({k:cfg[k] for k in ('cfgSet','cfgRange','favoriteWorkspaces')}),
                    strategy=fingerprint({k:state[k] for k in ('cfgSet','cfgRange','winRule','needRule','doneRule')}))
    finally:
        app.stop()


def check_copy(source, work, password, history):
    require(source.name=='v6-fayo' and source.is_absolute() and source.resolve()==source and
            source!=Path('/workspace/v6-fayo') and not work.is_relative_to(source),'detached copy required')
    require(history and all(not p.is_absolute() and '..' not in p.parts and p.parts for p in history),
            'relative history paths required')
    initial=inventory(source)
    server=initial['server.js'][0]
    require(server in KNOWN, 'unreviewed program revision')
    fixed=['config.json','access.json','src/core/strategy-engine.js','data/order-accounts/pool.json',
           'data/order-accounts/pre.json',*map(str,history)]
    for p in fixed:
        require(p in initial and (source/p).stat().st_size>0,'missing required records')
    require(all(not initial[p][1]&0o077 for p in ('config.json','access.json')),'unsafe settings permissions')
    require(not any(str(p).startswith('deploy-gateway/') and p.endswith(('.pem','audit.key'))
                    for p in initial),'exclude private signing material before transfer')
    archive=work/'proof.gcm'
    key=secrets.token_hex(32)
    package(source,archive,key,'--backup')
    proof=[]
    for label in ('control','recovery'):
        dest=work/label
        dest.mkdir()
        root=dest/'v6-fayo'
        restore(archive,key,root,initial)
        prior=json.loads((root/'access.json').read_bytes())
        outcome=readback(root,password)
        post=json.loads((root/'access.json').read_bytes())
        new_devices=post.pop('devices',{})
        old_devices=prior.pop('devices',{})
        require(post==prior and all(new_devices.get(k)==v for k,v in old_devices.items()),
                'identity change or missing prior devices')
        require(all(digest(root/p)==initial[p][0] for p in fixed if p!='access.json'),
                'protected records changed at startup')
        proof.append(outcome)
    require(proof[0]==proof[1] and inventory(source)==initial,'readback drift')
    return dict(verified=True,source='detached snapshot, provenance requires owner attestation',
                server=server,files=len(initial),historyFiles=len(history),fullFileDifferences=0,
                loginAndPriorDevices=True,isolatedReadbacks=2,sourceUnchanged=True,**proof[0])


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--copy',type=Path)
    parser.add_argument('--history',action='append',type=Path)
    parser.add_argument('--selftest',action='store_true')
    args=parser.parse_args()
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=WORK,prefix='.snapshot-') as temp:
        base=Path(temp)
        work=base/'dr'
        work.mkdir()
        if args.selftest:
            require(not args.copy and not args.history,'selftest uses a new directory')
            source=base/'v6-fayo'
            password=secrets.token_hex(30)
            seed(source,password,HISTORIC)
            report=check_copy(source,work,password,[Path('changes_state.json')])
            report['source']='native isolated selftest only'
        else:
            require(args.copy and args.history and sys.stdin.isatty() and sys.stderr.isatty(),
                    'owner terminal, read-only copy and history paths required')
            require(os.statvfs(args.copy).f_flag & os.ST_RDONLY,'input must be mounted read-only')
            password=getpass.getpass('隔离副本原管理员口令（仅限所有者本地）：')
            report=check_copy(args.copy,work,password,args.history)
        print(json.dumps(report,indent=2))


if __name__=='__main__':
    main()
