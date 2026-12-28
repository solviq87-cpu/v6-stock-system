"""Two clean service directories, one private cache. Only run on a closed current trading date."""
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]


def seed(source, dest, apply=False):
    return json.loads(subprocess.check_output(['node', 'scripts/inherit-daily-cache.js',
                      str(source), str(dest), *(['--apply'] if apply else [])], cwd=ROOT))


def probe(app, cache):
    app.mkdir()
    for folder in ('src', 'public', 'scripts', 'server', 'strategies', 'config'):
        shutil.copytree(ROOT/folder, app/folder)
    for source in ROOT.glob('*.js'):
        shutil.copyfile(source, app/source.name)
    salt, password = secrets.token_hex(16), secrets.token_hex(24)
    digest = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=32)
    (app/'access.json').write_text(json.dumps(dict(salt=salt, hash=digest.hex(), devices={})))
    (app/'offline.cjs').write_text("""
const em=require('./em');
em.fetchKline=async()=>{require('fs').appendFileSync('provider-attempt','x');throw Error('offline');};
require('node:net').Socket.prototype.connect=function(){throw Error('no outbound connections');};
""")
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    base = 'http://127.0.0.1:'+str(port)
    env = dict(PATH=os.environ['PATH'], HOME=str(app), HOST='127.0.0.1', PORT=str(port),
               QD_CLOUD='1', TZ='Asia/Shanghai', V6_ISOLATED_BOOT_SMOKE='1',
               V6_ORDER_ACCOUNTS_DIR=str(app/'accounts'), V6_KLINE_CACHE_DIR=str(cache))
    proc = subprocess.Popen(['node', '--require', './offline.cjs', 'server.js'], cwd=app,
                            env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            assert proc.poll() is None
            try:
                with urlopen(base+'/api/lock/status', timeout=1):
                    break
            except OSError:
                time.sleep(.2)
        auth = Request(base+'/api/lock/unlock', json.dumps(dict(role='edit', password=password)).encode(),
                       {'Origin': base, 'Content-Type': 'application/json'})
        with urlopen(auth, timeout=5) as r:
            token = json.load(r)['token']
        counts = {'disk': 0, 'memory': 0}
        for file in sorted(cache.glob('*.json')):
            data = json.loads(file.read_bytes())
            for layer in counts:
                req = Request(base+'/api/kline?code='+file.stem+'&period=day&n=240',
                              headers={'Origin': base, 'Authorization': 'Bearer '+token})
                with urlopen(req, timeout=5) as r:
                    output = json.load(r)
                assert output['ok'] and output['code'] == file.stem
                quality = output['dataQuality']
                assert quality['cacheLayer'] == layer and quality['securityIdentity']=='matched', (file.stem,layer,quality['cacheLayer'])
                for key in ('date','open','high','low','close'):
                    assert [v[key] for v in output['rows']] == [v[key] for v in data['rows'][-240:]]
                counts[layer] += 1
        assert not (app/'provider-attempt').exists() and not (app/'.kline_cache').exists()
        return dict(**counts, providerFetches=0, datesAndOhlcMatched=True)
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def main():
    source = Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory() as temp:
        cache = Path(temp)/'private'
        cache.mkdir()
        plan = seed(source, cache)
        assert plan['missing']==plan['files'] and not list(cache.iterdir())
        copied = seed(source, cache, True)
        assert copied['copied']==plan['files']
        runs = []
        for app in ('first', 'replacement'):
            runs.append(probe(Path(temp)/app, cache))
            again = seed(source, cache, True)
            assert again['identical']==plan['files'] and again['copied']==0
        print(json.dumps(dict(source=plan, runs=runs, repeatCopies=0, live=False,
                              scope='closed daily qfq only, two clean application directories, same source build')))


if __name__ == '__main__':
    main()
