"""Recheck original SYS31 / REPORT10 logs in raw or losslessly gzipped form.
Usage: python3 verify-load.py DIRECTORY [--bundle /path/to/host.zip]
No time, latency or hardware claims outside these measurements.
"""
import argparse
import gzip
import hashlib
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ENDPOINTS = [
    '/api/state', '/api/research/capabilities', '/api/risk-workbench',
    '/api/quant-picks?board=all&max=50', '/api/paper/ledger', '/api/system/readiness',
]


def sha(value):
    return hashlib.sha256(value).hexdigest()


def percentiles(samples):
    ordered = sorted(samples)
    return dict(n=len(samples), **{'p%d' % q:ordered[math.ceil(len(samples)*q/100)-1] for q in [50,95,99,100]})


def check(directory, bundle):
    if not __debug__:
        raise RuntimeError('Use Python without -O')

    def raw(name):
        source = directory/name
        zipped = directory/(name+'.gz')
        assert source.exists() != zipped.exists(), 'one original file required: '+name
        return source.read_bytes() if source.exists() else gzip.decompress(zipped.read_bytes())

    meta = json.loads(raw('meta.json'))
    assert meta['observer']==sha((HERE/'queue-observer.cjs').read_bytes())
    assert meta['script']==sha((HERE/'load.py').read_bytes())
    if bundle:
        assert sha(bundle.read_bytes())==meta['bundle']
    reads, queue = raw('reads.jsonl'), raw('queue.jsonl')
    rows = list(map(json.loads, reads.splitlines()))
    jobs = list(map(json.loads, queue.splitlines()))
    end = json.loads(raw('end.json'))
    assert end['digest']==sha(reads)
    assert [r['i'] for r in rows]==list(range(meta['cycles']+1))
    assert not end['events'] and not any('exception' in r or r['events'] for r in rows)
    assert all(b['elapsed']>a['elapsed'] and b['at']>a['at'] for a,b in zip(rows,rows[1:]))
    assert all(r['elapsed']>=r['i']*meta['interval']-.001 for r in rows)
    assert end['elapsed']>=rows[-1]['elapsed']
    close_at, reopen_at = meta['closeAt'], meta['reopenAt']
    assert 0<close_at<reopen_at<len(rows)
    assert jobs[0]['at']<=rows[0]['at'] and jobs[-1]['at']>=rows[-2]['at']
    assert all(b['at']>=a['at'] for a,b in zip(jobs,jobs[1:]))
    assert all(0<=j['workspace']<=1 and 0<=j['risk']<=1 and 0<=j['background']<=2
               and 0<=j['waitingReads']<=2 for j in jobs)
    effects = [j for j in jobs if j['waitingReads']]
    assert effects
    empty = [j['at'] for j in jobs if not j['waitingReads'] and not j['workspace']]
    delays = [next(t for t in empty if t>j['at'])-j['at'] for j in effects]
    counts = Counter()
    requests = defaultdict(list)
    stores = defaultdict(list)
    failures = Counter()
    revision, db, tips = 0, None, set()

    def state(reply):
        assert reply['http']==200 and reply['auth'] and reply['role']=='edit'

    def workspace(reply, rev):
        assert reply['http']==200 and reply['ok'] and reply['revision']==rev
        assert reply.get('history')==rev or (rev==0 and reply.get('history') is None)

    for r in rows:
        i = r['i']
        if close_at<=i<reopen_at:
            assert r['pages']==0 and not {'client','reads','write','burst'}.intersection(r)
            assert db==r['db']
            counts['pagesClosed']+=1
            continue
        assert ('reopen' in r)==(i==reopen_at)
        if i==reopen_at:
            assert len(r['reopen'])==2
            for reply in r['reopen']:
                workspace(reply,revision)
        client = r['client']
        width = client['width']
        assert width==[1440,390][i%2] and client['owner'] and client['online'] and client['sw']
        assert not client['overflow']
        stores[width].append(client['cache'])
        assert not client['cache']['privateCount'] and client['cache']['items'] and client['cache']['bytes']
        assert [reply['url'] for reply in r['reads']]==ENDPOINTS
        for reply in r['reads']:
            assert reply['http']==200 and reply['bytes']>0 and reply['ms']>=0
            requests[reply['url']].append(reply['ms'])
            counts['readBytes']+=reply['bytes']
        state(r['reads'][0])
        assert r['reads'][4]['ok'] and r['reads'][5]['role']=='primary'
        assert ('burst' in r)==(i%meta['frequency']==0)
        if 'burst' in r:
            assert [x['n'] for x in r['burst']]==list(range(1,7))
            for reply in r['burst']:
                if reply.get('http')==200:
                    assert reply['ok'] and reply['revision']==revision
                    requests['burst'].append(reply['ms'])
                else:
                    failures[(reply.get('http'),reply.get('code'),reply.get('error'))]+=1
            workspace(r['drain'],revision)
            revision+=1
            write = r['write']
            assert write['http']==200 and write['ok'] and not write['reused'] and write['researchOnly']
            assert write['revision']==revision and write['record'] not in tips
            tips.add(write['record'])
            workspace(r['peer'],revision)
            requests['peer'].append(r['peer']['ms'])
            requests['append'].append(write['ms'])
            assert r['db']['files']==r['db']['revision']==revision
            assert r['db']['bytes']>(db or {'bytes':0})['bytes'] and r['db']['tip']==write['record']
            db = r['db']
        assert ('disconnected' in r)==(i%meta['disconnect']==1)
        if 'disconnected' in r:
            stopped = r['disconnected']
            assert stopped['http']==503 and stopped['offline'] and not stopped['auth']
            state(r['other'])
            state(r['reconnected'])
            workspace(r['recovered'],revision)
            counts['offlineRecovery%d'%width]+=1
    assert len(stores)==2 and all(counts['offlineRecovery%d'%w] for w in stores)
    assert end['revision']==revision and end['db']==db
    metrics = [r['metrics'] for r in rows]
    assert all(b[k]>=a[k] for k in ['cpu','rx','tx','diskWrites'] for a,b in zip(metrics,metrics[1:]))
    print('source',meta['base'],'host',meta['bundle'],'files',meta['payloadFiles'])
    print('reads SHA256',sha(reads),'queue SHA256',sha(queue))
    print('elapsed seconds',end['elapsed'],'closed seconds',rows[reopen_at]['elapsed']-rows[close_at]['elapsed'])
    print('cycles',len(rows),dict(counts),'history',db)
    for k in ['waitingReads','workspace','background','risk']:
        print('samples',k,dict(sorted(Counter(j[k] for j in jobs).items())))
    print('queued samples to observed idle ms',percentiles(delays))
    print('max queue observer interval ms',max(b['at']-a['at'] for a,b in zip(jobs,jobs[1:])))
    for width,cache in stores.items():
        print('cache',width,len(cache),{k:sorted(set(c[k] for c in cache)) for k in cache[0]})
    for url,samples in requests.items():
        print('ms',url,percentiles(samples))
    for field in metrics[0]:
        values = [m[field] for m in metrics]
        print('first/min/max/last',field,values[0],min(values),max(values),values[-1])
    print('non-200 bursts',dict(failures))
    assert not failures, 'inspect burst refusals and errors separately'


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('directory',type=Path)
    parser.add_argument('--bundle',type=Path)
    args = parser.parse_args()
    check(args.directory,args.bundle)
