"""S3/S6/S8. Read real archives over the candidate HTTP dispatcher in disposable storage."""
from verify_bundle164 import wait
from verify_brief58 import local_pair
import hashlib, tempfile, secrets, subprocess, json, os, shutil, socket
from pathlib import Path
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as temp:
    root = Path(temp) / 'V6_BO'
    root.mkdir(mode=448)
    source = Path(__file__).resolve().parents[1]
    for d in ['public', 'src', 'config', 'scripts', 'strategies', 'server']:
        shutil.copytree(source / d, root / d)
    for file in [*source.glob('*.js'), source / 'package.json', source / 'package-lock.json']:
        shutil.copyfile(file, root / file.name)
    shutil.copytree(source.parent / 'docs/validation', root.parent / 'docs/validation')
    result = dict(base=subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=source, text=True).strip(), portal='original server.js in disposable storage', controls='no network, no credentials or state imported')
    pwd = secrets.token_hex(24)
    salt = secrets.token_hex(16)
    h = hashlib.scrypt(pwd.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=32)
    (root / 'access.json').write_text(json.dumps(dict(salt=salt, hash=h.hex(), devices={})))
    gate = root.parent / 'isolate.cjs'
    gate.write_text("const net=require('node:net');net.Socket.prototype.connect=function(){throw Error('isolated test')};")
    tools = root.parent / 'bin'
    tools.mkdir()
    (tools / 'curl').write_text('#!/bin/sh\nexit 7\n')
    (tools / 'curl').chmod(448)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    base = f'http://127.0.0.1:{port}'
    env = dict(PATH=str(tools) + os.pathsep + os.environ['PATH'], HOME=str(root), HOST='127.0.0.1', PORT=str(port), QD_CLOUD='1', TZ='Asia/Shanghai', V6_ISOLATED_BOOT_SMOKE='1', V6_ORDER_ACCOUNTS_DIR=str(root / 'accounts'), NODE_OPTIONS='--require=' + str(gate))
    result.update(marketSeed=False, externalAccess=False, physicalDevice=False, roles=[], mode='temporary Chromium authentication, checkout server.js and genuine archives, no injected API responses')

    def launch():
        c = subprocess.Popen(['node', 'server.js'], cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        wait(c, base)
        return c
    child = launch()
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch(executable_path=shutil.which('chromium'))
            devices = {}
            editor, viewer, token, visitor, origin, headers = local_pair(b, base, pwd, devices=devices)
            assert token != devices['edit']
            from concurrent.futures import ThreadPoolExecutor
            from urllib.request import Request, urlopen
            from urllib.error import HTTPError
            import time, sys

            def get(path, who=token):
                start = time.perf_counter()
                try:
                    r = urlopen(Request(base + path, headers=dict(origin, Authorization='Bearer ' + who)), timeout=90)
                except HTTPError as e:
                    r = e
                raw = r.read()
                return (dict(code=r.status, length=len(raw), ms=round((time.perf_counter() - start) * 1000), sha=hashlib.sha256(raw).hexdigest()), json.loads(raw))
            url = '/api/fayo/total-taskbook-closure?section=acceptance'
            result['denied'], v = get(url, visitor)
            print('view', result['denied'], flush=True)
            assert result['denied']['code'] == 403 and (not v.get('data'))
            result['before'] = get('/api/diag')[0]
            with ThreadPoolExecutor(2) as pool:
                task = pool.submit(get, url)
                second = pool.submit(get, '/api/fayo/taskbook-verification?checkpoint=S6-K3')
                result['during'] = []
                while not task.done():
                    time.sleep(0.25)
                    if not task.done():
                        result['during'].append(get('/api/diag')[0])
                meta, reply = task.result()
                print(meta, 'diag', len(result['during']), max([o['ms'] for o in result['during']] or [0]), flush=True)
                result['http'] = meta
                assert meta['code'] == 200, meta
                v = reply['data']['verification']
                result['counts'] = v['counts']
                result['points'] = [{k: x[k] for k in ('id', 'status', 'reason', 'missing') if k in x} for x in v['checkpoints24']]
                assert len(set((x['id'] for x in result['points']))) == 24
                result['restoration'] = next((i for i in v['checkpoints24'] if i['id'] == 'S6-K3'))
                print(v['counts'], flush=True)
                meta2, report = second.result()
                result['second'] = meta2
                assert meta2['code'] == 200 and report['substantive'] == result['restoration']
                summary, counts = get('/api/fayo/total-taskbook-closure')
                assert counts['substantive']['counts'] == v['counts']
                result['summary'] = summary
                result['substantive'] = counts['substantive']
                assert all((x['code'] == 200 for x in result['during']))
            (root.parent / 'docs').rename(root.parent / 'unmounted')
            for name, who, expected in [('editNoArchive', token, 503), ('viewerNoArchive', visitor, 403)]:
                meta, reply = get(url, who)
                assert meta['code'] == expected and (not reply['ok']) and (reply['data'] is None)
                result[name] = dict(meta, error=reply['error']['code'])
            b.close()
    finally:
        child.terminate()
        child.wait(timeout=15)
    Path(sys.argv[1]).write_text(json.dumps(result, ensure_ascii=False, indent=2))
