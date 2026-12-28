"""Reconcile development evidence with the immutable 1229 original task IDs."""
import argparse
import collections
from datetime import datetime, timedelta, timezone
import csv
import hashlib
import math
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT.parent / 'docs/validation'
SOURCE = DOCS / 'fayo-168-20261217/items.csv'
TARGET = DOCS / 'fayo-1149-development.json'
STATES = ('已完成开发及验证', '已完成开发、等待集成', '已完成开发、等待交易时段验证', '仍需实际开发', '外部条件阻断')


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def read(name):
    return (DOCS / name).read_text(encoding='utf8')


# Accepted batches are explicit decisions, never inferred from candidate counts.
SIGNOFFS = {
    'fayo-1149-signoff-110.json': '3142a564e36784110228a8f44982ccca1ac82d79e5b9e8a3f7711c786a38a583',
    'fayo-1149-signoff-90.json': '69bb3036a176dbaa3ca11801696c8d6c6bfd004c3f39613f95a15004517d8e66',
    'fayo-1149-signoff-92.json': '04ff5df423eee1aaf9c9d14e6264de258ad01777d89cd80379e374bb16c7224e',
    'fayo-1149-signoff-93.json': '13259ceb35459f9ce24fc8b706a2a4723917c4290e90b684ee90a5dd1744ca63',
    'fayo-1149-signoff-94.json': 'b39760f704e9e5c601c637d81745659919e4b945ab793806c5dae6c6922783b0',
    'fayo-1149-signoff-95.json': '6f5fe8371dc03cade20019bc50832cc3e7ad71ec8299578f987652b38d224b2a',
    'fayo-1149-signoff-96.json': 'efb5ed041a28c3a2efb8536a9987f205802b4a957ce81dde776122498a2707e0',
    'fayo-1149-signoff-97.json': '38e1130416f7424424b6529441b5568690835cd208b7eae70810073e6ee6e362',
    'fayo-1149-signoff-98.json': '27d27a3b204c74f26dff2511db020ba4fa4acb8c4d66ee07d1456b4111d4517e',
    'fayo-1149-signoff-99.json': 'c2b26e4fe68511993fd7126b96ad1e0a65a5d63fc3f9fe287e2e3f664c240ebe',
    'fayo-1149-signoff-100.json': 'a2c541f12a8ea142d334f4525804b73a46e4b64da7abdd72b630b5c77a3989fa',
    'fayo-1149-signoff-101.json': '05d1a647153064ded02c2e1c8fd7e1473d4d2f25f2beab409b0a3bcd28c6162b',
    'fayo-1149-signoff-102.json': 'e6bf90ee37a0a8a159915c8fb4dbaa8ce5ea2c66be3c9d08141219ab78ec8672',
    'fayo-1149-signoff-103.json': 'dcbe4a2cc71d6b66eaa326f4cb963a5183ec98103110c559a2bf0cce8220b397',
    'fayo-1149-signoff-104.json': 'f5bb3aa045e00612c6c32dcfb1ef9f3b9da92b1e39e5e44c92ecf72d57233c4d',
    'fayo-1149-signoff-105.json': '1ba6e529751c9203ce9068981d97f16f1c92d293c0738da2f98244cac549f37b',
    'fayo-1149-signoff-106.json': '13b4d0858432d715f11c514128bd235a81d2dd0cd375a76975da6631fd1a6480',
    'fayo-1149-signoff-107.json': '2e536ed2d42e070ac0fddbd5f1c6e3fc902db300996bc9d035efd0ae2dcc9de0',
    'fayo-1149-signoff-108.json': '96d9c652094358411470b90ab175811305d9dbe01a1e079c653cbcdcb2460bb9',
    'fayo-1149-signoff-109.json': '6d78debb2846c247bb9f81de23b8d117950268bc5f1a1e2fa8b2127474256105',
    'fayo-1149-signoff-91.json': '001f4810ee8715d30b856e8d7493cf64dc96704accff020b97e4c8ff39ff7f17',
    'fayo-1149-signoff-87.json': 'a7de3c754639948bd782155046be028892940ea42b98b53e3898e2668ea76245',
    'fayo-1149-signoff-86.json': '8bdd91b096d8c32b3259d33e8263baeca439424d5b2389e5d29feb793022c15b',
    'fayo-1149-signoff-85.json': '3e42db31e32f1466dd19e00eb007c0d2f1ab0b6996424bf427b817e72ec1db80',
    'fayo-1149-signoff-84.json': '35a5442874717639c5f7bbc36d04421549187c036acfee3a7d0a3dab4a494d3d',
    'fayo-1149-signoff-83.json': '36430a117e27123780dd9041d99a1deb5ec0c6d0dd27095a08b236c603eaa4a5',
    'fayo-1149-signoff-82.json': 'd71ee54943948cc905277fe26cd7cd3b8b911722ebd109f26ce5a8c809c7e7ec',
    'fayo-1149-signoff-81.json': '75a3557565d9b360a720a5126fb734603c7a3e9ca9bb37d63fd12c8a6380df3e',
    'fayo-1149-signoff-80.json': '248259788c3e3a5a18024a4966b37e9d73b6647239a3f3ef4246a10a21f7b3ad',
    'fayo-1149-signoff-79.json': 'f712831c3203e26889f03aca5f583f9e747d09d1744f2072f3d01b875cc7afdc',
    'fayo-1149-signoff-78.json': '6488eb66219cbd3ba40d519ef5c0b56fc904ff3cb54bbf5c902313cb3e4cbd85',
    'fayo-1149-signoff-77.json': '59d9894aea7e299ec6c62aa1bf058d920e9b36b87df4c873fa2985ab0d44c97d',
    'fayo-1149-signoff-76.json': '50085fb33054c6610c8e4dea04032d51a8fc005e41fd3b7c9b7a67ebac863d62',
    'fayo-1149-signoff-75.json': '85a0e1552a2cbd3ebba38a455b469a72a7f13ca133e294af8294327a9c6530d4',
    'fayo-1149-signoff-74.json': 'e22720001d33057896d5b0c23e52ab73956c2fb1a8b5e251cf3e67aef1d8bf40',
    'fayo-1149-signoff-73.json': 'f36e6bae7b6240bf4f6814bcfe7043bc470bc9cee2f74352baf1c0f29588c936',
    'fayo-1149-signoff-72.json': 'a8804fc541a08fbb7c26508e2bd19d984fb734541f86ffb30dcb06db3974a1af',
    'fayo-1149-signoff-71.json': '6cf5b3c232dae0d80cbe6cdacc942d969f28766b3bdfee97c350f008d6b7b2d4',
    'fayo-1149-signoff-70.json': '62ca636168fa9aea4c04f205dbdd471c067b91ffbd3858d1b9ccfecdfd52352c',
    'fayo-1149-signoff-69.json': '7a8f3cb5aa59683c02e4afdb03df136d00ca319aca407d5ace6e5eb4409db6d5',
    'fayo-1149-signoff-68.json': '6011454db4d79eff1e13cd609547bb5f957e2bf094b1b23f79fc9abf7bf47406',
    'fayo-1149-signoff-67.json': 'cbc4bde2d235eb1739beb2a6f8965ab5abd80a34406606811d33749b87ffd887',
    'fayo-1149-signoff-66.json': 'd5045ad1c0f38cc965254fb341446dae80b81bf2170b7972e874282fcd726790',
    'fayo-1149-signoff-65.json': '72ebece9b70c507991f7a01997a9c964f18a23ae6421449116d76f659705b6eb',
    'fayo-1149-signoff-64.json': '52806243f1506a25a74f873387a10e1870b10c6086fa1ce279c010d8be59a2cb',
    'fayo-1149-signoff-63.json': 'f3767012b39c20b042780730dfe35d25cf5f76159f454d34d24ceb4c1e76f70e',
    'fayo-1149-signoff-62.json': '833594bac97ed881b01880bed600986536a43084522e9438ea831b5c9436e66e',
    'fayo-1149-signoff-61.json': 'a4283b587b21446cb43a07b8cc9c08939bbfa855fc3a3cd02fb79d792faee3fa',
    'fayo-1149-signoff-60.json': '6392273a5c47612361dd61087e108079b1bd23bc57d3117b91b452c7e5277f1a',
    'fayo-1149-signoff-59.json': '5902acac9ea236d688dd4be3d00f9e5c480c5952aa7fda59e19de8cac251f27c',
    'fayo-1149-signoff-58.json': 'cb7693581c459bb1bd3390e4f5c428b172681941a5e111226c2fd4c3e8d1bacb',
    'fayo-1149-signoff-57.json': 'df034f4706400c522080dbb64a392537a4e1b4c0c6facffb931264308f10b364',
    'fayo-1149-signoff-56.json': 'ee2a6f3cf5ffb779f368ef92eeed9594f77c7c474650b9c24010ad547e2f7aa4',
    'fayo-1149-signoff-55.json': 'ecbd961fd4e26a37ac7a5a2351b3a0e59090b68a471a32dd6aff579f837f50a3',
    'fayo-1149-signoff-54.json': 'e33c1bf6ee4a75dc2c5dd06fa70a16aa32ad2ac36dadcbb40c0ff71f792696fd',
    'fayo-1149-signoff-53.json': '962c3a0eec6e3c272bc1632d94d86cbe404f8cf817463655a046a604d41268fb',
    'fayo-1149-signoff-52.json': 'cc86930d9a3676a8425e7b53dcae5f43ebb09e34af3929561ba0a560398d5616',
    'fayo-1149-signoff-51.json': '9d5560786d269a84886edaa0dc6043ae9e806e27d11408c3a0bf7f02e1de2214',
    'fayo-1149-signoff-50.json': 'b0c26e1e65a6f24e48f9f8dbaf625be23da7ff69f581cd2b79c12709c7b905f6',
    'fayo-1149-signoff-49.json': '4967a2fb6b2f6eccfdd9494379f06e420f751750bae9dcfe6142d539b8934b7e',
    'fayo-1149-signoff-48.json': 'dbb65303a42f67047ff4ba865e08d82c42a0e3f39d0b6612af369deb1494e968',
    'fayo-1149-signoff-47.json': '496371fa595432cab7b65a4e8561163fd4e46576130885d85eb257bc67077e0e',
    'fayo-1149-signoff-46.json': 'f4208408c8d75d8500a532ab690985d798f19e5bcde4e6df374cfa469e6f2064',
    'fayo-1149-signoff-45.json': 'ba88c16cc22805a2f0460735e8d048096a4825797ae7f0180929ac9cccf8ed8f',
    'fayo-1149-signoff-44.json': 'c6e4426959614fb0d19301044563d6dbd0d6e41fcdd034be5717927220c81378',
    'fayo-1149-signoff-43.json': 'c875f9e4553761337f62322158f9f40d40e57bac1e9268439491cdc2a032daec',
    'fayo-1149-signoff-42.json': '6928421ee39046103d990f7ba360bfe2824ca670867fdb35a1805ce5a44f2226',
    'fayo-1149-signoff-41.json': 'ec32efd9898833ecb4eea1aa7de3bf698f18db96d59d8af29e628534fff1a232',
    'fayo-1149-signoff-40.json': '9f09e4e9252b69fc7f3ec82a19619f3154a7fba36e40dbd3efc3160dcef54f90',
    'fayo-1149-signoff-39.json': '5fbbfdec4c0667e19deb7e62eadc626e2a075052a4de8f0ed7ed4879e3625e62',
    'fayo-1149-signoff-38.json': '3a7db0511cfd14dda505900f8a81f5631ac0168eed73894497fec2fdccceeb1b',
    'fayo-1149-signoff-37.json': '72c2a40a655aa560c775b827e74415ca44881c6018727fb4413fbc47d50a7ebb',
    'fayo-1149-signoff-36.json': '2730b4d0fa7f85123dbd3a08f63c8e76f8b20fa1eabd3c0dbcb20a985dd55551',
    'fayo-1149-signoff-35.json': 'f9def3920e03e5f2a34e57c5ba24353c9181b78f1ea4d760ccacbbd16689a31c',
    'fayo-1149-signoff-34.json': '3d7d605f63c1d7ba8a9c372a9c494dd3b4392d9f75d3d9d0ab06107a741a05c6',
    'fayo-1149-signoff-33.json': 'ed294d904bdd18c412843142add1b81ce0e6f04fd22c51ae33e396dd67fe8bd1',
    'fayo-1149-signoff-32.json': 'c377ebb0021dd855bd51e4a9cfa3cedddbab006e38de9cca964dffed111a8fb4',
    'fayo-1149-signoff-31.json': '324e0ca2a01f45867e19aae4059b483449f11f27a36de08e0e525f269c447b40',
    'fayo-1149-signoff-30.json': '6de87d199b6ab5e59ccce195402228d01d06cafe231ac90dd280e1a3ad2f9ef8',
    'fayo-1149-signoff-29.json': '179f015ce633131eb3b6fd59fbf332ce2d44929e31de4bda6eb083de2c62b991',
    'fayo-1149-signoff-28.json': '51e7a3148aa511c629fa2935888b1d8935c8dcd3fed7890bd813b2dcfc7befcd',
    'fayo-1149-signoff-27.json': '986b8e86c407ba5f0645f48da3ec08aabd1401d5a08a14450f36cb0feef44507',
    'fayo-1149-signoff-26.json': 'bb3137019a6855a07d4632f706d879118708e59929a45b78d5da1bceaa802439',
    'fayo-1149-signoff-25.json': '95dd2bfdbb256a7cdc0f19c3ffe5bb513bb3ce39ae225fd5df4dd42ba7714f88',
    'fayo-1149-signoff-24.json': '20d6faa5f113e12d9c5bc91a7a1425e94741495c56537a7714f46a84326c9f40',
    'fayo-1149-signoff-23.json': '1b3af83c1457d160b61c3215d01413777abacf35c93dcc33a84d19ba0455c299',
    'fayo-1149-signoff-22.json': 'e3ca743d22de126b973838f5f9c2e777dc4e905afcdad32ef017e34a0dcf983c',
    'fayo-1149-signoff-21.json': '4ec8551166315e449a0c041100f29001fa01bd528599f99a19c39a8b916c4aa0',
    'fayo-1149-signoff-20.json': 'bd0dc9cd41a02db4dbca68239640edac85098e8dba0f30ad6b04934a331b9fa2',
    'fayo-1149-signoff-19.json': 'dde9188df148576b2266f15c4e7ac8876b5bda69046762816c57aa02af620b3e',
    'fayo-1149-signoff-18.json': '0521569135d1052a6c96f47c1c6ab01005ea48b937eee089e3be5718d02fdc0e',
    'fayo-1149-signoff-17.json': 'b228ea2af2567b6d94c2de9e671b9382ec5ab7c4f9fde5e1d80a81c6db2f49c3',
    'fayo-1149-signoff-16.json': '0c98acb2fc7b033068139fe890f14b7d5dbf2474a4c1f884be0ef4081f3bb667',
    'fayo-1149-signoff-15.json': '3ec42ea8365a2516dc2682efae1c49c82e2711aa717c92d5ddecfc6d76edba1b',
    'fayo-1149-signoff-14.json': 'db22797033dfeded3c36c6f9e915c0bc42c8f9fda956de7dfab03d504dfef5bc',
    'fayo-1149-signoff-13.json': '36cf5ee5c8fe036138b2a1946a1f54b8e2ad508a37d40226794c9d4998795470',
    'fayo-1149-signoff-12.json': '83aea0062c4b16ecb6fa2369f5ffc493fc3d5a930ec0ddbd86ca1d17db8f708f',
    'fayo-1149-signoff-10.json': '1f8add360b2c5037d38a28071e0269fa42af697457321932bc756792fc27b6e7',
    'fayo-1149-signoff-09.json': '44f1bb8b574761291b9b58b3c0bde9c3af5e364db454fb0a70a202a698017a3c',
    'fayo-1149-signoff-08.json': '4590e06681eee27d42219410e7174372b1232a0ffe6d1efe3b959f1c115204b6',
    'fayo-1149-signoff-07.json': 'c33d9453e6eadc47b06e00f3553cf27d4f2ec7050ee21f708adaabff7741c548',
    'fayo-1149-signoff-06.json': '18abe568968038f29c4c34393f01e012da74bbc9c5a6d95533ae7b49fa20580d',
    'fayo-1149-signoff-05.json': '5481a4e6b4971d44a7e17aa8d3f77b74353a26916880f42a851cffc42c384fdc',
    'fayo-1149-signoff-04.json': '584473761682bd7b4ff2ed1346f12d5505077a796a0e1675b8c728e42e778644',
    'fayo-1149-signoff-03.json': 'bc5ad13e28294f06dc8e6ebeaed161b696bf7524f8db2532a1caca54602d7a63',
    'fayo-1149-signoff-02.json': 'ba2f1476006c37daf5fd2e01b7e450a5067ad1ad812d292c3a8436630f072c52',
    'fayo-1149-signoff-01.json': 'ecc51f3a82a6e49ecfb4cfba0b2f87e9f5cca7f46e4f31c6cb318cb92bc18fcc',
}


def apply_signoffs(result, tasks):
    by_id = {item['id']:item for item in result}
    require(len(result)==len(by_id)==1229 and by_id.keys()==tasks.keys(), '签收对象不完整')
    additions = {}
    for name, expected in SIGNOFFS.items():
        raw = (DOCS/name).read_bytes()
        require(hashlib.sha256(raw).hexdigest()==expected, '正式签收批次变动 '+name)
        batch = json.loads(raw)
        hashes = batch['evidenceSHA256']
        for proof, digest in hashes.items():
            require(hashlib.sha256((DOCS/proof).read_bytes()).hexdigest()==digest,
                    '签收原件变化，需复核 '+proof)
        for row in batch['items']:
            key = row['id']
            item = by_id.get(key)
            require(item and not item['signed'] and key not in additions and item['state']==1 and
                    row['subject']==tasks[key]['独立验收对象'] and row['decision']=='正式验收' and
                    row['finding'] and row['evidence'] and set(row['evidence'])<=hashes.keys(),
                    '非有效候选、重复签收或证据不完整 '+key)
            additions[key] = name
    for key, name in additions.items():
        by_id[key].update(signed=True,signoff=name)
    signed_count = sum(item['signed'] for item in result)
    require(signed_count==453+len(additions) and
            all(item['state']==1 for item in result if item['signed']), '正式签收与开发记录冲突')
    return signed_count


def baseline():
    require(hashlib.sha256(SOURCE.read_bytes()).hexdigest() ==
            'bd68728d1c8e5417399e399955f858cfad07fa5e4f37f2b07c5bd954fc130472', '原始验收对象发生变化')
    with SOURCE.open(encoding='utf8') as stream:
        rows = list(csv.DictReader(stream))
    tasks = {r['编号']: r for r in rows}
    require(len(rows) == len(tasks) == 1229, '原编号重复或增减')
    # The checked-in Dec 17 source predates 40 signatures. The two original
    # assignment sets plus D24 are the Dec 18 outstanding list, not new tasks.
    js = """
    import {FOUR_STATE_ITEMS as fourStateItems} from './public/nova/muse-wiring-batch16.mjs';
    import {C329_BINDINGS as bindings329} from './public/nova/muse-wiring-runtime.mjs';
    import {audit1229} from './public/nova/muse-wiring-semantics.mjs';
    import {fieldDependencies} from './public/nova/field-dependencies.mjs';
    console.log(JSON.stringify([audit1229({fourStateItems,bindings329}).items.map(x=>[x.id,x.ledger]),
        fieldDependencies().map(x=>[x.id,[x.impact,x.interface,x.field].join(' ')])]));
    """
    pairs,dependencies158 = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', js], cwd=ROOT))
    require(len(dependencies158)==268 and dict(dependencies158)==
            {k:r['独立验收对象'] for k,r in tasks.items() if k.startswith('FD')},'反查契约与原字段编号不符')
    pending = dict(pairs)
    require(len(pairs) == len(pending) == 776 and pending.keys() <= tasks.keys(), '待核编号变化')
    signed = tasks.keys() - pending.keys()
    require({k for k, r in tasks.items() if r['核对状态'] == '正式验收'} <= signed and
            collections.Counter(tasks[k]['来源'] for k in signed) == {'原452': 401, '今日': 52},
            '签收范围与 #168 不符')
    require(hashlib.sha256('\n'.join(sorted(signed)).encode()).hexdigest() ==
            '74b25496cc06bae0b269cfe8eb1262b0174f2b1de3ab34754e1ada1e15d1baf8', '签收范围变化，不能由开发台账调整')
    external = {k for k, v in pending.items() if v == 'D24'}
    buckets = read('fayo-390-ledger-20261219.md')
    work = set()
    for n, body in re.findall(r'^- (?:中等|复杂) (\d+)：(.*(?:\n  .*)*)', buckets, re.M):
        group = re.findall(r'[A-Z]+[0-9]+|[0-9]+\.[a-z]+', body)
        require(len(set(group)) == len(group) == int(n) and not work.intersection(group), '分桶重叠')
        work.update(group)
    outside = set(re.findall(r'^\| E\d \| (\S+) \|', read('fayo-326-central-ledger-20261219.md'), re.M))
    todo = [r['id'] for r in json.loads(read('fayo-307-blocker-reclassification-20261220.json'))['rows']]
    require(len(work) == 390 and work <= pending.keys() and len(external) == 24 and not work & external and
            len(outside) == 43 and len(todo) == len(set(todo)) == 307 and
            not outside.intersection(todo) and outside.union(todo) <= work, '滚动口径不一致')
    return tasks, signed, external, work, outside, set(todo)


def evidence(tasks, report, delta):
    mapping = {}
    for k, r in tasks.items():
        title = r['独立验收对象']
        if k.startswith('FD') and ' GET ' in title:
            mapping[title.split(' GET ')[1]] = k
        if k.startswith('RT') and title.split()[0].startswith('/api/'):
            mapping[title.split()[0]] = k
    fields, routes = collections.defaultdict(dict), {}
    require([c[0][:3] for c in report['cards']] == [f'C{i:02}' for i in range(1, 41)], '卡片编号变化')
    for card in report['cards']:
        name = card[0][:3]
        for line in card[1:]:
            parts = line.split(' · ')
            if not parts[0].startswith('/api/') or len(parts) < 2:
                continue
            path, value = parts[:2]
            if value.startswith(('已读取', '业务条件', '回包未通过', 'HTTP ', '请求失败')):
                key = mapping[path]
                require(routes.setdefault(key, value) == value, '同一回包核验冲突')
            elif len(parts) == 3 and path+' '+value in mapping:
                key = mapping[path+' '+value]
                require(name not in fields[key], '同卡同字段重复')
                fields[key][name] = parts[2]
    passed = sum(v == '已读取' for v in routes.values())
    matches = sum(s == 'ok' for f in fields.values() for s in f.values())
    require(len(routes) == 68 and sum(map(len, fields.values())) == 297 and
            (passed, matches) == (report['totals']['read'], report['totals']['exactFields']), '回包或字段未完整对账')
    require(delta['day'] == report['closeScan']['day'], '增量交易日不符')
    changed = set()
    for path, reason in delta['routes'].items():
        key = mapping[path]
        require(key in routes, '不得扩大接口口径')
        routes[key] = reason.split(' · ')[0]
        changed.add(key)
    updated = set()
    for card, path, field, state in delta['fields']:
        key = mapping[path+' '+field]
        require(path in delta['routes'] and card in fields[key] and (key, card) not in updated, '新增或重复字段')
        fields[key][card] = state
        updated.add((key, card))
        changed.add(key)
    expected = {(k, card) for k in fields for card in fields[k]
                if tasks[k]['独立验收对象'].split(' GET ')[1].split()[0] in delta['routes']}
    require(updated == expected, '增量路径未覆盖全部原字段')
    return fields, routes, changed


def reference_index(tasks):
    source = SOURCE.with_name('overlaps.csv')
    require(hashlib.sha256(source.read_bytes()).hexdigest() ==
            '1abc9ace9df0362157f221a1dc51b4e39de84c0b64177620a3f283c2ebbcc2ce', '原归并关系变化')
    refs, groups, reverse = set(), collections.Counter(), collections.defaultdict(list)
    with source.open(encoding='utf8', newline='') as stream:
        for row in csv.DictReader(stream):
            ref, ids = row['引用'], row['归入编号'].split(',')
            require(ref and ref not in refs and len(ids)==len(set(ids)) and set(ids)<=tasks.keys(), '引用重复或无对应编号')
            refs.add(ref)
            sources = {tasks[k]['来源'] for k in ids}
            require(len(sources)==1, '归并来源冲突')
            groups[sources.pop()] += 1
            for k in ids:
                reverse[k].append(ref)
    require(groups == {'原452':34, '今日':97} and len(reverse)==167 and sum(map(len,reverse.values()))==211,
            '归并引用与原范围不符')
    require(collections.Counter(t['来源'] for t in tasks.values()) == {'原452':452, '今日':908-len(refs)},
            '原452及当日净增不符')
    return reverse


def build():
    tasks, signed, external, work, outside, todo = baseline()
    proof = 'fayo-1149-close-audit.json'
    report = json.loads(read(proof))
    proofs = {}
    market = 'fayo-1149-market-close.json'
    for name in ('fayo-1149-read-delta.json', 'fayo-1149-business.json', 'fayo-1149-financial.json', market):
        delta = json.loads(read(name))
        additions, reads, updated = evidence(tasks, report, delta)
        require(proofs.keys().isdisjoint(updated), '重复覆盖已核验编号')
        if not proofs:
            fields, routes = additions, reads
        for key in updated:
            proofs[key] = name
            if key in additions:
                fields[key] = additions[key]
            else:
                routes[key] = reads[key]
    require(delta['viewerPaperMasked'] is True and delta['configRevision'] > 0 and
            delta['access'] == dict(deniedWithoutAccess=True, viewerWriteDenied=True, malformedPreserved=True,
                                    approvedOnce=True, duplicateRejected=True, deniedRetained=True, counts=[1,0]),
            '缺少设备权限、拒绝或回读证据')
    for pool, key in [('matches','matched'),('scores','scored')]:
        require(delta['linked'][pool]['rows'] == delta['closeScan']['counts'][key] > 0, '分页未对账')
    earlier_links = json.loads(read('fayo-1149-links.json'))
    link_file = 'fayo-1149-close-context.json'
    links = json.loads(read(link_file))
    scan = links['closeScan']
    c = scan['counts']
    prior = earlier_links['closeScan']
    disputes = {r['code']:r for r in prior['turnoverConflicts']}
    cross = scan['turnoverChecks']
    short = links['shortHistory']
    require(len(cross)==len(disputes)==21 and {r['code'] for r in cross}==set(disputes) and
            not scan['turnoverConflicts'] and c['evaluated']==prior['counts']['evaluated']+len(cross) and
            c['scored']==c['prescreened']==prior['counts']['prescreened'] and
            scan['snapshotId']!=prior['snapshotId'] and
            c['invalidHistory']==1 and short['matches']==short['periods']==9<short['minimum']==21 and
            scan['shortHistories']==[dict(code=short['code'],bars=short['periods'])] and short['through']==scan['day'],
            '异常股或预筛分母未逐项对账')
    for r in cross:
        old=disputes[r['code']]
        rate=r['sinaTurnover']
        tx=abs(r['quoteTurnover']-rate)<=0.005
        ths=abs(r['historyTurnover']-rate)<0.001
        require(all(r[k]==old[k] for k in old) and r['source']=='sina-hs_a' and
                r['tradeDate']==scan['day'] and r['receivedAt']<=scan['knownAt'] and
                re.fullmatch('[a-f0-9]{64}',r['rawHash']) and r['amountYuan']>0 and r['volumeShares']>0 and
                r['floatCapYuan']>0 and tx!=ths and r['selectedSource']==('tencent' if tx else 'ths') and
                r['turnover']==r['quoteTurnover' if tx else 'historyTurnover'], '换手来源未独立核实 '+r['code'])
    require(links['day'] == scan['day'] == report['closeScan']['day'] and
            scan['historicalOnly'] is True and links['staleSnapshotRejected'] is True and
            all(scan[k] is False for k in ('canTrade','canNotify','liveCertified','decisionUsable')) and
            c['observed'] + c['unobserved'] == c['roster'] and
            c['marketTurnoverInputs'] <= c['observed'] and
            c['evaluated'] + c['invalidHistory'] + c['missingHistory'] +
            c['excludedByPolicy'] + c['outsideBoard'] + c['missingCapital'] == c['observed'],
            '收盘批次、分母或用途冲突')
    index_file = 'fayo-1149-indices.json'
    index = json.loads(read(index_file))
    rows = index['rows']
    placements = {'C01','C02','C17','C38'}
    require(index['snapshotId']==scan['snapshotId'] and index['date']==scan['day'] and
            fields['FD138']==dict.fromkeys(placements,'missing') and
            {'FD138','FN010'}<=tasks.keys()-signed and routes['RT050']=='已读取' and
            [r['key'] for r in rows]==['sh000001','sz399001','sz399006','sh000688'] and
            all(r['date']==r['tradeDate']==r['tradeDay']==index['date'] and
                r['priceType']=='close' and r['source']=='tencent-index' and
                r['at']==r['quoteAt']<r['receivedAt']==index['clock'] and r['price']>0 and
                r['prevClose']==r['previousClose']>0 and r['historicalOnly'] is True and
                r['originalTiming']['statusAtReceipt']=='stale' and
                all(r[k] is False for k in ('canTrade','canNotify','verifiedLive','decisionUsable'))
                for r in rows), '指数原始回执或收盘批次不符')
    require(len(index['cards'])==4 and {x['card'] for x in index['cards']}==placements and
            all(x['fields']==[dict(route='/api/state',field='dashboard.indices[]',state='ok')] and
                x['routes'][0]['reason'].startswith('已读取') and len(x['facts'])==4 and
                all(r['name']+' '+str(r['price'])+' 点' in f and index['date'] in f for r,f in zip(rows,x['facts']))
                for x in index['cards']), 'FD138 四卡点位缺失')
    for role,width in [('view',390),('edit',1440)]:
        view=index['radar'][role]
        require(view['width']==width and view['cleared'] is True and len(view['recovered'])==4 and
                all(r['name'] in f and format(r['price'],',.2f') in f and '仅作历史参考' in f
                    for r,f in zip(rows,view['recovered'])), '指数雷达拒绝与恢复未核实')
    fields['FD138']=dict.fromkeys(sorted(placements),'ok')
    proofs.update(dict.fromkeys(['FD138','FN010'],index_file))
    for pool, key in [('matches','matched'),('scores','scored')]:
        sample = links['linked'][pool]
        history = sample['originalHistory']
        require(sample['resolved']==sum(pool=='matches' or r['prescreened'] for r in cross) and
                sample['disclosure']['reportDate']<=sample['disclosure']['publicationDate']<=
                sample['disclosure']['updatedDate']<=scan['day'] and
                sample['ruleCounts']['insufficient_data']<earlier_links['linked'][pool]['ruleCounts']['insufficient_data'],
                '相对收益与财报接线未核实')
        ratio, free = sample['metrics']['cashflow']
        op, capex = sample['cashCents']
        require(free['unit']=='CNY' and free['field']=='freeCashflow' and capex>=0 and
                free['value']==(op-capex)/100 and free['pass'] is (op>capex) and
                ratio['field']=='operatingCashToProfit' and ratio['pass'] is (ratio['value']>=1) and
                free['evidence']['evidenceId'].split(':')[1]==ratio['evidence']['evidenceId'].split(':')[0],
                '自由现金与同期资本支出或经营现金证据不符')
        for group, provider, n in [([free],'eastmoney-cashflow',1),([ratio],'eastmoney-financials',1),
                                   (sample['relative'],'tencent-shanghai-index-relative',2),
                                   (sample['metrics']['roe'],'eastmoney-financials',3),
                                   (sample['metrics']['earnings_accel'],'eastmoney-financials',3)]:
            require(len(group)==n and all(r['value'] is not None and r['missing'] is None and
                    r['evidence']['source']==provider and r['evidence']['code']==sample['code'] and
                    r['evidence']['observedAt']<=r['evidence']['availableAt']<=scan['knownAt']
                    for r in group), '收盘复核指标缺少来源或出现未来时间')
        require(sample['rows'] == c[key] > 0 and len(sample['fourteen']) == 14 and
                sum(sample['ruleCounts'].values()) == sample['rules'] == 36 and
                history['priceBasis'] == 'unadjusted' and history['bars'] >= 120 and
                re.fullmatch('[a-f0-9]{64}', history['hash']) and sample['quoteRecordId'] and
                sample['code'] in sample['chart'] and scan['day'] in sample['chart'], '收盘个股证据缺失')
    archive_file = 'fayo-1149-workspace.json'
    archive = json.loads(read(archive_file))
    ar_fields, ar_routes, ar_changed = evidence(tasks, report, archive)
    archive_tasks = {'FN076','RT089'}
    exp, card = archive['export'], archive['card']
    ar = card['receipt']
    require(archive_tasks <= tasks.keys()-signed and ar_changed=={'RT089'} and routes['RT089']=='回包未通过'
            and ar_routes['RT089']==card['reason']=='已读取' and ar['view']=='archive'
            and ar['mode']=='research-workspace' and ar['symbol']==links['linked']['scores']['code']
            and ar['observationHash']==links['linked']['scores']['originalHistory']['hash']
            and ar['lastBar']['date']==ar['tradeDate']==scan['day'] and ar['lastBar']['close']>0
            and ar['lastBar']['knownAt']<=ar['analysisAt']<=ar['recordedAt']<=ar['asOf']
            and ar['canTrade'] is ar['canNotify'] is ar['productionWeightsChanged'] is False
            and ar['receiverConfirmed'] is False and ar['priceBasis']=='unadjusted'
            and ar['runId'][:12] in card['facts'][0] and ar['observationHash'][:12] in card['facts'][0]
            and archive['ordered']==[ar['runId'],exp['runId']] and exp['runId']==archive['reused']!=ar['runId']
            and archive['priorAt']<ar['recordedAt']<=archive['cutoff'] and archive['priorCount']==1
            and exp['symbol']=='600519' and exp['bars']==ar['bars']==120 and exp['lastClose']>0
            and exp['canTrade'] is False and exp['asOf']>=archive['cutoff']
            and all(re.fullmatch('[a-f0-9]{64}',v) for v in
                    [ar['version'],exp['sha256'],exp['observationHash'],*archive['ordered']])
            and archive['empty']['status']=='empty' and archive['empty']['total']==0
            and archive['empty']['symbol']==exp['symbol'] and archive['empty']['canTrade'] is False
            and not {'lastBar','runId','tradeDate','observationHash'}.intersection(archive['empty'])
            and archive['denied']==['anonymous','viewer','duplicate','mixed-export','future','conflict'],
            '研究档案原始版本、回放、导出或拒绝回执异常')
    routes['RT089']=ar_routes['RT089']
    proofs.update(dict.fromkeys(archive_tasks,archive_file))
    roles_file = 'fayo-1149-read-roles.json'
    role_report = json.loads(read(roles_file))
    role_tasks = {'RT%03d'%n for n in [2,10,12,13,15,21,22,26,47,48,50,57,59,60,63,67,76,84,86,90,96,101,104]}
    require(role_tasks == role_report['checks'].keys() and role_tasks <= tasks.keys()-signed and
            role_report['day']==scan['day'], '只读路由集合或原交易日不符')
    for key, r in role_report['checks'].items():
        require(tasks[key]['独立验收对象']==r['path']+' 路由权限及异常边界 GET '+r['role'] and
                routes[key]=='已读取' and r['anonymous']=='locked' and
                r['viewer']==('denied' if r['role']=='E' else 'public') and r['noStore'] is True and
                (r['unsupported'],r['duplicate'],r['recovered'])==(405,400,200) and
                len(r['fields'])>1 and ('closeReview' in r['fields'] if key in {'RT101','RT104'} else True),
                '只读权限或恢复回执异常 '+key)
    proofs.update(dict.fromkeys(role_tasks,roles_file))
    receiver_file = 'fayo-1149-receiver.json'
    receiver = json.loads(read(receiver_file))
    receiver_tasks = {'RT042','FD128','FD129','FD130','FD131'}
    require(receiver_tasks <= tasks.keys()-signed and receiver_tasks.isdisjoint(fields) and
            routes['RT042']=='已读取' and receiver['readback'] is True and receiver['isolated'] is True and
            receiver['denied']==['anonymous','invalid','duplicate-day','stale'] and
            receiver['receipts']==[dict(role=role,width=width,revision=rev,priority=level,focus=[code],status='available')
                for role,width,rev,level,code in [('edit',390,2,2,'600519'),('view',1440,4,1,'002077')]],
            '提醒设置未取得独立角色回读或拒绝证据')
    proofs.update(dict.fromkeys(receiver_tasks,receiver_file))
    config_file = 'fayo-1149-preferences.json'
    config = json.loads(read(config_file))
    config_tasks = {'FN062','RT009'} | {f'FD{i}' for i in range(264,269)}
    expected_keys = ['revision','writable','investmentAssistant','cfgSet','cfgRange']
    require(config_tasks <= tasks.keys()-signed and config_tasks.isdisjoint(fields)
            and routes['RT009']=='已读取' and config['unchanged'] is True
            and config['denied']==['anonymous','viewer','out-of-range']
            and config['receipts']==[dict(path=page,revision=i,fields=expected_keys,
                 readBack=True,staleDenied=True) for i,page in enumerate(
                 ['settings/preferences','settings/channels','inbox/assistant'],1)],
            '设置回读、权限、越界或旧版本冲突未核验')
    proofs.update(dict.fromkeys(config_tasks, config_file))
    device_file = 'fayo-1149-devices.json'
    devices = json.loads(read(device_file))
    device_fields, device_routes, changed = evidence(tasks, report, devices)
    device_tasks = {'RT029','FN047','FN054','FD085'}
    require(changed == {'RT029'} | {f'FD{i:03d}' for i in range(80,85)}
            and (changed | device_tasks) <= tasks.keys()-signed
            and device_routes['RT029']=='已读取'
            and all(device_fields[k]=={'C15':'ok'} for k in changed-{'RT029'})
            and devices['roles']==['edit','view'] and devices['denied']==['anonymous','viewer','invalid-action']
            and devices['pruned']==[0,0] and devices['retained']==2
            and devices['viewIdleHours']==devices['remaining']==24 and 0<=devices['elapsedMs']<3600000,
            '授权列表、清理、权限拒绝或读回未核对')
    for k in changed-{'RT029'}:
        fields[k] = device_fields[k]
    routes['RT029'] = device_routes['RT029']
    proofs.update(dict.fromkeys(changed | device_tasks, device_file))
    # POST evidence stays separate from the GET card denominator.
    permission = {'RT032','RT033'} | {f'FD{i:03d}' for i in range(59,66)}
    require(permission <= tasks.keys() - signed and permission.isdisjoint(fields), '权限任务口径变化')
    proofs.update(dict.fromkeys(permission, market))
    access_file = 'fayo-1149-access.json'
    access = json.loads(read(access_file))
    require(access['card']=='C15' and access['actions']==[
        dict(width=w, decision=d, pendingBefore=1, pendingAfter=0, applicantConfirmed=True, identityMatched=True)
        for w,d in [(390,'allowed'),(1440,'denied')]], '设备页缺少双向回执')
    guarded = {(route,role,method,'denied')
               for route in ('fast-stock-moves/watch','research/evidence-workbench')
               for role in ('anonymous','view') for method in ('GET','POST')}
    require(len(access['accessChecks'])==8 and set(map(tuple, access['accessChecks']))==guarded,
            '未核对自选和模板的权限拒绝')
    business_file = 'fayo-1149-business.json'
    business = json.loads(read(business_file))
    require(business['saved']==dict(limit=20,items=1,templateCount=1,revision=1,
            replayMatched=True,invalidWritePreserved=True) and business['watch']['name'] and
            business['watch']['condition']['price']>0, '模板或自选写入未核对')
    writes = {'RT016','RT072','FN055','FN056','FD093','FD094','FD095','FD163','FD164','FD165','FD166'}
    require(writes <= (tasks.keys()-signed) and writes.isdisjoint(fields), '写入与只读任务重复')
    for key in writes:
        proofs[key] = business_file if key.startswith('FD') else access_file
    workload_file = 'fayo-1149-workload.json'
    workload = json.loads(read(workload_file))
    receipt = workload['receipt']
    follow = receipt['followups']
    queue_tasks = {'FN080','RT085'}
    require(queue_tasks <= tasks.keys() - signed and queue_tasks.isdisjoint(proofs) and
            workload['path'] == '/api/research/stock-observation-status' and
            workload['path'] in tasks['RT085']['独立验收对象'] and routes['RT085'] == '回包未通过' and
            workload['diagnostics'] == dict(routes=['已读取'],state='ready') and
            workload['recovered'] is True and workload['visible'] is True and
            workload['denied'] == ['anonymous','viewer','POST'] and
            receipt['scope']=='local-archive-counts' and receipt['ok'] is True and
            receipt['researchOnly'] is True and all(receipt[k] is False for k in
                ('triggerCertified','exactlyOnce','canTrade','canNotify')) and
            receipt['total'] == sum(receipt[k] for k in ('queued','running','failed','done')) and
            follow['total'] == follow['completed']+follow['pending']+follow['unresolved'] > 0 and
            0 <= follow['due'] <= follow['pending'], '采集归档、复访分母或权限证据不完整')
    routes['RT085'] = workload['diagnostics']['routes'][0]
    proofs.update(dict.fromkeys(queue_tasks, workload_file))
    book_file, risk_file = 'fayo-1149-book.json', 'fayo-1149-book-risk.json'
    book, risk = json.loads(read(book_file)), json.loads(read(risk_file))
    book_tasks = {f'FN{i:03d}' for i in range(22,32)} | {'FD113','RT017','RT018'}
    require(book_tasks <= tasks.keys()-signed and book_tasks.isdisjoint(proofs) and
            book_tasks.isdisjoint(fields) and book['scope'] == risk['scope'] == 'temporary-declaration-only'
            and book['brokerVerified'] is False and book['canTrade'] is False and
            len(set(r['code'] for r in book['inputs'] if r['quoteAt']>0 and r['cost']>0))==3 and
            book['actions']==['add','update','mute','setlocked','lock','add','add','remove','removeMany'] and
            book['restored']==2 and book['muted'] is True and book['cancelled'] is True and
            risk['actions']==['add','capital','cfg','clear'] and risk['backupCount']==1 and
            all(risk[k] is True for k in ('invalidPreserved','settingsPreserved','cancelled','recovered')) and
            set(map(tuple,risk['denied']))=={(role,suffix) for role in ('anonymous','viewer')
                for suffix in ('?view=declared','/ops','','/restore')}, '手工申报、历史、拒绝或恢复证据不完整')
    for key in book_tasks:
        proofs[key] = risk_file if key in {'FN026','FN030','FN031','RT017','RT018'} else book_file
    observe_file = 'fayo-1149-observe.json'
    observation = json.loads(read(observe_file))
    observe_tasks = {'FN090', 'RT088'}
    catalog = json.loads((ROOT/'strategies/research36.json').read_text())['strategies']
    require(observe_tasks <= tasks.keys()-signed and observe_tasks.isdisjoint(proofs)
            and observation['provider'] == 'tencent' and observation['symbol'] == '002077'
            and observation['day'] == '2026-12-18' and observation['workspace'] == 'saved'
            and observation['ready'] is True and observation['canTrade'] is False
            and observation['denied'] == ['viewer','anonymous','method','invalid-config']
            and all(re.fullmatch('[a-f0-9]{64}', observation[k]) for k in ('inputHash','configHash'))
            and len(catalog) == len(observation['rules']) == 36, '战法采集及权限证据不完整')
    evaluated = missing = 0
    for spec, result in zip(catalog, observation['rules']):
        require(all(spec[k] == result[k] for k in ('id','name')) and
                len(spec['rules']) == len(result['checks']), '规则目录与回执不符')
        outcomes = []
        for rule, check in zip(spec['rules'], result['checks']):
            require(all(rule[k] == check[k] for k in ('field','unit')), '判据字段或单位不符')
            x, t, e = check['value'], rule['value'], check['evidence']
            if check['missing']:
                require(x is None and check['passed'] is None and (e is None or (
                    check['missing'] == '证据超过研究时效' and e['code'] == observation['symbol'] and
                    observation['asOf'] - e['observedAt'] > rule['maxAgeMs'])), '缺失判据不得判定')
                missing += 1
                outcomes.append(None)
                continue
            require(e and e['code'] == observation['symbol'] and e['unit'] == rule['unit']
                    and e['source'] in {'tencent','tencent-shanghai-index-relative','eastmoney-financials'}
                    and re.fullmatch('[a-f0-9]{64}:[a-f0-9]{64}' if e['source']=='tencent-shanghai-index-relative'
                                     else '[a-f0-9]{64}:(?:[a-f0-9]{64})?:202[56]-09-30:'+rule['field']
                                     if e['source']=='eastmoney-financials'
                                     else '(?:daily-prefix:|observation:)?[a-f0-9]{64}', e['evidenceId'])
                    and 0 < e['observedAt'] <= e['availableAt'] <= e['recordedAt'] <= observation['asOf'],
                    '判据证据不符 '+rule['field'])
            ok = {'gt':lambda: x>t, 'gte':lambda: x>=t, 'lt':lambda: x<t, 'lte':lambda: x<=t,
                  'eq':lambda: type(x) is type(t) and x==t, 'between':lambda: t[0]<=x<=t[1]}[rule['op']]()
            require(check['passed'] is ok, '判据阈值不符 '+rule['field'])
            evaluated += 1
            outcomes.append(ok)
        state = ('disabled' if not spec['enabled'] else 'insufficient_data' if None in outcomes else
                 'research_candidate' if all(outcomes) else 'not_matched')
        require(state == result['state'], '规则状态不符 '+spec['id'])
    require(evaluated == 44 and missing == 56, '样本判据覆盖变化')
    proofs.update(dict.fromkeys(observe_tasks, observe_file))
    # IDs in the old 390 but in neither 307 nor E43 have already left the
    # development queue. Carry them as integration candidates until verified.
    trading = {'SYS08', 'SYS12', 'MD14', 'MD15', 'MD16', 'MD36', 'FD137', 'FD182', 'FD200', 'FD229'}
    require(trading <= (external | (tasks.keys() - signed - todo)), '交易时段候选缺乏开发记录')
    problems = {'RT033': ['GET 诊断与 POST 权限分开核验，见 access'],
                'RT046': ['模拟账本只核对原双账只读回包，不作为实盘'],
                'C03': ['科创板按原始股数核量后换手，保留批次游标与分母'],
                'C18': ['同指数月报成交额已核，五分钟资金与净申赎不据此推算'],
                'RT044': ['休市上午允许复查历史执行日报，真实账户凭据另核'],
                'FD149': ['收盘会话与实时归档分开，交易日绑定收盘名册'],
                'FD150': ['收盘卡片使用同批次结果，原快照不可用状态保留']}
    paging_file = 'fayo-1149-paging.json'
    paging = json.loads(read(paging_file))
    panels = paging['pages']
    page_tasks = {'FN003':'/api/quant-picks','FN009':'/api/v6/matches','FN018':'/api/strategy/dashboard'}
    require(page_tasks.keys()<=tasks.keys()-signed and
            all(tasks[k]['独立验收对象'].endswith('GET '+path) for k,path in page_tasks.items()) and
            paging['day']==scan['day'] and paging['snapshotId']==scan['snapshotId'] and
            paging['roles']==['view','edit'] and paging['widths']==[375,1440] and
            panels['quant']==panels['matches'] and panels['scores']['sha256']!=panels['matches']['sha256'],
            '候选、命中及独立评分批次或原身份不符')
    for pool,key in [('matches','matched'),('scores','scored')]:
        panel=panels[pool]
        require(panel['count']==scan['counts'][key]==links['linked'][pool]['rows'] and
                panel['retriedOffset']==50<panel['count'] and panel['first']==links['linked'][pool]['code'] and
                panel['first']!=panel['last'] and re.fullmatch('[a-f0-9]{64}',panel['sha256']),
                '原入口重试、分母或首股与已复核档案不符')
    proofs.update(dict.fromkeys(page_tasks,paging_file))
    integrated_file = 'fayo-1149-integrated.json'
    core = json.loads(read(integrated_file))
    fresh = json.loads(read('fayo-1149-candidate-cards.json'))
    fresh_fields, fresh_routes, _ = evidence(tasks, report, fresh)
    fresh_totals = dict(read=sum(x == '已读取' for x in fresh_routes.values()),
                        exactFields=sum(x == 'ok' for f in fresh_fields.values() for x in f.values()))
    require(fresh['scope']=='fresh-editor-normal-boot' and fresh['snapshot']==core['snapshotId']
            and len(fresh['routes'])==68 and len(fresh['fields'])==297 and fresh_totals==fresh['totals'],
            '首次启动核验范围、批次或计数不符')
    core_tasks = {'FN015','FN021','FLOW04','FLOW05'}
    require(core_tasks <= tasks.keys()-signed and core['day']==scan['day'] and core['counts']==scan['counts']
            and re.fullmatch('[a-f0-9]{24}',core['snapshotId']) and
            core['counts']['evaluated']<=core['chartable']<=core['counts']['observed'] and
            len(core['paths'])==2, '收盘查询范围与策略分母未对齐')
    for item,(pool,width) in zip(core['paths'],[('matches',1440),('scores',390)]):
        sample=links['linked'][pool]
        require(item['pool']==pool and item['width']==width and item['snapshot']==core['snapshotId']
                and item['code']==sample['code']==panels[pool]['first']
                and item['receipt']==sample['quoteRecordId'] and item['fourteen']==14
                and item['states']==sample['ruleCounts'] and sum(item['states'].values())==36,
                '池、详情与证据并非同一原始回执')
    stock=core['paths'][1]
    require(core['watch']==stock['code'] and core['book']==dict(code=stock['code'],cost=stock['price'],
            temporary=True,brokerVerified=False,shares=100), '自选及申报回读非同股')
    require(core['marks']==dict(day=core['day'],code=stock['code'],snapshot=core['snapshotId'],historicalOnly=True)
            and fresh['code']==stock['code'] and fresh_routes['RT023']=='已读取'
            and core['initialBook']==dict(records=0,valuationStatus='empty')
            and fresh_fields['FD102']==dict.fromkeys(['C07','C08','C09'],'ok'),
            '原标记与日线不同批或空持仓状态不符')
    # A valid no-plan report is not a score, a trade or an actual account position.
    for key in ('RT044','RT045'):
        require(fresh_routes[key]=='已读取','模拟执行原账本回执缺失')
        routes[key]=fresh_routes[key]
    fields['FD102']=fresh_fields['FD102']
    proofs.update(dict.fromkeys(['RT044','RT045','FD102'],'fayo-1149-candidate-cards.json'))
    proofs.update(dict.fromkeys(core_tasks,integrated_file))
    supply_file='fayo-1149-supply.json'
    supply=json.loads(read(supply_file))
    _,supply_routes,touched=evidence(tasks,report,supply)
    require(touched=={'RT020','RT060'} and all(supply_routes[k]=='已读取' for k in touched)
            and supply['snapshot']==core['snapshotId'] and len(supply['samples'])==2
            and {x['symbol'] for x in supply['samples']}=={x['code'] for x in core['paths']},
            '自动研究与投资助手入口或批次不一致')
    for x in supply['samples']:
        data=x['fields']
        cash=data['freeCashflow']
        require(x['barCount']==120 and x['historyCalls']==0 and sum(x['byRule'].values())==36
                and re.fullmatch('[a-f0-9]{64}',x['inputHash']) and x['knownAt']<=x['asOf']
                and set(data)=={'roePct','debtAssetsPct','freeCashflow'}
                and all(f['code']==x['symbol'] and f['availableAt']<=x['knownAt']
                        and f['reportDate']<=f['publicationDate']<=supply['day']
                        and f['evidenceId'][:12] in ' '.join(x['facts']) for f in data.values())
                and abs(cash['value']-(cash['operatingCashCny']-cash['capexCashCny']))<0.005,
                '研究输入证据、时点或现金流不一致')
    routes['RT020']=supply_routes['RT020']
    assistant_file='fayo-1149-assistant-boundary.json'
    assistant=json.loads(read(assistant_file))
    require(assistant['status']=='passed-isolated-ui' and assistant['viewports']==[1440,390]
            and any('设置版本' in f for f in supply['assistantFacts']), '助手预览或权限隔离缺失')
    proofs.update(RT020=supply_file,C39=assistant_file)
    authority_file='fayo-1149-authority.json'
    account=json.loads(read(authority_file))
    authority_tasks={'FN040','FN041','FN042','FN044','FN045','FN046','RT078'}
    require(account['scope']=='disposable-paper-only' and account['brokerConnected'] is False
            and account['snapshot']==core['snapshotId'] and account['day']==scan['day']
            and account['revisions']==[1,2,3,3] and account['auditRows']==0 and account['sectorCap']==25
            and account['ready']==[False,True] and account['unchangedOther'] is True
            and account['members']==50 and account['day']<account['publishedAt'][:10]<account['queryDay']
            and all(re.fullmatch('[a-f0-9]{64}',account[k]) for k in ('sourceId','evidenceId'))
            and set(account['rejected'])=={'invalid-batch','stale-revision','empty-settlement','mixed-session','query-override'},
            '模拟账户版本、风控证据或幂等边界缺失')
    proofs.update(dict.fromkeys(authority_tasks,authority_file))
    radar_file='fayo-1149-radar-native.json'
    radar=json.loads(read(radar_file))
    radar_tasks={'R01','R02','R07'}
    require(radar['day']==scan['day'] and radar['observed']==scan['counts']['observed']
            and [(x['role'],x['width']) for x in radar['scopes']]==[('edit',1440),('view',390)]
            and all(x['day']==scan['day'] and x['marketOverview'] and x['wrongDayStatus']==400
                    and x['historicalQueue'] is None and x['historicalProgress'] is None
                    and x['historyStatus']=='not-yet-observed' and x['archivedRows']==0 for x in radar['scopes']),
            '雷达授权、历史隔离或进度不符')
    proofs.update(dict.fromkeys(radar_tasks,radar_file))
    require((authority_tasks|radar_tasks|{'RT020','C39'})<=tasks.keys()-signed-trading-external-outside,
            '新增证据与锁定范围重叠')
    chain_file = 'fayo-1149-cache-chain.json'
    chain = json.loads(read(chain_file))
    cache_routes = dict(RT061='cache-ledger',RT062='cache-scan',RT068='disk-ledger',RT069='disk-save',RT070='disk-scan')
    cache_business = {f'FN{i}' for i in range(105,110)}
    require(cache_routes.keys()|cache_business <= tasks.keys()-signed and
            all(tasks[k]['独立验收对象']=='/api/research/'+v+' 路由权限及异常边界 POST E'
                for k,v in cache_routes.items()) and set(chain['recovered'])==set(cache_routes.values()) and
            chain['denied']==['anonymous','viewer','GET','invalid-code'] and
            len(chain['accepted'])==len(chain['saved'])==len(chain['inputs'])==chain['funnel']['total']==2 and
            chain['sessions']==93 and chain['metrics']['closedTrades']==0 and chain['metrics']['winRatePct'] is None and
            re.fullmatch('[a-f0-9]{64}',chain['datesHash']) and
            all(chain['checks']['disk-'+op]==chain['checks']['cache-'+op] and
                re.fullmatch('[a-f0-9]{64}',chain['checks']['disk-'+op]) for op in ['scan','ledger']),
            '缓存角色、断线恢复或两端账本不一致')
    for code,raw,saved,item in zip(['000586','002045'],chain['accepted'],chain['saved'],chain['inputs']):
        require(code==raw['code']==saved['code']==item['symbol'] and raw['rows']==item['bars']==120 and
                raw['startedAt']<=raw['sourceReceivedAt']==item['observedAt']<=raw['receivedAt']<=saved['cachedAt'] and
                raw['provider']==item['provider']=='tx' and raw['priceBasis']==item['priceBasis']=='qfq' and
                item['to']==raw['lastBarDate']==scan['day'] and re.fullmatch('[a-f0-9]{64}',saved['hash']),
                '内存及落盘原始证据不一致')
    proofs.update(dict.fromkeys(cache_routes.keys()|cache_business,chain_file))
    access_file='fayo-1149-access-workflow.json'
    access=json.loads(read(access_file))
    access_actions={f'FN{i:03}' for i in [57,58,59,60,67,68,69,70,71,72]}
    access_fields={'FD054','FD055','FD056','FD057','FD058','FD086','FD088','FD089'}
    require(access['C13']==dict(roleRestore=True,revokedBrowserCleared=True,logoutCleared=True,widths=[1440,390])
            and all(access['C14'][k] is True for k in ('bothOriginalForms','viewerStatusReadback',
                    'oldEditorRejected','newEditorRestored')) and access['externalDeliveryConfigured'] is False
            and all(access[k] for k in access_actions) and access['FD054'] is True and access['FD055']==['view','edit']
            and access['FD056']==[False,True] and 'independent status read' in access['FD057']
            and access['FD058']=='change-password' and access['FD086']==1 and access['FD088']=='view'
            and access['FD089']==5 and set(access['viewerWriteDenials'])=={'/api/auth/code','/api/lock/change','/api/lock/revoke'}
            and not access_fields.intersection(fields),'临时身份、口令及设备回执缺失，POST 不计入 297 个读取字段')
    proofs.update(dict.fromkeys(access_actions|access_fields,access_file))

    coverage_file='fayo-1149-report-coverage.json'
    coverage=json.loads(read(coverage_file))
    _,covered,diagnostic_tasks=evidence(tasks,report,coverage)
    require(diagnostic_tasks=={'RT066','RT102'} and all(covered[k]=='已读取' for k in diagnostic_tasks)
            and coverage['checks'].keys()==coverage['routes'].keys(),'原组件和研究覆盖回包不符')
    for check in coverage['checks'].values():
        receipt=check['receipt']
        require(check['denied']==['anonymous','viewer','duplicate','clock','POST']
                and receipt['readOnly'] is True and all(receipt[k] is False for k in ('canTrade','canNotify','writesAccount')),
                '诊断身份或只读限制不符')
    studies=coverage['checks']['/api/research/deep']['receipt']['modules']
    health=coverage['checks']['/api/system/readiness']
    components=health['receipt']['components']
    require([m['task'] for m in studies]==list(range(67,73))
            and all(m['condition']=='unknown' and m['observations']==0 and m['gaps']>0 for m in studies)
            and len({x['id'] for x in components})==len(components)==18
            and sum(x['condition']=='unverified' for x in components)==16
            and sum('组件' in x for x in health['facts'])==1 and any('未核实 16 项' in x for x in health['facts']),
            '组件或深度研究缺项没有保留')
    for k in diagnostic_tasks:
        routes[k]=covered[k]
        proofs[k]=coverage_file

    risk_file='fayo-1149-risk-workflow.json'
    risk=json.loads(read(risk_file))
    risk_tasks={'FN032','FN091'}
    actions=risk['FN032']
    require(risk['C09']['muted'] and risk['C09']['readback'] and risk['RT091']['unchangedStores']
            and risk['RT091']['unknown']==risk['C09']['unknownRisk']==16
            and risk['RT091']['status']=='incomplete-evidence' and actions['channel']=='unconfigured'
            and actions['receiverConfirmed'] is False
            and [x['width'] for x in actions['actions']]==[390,1440]
            and all(x['cancelledWithoutPost'] and x['fired']==0 and x['time'] in x['display'] for x in actions['actions'])
            and [x['width'] for x in risk['FN091']]==[390,1440],'静音与原巡检、通道或未知风险不符')
    for x in risk['FN091']:
        h=x['historical']
        require(h['source']=='tencent' and h['day']==scan['day'] and h['sampleCount']==3 and
                h['latestQuoteAt']<=h['latestReceivedAt']<=h['asOf'] and h['historicalOnly'] and not h['canTrade']
                and not h['canNotify'] and x['current']['recent']==0 and x['status']=='unknown','历史报价不得作为当前风控')
    proofs.update(dict.fromkeys(risk_tasks,risk_file))

    learning_file='fayo-1149-learn-workflow.json'
    learning=json.loads(read(learning_file))
    learning_tasks={'FN098','FN100'}
    readers=[x for x in learning['browser'] if x['role']=='edit']
    require({(x['role'],x['width']) for x in learning['browser']}=={(r,w) for r in ('view','edit') for w in (390,1440)}
            and any(x.get('FN100_recovered') and x.get('RT024_recovered') for x in readers)
            and all(x['FN098']['total']==0 and x['FN100']['overall']=='unconfigured'
                    and x['FN100']['inferenceVerified'] is False and x['FN100']['productionReady'] is None
                    and x['FN100']['capacity']['maxWorkers']>0 and x['FN099']['resolved']==0 for x in readers)
            and len(learning['denials'])==11 and len(learning['malformedRequests'])==8,'学习读取或无样本边界不符')
    proofs.update(dict.fromkeys(learning_tasks,learning_file))
    check_file='fayo-1149-holding-check.json'
    check_receipt=json.loads(read(check_file))
    check_fields={'FD114','FD115'}
    require(check_receipt['empty'] and check_receipt['privateChannel']=='unconfigured'
            and not check_receipt['delivered'] and check_receipt['posts']==2
            and check_receipt['browserOnly']==['fired','time']
            and [(r['width'],r['missingRejected']) for r in check_receipt['rows']]==[(390,'fired'),(1440,'time')]
            and all(r['cards']==['C09','C08','C07'] and type(r['fired']) is int and r['fired']==0
                    and re.fullmatch(r'([01]?\d|2[0-3]):[0-5]\d:[0-5]\d',r['time']) and r['time'] in r['display']
                    and '触发 0 项' in r['display'] and '零触发不能证明' in r['display'] and r['priorCleared']
                    for r in check_receipt['rows']),'持仓巡检原回包或跨卡回执不符')
    proofs.update(dict.fromkeys(check_fields,check_file))
    verified_batch=access_actions|access_fields|diagnostic_tasks|risk_tasks|learning_tasks|check_fields
    require(verified_batch<=tasks.keys()-signed-trading-external-outside,'工作流与锁定项重叠')
    # Independent wall-clock receipts. Weekend news is never joined to Friday's closing batch.
    def receipt(name):
        file='fayo-1149-'+name+'.json'
        return file,json.loads(read(file))
    news_file,news=receipt('news-receipts')
    path='/api/stock-news-risk'
    require(path in tasks['RT100']['独立验收对象'] and news['routes']=={path:'已读取'}
            and not any(path in tasks[k]['独立验收对象'] for k in fields)
            and news['status']=='blocked' and news['canRecommend'] is False
            and news['coverage']['columnsComplete'] and news['coverage']['verified'] is False
            and len({m['eventHash'] for m in news['matches']})==len(news['matches'])==4
            and all(m['publishedAt']<=m['receivedAt']<=m['knownAt']<=news['coverage']['checkedAt']
                    and m['association']=='direct-security' for m in news['matches'])
            and set(news['denied'])=={'anonymous','duplicate','POST','viewer-refresh'}
            and {x['role'] for x in news['checks']}=={'view','edit'}
            and all({c['id'] for c in x['cards'] if c['reason']=='已读取' and '暂停推荐' in ''.join(c['facts'])}
                    =={'C06','C19'} for x in news['checks']),'新闻风控回执或拒绝路径不完整')
    routes['RT100']=news['routes'][path]
    links_file,links=receipt('card-destinations')
    require({r['width'] for r in links}=={390,1440} and all(r['links']==40 and
            set(r['rendered'])=={'C10','C24','C27','C28','C30'} for r in links),'卡片原入口不完整')
    maintenance_file,maintenance=receipt('paper-maintenance')
    require({x['width'] for x in maintenance}=={390,1440},'模拟双宽缺失')
    paper193_file,paper193=receipt('paper-revisions-193')
    require(sorted((x['width'],x['lostReplies']) for x in paper193)==[(390,3),(1440,0)],'模拟盘回执丢失覆盖不完整')
    for x in maintenance+paper193:
        base=120000+x['width']
        require(x['unchanged_other'] and not x['brokerConnected'] and x['viewer_anonymous_mutations']=='rejected',
                '模拟维护越界')
        for rev,(action,initial,cash) in enumerate([('setInitialKeep',base,500000),('reset',base,base),
                                                    ('setInitial',base+10000,base+10000)],3):
            operation=x['actions'][action]
            ack,paper_readback=operation['receipt'],operation['readback']
            require(ack['ok'] and ack['accountId']==paper_readback['accountId']=='pre' and ack['revision']==paper_readback['trackingRevision']==rev
                    and paper_readback['initial']==initial and paper_readback['cash']==cash,'模拟账本回读不一致')
            if x in paper193:
                require(ack['replica'] is False and ack['fingerprint']==paper_readback['trackingFingerprint']
                        and paper_readback['enabled'] is False,'模拟账户版本指纹与实际回读不符')
    study_file,study=receipt('research-workspaces')
    require(set(study['widths'])=={'390','1440'},'研究双宽缺失')
    for width,x in study['widths'].items():
        replay=x['C40']
        require(not x['pageErrors'] and x['FN079']['symbols']==['002077','600519'] and x['FN079']['barCounts']==[120,120]
                and replay['symbols']==['600519','002077'] and replay['versions']==[4,0,0]
                and replay['replayRows']==14 and replay['replayRun']==x['C24']['run']
                and x['FN085']['symbolsAndRevisions']==[['002077',1 if width=='1440' else 2],['600519',0]],
                '研究切股、新闻或同次回放不一致')
    charts_file,charts=receipt('chart-workspaces')
    focus_file,focus=receipt('stock-focus')
    for group in [charts['originalWorkspace'],charts['nativeDrawer'],focus]:
        require({(x['role'],x['width']) for x in group if not x['errors']}=={('edit',1440),('view',375)},'图表缺双身份')
    require(all(x['lateSearch']==['000586','600000'] and x['failedMonthRecovered'] for x in charts['originalWorkspace'])
            and all(x['periods']==dict(day=100,week=22,month=6,year=1,**{'5m':48,'15m':16,'30m':8,'60m':4})
                    for x in charts['nativeDrawer']) and all('000586 · 状态=ok' in x['stockAnalysis']
                    and '收 11.26' in x['selectedMark']['readout'] and x['selectedMark']['paperAvailable']==(x['role']=='edit')
                    for x in focus),'切股、重试或同日标注缺失')
    pool_file,pool=receipt('pool-workspaces')
    require(set(pool['roles'])=={'edit','view'} and all(len(x['routes'])==22 for x in pool['roles'].values())
            and pool['roles']['edit']['sample']['quoteRecordId']==pool['roles']['view']['sample']['quoteRecordId']
            and pool['originalLimitPool']['rowsCompared']==67,'股票池原入口与同股凭证不一致')
    _,conditions=receipt('external-conditions')
    require(len(conditions['rows'])==64 and {r['id'] for r in conditions['rows']}==(external|outside)-trading-signed,'外部条件范围变化')
    prototype_file,prototype=receipt('prototype-identity')
    require(prototype['head']=='fd1d89804c6746978c1002d67ba6f060532c1205' and prototype['bytes']==[476513]*2
            and prototype['sha256']==['2e8549e96c15b3570264042551a8d5e88988fcbd56951b97da0bfc11ea5781c1']*2
            and len(prototype['checks'])==18 and set(prototype['checks'].values())=={'pass'},'冻结参照与公开版本不符')
    appearance_file,appearance=receipt('appearance')
    require({(r['role'],r['width']) for r in appearance}=={(role,w) for role in ('view','edit') for w in (390,1440)}
            and all(r['modes']==['dark','light','system','professional','plain'] and not r['errors'] and not r['writes']
                    for r in appearance),'外观或模式回读不符')
    points_file,points=receipt('chart-points')
    require({(r['role'],r['width']) for r in points}=={('edit',1440),('view',375)}
            and all(not r['errors'] and r['day']['unit']=='成交量（手）' and r['5m']['unit']=='成交量（股）'
                    and r['day']['source']=='ths' and r['day']['points']==100 and r['day']['first'][-1]==45170.23
                    and r['5m']['source']=='V6/eastmoney' and r['5m']['points']==48 for r in points)
            and all(points[0][key]==points[1][key] for key in ('day','5m')),'双宽逐点量价核对不符')
    auction_file,auction=receipt('auction-archives')
    require(set(auction['RT004']['roles'])=={'view','edit'} and all(x['nativePoolLink'] and x['retryRecovered']
            and x['explicitMissingHistory'] and x['noArchiveWrites'] and x['wrongMethod']==405
            for x in auction['RT004']['roles'].values()),'竞价缺档与恢复边界不符')
    risk_archive_file,archive_risk=receipt('risk-archives')
    cache_file,learn_cache=receipt('learn-cache')
    require(archive_risk['RT091']['archiveUnchanged'] and archive_risk['RT091']['unknown']==17
            and learn_cache['FN099']['first']['resolved']==2 and learn_cache['FN099']['first']['attempted']==0
            and learn_cache['RT024']['backtestRowsExcluded']==2,'原档案只读或回测隔离不符')
    navigation_file,navigation=receipt('scan-navigation')
    roles=navigation['roles']
    require(navigation['day']==pool['day'] and set(roles)=={'edit','view'}
            and {r['width'] for r in roles.values()}=={390,1440}
            and all(r['snapshot']==pool['snapshotId'] and r['code']=='688192' and r['condition']=='2'
                    and r['loaded']==150 and r['filtered']==90
                    and r['restored']==['browser-back','forward','in-page-back'] for r in roles.values()),
            '筛选、翻页或返回时同批状态不一致')
    interruption_file,interruption=receipt('snapshot-interruption')
    require(interruption['day']=='2026-12-21' and interruption['code']=='600797'
            and interruption['physicalDevice'] is False and interruption['pushCalls']==0
            and len(interruption['views'])==2
            and {(v['role'],v['width']) for v in interruption['views']}=={('edit',1440),('view',390)}
            and all(v['original']==interruption['views'][0]['original'] and v['original']['close']==9.45
                    and v['original']['bars']==60 and len(v['original']['id'])==64
                    and v['recoveredSameQuoteTwice'] is True
                    and [f['mode'] for f in v['failures']]==['offline','503','denied']
                    and all(f['cleared'] and ('授权失效' if f['mode']=='denied' else '旧图表已清空') in f['chart']
                            for f in v['failures']) for v in interruption['views']), '市场失败清旧与恢复核对不符')
    offline_file,offline=receipt('offline-recovery')
    require({(r['width'],r['role']) for r in offline}=={(390,'view'),(1440,'edit')}
            and all(r['offlineRead']==503 and r['apiCached'] is False and r['offlineGate'] and r['reconnected']
                    for r in offline),'离线缓存或重新授权恢复不符')
    settings_file,settings=receipt('settings-readback')
    require({r['width'] for r in settings}=={390,1440} and all(r['online']>0 and r['phone']=='unbound'
            and r['release']==['unconfigured','corrupt','empty'] and r['installedSource']=='unknown'
            and not r['releaseWrites'] and r['viewerPrivate'] is False and r['invalidMethodDenied']==r['invalidQueryDenied']==3
            for r in settings),'在线设备、找回状态或收件箱异常处理不符')
    template_file,versions=receipt('template-roundtrip')
    require(all(set(versions[k])=={'390','1440'} for k in ('c24','c40')),'模板双宽缺失')
    for width in ('390','1440'):
        presets=versions['c24'][width]['presets']
        templates=versions['c40'][width]['templates']
        require(not versions['c24'][width]['pageErrors'] and not versions['c40'][width]['pageErrors']
                and presets['symbol']=='600519' and presets['restored']==1 and presets['minScores']==[0,75,0]
                and templates['revisions']==presets['revisions']==[1,2,3]
                and templates['staleRejected'] and templates['deleteReused'] and templates['removed'],
                '模板恢复、冲突拒绝或删除重放不符')
    price_file,prices=receipt('price-receipts')
    require([(r['role'],r['width']) for r in prices]==[('edit',1440),('view',375)],'日线双身份不全')
    for r in prices:
        bars={(v['symbol'],v['date']):v for v in r['checks'] if 'readout' in v}
        require(not r['failures'] and len(bars)==6 and sum(v.get('missingPreviousClose')=='visible' for v in r['checks'])==2
                and all(bars[sym,day]['source']==source and '前复权' in bars[sym,day]['receipt']
                        and all(bars[sym,day]['readout'][key] for key in ('previous','change','changePct','amplitude','shares'))
                        for sym,source in [('000586','ths'),('688049','ths'),('600000','tx')]
                        for day in ['2026-12-17','2026-12-18'])
                and '17,144,773 股' in bars['688049','2026-12-18']['readout']['shares']
                and '494,765 手' in bars['600000','2026-12-18']['readout']['shares'],'历史前收、日变动或原报股手缺失')
    relay_file,relay=receipt('relay-receipts')
    sector_file,directory=receipt('sectors-receipts')
    fourteen_file,conditions=receipt('fourteen-receipts')
    edit=conditions['roles']['edit']
    require(conditions['day']==relay['day']=='2026-12-18' and relay['anonymousDenied'] and relay['excludedBroken']==17
            and all([relay['roles'][role]['pools'][k]['rows'] for k in ('POOL05','POOL06','POOL07')]==[40,8,10]
                    for role in ['view','edit']),'接力板位或排除不符')
    for width in ('1440','390'):
        sector=directory['widths'][width]
        require(sector['snapshotId']==edit['snapshot'] and sector['members']==67 and sector['sealed']==50 and
                sector['broken']==17 and sector['researchPosts']==0 and len(sector['filteredMembers'])==4,'行业摘录归属不符')
    require(edit['total']==edit['checked']==510 and edit['unavailable']==0 and len(edit['counts'])==14
            and {w['code'] for w in edit['turnoverChecks']}=={'002361','002870','002931'}
            and all(sum(c.values())==510 for c in edit['counts']) and edit['verdicts']['unknown']==510
            and edit['wrongSelectorsDenied']==4 and not conditions['roles']['view']['privateResults'],'收盘条件分母或权限不符')
    devices_file,isolation=receipt('device-isolation')
    auth,pending,revoke=(isolation[k] for k in ['SYS25','SYS26','SYS27'])
    require(isolation['widths']==[1440,390,390] and not isolation['externalDeliveryConfigured']
            and auth['revokedSessionCleared'] and auth['otherSessions']==['edit','view']
            and set(auth['denied'])=={'/api/auth/code','/api/lock/revoke','/api/lock/change'}
            and pending['sameExit'] and pending['simultaneousPending']==pending['independentGrants']==2
            and pending['invalidDecisionsDenied']==revoke['invalidRolesDenied']==3
            and revoke['rejectedPrefixLengths']==[0,1,7] and revoke['revoked']==1,'同出口设备与撤权实操不完整')
    action_file,actions=receipt('pool-actions')
    require(actions['roles']=={'edit':1440,'view':390} and actions['boards']==['all','main','gem','gem']
            and actions['viewDenied']==['GET','POST'] and actions['badSelectors']==actions['readsAfterRejection']==4
            and actions['archivePostRejected'] and actions['publishedPostRejected'] and actions['unknownCount']
            and actions['washTrendScanCalls']==actions['pushAllCalls']==0 and actions['editorRecomputeDisabled']
            and set(actions['closedPost'])=={'quant-picks','auction-resonance','intraday-strong','wash-trend'}
            and all(c['marketFrozen'] and c['freezeUnavailable'] and not c['snapshotRetained'] and c['snapshotDay'] is None
                    for c in actions['closedPost'].values()),'股票池权限、查档或重算边界不符')
    flow_file,flow=receipt('flow-receipts')
    require(flow['snapshotId']==pool['snapshotId']==edit['snapshot'] and flow['market']==pool['market']
            and flow['counts']==pool['counts'] and flow['marketSample']['code']=='002432','同批市场入口不符')
    workbook_file,workbook=receipt('workbook-receipts')
    switch_file,switches=receipt('switch-receipts')
    require([(x['width'],x['role']) for x in switches]==[(1440,'edit'),(390,'view')],'个股切换双宽不符')
    for switch in switches:
        require(switch['final']['code']==switch['renewedAnalysis']['code']=='600877'
                and switch['final']['date']==switch['renewedAnalysis']['through']==flow['day']
                and switch['final']['count']==100 and switch['final']['close']=='14.16'
                and {(x['code'],x['kind']) for x in switch['released'] if x['status']==200 and x['heldMs']>0}
                =={(code,kind) for code in ('600276','601777') for kind in ('analyze','kline')},'切换证券串包')
        w=workbook['widths'][str(switch['width'])]
        require(w['c26Href']=='/nova/index.html#/lab/sources?focus=workbook' and w['openedForm']
                and w['sheets']==['600000','600519'] and w['staleSheetRejected'] and w['selectedCode']=='600519'
                and not w['persisted'] and not w['canTrade'],'工作簿来源或旧表校验不符')
        f=flow['roles'][switch['role']]
        ident,detail=f['identity'],f['stockReceiptsMatched']
        require(f['width']==switch['width'] and f['marketToScan'] and f['scanToSixConditions']
                and f['sameStockIndependentScore'] and f['wrongSnapshotRejected'] and f['crossScopeCursorRejected']
                and f['sixConditionRawScore']==44.96 and f['score']==70 and f['rank']==3
                and all(ident[k]==v for k,v in flow['marketSample'].items()) and detail['reportedBarsVisible']
                and detail['snapshotId']==flow['snapshotId'] and detail['code']==ident['code']
                and detail['quoteRecordId']==ident['quoteRecordId']==flow['roles']['edit']['identity']['quoteRecordId']
                and [h['id'] for h in ident['hit']]==['2','6'],'市场至策略同股证据不符')
    backtest_file,backtest=receipt('backtest-access')
    saved=backtest['savedScore']
    require(saved['temporaryArchive'] and saved['samples']==78 and saved['excludedBars']==0 and saved['eligibleStocks']==2
            and backtest['widths']['1440']==backtest['widths']['390']
            and [backtest['sources'][k]['bars'] for k in ('002045','600519')]==[100,250],'评分临时归档及双宽范围不符')
    preview=backtest['widths']['1440']
    require(preview['serverCancelOrStartRequests']==0 and preview['C22']['cachedRun']==saved['runId']
            and preview['C22']['queryAborted'] and preview['C22']['samples']==saved['samples']
            and preview['FN103']['wrongReceiptDenied'] and all(preview[k]['queryAborted'] and
             preview[k]['retriedSymbol']=='600519' for k in ('FN103','FN105','FN108')),'回测停止等待或切股归属不符')
    bound_file,bound=receipt('boundaries-access')
    recover_file,recovered=receipt('recovery-access')
    aggregate_file,aggregate=receipt('aggregate-access')
    combined=aggregate['C03']
    require(combined['snapshotId']==pool['snapshotId'] and combined['evaluated']==pool['counts']['evaluated']
            and combined['matched']==215 and not combined['roles']['view']['privateEndpointsRead'],'七池批次、分母或角色不符')
    for role,width in [('view',390),('edit',1440)]:
        card=combined['roles'][role]
        require(card['width']==width and len(card['pools'])==7 and card['unique']==combined['matched']
                and card['pagesPerPool']==5 and card['networkFailureRetainedAndRetried']
                and all(combined['snapshotId'] in card['pools'][key] for key in ('quant','matches')),'七池翻页与断页恢复不符')
        checks=bound['widths'][str(width)]
        require(checks['file']=='themeMap.json' and checks['fullCount']>0 and all(checks[key] for key in
                ['downloadMatchesRead','cancelUnchanged','changedOnlyWhitespace','saveReadback','backupVerified',
                 'staleRejected','invalidRejected','exportMatches']),'临时主题映射版本、备份或下载不符')
    require(set(bound['pools'])=={'quant-picks','auction-resonance','intraday-strong'}
            and all(v['anonymousLocked'] and v['viewWriteDenied'] and v['invalidRejected']==7
                    and v['recoveredReads']==['view','edit'] and v['missingArchiveNotZero']
                    for v in bound['pools'].values()),'股票池异常恢复或读写权限不符')
    require(all(bound['source'][k] for k in ['anonymousDenied','viewDenied','ambiguousDenied','viewerEditorHidden'])
            and recovered['C34']=='settings/source' and recovered['partialExportRestored']
            and recovered['recovered']==recovered['disconnected']==['source?file=themeMap.json','source-all','opportunity-radar'],
            '受控源码、雷达断线或恢复证据不完整')
    require(recovered['viewerAndAnonymousDenied']==['auth/code','lock/revoke'] and recovered['invalidRolesRejected']==3
            and all(recovered[k] for k in ['devicesPreservedAfterInvalid','issuedAfterRefusal','revokedOnce',
                                           'repeatedRevokeDenied','editorStillValid','viewerInactive']),'设备授权失败后重试或幂等性不符')
    radar_access,radar_view=receipt('radar-access')
    rb=radar_view['boundary']
    history=rb['editorLifecycle']
    require(all(rb['anonymousDefault'+m]['locked'] and rb['viewerDefault'+m]['ok'] is False for m in ['GET','POST'])
            and rb['viewerMarketFrame']['ok'] and rb['editorMarketFrame']['ok']
            and all(rb['editor'+k]['http']==400 for k in ['InvalidAction','DuplicateSelector','UnknownView','WrongMethodScope'])
            and [history[k] for k in ['initialRevision','savedRevision','removedRevision']]==[0,1,2]
            and history['stale']['http']==409 and history['active']==history['watchEvents']==0,'雷达权限及修订冲突不符')
    require({r['role'] for r in radar_view['browser']}=={'view','edit'}
            and all(r['separateProducerReplay']['inputCount']==pool['counts']['observed'] and
                    r['separateProducerReplay']['qualifyingRows']==0 and r['originalRoute']['log'] for r in radar_view['browser']),
            '雷达原页面或留档隔离回放不符')
    preference_file,preferences=receipt('risk-preferences')
    require(preferences['viewerAndAnonymousDenied'] and preferences['badScopeRejected']==3 and preferences['crossEpochRejected']
            and set(preferences['widths'])=={'1440','390'} and all(
                row['revisions']==[start,start+1,start+2] and row['posts']==2 and row['persistedAfterLostReply']
                and row['otherAccountUnchanged'] and row['oldRevisionDenied'] and row['originalRulesUnchanged']
                and row['pushCalls']==0 and row['unknown']>0 and row['riskCleared'] is False
                for width,start in [('1440',0),('390',2)] for row in [preferences['widths'][width]]),
            '风控偏好回读、拒绝、账户隔离或原规则保护不符')
    brief_file,brief=receipt('brief-recovery')
    require(brief['anonymousAndViewerDenied'] and brief['viewerPrivateRequests']==brief['pushCalls']==0
            and brief['rejectedRequests']==[400,400,405] and set(brief['widths'])=={'1440','390'}
            and all(r['states']==dict.fromkeys(['positions','pool','pre','notice'],'empty')
                    and r['calls']==['GET','GET'] and r['privateNoStore'] and r['emptyConfirmedAfterRetry']
                    and r['deviceReceiptUnknown'] for r in brief['widths'].values()),'账户摘要断线后四项空状态不符')
    close_file,closed=receipt('close-recovery')
    require(closed['anonymousLocked'] and closed['day']=='2026-12-18' and (closed['sealed'],closed['broken'])==(50,17)
            and closed['sealRate']==50/67 and set(closed['roles'])=={'edit','view'}
            and all(r['listRecovered'] and r['receiptRetained'] and 0<r['detailRecoveredMs']<5000
                    and r['noStore'] and r['malformedRejected']==10 and r['wrongMethod']==405
                    and r['invalidDatesRejected']==3 and '74.6%' in r['rendered'] for r in closed['roles'].values()),
            '盘后同源回执或断线恢复不符')
    learn_file,learn=receipt('learn-recovery')
    require(learn['route']=='/api/learn-status' and len(learn['denied'])==4 and len(learn['rejected'])==7
            and learn['noRejectedMutation'] and learn['liveMatured']==learn['pushCalls']==0
            and [x['closeGain'] for x in learn['outcomes']]==[2.13,0.71]
            and {(x['role'],x['width']) for x in learn['browser']}=={(r,w) for r in ('edit','view') for w in (1440,390)}
            and all(x['autoReplay']==0 and x['recoveredByGet'] and x['explicitRetryUnchanged'] if x['role']=='edit'
                    else x['posts']==0 and not x['privateActionAvailable'] for x in learn['browser']),
            '学习状态重读、拒绝边界或历史回放不符')
    disk_receipt_file,saved_cache=receipt('cache-recovery')
    check=saved_cache['widths']['1440']
    require(saved_cache['viewerAndAnonymousDenied'] and check==saved_cache['widths']['390']
            and [x['code'] for x in check['skipped']]==['600001'] and len(check['read'])==2
            and [(x['code'],x['bars']) for x in check['saved']]==[('002045',100),('600519',250)]
            and all(row['provider']=='tx' and row['priceBasis']=='qfq' and row['to']=='2026-12-18'
                    and 0<row['observedAt']<=row['cachedAt'] and len(row['hash'])==64 and row['code']==item['symbol']
                    and all(row[k]==item[k] for k in ('bars','from','to','observedAt','priceBasis','provider'))
                    for row,item in zip(check['saved'],check['read'])),'K线持久化或回读证据不匹配')
    scope_file,scoped=receipt('stockrisk-scope')
    observed=scoped['browser']
    require(scoped['coldUnknown'] and scoped['pushCalls']==0 and scoped['archivedQuote']['code']=='600418'
            and scoped['archivedQuote']['quoteFreshness']=='stale' and scoped['noCrossDayJoin']
            and [(r['width'],r['role']) for r in observed]==[(1440,'edit'),(390,'edit'),(390,'view')]
            and all(r['scopeRequests']==(['600276','600418'] if r['role']=='edit' else [])
                    and r['code']=='600418' and r['canRecommend'] is False and r['matches']==observed[0]['matches']
                    and len(r['matches'])==4 and all(m['association']=='direct-security'
                    and m['publishedAt']<=m['knownAt']<=r['coverage'] and len(m['eventHash'])==64
                    for m in r['matches']) for r in observed),'个股快讯或账户风险口径与原回执不符')
    agent_file,agent=receipt('agent-scope')
    require(agent['denied']==['anonymous','viewer'] and agent['emptyUnconfigured'] and agent['pushCalls']==0
            and agent['state']['status']=='needs-data' and len(agent['factors'])==4 and len(agent['browser'])==8
            and {(r['width'],r['role'],r['route']) for r in agent['browser']}==
                {(w,r,k) for w in (1440,390) for r in ('edit','view') for k in ('strategies','learning')}
            and all(r['recovered'] and r['invalidJournalRejected'] and len(r['digest'])==64
                    if r['role']=='edit' else not r['requests'] for r in agent['browser']),'研究代理状态与恢复不符')
    short_file,short=receipt('short-scope')
    require(short['day']=='2026-12-18' and short['shClose']==3619.74 and short['deniedUnchanged']
            and short['rejected']==[400,400,400,400,422,409] and short['excludedReadsAndWrites']==4
            and all(row['start']==start and row['end']==start+2 and row['pushCalls']==0 and row['marketUnchanged']
                    and row['annotationsAdded']==row['automaticBriefsAdded']==2 and row['modalBlocked'] and row['reloaded']
                    and row['mutationCalls']==['review:note','GET','review:note']
                    for key,start in [('1440',14),('390',16)] for row in [short['widths'][key]]),'短线批注异常恢复不符')
    factor_file,factors=receipt('factors-scope')
    require(factors['anonymousAndViewerDenied'] and factors['invalidRequestsRejected']==4
            and [x['code'] for x in factors['sources']]==['002045','600519'] and set(factors['widths'])=={'1440','390'}
            and all(x['previousReceiptRejected'] and x['noAutoRetry'] and x['restored'] and x['posts']==3
                    and x['unknownFactors']==8 and not x['verifiedLive'] for x in factors['widths'].values()),
            '因子重读范围或证据不足状态不符')
    log_file,history_log=receipt('log-scope')
    require(history_log['viewerAndAnonymousDenied'] and history_log['rejectedSelectors']==4 and
            history_log['originalCount']>0 and history_log['sentToday']==0 and not history_log['planNotice']
            and set(history_log['widths'])=={'1440','390'} and all(
              row['visible']==row['shown']>0 and row['occurrences']>=history_log['originalOccurrences']>=history_log['originalCount']
              and row['recovered'] and row['sentOnly']==0 and row['fields']['result']=='missing'
              and all(row['fields'][k]=='ok' for k in ('log[]','count','shown','sentToday'))
              for row in history_log['widths'].values()),'投递流水分组及回读证据不符')
    require(fields['FD013']=={'C11':'missing'} and fields['FD017']=={'C11':'missing'},'通知字段原基线有变化')
    fields['FD013']={'C11':'ok'}
    declaration_file,declared=receipt('declared-scope')
    placements_book={'C07','C08','C09'}
    require(declared['anonymousAndViewerDenied'] and declared['pushCalls']==0 and declared['code']=='600519'
            and declared['source']=='tencent' and declared['day']=='2026-12-18' and declared['declaredShares']==100
            and any(row['code']==declared['code'] and row['cost']==declared['cost'] and row['quoteAt']==declared['quoteAt']
                    for row in book['inputs']) and set(declared['widths'])=={'1440','390'},
            '申报价格未对齐原收盘时点，或身份范围不符')
    for view in declared['widths'].values():
        require(view['valuation']=='incomplete' and view['muted'] and view['positionLocked']
                and view['checkedPages']==['settings/preferences','assets/holdings','assets/risk']
                and {c['id'] for c in view['cards']}==placements_book and len(view['cards'])==3,'申报三页接线不符')
        for card in view['cards']:
            checks=dict(card['fields'])
            require(checks['items[]']==checks['valuationStatus']=='ok' and card['reason']=='已读取'
                    and all(checks['summary.'+m]=='ok-null' for m in ('market','profit','positionPct'))
                    and any('600519' in line and '未经券商确认' in line for line in card['facts']),
                    '申报记录或缺价估值不符')
    require(fields['FD101']==dict.fromkeys(placements_book,'missing'),'申报字段基线变动')
    fields['FD101']=dict.fromkeys(sorted(placements_book),'ok')
    restore_file,recovered_devices=receipt('restored-devices')
    require(all(recovered_devices[k] for k in ['encrypted','verified','emptyTarget','overwriteRefused','editorLogin'])
            and recovered_devices['identical']==['config.json','access.json','pushgov.json','pushlog.json']
            and recovered_devices['restoredRoles']==['edit','view'] and recovered_devices['sameDevices']==2
            and recovered_devices['expiredShortSessions']==1 and recovered_devices['privateReadsDenied']==3
            and recovered_devices['idleHours']==36 and recovered_devices['restoredRevision']==recovered_devices['originalRevision']+1
            and recovered_devices['sourceLogEntries']==history_log['originalCount']
            and recovered_devices['sourceOccurrences']==history_log['originalOccurrences']
            and recovered_devices['sent']==recovered_devices['restorationPushCalls']==0,
            '空目录恢复、登录、设备或权限不符')
    rotation=recovered_devices['automaticRotation']
    require([(tick['retained'],tick['removed']) for tick in rotation]==[(1,0),(2,0),(2,1)]
            and rotation[0]['createdAt']<rotation[1]['createdAt']<rotation[2]['createdAt']
            and all(tick['encrypted'] and tick['verified'] and tick['files']==4 for tick in rotation),
            '加密定时轮换或保留份数不符')
    notification_file,notification=receipt('notification-restore')
    keys=notification['keys']
    require(all(notification[k] is True for k in ('encrypted','verified','emptyTarget','archiveHeadMatched','overwriteRefused'))
            and notification['identical']==recovered_devices['identical']
            and notification['sourceCount']==keys['keyCount']==notification['originalEvents']==4
            and notification['originalFiles']==1 and [(r['retained'],r['removed']) for r in notification['automaticRotation']
                if r['encrypted'] and r['verified'] and r['files']==5]==[(1,0),(2,0),(2,1)]
            and keys['source']==keys['restored']==keys['afterRetry'] and re.fullmatch('[0-9a-f]{64}',keys['source'])
            and keys['headUnchanged'] and keys['added']==notification['recoveryCalls']==notification['indexEntries']==0
            and notification['views']==[dict(width=w,matched=4,sent=0) for w in [390,1440]]
            and notification['externalDelivery'] is notification['physicalDevice'] is False,
            '通知原件、空目录恢复、重启读回或重复采集键不一致')
    hist_file,hist=receipt('history-restore')
    require(set(hist['emptyRestore'])=={'stats.json','learn_history.json','learnall.json','ztpre.json','ztPool_snapshot.json'}
            and hist['historyOnly'] and hist['strategy']=='histzt' and hist['code']=='002077'
            and hist['page']=='lab/learning' and hist['originalRows']==10
            and hist['counts']['total']==hist['counts']['backtest']==len(hist['decisions'])==5
            and hist['counts']['live']==hist['counts']['matured']==hist['notifications']==0
            and len({row['signalDate'] for row in hist['decisions']})==5
            and all(r['signalDate']<r['date'] and r['prob']==r['reproducedScore'] for r in hist['decisions'])
            and hist['initialSeed']=={'added':45,'total':50} and hist['unchanged']
            and hist['repeated']=={'added':0,'total':50},'历史判断恢复或重复补录结果不符')
    research_capacity_file,capacity=receipt('research-capacity')
    book_file,imported=receipt('workbook-import')
    for visits in [capacity['browser'],imported['pages']]:
        require(len(visits)==4 and {(r['width'],r['role']) for r in visits}=={(w,k) for w in (390,1440) for k in ('view','edit')}
                and all(not r['requests'] for r in visits if r['role']=='view'),'容量或表格身份隔离异常')
    require(capacity['denied']==['anonymous','viewer'] and capacity['wrongMethod']==405 and capacity['pushCalls']==0
            and len(capacity['source'])==2 and all(row['provider']=='tx' and row['bars']>0 for row in capacity['source'])
            and all(r['connectionLossMarked'] and r['recovered'] and r['diskUnavailable']['diskError']
                    and r['diskUnavailable']['diskKlineCountAtMost100'] is None
                    and r['full']['diskKlineCountAtMost100']==r['full']['memoryKlineCount']==2
                    for r in capacity['browser'] if r['role']=='edit'),'容量可见性或真实档案回读不符')
    bounds=imported['boundaries']
    require(bounds['anonymous']==bounds['viewer']=='locked' and bounds['wrongMethod']==405
            and bounds['wrongQuery']==bounds['badJson']==400 and bounds['oversize']==413
            and all(bounds[k]==422 for k in ('wrongFormat','extraKey','unknownSheet','emptySheet'))
            and all(r['sheets']==['600000','600519'] and r['lostReplyCleared'] and r['manualRetry']
                    and r['opened']=='600519' and not r['persisted'] and not r['canTrade']
                    for r in imported['pages'] if r['role']=='edit'),'工作表边界或丢包恢复不符')
    score_file,score_run=receipt('score-run')
    coverage=score_run['archive']
    require(score_run['runId']==score_run['restored'] and score_run['viewerDenied'] and score_run['viewerRead']
            and score_run['posts']==[[1440,'edit'],[390,'edit']] and score_run['desktopWaitStopped']
            and score_run['mobileReused'] and not score_run['historicalUniverseVerified']
            and not score_run['executionSimulated'] and score_run['pushCalls']==0 and score_run['detailsChecked']==30
            and coverage['day']=='2026-12-18' and coverage['roster']==5582 and coverage['observed']==5577
            and coverage['verifiedHistories']==5538==score_run['eligible']+coverage['insufficient']
            and len(score_run['details'])==30 and all(x['date']<x['nextDate'] and x['source']=='ths'
                    and x['hit']==(x['nextPct']>=5) for x in score_run['details'])
            and score_run['samples']==sum(b['样本数'] for b in score_run['bands'].values())>0
            and score_run['samples']+score_run['unknown']==39*score_run['eligible'],'回测批次、样本、任务身份或恢复结果不符')
    calendar_file,calendar_run=receipt('calendar-boundaries')
    limited,bundled=calendar_run['runs']
    sessions=limited['sessions']
    require([r['trading'] for r in sessions]==[False,True,True,False,True,True,False,False,False]
            and sessions[-1]['closeDay']=='2026-12-18' and not sessions[-1]['openDay']
            and len(set(limited['retainedDates']))==5 and limited['uncoveredVoided']==0
            and [r['openDay'] for r in bundled['sessions']]==[False,True] and calendar_run['pushCalls']==0,
            '日历边界或未覆盖历史信号保留失败')
    latest_file,latest_run=receipt('adaptive-report')
    directory_read_file,directory_read=receipt('sector-reading')
    for checked in [latest_run,directory_read]:
        require(checked['denied']==['anonymous','viewer'] and len(checked['pages'])==4
                and {(r['role'],r['width']) for r in checked['pages']}=={(k,w) for k in ('edit','view') for w in (1440,390)}
                and all(not r['requests'] if r['role']=='view' else set(r['requests'])=={'GET'} and r['lostReplyCleared']
                        for r in checked['pages']),'研究读取身份或断线恢复异常')
    require(latest_run['archiveUnchanged'] and latest_run['symbol']=='600519' and latest_run['provider']=='tencent'
            and latest_run['bars']==120 and latest_run['notifications']==0 and latest_run['unexpectedQuery']==400
            and all(p['recovered'] and p['invalidManifest']==422 and not p['starts'] and p['unknownIndices']==4
                    and not p['eligible'] and p['labelSamples']==0 for p in latest_run['pages'] if p['role']=='edit'),
            '自适应归档读取、无样本或身份边界异常')
    require(directory_read['pushCalls']==0 and directory_read['wrongMethod']==405 and len(directory_read['badQuery400'])==7
            and all(p['directory']=='not-observed' and p['unreadable']==422 and p['retryRestored'] and p['separate']
                    and not p['archiveCreated'] and p['closeMembers']==67 for p in directory_read['pages'] if p['role']=='edit'),
            '收盘摘录不得替代板块目录')
    capture_file,capture_run=receipt('capture-archive')
    require(capture_run['denied']==['anonymous','viewer'] and capture_run['wrongMethod']==405
            and capture_run['rejected']==6 and capture_run['onlineAttempt']['status']=='unavailable'
            and capture_run['pushCalls']==0 and [(p['width'],p['symbol'],p['lostReply']) for p in capture_run['pages']]
                ==[(1440,'600519',False),(390,'600000',True)]
            and all(p['changedSymbolCleared'] and p['unadjusted'] and not p['verifiedLive'] and p['checked']==120
                and p['workspace']=='saved' and p['explicitOfflineReadOnly'] and p['viewerRequests']==0
                and p['requests'].count('POST')==1 and len(p['rawHash'])==len(p['observationHash'])==64
                for p in capture_run['pages']),'逐股原始采集权限、归档或恢复不符')
    short_close_file,short_run=receipt('shortline-close')
    r65=short_run['response']
    e65=r65['evidence']
    require(short_run['archiveUnchanged'] and short_run['viewerRequests']==short_run['pushCalls']==0
            and short_run['denied']==['anonymous','viewer'] and short_run['wrongBatch']==409
            and short_run['duplicateDay']==400 and {(p['width'],p['route']) for p in short_run['pages']}
                =={(w,k) for w in (390,1440) for k in ('all','shortline')}
            and all(p['cleared'] and p['recovered'] and p['generatedAt']>=r65['knownAt'] for p in short_run['pages']),
            '短线收盘双页或权限异常')
    require(r65['scope']=='shortline-close-review' and r65['historicalOnly'] and r65['snapshotDay']=='20261218'
            and r65['generatedAt']>=r65['knownAt']==max(e65['priorAt'],e65['todayAt'],e65['indexAt'])
            and not any(r65[k] for k in ('canTrade','canNotify','decisionUsable','liveCertified','completeForScope','snapshotRetained'))
            and 'candidates' not in r65 and e65['priorDay']=='2026-12-17' and e65['prior']==47 and e65['today']==50
            and len(set(e65['repeated']))==10 and r65['strongPositiveRate']==10/47 and r65['cycle']['stage']=='修复期'
            and len(e65['window'])==20 and r65['timing']['pass'] and r65['timing']['last']==e65['window'][-1]['shanghaiClose']==3619.74
            and r65['timing']['ma20']==round(sum(x['shanghaiClose'] for x in e65['window'])/20,2)==3610.03,
            '短线收盘复核口径变化')
    short_ids=['FD117','FD118','FD119','FD123']
    for field in short_ids:
        require(fields[field]=={'C03':'ok-null' if field=='FD123' else 'missing'},'短线字段原基线有变')
        fields[field]={'C03':'ok'}
    parameter_file,run67=receipt('parameters')
    left,right=run67['pages']
    require(run67['originalAfterRestartAndConfigChange'] and run67['pushCalls']==0
            and run67['source']=='tencent' and run67['version']=='1.0.0'
            and run67['packHash']=='dd2d2e2c924b6cff99cd16bb3670bb59faa01097b4909a7cbfaf106afe8c4ff9'
            and run67['inputHash']=='7dd2b4bf1ce87532a518e5ff5cbd13642fe60dfde1db455b5772dcf511c8042b'
            and left['runId']!=right['runId'] and left['items']==right['items'] and {left['width'],right['width']}=={1440,390}
            and [x['symbol'] for x in left['items']]==['600000','600519']
            and all(len(x['strategyHash'])==len(x['patternHash'])==64 and not x['passed'] and x['score']==0 for x in left['items'])
            and all(p['parameterHash']=='d900f232e0f14e8c8d34dbf531cacec86d0894b174fa9548dad48c2e44a2c14f'
                and p['strategies']==5 and p['rules']==14 and p['stored'] and p['bothPages']
                and p['denied']==['anonymous','viewer'] for p in run67['pages']),'策略参数封存或同输入复现异常')
    kernel_file,k67=receipt('kernels')
    count67=k67['counts']
    require(k67['histories']==sum(k67['providers'].values())==5538 and k67['observations']==552005
            and count67['roster']==count67['observed']+count67['unobserved']==5582
            and count67['observed']==count67['evaluated']+count67['excludedByPolicy']+count67['invalidHistory']==5577
            and len(k67['ruleCoverage'])==6 and all(x['hits']+x['misses']+x['unknown']==count67['evaluated'] for x in k67['ruleCoverage']),
            '历史指标与扫描分母不符')
    comparison_file,comparison=receipt('comparison-coverage')
    require(comparison['provider']=='sina' and comparison['priceBasis']=='unadjusted'
            and comparison['code']=='600884' and comparison['dates']==120 and comparison['unknown']==54
            and not comparison['common'] and not comparison['rankingAllowed'] and comparison['viewerDenied']
            and not comparison['notifications'] and comparison['observedAt']==1797854507253
            and [v['width'] for v in comparison['views']]==[1440,390]
            and len({v['fingerprint'] for v in comparison['views']})==1
            and all(v['rows']==54 and v['exportMatches'] and v['cleared'] for v in comparison['views']),
            '同条件比较的原始数据、策略覆盖或双宽导出不符')
    research_file,research69=receipt('research-retry')
    require(set(research69)=={'RT051','RT058','RT064'}
            and research69['RT051']['fingerprint']==research69['RT064']['fingerprint']
            and all(x['evaluated']==0 and x['unknown']==240 for x in research69['RT051']['coverage'].values())
            and set(research69['RT051']['coverage'])=={'fourteen','bazi','gpt','python'}
            and all(r['anonymousLocked'] and r['viewer']==403 and r['method']==405 and r['malformed']==400
                    and r['invalid']==(400 if key=='RT051' else 422) and r['connectionReset'] and r['retry']==200
                    and r['jobVerified']==(key!='RT051') and r['exportMatches'] and r['clearedAfterEdit']
                    and r['private'] and r['accountsUnchanged'] and r['noPush']
                    and r['canTrade'] is False and r['verifiedLive'] is False for key,r in research69.items()),
            '历史研究路由身份、状态恢复或页面证据不符')
    home_file,concurrent=receipt('home-archive')
    archives,home,decisions=(concurrent[k] for k in ('archive','home','decision'))
    attempts=archives['attempts']
    busy=[r for r in attempts if r[2]=='WORKSPACE_BUSY']
    require(busy and sum(r[2] is True for r in attempts)==3
            and all(any(t[:2]==r[:2] and t[2] is True for t in attempts[attempts.index(r)+1:]) for r in busy)
            and {(r['symbol'],r['lastClose']) for r in archives['samples']}=={('600519',1516.44),('002077',14.63)}
            and all(r['bars']==120 and r['day']=='2026-12-18' and len(r['runId'])==len(r['observation'])==64
                    for r in archives['samples']) and home['pushCalls']==archives['pushCalls']==0
            and {r['width'] for r in home['widths']}=={1366,390}
            and all(r['requests']==4 and r['expiredWorkerSkipped'] and r['positions']==['unavailable','empty']
                    and r['recoveredOrder']==['risk','workflow','candidates']
                    and len(r['responseMs'])==2 and all(3900<=t<5000 for t in r['responseMs']) for r in home['widths'])
            and decisions['fixtureOnly'] and decisions['ledgerUnchanged'] and decisions['passed']
            and {r['width'] for r in decisions['views']}=={1366,390}
            and all(0<r['firstPlanMs']<5000 for r in decisions['views'])
            and len(decisions['conditionalOrders'])==2 and all(r['status']=='cancelled' and r['originalAccountLedgerUnchanged']
                    for r in decisions['conditionalOrders']),'归档重试、首页预算与撤单回读不符')
    timing_file,timing=receipt('transport-clocks')
    identity_file,identity=receipt('index-identity')
    require(timing['live'] is identity['live'] is False and [v['width'] for v in timing['widths']]==[1440,390]
            and len({v['measurement']['observationId'] for v in timing['widths']})==1,'采集观察进程不一致')
    for v in timing['widths']:
        m=v['measurement']
        window=m['recent']
        require(m['provider']=='tencent' and m['businessSuccessObserved'] is False
                and m['transports']['curl']['completedTasks']==m['starts']['count']==1
                and m['starts']['complete'] and 0<m['starts']['durationMs']<=60000
                and window['count']==window['completed']==window['transferSamples']==1
                and 0<=window['queueP95Ms'] and 0<window['transferP95Ms']<=window['transportP95Ms']
                and all(v['checked'][label]==str(window[k])+' 毫秒' for label,k in (
                    ('提交至发起 P95','queueP95Ms'),('发起至传输回调 P95','transferP95Ms'),('发起至结束 P95','transportP95Ms'))),
                '腾讯请求排队、传输、任务时钟与原检测页不一致')
    controls=identity['localNegativeControls']
    require([(x['role'],x['case']) for x in controls]==[('edit','duplicate'),('view','wrong-exchange')]
            and all(x['retained']==identity[x['role']]['lines'][1:] for x in controls),'指数冲突未按单股隔离')
    for role in ('edit','view'):
        index_read=identity[role]
        quotes=index_read['response']
        require(quotes['ok'] and not quotes['missing'] and not quotes['rejected']
                and [r['code'] for r in quotes['items'].values()]==['sh000001','sz399001','sz399006','sh000688']
                and len(index_read['lines'])==4 and quotes['source']=='tencent-qt','四指数身份缺失')
        for key,row in quotes['items'].items():
            original=timing['index']['items'][key]
            require(row['tradeDate']=='2026-12-18' and row['quoteStatus']=='stale' and row['verifiedLive'] is False
                    and row['quoteAt']==original['quoteAt']<row['receivedAt'] and row['price']==original['price']
                    and any(row['name'] in line and format(row['price'],',.2f') in line and '仅作历史参考' in line
                            for line in index_read['lines']),'原始指数时点或页面价格不符')
    research_receipt_file,research_receipts=receipt('research-receipts')
    cancel=research_receipts['cancel']
    publications=research_receipts['publications']
    require(not cancel['live'] and not publications['live']
            and cancel['workers']==['adaptive-research-job.js','research-worker.js']
            and [(r['width'],r['job']) for r in cancel['rows']]==[(390,'adaptive-market'),(1440,'complete-run')]
            and all(r['replayRejected'] and r['run']['state']=='running' and r['run']['finishedAt'] is None
                    and r['final']['id']==r['run']['id'] and r['final']['state']=='cancelled'
                    and r['run']['startedAt']==r['final']['startedAt']<=r['final']['finishedAt']
                    and '已取消' in r['display'] and r['run']['id'][:8] in r['display']
                    and len(r['inputHash'])==64 for r in cancel['rows'])
            and len(set(publications['receipts']))==len(publications['receipts'])==16
            and all(re.fullmatch('[0-9a-f]{64}',v) for v in publications['receipts'])
            and publications['pages']==[dict(width=w,publications=16,fields=480,cutoffCounts=[0,2]) for w in (390,1440)],
            '研究回执范围、截点或原任务取消读回不符')
    receiver_recovery_file,recovery80=receipt('radar-receiver-recovery')
    r80,c80=recovery80['receiver'],recovery80['current']
    defaults=dict(popup=False,sound=False,desktop=False,minimumPriority=3)
    require(r80['day']=='2026-12-18' and not r80['live'] and r80['pushCalls']==0
            and [(r['role'],r['width'],r['revisions']) for r in r80['rows']]==[('edit',1440,[0,1,2]),('view',390,[2,3,4])]
            and all(r['archiveStatus']=='not-yet-observed' and r['disconnectedDraftKept'] and r['malformedAckRejected']
                    and r['staleStatus']==409 and r['lateArchiveIgnored'] and r['peerUnchanged'] and r['restored']==defaults
                    for r in r80['rows'])
            and c80['reload']=='2' and c80['movedWhileSaving'] and c80['staleSuccessHidden']
            and c80['restored']==dict(status='available',revision=2,preferences=defaults,focus=[]),
            '雷达接收版本冲突、跨日迟到或角色隔离不符')
    audit_pages_file,a81=receipt('paper-audit-pages')
    require(a81['widths']==[1440,390] and a81['pages']==[100,2] and a81['driftBlocked']==[101,102]
            and a81['brokenBoundaryBlocked'] and a81['last']['sequence']==102
            and a81['last']['request']['orderId']=='ui07-102' and a81['last']['reasonCodes']
            and len(set(a81['unchangedAccounts']))==2 and a81['viewerStatus']==403
            and a81['poolAudit']==a81['pushCalls']==0 and not a81['brokerConnected'],
            '模拟盘审计跨页、版本变动或双账隔离证据不符')
    mapping_file,roundtrip=receipt('crosswalk')
    require(roundtrip['original']==roundtrip['matchedRows']==1229 and roundtrip['signed']==453
            and (roundtrip['references'],roundtrip['relations'],roundtrip['targets'])==(131,211,167)
            and (roundtrip['routes'],roundtrip['fields'])==(68,297)
            and set(roundtrip['counts'])==set(STATES) and sum(roundtrip['counts'].values())==1229
            and roundtrip['candidateEvidence']==roundtrip['counts'][STATES[0]]-453,
            '导出包回读与原任务、签收或归并依据不符')
    stock_file,stock92=receipt('stock-navigation')
    control92=stock92['adverse']
    require(stock92['historicalOnly'] and stock92['day']==conditions['day']
            and stock92['snapshot']==edit['snapshot']==control92['snapshot']
            and not stock92['pushCalls'] and not control92['pushCalls']
            and all(control92[k] for k in ['controlOnly','blocked','reread','cleared'])
            and [r['code'] for r in stock92['rows']]==control92['codes']==['688049','002017']
            and [(r['role'],r['width'],r['price']) for r in stock92['rows']]==[('view',390,48.39),('edit',1440,18.46)]
            and len({r['quoteRecordId'] for r in stock92['rows']})==2
            and all(r['rawOHLC'] and r['source']=='ths' and r['returned'] and r['repeatReads']==0
                    and r['candles']==dict(day=60,week=14,month=4,year=1)
                    and re.fullmatch('[a-f0-9]{64}',r['quoteRecordId']) for r in stock92['rows']),
            '市场到候选、个股、原档与图表读数或错配隔离证据缺失')
    worker_file,worker93=receipt('close-workers')
    no_sectors,paired93,page93,retry93=[worker93[k] for k in ['withoutSectors','withSectors','page','retry']]
    require(page93['day']==conditions['day'] and page93['snapshot']==paired93['snapshot']==retry93['snapshot']==edit['snapshot']
            and page93['counts']==paired93['counts']==pool['counts'] and page93['members']==paired93['sectorInput']==67
            and page93['oneCancelled'] and page93['viewerDenied'] and page93['readback']==25 and not page93['pushCalls']
            and paired93['historicalOnly'] and paired93['counts']['matched']==no_sectors['counts']['matched']+1
            and no_sectors['snapshot']!=paired93['snapshot'] and [x['code'] for x in paired93['sectorOnly']]==['600868']
            and paired93['refreshCalls']==paired93['subscribers']==32 and paired93['scanStarts']==paired93['readStarts']==1
            and paired93['aborted']==paired93['completed']==16 and paired93['reviewed']==50
            and paired93['stats']['active']==retry93['active']==0 and paired93['boardLookupsPerFlight']==2
            and all(paired93[k] for k in ['allCancelledUnpublished','changedSessionRejected','forcedTimeoutIsolated','shutdownReleased'])
            and retry93['admissions']==2 and retry93['warnings']==['CLOSE_TIMEOUT'] and retry93['retryDelayMs']>=990
            and retry93['unchangedCounts'] and retry93['additionalRefreshes']==100,
            '收盘扫描取消、超时、重试、合并或候选一致性不符')
    window_file,window94=receipt('candidate-window')
    after94=window94['page']
    require(window94['previous']==worker_file and window94['task']=='SYS02'
            and after94['snapshot']==after94['readback']==window94['retiredSnapshot']==paired93['snapshot']
            and after94['marketFrozen'] and after94['day']==window94['date']==page93['day']
            and after94['first']=='688049' and window94['universeSize']==5582 and window94['observed']==5577
            and window94['admitted']==window94['networkCalls']==after94['pushCalls']==0
            and window94['probes']==1 and window94['unchanged'] and window94['prior']=='CANDIDATE_SNAPSHOT_DAY'
            and len(window94['closed'])==len(window94['boundaries'])==6
            and window94['results']==['CANDIDATE_SCAN_INPUT_CHANGED','CANDIDATE_WINDOW_CLOSED'],
            '候选池跨日期、跨时段、休市或撤销批次校验失败')
    journal_file,journal95=receipt('diagnostic-journal')
    screen95=journal95['page']
    recovered95=journal95['restarted']
    require(screen95['task']=='SYS15' and screen95['where']==screen95['view']=='settings/diagnostics'
            and screen95['route']=='/api/client-error' and screen95['before']['saved']==screen95['pushCalls']==0
            and screen95['failed']['fault']=='append' and screen95['after']['fault'] is None
            and screen95['after']['saved']==screen95['lines']==2 and screen95['after']['failed']==1
            and screen95['credentialsRetained'] is False and journal95['consoleSamples']==4
            and journal95['writes']>sum(f['rows'] for f in journal95['files'])
            and journal95['rotated']==len(journal95['files'])==recovered95['expired']==2
            and all(0<f['bytes']<=1048576 and f['audit']=='no-pattern-found' for f in journal95['files'])
            and journal95['sharedTargetUnchanged'] and recovered95['failed']==2 and recovered95['fault'] is None
            and recovered95['maxDays']==30 and recovered95['saved']==1,'运行页日志留存与故障恢复证据不足')
    comparison96_file,comparison96=receipt('pool-comparisons')
    prior96_file,prior96=receipt('paired-fourteen')
    late96=comparison96['late']
    require(comparison96['snapshot']==prior96['snapshot'] and comparison96['version']==prior96['version']
            and comparison96['rows']==prior96['scored']==510 and comparison96['pushCalls']==0
            and comparison96['viewerDenied'] and comparison96['detailMatched']
            and {(p['role'],p['width']) for p in comparison96['paths'] if p['aggregate'] and p['directory']}=={('edit',1440),('view',390)}
            and comparison96['counts']=={**{'verdict-'+k:n for k,n in prior96['verdicts'].items()},
                **{'gate-'+k:n for k,n in prior96['states'][10].items()},
                **{k:sum(s.get(k,0) for s in prior96['states']) for k in ('hit','miss','unknown')}}
            and late96['code']=='002931' and late96['turnoverCheck']['code']==late96['code']
            and comparison96['evaluatedAt']>=late96['availableAt']==late96['turnoverCheck']['receivedAt']>
                max(late96['receivedAt'],late96['historyReceivedAt'])
            and all(len(r['rules'])==14 and all(bool(x['branches'])==(x['state']!='unknown') and x['invalidation']
                    and (x['state']=='unknown' or x['at']==r['availableAt']) for x in r['rules'])
                    for r in [late96,*comparison96['samples'].values()]),'十四条件逐项比较、排除和晚到凭证不符')
    reasons_file,reason97=receipt('scan-reasons')
    roles97=reason97['roles']
    require(reason97['snapshot']==comparison96['snapshot'] and reason97['day']==comparison96['day']
            and reason97['live'] is False and reason97['pushCalls']==0 and reason97['counts']==paired93['counts']
            and [(r['role'],r['width']) for r in roles97]==[('edit',1440),('view',390)]
            and roles97[0]['receipts']==roles97[1]['receipts'] and all(r['receipts']['matches']==r['receipts']['quant']
                and r['verdicts']['matches']==r['verdicts']['quant']==dict(hit=227,miss=1027,unknown=36)
                and r['verdicts']['scores']==dict(hit=69,miss=2909,unknown=82) and r['shared']==61 for r in roles97)
            and reason97['risk']['adjustment']<0 and reason97['risk']['risk']
            and reason97['sample']['ruleEvidence']['quoteRecordId']==reason97['sample']['quoteRecordId']
            and any(r['state']=='unknown' and r['reason'] for r in reason97['sample']['ruleEvidence']['reasons'])
            and [(r['role'],r['kind'],r['retained'],r['restored']) for r in reason97['recovery']]==
                [('edit','matches',50,100),('view','quant',50,100)],'六条件、风险调整、跨池凭证或中断续读不符')
    publication_file,publication=receipt('match-publication')
    sample=reason97['sample']
    rules=sample['ruleEvidence']
    require(reason97['day']==pool['day']==sample['tradeDate']
            and rules['snapshotId']==reason97['snapshot']==pool['snapshotId']
            and reason97['counts']==pool['counts'] and rules['code']==sample['code']=='688049'
            and sample['historicalOnly'] and not sample['decisionUsable']
            and [(str(r['id']),r['reason']) for r in rules['reasons'] if r['state']=='hit']
                ==[(h['id'],h['text']) for h in sample['hit']]
            and [r['id'] for r in rules['reasons'] if r['state']=='unknown']==sample['unknown']
            and sample['rawScore']==sample['score']==20*len(sample['hit'])+sample['pct']+rules['adjustment']
            and all(r['crossPoolIdentity'] and r['mismatchedCursorRejected']
                    and all(sample[k]==r['sample'][k] for k in ('code','price','quoteSource','quoteAt',
                            'receivedAt','quoteRecordId','hit','unknown')) for r in pool['roles'].values()),
            'FLOW03 真实收盘判断与入池原件不同批或口径不一致')
    require(publication['realMarket'] is False and publication['scope']=='engineering-fixture'
            and [(r['role'],r['width'],r['route'],r['matched']) for r in publication['views']]==[
                (role,width,route,True) for role,width in [('edit',1440),('view',390)] for route in ('quant','matches')],
            'FLOW03 重启归档对照不可替代真实盘中冻结凭据')
    trend_file,trend98=receipt('trend-scan')
    tr=trend98['record']
    pub=tr['basis']['publication']
    require(trend98['viewerWriteDenied'] and trend98['notifications']==0 and tr['prog']['ok']
            and tr['basis']['day']=='2026-12-18' and pub['scanned']==5577==pub['screened']+pub['excluded']+pub['unjudged']
            and pub['unjudged']==pub['skipped']['trNoKline']==7 and pub['screened']==tr['prog']['total']==1763
            and pub['n']==519753 and len(pub['model'])==64 and len(set(pub['codes']))==30
            and pub['codes']==[r['code'] for r in tr['items']]
            and all(r['trendScannedAt']==pub['scannedAt'] and r['researchEvidence']['tradeDate']==tr['basis']['day']
                    and r['researchEvidence']['source']=='ths' and r['why'] and r['capYi']>=50
                    and r['amp20']>=0 and r['dd60']>=0 for r in tr['items'])
            and [(p['role'],p['width'],p['cards']) for p in trend98['paths'] if p['directory'] and p['aggregate']]
                ==[('view',390,30),('edit',1440,30)],'原趋势榜、模型批次、排除或页面回读不符')
    shapes_file,shapes99=receipt('shape-pools')
    require(shapes99['viewerWriteDenied'] and shapes99['notifications']==0 and shapes99['ingest']['ok']
            and shapes99['ingest']['total']==382604 and shapes99['ingest']['codes']==5566
            and shapes99['heartbeat']['count']>0 and 0<=shapes99['heartbeat']['maxMs']<5000,'形态学习或服务响应不符')
    for slot,size,ranked,missing in [('ztpre',20,5244,11),('steady',12,17,7)]:
        pool99=shapes99['results'][slot]
        record99=pool99['basis']['publication']
        require(pool99['basis']['day']=='2026-12-18' and record99['scanned']==5577
                and (record99['screened'],record99['unjudged'],record99['excluded'])==(ranked,missing,5577-ranked-missing)
                and record99['codes']==[r['code'] for r in pool99['items']] and len(set(record99['codes']))==size
                and all(r['trendScannedAt']==record99['scannedAt'] and r['researchEvidence']['source']=='ths'
                        and r['researchEvidence']['tradeDate']==pool99['basis']['day'] and r['why']
                        and (r['run']>=3 and r['price']>=r['ma20'] if slot=='steady' else r['dd20']>=0 and r['base']>0)
                        for r in pool99['items'])
                and [(p['role'],p['width']) for p in shapes99['paths'] if p['key']==slot and p['cards']==size
                     and p['directory'] and p['aggregate']]==[('view',390),('edit',1440)],'形态池或稳态榜批次与实操证据不符')
    ranking_file,ranking100=receipt('relay-ranking')
    r100=ranking100['strategy']
    choices=r100['decisions']
    tie100=next(x['history']['turnoverCheck'] for x in choices if x['code']=='000573')
    require(r100['day']==relay['day'] and r100['snapshotId']==reason97['snapshot'] and r100['high']==3
            and r100['historicalOnly'] and r100['floor']==55 and ranking100['notifications']==0
            and ranking100['excludedBroken']==relay['excludedBroken']
            and all(r100[k] is False for k in ('decisionUsable','canTrade','canNotify','learnedAdjustment'))
            and len(choices)==len({x['code'] for x in choices})==50
            and [sum(x['level']==n and x['status']=='ranked' for x in choices) for n in (1,2,3)]==[5,3,1]
            and sum(x['status']=='excluded' for x in choices)==41
            and all(x['reason'] and x['history']['bars']>=25 and x['history']['receivedAt']<=r100['knownAt']
                    and (x['status']!='ranked' or x['score']>=r100['floor']) for x in choices)
            and tie100['selectedSource']=='tencent' and tie100['receivedAt']<=r100['knownAt']
            and tie100['sinaTurnover']==12.6323,'接力模型、历史依据或逐股判定不符')
    for route,n100 in [('relay-first',40),('relay-second',8),('relay-next',10)]:
        require([(p['role'],p['width'],p['records'],p['decisions'],bool(p['opened'])) for p in ranking100['paths']
                 if p['route']==route]==[('edit',1440,n100,n100,True),('view',390,n100,0,False)],'接力权限或页面回读不符')
    boards_file,data101=receipt('trend-boards')
    b101=data101['boards']
    require(b101['snapshotId']==reason97['snapshot'] and b101['day']==reason97['day']
            and b101['scope']==b101['evaluated']==510 and b101['unjudged']==b101['missingTurnover']==0
            and b101['historicalOnly'] and not any(b101[k] for k in ('canTrade','canNotify','decisionUsable','liveCertified','fullMarketVerified'))
            and data101['notifications']==0,'趋势与小阳线批次或边界错误')
    for key,matched,limit in [('trend',63,50),('smallyang',19,15)]:
        board101=b101[key]
        rows101=board101['items']
        require(board101['matched']==matched and sum(board101['rejected'].values())+matched==510
                and len(rows101)==len({x['code'] for x in rows101})==limit
                and all(x['tradeDate']==b101['day'] and x['quoteRecordId'] and x['historySource']
                        and x['price']>0 and x['historicalOnly'] and not x['decisionUsable'] for x in rows101)
                and [(x['role'],x['width'],x['checked'],x['opened']) for x in data101['paths']
                     if x['route']==key and x['directory'] and x['aggregate']]==
                    [(r,w,limit,rows101[0]['code']) for r,w in [('view',390),('edit',1440)]],'趋势或小阳线展示证据不符')
    marks_file,marks102=receipt('stock-marks')
    require([(x['role'],x['width']) for x in marks102['paths']]==[('view',390),('edit',1440)]
            and marks102['notifications']==0,'搜索及标注双端核对缺失')
    for path102 in marks102['paths']:
        require(path102['late']=='002467' and path102['opened']=='000887' and
                [(x['day'],x['close']) for x in path102['marks']]==[('2026-12-17',15.82),('2026-12-18',15.39)]
                and all(x['paper']==(path102['role']=='edit') and x['snapshot']==reason97['snapshot']
                        and '历史日期无当日资金流' in x['readout'] for x in path102['marks']),'搜索、标注、权限或批次错误')
    inbox_file,inbox103=receipt('release-inbox')
    require(inbox103['widths']==[390,1440] and inbox103['denied']==['requests','command','update','publish']
            and inbox103['states']==['unconfigured','empty','corrupt','restored']
            and inbox103['queueRead']==['empty','unreadable','empty']
            and inbox103['invalidSnapshots']==4 and inbox103['invalidWritesDenied']==['publish','update']
            and inbox103['commandCreated'] is False and inbox103['pageWrites']==[],'发布边界缺失')
    settings_visibility_file,settings104=receipt('settings-visibility')
    require([(r['role'],r['files'],r['sourceReads']) for r in settings104]==[('edit',20,0),('view',0,0)]
            and settings104[0]['frontend']==settings104[0]['backend']=='20261217ao'
            and settings104[0]['installed']=='unknown' and settings104[0]['mismatchBlocked']==2
            and settings104[0]['changes']==[],'编辑与观看设置权限、版本或确认操作不符')
    positions_file,positions107=receipt('declaration-version')
    require(all(positions107[k]==declared[k] for k in ('code','cost','quoteAt')) and
            positions107['shares']==100 and positions107['capital']==320000 and
            positions107['stale']=='DECLARATION_CHANGED' and positions107['viewerDenied']
            and positions107['valuation']=='incomplete' and positions107['muted'] is True
            and positions107['unchangedPaper']==['pool','pre'] and positions107['fired']==positions107['notifications']==0
            and re.fullmatch('[0-9]{1,2}:[0-9]{2}:[0-9]{2}',positions107['time']),'申报跨页写入或权限边界错误')
    linked_file,linked108=receipt('linked-study')
    forecast108=linked108['forecast']
    paths108=linked108['paths']
    require(linked108['snapshotId']==pool['snapshotId'] and forecast108['symbol']=='002077'
            and forecast108['source']=='tencent' and forecast108['lastBarDate']==pool['day']
            and forecast108['coverage']['provided']==forecast108['coverage']['closedKnown']==120
            and [c['status'] for c in linked108['conditions']]==['unknown','met','unknown','unknown','unknown']
            and [(p['width'],p['receipt']['reused'],p['otherRevisions']) for p in paths108]==[(1440,False,0),(390,True,0)]
            and len({p['receipt']['eventHash'] for p in paths108})==1
            and all(r['status']=='saved' and r['revision']==1 and r['researchOnly']
                    and not any(r[k] for k in ('canTrade','canNotify','verifiedLive')) for r in (p['receipt'] for p in paths108))
            and linked108['viewerLocked'] and linked108['ambiguous']==400 and linked108['wrongDay']==422
            and linked108['timeoutInjected'] and linked108['notifications']==0,'联动研究归档或条件状态不一致')
    archive_file,archive109=receipt('archive-identity')
    views109=archive109['paths']
    require(archive109['snapshot']==pool['snapshotId'] and [p['width'] for p in views109]==[1440,390]
            and archive109['timeoutInjected'] and archive109['recoveredAt']>=views109[-1]['deepAt']
            and archive109['notifications']==0 and len({p['run'] for p in views109})==1
            and len({p['event']['evidenceId'] for p in views109})==1,'档案与证据工作台回执不一致')
    for p in views109:
        event=p['event']
        require(p['newsWindow']==7 and p['recordWindow']==14 and p['markers']>0
                and re.fullmatch('[a-f0-9]{64}',p['run']) and event['symbol']=='600519'
                and event['source']=='eastmoney-fast-news' and event['bodyScope']=='provider-summary'
                and event['publishedAt']<=event['firstKnownAt']<=event['recordedAt']<=p['newsAsOf']<=p['deepAt']
                and p['newsVersions']==579 and p['associations']==378
                and set(p['modules'])==set(map(str,range(67,73)))
                and all(m['status']=='unknown' and not m['observations'] and m['missing'] for m in p['modules'].values()),
                '事件引用、观察窗口或证据缺口不一致')
    session_file,session110=receipt('browser-session')
    require(session110==dict(snapshot=pool['snapshotId'],widths=[1440,390],held='fayo-deep-research',
                lateReportVisible=False,restored='view',signedOutTabs=2,localThemes=['dark','light'],
                otherProfileTheme=None,notifications=0),'跨页身份失效或本机主题隔离错误')
    limit_file,limit111=receipt('pool-review')
    pair111=limit111['pair']
    sealed111={x['code']:x for x in pair111['items'] if x['limitUp']}
    require(limit111['snapshot']==pool['snapshotId'] and pair111['day']==pool['day']
            and pair111['source']=='eastmoney+tencent' and pair111['historicalOnly']
            and not any(pair111[k] for k in ('canTrade','canNotify','decisionUsable','intradayTimeVerified','fullMarketVerified'))
            and pair111['sealedComplete'] and pair111['brokenComplete']
            and len(sealed111)==pair111['sealedTotal']==pair111['sealed']==50
            and sum(x['broken'] for x in pair111['items'])==pair111['brokenTotal']==pair111['broken']==17
            and len(set(x['code'] for x in pair111['items']))==len(pair111['items'])==67
            and pair111['sealRate']==50/67 and pair111['unknownLevel']==0
            and all(x['day']==pool['day'] and x['firstSealTime'] and x['breakCount']>=0
                    and abs(x['reportedPct']-x['pct'])<=.011 and x['limitUp']!=x['broken']
                    and (x['reason']['day']==x['day'] and x['reason']['text'] and x['lastSealTime']>=x['firstSealTime']
                         if x['limitUp'] else x['limitUpPrice']>x['price']) for x in pair111['items'])
            and [(t['boards'],t['count'],len(t['codes'])) for t in pair111['tiers']]==[(3,2,2),(2,8,8),(1,40,40)]
            and {c:t['boards'] for t in pair111['tiers'] for c in t['codes']}=={c:r['limitUpDays'] for c,r in sealed111.items()}
            and [(p['entry'],p['focus'],p['width'],p['role'],p['opened']) for p in limit111['paths']]==[
                ('/','REVIEW02',1440,'edit','002045'),('/m','REVIEW03',390,'view','002045')]
            and limit111['paths'][1]['ladderLink'] and limit111['notifications']==0,'专题池来源、分档或目录接线不符')
    continuation_file,continuation112=receipt('closing-continuation')
    down112=continuation112['supplement']['down']
    prev112=continuation112['supplement']['yesterday']
    require(continuation112['snapshot']==pool['snapshotId'] and continuation112['day']==pool['day']
            and [(p['width'],p['role'],p['target'],p['opened']) for p in continuation112['paths']]==[
                (1440,'edit','REVIEW04','000656'),(390,'view','REVIEW05','002045')]
            and continuation112['notifications']==0,'跌停及晋级目录不一致')
    for group,size in [(down112,12),(prev112,48)]:
        require(group['source']=='eastmoney' and group['day']==pool['day'] and group['status']=='matched'
                and group['count']==group['total']==size==len(group['items'])==len(set(x['code'] for x in group['items']))
                and group['complete'] and group['historicalOnly'] and not group['canTrade'] and not group['canNotify']
                and re.fullmatch('[a-f0-9]{64}',group['packetHash'])
                and all(x['day']==pool['day'] and x['quoteAt']<=x['receivedAt']<=group['knownAt']
                        and abs(x['pct']-x['reportedPct'])<=.011 for x in group['items']),'收盘专题池原件或双源比对不一致')
    require(prev112['promotion']['previousDay']=='2026-12-17'
            and [(x['level'],x['total'],x['promoted']) for x in prev112['promotion']['stages']]==[(4,1,0),(3,1,0),(2,6,2),(1,40,8)]
            and {x['code']:x['previousLevel']+1 for x in prev112['items'] if x['price']==x['limitUpPrice']}==
                {k:r['limitUpDays'] for k,r in sealed111.items() if r['limitUpDays']>1}
            and all(x['limitDown'] and x['days']>0 and x['industry'] and x['pct']<0 for x in down112['items']),
            '晋级明细与原50只封板池不符或跌停缺字段')
    daily_file,daily113=receipt('daily-themes')
    themes113_file=daily_file
    m113,g113,c113,i113=(daily113[k] for k in ('market','groups','comparison','index'))
    require(daily113['snapshot']==pool['snapshotId'] and pool['day']==m113['day']==g113['day']==c113['day']==i113['day']
            and m113['observed']==m113['adv']+m113['dec']+m113['flat']==5577 and m113['total']==5582
            and daily113['amount']==1355985916900 and i113['source']=='tencent-index' and i113['close']==3619.74
            and len(daily113['sectors'])==5 and g113['tagged']==len(sealed111)
            and len({t['name'] for t in g113['themes']})==len(g113['themes'])==148
            and all(t['strength']==len(set(t['codes'])) for t in g113['themes'])
            and {x for t in g113['themes'] for x in t['codes']}==set(sealed111)
            and {x['code']:x['score'] for x in g113['leaders']}=={k:r['limitUpDays'] for k,r in sealed111.items()}
            and sum(bool(x['roles']) for x in g113['leaders'])==10
            and c113['source']=='同花顺涨停聚焦' and c113['priorDay']==i113['priorDay']=='2026-12-17'
            and (c113['prior'],c113['today'],len(c113['rows']))==(47,50,148)
            and [(x['role'],x['width'],x['opened']) for x in daily113['paths']]==[('edit',1440,'000573'),('view',390,'000573')]
            and daily113['notifications']==0,'复盘市场、题材及连板榜与原档不符')
    watch_file,watch114=receipt('watch-settings')
    chosen114,=watch114['saved']
    require(watch114['snapshot']==pool['snapshotId'] and chosen114['code']=='002077' and chosen114['name']=='大港股份'
            and watch114['remaining']==[dict(code='002077',name='大港股份')]
            and chosen114['condition']==dict(direction='below',price=12.34,approachDistance=.12,expiresAt=1797883080000)
            and [(x['role'],x['width']) for x in watch114['paths']]==[('edit',1440),('view',390)]
            and all('页面关、声音关、浏览器关' in x['receiver'] for x in watch114['paths'])
            and watch114['viewerStatus']==403 and watch114['notifications']==0
            and all(watch114[k] for k in ('invalidCleared','recovered','receiverUnchanged')),
            '雷达接收和价格条件未分离或回读异常')
    diag_file,diag115=receipt('diagnostics-batch')
    require([(r['role'],r['width']) for r in diag115['rows']]==[('edit',1440),('view',390)]
            and diag115['notifications']==0 and all(
               len(r['calls'])==len(set(r['calls']))==5 and r['calls'].count('/api/diag')==1
               and r['coverage']['snapshotId']==pool['snapshotId'] and r['coverage']['historicalOnly']
               and r['coverage']['observed']==5577 and r['coverage']['total']==5582
               and set(r['providers'])=={'eastmoney','sina','ths','tencent'}
               and r['at']<r['recoveredAt'] and not r['archive']['receiverDeliveryCertified']
               and (not r['archive']['ready'] or 0<r['archive']['lastSuccessAt']<=r['at']) for r in diag115['rows']),
            '检测中心同批去重、退避与覆盖或故障恢复证据不符')
    pulse_file,pulse116=receipt('pulse-close')
    rules_file,rules116=receipt('rule-criteria')
    require(pulse116['snapshot']==rules116['snapshot']==pool['snapshotId'] and
            [(x['role'],x['width']) for x in pulse116['rows']]==[('edit',1440),('view',390)]
            and len(set(x['scope'] for x in pulse116['rows']))==1
            and all(str(v) in pulse116['rows'][0]['scope'] for v in (i113['close'],i113['prior'],'5577/5582','未判定 5','16:15:00',pool['snapshotId']))
            and all(str(m113[k]) in x['breadth'].replace(',','') for k in ('adv','flat','dec') for x in pulse116['rows'])
            and pulse116['notifications']==rules116['notifications']==0,'市场脉冲与收盘复盘不一致')
    edit116=rules116['rows'][:2]
    require([(x['role'],x['width']) for x in rules116['rows']]==[('edit',1440),('edit',390),('view',1440),('view',390)]
            and all(x['requests']==0 for x in rules116['rows'][2:]) and rules116['staleCleared']
            and [(x['code'],x['counts']) for x in edit116]==[
                ('002077',dict(research_candidate=3,not_matched=12,insufficient_data=21)),
                ('600292',dict(not_matched=11,insufficient_data=25))]
            and edit116[0]['statements']['roePct']['updatedDate']=='2026-10-27'
            and edit116[0]['rules'].keys()==edit116[1]['rules'].keys(),'规则双端状态与迟到隔离不符')
    for x in edit116:
        rules=x['rules'].values()
        require(len(rules)==36 and sum(len(r['checks']) for r in rules)==100 and
                collections.Counter(r['status'] for r in rules)==x['counts'] and
                all(r['status']==('insufficient_data' if None in r['checks'] else 'research_candidate'
                    if all(r['checks']) else 'not_matched') and all(
                        (c['missing'] and c['value'] is None) if verdict is None else
                        c['proof']['code']==x['code'] and c['proof']['unit']==c['unit'] and c['value'] is not None
                        for c,verdict in zip(r['evidence'],r['checks'],strict=True)) for r in rules),
                '36项规则逐条核对失败')
    stats_file,stats117=receipt('strategy-comparison')
    comparison117=stats117['rows']
    require(stats117['snapshot']==pool['snapshotId'] and not stats117['notifications']
            and [(r['role'],r['width']) for r in comparison117]==[('edit',1440),('view',390)]
            and all(r['stats']['source']=='candidatePool-explicit-strategy-attribution'
              and r['stats']['explicitUnique'] is None and r['stats']['candidatePoolSize']==0
              and set(r['stats']['items'])=={'rule14','bazi','gpt','python'}
              and all(x['count'] is None and x['status']=='unavailable' for x in r['stats']['items'].values())
              and r['version']==score_run['scoreVersion'] and r['scored']==pool['counts']['scored']==510
              and r['first']['rank']==1 and r['first']['code']=='002077' and r['first']['quoteRecordId']==edit116[0]['quote']
              and r['first']['score']==76 and len(r['missing'])==6 and r['conflictIgnored'] and r['retried']==100
              and r['failedIsolated'] and r['recovered'] and not r['researchCalls'] for r in comparison117)
            and comparison117[0]['stats']['closeReview']['reviewed']==25 and 'closeReview' not in comparison117[1]['stats'],
            '四套归属、独立评分版本或失败隔离不符')
    confirm_file,cache118=receipt('disk-confirm')
    disk118=cache118['widths']['1440']
    require(cache118['viewerAndAnonymousDenied'] and disk118==cache118['widths']['390']
            and disk118['cancelledBeforeWrite'] is True and disk118['readbackCount']==len(disk118['saved'])==2
            and disk118['read']==saved_cache['widths']['1440']['read']
            and disk118['skipped']==saved_cache['widths']['1440']['skipped']
            and all(x['code']==y['symbol'] and len(x['hash'])==64 and x['cachedAt']>=x['observedAt']
                    and all(x[key]==y[key] for key in y if key!='symbol')
                    for x,y in zip(disk118['saved'],disk118['read'])),'缓存确认或发布回读不一致')
    tasks_file,tasks119=receipt('experiment-tasks')
    failed119=tasks119['invalidInputFailure']
    require(not tasks119['live'] and tasks119['workers']==cancel['workers']+['research-worker.js']
            and failed119['state']=='failed' and failed119['finishedAt']>=failed119['startedAt']
            and len(tasks119['rows'])==2 and all(
                all(t[k]==c[k] for k in ('width','job','inputHash')) and t['afterTabClose'] and t['manualQuery']
                and t['run']['state']=='running' and t['run']['finishedAt'] is None
                and t['final']['state']=='completed' and t['final']['id']==t['run']['id']!=failed119['id']
                and t['final']['finishedAt']>=t['run']['startedAt']==t['final']['startedAt']
                and t['run']['id'][:8] in t['display'] and '计算结束' in t['display']
                for t,c in zip(tasks119['rows'],cancel['rows'])),'关闭研究页面后的后台任务状态无法核对')
    capacity_file,cap120=receipt('runtime-capacity')
    for kind,paused in [('normal',False),('rejected',True)]:
        require([x['width'] for x in cap120[kind]]==[390,1440] and all(
            x['startup']==x['card']==['GET'] and x['readOnly'] and x['status']==(503 if paused else 200)
            and x['capacity']['paused'] is paused and x['capacity']['hostCapacityCertified'] is False
            and x['lastSuccessfulCheck'] is None and {'生产就绪 · 未验证','推理验证 · 未验证','研究试验 ·',
            '研究后台工作进程','上次通过预检 · 无记录','磁盘证券文件'}<=set(x['facts'])
            and ({'预检未完成','研究运行检查已暂停'} if paused else {'私有研究任务未配置'})<=set(x['facts'])
            for x in cap120[kind]),'C32 研究预检容量或拒绝状态错误')
    visibility_file,visible121=receipt('refresh-visibility')
    require(visible121['snapshot']==pulse116['snapshot'] and visible121['day']==m113['day']
            and visible121['controlledVisibility'] is True
            and [(r['role'],r['width']) for r in visible121['rows']]==[('edit',1440),('view',390)]
            and all(r['quoteAt']==m113['quoteAt'] and 5<=r['interval']<=10 and not r['hiddenRequests']
                    and r['resumeRequests']==1 and '指数行情时点 未核实' in r['after']
                    and '收盘宽度时点 '+m113['day']+' 16:15:00 北京时间' in r['after']
                    and r['before'].split('页面收件时间')[0]==r['after'].split('页面收件时间')[0]
                    and r['before'].split('页面收件时间')[1]<r['after'].split('页面收件时间')[1]
                    and '拉取失败' not in r['after'] for r in visible121['rows']),'后台恢复后的收盘时点或收件时间不符')
    governor_file,governor122=receipt('governor-resume')
    for key in ('gov','ref'):
        trace=governor122[key]
        stages=trace['rows']
        require(trace['live'] is False and trace['errors']==['market HTTP 503']*3
                and trace['blocked']==['transport-circuit']*8
                and [x['path'] for x in trace['marks']]==['/history']*3+['/limit']+(['/history'] if key=='gov' else [])
                and stages[0]['until']>=trace['marks'][3]['at']+90000
                and all(x['http429']==1 and x['until']==stages[0]['until'] and x['circuit']['refused']==8
                        and x['circuit']['openings']==1 for x in stages)
                and stages[0]['circuit']['failures']==3 and stages[0]['circuit']['lastFailureStatus']==503
                and stages[0]['at']<stages[0]['circuit']['resumeAt']<=stages[-1]['at']
                and stages[-1]['circuit']['resumeAt'] is None and stages[-1]['circuit']['recoveries']==1
                and stages[-1]['circuit']['failures']==0,'退避、拦截或恢复回执不一致')
    ref122=governor122['ref']
    require(governor122['gov']['rows'][1]['circuit']['probing'] and governor122['gov']['quoteAt']==m113['quoteAt']
            and [x['dispatched'] for x in ref122['rows']]==[3,4]
            and ref122['index']['ok'] and ref122['index']['source']=='tencent-qt'
            and set(ref122['index']['items'])=={'sh','sz','kc50','cyb'}
            and all(x['quoteAt']<=x['receivedAt'] and x['canTrade'] is False and x['canNotify'] is False
                    for x in ref122['index']['items'].values()),'半开试读或腾讯指数真实恢复未确认')
    books_file,books124=receipt('authority-menus')
    audit124=books124['audit']
    require(books124['scope']=='temporary paper only' and books124['settlementControl'] and books124['corruptReadRejected']
            and books124['ledgerWidths']==[1440,390] and books124['museLedgerReadback'] and books124['separateBooks']
            and books124['members']==50 and books124['sourceId']==account['sourceId'] and books124['duplicateDisabled']
            and books124['privateRequests']==books124['notifications']==0
            and len(books124['preFingerprints'])==2 and len(set(books124['preFingerprints']))==1
            and books124['poolFingerprint'] not in books124['preFingerprints']
            and all(re.fullmatch('[0-9a-f]{64}',x) for x in [books124['poolFingerprint'],*books124['preFingerprints']])
            and audit124['ok'] and audit124['key']=='pre' and audit124['settlementCount']==1
            and audit124['dCash']==audit124['dRealized']==audit124['dPos']==audit124['trades']==0
            and audit124['cash']==audit124['cashCalc']==500010 and audit124['realized']==audit124['realizedCalc']==10,
            '双账隔离、结算或行业证据导入回读不符')
    file125,read125=receipt('paper-history')
    first125,last125,retry125=read125['receipts']
    require(read125['provider']=='tencent' and read125['priceBasis']=='unadjusted'
            and read125['widths']==[1440,390] and read125['touch'] and read125['muse']=='C22'
            and read125['stocks']==['002077','600519'] and read125['bars']==120
            and read125['coverage']['status']=='unknown' and not read125['coverage']['complete']
            and read125['windows']==89 and read125['scanned']==read125['orders']==read125['notifications']==0
            and read125['reconciliation']['balanced'] and read125['reconciliation']['finalCash']==100000
            and not read125['verifiedLive'] and read125['blocked']==[200,200,403,403]
            and read125['denies']==dict(method=405,duplicateId=400,crossId=400,config=400,past=400,adjusted=400)
            and all(read125[k] for k in ['unchanged','missingPrimaryConflict','corruptionRejected','emptyWithoutWrite'])
            and first125['revision']==1 and last125['revision']==2 and first125['updated'] and last125['updated']
            and first125['lastDate']=='2026-12-17' and last125['lastDate']=='2026-12-18'
            and retry125==dict(last125,updated=False)
            and all(re.fullmatch('[0-9a-f]{64}',r[k]) and first125[k]!=last125[k]
                    for r in (first125,last125) for k in ('reportHash','historyHash')),
            '历史账本归属、追加、拒绝或磁盘回读不符')
    file126,d126=receipt('paper-day')
    a126,b126,m126=d126['pool'],d126['pre'],d126['maintenance']
    require(d126['muse']=='C10' and d126['scope']=='isolated paper only' and d126['widths']==[1440,390]
            and d126['viewerRequests']==d126['notifications']==0 and d126['foreignBlocked'] and d126['accountSwitch']
            and d126['authorityAudit'] and d126['unchanged'] and a126['fingerprint']!=b126['fingerprint']
            and all(x['accountId']==key and x['day']==d126['day']=='2026-12-18' and x['revision']==1
                    and x['orders']==x['fills']==0 and not x['rejectionError'] for key,x in [('pool',a126),('pre',b126)])
            and a126['rejected']['count']==0 and b126['rejected']['total']==b126['rejected']['count']==1
            and b126['rejected']['rows'][0]['tradeDate']==d126['day'] and b126['rejected']['rows'][0]['reasonCodes']
            and b126['rejected']['rows'][0]['fingerprint']==b126['rejected']['head']
            and d126['controls']==[['repairPositions',0,1],['archivePhantomTrades',0,1]]
            and m126['completed'] and not m126['productionVerified'] and not m126['actualDevice']
            and m126['realTrades']==m126['realExternalMessages']==0 and not m126['pageErrors'] and not m126['externalRequests'],
            '双盘日期、拒绝归属、权限或维护复核不符')
    for width126 in (390,1366):
        by126={x.get('scenario',x['id']):x for x in m126['results'] if x['width']==width126}
        repair126=by126['nonauthoritative-projection-restored']
        archive126=by126['nonempty-archive-persists']
        restart126=by126['paper.maintenance.restart']
        require(repair126['readbackBasis']==repair126['canonicalBasis']==1005 and repair126['previousProjectionBasis']==900
                and repair126['changed']==archive126['changed']==1 and archive126['originalGhostFieldsPreserved']
                and all(by126[n]['authorityAndCompatibilityBytesUnchanged'] for n in
                    ['conflicting-cost-rejected','conflicting-quantity-rejected','paper.maintenance.permissions'])
                and restart126['fullOriginalServiceRestarts']==2 and restart126['originalArchiveAndTradesPersisted'],
                '受控期初异常的修复、隔离或重启恢复不符')
    file127,d127=receipt('sector-links')
    editor127,viewer127=d127['pages']
    chart127=editor127['detail']
    require(d127['scope']=='historical retained observations only' and d127['notifications']==0
            and d127['snapshot']==pool['snapshotId'] and d127['day']==pool['day']
            and d127['sectorFunds'] is None and d127['leaders']==daily113['sectors']
            and [(r['role'],r['width']) for r in d127['pages']]==[('edit',1440),('view',390)]
            and all(r['day']==d127['day'] and r['text'].count('原报价')==4 and d127['snapshot'] in r['text']
                    and '无可核验的同日板块主力净额' in r['text']
                    and all(x['sector'] in r['text'] for x in d127['leaders'])
                    and r['calls'].count('/api/decision-sector-context?date='+d127['day'])==
                        r['calls'].count('/api/reference-indexes') for r in d127['pages'])
            and not any('public-sectors' in u for u in viewer127['calls']) and viewer127['detail'] is None
            and '封板 50 只 · 炸板 17 只' in editor127['text'] and editor127['wrongSnapshotRejected']
            and '所选证券 300078' in editor127['text'] and '思创智联 · IT服务Ⅱ · 封板' in editor127['text']
            and chart127['code']=='300078' and chart127['rows']==100 and chart127['last']==2.74
            and chart127['source']=='ths' and '前复权' in chart127['readout'] and d127['day'] in chart127['readout'],
            '收盘行业范围、同日指数、所选证券及原批次日线不一致')
    file130,d130=receipt('dtl-continuity')
    dtl130=ROOT/'docs/validation/digital-twin-20261211'
    check130=d130['validation']
    require(check130['originalItems']==80 and check130['explicitConditions']==452
            and check130['validationMode']=='full-canonical' and check130['fullCanonicalCheckExecuted']
            and check130['oldHelpersExecuted'] and check130['projectionConsistent']
            and check130['marketComputationsExecutedByThisValidator']==0
            and hashlib.sha256((dtl130/'acceptance-80.json').read_bytes()).hexdigest()==d130['originalLedgerSha256']
            and d130['bindings']==json.loads((dtl130/'source-continuity-1149/manifest.json').read_bytes())
            and len(d130['bindings'])==4,'DTL 原历史绑定、签收台账或校验范围变化')
    for width in ('390','1440'):
        sample=d130['templates'][width]
        require(not sample['pageErrors'] and sample['templates']=={
            **versions['c40'][width]['templates'],'oldSaveReplay':1,'activeAfterReplay':[]},
            '模板删除后旧保存回执与当前有效模板未分开')
    file131,d131=receipt('native-capture')
    prior131=capture_run['pages'][0]
    require(d131['input']==dict(symbol=prior131['symbol'],provider='tencent',historyDays=120,includeContext=False)
            and d131['provider']=='tencent' and d131['priceBasis']=='unadjusted'
            and d131['bars']==prior131['checked']==120 and d131['day']==prior131['day']
            and d131['close']==prior131['close'] and d131['workspace']=='saved' and d131['revision']==1
            and all(re.fullmatch('[0-9a-f]{64}',d131[k]) for k in ('hash','rawHash'))
            and d131['readback'] and d131['viewerBlocked'] and d131['providerSwitchCleared']
            and d131['cancelledWrites']==d131['pushCalls']==0,'冻结页面逐股实体采集与归档回读不符')
    file132,d132=receipt('forward-seal')
    origin132,model132,seal132=d132['input'],d132['report'],d132['receipt']
    bars132=origin132['bars']
    hash132={k:v for k,v in origin132.items() if k not in
             ('inputFingerprint','freezeDeadline','researchOnly','canTrade','canNotify','productionWeightsChanged')}
    digest132=hashlib.sha256(json.dumps(hash132,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    require(digest132==origin132['inputFingerprint']==model132['inputFingerprint']
            and origin132['symbol']==model132['symbol']==prior131['symbol'] and len(bars132)==120
            and origin132['provider']==model132['provider']=='tencent' and origin132['priceBasis']=='unadjusted'
            and origin132['originDate']==model132['originDate']==bars132[-1]['date']==prior131['day']
            and bars132[-1]['close']==prior131['close'] and all(b['knownAt']<=origin132['asOf'] for b in bars132)
            and origin132['asOf']<=origin132['inputRecordedAt']<=model132['generatedAt']<origin132['freezeDeadline']
            and model132['model']['id']=='LogDrift20' and seal132['ok'] and not seal132['reused']
            and seal132['researchOnly'] and not any(seal132[k] for k in ('canTrade','canNotify','productionWeightsChanged'))
            and d132['replayed'] and not d132['pushCalls'] and len(d132['rows'])==len(model132['forecasts'])==2,
            '同股复核、固定输入、模型时钟或封存回执不符')
    days132=origin132['tradeDates']
    ix132=days132.index(origin132['originDate'])
    require([b['date'] for b in bars132[-21:]]==days132[ix132-20:ix132+1]
            and sorted(x['horizon'] for x in d132['rows'])==[1,5],'原输入缺连续价格或目标期限')
    for r in d132['rows']:
        h=r['horizon']
        point=bars132[-1]['close']*(bars132[-1]['close']/bars132[-21]['close'])**(h/20)
        forecast=next(x for x in model132['forecasts'] if x['horizon']==h)
        require(r['point']==forecast['point'] and math.isclose(point,r['point'],rel_tol=1e-12)
                and r['id']==seal132['forecastId'] and r['runId']==origin132['runId']
                and r['targetDate']==forecast['targetDate']==days132[ix132+h] and r['inputFingerprint']==digest132
                and model132['generatedAt']<=r['recordedAt']<origin132['freezeDeadline']
                and r['status']=='pending' and r['actual'] is None and r['absoluteError'] is None,
                '封存报告逐期限回读、独立复算或未到期状态错误')
    file133,d133=receipt('original-bars')
    obs133,new133=d133['observation'],d133['latest']
    last133,added133=d133['last'],d133['firstAdded']
    require(d133['symbol']==origin132['symbol'] and obs133['observationHash']==origin132['observationHash']
            and obs133['revision']==1 and new133['revision']==2 and new133['observationHash']!=obs133['observationHash']
            and d133['bars']==d133['sameOriginalBars']==len(bars132) and d133['latestBars']==250
            and last133['provider']==added133['provider']=='tencent' and last133['date']==origin132['originDate']
            and last133['close']==bars132[-1]['close'] and added133['date']<bars132[0]['date']
            and last133['knownAt']==last133['firstObservedAt']==obs133['observedAt']<=obs133['recordedAt']
            <=d133['cutoff']<new133['observedAt']<=new133['recordedAt']
            and added133['knownAt']==added133['firstObservedAt']==new133['observedAt']
            and d133['unchanged'] and d133['viewerDenied'] and d133['rejected']==5 and not d133['pushCalls'],
            '原版日线复原、首次可知时间或权限验证失败')
    file134,d134=receipt('shape-restart')
    ingest134=d134['ingest']
    require(d134['mode']=='historical-restart' and d134['day']==last133['date'] and d134['source']=='ths'
            and not d134['notifications'] and len(d134['unchangedSha256'])==64
            and d134['before']==d134['after']==shapes99['ingest']['total']
            and ingest134==dict(shapes99['ingest'],added=0)
            and d134['codes']==[r['code'] for r in shapes99['results']['ztpre']['items']],
            '重启后形态样本重复、结果变动或缺失')
    file140,d140=receipt('device-grant')
    require(d140==dict(temporaryInstallation=True,notifications=0,pages=[
        dict(width=w,role='view',initialEmpty=True,matched=True,redeemed=True,changedRoleCleared=True,
             changedConfirmationCancelled=True,hidden=True,expiredWithBrowserClock=True) for w in (1440,390)]),
        '授权显示、切换身份、兑换或清除不符，禁止存档实际授权码')
    file222,d222=receipt('refresh222')
    require(d222==dict(day='2026-12-18',live=False,pushCalls=0,snapshot='db6e259d19bdcd0e42287638',
            market=dict(day='2026-12-18',source='腾讯收盘行情 · 新浪名册',quoteAt=1797581700000,
                        knownAt=1797722175957,observed=5577,total=5582,adv=1631,dec=3725,flat=221),
            rows=[dict(role=r,width=w,failurePreservedClock=True,manualKeptPause=True,
                       resumeRead=True,detailRead=True,stagingIsolated=True,writes=0,errors=0)
                  for r,w in [('view',390),('edit',1440)]]),'双端刷新暂停、恢复、原时点或共享行情隔离不符')
    file221,d221=receipt('scope221')
    for key,received,excluded,pending in [('full',5582,4145,278),('partial',1800,738,59)]:
        m=d221[key]
        c=m['scope']
        a,b,cached1,d,cached2=m['asOf']
        require(m['live'] is False and m['pushCalls']==0 and a<b==cached1<d==cached2<=c['validUntil']
                and m['requests']==[['edit',1440,'GET'],['edit',1440,'POST'],['edit',390,'GET'],['edit',390,'POST'],['view',390,'GET']]
                and c['day']=='2026-12-21' and c['rosterHash']==d221['full']['scope']['rosterHash']
                and c['expectedListed']==5582==c['listedWithoutSource']+received
                and c['eligibleQuotes']==c['receivedRows']==received==c['inScope']+c['policyExcluded']+c['outsideBoard']
                and c['missingSpeed']==c['undetermined']==pending and c['inScope']==pending+excluded
                and c['ruleExcluded']==excluded==sum(c['excludedBy'].values())
                and not c['qualified'] and not c['zeroHitsVerified'] and not c['fullMarketCertified']
                and all(re.fullmatch('[0-9a-f]{64}',m[k]) for k in ['pendingDigest','snapshot','sha256']),
                '盘中动量历史回放分母、未判定或重算时点不匹配')
    r221=d221['review']
    require(not r221['live'] and not r221['pushCalls'] and r221['widths']==[1440,390] and r221['unchanged']
            and r221['denied']==['anonymous','view'] and r221['selected'] is None
            and r221['gap']['freezeHash']=='26d53b56af5ad5df1343ec7c09dd17e0a0a0863e58a4a39686524cf365b45667'
            and r221['gap']['incomplete']==3 and len(r221['gap']['reasons'])==2,'原始冻结缺口被当作零入选或记录发生变化')
    file220,d220=receipt('phone220')
    require(d220==dict(phone=[dict(width=w,masked=True,cancelled=True,expired=True,wrongRejected=True,externalDelivery=False)
                              for w in (1440,390)],
                       change=[dict(width=w,changed=True,maskedReadback=True,reload=True,externalDelivery=False)
                               for w in (1440,390)]),'C16 原始双入口找回标识、取消、错码、过期或提交回读缺失')
    file141,d141=receipt('recovery-ui')
    require(d141=={mode:dict(outboundSockets=False,pages=[
        dict(width=w,wrongRejected=True,ticketMatched=True,replayRejected=True,masked=True,**details)
        for w in (1440,390)]) for mode,details in [
            ('recovery',dict(aliasesMatched=True,resetMatched=True,privateFieldsAbsent=True,localOnly=True)),
            ('bind',dict(changed=True,cancelled=True,otpMatched=True,noResetGrant=True,clientExpiry=True,ownershipVerified=False))
        ]},'找回与换绑凭证用途、逐值核对、错码、过期或重复消费验证不符')
    file143,d143=receipt('masked-read')
    require(d143==dict(scope='temporary account, local test identifier only',ownershipVerified=False,
            results=[[width,role,card,state] for width,role,state in [
                (1440,'edit','empty'),(390,'edit','masked'),(390,'view','hidden'),
                (1440,'edit','masked'),(1440,'view','hidden')] for card in ('C13','C16','C33')]),
            '找回标识原卡片、未绑定、编辑脱敏或只读隔离证据不符')
    for field143,cards143 in [('FD052',['C13','C33']),('FD078',['C16'])]:
        require(fields[field143]==dict.fromkeys(cards143,'ok-null'),'脱敏标识原字段基线有变')
        fields[field143]=dict.fromkeys(cards143,'ok')
    file150,d150=receipt('basis150')
    r150=d150['views'][0]['review']
    require(d150['mode']=='historical-only' and d150['notifications']==0
            and d150['rawHash']=='91eb3c3f02ce435677943cc573e3cf78f5f2142b38541d094bdbec8c0d629f01'
            and [(x['role'],x['width']) for x in d150['views']]==[('edit',1440),('view',390)]
            and r150==d150['views'][1]['review'] and r150['source']=='tencent' and r150['code']=='600519'
            and r150['tradeDate']=='2026-12-18' and r150['previousDay']=='2026-12-17'
            and r150['label']=='XD' and r150['status']=='aligned' and d150['previousUnadjusted']==1512
            and r150['preClose']==r150['adjustedPrevious']==1486.4 and r150['price']==r150['adjustedClose']==1516.44
            and r150['reportedPct']==r150['changePct']==round((r150['price']/r150['preClose']-1)*100,2)==2.02
            and r150['quoteAt']<r150['receivedAt']<r150['historyReceivedAt']<d150['rawAt']
            and r150['retrospective'] is True and all(r150[k] is False for k in ('canTrain','canTrade','canNotify')),
            '除息日同源原始与前复权收盘核对不符')
    file152,d152=receipt('refresh152')
    fresh152=d152['fresh']
    require('/api/research/history-refresh' in tasks['RT073']['独立验收对象']
            and d152['denied']==['anonymous','viewer'] and d152['method']==405 and d152['invalid']==6
            and d152['notifications']==0 and [(v['width'],v['refresh']['code']) for v in d152['views']]==[(1440,'600519'),(390,'000001')]
            and all(v['coldMissing'] and v['retry'] and v['secondFromMemory'] and v['refresh']['reusedCache']
                    and v['refresh']['promotedFromDisk'] and v['refresh']['rows']==150 for v in d152['views'])
            and fresh152['code']=='600000' and fresh152['rows']==120 and not fresh152['reusedCache']
            and fresh152['startedAt']<=fresh152['sourceReceivedAt']<=fresh152['receivedAt']
            and all(x['memoryReady'] and x['provider']==y['provider']=='tx' and x['priceBasis']==y['priceBasis']=='qfq'
                    and x['code']==y['symbol'] and x['lastBarDate']==y['to']=='2026-12-18'
                    and x['rows']==y['bars'] and x['sourceReceivedAt']==y['observedAt']
                    for x,y in [(fresh152,d152['freshScan'])]+[(v['refresh'],v['scan']) for v in d152['views']]),
            '历史刷新权限、冷启动复用或后续内存扫描证据不一致')
    file153,d153=receipt('sector153')
    require('/api/research/public-sectors' in tasks['RT081']['独立验收对象']
            and d153['untouched'] and d153['invalid']==16 and d153['denied']==[200]*8
            and d153['firstCapture'] and d153['notifications']==0 and [p['width'] for p in d153['pages']]==[1440,390]
            and all(p['directoryHash']=='e74cc39c33aa930a7ff573b414ce7c3cdb5dbc54b4d784d573093640a939a690'
                    and p['relation']=='unconfigured' and p['directoryComplete'] is False and p['records']==0
                    and p['readRetry'] and p['relationRetry'] and p['sameArchive']
                    and [(f['category'],f['httpStatus']) for f in p['failures']]==[('industry',503),('concept',503)]
                    for p in d153['pages']), '目录观察与冻结板块请求范围、拒绝、重试或失败原件不符')
    file223,d223=receipt('sector223')
    require(d223==dict(live=False,viewerDenied=True,pushCalls=0,archiveUnchanged=True,records=0,
        version=d153['pages'][0]['directoryHash'],failures=[503,503],
        paths=[dict(width=w,emptyFirst=w==1440,closeCount=67,snapshot='d16ddebc0da9cd5a4400d9cf',
                    calls=[['public-sectors','GET',200],['stock-observation-status','GET',200]])
               for w in (1440,390)]),'C26 目录失败原件、两端只读请求或独立收盘摘录不符')
    file158,d158=receipt('fields158')
    require(d158['fields']==268
            and d158['cards']==23 and d158['routes']==32 and d158['poolFields']==100
            and d158['assignments']==dict(GET=297,POST=118) and d158['writeDisabled'] and d158['cleared']
            and len(d158['closes'])==5 and abs(sum(d158['closes'])/5-d158['ma5'])<.0051
            and 'C06 · 已读取 · 字段符合' in d158['receipts'][0] and not d158['notifications']
            and d158['receipts'][1].count('closeTrendBoards(rejected)')==1
            and all(c+' · 已读取 · 字段符合' in d158['receipts'][1] for c in ('C01','C02','C17','C38')),
            '字段反查与原台账、均线或收盘隔离不符')
    file159,d159=receipt('cash159')
    account159=d159['replay']
    require(d159['mode']=='historical-close-paper-simulation' and d159['live'] is False
            and account159['symbol']=='000001' and len(account159['source']['observationHash'])==64
            and [(b['date'],b['provider'],b['priceBasis'],b['close']) for b in account159['bars'][1:]]==
                [('2026-12-17','tencent','unadjusted',11.78),('2026-12-18','tencent','unadjusted',11.7)]
            and account159['cash']==98803.41 and account159['quantity']==100 and account159['fees']==[5,5.59]
            and account159['partialRemaining']==100 and account159['released']==1183 and account159['duplicateReplayUnchanged']
            and all(k in str(account159['denials']) for k in ('参与率','T+1','交易限制','资金不足'))
            and [r['width'] for r in d159['screens']]==[1440,390]
            and all(r['position'][-4:]==['100','0','0','100'] and all(x in r['metrics'] for x in
                ('98,803.41','1,175.00','97,628.41')) for r in d159['screens'])
            and d159['viewerDenied'] and d159['summarySameBook'] and d159['readsUnchanged']
            and d159['mismatchedClockWithheld'] and d159['accountPushHooks']==0,'主账资金守恒、限额或页面回读缺证')
    file164,d164=receipt('bundle164')
    file165,d165=receipt('windows165')
    roles164=d164['historicalOnly']['roles']
    require(d164['sha']==d164['build']['sourceSha']==d165['baseline']=='a26cdc29ca07ecbddc7c0deb7a93bbf9120868a7'
            and d164['sha256']==d164['build']['bundleHash']=='1acca27902ad8a71c3ae52692343dd28020be9330e7c39ef65136b024779cb94'
            and d164['controlsTree']=='9b18ba29b4f1455cb2f75ddb977e099abc2cdaa8' and d164['controls']==26
            and d164['files']==d164['build']['payloadFiles']==2337 and d164['production'] is d164['signed'] is False
            and d164['instructions'] and d164['rollback'] and set(roles164)=={'edit','view'}
            and roles164['edit']['identity']==roles164['view']['identity']
            and all(r['identity']['code']=='002432' and r['identity']['price']==63.5 and r['marketToScan']
                    and r['sameStockIndependentScore'] and r['stockReceiptsMatched'] and r['scanToSixConditions']
                    and r['wrongSnapshotRejected'] and r['crossScopeCursorRejected'] for r in roles164.values()),'候选运行包与双身份实证不符')
    require(d165['rows']==sum(d165['counts'].values())==1229 and d165['signed']==453
            and set(d165['sample'])=={'MD12','SYS22','SYS29'} and len(d165['sha256'])==64
            and set(d165['windows'])=={'RT004','RT024','RT052','RT075','RT091'}
            and all(len(w)==2 and all(w) for w in d165['windows'].values()),'复验窗口或批次溯源缺证')
    file174,d174=receipt('bundle174')
    require(d174['sha']==d174['build']['sourceSha']=='5f33ae696aaa5405f1e77fc48ac158f81522c6b1'
            and d174['sha256']==d174['build']['bundleHash'] and d174['controlsTree']==d164['controlsTree']
            and d174['production'] is d174['signed'] is False and d174['files']==d174['build']['payloadFiles']==2342
            and d174['regression']==dict(baseline=d164['sha'],matched=['day','snapshotId','market','marketSample','counts','roles','sampleSelection'])
            and json.dumps(d174['historicalOnly'],sort_keys=True)==json.dumps(d164['historicalOnly'],sort_keys=True)
            and d174['permissions']=={'edit':dict(privateSettingsVisible=True),'view':dict(privateSettingsVisible=False,
                deniedRecomputations=['quant-picks','auction-resonance','intraday-strong','wash-trend'])},
            '候选包升级前后页面、业务或权限不符')
    file170,d170=receipt('sources170')
    require(d170['registered']==d170['coverageRows']==d170['recoveryActions']==sum(d170['byAccess'].values())==126
            and d170['scopes']=={'历史取样有返回':14,'原请求失败或无返回':6,'无匹配回执':100,'部分范围或关联原件':5,'仅文档':1}
            and d170['live'] is d170['production'] is d170['independenceVerified'] is False
            and d170['supplements']==['eastmoney','tencent','sina'],'逐源核对范围、证据或限制不一致')
    file181,d181=receipt('review181')
    rows181=d181['rows']
    require(d181['anonymousLocked'] and not d181['finalOutcomeVerified']
            and len(rows181)==len({r['code'] for r in rows181})==25
            and sum(r['auctionSignalEvidence']['phase']==3 for r in rows181)==18
            and all(r['date']=='20261221' and e['quoteAt']<=e['receivedAt']<=e['observedAt']<=e['recordedAt']
                    and (e['quoteAt']>=1797816300000)==(e['phase']==3) and e['observedAt']<1797816600000
                    for r in rows181 for e in [r['auctionSignalEvidence']])
            and all(x['width']==w and x['total']==25 and x['opening']==18 and x['indicative']==7 and x['methodDenied']==405
                    and x['duplicateDenied'] and x['partial'] and x['corruptRejected'] and x['restored'] and x['unchanged']
                    and x['pending'] and x['selected'] in {r['code'] for r in rows181 if r['auctionSignalEvidence']['phase']==3}
                    for x,w in [(d181['roles']['edit'],1440),(d181['roles']['view'],390)]),'竞价原生信号分组或恢复不符')
    routes['RT004']='已读取'
    file182,d182=receipt('preseal182')
    pre182=d182['response']
    primary182={r['code']:r['auctionSignalEvidence']['recordedAt'] for r in rows181 if r.get('tier')!='sub'}
    prior182={c:primary182[c] for c,t in d182['seals'].items() if c in primary182 and primary182[c]<t}
    require(d182['viewerLocked'] and d182['inputHashes']['auction_log.json']==d181['archiveHash']
            and pre182['day']=='20261221' and pre182['snapshotDay']=='2026-12-21'
            and pre182['sources']==['em'] and pre182['sourceRecheckPending']
            and pre182['sealedN']==len(d182['seals'])==11 and pre182['preN']==len(prior182)==5
            and pre182['preRate']==round(100*len(prior182)/len(d182['seals']),1)
            and all(e['type']=='seal' for e in d182['sentinel']) and prior182==d182['prior']
            and {r['code']:r['priorAt'] for r in pre182['items'] if r.get('priorAt')}==prior182
            and all(r['result']=='封板' and r['via'] and r['firstSealAt']==d182['seals'][r['code']]<=pre182['asOf']
                    for r in pre182['items'])
            and [r['width'] for r in d182['roles']]==[1440,390]
            and all(r['checkedCards']==len(pre182['items'])==len(r['items'])==8
                    and all('在池 11 只 · 封板前发现 5 只 · 占比 45.5%' in r[k] and '保留记录，待复核' in r[k]
                            for k in ('summary','frozen')) for r in d182['roles']),'封板前哨分母、原时点或冻结页核对失败')
    fields182=['FD%03d'%n for n in [*range(214,221),224]]
    for field182 in fields182:
        require(fields[field182]=={'C03':'ok-null' if field182=='FD224' else 'missing'}
                and '/api/preseal' in tasks[field182]['独立验收对象'],'封板字段范围变化')
        fields[field182]={'C03':'ok'}
    file183,d183=receipt('pool183')
    checked183=d183['checked']
    codes183=[r['code'] for r in checked183]
    require(d183['originalLabel']=='09:30:47' and len(set(codes183))==len(codes183)==16
            and [(r['role'],r['width'],r['method']) for r in d183['rows']]==[
                ('edit',1440,'GET'),('edit',1440,'POST'),('edit',390,'GET'),('edit',390,'POST'),('view',390,'GET')]
            and all(r['opening']['code']==r['code'] and r['score']>=0 and r['reasons']
                    and r['opening']['price']>0 and r['opening']['amount']>0 and '非即时确认' in r['text']
                    and 1797816300000<=r['opening']['quoteAt']<=r['opening']['receivedAt']<=1797816534830 for r in checked183)
            and len({r['data']['stockSnapshotVersion'] for r in d183['rows']})==1,'竞价同批原始回执或双端不符')
    for r in d183['rows']:
        data=r['data']
        basis183=data['auctionEvidence']
        require(data['totalScanned']==4605 and data['count']==data['candidateCount']==16 and r['codes']==codes183
                and data['snapshotDay']=='20261221' and r['instant']==0
                and basis183['restoredTiming'] and basis183['verifiedLive'] is False
                and basis183['capturedAt']==1797816534830 and basis183['publishedAt']==1797816648005
                and basis183['publishedAt']<=data['stockSnapshotAt']<=data['asOf']<=r['at']
                and all(0<=data['asOf']-x['quoteAt']<=600000 for x in checked183)
                and all(data[k] is False for k in ('marketFrozen','boardFallback','freezeUnavailable','snapshotRetained'))
                and all(text in r['text'] for text in (data['note'],'范围回退 否','接口报告数量 16 只','收盘冻结 否',
                     '保留快照 否','归档缺失 否','2026-12-21','主动重算' if r['method']=='POST' else '读取结果')),
                '竞价读取、主动重算时点或实际回显不符')
    for k,old in [('FD196','ok-empty'),('FD197','missing'),('FD204','ok-null')]:
        require(fields[k]=={'C03':old},'竞价读取字段基线变化')
        fields[k]={'C03':'ok'}
    post183=['FD%03d'%i for i in range(205,214) if i!=209]
    require(all('POST /api/auction-resonance' in tasks[k]['独立验收对象'] for k in post183),'竞价写入字段编号不符')
    file184,d184=receipt('quant184')
    views184=d184['rows']
    sample184=views184[0]['items']
    require([(r['role'],r['width'],r['method']) for r in views184]==[
            ('edit',1440,'GET'),('edit',1440,'POST'),('edit',390,'GET'),('edit',390,'POST'),('view',390,'GET')]
            and len({r['data']['stockSnapshotVersion'] for r in views184})==1
            and len(sample184)==len(set(x['code'] for x in sample184))==50
            and any(x['historyScope']=='previous-settled-session' for x in sample184),'量化同批双端回执缺失')
    for r in views184:
        data=r['data']
        scan184=data['scanCoverage']
        require(scan184['receivedRows']==scan184['expectedListed']==5582 and data['priorArchiveUsed']>2000
                and data['totalScanned']==scan184['evaluated']>=2500 and data['count']>=len(sample184)
                and scan184['quoteUse']=='base-research-only' and data['completeForScope'] is False
                and data['stockSnapshotAt']<=data['asOf']<=r['at']<=scan184['baseResearchUntil']
                and data['snapshotDay']=='20261221' and data['board']=='all'
                and all(data[k] is False for k in ('marketFrozen','boardFallback','freezeUnavailable','snapshotRetained'))
                and all(v in r['text'] for v in [data['note'],'范围回退 否','接口报告数量 '+str(data['count'])+' 只',
                    '收盘冻结 否','保留快照 否','归档缺失 否','2026-12-21','主动重算' if r['method']=='POST' else '读取结果'])
                and all(x['price']>0 and x['quoteAt']<=data['stockSnapshotAt'] and x['hitIds']
                    and [h['id'] for h in x['hit'] if h['text']]==x['hitIds'] and
                    (x['historyScope']!='previous-settled-session' or
                     x['historyReceivedAt']<=x['quoteAt'] and x['historyThrough']=='2026-12-18' and
                     x['historySource'] in ('ths','tx','em') and not set(x['hitIds'])&{1,3,4}) for x in sample184),
                '量化双端样本命中依据、历史口径、时效或回显不符')
    post184=['FD%03d'%i for i in range(187,196) if i!=191]
    require(all('POST /api/quant-picks' in tasks[k]['独立验收对象'] for k in post184),'量化重算字段编号不符')
    file186,d186=receipt('quant186')
    require(d186['inputHash']==d184['inputHash'] and
            [(r['role'],r['width'],r['method']) for r in d186['rows']]==
            [(r['role'],r['width'],r['method']) for r in views184],'过期尾线剔除前后非同源')
    for r in d186['rows']:
        data186=r['data']
        c186=data186['scanCoverage']
        require(data186['stockSnapshotVersion']==views184[0]['data']['stockSnapshotVersion']
                and c186['receivedRows']==5582 and c186['excludedByPolicy']==2568
                and c186['invalidHistory']==4 and c186['missingHistory']==3
                and c186['evaluated']==data186['totalScanned']==3007 and data186['count']==403
                and data186['expiredTailsRemoved']==134 and not data186['completeForScope']
                and data186['stockSnapshotAt']<=data186['asOf']<=r['at']<=c186['baseResearchUntil']
                and data186['note'] in r['text'] and '剔除过期当日线' in r['text'] and r['instant']==0,
                '过期尾线剔除、行情口径或有效期不符')
    file185,d185=receipt('wash185')
    require([(r['width'],r['method']) for r in d185['rows']]==[(1440,'POST'),(1440,'GET'),(390,'POST'),(390,'GET')]
            and len({r['data']['stockSnapshotVersion'] for r in d185['rows']})==1,'洗盘双宽同批读写回执不符')
    for r in d185['rows']:
        data=r['data']
        coverage185=data['washCoverage']
        require(data['status']=='partial' and data['count'] is None and not data['items'] and data['completeForScope'] is False
                and coverage185['unjudged']==sum(coverage185['reasons'].values())>0
                and data['stockSnapshotAt']<=data['asOf']<=r['at']<=data['baseResearchUntil']
                and data['snapshotDay']=='20261221' and data['board']=='all'
                and (r['method']=='POST' or data['publishedOnly'] is True)
                and all(data[k] is False for k in ('marketFrozen','boardFallback','freezeUnavailable','snapshotRetained'))
                and all(v in r['text'] for v in [data['note'],'范围回退 否','接口报告数量 待核验','未判定',
                    '收盘冻结 否','保留快照 否','归档缺失 否','2026-12-21','主动重算' if r['method']=='POST' else '读取结果']),
                '洗盘双端供数不足或状态回显不符')
    require(fields['FD250']=={'C03':'ok-null'},'洗盘日期旧基线不符')
    fields['FD250']={'C03':'ok'}
    post185=['FD%03d'%i for i in range(253,259)]
    require(all('POST /api/wash-trend' in tasks[k]['独立验收对象'] for k in post185),'洗盘重算字段编号不符')
    file187,d187=receipt('matches187')
    v187=d187['paths']
    require([(r['role'],r['width']) for r in v187]==[('edit',1440),('view',390)]
            and all(v187[0][k]==v187[1][k] for k in ('snapshot','codes','digest','asOf','coverage'))
            and all(x['source']=='ths' and x['quoteSource']=='tencent' and x['adjust']=='qfq'
                    and x['historyReceivedAt']<=x['quoteAt']<=v187[0]['coverage']['stockSnapshotAt'] for x in d187['daily'])
            and len(d187['daily'])==7 and {x['code'] for x in d187['daily'] if x['close']==x['preClose']
                    and x['last']=='2026-12-18' and x['volume']>0}=={'600562','601619','603883'},'量化复权档或双身份快照不符')
    for r in v187:
        c187=r['coverage']
        require(r['aggregate'] and r['directory'] and len(set(r['codes']))==r['count']==429
                and r['pages']==[50]*8+[29] and r['signals']==430
                and c187['stockSnapshotAt']<=r['asOf']<=r['at']<=c187['baseResearchUntil']
                and c187['receivedRows']==5582 and c187['evaluated']==3011 and not c187['completeForScope']
                and all(t in r['text'] for t in [r['snapshot'],c187['stockSnapshotVersion'],'已评估 3011 只',
                    '规则排除 2567','日线校验未通过 4','条件5未参与判定','研究结果不代表即时交易信号'])
                and all(t in r['example'] for t in ['风险与观察','未收盘日线价','条件2','条件6','非当前行情']),
                '全部命中双路径、快照范围或风险说明缺失')
    file188,d188=receipt('paths188')
    editor188,seal188,viewer188,deny188=d188['paths']
    require([(r['role'],r['route']) for r in d188['paths']]==[('edit','auction'),('edit','preseal'),
            ('view','auction'),('view','preseal')] and deny188['denied'] and seal188['directory'] and seal188['aggregate']
            and seal188['data']['sourceRecheckPending'] and seal188['data']['sealedN']==36 and seal188['data']['preN']==6
            and seal188['data']['preRate']==16.7 and len(seal188['text'])==21
            and all('首封记录' in v and '不代表可成交' in v and '原信号 日期未知' not in v for v in seal188['text'].values())
            and sum('未确认提前发现' in v for v in seal188['text'].values())==15,'封板前哨原记录、提前发现排除或权限不符')
    for r in (editor188,viewer188):
        a188=r['data']
        require(r['aggregate'] and r['directory'] and a188['stockSnapshotVersion']==v187[0]['coverage']['stockSnapshotVersion']
                and set(r['text'])==set(editor188['text']) and len(r['text'])==a188['count']==a188['candidateCount']==16
                and a188['auctionEvidence']['capturedAt']==1797816534830
                and a188['screening']=={'policy':2004,'outside':1858,'unjudged':727}
                and sum(a188['screening'].values())+16==a188['totalScanned']==4605 and not a188['completeForScope']
                and all('非即时确认' in v and '评分依据不完整' in v and '未计分' in v and '风险与观察' in v
                    and '板块「未知」未进入' not in v for v in r['text'].values()),'竞价双路径依据、排除和风险不符')
    file189,d189=receipt('short189')
    require(d189['viewerDenied'] and d189['archiveUnchanged'] and [r['width'] for r in d189['rows']]==[1440,390]
            and d189['rows'][0]['data']['evidence']==d189['rows'][1]['data']['evidence'],'短线只读权限、原档或批次不符')
    for r in d189['rows']:
        result189=r['data']
        e189=result189['evidence']
        require(e189['priorDay']=='2026-12-18' and e189['day']=='2026-12-21'
                and e189['source']=='同花顺涨停聚焦' and e189['scope']=='同花顺沪深主板、创业板和科创板池'
                and e189['priorKnownAt']<=e189['receivedAt']<=result189['generatedAt']<=r['at']
                and len(set(e189['continued']))==8 and e189['priorCount']==50 and e189['currentCount']==53
                and result189['strongPositiveRate']==8/50 and result189['cycle']['stage']=='修复期'
                and not result189['candidates'] and result189['screening']['unjudged'] is None
                and result189['timing']['pass'] is None and result189['canTrade'] is result189['canNotify'] is False
                and all(v in r['text'] for v in [*e189['continued'],'连续 8 只','16.00%','修复期','入选数量待核验',
                    '未取得连续至今日的上证指数日线']),'短线读取不能以不同口径代替原档或以缺证作零值')
    file190,d190=receipt('limits190')
    rows190={r['code']:r for r in d190['rows']}
    require(len(rows190)==len(d190['rows'])==36 and d190['writtenAt']==1797820235877
            and [(r['role'],r['width'],r['route']) for r in d190['paths']]==[
                (role,w,path) for role,w in [('edit',1440),('view',390)] for path in ('directory','aggregate')],'涨停图谱批次或入口缺失')
    for path190 in d190['paths']:
        proof190=path190['proof']
        require(proof190==dict(tradeDate='2026-12-21',source='eastmoney',receivedAt=1797818154505,
                reported=36,selected=36,excluded=[],sourceDayProbed=False,wholeMarketCertified=False,canTrade=False,canNotify=False)
                and '09:55:54' in path190['summary'] and '来源待复核' in path190['summary']
                and path190['text'].keys()==rows190.keys(),'来源日期、权限或接收时间误报')
        for code190,row190 in rows190.items():
            text190=path190['text'][code190]
            seal190=row190['firstSeal']
            require(row190['receivedAt']==proof190['receivedAt'] and row190['sourceTradeDate'].replace('-','')=='20261221'
                    and '首封 '+':'.join((seal190[:2],seal190[2:4],seal190[4:])) in text190
                    and all(t in text190 for t in ('东方财富涨停池','09:55:54','不能证明当前仍封板'))
                    and '收盘记录' not in text190,'封板时刻、来源或风险证据不符')
    file191,d191=receipt('radar191')
    require(len(d191)==2,'雷达需保留两个实际截面')
    for frame191,(cut191,count191,size191,invalid191) in zip(d191,[(1797819946450,167,11,1),(None,245,13,2)]):
        require(frame191['unchanged'] and not frame191['pushCalls'] and frame191['cutoff']==cut191
                and frame191['publicRecords']==count191 and re.fullmatch('[0-9a-f]{64}',frame191['archiveSha256'])
                and [(r['role'],r['width']) for r in frame191['paths']]==[('edit',1440),('view',390)],'雷达时点、原档或角色错误')
        for path191 in frame191['paths']:
            seen191=path191['readings']
            require(len(seen191)==len(set(x['code'] for x in seen191))==size191 and path191['day']=='2026-12-21'
                    and sum(x['status']=='已失效' for x in seen191)==invalid191,'雷达恢复数量不符')
            for x191 in seen191:
                require(x191['sourceAt']<=x191['confirmedAt']<=path191['asOf'] and path191['asOf']-x191['sourceAt']>15000
                        and x191['status'] in ('已失效','原确认已过时') and x191['status'] in x191['visible']
                        and '当前有效价格 待核验' in x191['visible'] and '确认所用报价' in x191['visible'],'旧报价被当作有效')
                keys191={(h['id'],h['version']) for h in x191['rules']}
                require(len(keys191)==len(x191['rendered']) and all(any(a in t and b in t for t in x191['rendered'])
                        for a,b in keys191),'规则版本重复或漏显')
                if cut191 and x191['code'] in ('688023','688489'):
                    require(len(keys191)==2 and len(x191['groups'])==1 and x191['groups'][0]['ruleCount']==2
                            and len({(h['source'],h['quoteAt'],h['price']) for h in x191['rules']})==1,'同源同价未合并')
            require(not cut191 or {'688023','688489'}<={x['code'] for x in seen191},'缺少同时命中样本')
    file192,d192=receipt('radar192')
    require(fields['FD141']==dict.fromkeys(placements,'missing') and len(d192['result'])==4
            and {x['card'] for x in d192['result']}==placements and d192['day']=='2026-12-21'
            and d192['drops']==['missing','mixed','duplicate','mock','future','changed','day'] and not d192['pushCalls'],
            '雷达证据校验或卡片位置变动')
    require(d192['total']==len(d192['items'])==13 and '13 只' in d192['summary'] and
            [(x['code'],x['revision']) for x in d192['items']]==[(x['code'],x['revision']) for x in d191[1]['paths'][0]['readings']],
            '雷达核验与原档身份不一致')
    def radarClock192(t):
        sec=(t//1000+28800)%86400
        return f'{sec//3600:02}:{sec//60%60:02}:{sec%60:02}'
    for card192 in d192['result']:
        require(card192['fields']==[dict(route='/api/state',field='opportunityRadar.items[]',state='ok')]
                and len(card192['facts'])==14 and '13 只' in card192['facts'][0],'雷达原档未逐卡核对')
        for r192,line192 in zip(d192['items'],card192['facts'][1:]):
            require(r192['firstDiscoveredAt']<=r192['observedAt']<=d192['asOf'] and line192==r192['code']+
                    ' · 首次发现 '+radarClock192(r192['firstDiscoveredAt'])+' · 记录 '+radarClock192(r192['observedAt'])+
                    ' · 修订 '+str(r192['revision'])+' · '+{'invalid':'已失效','unknown':'待核验'}[r192['kind']],
                    '雷达原始时点、状态或证据修订不一致')
    fields['FD141']=dict.fromkeys(sorted(placements),'ok')
    proofs['FD141']=file192
    file193,d193=receipt('momentum193')
    require(not d193['pushCalls'] and [(r['role'],r['width'],r['method']) for r in d193['paths']]==[
        ('edit',1440,'GET'),('edit',1440,'POST'),('edit',390,'GET'),('edit',390,'POST'),('view',390,'GET')]
        and len({r['data']['stockSnapshotVersion'] for r in d193['paths']})==1,'盘中动量双端凭据不足')
    for path193 in d193['paths']:
        x193=path193['data']
        c193=x193['momentumScope']
        require(x193['snapshotDay']=='20261221' and c193['day']=='2026-12-21' and
                x193['stockSnapshotAt']==1797821418005 and 0<=x193['asOf']-x193['stockSnapshotAt']<=600000
                and x193['status']=='unavailable' and x193['count'] is x193['total'] is None and not x193['items']
                and not c193['zeroHitsVerified'] and c193['receivedRows']==c193['eligibleQuotes']==c193['expectedListed']==5582
                and [c193[k] for k in ('outsideRows','invalidQuote','policyExcluded','outsideBoard','inScope','ruleExcluded',
                     'undetermined','missingSpeed','qualified')]==[0,0,196,963,4423,4259,164,164,0]
                and all(x193[k] is False for k in ('boardFallback','marketFrozen','freezeUnavailable','snapshotRetained'))
                and all(t in path193['receipt'] for t in (x193['note'],'范围回退 否','接口报告数量 待核验','收盘冻结 否',
                     '保留快照 否','归档缺失 否','2026-12-21','主动重算' if path193['method']=='POST' else '读取结果'))
                and all(t in path193['summary'] for t in ('10:50:18','条件排除 4259','未判定 164','缺原生涨速 164')),
                '盘中动量缺证不能认定零命中，日期、排除与范围必须逐值核对')
    require(fields['FD233']=={'C03':'ok-null'},'盘中动量日期基线变化')
    fields['FD233']={'C03':'ok'}
    post193=['FD236','FD237','FD239','FD240','FD241','FD242']
    require(all('POST /api/intraday-strong' in tasks[k]['独立验收对象'] for k in post193),'盘中动量重算原号不符')
    file194,d194=receipt('queue194')
    require(not d194['live'] and not d194['pushCalls'] and d194['originalRoots']==13 and d194['inputRows']==5582
            and d194['receivedAt']==1797822018697 and 15000<d194['startedAt']-d194['receivedAt']<600000 and
            d194['agesAtPublication']==dict(min=2697,max=87697,median=12697,base=5582,instant=2900,sources=['tencent']),
            '雷达批次、时效或用途不符')
    pending194=[r['work']['pending'] for r in d194['reads']]
    require(pending194[0]>0 and pending194[-1]==0 and sorted(pending194,reverse=True)==pending194,'队列未收敛')
    for sample194 in d194['reads']:
        c194=sample194['publicationCoverage']
        b194=c194['branches']
        require(c194['snapshotVersion']==d194['snapshot'] and c194['receivedAt']==d194['receivedAt']
                and c194['rosterSha256']==d193['paths'][0]['data']['momentumScope']['rosterHash']
                and c194['listed']==c194['receivedListed']==5582 and not c194['allRulesCertified']
                and not c194['canTrade'] and not c194['fullMarketCertified']
                and c194['evaluatedListed']==5582-sample194['work']['pending']==b194['checked']+b194['notChecked']+b194['missing']
                and b194['withMatch']<=b194['checked'],'公开扫描统计与名册、队列不符')
        sub194=sample194['lastBatch']
        if sub194:
            require(sub194['qualified']==0 and sub194['received']==sub194['ruleExecution']['baseOnly']
                    and len(sub194['ruleExecution']['rules'])==5,'基础筛选与即时计数混用')
    require(b194==dict(checked=129,notChecked=5453,missing=0,withMatch=32)
            and [(x['role'],x['width']) for x in d194['panels']]==[('edit',1440),('view',390)]
            and all('129/5582' in x['progress'] and '仅基础筛选' in x['example'] and
                all(t in x['coverage'] for t in ('历史进度','至少一条匹配 32','均未检查 5453','待处理 0',
                    '入口筛选实算覆盖 5582/5582',d194['snapshot'][:12])) for x in d194['panels']),'雷达双端逐层统计证据不足')
    file195,d195=receipt('patterns195')
    start195,end195=[x['publicationCoverage'] for x in d195['reads']]
    p195=end195['patternExecution']
    require(not d195['live'] and not d195['pushCalls'] and d195['originalRoots']==13 and
            d195['receivedAt']==1797822616553 and 15000<d195['startedAt']-d195['receivedAt']<600000 and
            start195['counts']['pending']>0 and 'patternExecution' not in start195 and
            all(x['snapshotVersion']==d195['snapshot'] and x['rosterSha256']==end195['rosterSha256']
                for x in [start195,end195,d195['before']]) and not end195['counts']['pending']
            and d195['before']['patternExecution']['adjustedHistory']['evaluated']==77
            and end195['listed']==end195['evaluatedListed']==p195['evaluated']==5582 and not p195['reused']
            and p195['scope']=='original-listed-publication-pattern-execution'
            and not any(p195[k] for k in ('canNotify','canTrade','verifiedLive'))
            and p195['adjustedHistory']==dict(priceBasis='qfq',evaluated=143,reused=0,earliestEnd='2026-12-18',latestEnd='2026-12-18'),
            '六形态原批次、用途或日线窗口不符')
    require([(r['id'],r['matched'],r['checkedNoHit']) for r in p195['patterns']]==[
        ('research/n-reversal',0,143),('fourteen/volume-left-peak',2,137),('fourteen/ma-glue-break',26,113),
        ('research/web-box-break-close',0,143),('research/old-duck-head',0,137),('analysis/strong-trend-shape',34,105)]
        and all(r['matched']+r['checkedNoHit']+r['notChecked']==5582 and
                r['notChecked']==sum(v['evaluated'] for v in r['missingReasons']) for r in p195['patterns']),
        '六形态结果或缺项不守恒')
    for pair195 in [d195['panels'],d195['quant']]:
        require([(x['role'],x['width']) for x in pair195]==[('edit',1440),('view',390)],'缺双端证据')
    for panel195,q195 in zip(d195['panels'],d195['quant']):
        t195=panel195['coverage'].split('上次公开子批')[0]
        require('与量化六条件分开统计' in t195 and '前复权日线 · 实算 143 只' in t195
                and all(f"实算 命中 {r['matched']} / 未命中 {r['checkedNoHit']} / 未检查 {r['notChecked']}" in t195 for r in p195['patterns']),
                '页面未分列本批形态识别结果')
        c195=q195['coverage']
        require(c195['stockSnapshotVersion']==d195['snapshot'] and c195['rosterHash']==end195['rosterSha256']
                and c195['evaluated']==3026 and c195['rule5']=='not-evaluated' and not c195['fullMarketCertified']
                and '条件5未参与判定' in q195['text'] and q195['digest']==d195['quant'][0]['digest']
                and len(set(q195['codes']))==sum(q195['pages'])==q195['count']==366 and q195['signals']==367,
                '量化独立入口与同批证据不符')
    file196,d196=receipt('receiver196')
    require(d196['unchanged'] and not d196['pushCalls'] and d196['publicRecords']==d191[-1]['publicRecords']
            and [(r['role'],r['width'],r['revision']) for r in d196['paths']]==[('view',390,1),('edit',1440,2)],
            '原雷达接收后端或角色证据不符')
    for idx196,r196 in enumerate(d196['paths']):
        mark196=r196['mark']
        require(r196['day']=='2026-12-21' and r196['total']==13 and r196['unread']==12 and r196['conflict']==409
                and r196['readAfterReload'] and r196['separate']==[p['code'] for p in d196['paths'][:idx196]]
                and r196['code'] not in r196['separate'] and re.fullmatch('[a-f0-9]{64}',mark196['id'])
                and mark196['version']==mark196['id']+':'+str(2+idx196),'已读与角色、版本、重载证据不符')
    file197,d197=receipt('rank197')
    for key197,at197,expired197,count197,eval197 in [('older',1797822616553,5582,None,0),('later',1797823236973,0,362,3026)]:
        stage197=d197[key197]
        require(not stage197['pushCalls'] and not stage197['live'] and not stage197['clockAdjusted'] and
                [(p['role'],p['width']) for p in stage197['paths']]==[('view',390),('edit',1440)],'量化原时点双端证据缺失')
        for x197 in stage197['paths']:
            c197=x197['coverage']
            require(c197['receivedRows']==5582 and c197['invalidBatchClock']==0 and c197['stockSnapshotAt']==at197
                    and c197['evaluated']==eval197 and x197['count']==count197 and x197['expired']==expired197
                    and x197['oldest']<=x197['newest']<=at197<=x197['at'] and not c197['completeForScope'],
                    '原批次行情与量化结果不符')
            if expired197:
                require(x197['at']-x197['newest']>600000 and c197['invalidQuote']==5582 and
                        '暂无可判定的量化样本' in x197['status'] and c197['stockSnapshotVersion']==d195['snapshot'],'过期报价误入排名')
            else:
                require(x197['at']<=c197['baseResearchUntil']==x197['oldest']+600000 and not c197['canTrade']
                        and not c197['canNotify'] and '报价或接收时点与批次不符 0 只' in x197['status'],'基础排名期限或权限异常')
    for section197 in ['expiry','aggregate']:
        r197=d197[section197]
        require(not r197['clockAdjusted'] and not r197['live'] and not r197['pushCalls'] and
                [(x['role'],x['width']) for x in r197['paths']]==[('edit',1440),('view',390)],'到期验证角色不符')
        for x197 in r197['paths']:
            expiry197=c197['baseResearchUntil']
            if section197=='expiry':
                require(x197['coverage']['stockSnapshotVersion']==c197['stockSnapshotVersion']
                        and x197['coverage']['baseResearchUntil']==expiry197 and x197['count']==362
                        and x197['seen']<=expiry197<x197['changedAt'] and '已到期' in x197['after']
                        and '不可用于即时确认' in x197['first'] and not x197['complete']
                        and '扫描范围未齐' in x197['detail'],'双端范围或到期标记缺失')
            else:
                require(r197['deadline']==expiry197 and r197['snapshot']==c197['stockSnapshotVersion']
                        and x197['before']>0 and x197['after']==0 and x197['seen']<=expiry197<x197['seenAfter']
                        and '已移出当前汇总' in x197['note'] and x197['label']==x197['retained'],'聚合到期后错误保留或切换来源')
    file198,d198=receipt('pool198')
    movement198=d198['replay']
    require(not d198['live'] and not d198['pushCalls'] and d198['snapshot']==c197['stockSnapshotVersion']
            and movement198['snapshot']==d198['snapshot'] and not movement198['live']
            and movement198['replayAt']==c197['stockSnapshotAt'] and movement198['received']==5582
            and movement198['candidates']==3030 and movement198['fresh']==617 and movement198['additionalBaselines']==573
            and len(movement198['samples'])==8 and all(x['through']=='2026-12-18' and
            x['at']<=x['quoteAt']<=movement198['replayAt']<=x['quoteAt']+15000 for x in movement198['samples']),
            '三日异动历史基准、时点或用途不符')
    m198=d198['coverage']
    require(m198['receivedRows']==5582 and m198['eligible']==3030==m198['evaluated']+m198['missingHistory']
            and m198['excludedRows']==2552 and m198['evaluated']==61 and m198['reportedHits']==11
            and [(p['role'],p['width']) for p in d198['paths']]==[('edit',1440),('view',390)],
            '原异动扫描口径或角色缺失')
    for path198 in d198['paths']:
        require([r['source'] for r in path198['movement']]==['directory','aggregate'] and
                all(r['lines']==d198['paths'][0]['movement'][0]['lines'] and len(r['lines'])==11 and
                    all('临近门槛' in t and '起点' in t and '日线末值' in t and '确认' in t for t in r['lines'])
                    for r in path198['movement']),'目录或聚合原始异动依据缺失')
        rows198=path198['rules']
        require(len(rows198)==len({r['code'] for r in rows198})==30 and path198['cardCount']==12 and
                '未留存明细 27 只' in path198['summary'] and
                [sum(r['verdict']==v for r in rows198) for v in ('pass','unknown','fail')]==[16,13,1],
                '十四条件原始清单、未判或排除不符')
        for row198 in rows198:
            lines198=d198['lines'][row198['code']]
            require(len(lines198)==14 and all(t.startswith(str(i)+' · ') for i,t in enumerate(lines198,1))
                    and hashlib.sha256(json.dumps(lines198).encode()).hexdigest()==row198['digest']
                    and (row198['verdict']!='fail' or '4连板' in lines198[10]),'十四条件逐条读屏凭据不符')
    file215,d215=receipt('rule215')
    r215=d215['publication']
    require(d215['sha256']==d198['hash'] and d215['live'] is False and d215['anonymousDenied']
            and not d215['pushCalls'] and d215['poolAttribution'] is None
            and [(x['role'],x['width'],x['verified'],x['items']) for x in d215['paths']]==[('edit',1440,16,224),('view',390,16,224)]
            and r215['day']==d198['rules']['date'] and r215['reported']==d198['rules']['count']
            and all(r215[k]==d198['rules'][k] for k in ('evaluatedAt','candidates','evaluated','undecided','withoutInputs'))
            and r215['source']=='myrules' and r215['strategy']=='rule14' and r215['retained']==30
            and all(r215[k] is False for k in ('canTrade','canTrain','canNotify'))
            and [r['code'] for r in r215['passed']]==[r['code'] for r in rows198 if r['verdict']=='pass'],
            'RT052 原始十四条件批次、权限或范围异常')
    for item215 in r215['passed']:
        lines215=d198['lines'][item215['code']]
        require(item215['hits']==sum(' · 命中 · ' in line for line in lines215)
                and item215['known']==sum(' · 缺数未判 · ' not in line for line in lines215),
                'RT052 原判分子或可判分母与原明细不一致')
    file224,d224=receipt('rule224')
    require(d224['sha256']=='c7c3f5c860a68a37a290c6b61ef2973c1cbb3179137c34b3e59f9b89bd55047a'
        and d224['live'] is False and d224['anonymousDenied'] and d224['pushCalls']==0 and d224['poolAttribution'] is None
        and d224['paths']==[dict(role=r,width=w,verified=0,unresolved=1,pending=59,excluded=0,items=14)
                            for r,w in [('edit',1440),('view',390)]]
        and d224['publication']==dict(source='myrules',strategy='rule14',evaluatorVersion='v6-fourteen-native-2',
            day='2026-12-21',evaluatedAt=1797832765956,minHits=6,candidates=59,withoutInputs=58,evaluated=1,
            undecided=1,reported=0,retained=1,passed=[],unresolved=[dict(code='002583',missing=[6,7,8,12,14])],
            canTrade=False,canNotify=False,canTrain=False),'十四条件缺数不得判为排除或归入精选池')
    file225,d225=receipt('inputs225')
    r225=d225['publication']
    h225=d225['history']
    require(d225['rawHash']=='c557dd7d79afb9dee44b39c225a40f6e507c22bb074845cd7d4e3efac49c5df4'
        and d225['live'] is False and d225['pushCalls']==0 and d225['overlappingPosts']==4 and d225['scans']==1
        and d225['roles']==['edit','view'] and d225['itemsPerPage']==434
        and r225['source']=='myrules' and r225['day']=='2026-12-21' and r225['evaluatedAt']==1797834216586
        and r225['candidates']==59 and r225['evaluated']==r225['retained']==len(h225)==31
        and r225['withoutInputs']==len(r225['inputGaps'])==28 and r225['undecided']==len(r225['unresolved'])==27
        and r225['reported']==4 and r225['minHits']==6 and all(r225[k] is False for k in ('canTrade','canNotify','canTrain'))
        and r225['passed']==[dict(code=c,hits=6,known=8) for c in ('300674','600571','603232','688225')]
        and len({r['code'] for r in h225+r225['inputGaps']})==59
        and {r['code'] for r in h225}=={r['code'] for r in r225['passed']+r225['unresolved']}
        and all(r['src']=='tx' and r['bars']>=60 and 0<r['at']<=r225['evaluatedAt']
                and re.fullmatch('[a-f0-9]{64}',r['hash']) for r in h225)
        and collections.Counter(r['reason'] for r in r225['inputGaps'])==d225['reasons']==dict(held=26,session=1,absent=1),
        '重叠请求、日线来源、十四条件分母或缺口不符')
    file226,d226=receipt('groups226')
    r226=d226['publication']
    by225={r['code']:r for r in r225['passed']}
    unknown225={r['code']:r['missing'] for r in r225['unresolved']}
    supported=set(d226['supported'])
    require(d226['historyFrom']==file225 and d226['rawHash']==d225['rawHash']
        and d226['roles']==d225['roles'] and d226['live'] is False and not d226['pushCalls']
        and d226['overlappingPosts']==4 and d226['scans']==1 and d226['itemsPerPage']==434
        and len(supported)==len(d226['supported'])==24 and supported<={r['code'] for r in h225}
        and r226['sectorArchive']==dict(source='em',scope='restored-limit-up-sectors',tradeDate='2026-12-21',
            receivedAt=1797832346258,capturedAt=1797834200047,records=79,canTrade=False,canNotify=False,canTrain=False)
        and all(r226[k]==r225[k] for k in r225 if k not in {'evaluatedAt','passed','reported','undecided','unresolved'})
        and r226['evaluatedAt']==1797834215620 and len(r226['passed'])==r226['reported']==11
        and len(r226['unresolved'])==r226['undecided']==20
        and {r['code'] for r in r226['passed']+r226['unresolved']}=={r['code'] for r in h225}
        and all(r['missing']==[n for n in unknown225[r['code']] if n!=5 or r['code'] not in supported] for r in r226['unresolved'])
        and all((r['hits']==by225[r['code']]['hits']+int(r['code'] in supported)
                 and r['known']==by225[r['code']]['known']+int(r['code'] in supported))
                if r['code'] in by225 else (r['code'] in supported and 5 in unknown225[r['code']] and r['hits']==6
                    and r['known']==15-len(unknown225[r['code']])) for r in r226['passed']),
        '归档板块时点、原始证券、第五条独立计数或缺项变动不符')
    export_file,export_check=receipt('export-reconciliation')
    require(export_check['commit']=='777e174b5ebb20325fc571608c058d65216833ae'
            and [export_check[k] for k in ('cards','routes','reads','writes','writeTasks','indexed')]==[40,68,297,118,87,373]
            and export_check['cumulative']==270 and export_check['single']==224
            and sum(export_check['gaps'].values())==46 and export_check['gaps']['C03']==18
            and export_check['routeGaps']==['RT004','RT008','RT067','RT081','RT100'],'验收导出基线不符')
    file199,d199=receipt('auction199')
    counts199={r['code']:len((r['ticks'] or {}).get('bars',[])) for r in d199['rows']}
    require(d199['total']==43 and not d199['finalOutcomeVerified'] and sorted(counts199.values())==[0,9,9]+[11]*8
            and all(r['date']=='20261221' and r['auctionSignalEvidence']['recordedAt']<=d199['roles']['edit']['at']
                    for r in d199['rows']) and all(x['width']==w and x['unchanged'] and x['pending'] and x['counts']==counts199
                    for x,w in [(d199['roles']['edit'],1440),(d199['roles']['view'],390)]),'竞价分时原档与双端回读不符')
    frozen_file,frozen_auction=receipt('frozen-auction')
    switched_file,switched_auction=receipt('frozen-auction-switch')
    next_bar_file,next_bar=receipt('auction-next-bar')
    for auction_entry_record in (frozen_auction,switched_auction):
        require(auction_entry_record['pendingOnly'] and auction_entry_record['sourceHash']==hashlib.sha256((DOCS/file199).read_bytes()).hexdigest()
                and [(v['route'],v['width'],v['role']) for v in auction_entry_record['views']]==[('/',1440,'edit'),('/m',390,'view')],
                '竞价冻结入口归属不符')
    require(all(v['counts']=={k:n or None for k,n in counts199.items()} for v in frozen_auction['views'])
            and all(v['delayed']=='603069' and v['selected']=='002617' and v['mismatchedSignalRejected']
                    for v in switched_auction['views']),'竞价原档分钟数或迟到回执隔离不符')
    require(next_bar['sourceHash']==receipt('history-window')[1]['sha256'] and next_bar['code']=='600036'
            and not next_bar['auctionSignal'] and next_bar['signalDay']=='2026-12-18' and next_bar['signalClose']==42.78
            and [r['role'] for r in next_bar['receipts']]==['edit','view']
            and all(b['available'] and b['date']=='20261221' and [b[k] for k in ('open','high','low','close')]==[42.75,43.13,42.52,42.52]
                    and abs(b['pct']-(42.52/42.78-1)*100)<1e-9 for b in (r['result'] for r in next_bar['receipts'])),
            '次交易日原始日线或信号日收盘口径不符')
    file200,d200=receipt('momentum200')
    require(not d200['live'] and not d200['pushCalls'] and len(d200['paths'])==len(d193['paths'])
            and len({r['code'] for r in d200['pendingInputs']})==len(d200['pendingInputs'])==164
            and all(r['missing']==['speed'] and r['quoteAt']<=r['receivedAt']<=d200['replayAt']
                    and r['quoteSource']=='tencent' for r in d200['pendingInputs']),'动量逐股原始缺项不符')
    for old,new in zip(d193['paths'],d200['paths']):
        c200=new['data']['momentumScope']
        require(all(old[k]==new[k] for k in ('role','method','width')) and new['data']['count'] is None
                and old['data']['stockSnapshotVersion']==new['data']['stockSnapshotVersion']
                and new['data']['stockSnapshotAt']==d200['replayAt'] and c200['validUntil']==1797821946000
                and all(c200[k]==v for k,v in old['data']['momentumScope'].items())
                and c200['excludedBy']==dict(pct=3194,speed=0,turnover=786,amount=270,floatCap=9),
                '动量原批次排除、未判或过期时点不符')
    file201,d201=receipt('followup201')
    require(len(d201['batches'])==3 and not d201['completeMinutePath'] and
            d201['scope']=='historical-snapshot-comparisons-only','竞价后续观察边界不符')
    for window201,(below201,above201,flat201) in zip(d201['batches'],[(10,9,5),(16,22,4),(10,29,3)]):
        pts201=window201['points']
        require(not window201['live'] and not window201['verifiedOutcome'] and not window201['pushCalls']
                and window201['hashes']['auction_log.json']==d199['archiveHash'] and len(pts201)==below201+above201+flat201
                and [(x['role'],x['width']) for x in window201['roles']]==[('edit',1440),('view',390)]
                and all(x['counts']['below']==below201 and x['counts']['above']==above201 and x['counts']['flat']==flat201
                  and x['counts']['opening-required']==1 and sum(x['counts'].values())==43 for x in window201['roles'])
                and sum('matchedPrint' in x for x in pts201.values())==6 and all(
                  x['code']==k and x['source']=='tencent' and not x['canNotify'] and not x['canTrade'] and x['researchOnly']
                  and x['quoteAt']<=x['receivedAt']<=x['publishedAt']==window201['at']
                  and x['availableAt']==max(window201['at'],x.get('matchedPrint',{}).get('knownAt',0))
                  and x['snapshotVersion']==window201['version'] and abs((x['price']-x['open'])*100/x['open']-x['fromOpenPct'])<0.00000051
                  for k,x in pts201.items()),'竞价后续原始快照及逐股时点不符')
    require(d201['batches'][0]['points']['000888']['availableAt']>d201['batches'][0]['at'],
            '迟到的逐笔成交不能前移至开盘时点')
    file202,d202=receipt('radar202')
    c202=d202['coverage']
    require(not d202['live'] and not d202['pushCalls'] and d202['archivedRoots']==d194['originalRoots']
            and d202['replayAt']==d194['receivedAt']+300000
            and all(c202[k]==d194['reads'][-1]['publicationCoverage'][k] for k in
              ('day','receivedAt','snapshotVersion','rosterSha256','listed','counts','branches','processedListed','evaluatedListed'))
            and not c202['fullMarketCertified'] and not c202['canTrade']
            and [(x['role'],x['width']) for x in d202['paths']]==[('edit',1440),('view',390)],'雷达队列复用的原批次与实际日志不一致')
    for path202 in d202['paths']:
        frames202=path202['states']
        require(len(frames202)>=2 and all(x['version']==d194['snapshot'] and len(x['levels'])==2
                and all(0<=n<=5582 and limit==5582 for n,limit in x['levels']) for x in frames202)
                and any('处理中' in x['queue'] and x['levels'][1][0]<5582 for x in frames202)
                and all(a['levels'][1][0]<=b['levels'][1][0] for a,b in zip(frames202,frames202[1:]))
                and '待处理已清空' in frames202[-1]['queue'] and frames202[-1]['levels']==[[5582,5582]]*2
                and any('仅基础筛选' in line for line in frames202[-1]['lines'])
                and any(d194['snapshot'][:12] in line and '已处理 5582/5582' in line for line in frames202[-1]['lines']),
                '未取得同页公开运行事件与处理前后读屏')
    file203,d203=receipt('family203')
    pairs203={x['digest']:x for x in d203['retained']}
    require(len(pairs203)==17 and len(set(x['code'] for x in pairs203.values()))==9 and
            not d203['live'] and not d203['pushCalls'] and all(len(x['rules'])==2 and
              {r['id'] for r in x['rules']}=={'native/涨停','radar/limit-observation'} and
              len({(r['price'],r['source'],r['quoteAt'],r['version']) for r in x['rules']})==1
              for x in pairs203.values()),'雷达同股同价原规则不符')
    require([(x['role'],x['width']) for x in d203['paths']]==[('edit',1440),('view',390)] and
            all({x['code'] for x in p['evidence']}=={'601595','605289'} and all(
              pairs203[x['digest']]['recordedAt']<=d203['cutoff'] and '1 类策略 · 同类不重复计票' in x['display']
              and all(x[k]==pairs203[x['digest']][k] for k in ['rules','revision','code'])
              for x in p['evidence']) for p in d203['paths']),'原雷达同类分组与双端复核不符')
    file205,d205=receipt('scope205')
    require(d205['day']=='2026-12-21' and d205['records']==936 and d205['unchanged']
            and not d205['live'] and not d205['pushCalls'] and re.fullmatch('[a-f0-9]{64}',d205['digest'])
            and [(p['role'],p['width']) for p in d205['paths']]==[('edit',1440),('view',390)],
            '雷达两端真实记录及只读范围不符')
    for path205 in d205['paths']:
        require(path205['original']!=path205['active'] and all(
                 re.fullmatch('live-signal-v3:complete:[a-f0-9]{64}',path205[k]) for k in ('active','original'))
                and path205['prior']=='2026-12-18' and path205['priorRows']==0 and path205['holiday']==400 and path205['lateRejected']
                and len(path205['rows'])==len({r['code'] for r in path205['rows']})==34 and
                all(re.fullmatch('[a-f0-9]{64}',r['root']) and r['revision']>0 for r in path205['rows'])
                and all(path205[k]==d205['paths'][0][k] for k in ('active','original','rows')),
                '雷达日期隔离、原版本及运行版本读回不符')
    file210,d210=receipt('privacy210')
    require(d210['snapshot']==c197['stockSnapshotVersion'] and d210['live'] is False
            and d210['unchanged'] and not d210['pushCalls'] and d210['watchPolicy']=='isolated-previous-close'
            and [(r['code'],r['mixed']) for r in d210['rows']]==[('603926',True),('603900',False)]
            and all(0<=r['ts']-r['quoteAt']<=15000 and r['price']>r['previous']>0 for r in d210['rows'])
            and len({r[k] for r in d210['rows'] for k in ('root','state') if re.fullmatch('[0-9a-f]{64}',r[k])})==4
            and [(r['role'],r['width'],r['current'],r['history'],r['mixed'],r['privateOnly'],r['privateIds'])
                 for r in d210['paths']]==[('edit',1440,35,35,['private','public'],True,4),
                                          ('view',390,34,34,['public'],False,0)],'雷达公开与个人条件分离不符')
    observed_file,observed_picks=receipt('ranked-observations')
    require(observed_picks['day']=='2026-12-21' and observed_picks['total']==86
            and observed_picks['reportSHA256']=='9558f18da44ef124f234e7932db2a3a16bd90973bc93f79edf70e24b87c4d33f'
            and observed_picks['codes']==['002045','000573','002583'] and not observed_picks['notifications']
            and [(v['width'],v['role'],v['entry']) for v in observed_picks['views']]==[(1440,'edit','/'),(390,'view','/m')]
            and all(v['cleared'] and v['selected'] is None and v['focused'] is None
                    and [line.split()[0] for line in v['lines']]==observed_picks['codes']
                    and all('同花顺涨停聚焦' in line and '首封' in line and '回撤' in line for line in v['lines'])
                    for v in observed_picks['views']),'系统精选与收盘观察必须分开，缺原批次不得显示零入选')
    site_file,site=receipt('isolated-entry')
    portal=site['portal']
    require(site['revision']=='165e3820149877acedb0afb48b13a6391da6fbbd'
            and site['packageHash']=='2a6ad1f2693610e1d3f5c94ec0b63fd0ae228bedd0edf301eb88a3683e06e429'
            and site['productionTouched'] is False and portal['anonymousLocked'] and portal['nonLoopback']
            and portal['allowedOrigin']==200 and portal['foreignOrigin']==403 and not portal['ownerSessionTested']
            and portal['assets']['/']==portal['assets']['/m']==portal['assets']['/nova/tianshu.html']
            and [(v['entry'],v['width'],v['firstRun']) for v in site['views']]==[('/',1440,True),('/m',390,False)]
            and all(v['returned'] and v['code']=='600797' and v['day']=='2026-12-21' and v['price']==9.45
                    and v['receipt']=='be4f3e324ad135374e84f0c41ce0cf1366fcef149f0149a5bbcc60903d485fcc'
                    and v['snapshot']=='bec29fb45c21c39f33df5a02' and v['risk']
                    and [r['state'] for r in v['reasons']]==['miss','hit','miss','miss','unknown','miss']
                    and v['hits']==[dict(id='2',text=v['reasons'][1]['reason'])] for v in site['views']),
            '隔离入口、换包登录或收盘命中链路不完整')
    batch={}
    upgrade_file,upgrade=receipt('upgrade-replay')
    old,new=upgrade['packages']
    require(upgrade['baseline']=='fayo-1149-close-partial.json' and
            upgrade['baselineHash']==hashlib.sha256((DOCS/upgrade['baseline']).read_bytes()).hexdigest()
            and old['sha']!=new['sha'] and old['sha256']!=new['sha256']
            and old['snapshot']==new['snapshot'] and old['replaySha256']==new['replaySha256']
            and old['permissions']==new['permissions'] and new['permissions']['edit']['privateSettingsVisible']
            and not new['permissions']['view']['privateSettingsVisible']
            and len(new['permissions']['view']['deniedRecomputations'])==4
            and not upgrade['completeForScope'] and len(upgrade['views'])==4
            and {(v['role'],v['width'],v['kind'],v['checked']) for v in upgrade['views']}==
                {(role,width,kind,total) for role,width in [('edit',1440),('view',390)]
                  for kind,total in [('matches',13),('scores',25)]},'升级候选业务或权限回归不一致')
    chain_file,chain=receipt('update-chain')
    first,rollback,last=chain['steps']
    require(chain['controllerSHA256']=='32b380aaa7b3178c4986cd10784b962f3090797dad0ef84a3e8e37a14f884690'
            and not chain['windows'] and not chain['production'] and first['from']==chain['initial']
            and first['attempt']==rollback['from']==last['from']==rollback['receipt']['installedSha']
            and rollback['attempt']==last['attempt'] and rollback['phase']=='rolled-back'
            and rollback['receipt']['code']=='exercise-failure' and rollback['receipt']['rollback']=='restored-previous-executable'
            and len({x['privateHash'] for x in chain['steps']})==1
            and all(x['healthy'] and x['served']==410 and x['historyCount']==27 for x in chain['steps'])
            and {'config.json','paper.json','learn_history.json','stats.json'}<=set(chain['privateFiles']),
            '连续更新失败恢复、资源或历史缓存不符')
    for step in (first,last):
        record=step['receipt']
        _,replayed=receipt('upgrade-'+step['attempt'][:8])
        a,b=replayed['packages']
        require(step['phase']=='completed' and record['backupVerified'] and record['restoreRehearsed']
                and record['previousSha']==step['from']==a['sha'] and record['installedSha']==step['attempt']==b['sha']
                and record['packageHash']==b['sha256'] and a['replaySha256']==b['replaySha256']
                and a['permissions']==b['permissions'] and replayed['baselineHash']==upgrade['baselineHash'],
                '连续更新版本记录或行情回放不符')
    for ids,file,reason in [
        (['SYS34'],chain_file,'隔离本机三版本连续更新，第二次切换验后注入失败回退并重试。原启动器、版本回执、双入口及 410 项资源、私有状态和 27 份真实日线逐次核对。非生产或 Windows 实机。'),
        (['SYS32'],upgrade_file,'相邻候选包逐文件验源后隔离启动，按同批原件核对界面、字段、六条件和评分接口。仅原历史样本，未作全套最终回归。'),
        (['SITE05'],site_file,'私有端口已核对非回环入口与来源拒绝。实际包双目录验证首次设置、重启登录、命中六项依据、K 线和返回。未使用云端用户身份，未签外部现场。'),
        (['R10'],file210,'同日原始行情与公开档案，隔离自选按昨收设置条件。双角色核对当前和查档，编辑端 35 只、查看端 34 只。同股双来源与仅私密股分离，四个私密原号均未向查看端输出。未发通知，非自然盘中实测。'),
        (['R06','R09'],file205,'双身份读取原公开档案 936 条、34 只，分页核对留档和运行策略版本不同，旧版不作当前确认。交易日切换、周末拒绝、返回原页和迟到回包隔离实测。未计盘中八项。'),
        (['R14','R15'],file202,'承接原盘中队列与 13 只含信号档案，双端在同页通过原事件流观察处理中和清空，分列入口实算、规则核对和处理数量。历史批次重读，未计即时确认、盘中八项或通知送达。'),
        (['POOL08'],file198,'双角色目录和聚合实操，核对原扫描 5582 行、61 只实评及 11 条历史异动依据与风险，2969 只缺日线未作排除。回放补基准不计实时信号。'),
        (['EV02'],file198,'承接收盘逐条核验，双端另核同日盘中原档 30 只各 14 条，16 只通过、13 只待判、002045 四连板排除。原快照另有 27 只无明细，不倒填。'),
        (['MD29'],file197,'按接收时点和报价原时钟在读盘及排名前拦截。双端同日两批各 5582 行，旧批全过期显示未知，新批实评 3026 只、362 只命中，自然到期退出汇总。无时钟拒绝另见定向边界测试。'),
        (['R11'],file196,'245 条原雷达公开记录恢复，双端操作两只不同证券，按信号版本核对已读写入、回读、页面重载、角色隔离及旧版拒绝。未写原档，未验证私密信号。'),
        (['EV01','R13'],file195,'同批 5582 只雷达原队列及 13 只公开信号原档，双端独立核对六形态与量化六条件。143 只有日线，短窗分列。量化 366 只、367 条，条件5未判，不计即时信号。'),
        (['R03','R04','R12'],file194,'真实同日名册及含信号原档，保留时点重读 5582 行，原队列与双端公开统计核对。129 只至少检查一条，32 只有匹配，未计即时确认。'),
        (['FD233',*post193],file193,'盘中动量同批读取、主动重算核对日期、范围回退、说明及冻结状态。未判定 164 只，名单、命中数及当前报价未计完成。'),
        (['R05','R08'],file191,'按两个真实原档截面恢复，编辑及查看核对过期与失效、策略明细去重。688023 和 688489 各两规则共用单条报价，未计独立验证。未发送通知。'),
        (['POOL19'],file190,'涨停图谱目录及聚合入口两身份核对东财原批 36 只、排除 0、首封时刻与风险。仅核对接收时记录，未宣称当前仍封板。'),
        (['FN008'],file189,'短线速览双宽编辑实读并核对同花顺连续封板 8/50、当期 53、修复期、指数和名单缺证提示。查看端被拒。仅确认读操作，短线信号及名单另计。'),
        (['POOL03'],file188,'竞价双身份双路径同批 16 只逐只开盘证据、评分缺项和排除核对。727 只未判定，不计作已排除。'),
        (['POOL21'],file188,'封板前哨原批 36 只，首封前留档 6 只，21 条可见明细逐项核对风险，验证两个入口和查看端权限。结合原始首封时钟回执，仅确认留档展示。'),
        (['POOL11'],file187,'两身份从目录与聚合页进入同一真实快照，共九页逐只核对 429 只行情、430 条命中依据及风险提示。排除与未判定分列，未认证全条件或实时确认。'),
        (['FD250',*post185],file185,'洗盘原市场批次双宽主动重算和重新打开，核对实际日期、范围、冻结、保留、缺档和未判定分项。仅核对相应元数据，命中条目及数量仍未核验。'),
        (post184,file184,'同批基础行情恢复，编辑双宽主动重算、查看端读取，核对数量、说明、日期、状态和首屏 50 只真实价格、历史及命中依据。仅研究，未证明即时核价或全部条件。'),
        (['FN004','FD196','FD197','FD204',*post183],file183,'原竞价观察 09:28:54 与跨段保存分列。自然时段同批真实快照恢复，编辑双宽重算与查看读取核对 16 项开盘依据、数量、说明和状态。仅供研究，未认证即时核价。'),
        (['FN007',*fields182],file182,'同日真实原档恢复，双宽编辑端在冻结页与详情核对 8 条明细，按首封前可知时间核对 5/11，查看端拒绝。保留待复核标签，不作为实时核价。'),
        (['RT004','FN016'],file181,'双角色实读 25 条竞价留档，撮合前 7 条与开盘 18 条分列。逐股复盘拒绝匿名、重参和错方法，主备损坏后恢复无改档。未验次日。'),
        (['SYS33'],file174,'候选包自动复验双角色实际页面、权限及市场至个股评分流程，七组同批历史结果与原包一致。未代替全系统终验。'),
        (['OUT02'],file170,'126 路按登记身份交叉核对覆盖、证据范围、用途限制及处理方式，重点报价与收盘样本分列。仅计逐源清单交付，未认证持续可用或多源独立。'),
        (['OUT01'],file164,'候选包 a26cdc29 已按 Git 原件和摘要核验，解包后双身份历史页面实跑，附受测步骤与回退说明。未签发、未部署。'),
        (['OUT04'],file165,'原编号逐项导出实际核验、证据提交、依赖与下一复验窗口，核对1229项唯一性及外部和盘中分组。'),
        (['SYS29'],file159,'腾讯历史未复权收盘价驱动隔离模拟账。部分成交、限价、量参与率、T+1、撤单解冻、重复成交、跨日卖出及含费余额由原账验证。双宽页面和模拟盘摘要同指纹同分值。无实盘推断。'),
        (['MD27'],file158,'诊断页按原编号、字段、接口、口径及受影响卡片反查。268项契约与原台账逐项核对。实际读取600519五日均线与跨四卡快照版本，趋势板块异常独立排除。写入只查契约，未将反查覆盖计为字段实值。'),
        (['FN081'],file223,'仅核已存板块档案读取。冻结卡与原数据采集页核对目录版本和双 503，收盘摘录另按原批次读出 67 只，双宽逐项核对。无采集，不计完整目录或成员关联。'),
        (['RT081'],file153,'仅核板块 GET、POST 路由权限及异常边界。沿用收盘成功读回，匿名只读锁定，错误范围无副作用，编辑断线重试、归档及双宽回读真实 503。完整目录和成员采集仍由 FN081、FN082 单列。'),
        (['RT073'],file152,'历史刷新拒绝匿名、只读、错误方法与六类错误参数。双端断线后重试，核对冷启动磁盘复用、再次内存复用与真实联网取数，内存形态扫描保持同一证券、原始时点及根数。'),
        (['MD19'],file150,'腾讯 600519 XD 样本，双宽双身份实际核对前收与前复权日线，独立读回未复权原档。仅历史价格口径，不据价差推断派息或产生信号。'),
        (['ACT03'],file222,'冻结双入口及详情页实操刷新，暂停中断网、单次恢复及重新开启自动读取。原收盘宽度时点不变，未核实指数不补值。浏览器双宽，无真机或盘中签收。'),
        (['C16','FN061'],file220,'冻结首页与移动入口均走临时账户原换绑服务，核对取消、错码、浏览器过期、正确核验、换绑和重载脱敏读回。复用原设置页和只读证据。禁外连，未验真实设备、号码归属或实际投递。'),
        (['FD052','FD078'],file143,'原卡片链接双宽实际读取临时账户，核对状态和绑定两个 GET 与页面脱敏值一致，未绑定为空，只读不请求私密标识。未验证真实号码归属或送达。'),
        (['FN073','FN074','FN075','FD066','FD071','FD072'],file141,'双宽登录门实际请求找回、核验和改密，临时实例原后台签发，本地截收且禁外连。核对票据、一次性凭证和重置凭证，拒绝错码及重复消费。换绑凭证无重置用途。未验证真实送达或号码归属。'),
        (['FD087'],file140,'临时实例双宽浏览器逐值核对六位授权码，另一会话实际兑换为只读。切换身份、取消旧确认、手动隐藏与浏览器时钟过期均清除。未保存授权码。POST 不计入297项读取字段。'),
        (['SYS17'],file134,'承接SYS07多版原始日线。重启读取同花顺历史及形态库，5566只再次入库未重复新增，382604条及前20顺序保持。竞价主档最新1500条与完整镜像的等长修复、丢失、损坏和连续重启为受控验证，不代表盘中信号。'),
        (['SYS07'],file133,'研究档案按原写入截点和观察摘要复原。600519 腾讯未复权从120根扩为250根，原文件不变，页面逐根复核旧版，新增历史仅在第二次采集可知。同刻更正、后链损坏另有受控验证。'),
        (['FN077'],file132,'复用已验证的原模板与偏好，档案页复核腾讯 600519 实际 120 根，导出固定输入运行现有 20 日对数漂移基线，开盘前封存 1、5 日预测并回读、幂等重放。尚未到期，不计命中或收益。'),
        (['FN078'],file131,'C26 编辑实点腾讯 600519 未复权 120 根，确认后一次采集，工作区封存，逐根回读相符。取消、只读及换来源清空已验证。未取上下文，不计入即时核价。'),
        (['SYS35'],file130,'四份原件逐字节恢复历史校验链，候选另验摘要，原80项452条件离线核验。工作线程回读后复验权限，双宽实操删除后重放旧保存，未复活模板。原签收不变。'),
        (['C17'],file127,'按原要求核对交易日、成分有效范围、所选个股及指数日期。冻结页同批次行业摘录、300078 日线与四指数历史实证，拒错批次。缺同日板块净额列未知，不扩展为全板块或实时验证。'),
        (['C10'],file126,'冻结入口与 Muse 实测模拟双盘切换，按原交易日和版本核对委托与成交均为零，B 盘受控拒绝一条，A 盘零条。错盘拦截并追溯审计。仅限模拟盘，未产生真实交易。'),
        (['RT079'],file125,'研究账本 GET、POST 编辑回读，匿名及观看锁定。冲突选择器、历史改写、复权错误、主账本损坏或缺失拒绝写入，备份原样保留。'),
        (['FN097'],file125,'Muse C22 与冻结菜单进入原历史研究账户，浏览器双宽鼠标与触控。腾讯两股未复权各119→120根，版本1→2，现金账对平，重复追加仍为2。仅验离线账户操作，逐时点覆盖未知，未判定策略，未测实体手机。'),
        (['C27'],books_file,'双端冻结菜单与 Muse 账本核对两模拟账户，按修订号、指纹与现金核对投影。申报持仓分列，观看身份不请求私有回执。未连接真实券商。'),
        (['C28'],books_file,'原菜单进入预检，导入东财封板行业50条留存分类并回读，重复预检禁用提交。结合既有双账错包、版本与拒绝实证，限临时模拟账户。'),
        (['FN043'],books_file,'临时模拟账户结算。损坏回读不报成功，重复提交仍一笔，分红与成交分列，现金、已实现收益、数量差异为零。Muse 账本进入原工作台复核，未认证外部权益凭据。'),
        (['MD09'],governor_file,'检测中心读取实际进程。受控三次503后拦截八次，等待真实30秒，回环核对半开与恢复，另一次通过正式指数接口单次取回腾讯四指数。非自然故障或盘中验证。'),
        (['C01'],visibility_file,'双端原页面受控可见性切换，隐藏超过重点刷新周期无请求，恢复只读一次。交易日和收盘宽度时点不变，仅收件时间更新。指数原时点缺失仍未核实，不作为自然盘中时效或真机验证。'),
        (['C32'],capacity_file,'双端原菜单分列试验、推理与生产状态。未配置与后台暂停分别实测，503保留拒绝原因、上次通过记录为空及研究容量。没有运行推理或认证主机容量。'),
        (['C30'],tasks_file,'原菜单与实验页共用任务状态和取消入口。两类真实历史研究关闭发起页后，跨页核对同一任务从运行到结束，拒绝空输入并显示失败。临时启动等待仅用于观察，未作性能或归档结论。'),
        (['C31'],confirm_file,'双端原菜单进入缓存实验，取消无写请求，空缺跳过。临时目录确认写入腾讯前复权100和250根，核对发布文件再扫描回读。发布无法确认时暂停，不自动重写。'),
        (['C20'],stats_file,'双端C20显示同版收盘评分510只，首位002077为76分，报价与36规则一致。拒绝跨版本追加，恢复至100只。实时六项市场输入缺失，未排名或冒充胜率。'),
        (['FN011'],stats_file,'原策略统计与历史复核分开。四套无原始标注，计数均为空。编辑读取25条复核，观看隔离。断线后独立评分仍可读，重试恢复，不触发研究。结合原工作台510只复核与个股回读。'),
        (['C02'],pulse_file,'原首页双宽度双身份核对同批上证收盘、前收、涨跌平分布、成交额、报价与资料可知时点。5577/5582，另5只未判，限历史复盘。'),
        (['C29','EV03'],rules_file,'原C29双宽编辑各展开36条，独立按目录复算200个判据，002077研究候选3、未命中12、证据不足21，600292候选0、未命中11、证据不足25。换股迟到清空，观看无私有读取。财报披露与本地收件分列，不认证实盘选股或真机。'),
        (['C12'],diag_file,'双身份原检测中心每批5个接口各一次。逐源核对冷却、排队、近期传输与连续失败，同批收盘5577/5582及通知归档成功时点逐值核对。断开诊断后清除旧覆盖，原位恢复。归档不证明送达。'),
        (['C38'],watch_file,'双端原首页读取各自雷达设置，临时编辑账户为002077设置观察条件、刷新回读、异常清空与恢复，移除条件保留自选。观看读写403，雷达偏好不变。条件价为测试输入，无通知或盘中触发认证。'),
        (['REVIEW01'],daily_file,'双端复盘目录实测，腾讯收盘5577只有量样本独立复算涨跌平与成交额，名册另5只未判。上证收盘与前收、东财封板行业同日单列。'),
        (['REVIEW06','REVIEW07'],daily_file,'东财50只封板逐股匹配同花顺原因，148个题材按去重成员数排名。编辑端另核对同花顺两日47及50只的成员交集。连板榜按东财高度，10只有组内角色依据，双端进入000573。非胜率或实时信号。'),
        (['REVIEW05'],continuation_file,'原目录双端核对，东财昨日涨停表现池48只同日腾讯逐股收盘价一致。一进二8/40，二进三2/6，更高两档各0/1。晋级代码与原封板池10只连板一致。未借用同花顺不同口径。'),
        (['REVIEW02','REVIEW03'],limit_file,'原复盘中心双入口，东财封板50只、炸板17只均与腾讯同日收盘逐股核对。涨停原因单列同花顺，首末封与开板按厂商原报。限专题池及历史口径，不认证盘中时点或全市场覆盖。'),
        (['C13'],session_file,'同一浏览器双页编辑转为已授权观看，扣留的真实深度报告返回后不可见，两页退出清空。另有原撤权回读。未绑定号码，FD052 未计实值。'),
        (['C36'],session_file,'两页本机亮暗双向同步，退出后保留，独立浏览器配置无此偏好。结合双宽双身份原普通与专业模式、跟随系统及重载实测。不声称云同步或真机。'),
        (['C24','C40'],archive_file,'双宽封存研究同版14日与新闻7日回放。600519新闻指纹与首次可知时间对齐，深度读取注入超时后旧结果清除，重读恢复。只验证页面及归属，六模块无可判定样本，供应商摘要非原文。'),
        (['FN087'],linked_file,'双宽编辑明确保存腾讯002077历史120根，跨端重复归档复用同一版本并读回，换股无记录。五条件一满足四待判。观看拒绝，错日不写，注入超时保留未知。仅研究，非真机或实时确认。'),
        (['C08','C09'],positions_file,'临时双端以真实历史价申报，跨页更改资本后拒绝旧草稿，暂停与恢复按布尔回读。缺价不报安全，巡检零触发，两模拟账不变，无券商操作或实发。'),
        (['C14'],settings_visibility_file,'隔离原表单两种口令不一致阻断并取消清空，结合原双身份实际改密、编辑重新登录与观看口令回读。未验证外部验证码投递。'),
        (['C33'],settings_visibility_file,'双宽诊断及本次标签核对。安装提交未知保持未知，不用版本标签替代部署证据。未绑定号码无实值。'),
        (['C34'],settings_visibility_file,'服务端编辑授权清单与页面可选范围一致。观看无清单、无控件。按原范围只验授权与限制，不读文件内容。'),
        (['C35','RT053','RT054','RT055','RT056'],inbox_file,'原范围仅核权限与流程边界。隔离实例双端读取空箱、损坏与恢复，核对观看拒绝、方法及身份冲突、非法提交拒绝。未创建指令、发布或通知。'),
        (['C05','C06'],marks_file,'双端按真实回包逆序核对搜索和前导零，同股两日标注与日线逐日同批，观看无私有成交，结合原图表及逐根量价核验。历史报价时点按契约保留空值。'),
        (['POOL12','POOL16'],boards_file,'同批510只按原策略复算。两身份从目录和聚合页核对趋势轨道与小阳线排序、指标、风险及详情。量价代理仅供历史研究。'),
        (['POOL05','POOL06','POOL07'],ranking_file,'原接力策略同批复算，核对板位、风险、排名或排除原因和个股详情。观看角色仅见原始封板档。无后续学习修正，不认证实时。'),
        (['POOL13','POOL15'],shapes_file,'原形态与稳态扫描核验日线、模型、排除、风险、两条路径及两身份展示。历史观察，不认证实时或预测质量。'),
        (['POOL14'],trend_file,'原趋势扫描双入口双身份核验前30只，绑定模型、日线、排序依据、排除和风险。仅历史研究，不证明预测质量或实时表现。'),
        (['POOL02','EV14'],reasons_file,'双身份量化发现逐页核对六条件、排除与量价风险，错配凭证提示影响和复验操作，保留前页并原游标重试。仅收盘批次，未作实时认证。'),
        (['POOL09'],comparison96_file,'两身份从目录及聚合页进入，编辑身份核对同批510只的原始阈值与连板排除风险，观看身份未取得私有回执。历史核对独立于实时。'),
        (['SYS15'],journal_file,'主服务日志统一脱敏，前端诊断按容量和期限轮换，隔离页面实测写入失败、恢复与留存。保留故障位置，页面仅回读汇总。'),
        (['SYS02'],window_file,'启动、定时及手动重建统一限制交接时段，旧日回执、延迟探测及排队结果不能写回，休市按原批次读回。真实历史加受控边界，盘中另验。'),
        (['SYS09'],worker_file,'同批真实历史扫描合并、逐读者取消、旧代隔离、受控超时后有限重试及原页读回，未操作真实账户或触发通知。'),
        (['UI05'],stock_file,'市场概览进入同批扫描和命中池，双角色浏览器核对两股原始报价与日线，日周月年绘制及返回，错配拒绝和重读。仅历史接线，未计盘中或物理设备验收。'),
        (['OUT03'],mapping_file,'按原归并表双向核对 131 条引用和 211 条对应，回读全量编号、状态、证据及签收集合。仅验交付映射。'),
        (['UI07'],audit_pages_file,'原账本双账户读取，临时模拟盘102次实际拒单，双宽度跨页核验、追加及断链拦截，双账指纹不变，观看身份403。无成交。'),
        (['UI09'],receiver_recovery_file,'雷达双角色原页面归档、断线草稿、异常回执、409 冲突、切日迟到与独立偏好回读。无信号日不判零命中，未发送通知。'),
        (['UI08'],research_receipt_file,'双宽度研究入口核对16份原发布及复核回执。临时工作线程计算前受控暂停，原页取消两类任务、退出后读回与重放拒绝。未认证研究效果。'),
        (['MD04'],timing_file,'腾讯实际请求分离排队、传输回调与任务结束，双宽度原检测中心逐项核对。仅核时钟，单笔不代表长期性能'),
        (['MD31'],identity_file,'原四指数回执编辑和查看双端核对腾讯点位与源时点。另以重复冲突及交易所错配反例验证单指数隔离，未计实时'),
        (['SYS36'],home_file,'两股腾讯原档并发重试、选中及回读，双宽首页受控延迟后重读恢复，原固定场景三张计划五秒内展示。仅验读取预算，不作实时信号证明'),
        (list(research69),research_file,'临时原服务匿名与观看拒绝，编辑异常输入、断线后从研究页面重试，腾讯历史原件导出一致，换档清除。仅路由边界，未判定不算策略通过。'),
        (['SYS05'],parameter_file,'腾讯双股同输入独立提交，原五策略参数、版本及14条规则逐项核实。两次筛选结果相同，切换配置后在新进程按批次导出原参数。仅研究'),
        (short_ids,short_close_file,'C03 独立收盘复算，17/18 日同花顺连续封板及腾讯上证日线，生成时间属于本次复算，非盘中归档'),
        (['SYS01'],calendar_file,'受控时钟重放交易日、午休、收盘、跨周末和国庆前后，覆盖外的五条历史记录保留。非实时'),
        (['FN094'],latest_file,'双身份与双宽度实页回读一份腾讯原档生成的单股报告，未入选、缺四指数、成熟样本为零，拒绝坏档及断线重读'),
        (['RT077'],capture_file,'仅核原采集权限及异常。真实腾讯回包按原接收时点重放，匿名、只读、错误参数、丢包回读与换股清空，联网取新失败另保留'),
        (['FN019'],score_file,'编辑从正式回测页启动收盘样本评分，停止桌面等待后触摸端接续同一任务，观看端禁写及结果回读，独立进程恢复同编号'),
        (['SYS21'],notification_file,'隔离设备配对产生四条真实未外发流水。定时加密、空目录恢复并重启，双宽读回，四组原件摘要和发生序号一致，重复归档新增零。助理派发索引为空，不外推实际送达或非空派发键。'),
        (['SYS20'],hist_file,'五份原档加密后空目录恢复，002077 五个历史涨停样本原评分重算，腾讯同花顺次日行情交叉核对；实盘成熟为零'),
        (['FN102'],research_capacity_file,'双宽度编辑读取两份腾讯档案容量，断线标旧，磁盘不可读显示未知，恢复重读，只读端无请求'),
        (['RT074'],book_file,'真实历史双工作表导入，双身份拒绝、方法、格式、大小、工作表异常及断线恢复核对'),
        (['SYS18'],restore_file,'临时配置、访问授权和通知档案三轮定时加密，逐份校验后留二，最新包空目录恢复，未开启线上任务'),
        (['SYS19'],restore_file,'临时账户配置与两身份设备加密备份、空目录恢复、独立进程登录，旧短会话失效，私有接口观看端拒绝'),
        (['FD101'],declaration_file,'仅核手工申报集合。临时空簿按真实收盘价申报后跨三页回读锁定和静音，未验证券商持仓；缺价市值、仓位比例、盈亏均为空'),
        (['FN050','FD013'],log_file,'原留档未外发流水双宽页面，全部分类与后台记录逐条核对，外发筛选为空，断线重读；无计划明细样本'),
        (['FLOW06'],scope_file,'600418 个股快讯逐条核对原档及暂停推荐，账户风险切股隔离，未以休市行情判断当前风险'),
        (['FN092'],agent_file,'原策略与学习页双角色读取研究代理、缺输入与坏档恢复，未启动外部模型'),
        (['RT083'],short_file,'临时短线复盘两宽度原记录、丢回包重读、拒绝和持久化，未推送'),
        (['RT080'],factor_file,'因子计算权限、异常参数、旧范围拒绝与断线重读；未证明调整版本的八格保持未知'),
        (['RT008'],close_file,'同源盘后两池 50 封板和 17 炸板、双角色日历及详情断线恢复，保留已授权公开读取边界'),
        (['RT011'],brief_file,'首页空账户双宽度断线后原入口重读，四种空状态，匿名及观看拒绝'),
        (['RT025'],learn_file,'历史两日回验，丢失回包后只读恢复、手动重试不改档，未产生真实成熟样本'),
        (['FN107'],disk_receipt_file,'临时双宽编辑入口保存两股原腾讯前复权历史，逐股摘要和接收时点与磁盘回读一致；不作逐日当时已知证明'),
        (['RT092'],preference_file,'双宽度临时账户一般信息静音、丢回包后自动回读、刷新和恢复，旧版本与跨账户拒绝，原规则未变且无通知'),
        (['RT003','RT019','RT049'],bound_file,'休市双角色读取与编辑重算边界，非法方法及参数拒绝后恢复，无归档不报零；盘中命中另计'),
        (['FN051','FN052','FN064','RT097','RT098'],bound_file,'临时编辑端两宽度原主题文件和完整汇总下载、空白字符保存及备份回读，拒绝无效及旧版，断线恢复另附'),
        (['RT005','RT035'],recover_file,'临时账户匿名及只读拒绝、拒绝后签码、短标识保护、撤权重放及独立回读'),
        (['RT041'],radar_access,'原雷达双身份、错误视图拒绝、版本冲突、设置撤销和断线恢复；无实际通知'),
        (['FN006','RT105','SYS37'],action_file,'洗盘双身份查档、切板刷新、非法请求拒绝与恢复，实际读取未触发扫描或通知；盘中重算字段另核'),
        (['FLOW01','FLOW02'],flow_file,'双身份同批真实收盘样本002432从市场概览到扫描、六条件与独立评分，原报价与日线一致。仅核这两段样本标识，不证明全市场认证或盘中信号'),
        (['SYS25','SYS26','SYS27'],devices_file,'临时账户同出口三会话实操，两申请独立审批，非法身份、缺决策与短标识均拒绝，单台撤权后另两台仍有效'),
        (['MD20','MD33'],price_file,'双身份三股旧档与原报日线核对前收、涨跌额、涨幅、振幅、交易日与来源，首根无前收显示未知'),
        (['UI10'],template_file,'双宽原档案恢复版本 1 至 3，证据工作台拒绝旧版本删除，重放不新增版本'),
        (['FN048','FN049','FN053'],settings_file,'双宽编辑界面读取当前在线设备、未绑定标识和收件箱，空同步和损坏仅临时实例演练，未发布'),
        (['ACT02','ACT04','ACT07'],navigation_file,'双宽双身份筛选、展开、个股跳转、浏览器返回前进及页内返回，按同批恢复'),
        (['UI02'],prototype_file,'原型及公开预览内页逐字节相同，原 PR 18 项检查通过，不证明候选页面等价'),
        (['ACT12'],appearance_file,'双角色双宽切换普通和专业模式，外观刷新读回，无业务写入'),
        (['EV13','ACT08','ACT09'],points_file,'两端逐根切换回看，100 根原日线及 48 根五分钟量价与各自原回包核对'),
        (['RT100'],news_file,'双身份双卡真实新闻否决、证据时钟与越权拒绝，未认证来源不用于放行'),
        (['FN035','FN036','FN037'],maintenance_file,'临时原模拟盘双宽编辑、拒绝及版本回读，未连接券商'),
        (['FN079','FN084','FN085','EV07'],study_file,'原研究双股日线、历史新闻、切股清空与同次回放，未验证外部推理'),
        (['ACT01','ACT06','ACT10','ACT16'],charts_file,'双宽浏览器真实搜索、原入口跳转、周期切换与失败恢复，不替代真机')]:
        require(not set(ids)&batch.keys() and set(ids)<=tasks.keys()-signed-trading-external-outside,'候选项重叠')
        batch.update(dict.fromkeys(ids,reason))
        proofs.update(dict.fromkeys(ids,file))
    partial={'C33':settings_file,'C35':settings_file,'RT055':settings_file,
             'ACT05':navigation_file,'UI11':navigation_file,'STATE05':offline_file,'STATE08':offline_file,
             'C36':appearance_file,'RT004':auction_file,'POOL03':auction_file,'FN017':file199,'REVIEW08':file199,
             'C09':risk_archive_file,'RT091':risk_archive_file,'RT024':cache_file,'FN099':cache_file,
             'C06':focus_file,'C19':news_file,'C05':charts_file,'ACT13':charts_file,
             'C24':study_file,'C40':study_file,'FN087':study_file,'C30':links_file}
    partial.update(dict.fromkeys(pool['originalIds'],pool_file))
    omission_file,gap86=receipt('close-omissions')
    diagnostic=gap86['diagnostic']
    require(gap86['previous']==pool_file and gap86['snapshot']==pool['snapshotId'] and gap86['day']==pool['day']
            and diagnostic['scope']=='close-omissions-only' and diagnostic['day']==pool['day']
            and diagnostic['knownAt']>gap86['marketKnownAt']==pool['market']['knownAt']
            and diagnostic['total']==pool['counts']['unobserved']==len(set(gap86['zeroVolume']))==5
            and diagnostic['reasons']=={'no-volume':5} and gap86['short']==scan['shortHistories']
            and not diagnostic['canTrade'] and not diagnostic['canNotify'] and gap86['pushCalls']==0
            and [(r['role'],r['width']) for r in gap86['pages']]==[('edit',1440),('view',390)]
            and all('缺有效成交量 5 只' in r['omissions'] and '不参与评分' in r['omissions'] for r in gap86['pages']),
            '收盘样本排除分母、获知时间或页面核对缺失')
    partial['POOL11']=reasons_file
    partial.update(dict.fromkeys(['FN038','FN039','FN043','C10','C27'],maintenance_file))
    partial['C08']=declaration_file
    units_file,units106=receipt('volume-units')
    require(units106['snapshot']==reason97['snapshot'] and units106['day']==reason97['day']
            and units106['live'] is False and units106['ticksVerified'] is False and units106['notifications']==0
            and {(x['code'],x['role']) for x in units106['pages']
                 if str(units106['examples'][x['code']]['thsShares']) in x['shown'].replace(',','')}==
                {(c,r) for c in ['688001','000001'] for r in ['view','edit']},'收盘股手单位页面证据不符')
    for unit106,total106,exact106 in [('shares',616,616),('lots',4961,1453)]:
        count106=units106['counts'][unit106]
        require(count106['paired']==count106['converted']==count106['total']==total106
                and count106['exact']==exact106 and count106['different']==0
                and count106['rounded']==total106-exact106,'成交量转换与逐股核对结果不一致')
    partial['MD21']=units_file
    partial.update(dict.fromkeys(directory['remaining'],sector_file))
    paired_file,paired87=prior96_file,prior96
    sample87=paired87['sample']
    require(paired87['snapshot']==edit['snapshot'] and paired87['day']==conditions['day']
            and paired87['scored']==510 and paired87['sealed']==50 and len(set(paired87['verified']))==24
            and len(paired87['states'])==14 and all(sum(c.values())==510 for c in paired87['states'])
            and paired87['states'][8]=={'hit':1,'miss':23,'unknown':486}
            and paired87['states'][10]=={'hit':24,'unknown':486} and paired87['verdicts']=={'pass':1,'unknown':509}
            and sample87['code']=='002163' and sample87['code'] in paired87['verified'] and sample87['verdict']=='pass'
            and sample87['hits']==sample87['minHits']==6 and sample87['known']==8 and len(sample87['rules'])==14
            and sample87['board']['boardVersion']==paired87['version'] and sample87['board']['quoteRecordId']==sample87['quoteRecordId']
            and sample87['rules'][8]['at']==sample87['rules'][10]['at']==max(sample87['board']['receivedAt'],
                    sample87['historyReceivedAt'],sample87['receivedAt'])
            and paired87['analyzeMatched'] and paired87['historicalOnly'] and paired87['pushCalls']==0,
            '十四条件封板归属、原门槛、可知时点或个股回读不一致')
    attribution_file,attr91=receipt('attribution-readback')
    review91=attr91['full']
    require(attr91['partial']==25 and attr91['viewerIsolated'] and attr91['originalUnchanged']
            and attr91['pushCalls']==0 and review91['historicalOnly']
            and not any(review91[k] for k in ['canNotify','canTrade','canTrain','decisionUsable','completeForScope'])
            and review91['day']==paired87['day'] and review91['snapshotId']==paired87['snapshot']
            and review91['boardVersion']==paired87['version'] and review91['evaluatorVersion']==sample87['evaluatorVersion']
            and review91['reviewed']==review91['total']==paired87['scored']
            and review91['counts']==dict(paired87['verdicts'],fail=0,unavailable=0)
            and review91['examples']==[dict(code=sample87['code'],rank=sample87['rank'])]
            and attr91['readback']==sample87['code'],'策略页历史复核与原选股归属、权限或逐股证据不一致')
    partial.update(dict.fromkeys(['C20','FN011'],attribution_file))
    partial['C28'],import82=receipt('risk-import-readback')
    good82=import82['positive']
    require(import82['sourceId']==account['sourceId']==good82['sourceId'] and import82['members']==50
            and good82['ready']==[False,True] and good82['revisions']==[1,2,3,3] and good82['unchangedOther']
            and import82['writes']==['pool','pre'] and import82['latePreviewIgnored']
            and import82['viewerPrivateRequests']==import82['notifications']==0 and not import82['physicalDevice']
            and [(r['account'],r['width'],r['corrupted'],r['revision'],r['duplicateDisabled']) for r in import82['rows']]
                ==[('pool',1440,'import-risk-evidence-batch',2,True),('pre',390,'read',2,True)],
            '风险导入源记录、双账预检或回读拦截证据不全')
    partial.update(dict.fromkeys(['C26','FN117'],workbook_file))
    partial['ACT13']=switch_file
    native_switch_file,native_switch=receipt('frozen-switch')
    switch_guard_file,switch_guard=receipt('frozen-switch-boundaries')
    require(native_switch['snapshot']==switch_guard['snapshot']=='bec29fb45c21c39f33df5a02'
            and native_switch['day']=='2026-12-21' and native_switch['notifications']==0
            and [(v['width'],v['entry'],v['role']) for v in native_switch['views']]==[
                (w,path,role) for w,path in [(1440,'/'),(390,'/m')] for role in ('edit','view')]
            and all(v['close']=={'600276':45.17,'600410':21,'600797':9.45}
                    and v['cleared']==3 and v['late']=='600410' and v['selected']=='600797'
                    and '2026-12-21' in v['readout'] and '收 9.45 元' in v['readout'] for v in native_switch['views'])
            and switch_guard['results']==[dict(role=r,width=w,lateSearchIgnored=True,stayedAway=True,
                wrongChartRejected=True,retry='600797') for r,w in [('edit',1440),('view',390)]],
            '冻结入口切股、迟到回执隔离或错股重试未核实')
    partial['POOL20']=action_file
    partial.update(dict.fromkeys(['R14','R15'],file202))
    replica_file,replica=receipt('paper-replica')
    require(replica['upstreamConnections']==0 and not replica['nonemptyAnomaliesVerified']
            and {(r['replica'],r['width']) for r in replica['rows']}=={(b,w) for b in (True,False) for w in (1440,390)}
            and all(row['bothBooksUnchanged'] and set(row['actions'])=={'repairPositions','archivePhantomTrades'}
                    and all((v['legacyAndVersionedRefused'] and v['controlsDisabled'] and not row['pagePosts'])
                            if row['replica'] else (v['lostReplyPosts']==1 and v['retryAfterFreshConfirmation'] and v['changed']==0)
                            for v in row['actions'].values()) for row in replica['rows']),'模拟账本维护或副本隔离异常')
    partial.update(dict.fromkeys(['FN038','FN039'],replica_file))
    partial.update(dict.fromkeys(['FN038','FN039'],file126))
    partial['MD25']=file127
    partial['FN117']=book_file
    empty_file,empty89=receipt('empty-pools')
    expected89={(role,key) for role in ('view','edit') for key in
                ('conditions','trend','scan','steady','smallyang','pre','buzhang')}|{('edit','wash')}
    require(len(empty89['rows'])==len(expected89) and not empty89['pushCalls']
            and not empty89['verifiedZeroObserved'] and not empty89['explicitNotRunObserved']
            and {(r['role'],r['key']) for r in empty89['rows']}==expected89
            and all('未判定' in r['message'] and scan['day'] in r['message'] and '零命中' not in r['message']
                    for r in empty89['rows']),'空池回执或未判定状态不符')
    file128,native128=receipt('native-empty-pools')
    expected128=expected89|{(role,key) for role in ('view','edit') for key in ('quant','auction','intraday')}
    require(native128['day']==pool['day'] and native128['snapshot']==pool['snapshotId']
            and len(native128['rows'])==len(expected128) and native128['pushCalls']==0
            and not native128['verifiedZeroObserved'] and not native128['explicitNotRunObserved']
            and {(r['role'],r['pool']) for r in native128['rows']}==expected128
            and all('未判定' in r['message'] and '零命中' not in r['message'] for r in native128['rows']),
            '冻结页面空池日期、身份或未判定状态不符')
    partial['EV08']=file128
    partial['FD148'],m175=receipt('margin175')
    require(m175['sourceQuoteAt'] is None and m175['day']=='2026-12-18' and not m175['live']
            and m175['sse']+m175['szse']==m175['amounts']['totalBalance']==2218660886407
            and m175['amounts']['rzBalance']+m175['amounts']['rqBalance']==2218660886407
            and [(r['role'],r['width']) for r in m175['roles']]==[('edit',1440),('view',390)]
            and all('10477.90' in r['label'] and '非实时行情' in r['label'] for r in m175['roles']),
            '两融配对披露、金额或时钟不符')
    margin_file,paired=receipt('margin-entry')
    m=paired['margin']
    margin_cards={'C01','C02','C17','C38'}
    require(tasks['FD148']['原要求定位']=='FAYO.xlsx 页面字段 L151 null M' and
            fields['FD148']==dict.fromkeys(margin_cards,'ok-null') and
            paired['day']=='2026-12-21' and m['date']==m175['day'] and m['source']=='sse+eastmoney-szse'
            and m['receivedAt']==max(paired['sseAt'],paired['szAt']) and paired['notifications']==0
            and re.fullmatch('[0-9a-f]{64}',paired['sha256']) and m['partial'] is False and m['sourceQuoteAt'] is None
            and all(paired[k]==m175[k] for k in ('sse','szse'))
            and all(m[k]==v for k,v in m175['amounts'].items())
            and [(x['role'],x['route'],x['width']) for x in paired['views']]==[('edit','/',1440),('view','/m',390)],
            '两融原契约、分所配对或采集时间不符')
    for view in paired['views']:
        require(view['drops']==['missing','zero','receipt','partial','mismatch','stale','conflict','live','note']
                and set(view['cards'])==margin_cards and len(view['checks'])==4
                and {x['id'] for x in view['checks'] if x['shown'] and x['fields']==
                     dict(dict.fromkeys(['note','rzBalance','rqBalance','totalBalance','date','partial'],'ok'),sourceQuoteAt='ok-null')}==margin_cards
                and all(all(token in line for token in [m['note'],'滞后披露','源报价时间为空','非实时行情','沪深同日完整披露',
                      *[str(v) for v in m175['amounts'].values()]]) for line in view['cards'].values()),
                '两融双端四卡原值、空时点或拒绝边界不符')
    proofs['FD148']=margin_file
    partial['FD017']=log_file
    review_file,review88=receipt('rules-turnover')
    receipts88={w['code']:w for w in scan['turnoverChecks']}
    rows88=review88['rows']
    require(review88['snapshot']==edit['snapshot'] and review88['day']==scan['day']
            and review88['historicalOnly'] and not review88['pushCalls']
            and len(rows88)==review88['rejectedCrossCode']==len(receipts88)==21
            and {r['code'] for r in rows88}==set(receipts88) and len({r['quoteRecordId'] for r in rows88})==21
            and rows88[0]['card'] in review88['audit'] and any(rows88[0]['hash'] in v for v in review88['audit'])
            and all(r['hash']==receipts88[r['code']]['rawHash'] and r['turnoverPct'] is None
                and r['availableAt']>=receipts88[r['code']]['receivedAt']
                and sum(r['states'].values())==36 and 0<r['states']['insufficient_data']<36
                and r['history']['priceBasis']=='unadjusted' and r['history']['bars']>=60
                and re.fullmatch('[a-f0-9]{64}',r['history']['hash']) for r in rows88),
            '收盘策略的换手冲突、原始日线或卡片核对缺失')
    require([r['code'] for r in rows88 if r['history'].get('reviewWindow')]==['002870']
            and next(r['history']['reviewWindow'] for r in rows88 if r['code']=='002870')['start']=='2026-09-15',
            '未隔离交易日缺口前的历史样本')
    partial.update(dict.fromkeys(['C29','EV03'],review_file))
    page_file,page85=receipt('scan-page-recovery')
    require(page85['previousNavigation']==navigation_file and page85['day']==navigation['day']
            and all(page85['snapshot']==r['snapshot'] for r in roles.values())
            and page85['counts']==pool['counts'] and page85['historicalOnly'] and not page85['physicalDevice']
            and page85['pushCalls']==0 and [(r['role'],r['width'],r['original'],r['retry'],r['staleIgnored'],r['quant'])
                for r in page85['rows']]==[('edit',1440,50,100,True,50),('view',390,50,100,True,50)],
            '归档跨批拒绝、同游标恢复或切页迟到校验不符')
    pages129_file,pages129=receipt('native-pool-pages')
    rules129_file,rules129=receipt('native-fourteen')
    require(pages129['day']==rules129['day']==page85['day'] and pages129['counts']==page85['counts']
            and pages129['snapshot']==rules129['snapshot']==page85['snapshot']==comparison96['snapshot']
            and pages129['historicalOnly'] and pages129['pushCalls']==rules129['pushCalls']==0
            and pages129['rows']==[{**r,'code':'300759','day':page85['day'],'bars':100,'close':47.49,'returned':100}
                                   for r in page85['rows']]
            and rules129['detail']=={'code':'001201','bars':100,'close':20.94,'returned':50}
            and all(rules129[k]==comparison96[k] for k in ('counts','version','viewerDenied','rows')),
            '冻结页翻页、错批重试、两池个股跳转返回或十四条件逐项核对不符')
    partial.update(dict.fromkeys(['ACT05','UI11'],pages129_file))
    conflict_file,conflict83=receipt('radar-conflict')
    require(conflict83['scope']=='controlled-archive-only' and conflict83['conditions']=='test-only'
            and conflict83['live'] is False and conflict83['pushCalls']==0
            and conflict83['receipt']==dict(day='2026-12-20',received=4,qualified=0)
            and [(r['actor'],r['visible'],r['conflict'],r['currentPrices']) for r in conflict83['rows']]
                ==[('edit',3,'688049',0),('view',2,'688049',0)]
            and len(conflict83['quotes'])==3 and all(q['quoteSource']=='tencent' and q['receivedAt']-q['quoteAt']>15000
                for q in conflict83['quotes']),'雷达冲突隔离或过期报价控制不符')
    partial['R05'],radar169=receipt('radar169')
    require(radar169['scope']==conflict83['scope'] and radar169['live'] is False and not radar169['pushCalls']
            and radar169['conditions']=='test-only' and radar169['quotes']==conflict83['quotes']
            and radar169['receipt']==conflict83['receipt']
            and [(r['actor'],r['width'],r['visible']) for r in radar169['rows']]==[('edit',1440,3),('view',390,2)]
            and all(r['replay']['alerts']==0 and r['replay']['day']=='2026-12-18'
                    and r['currentPrices']==0 and r['conflict']=='688049' for r in radar169['rows']),
            '雷达跨日历史回包触发提醒或受控行情隔离异常')
    receiver156,a156=receipt('receiver156')
    breadth156,b156=receipt('breadth156')
    require(a156['ambiguousWritesDenied']==4 and a156['stale']==409 and not a156['privateSignalVerified']
            and not a156['notifications'] and a156['day']==m113['day']
            and [(r['actor'],r['width'],r['focus'],r['priority']) for r in a156['roles']]==[('edit',1440,1,2),('view',390,0,3)],
            '雷达接收偏好或角色隔离不符')
    require(b156['viewerDenied'] and not b156['provider']['ok'] and b156['historicalOnly']
            and not b156['provider']['verifiedLive'] and not b156['notifications']
            and b156['snapshot']==pool['snapshotId'] and b156['close']['omissionReview']['reasons']=={'no-volume':5}
            and all(b156['close'][k]==m113[k] for k in ('day','quoteAt','adv','dec','flat','observed','total')),
            '主源失败时收盘宽度批次或独立时钟不符')
    partial['R10']=file210
    partial['FN112']=breadth156
    breadth_derived,standalone=receipt('breadth-archive')
    fallback=standalone['breadth']
    require(standalone['scan'] is None and standalone['viewerDenied'] and not standalone['notifications']
            and standalone['primary']['sourceFailed']=='eastmoney-breadth'
            and standalone['primary']['ok'] is False and standalone['primary']['verifiedLive'] is False
            and standalone['views']==[dict(width=w,providerReplyReplayed=w==390,transportErrorClears=True) for w in (1440,390)]
            and fallback['day']=='2026-12-21' and fallback['observed']==fallback['adv']+fallback['flat']+fallback['dec']==5574
            and fallback['total']==5582 and fallback['quoteAt']<=fallback['knownAt']
            and all(fallback[k] is False for k in ('canTrade','canNotify','fullMarketVerified')),
            '无扫描批次时的独立收盘宽度或失败隔离不符')
    file136,d136=receipt('factor-display')
    require(d136['day']==factors['day'] and not d136['notifications']
            and [p['width'] for p in d136['pages']]==[390,1440] and d136['pages'][0]['lostPreflightCleared']
            and all(p['digest']==factors['batchSha256'] and len(set(p['missing']))==8
                    and all(s in p['display'] for s in ['当前本地模型','未启用','样本外验证','未取得',
                                                         '禁止自动晋级和交易',*p['missing']])
                    for p in d136['pages']),'因子输入、缺项明细或模型预检边界异常')
    partial['C21']=file136
    partial['FN093']=factor_file
    partial['C03']=aggregate_file
    partial.update(dict.fromkeys(['FN103','FN105','FN108'],backtest_file))
    file137,d137=receipt('cache-ledgers')
    require(not d137['notifications'] and len(d137['pages'])==4 and
            {(p['width'],p['kind']) for p in d137['pages']}=={(w,k) for w in (390,1440) for k in ('cache','disk')}
            and all(p['cleared'] and [x['symbol'] for x in p['inputs']]==['002045','600519']
                    and [x['code'] for x in p['denied']]==['002045','600519']
                    and all('未复权价格' in x['reason'] for x in p['denied'])
                    and all(x['priceBasis']=='qfq' and x['provider']=='tx'
                            and x['observedAt']==backtest['sources'][x['symbol']]['receivedAt']
                            and x['bars']==backtest['sources'][x['symbol']]['bars'] for x in p['inputs'])
                    for p in d137['pages']),'前复权缓存未按同口径拒绝回测或旧回执未清除')
    file138,d138=receipt('cache-startup')
    require(sum(p['invalidated'] for p in d137['pages'])==1 and
            d138==dict(d137,pages=[dict(p,invalidated=0) for p in d137['pages']]),
            '首屏同步仍打断已提交查询，或两次输入与拒绝证据不一致')
    partial.update(dict.fromkeys(['FN106','FN109'],file138))
    observation_file,observation_run=receipt('history-observation')
    require(observation_run['pushCalls']==0 and observation_run['denied']==[
                '/api/research/'+k for k in ('scan','ledger','cache-scan','cache-ledger')]
            and [(p['width'],p['code'],p['metrics']['close'],p['metrics']['ma20']) for p in observation_run['pages']]
                ==[(1440,'600519',1516.44,1498.71),(390,'600000',10.41,10.4185)]
            and all(p['input']['priceBasis']=='unadjusted' and p['input']['bars']==120 and p['input']['symbol']==p['code']
                and p['input']['to']==p['metrics']['end']=='2026-12-18' and len(p['conditions'])==17
                and p['importMatches'] and p['cleared'] and p['verifiedLive'] is False and p['passed'] is False
                and p['score']==0 and p['ledgerPostsWithoutHistory']==0 and '逐日ST' in p['strictRefusal']
                and p['funnel']['total']==1 and p['funnel']['remaining']==0 for p in observation_run['pages']),
            '收盘观察复核与历史回测边界不符')
    scan_archive_file,scan_archive=receipt('archive-observations')
    replay_file,replay=receipt('observation-replay')
    require(scan_archive['archiveHash']==replay['sourceHash'] and scan_archive['observationHash']==replay['observationHash']
            and replay['recordedAt']>replay['observedAt'] and replay['allBarsIdentical']==120 and replay['duplicateAdded']==0
            and all(replay[k] for k in ['beforeWriteInvisible','atWriteMatches','overwriteRefused','sourceUnchanged'])
            and scan_archive['pushCalls']==0 and not scan_archive['causalHistory']
            and sorted(v['width'] for v in scan_archive['views'])==[390,1440]
            and all(v['swappedCountsRejected'] and v['receipt']['symbol']==replay['symbol']=='600884'
                    and v['receipt']['observedAt']==replay['observedAt']
                    and v['receipt']['firstObservations']==dict(sameDay=1,late=119,missing=0)
                    for v in scan_archive['views']), '历史档案首次观测与扫描回执不符')
    import_file,import_run=receipt('import-scan')
    uploads=import_run['views']
    require(import_run['source']=='sina' and import_run['sha256']=='f6cb1bf0216053e28d83d8d4135229d6688fd3bffcf80a42f0e7681f348794b8'
            and import_run['denied']==['anonymous','view'] and import_run['verifiedLive'] is False
            and import_run['notifications']==0 and [(v['width'],v['rejected']) for v in uploads]==[
                (390,['barDate','close']),(1440,['timestamp','priceBasis'])]
            and uploads[0]['measures']==uploads[1]['measures'] and all(v['recovered'] is True and
                v['input']==dict(symbol='600884',provider='imported',observedAt=1797854507253,
                    priceBasis='unadjusted',bars=120,**{'from':'2026-06-29','to':'2026-12-21'},
                    firstObservations=dict(sameDay=0,late=0,missing=120))
                and v['measures']['end']=='2026-12-21' and v['measures']['close']==9.84
                and math.isclose(v['measures']['ma20'],9.4645) for v in uploads),
            '导入扫描范围、价格、日期、接收时点、权限与重试恢复不符')
    frozen_import_file,frozen_import=receipt('frozen-import-ledger')
    archive_scan_file,archive_scan=receipt('observation-cache')
    clock_file,clock_view=receipt('history-clock')
    require(all(clock_view[k]==archive_scan[k] for k in ('code','day','rawHash','observationHash'))
            and clock_view['entry']=='C30' and clock_view['physicalDevice'] is False
            and clock_view['audit']==dict(total=120,onTime=1,late=119,unverified=0,replay=0)
            and [v['width'] for v in clock_view['views']]==[1440,390]
            and all(v['researchPosts']==0 and v['status']=='未取得当时已知的连续历史，未运行。'
                    and v['note']=='当日已知 1 根，事后取得 119 根，待核验 0 根，连续可回放 0 根'
                    for v in clock_view['views']), 'C30 回放时点与原始日线证据不符')
    cache_views=archive_scan['views']
    sample=cache_views[0]['evidence']
    require(archive_scan['entry']=='C31' and archive_scan['rawRowsChecked']==sample['bars']==120
            and archive_scan['code']==sample['symbol']=='600884' and sample['provider']=='sina'
            and sample['priceBasis']=='unadjusted' and sample['to']==archive_scan['day']=='2026-12-21'
            and archive_scan['saved']['observedAt']==sample['observedAt']==1797854507253<archive_scan['saved']['cachedAt']
            and sample['firstObservations']==dict(sameDay=1,late=119,missing=0)
            and sample['lastVolumeShares']==22578198 and sample['lastClose']==archive_scan['inputs']['close']==9.84
            and len(archive_scan['inputs'])==10 and math.isclose(archive_scan['inputs']['vol20'],273830.518)
            and sample['observationHash']==archive_scan['observationHash']=='088074253107593d04edfe3861e7f593ac0f55333358e32437217e421a90ec60'
            and archive_scan['rawHash']=='53ceded9c8afecbc32254a93dad8e00da491bbb02e3671d995b13e1ba8a7eb61'
            and archive_scan['notifications']==0 and not archive_scan['physicalDevice']
            and all(archive_scan[k] for k in ['chartUntouched','rawRemovalRejected','ledgerDenied','viewerDenied'])
            and [(v['width'],v['kind']) for v in cache_views]==[(w,k) for w in [1440,390] for k in ['cache','disk']]
            and all(v['checks']==17 and v['funnel']['total']==1 and v==dict(cache_views[0],width=v['width'],kind=v['kind'])
                    for v in cache_views),'C31 自动研究原档内存或磁盘回读与实际观测不一致')
    frozen_cache_file,frozen_cache=receipt('frozen-cache-ledger')
    require({**frozen_import,'views':uploads}==import_run and len(frozen_import['views'])==2
            and all(v==dict(original,entry='C30',ledgerDenied='600884 2026-06-29 逐日ST、停牌及可交易状态缺失或冲突')
                    for v,original in zip(frozen_import['views'],uploads,strict=True)),
            'C30 原入口、扫描恢复和严格账本拒绝不符')
    partial.update(dict.fromkeys(['FN103','FN104'],observation_file))
    file213,d213=receipt('recess213')
    require(d213['live'] is False and d213['archive'] is None and d213['recovered']==c197['stockSnapshotVersion']
            and d213['runId']==d213['pendingRead']==d213['restored'] and d213['runId']!=score_run['runId']
            and d213['viewerDenied'] and d213['viewerRead'] and d213['desktopWaitStopped'] and d213['mobileReused']
            and d213['conflictingIdentityRejected'] and d213['posts']==[[1440,'edit'],[390,'edit']]
            and d213['pushCalls']==0 and not d213['historicalUniverseVerified'] and not d213['executionSimulated']
            and re.fullmatch('[0-9a-f]{64}',d213['scoreVersion'])
            and d213['eligible']==5563 and d213['eligible']*39==d213['samples']+d213['unknown']
            and sum(b['样本数'] for b in d213['bands'].values())==d213['samples']==216957
            and d213['detailsChecked']==len(d213['details'])==30
            and all(x['date']<x['nextDate']<'2026-12-21' and x['source']=='ths'
                    and x['hit']==(x['nextPct']>=5) for x in d213['details']),'C22 午休回测任务归属、重读或数据范围异常')
    partial['C22']=file213
    partial.update(dict.fromkeys(['MD03','C12'],timing_file))
    quality_file,quality=receipt('focus-quality')
    comparison_file,comparison=receipt('public-comparisons')
    require(quality['live'] is False and quality['run'].get('failed') is True
            and len(quality['rows'])==4 and len({r['receipt']['asOf'] for r in quality['rows']})==1
            and {(r['width'],r['provider']) for r in quality['rows']}=={(w,p) for w in (390,1440) for p in ('tencent','eastmoney')},
            '重点股主备回执须为同一次实际请求')
    for row in quality['rows']:
        q,shown=row['receipt'],row['display']
        backup=row['provider']=='tencent'
        require(q['requested']==3 and q['batches']==1 and q['inWindow']==q['conflict']==0
                and q['staleAtReceipt']==(3 if backup else 0) and q['unavailable']==(0 if backup else 3)
                and shown['过期占比']==('100%' if backup else '未知')
                and shown['争议拦下占比']==('0%' if backup else '未知')
                and shown['可核对股次']==('3' if backup else '0'),'不可用与过期不能混算')
    require(not comparison['live'] and comparison['summary']['compared']==0
            and comparison['summary']['conflictPct'] is None and '核价冲突率\n未知' in comparison['display'],
            '无实际可比较核价样本时不得展示零冲突率')
    order_file,index123=receipt('index-order')
    o123=index123['rows']
    initial123=timing['index']['items']['sh']['receivedAt']
    later123=ref122['index']['items']['sh']['receivedAt']
    require(index123['live'] is False and index123['snapshot']==pulse116['snapshot'] and initial123<later123
            and [x['case'] for x in o123]==['first','repeat','partial','older','conflict','replay','advance']
            and [x['control'] for x in o123]==[False]*2+[True]*5
            and [x['missing'] for x in o123]==[[],[]]+[['sh']]*4+[[]]
            and [x['publishedAt'] for x in o123]==[initial123]*4+[None,None,later123]
            and [x['rejected'].get('sh') for x in o123[3:]]==['older-observation','clock-conflict','clock-conflict',None],
            '指数跨批回退、缺项或同刻争议隔离不符')
    partial['MD07']=order_file
    file160,d160=receipt('duplicates160')
    require(d160['live'] is False and not d160['marks'] and not d160['pushCalls']
            and {r['code'] for r in d160['receipt']}=={'600519','000001','600000'}
            and all(r['quoteAt']<r['received'][0]<r['received'][1] for r in d160['receipt'])
            and {r['role'] for r in d160['checks']}=={'edit','view'}
            and all(r['controlledCode']=='600519' and r['duplicatePrice']==11.7 and r['switched']=='000001'
                    and all(k in r['display'] for k in ('3347100','3347000')) for r in d160['checks']),
            '同一时点冲突拒绝或切股回执缺失')
    partial['MD12']=file160
    file206,d206=receipt('batch206')
    raw206,control206=d206['original'],d206['negativeControl']
    require(d206['live'] is False and d206['day']==d205['day']
            and raw206['version']==c197['stockSnapshotVersion']!=control206['version']
            and raw206['roster']==control206['roster']==d194['reads'][-1]['publicationCoverage']['rosterSha256']
            and raw206['assessed']==5582 and control206['assessed']==5580
            and raw206['quality']['conflict']==raw206['duplicates']==0
            and control206['quality']['conflict']==control206['quality']['duplicate']==control206['duplicates']==1
            and len(d206['repeated'])==14 and len({r['code'] for r in d206['repeated']})==8
            and all(len(set(r['receipts']))>=2 and min(r['receipts'])>=r['quoteAt'] and r['price']>0
                    for r in d206['repeated']),'同刻重复回执与隔离对照不符')
    partial.update(dict.fromkeys(['MD07','MD12'],file206))
    partial['MD10'],start176=receipt('start176')
    lock176,restart176=start176['previousLock'],start176['restart']
    require(lock176['legacyBytes']==0 and lock176['exclusiveWriteLease'] and lock176['preserved']
            and lock176['cooldownUnchanged'] and restart176['scope']=='isolated-local-read'
            and restart176['rearmed']==1 and restart176['timeouts']==restart176['upstreamRequests']==0
            and restart176['childExit']==19 and restart176['visible']
            and restart176['probe']['at']-restart176['probe']['began']>=1000,
            '行情跨进程恢复或限频间隔不符')
    partial['MD05']=quality_file
    order_file,order_run=receipt('focus-route')
    require(order_run['live'] is False and order_run['sourceDay']=='2026-12-18'
            and order_run['control']==dict(order78=['eastmoney','tencent'],status='failed')
            and len(order_run['rows'])==4 and {(r['width'],r['provider']) for r in order_run['rows']}==
            {(w,p) for w in (390,1440) for p in ('tencent','eastmoney')}
            and all(r['trace']==order_run['rows'][0]['trace'] and r['trace']['samePublicSample'] is True
                and r['trace']['first']=='eastmoney' and r['trace']['reason']=='insufficient-history'
                and 0<r['trace']['selectedAt']<=r['trace']['publishedAt'] for r in order_run['rows']),
            '主备选择留痕与临时历史回放不符')
    partial['MD06']=order_file
    shadow_file,shadow=receipt('shadow-scope')
    late=shadow['lateHistory']
    state=shadow['state']
    require(late['asOf']=='2026-12-18' and len(late['digest'])==64
            and {(r['symbol'],r['bars']) for r in late['stocks']}=={('002077',120),('600519',120)}
            and all(1797609600000<=r['observedAt']<=late['observedAt'] for r in late['stocks'])
            and state['status']=='needs-data' and state['nextAction']=='provide-current-day-authorized-source'
            and state['captureDays']==0 and state['sourceDay'] is None and state['shadowStatus'] is None
            and state['canTrade'] is state['productionWeightsChanged'] is False and state['researchOnly'] is True
            and shadow['pushCalls']==0 and len(shadow['browser'])==8
            and {(r['width'],r['role'],r['route']) for r in shadow['browser']}==
                {(w,r,k) for w in (1440,390) for r in ('edit','view') for k in ('strategies','learning')}
            and all(r['recovered'] and r['invalidJournalRejected'] and r['digest']==state['eventFingerprint']
                    if r['role']=='edit' else not r['requests'] for r in shadow['browser']),'晚到行情与影子研究边界不符')
    partial['SYS40']=shadow_file
    file219,d219=receipt('reader219')
    require(d219['live'] is False and d219['pushCalls']==0 and d219['denied']==['anonymous','view']
            and d219['sha256']=='1813dc5100ced75505740d07d9eff8ccdae8f84a54a8a8672945f68432d60b51'
            and d219['rows']==5582 and d219['latest']==1797823233000
            and d219['coverage']==dict(total=5582,stale=5582,recent=0,unknown=0,future=0,verifiedLive=False)
            and set(d219['books'])=={'pool','pre'} and all(v['dataAt'] is None and v['recovered'] is False
            and v['status']=='unknown' and v['facts'] for v in d219['books'].values()),'RT091 过期报价不得确认恢复')
    file218,d218=receipt('runtime218')
    require(d218['live'] is False and d218['pushCalls']==d218['writes']==0
            and d218['denied']==['anonymous','view']
            and d218['receipts']==[dict(method=method,overall='needs-data',model='disabled',
                current=dict(status='needs-data',sourceDay=None,captureDays=0,nextAction='provide-current-day-authorized-source'))
                for method in ('GET','POST')],'RT075 空档案被误报为就绪或权限失效')
    file217,d217=receipt('fusion217')
    c217,r217=d217['counts'],d217['report']
    a217=r217['audit']
    require(not d217['live'] and not d217['pushCalls'] and d217['denied']==['anonymous','view']
            and re.fullmatch('[0-9a-f]{64}',d217['inputSha256'])
            and d217['byType']==dict(auczt=27,histzt=32,ztsent=42,zt=24)
            and c217['total']==a217['total']==125 and c217['pending']==a217['otherTarget']==27
            and c217['posthoc']==a217['posthoc']==66 and c217['backtest']==a217['historical']==32
            and not c217['matured'] and not r217['ready'] and r217['target']=='up3Next'
            and sum(v for k,v in a217.items() if k!='total')==a217['total']
            and a217['included']==r217['fusedN']==0 and len(r217['rows'])==5
            and all(x['fusedN']==0 and x['fusedRate'] is None and x['lift'] is None for x in r217['rows'])
            and d217['rendered']==['登记记录','历史回测','事后记录','其他目标或未归属','进入融合统计'],
            'RT024 原始记录、目标分离或成熟分母不一致')
    file155,d155=receipt('learning155')
    require(d155['unchanged'] and d155['model']['n']==837 and d155['model']['rules']=={'up3':49,'zt':50}
            and not d155['notifications'] and not d155['liveFused'] and d155['added']==62
            and d155['completed']==dict(pending=2,attempted=0,fetched=0,resolved=2)
            and d155['route']==dict(denied=['anonymous','view'],parameters=400,method=405)
            and all(len(v)==64 for v in d155['models'].values()),'历史回验影响正式模型、策略参数或权限')
    partial.update({'SYS39':file155,'RT024':file217})
    matches_file,matches71=receipt('match-pages')
    m71=matches71['counts']
    require(matches71['day']=='2026-12-18' and matches71['live'] is False and matches71['allStrategies'] is False
            and m71['roster']==m71['observed']+m71['unobserved']==5582
            and m71['observed']==m71['evaluated']+m71['excludedByPolicy']+m71['invalidHistory']==5577
            and set(matches71['roles'])=={'edit','view'} and matches71['roles']['edit']['retried']
            and matches71['roles']['edit']['sha256']==matches71['roles']['view']['sha256']
            and all(sum(r['pages'])==m71['matched']==215 and len(r['hits'])==6
                    and sum(r['hits'])==r['totalSignals']==227 and r['rejections']==10
                    for r in matches71['roles'].values()),'命中库分页跨批拒绝或累计计数不符')
    require(all(r['codes']==matches71['roles'][r['role']]['sha256'] for r in roles97),'原六条件命中名册或次序变化')
    file139,d139=receipt('producer-versions')
    t139=d139['counts']
    require(d139['central']=='no-freeze' and not d139['notifications'] and d139['viewerDenied']
            and d139['unchanged'] and d139['widths']==[1440,390] and d139['publications']==183
            and t139['publications']==74 and t139['sourceRowCount']==222 and t139['repeatedRows']==51
            and t139['uniqueSignalVersions']==d139['firstRegistrations']==t139['sourceRowCount']-t139['repeatedRows']
            and t139['currentSelected']==3 and t139['superseded']==168,
            '独立发布未按原始输入和模型去重，或混入决策中心冻结名单')
    file231,d231=receipt('windows231')
    t231=d231['counts']
    require(d231['central']=='no-freeze' and d231['unchanged'] and d231['viewerDenied'] and not d231['notifications']
            and d231['publications']==235 and t231['uniqueSignalVersions']==t231['sourceRowCount']-t231['repeatedRows']==221
            and t231['windowCoverage']==dict(total=1105,verified=0,pendingClose=442,missingOriginal=221,unresolved=442)
            and [x['width'] for x in d231['matureChecks']]==[1440,390]
            and all(x['windowsDue']==335 and '原价变动未知' in x['shown'] and '未复权价' in x['shown'] for x in d231['matureChecks']),
            '独立发布期限缺证或未成熟，不得冒记为已回验或中央决策')
    file232,d232=receipt('close232')
    producers232=d232['producers']
    require(d232['priorEvidence']==file231 and not d232['live'] and not d232['notifications'] and d232['viewerDenied']
            and d232['verifiedOutcomes']==0 and d232['originals']==52 and d232['symbols']==47
            and {k:v['rows'] for k,v in producers232.items()}=={'trendScan':30,'steadyUp':2,'ztPre':20}
            and all(p['rows']==p['originals'] and not p['stale'] and p['code']==q['code'] and q['tradeDate']==p['day']==d232['day']
                    and q['source']=='tencent' and q['price']==q['adjustedClose'] and q['preClose']==q['adjustedPrevious']
                    and q['quoteAt']<=q['receivedAt']<=p['capturedAt'] and q['historyReceivedAt']<=p['capturedAt']
                    and not any(q[k] for k in ('canTrade','canNotify','canTrain'))
                    for p in producers232.values() for q in [p['close']]),'收盘发布原价核对缺证或被误计为已成熟')
    partial['C37']=file232
    file154,d154=receipt('sample154')
    q154=d154['quality']
    group154,=q154['cohorts']
    audit154=d154['independent']
    require(d154['before']['duplicates']==q154['duplicates']==5 and not q154['conflicts']
            and d154['before']['cohorts'][0]['dayCluster95Pct'] is None
            and group154['category']=='backtest' and group154['count']==475==d154['seed']['total']
            and group154['misses']==len(audit154['misses'])==108 and group154['stocks']==len(audit154['sourceSHA256'])==186
            and group154['days']==len(audit154['days'])==58 and group154['hits']==sum(v[0] for v in audit154['days'].values())==367
            and group154['dayCluster95Pct']==[69.7,80.9] and d154['costs'] is None and not d154['notifications']
            and all(d154[w]['intervalDisplayed'] and not d154[w]['liveFused'] and d154[w]['counts']['backtest']==475
                    and not d154[w]['counts']['matured'] for w in ('1440','390')), '历史补录、去重归档、区间或实盘隔离不符')
    partial['STR07']=file154
    partial.update({'C16':file143,'FN061':file141,'RT091':file219})
    file149,d149=receipt('pool149')
    require(d149['mode']=='archive-turnover-stage-only' and d149['tradeKey']=='2026-12-18'
            and d149['previousSession']=='2026-12-17' and d149['roster']==5582
            and d149['files']==d149['usable']==d149['current']==d149['observed']==5577
            and d149['ranked']==5576 and d149['unknown']==1 and d149['insufficient']==[['920097',1]]
            and d149['canTrade'] is False and d149['canNotify'] is False
            and d149['rankedSha256']=='740fb7c71b515f0aafb3ed5a2bb195a9057f8a9efe2950182a7ac9cc3c160301'
            and len(d149['examples'])==3 and all(row[6]==(row[4]+row[5])/2 for row in d149['examples']),
            '历史精选池换手阶段证据有变')
    partial['MD18']=file149
    partial['FN110']=file152
    file161,d161=receipt('commit161')
    require(d161['symbol']=='002077' and d161['powerLossTested'] is False and len(d161['rows'])==5
            and {r['phase']:r['resolvedAfter'] for r in d161['rows']}==
                {'io-error':2,'staged':2,'file-sync':2,'rename':0,'directory-sync':0}
            and all((r['before']==r['recovered'])==(r['resolvedAfter']==2)
                    and r['childStopped']==(r['phase']!='io-error') and r['count']==2
                    and r['repeatResolved']==r['matured']==r['pushCalls']==0 for r in d161['rows']),
            '写入中断恢复、已保存结果或幂等重试不符')
    partial['SYS22']=file161
    partial['SYS10'],queue168=receipt('queue168')
    q168=queue168['results']
    require(queue168['controlledReplay'] and queue168['live'] is False and not queue168['queueTriggerCertified']
            and queue168['viewerDenied'] and queue168['widths']==[390,1440] and queue168['notifications']==0
            and [(r['exit'],r['pending'],r['completed']) for r in queue168['checkpoints']]==[(71,1,0),(72,0,1),(0,0,1)]
            and q168['symbol']=='600519' and q168['bars']==120 and q168['restartCaptures']==0
            and q168['attempts']==q168['revision']==1 and q168['historyHash']=='9e7a68164d58c50a30e4fd3a97debb006c87237108234a1424c949968203d18e',
            '采集队列中断、恢复或双宽页面证据不符')
    partial['SYS12'],pressure167=receipt('worker167')
    job167=pressure167['worker']
    require(job167['stocks']==100 and job167['bars']==10000 and job167['live'] is False
            and job167['revoked']==403 and job167['revokedWrites']==0 and job167['busy']==8 and job167['published']==1
            and job167['ticks']>0 and 0<job167['maxGapMs']<job167['elapsedMs']
            and not pressure167['inputs']['pushCalls'] and not pressure167['cache']['notifications']
            and {p['code'] for p in pressure167['inputs']['pages']}=={'600519','600000'}
            and all(p['importMatches'] and p['cleared'] and p['strictRefusal'] and not p['verifiedLive']
                    for p in pressure167['inputs']['pages'])
            and {(p['width'],p['kind']) for p in pressure167['cache']['pages']}=={(w,k) for w in (390,1440) for k in ('disk','cache')}
            and all(p['cleared'] and not p['invalidated'] and [x['code'] for x in p['denied']]==['000859','001258']
                    for p in pressure167['cache']['pages']),'研究任务限流、原输入、重授权或回测拒绝缺证')
    partial['SYS16'],profile166=receipt('review166')
    ui166=profile166['ui']
    require(ui166['widths']==[1440,390] and ui166['unchanged'] and ui166['viewerDenied']
            and ui166['publications']==183 and ui166['central']=='no-freeze' and not ui166['notifications']
            and profile166['before']['now']==profile166['after']['now']
            and all(len(profile166[k]['samples'])==5 and all(r['calls']==[['2026-12-18',257]]*n
                and r['ms']>0 and r['sha256']==profile166['before']['samples'][0]['sha256']
                for r in profile166[k]['samples']) for k,n in [('before',2),('after',1)]),'复盘读取重复或前后证据变化')
    partial['SYS16'],p173=receipt('workspace173')
    require(p173['ui']==ui166 and p173['now']==profile166['after']['now']
            and p173['review']['sha256']==profile166['after']['samples'][0]['sha256']
            and p173['readCost']==dict(attempts=1,completeBufferReads=257,completeBufferBytes=14100526)
            and all(len(r['ms'])==7 and min(r['ms'])>0 and sorted(r['ms'])[3]==r['medianMs']
                    for scope in ('history','review') for phase in ('before','after') for r in [p173[scope][phase]]),
            '研究历史读取或复盘回包不一致')
    partial['22.b'],review177=receipt('path177')
    path177=review177['path']
    require(review177['snapshot']==d174['historicalOnly']['snapshotId']
            and [(r['actor'],r['width']) for r in review177['roles']]==[('edit',1440),('view',390)]
            and path177['sessions']==119 and path177['baselineDate']=='2026-06-26' and path177['lastDate']=='2026-12-18'
            and path177['classification']=='unknown' and path177['volumeRatio'] is None and not path177['canTrade']
            and round(path177['quantityRatio'],2)==0.84 and round(path177['declineFromPeakPct'],2)==-11.98
            and round(path177['reboundFromTroughPct'],2)==4.12,'原指数窗口、成交量口径或分类状态不一致')
    partial['FN004'],ind179=receipt('indicative179')
    for key,pre in ind179.items():
        ch=pre['channel']
        require(pre['day']=='2026-12-21' and pre['observed']<pre['matchAt']==1797816300000 and not pre['events']
                and ch['checkedAt']<=pre['observed'] and ch['requested']==len(set(pre['codes']))==2
                and ch['count']+ch['missing']+ch['failed']==ch['requested']
                and all(pre['observed']<=r['at']<pre['matchAt'] and r['width']==width
                    and '取数失败 '+str(ch['failed'])+' 只' in r['text'] and '有效 '+str(ch['count'])+' 只' in r['text']
                    for r,width in [(pre['roles']['edit'],1440),(pre['roles']['view'],390)]),'竞价指示价批次与双端回显不符')
    require(all('603668' in r['text'] and 'HTTP 503' in r['text'] and '指示价 5.50 元' in r['text']
                for r in ind179['mixed']['roles'].values()),'竞价可用与失败未分开')
    transition=ind179['transition']
    require(all(transition['after'][role]['at']>=transition['matchAt'] and '指示报价' not in transition['after'][role]['text']
                and '09:25 集合竞价观察' in transition['after'][role]['text'] for role in ('edit','view')),'撮合后指示价仍在展示')
    partial['POOL03'],opening180=receipt('opening180')
    cutoff=opening180['liveCutoff']
    before180,after180=opening180['before'],opening180['after']
    require(cutoff['day']=='2026-12-21' and len(cutoff['indicative'])==16 and cutoff['listing']['listed']==5582
            and cutoff['qualifiedCandidates'] is None and not cutoff['finalEvidence']
            and all(r['quoteAt']<=r['receivedAt']<=r['knownAt']<cutoff['cutoffAt'] for r in cutoff['indicative'])
            and len(before180['results'])==50 and len(before180['accepted'])==13
            and not set(before180['codes'])&set(after180['codes'])
            and len(after180['rows'])==len(set(after180['accepted']))==60 and after180['stale']==44
            and all(r['price']==r['open']>0 and r['volume']>0 and r['amount']>0
                and cutoff['cutoffAt']<=r['quoteAt']<=r['receivedAt']<=after180['end']<cutoff['cutoffAt']+300000
                and (r['quoteFreshness']!='stale' or (not r['canNotify'] and not r['canTrade'] and r['code'] not in after180['instant']))
                for r in after180['rows']),'开盘价证据或即时权限未隔离')
    partial['POOL21']=file182
    partial['SYS30'],soak162=receipt('soak162')
    for mode,n in [('session',120),('device',140)]:
        run=soak162[mode]
        require(soak162['completed'] is False and run['timeout'] and len(run['rows'])==run['samples']==n
                and run['elapsedSeconds']==run['rows'][-1]['elapsed'] and all(
                    row['sequence']==i and row['role']==('view' if i%2 else 'edit')
                    and abs(row['elapsed']-30*i)<5 and row['pageBytes']>0
                    and all(row[key]==run[key] for key in ('digest','snapshot','sha','pageBytes'))
                    for i,row in enumerate(run['rows'])),'持续观测缺样或批次变化')
    partial['SYS38'],b178=receipt('boundary178')
    require(b178['before']['roles'][0]['stillVisible'] and
            all(v['prior']=='2026-12-18' and v['snapshot']==d174['historicalOnly']['snapshotId']
                and v['openAt']==1797815700000 and v['observed']*1000<v['openAt']
                and [(r['role'],r['width']) for r in v['roles']]==[('edit',1440),('view',390)]
                and all(r['at']>=v['openAt'] and r['clock']['trading'] and r['expired'] and r['cursorRejected']
                        and not r['afterReload'] for r in v['roles']) for v in b178.values())
            and all(not r['stillVisible'] for r in b178['after']['roles']),'前一交易日游标或页面残留')
    partial['SYS42']=matches_file
    scope_file,scope=receipt('match-scope')
    require(scope['totalStocks']==m71['matched'] and scope['totalSignals']==matches71['roles']['view']['totalSignals']
            and scope['novaFirstPage']==50 and scope['sequenceHash']==matches71['roles']['view']['sha256'] and scope['matchListComplete'] is True
            and scope['scanCoverage'] is None and scope['completeForScope'] is False and scope['liveCertified'] is False
            and scope['pages']==['legacy/v6-matches','legacy/v6-validation'],'旧档命中列表完整性不可替代扫描范围')
    partial['FD176']=file197
    review_file,review70=receipt('source-review')
    require(review70['day']=='2026-12-18' and review70['scope']=='retained-provider-union'
            and review70['wholeMarketCertified'] is False and review70['live'] is False
            and review70['controlledRefresh']==dict(initial=True,appeared=True,withdrawn=True)
            and set(review70['roles'])=={'view','edit'} and
            review70['roles']['view']['orderedSHA256']==review70['roles']['edit']['orderedSHA256']
            and all(r['stockCount']==r['reasons']==57 and r['peers']==1488 and r['pages']==[25,25,7]
                    and r['st']==7 and r['held'] and r['searchReset'] for r in review70['roles'].values()),
            '来源复盘双身份或受控更新证据不符')
    partial.update(dict.fromkeys(['REVIEW02','REVIEW06'],review_file))
    partial['REVIEW05']=limit_file
    partial['REVIEW04']=continuation_file
    dispatch_file,dispatch=receipt('focus-dispatch')
    require(dispatch['requested']==dispatch['invalid']==5577 and dispatch['observed']==0
            and dispatch['sourceDate']=='2026-12-18' and dispatch['live'] is False
            and dispatch['panel']==dict(archive=True,controlled=True,inconsistent=True,unrelated=True),
            '异动复核跨日回放或页面口径不符')
    partial['MD30']=file197
    partial.update(dict.fromkeys(['16.a','16.b'],file201))
    partial.update(dict.fromkeys(['FN008','POOL22','FD116'],short_close_file))
    file214,d214=receipt('archive214')
    require(all(d214[key]==d131[key] for key in d131 if key not in ('hash','rawHash'))
            and d214['rawHash']==prior131['rawHash'] and re.fullmatch('[0-9a-f]{64}',d214['hash'])
            and d214['live'] is False and d214['invalidQueries']==6 and d214['emptyProvider']=='eastmoney'
            and all(d214[key] is True for key in ('mixedBarRejected','originalRestored','viewerReadDenied')),
            'C26 逐股原档、来源或只读身份核验异常')
    partial['C26']=file214
    file216,d216=receipt('prefs216')
    require([(x['role'],x['width'],x['privateRoutes'],x['configReads']) for x in d216['paths']]==
            [('view',390,0,0),('edit',1440,20,1)] and d216['conflict']==409 and not d216['pushCalls']
            and all(x['diagnostics'] and x['settingsMatched'] and not x['writes'] and not x['errors'] for x in d216['paths'])
            and all(d216[k] is True for k in ('capZero','conflictingCapPreserved','unchangedQuietAndCooldown','viewerConfigDenied')),
            'C07 C25 首开权限、版本冲突与设置回读异常')
    partial.update(dict.fromkeys(['C07','C25'],file216))
    failure_file,failure90=receipt('directory-failure')
    require(not failure90['complete'] and not failure90['pushCalls']
            and re.fullmatch('[a-f0-9]{64}',failure90['snapshotHash'])
            and {(f['category'],f['httpStatus']) for f in failure90['failures']}=={('industry',503),('concept',503)}
            and {r['width'] for r in failure90['rows']}=={1440,390}
            and all(set(r['methods'])=={'GET'} and r['notice'].count('HTTP 503')==2
                    for r in failure90['rows']),'板块来源异常和归档读取未分列')
    partial['FN082']=failure_file
    partial['FN081']=directory_read_file
    partial['SYS06']=file224
    partial['STR01']=file226
    decision_file,decision=receipt('decision-source')
    require([x['endpoint'] for x in decision['checks']]==['live-market','decision-pipeline']
            and all(x['denied']==['anonymous','view'] and x['wrongMethod']==405
                    and x['rejected']==[400,400,400,422,400,400,400,422,422,422,413] for x in decision['checks'])
            and decision['aborted'] and decision['retry']==503 and not decision['ok']
            and decision['sourceFailed']=='eastmoney-market-snapshot' and decision['scope'] is None
            and 'ranked' not in decision['keys'] and decision['pushCalls']==0 and not decision['live'],
            '研究主链路供数失败不得产生排名或计真实成功')
    partial['RT065']=decision_file
    partial['RT082']=file153
    partial.update(dict.fromkeys(['C34','RT041','RT097','RT098'],recover_file))
    partial.update(dict.fromkeys(['RT003','RT019','RT049'],action_file))
    reconnect_file,reconnect105=receipt('release-reconnect')
    require(reconnect105['before']==reconnect105['recovered']==dict(requests='unconfigured',command='empty',
            publish='rejected',update='rejected') and reconnect105['queueCreated'] is False
            and reconnect105['notifications']==0 and reconnect105['offline']==dict.fromkeys(reconnect105['before'],'TypeError'),
            '断网后发布路由状态或重试范围变化')
    partial.update(dict.fromkeys(['RT053','RT054','RT055','RT056'],reconnect_file))
    for first,last in [(187,195),(205,213),(234,242),(251,258)]:
        partial.update(dict.fromkeys(['FD%03d'%i for i in range(first,last+1)],action_file))
    partial.update(dict.fromkeys(['FD209','POOL03'],file183))
    partial.update(dict.fromkeys(['FD191','POOL02'],file186))
    partial.update(dict.fromkeys(['FD243','FD244','FD251','FD252','POOL20'],file185))
    partial.update(dict.fromkeys(['FD225','FD226','FD234','FD235','EV08'],file193))
    partial.update(dict.fromkeys(['FN005','POOL04','C23','REVIEW09'],file221))
    partial.update(dict.fromkeys(['REPORT05','MD13'],file194))
    partial.update(dict.fromkeys(['R06','R09'],file205))
    partial['R16']=file203
    partial.update(dict.fromkeys(['POOL22','FD116'],file189))
    recovery_file,recovery=receipt('read-recovery')
    read_boundaries={'RT024':('GET E','no-samples'),'RT052':('GET V','unavailable-counts'),
                     'RT075':('GET E、POST E','needs-data'),'RT091':('GET E','incomplete-evidence')}
    require(not recovery['live'] and recovery['pushCalls']==0 and len(recovery['checks'])==5
            and not signed.intersection(read_boundaries),'隔离权限核验范围错误')
    for key,(contract,expected) in read_boundaries.items():
        rows=[r for r in recovery['checks'] if r['task']==key]
        require('、'.join(r['method']+' '+r['role'] for r in rows)==contract and all(
            tasks[key]['独立验收对象']==r['path']+' 路由权限及异常边界 '+contract
            and r['anonymous']=='denied' and r['viewer']==('denied' if r['role']=='E' else 'restricted-read')
            and r['noStore'] and r['trackedStoresUnchanged'] and r['recovered']==expected
            and (r['unsupported'],r['duplicate'],r['badBody'])==(405,400,400)
            and r['offline']==dict(error='TypeError') and r['online']==dict(status=200,ok=True)
            for r in rows),'权限、拒绝与断网恢复不完整 '+key)
        proofs[key]=recovery_file
    raw_file,raw_close=receipt('history-original')
    require(tasks['FN110']['独立验收对象']=='historyRefresh · 刷新历史 POST /api/research/history-refresh'
            and raw_close['source']['confirmation']=='tencent' and raw_close['source']['kind']=='ths-realhead-close'
            and not raw_close['live'] and not raw_close['pushCalls']
            and raw_close['negative']=='temporary open=9.65 rejected before promotion'
            and [v['width'] for v in raw_close['views']]==[1440,390]
            and all(v['check']['matched'] and v['check']['provider']=='sina'
                    and v['check']['shares']==v['check']['reportedShares']==22578198
                    and v['check']['day']==v['scan']['to']=='2026-12-21'
                    and v['scan']['symbol']=='600884' and v['scan']['priceBasis']=='qfq'
                    and v['scan']['bars']==141 and v['scan']['observedAt']==1797852942308
                    and v['check']['receivedAt']==1797854507253 for v in raw_close['views']),
            'FN110 历史刷新和原档核对不符')
    proofs['FN110']=raw_file
    native_momentum_file,native_momentum=receipt('native-momentum')
    require(tasks['FN005']['独立验收对象']=='intraday · 盘中强势 GET /api/intraday-strong'
            and native_momentum['replaySHA256']==hashlib.sha256((DOCS/file200).read_bytes()).hexdigest()
            and not any(native_momentum[k] for k in ('live','physicalDevice','pushCalls'))
            and [(r['role'],r['width']) for r in native_momentum['views']]==[('edit',1440),('view',390)]
            and all(r['expiredRejected'] and r['visibilityExpired'] and r['detailRows']==len(d200['pendingInputs'])==164
                    and r['version']==d193['paths'][0]['data']['stockSnapshotVersion']
                    and '条件排除 4259 只 · 未判定 164 只' in r['summary'] and '零命中' not in r['summary']
                    for r in native_momentum['views']), '动量原入口、角色、缺项及过期回放不符')
    proofs['FN005']=native_momentum_file
    native_file,native=receipt('native-factors')
    _,archives=receipt('history-conflict')
    require(native['inputs']==archives['inputs'] and native['day']=='2026-12-21'
            and native['viewerLinkHidden'] and native['notifications']==0
            and [v['width'] for v in native['pages']]==[390,1440]
            and len({v['digest'] for v in native['pages']})==1
            and all(v['requests']==['POST'] and len(set(v['missing']))==8
                    and all(text in v['card'] for text in ['本地模型 · 未启用','样本外验证','未执行计算','禁止自动晋级和交易'])
                    and all(text in v['display'] for text in v['missing']) for v in native['pages']),
            'C21 冻结入口、原档或逐股缺项不一致')
    proofs['C21']=native_file
    move_file,movement=receipt('move-pages')
    proofs['SYS38']=move_file
    recovered_file,recovered=receipt('pool-recovered')
    continuation_live_file,continued=receipt('continuation-recovered')
    decline_file,decline=receipt('down-archive')
    require(continued['day']==recovered['day']==decline['day']=='2026-12-21' and continued['prior']==pool['day']
            and continued['historicalOnly'] and recovered['historicalOnly']
            and continued['reportSHA256']==recovered['reportSHA256']
            and continued['poolReceivedAt']==recovered['poolReceivedAt']>1797866500240
            and continued['checked']==117 and continued['sealed']==recovered['sealed']==86
            and continued['broken']==recovered['broken']==len(recovered['brokenRows'])==31
            and len({r['code'] for r in recovered['brokenRows']})==31
            and all(r['day']==continued['day'] and r['broken'] and not r['limitUp'] and r['firstSealTime']
                    and r['limitUpPrice']>r['price']>0 and abs(r['reportedPct']-r['pct'])<=.011
                    for r in recovered['brokenRows'])
            and continued['priorCount']==50 and [(x['level'],x['total'],x['promoted']) for x in continued['stages']]
                ==[(3,2,1),(2,8,5),(1,40,3)]
            and continued['notifications']==recovered['notifications']==0
            and [(x['width'],x['role'],x.get('target',x.get('focus'))) for x in recovered['paths']+continued['paths']]
                ==[(1440,'edit','REVIEW02'),(390,'view','REVIEW03'),(1440,'edit','REVIEW04'),(390,'view','REVIEW05')],
            '恢复后的收盘池、逐股原件或晋级人数不符')
    require(continued['packetHashes']['down']==decline['packetHash'] and not decline['reasonVerified']
            and len({r['source']['c'] for r in decline['rows']})==len(decline['rows'])==continued['down']==10
            and all(x['c']==q['code'] and q['quoteSource']=='tencent' and q['tradeDate']==decline['day']
                and x['p']/1000==q['price'] and abs(q['pct']-x['zdp'])<=.011 and x['days']>0 and x['oc']>=0
                and x['hybk'] and x['lbt'] and q['quoteAt']<=q['receivedAt']<=decline['knownAt']
                for r in decline['rows'] for x,q in [(r['source'],r['independent'])]),
            '跌停归档与独立收盘核对不符')
    proofs['REVIEW04']=decline_file
    boundary_file,boundary=receipt('runtime-authority')
    require(boundary['status']=='needs-data' and boundary['unchanged'] and boundary['protectedFiles']==23
            and not boundary['modelEnabled'] and boundary['notifications']==0
            and re.fullmatch('[a-f0-9]{64}',boundary['fingerprint'])
            and boundary['views']==[dict(width=w,method=m,negative=f,cleared=True,recovered=True)
                for w,m,f in [(1440,'GET','autoPromotion'),(390,'POST','productionStrategyChanged')]],
            '学习预检与代理日志未隔离或恢复')
    proofs['SYS39']=boundary_file
    daily_file,daily=receipt('daily-empty')
    pub=daily['basis']['publication']
    require(len({r['code'] for r in daily['sources']})==len(daily['sources'])==daily['basis']['totalN']
            ==daily['basis']['freshN']==pub['scanned']==pub['excluded']==6
            and all(r['day']==daily['basis']['day']==daily['basis']['expect'] and r['receivedAt']<=pub['scannedAt']
                    and re.fullmatch('[a-f0-9]{64}',r['sha256']) for r in daily['sources'])
            and pub['skipped']==dict(suRun=4,trSealed=1,suGentle=1)
            and all(sum(r['review']==key for r in daily['sources'])==n for key,n in pub['skipped'].items())
            and pub['screened']==pub['unjudged']==daily['pushCalls']==0 and not pub['codes']
            and daily['retry']['ok'] is False and daily['retry']['t']>pub['scannedAt']
            and [(c['run'],c['stamp'],c['route'],c['role']) for c in daily['checks']]==[
                (run,label,route,role) for run,label in [('not-run','未运行'),('empty','零命中'),('unconfirmed','未判定')]
                for route,role in [('/','edit'),('/m','view')]],'原池扫描三态或排除依据不符')
    state_file,state_run=receipt('state-soak')
    points=state_run['readings']
    release=state_run['release']
    original=''.join(json.dumps(row)+'\n' for row in points).encode()
    require(hashlib.sha256(original).hexdigest()==state_run['logSHA256'] and state_run['samples']==len(points)==241
            and state_run['elapsed']==points[-1]['elapsed']>=7200 and state_run['notifications']==0
            and not state_run['errors'] and state_run['serviceStopped'] and release['listenerClosed']
            and release['rootReleased'] and release['processReleased'] and release['started']<=points[0]['wall']
            and release['observedStop']>=points[-1]['wall']+10,'两小时状态页连续性或退出释放凭据不符')
    require(all(r['sequence']==i and r['role']==('view' if i%2 else 'edit') and r['sha']==state_run['commit']
                and 0<r['pageMs']<30000 and min(r['rss'],r['threads'],r['fd'],r['diskBytes'])>0
                and 0<=r['elapsed']-30*i<30 for i,r in enumerate(points))
            and {r['trading'] for r in points}=={False,True}
            and all(0<b['wall']-a['wall']<60 and abs((b['wall']-a['wall'])-(b['elapsed']-a['elapsed']))<1
                    and all(b[k]>=a[k] for k in ('cpu','readBytes','writeBytes'))
                    for a,b in zip(points,points[1:])),'角色、时间或进程资源原始点不符')
    for key,summary in state_run['resources'].items():
        values=[row[key] for row in points]
        require(summary==[values[0],min(values),max(values),values[-1],state_run['postClose'][key]],'进程资源摘要不符')
    proofs['SYS30']=state_file
    proofs['EV08']=daily_file
    refs = reference_index(tasks)
    original_fields, original_routes, _ = evidence(tasks, report, dict(day=report['closeScan']['day'],routes={},fields=[]))
    result = []
    for k, r in tasks.items():
        entry = dict(id=k, signed=k in signed)
        if k in refs:
            entry['references'] = refs[k]
        issues = list(problems.get(k, []))
        if k in ('C13','C14'):
            entry['reviewProof']=access_file
        elif k=='C09':
            entry['reviewProof']=risk_file
        elif k=='RT052':
            entry['reviewProof']=file215
        elif k=='RT075':
            entry['reviewProof']=file218
        elif k in ('FN011','FN099','FN101','C32'):
            entry['reviewProof']=learning_file
        elif k in ('STR04','STR05','STR09'):
            entry['reviewProof']='fayo-1149-strategy-scope.json'
        elif k=='R06':
            entry['reviewProof']=radar_file
        elif k=='C40':
            entry['reviewProof']=supply_file
        elif k in ('C28','FN043'):
            entry['reviewProof']=authority_file
        if k in ('C03','C06','C20'):
            entry['reviewProof'] = link_file
        if k in ('POOL01','POOL10'):
            entry['partialObservationProof']=observed_file
        if k in ('FN005','POOL04','EV08'):
            entry['momentumReadProof']=[file193,file200,native_momentum_file]
        if k in ('REVIEW02','REVIEW03','REVIEW04','REVIEW05'):
            entry['recoveredPoolProof']=recovered_file
            entry['recoveredSupplementProof']=continuation_live_file
        if k in ('FN112','RT071'):
            require(standalone['archiveSHA256']==continued['marketSHA256'],'收盘名册原件不符')
            entry['archiveBreadthProof']=breadth_derived
        if k in ('51.a','51.b','51.c','51.d','FN096','RT064'):
            entry['comparisonCoverageProof']=comparison_file
        if k in partial:
            entry['reviewProof']=partial[k]
        if k in ('C04','FN017','REVIEW08','RT090'):
            entry['auctionEntryEvidence']=[file199,frozen_file,switched_file,next_bar_file]
        if k in cache_business-{'FN105','FN108'}:
            issues.append('双股历史读写与账本已接通，回源接收时点不能证明逐日首次可知时间')
        if k == 'FD031':
            require(fields[k] == {'C06':'ok-null'}, '历史日线不得带入实时报价时点')
            issues.append('历史日线按原契约必须为空，不计实值')
        if k in proofs:
            entry['proof'] = proofs[k]
        elif k in fields or k in routes:
            require((k not in fields or fields[k] == original_fields.get(k)) and
                    (k not in routes or routes[k] == original_routes.get(k)), '字段或接口缺独立实测来源 '+k)
            entry['proof'] = proof
        if k in fields:
            entry['fields'] = fields[k]
            issues.extend(card+' '+state for card, state in fields[k].items() if state != 'ok')
        if k in routes:
            entry['read'] = routes[k]
            if routes[k] != '已读取':
                issues.append(routes[k])
        if k in signed:
            status, reason = 0, '#168 已签范围'
        elif k=='MD05':
            page_file,page=receipt('focus-page')
            single_file,single=receipt('focus-single')
            pair_file,pair=receipt('focus-comparison')
            for report in (page,single,pair):
                require([(v['width'],v['role']) for v in report['views']]==[(1440,'edit'),(390,'view')],'检测中心双端证据缺失')
            for view in page['views']:
                tx,em=(view['providers'][source] for source in ('tencent','eastmoney'))
                require(tx['receipt']['requested']==tx['receipt']['inWindow']==em['receipt']['unavailable']==3
                        and tx['display']['过期占比']=='0%' and em['display']['过期占比']=='未知'
                        and tx['display']['争议拦下占比']=='0%' and em['display']['争议拦下占比']=='未知','来源分母错误')
            require(all(v['summary']['compared']==0 and '核价冲突率 未知' in v['text'] for v in single['views'])
                    and all(v['summary']['compared']==v['summary']['agreement']==1 and v['summary']['conflict']==0
                            and '核价冲突率 0%' in v['text'] for v in pair['views'])
                    and pair['code']=='600519' and not pair['canTrade'] and not pair['canNotify'] and not pair['certifiedLive']
                    and [(r['provider'],r['observedPrice'],r['quoteAt']) for r in pair['sources'] if r['status']=='eligible-for-comparison']
                    ==[(k,1500,1797903645000) for k in ('tencent','sina')],'多源比较范围不符')
            entry.update(proof=page_file,comparisonEvidence=[single_file,pair_file])
            status,reason=0,'冻结检测中心按来源请求股次核过期占比。核价按有效比较计冲突率，单源未知，同刻双源 0/1。'
        elif k in ('MD06','MD08'):
            entry['focusProof']='fayo-1149-focus-comparison.json'
            status,reason=1,('调序依据和样本已接入冻结检测中心，实测未满三批，待连续同样本接管与回退。' if k=='MD06' else
                             '600519 腾讯和新浪同刻同价，东财 302 已拒。上游独立性未认证，不放行策略。')
        elif k in ('FD191','FD209'):
            status,reason=2,'双宽重算与逐值取证已接。旧真实重算有入选行但无有效即时价。隔离样本仅核原价分列及过期，待自然盘中同批报价与页面核对。'
        elif k in ('FD225','FD226','FD234','FD235'):
            status,reason=1,'原生涨速的原价、来源、独立时间与批次截止已接入扫描和两端读取、编辑重算。隔离样本只验名单和数量机制。真实 164 只缺 f22，待真实入选行及分母核对。'
        elif k in ('FD243','FD244','FD251','FD252'):
            status,reason=1,'洗盘读取与重算已接同批板块校验、候选行及未判定数量。12/21 全批 5574 只回放，量价初选 574 只，按原值剔除市值不足 75 只，499 只缺板块归属。待同日热度和真实入选行、数量逐值集成。'
        elif k=='FD238':
            status,reason=1,'双宽编辑重算与分价已接，真实动量批缺原生涨速，无可核对的入选行。待接入有效涨速并实测同批独立报价。'
        elif k in ('SYS08','SYS12'):
            status,reason=2,'研究档案待读、工作线程和逐批时点已接入。历史过期门禁及隔离风险专位已验证，待同名册自然连续竞价有实际积压时复核扫描耗时、排队与饥饿。'
        elif k=='MD14':
            status,reason=2,'增量历史、缺页补采和去重已集成。5574 条原始历史回放仅补 3 页，重启后相同收盘快照。待自然盘中同一名册实测断档、补回和发布时效。'
        elif k=='ACT13':
            entry['frozenSwitchProof']=[native_switch_file,switch_guard_file]
            status,reason=2,'原抽屉三股双角色及冻结首页切换已核，回放两端逐点对照 82 个做T区间，拒绝迟到、错股并验证重试。按授权免手机实机，待自然盘中连续切换。'
        elif k=='MD24':
            status,reason=2,'前五日均量、均换手率及两种倍数已分列，腾讯报价与同花顺日线双宽回放逐值复算，已接自然盘中原报价分钟采证。待连续竞价实测。'
        elif k=='MD21':
            status,reason=1,'统一股数已接入冻结图表和个股摘要，三股双端核对原始股数与整手差。待带证券标识和单位的科创板逐笔原量。'
        elif k=='EV06':
            status,reason=1,'双端同批 3 股各 60 日 OHLC、82 个做T区间已逐值复核。未覆盖全部复盘结论与图表。'
        elif k in trading:
            status, reason = 2, '待自然盘中时效或同批报价'
        elif k in external or k in outside:
            status, reason = 4, 'D24' if k in external else 'E43'
        elif k == 'FN029':
            quick_file,quick=receipt('quick-declaration')
            first,last=quick['rows']
            obs=first['observation']
            require(quick['scope']=='temporary-manual-declaration' and quick['notifications']==0 and
                    quick['window']==['2026-12-22','morning-continuous-window'] and quick['viewDenied']==200 and
                    [(r['width'],r['shares']) for r in quick['rows']]==[(1440,100),(390,300)] and
                    obs==last['observation'] and obs['code']=='600519' and obs['priceBasis']=='unadjusted' and
                    obs['quoteSource']=='tencent' and obs['price']==1495.93 and
                    1797903000000<=obs['quoteAt']<=obs['receivedAt']<=obs['observedAt']<=first['readAt']<last['readAt']<1797910200000
                    and obs['observedAt']-obs['quoteAt']<=15000 and '新申报' in first['preview']
                    and '成本 1495.93 保留' in last['preview'] and all('已锁仓' in r['screen']
                    and all(v in r['screen'] for v in ('600519','1495.93',str(r['shares'])+' 股')) for r in quick['rows']),
                    '快捷锁仓双端回读、时间、身份或成本不符')
            entry['proof']=quick_file
            status,reason=0,'冻结入口隔离申报簿，盘中腾讯未复权报价核价后 100 股锁仓，触控改为 300 股保留成本。双端重载、观看拒写，无交易。'
        elif k in ('FN117','ACT05','UI11','C22'):
            entry['proof']={'C22':'fayo-1149-score-close-identity.json','FN117':'fayo-1149-native-workbook.json',
                            'UI11':pages129_file,'ACT05':pages129_file}[k]
            status,reason=0,{
                'FN117':'冻结入口双宽切表、旧表拒绝、异常格式与断线重试、查看隔离。只验预览。',
                'ACT05':'原日线、命中、量化及评分双角色分页和重试。原始分母分开核对。',
                'UI11':'原生收盘归档双角色翻页、错批重试、跳股返回、切池迟到和跨开盘撤回。',
                'C22':'历史评分双角色核对启动、停止等待、任务身份、版本及重启恢复。未签历史可成交。'
            }[k]+' 移动为触控浏览器，按授权免实机。'
        elif k=='SYS28':
            entry['proof']='fayo-1149-authority-isolation.json'
            status,reason=0,'真实历史报价隔离静默申报不影响双模拟账、通知或发布，双入口切换后只读拒绝四类私密读取。未连接券商。'
        elif k=='MD12':
            entry['proof']='fayo-1149-frozen-conflicts.json'
            status,reason=0,'同批重复与冲突分开核验。双端个股冲突清价保留原值，旧包不恢复，复用真实重复回执及全批故障对照。'
        elif k=='MD11':
            entry['proof']='fayo-1149-bound-rules.json'
            status,reason=0,'同股跨端分析、日线及规则凭据与同批命中、评分和十四条件一致。验证收盘共享，未计盘中时效。'
        elif k=='C26':
            status, reason = 1, '原卡采集和只读回读已核，切换来源空档、混源拒绝、查看身份隔离通过。复用 FN078 及 FN117 导入预览证据，已按授权免手机实机，双宽核对 600884 新浪原档及记忆错股恢复。板块关联和决策链尚缺真实成功回包，保留待集成。'
        elif k in ('FN105','FN108'):
            entry['proof']=archive_scan_file
            entry['priorCacheProof']=chain_file
            status,reason=0,'C31 双宽编辑实操。600884 校验原响应全部 120 根，保留 1 根收盘当日、119 根补录时点。内存和磁盘复算十项、逐条核对十七条判据，原档失效拒绝。限接收后形态扫描。'
        elif k in ('FN038','FN039'):
            status, reason = 1, '已接原模拟盘，非空故障注入及重启核对完成，待集成实际异常历史副本复核，不以构造流水计完成'
        elif k in batch:
            status, reason = 0, batch[k]
        elif k in access_actions or k in access_fields:
            status, reason = 0, '临时原账户双角色改密、授权与撤权及独立回读，未验证真机或验证码投递'
        elif k in diagnostic_tasks:
            status, reason = 0, '编辑原报告与只读覆盖视图、错误输入及双身份拒绝核验，组件和研究完整性另计'
        elif k in check_fields:
            status, reason = 0, '空申报原巡检双宽实读，三卡共用服务端时间与整数零，缺字段清旧值，未发送通知'
        elif k in risk_tasks:
            status, reason = 0, '双宽原巡检取消、确认与零触发，三条历史报价不作实时判断，不证明通知送达'
        elif k in learning_tasks:
            status, reason = 0, '原学习状态和运行条件双宽读取，空样本与未配置保留，不证明推理成功'
        elif k=='SYS30':
            status, reason = 0, '同一服务 C01 双角色单段两小时 241 点，CPU、内存、磁盘、线程、句柄及退出释放实证，未覆盖外部采集负载。'
        elif k in authority_tasks:
            status, reason = 0, '临时模拟账本审计、配置、预检、导入及状态回读，版本与拒绝路径核对，未连接券商'
        elif k in radar_tasks:
            status, reason = 0, '编辑与查看双宽原雷达、行情总览、审查历史无当日进度，未证明有信号回执'
        elif k in ('C39','RT020'):
            status, reason = 0, '助手预览及原设置回读，分页冲突、撤销和异常恢复已核，未验证真实发送'
        elif k in book_tasks:
            status, reason = 0, 'C08/C09 临时申报簿真实页面写入、持久化及恢复，非券商持仓证据'
        elif k=='FN015':
            status, reason = 0, '原抽屉指定日标记、同股同批及历史只读边界，空信号不推断命中'
        elif k=='FD102':
            status, reason = 0, '三张卡空仓状态及申报簿加载、估值、缺价分支，不证明真实持仓或盈亏'
        elif k in core_tasks:
            status, reason = 0, ('原资产簿编辑身份申报、刷新回读与自选同股核验，非真实账户持仓'
                if k=='FN021' else '正常启动双宽度原池进入详情及十四条件、36条规则，同一批次和报价凭证')
        elif k in page_tasks:
            status, reason = 0, '原入口收盘复算双角色展开、逐页读回、同游标断线恢复；限已知命中与预筛评分，不作正式全市场认证'
        elif k in cache_routes:
            status, reason = 0, '历史工作台真实双股回执、角色隔离、范围、错误方法与断线恢复'
        elif k=='FN010':
            status, reason = 0, '原指数雷达双角色四项回执、失败清空与重试恢复，限历史参考'
        elif k in archive_tasks:
            status, reason = 0, 'C24 真实封存日线、分页、版本回放及导出一致，重复提交复用原件，消息未获准入'
        elif k in read_boundaries:
            status, reason = 0, '仅路由权限及异常边界。原角色、拒绝、断网重试恢复及受监测存储不变已核，原卡业务缺口保留'
        elif k in role_tasks:
            status, reason = 0, '只读路由原角色、匿名、错误方法、重复参数及恢复回包已核，未配置和收盘降级不作业务成功'
        elif k in receiver_tasks:
            status, reason = 0, 'C38 双角色独立保存、版本校验及重载，未开启通知或发送'
        elif k in config_tasks:
            status, reason = 0, 'C07、C25、助理订阅实际设置写入及重载、越权和版本冲突拒绝，临时邮件配置不代表投递成功'
        elif k in device_tasks:
            status, reason = 0, 'C15 双会话授权与期限核对，拒绝越权，页面清理两次均为零且保留活跃授权；过期、重复及回滚为专项用例'
        elif k in observe_tasks:
            status, reason = 0, '战法实验台真实采集、保存、页面展示与权限拒绝，100个判据中44可判、56明确缺失'
        elif k in queue_tasks:
            status, reason = 0, '本地队列与复访档案对账、页面回读、权限拒绝及损坏恢复，触发来源未认证'
        elif k in writes:
            status, reason = 0, ('C15 编辑审批界面与申请端核对' if k.startswith('FN') else
                                 '模板及自选写入、重读、拒绝与保留验证')
            if k.startswith('RT'):
                entry['writeProof'] = business_file
        elif k in permission:
            status, reason = 0, 'C15 原页面证据及临时实例真实双角色 POST、拒绝和回读'
        elif k=='FD148':
            # The original workbook explicitly requires null. Keep all four
            # ok-null positions outside the non-null exactFields numerator.
            status, reason = 0, '原表 L151 要求 null。沪深同日原披露与双端四卡逐值核对，明确无源报价时点，不计实时或实值。'
        elif k in fields and all(x == 'ok' for x in fields[k].values()):
            status, reason = 0, '全部关联卡片字段严格符合'
        elif k=='EV08':
            status,reason=0,'原池双角色实操，区分未运行、扫描范围内有效零命中和复扫失败未判定。'
        elif k=='SYS39':
            status,reason=0,'原学习页历史处理与影子代理隔离，正式模型及门槛不变。预检拒绝当前或上次研究权限冲突，未证明实盘效果。'
        elif k=='REVIEW04':
            status,reason=0,'两日归档分别 12、10 只。原复盘双入口逐股核对跌停天数、行业、收盘价与开板记录。来源未给出已核实的跌停原因，保留待核，未签收。'
        elif k=='SYS38':
            status,reason=0,'来源异常、日线重用及后台版本更替经原档核对，过期隐藏，冻结记录不追改。仅核治理行为。'
        elif k=='C21':
            status,reason=0,'冻结双宽进入工作台，编辑显式计算两股，逐股列出八项缺失。模型未启用，无样本外报告。观看隐藏操作，真机另验。'
        elif k=='FN005':
            status, reason = 0, '原 GET 编辑与观看实读，原批次在冻结入口及指定详情页回放。164 只缺涨速未判，过期隐藏，观看无重算入口。仅核读取动作，不认定动量入池或实际命中。'
        elif k=='FN110':
            status, reason = 0, '编辑刷新后同股扫描。腾讯新取与重试、同花顺长窗复用、杉杉股份末日对照独立新浪不复权原档，差异阻断发布。仅核本动作，无实时或全量持久化承诺。'
        elif k in ('51.a','51.b','51.c','51.d','FN096'):
            status,reason=3,'原完整实验双宽逐项展示 54 个策略。600884 新浪未复权 120 日均为后取，缺共同可判窗口、历史状态、同基准及可成交依据，禁止用自报条件排名。'
        elif k=='20.a':
            status,reason=3,'同花顺同窗封板题材逐组新增、退出、延续已接复盘。旧档未列前日独有。待连续多日同源成员、真实资金迁移及策略滞后研究。'
        elif k in ('FD155','FD156','FD157','FD158'):
            status,reason=1,'C23、C37 共用原冻结入选行及五期限。双端原服务隔离对照通过。待事前真实入选及目标日原档，未补记真实字段覆盖。'
        elif k=='FN099':
            status,reason=1,'冻结双端已接确认处理和回执。原历史副本仅核补齐机制，待事前真实信号和独立目标日证据，不以空库或历史回测代签。'
        elif k=='45.a':
            status,reason=1,'C37 接通冻结门禁逐股后效。真实独立扫描未混入中央选股，隔离工程样本验证后效与冲突撤回。待真实事前冻结样本、成熟收盘和同起点基准集成，不认定过滤价值。'
        elif k=='FN093':
            status,reason=1,'战法台同股原档双宽实算，四项因子未证实调整版本，不能以估算替代实报成交额。待带时点的价格与量复权版本、实报成交额同日集成及真机。'
        elif k=='FN115':
            status,reason=1,'双宽实际切股及独立导入，跨日拒绝，来源不齐不作完整对照。待同股同日完整十四条件、八字、GPT与Python独立输入及真机。'
        elif k=='FN111':
            status,reason=1,'双宽收盘档、显式导入与真实盘中批次隔离回放。名册5582，收到2400，15秒有效2316，覆盖不足不判定。待自然盘产品联验及同日独立评分。'
        elif k in ('FN113','FN114'):
            status,reason=1,'双入口共用评分输入。无关文件本地拒绝，覆盖率越界拒绝，断线后重试主源仍不可用。历史宽度只读。待盘中真实快照与原候选、同日独立评分集成及真机。'
        elif k=='RT065':
            status,reason=1,'决策链匿名和观看锁定，原工作台错误输入、断线、重试与历史降级已核。待真实主源恢复后核对同批原候选与独立评分。'
        elif k=='FN083':
            status,reason=1,'原 C26 已接同日冻结目录、手动选择、重叠与相关读回及变更撤回。受控输入只验工程，待真实同刻成员和行情档案核对。'
        elif k=='RT082':
            status,reason=1,'双宽从 C26 进入板块关系实验，锁定、参数、断线和目录异常恢复已核，空档不导出关系。待真实同期冻结成员与行情档案集成。'
        elif k=='FN112':
            status,reason=1,'原台主源 HTTP 502 时可独立读取 5574 条历史收盘观测，不依赖扫描。待自然盘中真实主源、候选与独立评分同批核对。'
        elif k=='RT071':
            filename,attempt=receipt('breadth-retry')
            require(attempt['anonymousDenied'] and attempt['viewerDenied'] and attempt['notifications']==0
                    and attempt['invalidScope']==attempt['invalidBody']==400 and attempt['method']==405
                    and attempt['retryHttp']==200 and 'no-store' in attempt['cacheControl']
                    and not attempt['providerAvailable'] and attempt['provider']['sourceFailed']=='eastmoney-breadth'
                    and attempt['isolatedTest']['revokedHttp']==403
                    and attempt['isolatedTest']['upstreamCallsBeforeRetry']==1,'市场宽度断网、权限或并发回执不符')
            entry['reviewProof']=filename
            status, reason = 1, '固定范围并发读合并、撤权隔离、断网清旧与重试已核。真实源未取得，待集成复验有效原始分页。'
        elif k in ('STATE05','STATE06','STATE07','STATE08'):
            entry['marketRecoveryProof']=interruption_file
            status, reason = 1, 'Muse 双宽真实收盘选股→分析及日线，断网、503 清旧，重新读取同一报价，撤去请求凭证清除选择。待其余业务链集成复核，不签全系统。'
        elif k in ('FN103','FN104'):
            entry['frozenLedgerProof']=frozen_import_file
            if k=='FN103':
                entry['archiveObservationProof']=scan_archive_file
                entry['importScanProof']=import_file
                status, reason = 1, 'C30 双宽导入 600884 未复权 120 根，扫描核价、四类错配拦截和重试。原档首次观测当日 1 根、后补 119 根，待连续当日证据及证券状态，不外推历史可成交。'
            else:
                status, reason = 1, 'C30 双宽导入账本已接逐日净值、订单、持仓与统计核对。600884 缺历史证券状态拒绝且清空旧结果。待具备原始逐日状态和可知时间的真实回测正例。'
        elif k in ('FN106','FN109'):
            status, reason = 1, 'C31 内存与磁盘复用账本明细及期末原价对账。双宽双股前复权样本拒绝成交，断网后重试。待未复权、历史状态和首次可知时间齐全的真实账本正例。'
        elif k in ('REPORT03','REPORT04'):
            entry['reviewProof']=export_file
            status, reason = 1, '已接原始卡片与读写字段、单轮和累计差异、正式批次及原件提交索引。待最终产品回归后按受测版本集成核对。'
        elif k in ('C04','FN017','REVIEW08'):
            status, reason = 1, '已接冻结入口。11 只原档、106 分钟点、缺档与迟到错股隔离已核。次交易日仅独立日线验证，待同股成熟信号与真机集成。'
        elif k=='RT103':
            probe_receipt=json.loads((DOCS/'fayo-1149-cross-session.json').read_text(encoding='utf8'))['privateProbe']
            require(set(probe_receipt['denialMatrix'])=={'anonymous','viewer','expired','declined','override','unconfigured'}
                    and all(row['denied'] is True for row in probe_receipt['denialMatrix'].values())
                    and probe_receipt['pushCalls']==0 and probe_receipt['historyUnchanged'] is True,'私密自检拒绝证据不完整')
            entry['reviewProof']='fayo-1149-cross-session.json'
            status, reason = 1, '私密自检互斥与授权复查，隔离六类拒绝无发送，待集成核对原始回执及重试恢复'
        elif k in todo or (k in fields and any(x in ('missing', 'invalid', 'undetermined') for x in fields[k].values())) or (k in routes and issues):
            status, reason = 3, '307 原号' if k in todo else '集成复核缺口'
        else:
            status, reason = 1, '滚动转出待集成' if k in work else '原代码完整待集成'
        entry.update(state=status+1, basis=reason)
        if issues:
            entry['checks'] = issues
        result.append(entry)
    capital_file,capital_case=receipt('bse-turnover')
    north=capital_case['bse']
    proof_pages={page['sourceHash'] for page in north['pages']}
    audit=capital_case['independent']
    require(capital_case['listed']==sum(capital_case['boardCounts'].values())==5582
            and north['source']=='bse' and north['scope']=='bse-listed-company'
            and north['sourceHash'] is None and len(proof_pages)==len(north['pages'])==18
            and north['tradeDate']==capital_case['day']=='2026-12-21'
            and north['observed']==capital_case['boardCounts']['北交所']==360 and north['consistent']==350
            and north['different']==len({r['code'] for r in audit['differences']})==10
            and north['zeroVolume']==north['unavailable']==capital_case['pushCalls']==0
            and audit['decisionUsable'] is audit['verifiedLive'] is False
            and {(v['role'],v['width']) for v in capital_case['views']}=={('edit',1440),('view',390)}
            and all(v['marketOverviewMatched'] and v['pageHashes']==18 and v['batchAt']==north['availableAt']
                    for v in capital_case['views']), '北交所分页、双端复算或用途证据不完整')
    for item in result:
        if item['id'] in ('MD23','C02'):
            item['capitalReviewProof']=capital_file
    gap_file,gap_case=receipt('close-input-gap')
    gap=gap_case['gap']
    gcounts=gap['counts']
    require(gap_case['isolatedEmptyHistory'] is True and gap_case['physicalDevice'] is False and gap_case['pushCalls']==0
            and gap['kind']=='close-input-gap' and gap['historicalOnly'] is True
            and all(gap[k] is False for k in ('canTrade','canNotify','liveCertified','decisionUsable','completeForScope','fullMarketVerified'))
            and gcounts['roster']==gap['market']['total']==5582 and gcounts['observed']==gap['market']['observed']==5574
            and gcounts['unobserved']==8 and gcounts['excludedByPolicy']==2543 and gcounts['missingHistory']==3031
            and gcounts['evaluated']==gcounts['invalidHistory']==gcounts['missingCapital']==gcounts['outsideBoard']==0
            and not {'matched','scored'}.intersection(gcounts) and not {'items','candidates','snapshotId'}.intersection(gap)
            and {(v['role'],v['width']) for v in gap_case['views']}=={('edit',1440),('view',390)}
            and all({p['route'] for p in v['paths']}=={'/' if v['role']=='edit' else '/m',
                     '/nova/index.html#/opportunities/matches','/nova/muse-live.html'}
                    and all(p['visible'] and '未判定' in p['text'] and '缺日线 3031' in p['text']
                            for p in v['paths']) for v in gap_case['views']), '盘后缺日线不得发布空命中或评分')
    for item in result:
        if item['id']=='C03':
            item['closeInputGapProof']=gap_file
    shared_file,shared=receipt('shared-history')
    intake_file,intake=receipt('shared-intake')
    sc,inv=shared['counts'],intake['inventory']
    require(shared['historicalOnly'] and not shared['physicalDevice'] and shared['pushCalls']==0
            and shared['day']==inv['day']=='2026-12-21' and shared['snapshot']=='3632d9f52ce572454bd96791'
            and intake['shadowQuarantined'] and inv['inspect'] and inv['bySource']=={'tx':74,'ths':9}
            and inv['shared']==34 and inv['requested']==3031 and sc['observed']==5574
            and sc['evaluated']==intake['evaluated']==inv['retained']==83
            and sc['missingHistory']==intake['missingHistory']==inv['remaining']==2948
            and sc['invalidHistory']==intake['invalidHistory']==inv['quarantined']==0
            and len(shared['views'])==2 and len({v['rowsHash'] for v in shared['views']})==1
            and {(v['role'],v['width']) for v in shared['views']}=={('edit',1440),('view',390)}
            and all(v['matches']==sc['matched']==40 and v['scores']==sc['scored']==79
                    and v['pages']=={'scores':2,'matches':1} and v['retryStable'] for v in shared['views']),
            '共享日线清点和双端盘后分页不一致')
    for item in result:
        if item['id'] in ('MD14','MD18','FD176','C03','C20'):
            item['sharedHistoryProof']=[intake_file,shared_file]
    partial_file,positive=receipt('close-partial')
    require(interruption['rawHash']==gap_case['rawHash'],'恢复证据行情原件不符')
    require(upgrade['counts']==positive['counts'] and upgrade['rules']==positive['rules'] and upgrade['day']==positive['day'],'升级归档分母或规则变化')
    coverage=positive['counts']
    require(positive['rawHash']==gap_case['rawHash'] and positive['day']==gap['day']
            and positive['historicalOnly'] is True and positive['completeForScope'] is False
            and positive['pushCalls']==0 and positive['physicalDevice'] is False
            and coverage['observed']==gcounts['observed'] and coverage['missingHistory']==3005
            and coverage['evaluated']==26 and coverage['matched']==13 and coverage['scored']==25
            and len(positive['historyFiles'])==27
            and all(re.fullmatch('[0-9]{6}',code) and re.fullmatch('[a-f0-9]{64}',digest)
                    for code,digest in positive['historyFiles'].items())
            and {r['id'] for r in positive['rules']}==set(range(1,7))
            and all(r['hits']+r['misses']+r['unknown']==26 for r in positive['rules']),
            '同日实报行情与部分日线盘后复算不符')
    for kind,total in [('scores',25),('matches',13)]:
        samples=[v for v in positive['views'] if v['kind']==kind]
        require(len(samples)==2 and {(v['role'],v['width']) for v in samples}=={('edit',1440),('view',390)}
                and samples[0]['rows']==samples[1]['rows'] and len(samples[0]['rows'])==total
                and len({r['code'] for r in samples[0]['rows']})==total
                and all(r['historyHash']==positive['historyFiles'][r['code']] and not set(r['hit']).intersection(r['unknown'])
                        and (kind!='matches' or r['hit']) for r in samples[0]['rows']),
                '真实日线部分复算双角色页面不一致')
    for item in result:
        if item['id'] in ('C03','FD176'):
            item['partialScanProof']=partial_file
    extended_file,extended=receipt('close-extended')
    ec=extended['counts']
    require(extended['rawHash']==positive['rawHash'] and extended['day']==positive['day']
            and extended['snapshot']!=positive['snapshot'] and extended['completeForScope'] is False
            and extended['historicalOnly'] is True and extended['physicalDevice'] is False and extended['pushCalls']==0
            and positive['historyFiles'].items()<=extended['historyFiles'].items() and len(extended['historyFiles'])==31
            and ec['observed']==coverage['observed'] and ec['missingHistory']==3001 and ec['evaluated']==30
            and ec['matched']==14 and ec['scored']==29 and len(extended['rules'])==6
            and all(r['hits']+r['misses']+r['unknown']==30 for r in extended['rules'])
            and len({v['asOf'] for v in extended['views']})==1,'批量补读改变原件或范围不符')
    for kind,total in [('matches',14),('scores',29)]:
        views=[v for v in extended['views'] if v['kind']==kind]
        require(len(views)==2 and {(v['role'],v['width']) for v in views}=={('edit',1440),('view',390)}
                and all(v['completeForScope'] is False and '日线通过 30 · 缺失 3001' in v['scopeText']
                        and '只读，未完成全市场认证' in v['scopeText'] for v in views)
                and views[0]['rows']==views[1]['rows'] and len(views[0]['rows'])==total
                and len({r['code'] for r in views[0]['rows']})==total
                and all(extended['historyFiles'][r['code']]==r['historyHash'] for r in views[0]['rows']),
                '批量补读页面范围或原件不符')
    for item in result:
        if item['id'] in ('C03','FD176'):
            item['extendedScanProof']=extended_file
    retained_file,retained=receipt('retained-rules')
    decisions=retained['decisions']
    require(retained['snapshot']==extended['snapshot'] and retained['rawHash']==extended['rawHash']
            and retained['day']==extended['day'] and retained['historicalOnly'] is True
            and retained['completeForScope'] is False and retained['pushCalls']==0
            and retained['excluded']==['000586'] and set(decisions)==set(extended['historyFiles'])-{'000586'}
            and all(len(states)==6 and all(v is None or type(v) is bool for v in states) for states in decisions.values())
            and retained['rules']==extended['rules']==[dict(id=i+1,hits=sum(r[i] is True for r in decisions.values()),
                    misses=sum(r[i] is False for r in decisions.values()),unknown=sum(r[i] is None for r in decisions.values()))
                    for i in range(6)],'独立六条件样本与原始输入或分母不符')
    matches=sorted(c for c,r in decisions.items() if any(r))
    for view in extended['views']:
        require(view['kind']!='matches' or sorted(r['code'] for r in view['rows'])==matches==retained['matches'],
                '独立复算与产品命中集合不符')
        for r in view['rows']:
            states=decisions[r['code']]
            require(r['hit']==[i+1 for i,v in enumerate(states) if v is True] and
                    r['unknown']==[i+1 for i,v in enumerate(states) if v is None],'逐股命中或未判定与页面不符')
    require(retained['estimatedAmountCode'] in matches and
            {(r['role'],r['route'],r['status'],r['locked']) for r in retained['readDenials']}==
            {('edit','kline-marks',200,False),('view','kline-marks',200,False),
             ('edit','research/strategy36',422,False),('view','research/strategy36',200,True)},'估算成交额越过实报门禁')
    for item in result:
        if item['id'] in ('C03','C06','FN015','STR01'):
            item['retainedRulesProof']=retained_file
    board_file,board_case=receipt('pool-receipts')
    require(board_case['roster']==capital_case['roster'] and board_case['sourceDay']==capital_case['day']
            and board_case['physicalDevice'] is False and board_case['pushCalls']==0
            and {(v['role'],v['width']) for v in board_case['views']}=={('edit',1440),('view',390)},
            'C03 归档来源或双角色证据不符')
    for view in board_case['views']:
        names={'盘中动量','洗盘观察','量化发现','竞价引力','全部命中'}
        require(view['listed']==capital_case['listed'] and view['poolCount']==22
                and view['excluded']=={'key':'exchangeListing','reason':'stale'}
                and {p['name'] for p in view['pools']}==names and len(view['pools'])==5,
                'C03 故障隔离或展示范围不符')
        for pool_view in view['pools']:
            locked=view['role']=='view' and pool_view['name']=='洗盘观察'
            text_view=pool_view['text']
            require('行数 —' in text_view and '真实空池' not in text_view
                    and (pool_view['requested'] is False and '权限不足' in text_view if locked else
                         pool_view['requested'] is True and pool_view['http']==200 and pool_view['count'] is None
                         and (pool_view['status']=='not-ready' and '尚未发布' in text_view
                              if pool_view['name']=='全部命中' else
                              pool_view['frozenMissing'] is True and '尚无该日策略归档' in text_view)),
                    'C03 缺档、未发布或角色隔离证据不符')
    for item in result:
        if item['id'] in ('C03','FD176','FD225','FD226','FD243','FD244'):
            item['poolReceiptProof']=board_file
    history_file,history_case=receipt('history-isolation')
    replay=history_case['replay']
    original=(DOCS / 'fayo-strategy-comparison-20261128/source-receipt.json').read_bytes()
    bars=json.loads(original)['stock']['bars']
    require(hashlib.sha256(original).hexdigest()=='042fd41c068be02d11110510239b1e507fc8385e65c13619867fb760dd490e5a'
            and len(bars)==replay['bars']==replay['amountMissing']==120
            and sum(b['volume'] for b in bars)==replay['volumeShares'] and replay['symbol']=='600000'
            and replay['independentProviderConfirmed'] is False
            and {r['provider'] for r in history_case['requests']}=={'eastmoney','tencent'}
            and all(r['symbol']=='000586' and r['status']=='unknown' and r['closedBars']==0
                    and r['errors'][0]['code']=='http-error' for r in history_case['requests']),
            '未复权旧档回放不能追认其他标的刷新成功')
    for item in result:
        if item['id']=='FN110':
            item['historyIsolationProof']=history_file
    isolation_file,isolation=receipt('context-isolation')
    opening_file,opening=receipt('opening-receipts')
    broken=isolation['pools']['broken']
    require(opening['poolHash']==isolation['archiveSHA256'] and opening['quotesHash']==standalone['archiveSHA256']
            and opening['rawHash']==broken['rawHash'] and opening['day']==broken['tradeDate']
            and opening['limitKnownAt']==1797843897736 and opening['scope']=='post-close-evidence-only'
            and len(set(opening['blockedBothSides']))==len(opening['blockedBothSides'])==broken['totalCount']==31
            and opening['atUpper']==['002682','603069'] and set(opening['atUpper'])<=set(opening['blockedBothSides'])
            and opening['ordersPlaced']==0,'回测开盘限价跨来源时点证据不一致')
    stock=isolation['stockFlow']
    require(stock['symbol']=='600276' and stock['status']=='unknown' and stock['records']==[]
            and {e['source'] for e in isolation['errors'] if '503' in e['message']}=={'stockFlow','marketFlow'}
            and set(isolation['pools'])=={'sealed','broken'}
            and all(r['tradeDate']==isolation['requestedDate']=='2026-12-21' and len(r['rawHash'])==64
                    and r['fetchedCount']==r['totalCount'] for r in isolation['pools'].values())
            and isolation['verifiedLive'] is isolation['canTrade'] is isolation['canNotify'] is False,
            '公共研究资金缺失不得借用涨停池日期确认')
    for item in result:
        if item['id']=='FN086':
            item['contextIsolationProof']=isolation_file
    archive_file,capture=receipt('public-archive')
    require(capture['scope']=='FN086' and capture['request']['symbol']=='600884'
            and capture['request']['date']==capture['tradeDate']=='2026-12-21'
            and capture['viewerDenied'] is True and capture['ambiguousStatus']==400
            and capture['joined']==2 and capture['archives']==1 and capture['stagedFiles']==0
            and re.fullmatch('[a-f0-9]{64}',capture['hash']) and capture['verifiedLive'] is False
            and capture['pushCalls']==0 and {e['source'] for e in capture['gaps']}=={'stockFlow','marketFlow'}
            and all(capture['evidence'][k]['records']==0 and not capture['evidence'][k]['exact']
                    for k in ('stockFlow','marketFlow')),'公共上下文归档或缺失回执不符')
    for item in result:
        if item['id']=='FN086':
            item['publicArchiveProof']=archive_file
    flow_file,flow_case=receipt('close-flow-conflict')
    conflict,ctx=flow_case['conflict'],flow_case['context']
    require(ctx['request']['symbol']==conflict['code']==conflict['observed']['requestCode']=='600884'
            and ctx['request']['date']==conflict['day']==conflict['observed']['day']=='2026-12-21'
            and ctx['joined']==2 and ctx['archives']==1 and not ctx['evidence']['stockFlow']['exact']
            and conflict['quote']['priceBasis']=='unadjusted' and conflict['quote']['price']!=conflict['observed']['price']
            and conflict['joined'] is conflict['canTrade'] is conflict['canNotify'] is conflict['canTrain'] is False,
            '复盘资金与异价报价不得合并')
    for item in result:
        if item['id'] in ('MD08','MD12','FN086'):
            item['flowConflictProof']=flow_file
    period_file,period=receipt('issuer-period')
    checks=period['checks']
    require(period['stock']=='600884' and period['periodReads']==period['supplierJobs']==period['initialReads']==1
            and period['studyPushEntries']==0 and period['modelInference'] is period['live'] is False
            and period['shared']==['C06','C19','C40'] and len(checks)==2
            and {(c['role'],c['width']) for c in checks}=={('edit',1440),('view',390)}
            and checks[0]['version']==checks[1]['version'] and checks[0]['financial']==checks[1]['financial']
            and checks[0]['measured']==checks[1]['measured'] and len(checks[0]['measured'])==3,
            '财报跨端版本、一次读取或展示凭据不一致')
    f=checks[0]['financial']
    require(f['code']==period['stock'] and f['source']=='eastmoney-financials' and f['verifiedExternal'] is False
            and f['reportDate']=='2026-09-30' and f['publicationDate']==f['updatedDate']=='2026-10-29'
            and f['sha256']=='12b623b9c4f18bbfd2088f8514f3cee0e17b3b3c650f323e384c2adbc4e61e99'
            and f['values']['excludedProfitCny']==75675604.35 and all(c['bodyVerified'] is False for c in checks),
            '原始财报版本或口径变更')
    for item in result:
        if item['id'] in period['shared']:
            item['issuerPeriodProof']=period_file
    require(len(result) == 1229 and sum(x['signed'] for x in result) == 453, '原始任务与历史签收基线不符')
    for x in result:
        if x['state']==1 and not x['signed']:
            require(x.get('proof') and (DOCS/x['proof']).is_file(), '未签候选缺少可回查证据 '+x['id'])
    device_page_file,page=receipt('device-fields')
    require(page['route']=='/api/lock/devices' and page['entry']=='/nova/index.html#/settings/devices'
            and page['isolatedAccounts'] is True and page['physicalDevice'] is page['observedExpiry'] is False
            and page['anonymousDenied'] is page['viewerDenied'] is True and page['pushCalls']==0
            and [v['width'] for v in page['views']]==[1440,390]
            and page['isolatedResponseCases']==['missing','invalid','expiry','no-limit'],'授权页核对边界不符')
    for v in page['views']:
        require(v['viewIdleHours']==24 and sorted(r['role'] for r in v['rows'])==['edit','view'],
                '授权页双身份或期限错误')
        for row in v['rows']:
            dt=datetime.fromtimestamp(row['ts']/1000,timezone(timedelta(hours=8)))
            require(row['displayTime']==f'{dt.year}/{dt.month}/{dt.day} {dt:%H:%M:%S}'
                    and row['idLength'] in (8,16) and row['matchedColumns']==[1,2,3,5,6]
                    and 0<=v['idleAsOf']-row['ts']<3600000
                    and row['idleLeftHours']==(24 if row['role']=='view' else None),
                    '授权页设备时间、身份或剩余时间错误')
    for item in result:
        if item['id'] in ('FD080','FD081','FD082','FD083','FD084'):
            item['devicePageProof']=device_page_file
    detached_file,detached=receipt('detached-research')
    require(detached['scope']=='isolated-full-server-selected-original-timer'
            and detached['timerIntervalMs']==60000 and detached['acceleratedIntervalMs'] is None
            and detached['detachedMs']>=60000 and detached['browserWidths']==[1440,390]
            and all(detached[k] is True for k in ('originalWorkers','originalAuthorization','originalPersistence',
                    'fixtureSources','fixtureMarketClock','continuedWithoutClients','restartedProcess'))
            and detached['requestsBeforeFirstSave']==detached['loginRequests']==0
            and detached['preservedRecords']>=3 and detached['resumedRecords']>=1
            and detached['productionCertified'] is False and detached['physicalComputerShutdownVerified'] is False,
            '后台研究断开、重启或隔离范围证据不符')
    for item in result:
        if item['id'] in ('SYS10','SYS11'):
            item['detachedResearchProof']=detached_file
    score_entry_file,se=receipt('score-entry')
    require(se['code']=='600884' and se['day']=='2026-12-18' and se['observedAt']==1797840620114
            and se['source']=='ths' and se['basis']=='qfq' and se['historyHash']=='873fa47941bde6fc019a9ac02f8b09d4fd62f5d378dc6a2889922c4ae879e3c9'
            and se['stocks']==1 and se['unknown']==0 and se['samples']==sum(v['样本数'] for v in se['bands'].values())==39
            and se['eventsChecked']==sum(v['事件数'] for v in se['bands'].values())==1 and se['detailsChecked']==30
            and re.fullmatch('[0-9a-f]{64}',se['scoreVersion']) and se['legacyStopStatus']==400
            and se['physicalDevice'] is False and se['pushCalls']==0 and se['runId']
            and [(v['role'],v['width'],v['route'],v['posts'],v['waitStopped'],v['viewerPrivateReads'])
                 for v in se['views'] if v['runId']==se['runId'] and v['samples']==se['samples'] and v['fits']]
               ==[('edit',1440,'/',1,True,None),('view',390,'/m',0,False,0)],'C22 主入口历史日线、任务归属或等待取消不符')
    for item in result:
        if item['id']=='C22':
            item['entryScoreProof']=score_entry_file
    close_file,cl=receipt('ths-integrated')
    guards_file,cg=receipt('ths-guards')
    ca=cl['archive']
    require(ca['day']==cg['day']=='2026-12-21' and ca['snapshotId']==cg['snapshot']=='d5826a23dff4fa679b4b03e6'
            and ca['verifiedHistories']==cl['stocks']==len(cg['codes'])==9 and ca['sessionCloses']==6
            and not ca['insufficient'] and sorted(cl['hashes'])==sorted(cg['codes'])
            and all(re.fullmatch('[0-9a-f]{64}',v) for v in cl['hashes'].values())
            and not cg['attempts'] and len(set(cg['rejected']))==23 and cg['counts']['evaluated']==34
            and ca['observed']==cg['counts']['observed']==5574 and ca['roster']==5582
            and cl['stock']=='600884' and cl['lastPrice']==9.84 and cl['scoreVersion']==se['scoreVersion']
            and cl['samples']==sum(v['样本数'] for v in cl['bands'].values())==351 and not cl['unknown']
            and cl['eventsChecked']==sum(v['事件数'] for v in cl['bands'].values())==26 and cl['detailsChecked']==30
            and not cl['physicalDevice'] and not cl['pushCalls'] and cl['runId']
            and [(v['width'],v['route'],v['posts']) for v in cl['views']
                 if v['runId']==cl['runId'] and v['samples']==351 and v['fits']]==[(1440,'/',1),(390,'/m',0)],
            '收盘日线归属、复用、个股或 C22 验证不符')
    for item in result:
        if item['id'] in ('C22','MD11','MD14','MD18','SYS38'):
            item['partialCloseEvidence']=[close_file,guards_file]
    transition_file,transition=receipt('session-transition')
    require(transition['isolated'] and
            {(v['route'],v['width']) for v in transition['views']
             if v['missingQuote'] and v['cleared'] and v['lateHistoryRejected']
             and v['viewerRestored'] and v['writes']==0}=={('/',1440),('/m',390)},
            '权限变更后旧页面或迟到的私有回执未隔离')
    for item in result:
        if item['id'] in ('C07','C08','C09','C11','RT048','RT099'):
            item['isolatedSessionTransitionProof']=transition_file
    declared_file,declared=receipt('declared-entry')
    require(declared['synthetic'] and declared['externalNotifications']==0 and
            {(v['route'],v['width'],v['confirmed']) for v in declared['views']
             if v['valuation']=='pending' and v['warnings'] is None and v['unknownSelection']
             and v['unknownMark'] and v['unknownSingleCap'] and v['totalCap']==90
             and v['wrongEpochWrites']==0 and v['interceptedMutes']==1 and v['readBack']}
            =={('/',1440,True),('/m',390,False)},'申报估值、跨期拒绝或静音回读不符')
    for item in result:
        if item['id'] in ('C08','C09','RT091'):
            item['isolatedDeclaredEntryProof']=declared_file
    price_window_file,price_windows=receipt('review-price-windows')
    histories=price_windows['samples']
    require(hashlib.sha256(read(price_window_file).encode()).hexdigest()=='19589bf81025d47a82da20b54a53c241168249a9dd3b71f2c7de7ca102a7d8e4'
            and len(histories)==len({v['symbol'] for v in histories})==10 and price_windows['attributedReturns']==0,
            '真实价格窗口原件或归因范围变化')
    for days,flat in ((1,35),(3,23),(5,18),(10,18),(20,10)):
        windows=[h['samplesByDays'][str(days)] for h in histories]
        require(sum(w['flat'] for w in windows)==flat and all(w['rows']==90-days for w in windows),
                '真实价格分母或平盘样本不符')
        for w in windows:
            start,a,end,b,pct=w['last']
            require('2026-01-12'<=start<end=='2026-05-29' and a>0 and b>0 and
                    abs(100*(b-a)/a-pct)<1e-9 and re.fullmatch('[a-f0-9]{64}',w['digest']),'原价变动复算不符')
    review_entry_file,review_entry=receipt('review-entry')
    require(review_entry['synthetic'] and review_entry['viewerDenied'] and not review_entry['externalNotifications']
            and {(v['route'],v['width'],v['conflict'],v['mature']) for v in review_entry['views']
                 if v['horizons']==[1,3,5,10,20] and v['selected']==1 and v['originalZeroPreserved'] and v['freezeMatched'] and v['detailFits']}
                =={(path,width,conflict,int(not conflict)) for path,width in (('/',1440),('/m',390))
                   for conflict in (False,True)},'主入口复盘原记录与冲突分母不符')
    c26_file,c26_entry=receipt('c26-entry')
    require(c26_entry['isolated'] and c26_entry['navigationTriggeredJobs']==0 and
            {(v['route'],v['width'],v['destination'],tuple(v['actions'])) for v in c26_entry['views']
             if v['links']==2 and v['stockModuleFailureInjected']}==
            {('/',1440,'desk',('运行决策链','读取市场宽度')),('/m',390,'sources',('分析所选冻结板块',))},
            'C26 独立研究入口或导航只读约束失效')
    for item in result:
        if item['id'] in ('C23','C37','FD155','FD156','FD157','FD158'):
            item['isolatedReviewEntryProof']=review_entry_file
        if item['id'] in ('C23','C37','STR02','R18','R20','REVIEW09','REVIEW11','FD158'):
            item['rawPriceWindowProof']=price_window_file
        if item['id']=='STR02':
            item['isolatedDistributionProof']=review_entry_file
        if item['id']=='C26':
            item['isolatedNavigationProof']=c26_file
    cache_file,inheritance=receipt('cache-inheritance')
    source_cache=inheritance['source']
    require(not inheritance['live'] and inheritance['repeatCopies']==0 and len(inheritance['runs'])==2
            and source_cache['manifestSha256']=='264209170ef88ce2ed3d25c619389c054a0b28a207b878100121afb8255b9725'
            and source_cache['files']==31 and source_cache['bars']==3131 and source_cache['bytes']==755690
            and all(r['disk']==r['memory']==31 and not r['providerFetches'] and r['datesAndOhlcMatched']
                    for r in inheritance['runs']),'日线换目录回读或重复取数不符')
    for item in result:
        if item['id'] in ('MD11','MD14','SYS34'):
            item['cacheInheritanceProof']=cache_file
    pending_file,approval=receipt('pending-fields')
    require(approval['isolatedAccounts'] and not approval['physicalDevice'] and approval['realNotifications']==0
            and approval['staleApplicationRejected'] and approval['anonymousAndViewerDenied']
            and set(approval['isolatedResponseCases'])=={'req','name','ts','duplicate','pending','recent','ack.name','ack.state'}
            and {(v['width'],v['pending'],v['recent']) for v in approval['views']
                 if v['namesAndShanghaiTimesMatched'] and v['countsMatched'] and v['requestSecretsHidden']}
                =={(1440,2,0),(390,1,1),(1440,0,2),(390,0,2)}
            and [(d['width'],d['state'],d['pendingAfter']) for d in approval['decisions']
                 if d['submittedRequestMatched'] and d['receiptNameMatched'] and d['recentMatched']]
                ==[(1440,'allowed',1),(390,'denied',0)],'C15 申请和审批回读证据错误')
    for item in result:
        if item['id'] in ('FD059','FD060','FD061','FD062','FD063','FD064','FD065'):
            item['pendingPageProof']=pending_file
    config_roundtrip_file,roundtrip=receipt('config-roundtrip')
    expected_checks=[]
    for width,field in [(390,'cfgSet'),(1440,'cfgRange')]:
        for area,omission in [('preferences',field),('channels','mailReady')]:
            for missing in (omission,None):
                expected_checks.append(dict(width=width,area=area,omitted=missing,revision=len(expected_checks)+1,
                                            readback=missing is None,staleDenied=missing is None))
    require(roundtrip['temporary'] and not roundtrip['deliveryVerified'] and roundtrip['notifications']==0
            and roundtrip['denied']==['anonymous','view','out-of-range'] and roundtrip['unchanged']
            and roundtrip['checks']==expected_checks,'偏好、邮件配置回执、版本冲突或权限不符')
    for item in result:
        if item['id'] in config_tasks:
            item['configRoundtripProof']=config_roundtrip_file
    prune_file,prune=receipt('device-prune')
    permission_file,permissions=receipt('pending-permissions')
    require(prune['notifications']==0 and prune['unchanged'] and not prune['physicalDevice']
            and prune['denied']==['anonymous','view','invalid-action']
            and prune['views']==[dict(width=w,fault=f,cancelPosts=0,uncertainShown=True,
                retryRemoved=0,retained=2,automaticRetries=0) for w,f in [(390,'get-disconnected'),(1440,'missing-removed')]],
            '设备清理的回读、重试或角色隔离不符')
    require(permissions['temporary'] and permissions['notifications']==0 and permissions['unchanged']
            and permissions['denied']==[[role,action] for role in ['anonymous','view']
                for action in ['pending-list','pending-approve']]
            and permissions['invalid']==['missing-decision','stale','non-boolean']
            and permissions['retry']==permissions['applicant']=='denied' and permissions['pending']==[1,0]
            and permissions['reversalRejected'], '在途申请、审批回读或拒绝边界不符')
    for item in result:
        if item['id'] in ('RT029','FN047','FN054','FD085'):
            item['pruneRecoveryProof']=prune_file
        if item['id'] in ('RT032','RT033','FN055','FN056'):
            item['pendingPermissionProof']=permission_file
            item['pendingPageProof']=pending_file
    maintenance_file,maintenance=receipt('maintenance-guard')
    require(maintenance['completed'] and not maintenance['actualDevice'] and not maintenance['productionVerified']
            and not maintenance['pageErrors'] and not maintenance['externalRequests']
            and maintenance['realTrades']==maintenance['realExternalMessages']==0,
            '模拟盘维护隔离证据不符')
    for width in (1366,390):
        checks=[row for row in maintenance['results'] if row['width']==width]
        for action in ('repairPositions','archivePhantomTrades'):
            refused={'unknown-side','truncated-history'}
            if action=='archivePhantomTrades':
                refused.update(('missing-trades','trial-cash-mismatch'))
            rows=[r for r in checks if r['id']=='paper.'+action]
            require(refused=={r['scenario'] for r in rows if r.get('nativeRejection')
                    and r['businessAccepted'] is False and r['authorityAndCompatibilityBytesUnchanged']}
                    and {0,1}=={r['changed'] for r in rows if r.get('businessAccepted') and r.get('nativeConfirmation')},
                    '模拟盘维护拒绝、变更或零变更证据缺失')
        require(any(r['id']=='paper.maintenance.restart' and r['originalArchiveAndTradesPersisted']
                    and r['nativeHoldingsVisible'] for r in checks),'模拟盘重启证据缺失')
    for item in result:
        if item['id'] in ('FN038','FN039'):
            item['maintenanceGuardProof']=maintenance_file
    report_file,report=receipt('scan-report')
    scan_sources=['fayo-1149-scan-storage.json','fayo-1149-pool-session.json']
    captures=[v for source in scan_sources for v in json.loads(read(source))['versions']]
    require(len(captures)==len(report['rows'])==4 and report['fullStrategyVerified'] is False
            and len({v['sample']['rosterSha256'] for v in captures})==1,'全市报告名册或范围异常')
    for v,row in zip(captures,report['rows']):
        a=v['sample']
        q=a['rosterQuality']
        require(row==dict(version=a['snapshotVersion'],eligible=a['base10m']['eligible'],within15=q['usableTime'],
                          receivedLate=q['beforeReceipt'],expiredWaiting=q['afterReceipt'],missing=a['listings']['missing']),
                '原报价复算与覆盖率报告不符')
    for item in result:
        if item['id']=='REPORT05':
            item.update(state=1,scanReportProof=scan_sources,scanAuditProof=report_file,reportSHA256=report['reportSHA256'],
                        basis='四轮原名册与实际发布逐股复算，10:40 双宽产品回执一致。scan-coverage.csv 单列缺失、超时与策略覆盖未知。')
    contention_file,live_pressure=receipt('live-pressure')
    perf=live_pressure['pressure']
    probe=live_pressure['version']['sample']
    require(perf['withinBudget'] and perf['elapsedMs']==34084 and perf['maxWaitMs']==1
            and perf['batches']==len(perf['samples'])==10 and perf['backlogged']==1
            and probe['listings']['expected']==probe['listings']['covered']==5582
            and live_pressure['gateReplay']==dict(rows=5582,blockedAtPublication=2514,blockedAtFirstStrategyRead=386)
            and [p['width'] for p in live_pressure['pages']]==[1440,390]
            and all(p['version']==probe['snapshotVersion'] for p in live_pressure['pages']),'盘中扫描压力证据不符')
    busy,=[row for row in perf['samples'] if row['backlog']]
    b=busy['receipt']
    require(b['pressure']['waitingReads']==b['pressure']['activeResearch']==1
            and b['strategyReadAt']-b['enqueuedAt']==8 and busy['waitMs']==0 and busy['workMs']==153
            and sum(r['receipt']['returned'] for r in perf['samples'])==5582
            and all(r['receipt']['pressure']['riskLimit']==1 and r['receipt']['screening']=='read'
                    for r in perf['samples']),'缺积压、策略读取或风险专位')
    for item in result:
        if item['id'] in ('SYS08','SYS12'):
            item.update(state=1,basis='同名册5582股自然盘十批实测，积压下策略读取、排队、执行和风险专位已核。两宽原页面与本批同版。')
    native_file,native127=receipt('native-entry')
    require(native127['panelSHA256']=='da718a8444413b4cfbc37dd19d2ee13a0a35343c74b8e545e692c632bec6a6aa'
            and len(set(native127['codes']))==10 and native127['notifications']==0 and native127['viewerEntry'] is False
            and [v['width'] for v in native127['views']]==[1440,390]
            and len({v['fingerprint'] for v in native127['views']})==1,'四体系原始日线或双宽身份不符')
    for v in native127['views']:
        require(v['barTiming']==dict(total=900,missingReceipt=900,visibleWithReceipt=0,unavailable=0)
                and v['pages']==36 and v['exported']==3600 and '不能证明当时可执行' in v['warning']
                and '排除条件待核' in v['first'] and '缺少原生Python三轮执行证据' in v['last']
                and v['coverage']=={key:dict(evaluated=0,unknown=900) for key in ('fourteen','bazi','gpt','python')},
                '历史时点、分母、未判定原因或完整导出不符')
    for item in result:
        if item['id'] in ('C20','FN116','SYS40'):item['nativeEntryProof']=native_file
        if item['id']=='FN116':
            item.update(state=2,basis='C20 编辑双宽实入原生回放，900 根未复权日线核交易及 ST 状态，四体系 3600 条逐页查看与导出。均未判定，待首次可知时点、同日因子和 Python 原生证据正向集成。')
    lunch_file,lunch_read=receipt('lunch-entry')
    closed_file,closed_read=receipt('close-receipt')
    require(lunch_read['naturalClock'] and lunch_read['notifications']==0 and
            closed_read['beforeCloseSession'] is None and closed_read['pageNotificationHooks']==0 and
            len(closed_read['views'])==len(lunch_read['before'])==len(lunch_read['after'])==2,
            '自然午休与隔离收盘证据不全')
    for i,(width,role) in enumerate([(1440,'edit'),(390,'view')]):
        for phase,trading in [('before',True),('after',False)]:
            v=lunch_read[phase][i]
            r=v['raw']
            require(v['width']==width and r['sessionRole']==role and r['schema']==1 and
                    r['openDay'] and r['trading'] is trading and (r['readAt']<lunch_read['boundary'])==trading
                    and r['snapshotDay']=='' and r['observedAt'] is None and
                    set(v['cards'])=={'C01','C02','C17','C38'} and all(
                    c['marketClock.day']==r['day']=='2026-12-22' and c['marketClock.trading']==('是' if trading else '否')
                    and c['snapshotSchemaVersion']=='1' and c['sessionRole']==('编辑' if i==0 else '只读')
                    and c['snapshotDay']==c['dashboard.observedAt']==c['closeSession']==c['closeSession.cards']=='未提供'
                    for c in v['cards'].values()),'自然午休原页响应与读数不一致')
        v=closed_read['views'][i]
        sample=live_pressure['nextVersion']['sample']
        require(v['role']==role and v['width']==width and v['archiveOnlyRead'] and
                closed_read['sourceAt']==sample['stockSnapshotAt']==1797908417315 and
                closed_read['version']==sample['snapshotVersion'] and
                v['day']==v['matches']['snapshotDay']=='2026-12-22' and
                len(v['codes'])==v['matches']['totalStocks']==10 and not v['matches']['completeForScope']
                and set(v['cards'])=={'C01','C02','C17','C38'} and all(
                c['closeSession']=='2026-12-22（只读）' and c['snapshotDay']==v['snapshotDay']=='20261222'
                and c['dashboard.observedAt']=='2026-12-22 11:00:17.315 北京时间'
                and '本页 10 条（覆盖未确认）' in c['closeSession.cards'] and
                ('洗盘' in c['closeSession.cards'])==(role=='edit') for c in v['cards'].values()),'收盘归档越权或错版')
    for item in result:
        if item['id'] in ('FD132','FD133','FD134','FD135','FD136','FD137','FD149','FD150'):
            item.update(transitionProof=lunch_file,closeReceiptProof=closed_file)
        if item['id']=='FD137':
            item.update(state=1,basis='自然午休前后保留缺失。盘中原批次与双宽四入口盘中和收盘回放毫秒一致，保留原单轮字段记录。')
    review_file,external_review=receipt('external-review')
    reviewed={r['id']:r for r in external_review['rows']}
    require(len(external_review['rows'])==len(reviewed)==64 and
            set(reviewed)=={r['id'] for r in receipt('external-conditions')[1]['rows']}=={r['id'] for r in result if r['state']==5},
            '原始外部条件复核遗漏或重复')
    _,lock_reads=receipt('lock-reads')
    checks=lock_reads['observations']
    require(lock_reads['disposable'] and not lock_reads['externalDelivery'] and lock_reads['disconnected']
            and [s['width'] for s in lock_reads['screens'] if s['editor'] and s['masked']]==[1440,390]
            and len(checks)==12 and {(r['phase'],r['path'],r['role']) for r in checks}==
            {(phase,path,role) for phase in ('initial','restart') for path in ('phone','status') for role in (None,'view','edit')}
            and all(r['noStore'] and r['retry']==200 and r['post']==405 and
                    (r['path']!='phone' or r['masked']==(r['role']=='edit') and r['bound'] and
                     r['ownershipVerified'] is False) for r in checks),'绑定状态、权限或重启证据不完整')
    for item in result:
        if item['id'] not in reviewed:continue
        row=reviewed[item['id']]
        require(row['state'] in (1,2,3,5) and row['action'] and
                (row['state']!=5 or row['need']) and (row['state']!=1 or row['proofs'])
                and all((DOCS/f).is_file() for f in row['proofs']),'外部条件或复核依据不完整')
        item.update(state=row['state'],externalReviewProof=review_file,externalEvidence=row['proofs'],
                    basis=row['action']+row['need'])
        if row['state']==1:item['proof']=row['proofs'][0]
    history_circuit_file,history_run=receipt('history-circuit')
    focus_live=history_run['after']
    require(not focus_live['errors'] and 'MD36' not in focus_live['unverified']
            and not focus_live.get('emptyPairedWindow') and not focus_live.get('focusOverruns')
            and focus_live['end']-focus_live['start']>=600000 and focus_live['windows']
            and all(not w['providers']['tencent']['pairedEmpty'] and
                    not w['providers']['tencent']['over10'] for w in focus_live['windows'])
            and [a['width'] for a in focus_live['focusScreens']]==[1440,390],
            '重点股持续盘中观测缺失或异常')
    for screen in focus_live['focusScreens']:
        sample=screen['providers']['tencent']
        tm=sample['timing']
        require(sample['batches']==sample['pairedBatches']>=115 and sample['pairedEmpty']==0
                and tm['receivedGapMs']['max']==6958 and tm['receivedOver10']==0
                and tm['receivedGapMs']['count']==tm['sourceRepeated']+tm['sourceAdvanceMs']['count']
                and 0<tm['advancedReceived5To10']<=tm['received5To10'] and tm['receiveDelayMs']['max']<=15000
                and sample['latest']['requested']==sample['latest']['eligible15s']>=67,
                '重点股实收、延迟或同源时点不符')
    for item in result:
        if item['id']=='MD36':
            require(item['state']==3,'重点刷新先前状态变化')
            item.update(state=1,proof=history_circuit_file)
    live_file,live_review=receipt('closing-window')
    first,second=live_review['baseline'],live_review['updated']
    for observation in (first,second):
        require(observation['live'] and observation['session']==['2026-12-22','afternoon-continuous-window']
                and len(observation['rawSHA256'])==64 and observation['scans'] and
                [screen['width'] for screen in observation['batchScreens']]==[1440,390] and
                all(screen['version']==observation['scans'][0]['snapshotVersion'] for screen in observation['batchScreens']),
                '自然盘中双宽发布版缺失')
        for scan in observation['scans']:
            b=scan['base10m']
            q=scan['rosterQuality']
            require(scan['listings']['expected']==b['expected']==5582 and b['maxAgeMs']==600000
                    and b['eligible']+b['expired']+b['unverified']==5582
                    and scan['cadence']['instantMaxAgeMs']==15000 and scan['replay']['expiredGranted']==0
                    and scan['replay']['expired']==q['beforeReceipt']+q['afterReceipt']
                    and q['usableTime']+scan['replay']['expired']==5582
                    and q['outside']==q['conflict']==0 and len(scan['snapshotFileSHA256'])==64,
                    '错把全市场时差当作即时信号准入')
    require(len(first['scans'])==2 and [x['replay']['expired'] for x in first['scans']]==[1856,3136]
            and first['scans'][0]['base10m']['backupRecovered']==5582
            and first['scans'][1]['base10m']['backupRecovered'] is None
            and [v['width'] for v in first['focusScreens']]==[1440,390]
            and all(s['providers']['tencent']['latest']==dict(requested=68,auditable=68,eligible15s=68)
                    for s in first['focusScreens']),'主备净救回或重点时效不符')
    confirmed=[r for r in second['publicRadar'] if r['kind']=='observed' and r['ruleIds']]
    require(confirmed and all(0<=r['lastConfirmedAt']-r['confirmedQuote']['quoteAt']<=15000 and
                             len(r['sha256'])==64 for r in confirmed),'雷达实际观察确认报价缺失或超时')
    require({'ACT13','MD24'}<=set(second['verifiedByCollector']) and
            [v['width'] for v in second['switchViews']]==[1440,390] and
            len(second['switchObservations'])==6 and all(
            v['matched'] and v['returned']==[v['code']]*3 and len(set(v['barReceipts']))==1
            and v['clocks'][2:]==['recent-unverified',None] for v in second['switchObservations']),
            '双端自然切股未逐票核对')
    for view in second['switchViews']:
        require([c['code'] for c in view['cases']]==['600276','600410','600877'] and
                all(c['quoteAt']<=c['receivedAt']<=c['checkedAt']<=c['quoteAt']+15000 and
                    c['basis']=='qfq' and not c['pending'] for c in view['cases']),'切换报价时点、复权或标记错误')
    require({(v['width'],v['code']) for v in second['volumeViews']}==
            {(w,c) for w in (1440,390) for c in ('600276','600877')},'量比两端样本不完整')
    import runpy
    verify_volume=runpy.run_path(str(ROOT/'scripts/verify-1149-live-receipts.py'))['verify_volume']
    for v in second['volumeViews']:verify_volume(v,second['session'][0])
    for item in result:
        key=item['id']
        if key in ('FD182','FD191','FD200','FD209','FD229','MD14','MD15','MD16','MD24','MD36','ACT13','R17'):
            item['closingWindowProof']=live_file
        if key in ('MD16','MD24','ACT13'):
            require(item['state']==3,'盘中原任务状态变化')
            item.update(state=1,proof=live_file,basis=live_review['findings'][key])
    tail_file,closing=receipt('final-hour')
    require(closing['live'] and closing['session']==['2026-12-22','afternoon-continuous-window']
            and len(closing['rawSHA256'])==64 and closing['scans'] and
            all(s['replay']['expiredGranted']==0 for s in closing['scans']),'尾盘原始发布凭证缺失')
    radar_pair=closing['radarScreens'][0]
    views=radar_pair['views']
    require(radar_pair['matched'] and radar_pair['sameVersion'] and radar_pair['code']=='603712'
            and [v['width'] for v in views]==[1440,390] and views[0]['lines']==views[1]['lines']
            and views[0]['score']==views[1]['score'] and radar_pair['score'] is None
            and '待核验' in views[0]['score'] and radar_pair['rules']
            and all(v['visible'] and v['confirmed'] and v['code']==radar_pair['code']
                    and closing['start']<=v['at']<=closing['end'] for v in views)
            and all(any(rule['id'] in line and rule['source'] in line and rule['version'] in line
                        for line in views[0]['lines']) for rule in radar_pair['rules'])
            and any(r['code']==radar_pair['code'] and r['revision']==radar_pair['revision']
                    and r['lastConfirmedAt']==radar_pair['lastConfirmedAt']
                    and set(r['ruleIds'])=={rule['id'] for rule in radar_pair['rules']} for r in closing['publicRadar']),
            '双宽雷达首见、版本、原始规则或缺分分态不一致')
    versions={s['snapshotVersion'] for s in closing['scans']}
    for group in closing['nominations']['byPublication']:
        stats=group['counts']
        require(group['version'] in versions and stats['nominated']==stats['admitted']+stats['withdrawn']+stats['pending']
                and len(group['firstOnTimeReceipts'])<=group['unique'] and
                all(x['baseAt']<=x['roundStarted']<=x['sent']<=x['received']<=x['checkedAt']
                    and x['quoteAt']<=x['received'] and x['checkedAt']-x['quoteAt']<=15000
                    for x in group['firstOnTimeReceipts']),'提名、实收、复核原钟不一致')
    for item in result:
        if item['id'] in ('R17','R22','MD14','MD15','MD16','MD30','MD36','FD182','FD200','FD229',
                          'C18','C19','23.a','49.d','STR12','EV12'):
            item['finalHourProof']=tail_file
        if item['id']=='R22':
            require(item['state']==2,'雷达双端原复核状态异常')
            item.update(state=1,proof=tail_file,basis='603712 雷达双端真实打开依据和评分变化，公开信号版本、规则首见、报价时刻与来源相同。原分值缺失均显示待核验。')
    proxy_file,proxy=receipt('proxy-status')
    require(proxy['disposable'] and not proxy['externalDelivery'] and proxy['interruption']==503
            and proxy['readerReturnedToLogin'] and proxy['ownerRestored'] and proxy['rosterStable']
            and proxy['screens']==[dict(width=1440,identity='编辑'),dict(width=390,identity='只读')],
            '隔离网关双端登录、撤权或恢复不完整')
    expected_reads=[dict(stage=stage,who=who,role=role,post=405,retry=200,masked=role=='edit',noStore=True)
                    for stage in ('initial','revoked','restart')
                    for who,role in [('anonymous',None),('reader','view' if stage=='initial' else None),('owner','edit')]]
    require(proxy['observations']==expected_reads,'代理前后身份、脱敏或缓存策略不符')
    change=proxy['change']
    require(change['refused']==['anonymous','reader','revoked','noGrant','usedGrant']
            and change['privateTransport']=='local-only' and change['settingsUI']=='只读口令已更新'
            and change['newApproval']=='view' and all(change[k] for k in ('persistenceRollback',
                'deviceSurvivedRestart','oldReaderInvalidated','oldPasswordDenied')),'改密回滚、页面重试或重新授权不符')
    for item in result:
        if item['id'] in ('RT036','RT028'):
            require(item['state']==2,'设备路由原复核状态异常')
            item.update(state=1,proof=proxy_file,basis=('隔离网关三身份撤权、拒绝与重启回读通过。' if item['id']=='RT036'
                        else '写入失败回滚，实际设置页重新核验改密，旧设备失效，新口令重新审批通过。'))
        if item['id'] in ('RT037','RT038','RT039'):
            item['proxySupplement']=proxy_file
    bind_file,binding=receipt('bind-recovery')
    deliveries=binding['deliveries']
    require([(x['mode'],x['status']) for x in deliveries]==[('reject','failed'),('disconnect','unknown'),
            ('accept','accepted'),('accept','accepted')] and all(x['crossSessionDenied'] for x in deliveries)
            and 0<deliveries[-1]['expires']<deliveries[0]['expires']<=300
            and 0<binding['retrySeconds']<=60 and not binding['ownershipVerified']
            and all(binding[k] for k in ('localOnly','revokedDenied','wrongSessionDenied','originalPreserved',
                'failedCodeDenied','rotatedCodeDenied','sameTicket','confirmedOnce','restarted')),
            '隔离换绑原票据、私密回执、撤权与重试证据不完整')
    for item in result:
        if item['id'] in ('RT027','RT031','RT039'):
            require(item['state']==2,'原核验路由状态有变')
            item.update(state=1,proof=bind_file,basis='三编辑设备独立访问原找回设置页，隔离投递失败与未知分开呈现，重发和撤权复核完成。')
        if item['id']=='RT030':
            item['bindRetryProof']=bind_file
    window_file,device_window=receipt('device-window')
    expiry_file,trust_expiry=receipt('trust-expiry')
    pool_file,pool_order=receipt('pool-order')
    require(device_window['localOnly'] and device_window['unchanged'] and device_window['messages']==3
            and device_window['limited']==['forgot','unlock']
            and 300<=device_window['expiredAfter']<600<=device_window['retryAfter']
            and (datetime.fromisoformat(device_window['end'])-datetime.fromisoformat(device_window['start'])).total_seconds()>=600
            and device_window['deliveries']==[dict(action=action,role='edit',settings=True,revoked=True,loginVisible=True)
                                              for action in ('trust','unlock')],'设备授权限流恢复不完整')
    require(all(trust_expiry[k] for k in ('differentOriginDenied','differentDeviceDenied','originalExpiredDenied',
            'rosterPreserved','localOnly')) and 0<trust_expiry['ttl']<=300
            and (datetime.fromisoformat(trust_expiry['end'])-datetime.fromisoformat(trust_expiry['start'])).total_seconds()>=trust_expiry['ttl'],
            '原设备授权过期或跨设备未拒绝')
    require(not pool_order['liveAcceptance'] and len(pool_order['scans'])==len(closing['scans'])==2,
            '收盘顺序复核不作盘中验收')
    for data,scan in zip(pool_order['scans'],closing['scans']):
        require(data['snapshotVersion']==scan['snapshotVersion'] and data['originalPublication']==scan['publishedAt']
                and sum(b['count'] for b in data['blocks'])==scan['listings']['expected']
                and sum(b['inWindow'] for b in data['blocks'])==scan['captureSession']['sameSessionFresh']
                and data['orderTest']==dict(unchangedSuffix=120,slots=100,firstBlock=9,lastBlock=10,requests=10),
                '原始时钟、范围或三池顺序不符')
    for item in result:
        if item['id'] in ('RT030','RT037','RT038'):
            require(item['state']==2,'原授权接口状态变化')
            item.update(state=1,proof=window_file,basis='独立实例以原时钟确认限流、过期、新设备重新核验、进入设置、撤权后返回登录。')
            if item['id']=='RT037':
                item['trustExpiryProof']=expiry_file
        if item['id'] in ('FD182','FD191','FD200','FD209','FD229'):
            item['poolOrderProof']=pool_file
    channel_file,channel84=receipt('channel-revision')
    require(all(channel84[key] for key in ('localOnly','unchangedOnFailure','formCleared','redacted',
            'saveReadback','noExtraProbes','privateUnchanged')) and channel84['concurrentDisable']==[200,409]
            and channel84['versions']==[0,1,2] and channel84['restarts']==2 and
            [channel84[k] for k in ('identityRejected','probeRejected','failedPersistence','staleWrite')]
            ==[403,422,503,409],'通道权限、修订或恢复回执不完整')
    short_file,short84=receipt('retained-shortline')
    require(short84['source']=='fayo-1149-short189.json' and
            hashlib.sha256((DOCS/short84['source']).read_bytes()).hexdigest()==short84['sha256']
            and short84['historicalReconstruction'] and not short84['liveAcceptance']
            and short84['missingShown'] and short84['unchanged'] and short84['fields']['snapshotDay']=='20261221'
            and {r['width'] for r in short84['screens']}=={390,1440}
            and all(r['methodRejected']==405 and r['readOnly'] and r['deniedAfterRevoke'] and r['cleared']
                    and r['recovered'] and '历史短线反馈' in r['text'] for r in short84['screens']),
            '短线历史隔离、页面恢复或原件不一致')
    review84_file,review84=receipt('candidate-review-84')
    _,batch84=receipt('signoff-84')
    signed84={r['id']:r for r in batch84['items']}
    require(len(review84['items'])==len({r['id'] for r in review84['items']})==151 and
            all(r['subject']==tasks[r['id']]['独立验收对象'] and
                (r['decision']=='正式验收' if r['id'] in signed84 else r['decision']=='待补证' and r['missing'])
                for r in review84['items']) and
            {r['id'] for r in review84['items'] if r['decision']=='正式验收'}==signed84.keys()-{'RT094','RT095'},
            '候选复核与签收对象不符')
    for item in result:
        key=item['id']
        if key in ('RT094','RT095'):
            require(item['state']==2,'原通道或短线集成状态变化')
            item.update(state=1,basis=signed84[key]['finding'],proof=channel_file if key=='RT094' else short_file)
        if key in ('FN008','FD117','FD118','FD119','FD120','FD121','FD122','FD123'):
            item['retainedShortlineProof']=short_file
    gate_file,gate85=receipt('gate-recovery')
    probe_file,probe85=receipt('probe-recovery')
    require(gate85['localOnly'] and not gate85['realDelivery'] and
            gate85['views']==[dict(setupWidth=w,setupWrites=1,relogin='edit',pendingWidth=v,withheldOnFault=True,
                retryRole='view',consumedAfterRestart=True,notifications=0) for w,v in [(1440,390),(390,1440)]],
            '初始设置丢包或设备批准恢复证据变化')
    require(probe85['localOnly'] and not probe85['realDelivery'] and
            [r['width'] for r in probe85['views']]==[1440,390] and
            all(r['cancelledBeforeTransport'] and r['restartPreserved'] and r['localAttempts']==3 and
                [(v['status'],v['logged'],v['shown']) for v in r['results']]==[
                    ('rejected','rejected','网关已拒绝'),('accepted','accepted','设备接收待确认'),
                    ('unknown','unknown','勿重复发送')] for r in probe85['views']),
            '私密自检拒绝、回读及不确定状态不符')
    _,batch85=receipt('signoff-85')
    decisions85={r['id']:r['finding'] for r in batch85['items']}
    for item in result:
        key=item['id']
        if key=='RT103':
            require(item['state']==2,'原私密自检路由状态变化')
            item.update(state=1,proof=probe_file,basis=decisions85[key])
        elif key in ('FN070','FN072'):
            item.update(gateRecoveryProof=gate_file,basis=decisions85[key])
    assistant_file86,assistant86=receipt('assistant-session')
    latest_file86,latest86=receipt('news-latest')
    require(assistant86['localOnly'] and not assistant86['actualDelivery'] and assistant86['widths']==[1440,390]
            and assistant86['anonymousViewerDenied'] and assistant86['revisions']==[0,1,2]
            and assistant86['limits']==[0,9] and assistant86['retry'] and assistant86['restored']
            and [assistant86[k] for k in ('invalid','postRejected','stale','cursorConflict','changedStorage')]
            ==[400,405,409,409,503] and assistant86['persistedRows']==0
            and assistant86['coverage']['priorHistory']==assistant86['priorHistory']=='unknown',
            '助理权限、版本冲突、分页或归档恢复缺证')
    require(latest86['symbol']=='600418' and latest86['records']==575 and not latest86['live']
            and latest86['viewerAnonymousLocked'] and not latest86['notifications'] and latest86['unchanged']
            and len(set(latest86['events']))==6 and [v['width'] for v in latest86['views']]==[1440,390]
            and all(v['latest']>latest86['historical'] and v['cleared'] and v['retrySameCutoff']
                    for v in latest86['views']),'历史新闻转最新截点未核实')
    _,batch86=receipt('signoff-86')
    findings86={row['id']:row['finding'] for row in batch86['items']}
    for item in result:
        key=item['id']
        if key in findings86:
            item['basis']=findings86[key]
            if key in ('C39','RT020','RT021'):
                item['assistantSessionProof']=assistant_file86
            if key=='RT076':
                item['newsLatestProof']=latest_file86
    chart_file87,controls87=receipt('chart-controls')
    require(controls87['code']=='600797' and controls87['day']=='2026-12-21' and
            controls87['history']=='e139cdce44d7c2608ced91ba5cc3a4f38eb2c3afb1bb838c02becd4e2253f14a'
            and not controls87['live'] and not controls87['physicalDevice']
            and [v['width'] for v in controls87['views']]==[1440,320,568,375,845]
            and all(v['closed'] and v['escape'] and v['readouts']==[
                '2026-10-19 · 开 6.25 高 6.43 低 6.24 收 6.36','2026-11-27 · 开 5.39 高 5.9 低 5.39 收 5.9']
                for v in controls87['views'])
            and [(v['role'],v['native']['width']) for v in controls87['views'] if 'native' in v]==[('edit',1440),('view',390)]
            and all(v['native']['beyondRejected'] and v['native']['dates']==[
                '2026-12-21 · 收盘 9.45','2026-12-18 · 收盘 8.59'] for v in controls87['views'] if 'native' in v),
            '横屏读数、越界或日期控件证据异常')
    _,batch87=receipt('signoff-87')
    findings87={r['id']:r['finding'] for r in batch87['items']}
    for item in result:
        if item['id'] in ('ACT11','ACT17'):
            require(item['state']==2,'原操作集成状态变化')
            item.update(state=1,basis=findings87[item['id']],proof=chart_file87)
    file88,picks88=receipt('pick-journal')
    require(picks88['day']=='2026-12-22' and picks88['centralFreezes']==5
            and picks88['centralStatus']=='coverage-incomplete' and picks88['centralReasons']
            and picks88['viewerDenied'] and picks88['unchanged'] and not picks88['live']
            and not picks88['notifications'] and len(picks88['indexSha256'])==64
            and sum(r['count'] for r in picks88['producers'].values())==27
            and [(r['width'],r['versions'],r['windows']) for r in picks88['views']]==[(1440,27,135),(390,27,135)]
            and [(r['days'],r['registeredStatus'],r['target'],r['dueAt'],r['signals']) for r in picks88['windows']]==[
                (1,'registered','2026-12-23',1798009800000,27),(3,'registered','2026-12-25',1798182600000,27),
                (5,'registered','2026-12-29',1798528200000,27),(10,'calendar-unknown',None,None,27),
                (20,'calendar-unknown',None,None,27)],'冻结登记、日期或分母异常')
    for item in result:
        if item['id'] in ('C23','C37','FD155','FD156','FD157','FD158','STR12','REPORT06','STR07','STR02','FLOW09','FLOW10'):
            item['pickJournalProof']=file88
            if item['id'] in ('C23','C37'):
                item['basis']='原档双端各核 27 个独立策略信号、135 个期限，五次决策中心冻结覆盖不完整，尚无可判定入选及到期结果。'
    file89,cool89=receipt('preference-cooldown')
    require(cool89['isolated'] and cool89['unchangedOtherPreferences'] and cool89['cancelledWithoutWrite']
            and cool89['notifications']==0 and [(r['width'],r['minutes'],r['revision']) for r in cool89['views']]==[
                (1440,60,1),(1440,0,2),(1440,5,3),(390,60,4),(390,0,5),(390,5,6)],'普通提醒冷却回读异常')
    for item in result:
        if item['id'] in ('C07','C25'):
            item['cooldownProof']=file89
            if item['id']=='C07':
                item['basis']='双端取消不写，60/0/5 分钟冷却只变更原字段，C07/C25 与服务端逐版一致。实际外发未授权，未签收。'
    file90,radar90=receipt('radar-journal')
    require(radar90['code']=='601360' and radar90['versions']==64 and radar90['limitedReturned']==1
            and radar90['anonymousAndViewerDenied'] and radar90['negativeResponses']==[400,405,422,422]
            and radar90['fullReadUnchanged'] and not radar90['notifications'] and not radar90['live']
            and [r['width'] for r in radar90['views']]==[1440,390]
            and all(r['badArchive']==422 and r['recovered'] and radar90['version'] in r['shown']
                    and '14:42:56' in r['shown'] for r in radar90['views']),'信号归档读屏不符')
    _,batch90=receipt('signoff-90')
    for item in result:
        if item['id']=='RT096':
            item.update(basis=batch90['items'][0]['finding'],radarJournalProof=file90)
    file91,mature91=receipt('auction-mature')
    _,batch91=receipt('signoff-91')
    findings91={r['id']:r['finding'] for r in batch91['items']}
    codes91=[r['code'] for r in receipt('auction199')[1]['rows']]
    require(len(codes91)==11 and set(mature91['daily'])==set(codes91)
            and mature91['sourceHash']==hashlib.sha256((DOCS/file199).read_bytes()).hexdigest()
            and not mature91['pendingOnly'] and mature91['adjust']=='qfq' and mature91['source']=='tx'
            and all(v['signal']['date']=='20261221' and v['next']['date']=='20261222'
                    and v['receivedAt']>=1797923400000 and len(v['hash'])==64
                    and abs(v['pct']-(v['next']['close']/v['signal']['close']-1)*100)<1e-9
                    for v in mature91['daily'].values())
            and [(v['width'],v['role'],v['menu']) for v in mature91['views']]==[
                (1440,'edit',False),(390,'view',False),(1440,'view',True),(390,'edit',True)]
            and all(v['receipt']==codes91 and v['outageRecovered'] for v in mature91['views']),
            '竞价日、次交易日或双端查档证据不符')
    for item in result:
        if item['id'] in findings91:
            require(item['state']==(1 if item['id']=='RT090' else 2),'竞价状态变化')
            item.update(state=1,basis=findings91[item['id']],auctionMatureProof=file91)
    flow92file,flow92=receipt('flow-reason')
    state92file,state92=receipt('state-observations')
    empty92file,empty92=receipt('state-no-journal')
    pairs92=[('edit',1440),('view',390)]
    require(all([(v['role'],v['width']) for v in proof92['views']]==pairs92 and not proof92['live']
                for proof92 in [flow92,state92,empty92]),'双端实际字段回执缺失')
    require(flow92['history']==controls87['history'] and flow92['code']==controls87['code'] and
            all(v['fields']['closeSnapshotId']==flow92['snapshot'] and v['fields']['flowWhy'] in v['label']
                and v['fields']['historyThrough']==flow92['day']=='2026-12-21' and not v['fields']['canTrade']
                for v in flow92['views']),'历史原价与资金流原因不符')
    require(state92['sourceSha256']==empty92['sourceSha256'] and
            len({v['fields']['dashboard.snapshotVersion'] for d92 in (state92,empty92) for v in d92['views']})==1 and
            all(set(v['cards'])=={'C01','C02','C17','C38'} and
                ('17 条' in v['fields']['opportunityRadar.items'] if d92 is state92 else
                 v['fields']['opportunityRadar.items']=='未提供' and v['radarStatus']=='not-yet-observed')
                for d92 in (state92,empty92) for v in d92['views']),'同批雷达记录和未观测状态不符')
    _,batch92=receipt('signoff-92')
    findings92={r['id']:r['finding'] for r in batch92['items']}
    for item in result:
        if item['id'] in findings92:
            item.update(basis=findings92[item['id']],displayProof=[flow92file] if item['id']=='FD046' else [state92file,empty92file])
    file93,ready93=receipt('readiness-cards')
    require(ready93['isolated'] and ready93['denied']==['anonymous','view'] and not ready93['notifications']
            and [(r['card'],r['width']) for r in ready93['rows']]==[('C33',1440),('C12',1440),('C33',390),('C12',390)]
            and all(r['cleared'] and r['recovered']['at']>=r['initial']['at'] and r[k]['total']==18 and
                    r[k]['counts']==dict(normal=1,unconfigured=1,unverified=16)
                    for r in ready93['rows'] for k in ('initial','recovered')),'就绪报告展示或清旧核验未通过')
    _,batch93=receipt('signoff-93')
    for item in result:
        if item['id'] in ('C12','C33','RT102'):
            item['readinessCardProof']=file93
        if item['id']=='RT102':
            item['basis']=batch93['items'][0]['finding']
    file94,news94=receipt('stock-news')
    require(news94['simulatedExpiryClock'] and not news94['notifications'] and not news94['physicalDevice']
            and [(r['role'],r['width']) for r in news94['rows']]==[('edit',1440),('view',390)]
            and all(r['code']=='603069' and r['offline']=='002617' and r['expired'] and r['recovered']
                    and '不能据此判定安全' in r['text'] and r['source']['columnsComplete']
                    and r['source']['validUntil']==r['source']['checkedAt']+300000 for r in news94['rows']),
            '新闻覆盖和过期清旧异常')
    _,batch94=receipt('signoff-94')
    for item in result:
        if item['id'] in ('RT100','C06','C19'):
            item['stockNewsProof']=file94
        if item['id']=='RT100':
            item['basis']=batch94['items'][0]['finding']
    order95,o95=receipt('batch-order')
    zero95,z95=receipt('close-one-nonhit')
    pkg95,p95=receipt('package-6ce293ae')
    require(not o95['live'] and not o95['notifications'] and len(o95['views'])==2 and
            all([s['injection'] for s in v['stages']]==['older','503','conflict','future','resume']
                and [s['receiptNodes'] for s in v['stages']]==[0,0,0,0,6] for v in o95['views']), '四卡批次隔离异常')
    require(len(z95['views'])==2 and not z95['pageNotificationHooks'] and
            all(not v['codes'] and v['matches']['totalScanned']==1 and not v['matches']['completeForScope']
                and set(v['cards'])=={'C01','C02','C17','C38'} and
                all('本页 0 条（覆盖未确认）' in x['closeSession.cards'] and '未提供同日归档' in x['closeSession.cards']
                    for x in v['cards'].values()) for v in z95['views']), '未核零命中与缺归档')
    require(p95['packages'][1]['sha']=='6ce293ae95fafdef9a18ee27ab60ec9e4ff642d1'
            and p95['packages'][1]['sha256']=='3e2a23e6d7bbe240e3d8bea50c9e1a584567651f9284b8121705200132f06c42'
            and [v['checked'] for v in p95['views']]==[13,25,13,25] and not p95['completeForScope'],'交付件核对异常')
    _,batch95=receipt('signoff-95')
    for item in result:
        if item['id'] in ('STATE03','STATE04','STATE06','STATE08','FD150'):
            item['batchOrderProof']=order95
        if item['id'] in ('STATE03','STATE04'):
            item.update(state=2,basis='四卡原始批次遇旧版、同时异版、未来时点、503撤回并恢复。待其他业务链实证。')
        for decision in batch95['items']:
            if item['id']==decision['id']:
                item.update(basis=decision['finding'],deliveryProof=decision['evidence'])
    poolsFile96,pools96=receipt('pools-core')
    reviewFile96,review96=receipt('review-core')
    require(not pools96['live'] and not pools96['notifications'] and
            [v['role'] for v in pools96['views']]==['edit','view'],'七池双角色缺失')
    for view96 in pools96['views']:
        p96=view96['checks']
        m96=p96['matches']
        require(len(p96)==7 and m96['pages']==[50,16] and not m96['completeForScope']
                and len(set(m96['codes']))==m96['total']==66 and m96['scanned']==225
                and p96['quant']['codes']==m96['codes'][:50],'分页或覆盖值不符')
        if view96['role']=='view':
            require(all(p96[k]['locked'] and not p96[k]['privateRequests'] for k in ('preseal','wash','shortline')),'只读请求编辑池')
        else:
            require('收盘冻结 未知 · 归档缺失 未知 · 保留快照 未知' in p96['preseal']['readout'],'未返回标志不得填否')
    for empty96,name96 in enumerate(('preseal-retained','preseal-unavailable')):
        _,a96=receipt(name96)
        require(a96['locked'] and not a96['notifications'] and not a96['live']
                and [v['width'] for v in a96['views']]==[1440,390]
                and all(v['cleared503'] and v['recovered'] and v['receipt']['count']==(0 if empty96 else 8)
                    and v['receipt']['flags']==dict(marketFrozen=True,freezeUnavailable=bool(empty96),snapshotRetained=not empty96)
                    for v in a96['views']),'封板前哨双端回执不符')
    require(review96['archivesUnchanged'] and not review96['notifications'] and not review96['viewerPrivateQueries']
            and len(review96['centralUnavailable'])==5 and len(review96['views'])==2
            and all(len(v['entries'])==5 and v['versions']==27 and v['dateReset'] and not v['extraMenuQueries']
                    and v['cards']==['C23','C37'] for v in review96['views']),'复盘目录角色或切日不符')
    _,batch96=receipt('signoff-96')
    for item in result:
        key96=item['id']
        if key96 in ('C03','FD116','FD176'):
            item['poolsCoreProof']=poolsFile96
            if key96=='C03':
                item.update(state=2,basis='七池双宽点击，66条同批分页去重，观看不发三条私池请求。部分覆盖，缺同批短线候选及完整零命中。')
        if key96 in ('C23','C37','REVIEW09','REVIEW10','REVIEW11','REVIEW12','REVIEW13','FD155','FD156','FD157','FD158'):
            item['reviewCoreProof']=reviewFile96
            if key96 in ('C37','REVIEW09','REVIEW11','REVIEW13'):
                item.update(state=2,basis='首页及复盘五入口已接原档，双宽独立发布27版，切日清旧。五份中心档不可用，未计正式入选，待完整冻结与到期证据。')
        for decision in batch96['items']:
            if key96==decision['id']:
                item.update(basis=decision['finding'],presealCoreProof=decision['evidence'])
    sampler_file,sampler=receipt('recompute-readiness')
    require(not sampler['live'] and not sampler['notifications'] and
            [x['width'] for x in sampler['observations']]==[1440,1440,390,390]
            and all(x['postReceipt']['sameBatch'] and x['postReceipt']['sameCodes']
                and x['screenRows']==50 and x['postReceipt']['raw']['count']==66
                and all(r['current'] is None for r in x['postReceipt']['rendered'])
                for x in sampler['observations'][::2])
            and all(x['missingReceipt'] and '当日竞价证据不可用' in x['displayedReason']
                    for x in sampler['observations'][1::2]),'盘中采集预检不符')
    for item in result:
        if item['id'] in {'FD'+str(n) for n in (*range(187,196),*range(205,213))}:
            item['recomputeReadinessProof']=sampler_file
    quarantine_file,quarantine=receipt('scan-quarantine')
    _,batch100=receipt('signoff-100')
    a100,b100,c100=quarantine['stages']
    require(not quarantine['live'] and not quarantine['notifications'] and quarantine['code']=='603728'
            and a100['snapshot']==c100['snapshot']=='a4e1d4d29bbbec6a01406d98'!=b100['snapshot']
            and a100['screens']==c100['screens'] and a100['counts']==c100['counts']
            and [(x['step'],x['counts']['evaluated'],x['counts']['scored'],x['counts']['invalidHistory'])
                 for x in quarantine['stages']]==[('original',233,225,0),('truncated',232,224,1),('restored',233,225,0)]
            and all([(v['role'],v['width']) for v in x['screens']]==pairs92
                    and x['counts']['missingHistory']==2754 and x['counts']['matched']==33
                    and x['screens'][0]['hash']==x['screens'][1]['hash']
                    and all(v['rowCount']==50 and v['unaffected']==49 and x['snapshot'] in v['diagnostic']
                            and v['visible']==(x is not b100) and v['transportRecovered']==(x is b100)
                            and (v['rejectedCursor'] is not None)==(x is b100) for v in x['screens'])
                    for x in quarantine['stages']),'单股异常隔离或同批恢复不符')
    for entry in result:
        if entry['id'] in ('SYS13','STATE02','C12','SYS42'):
            entry['quarantineProof']=quarantine_file
        if entry['id']=='SYS13':
            entry.update(state=1,basis=batch100['items'][0]['finding'])
    formula_file,formula=receipt('formula-conflict')
    matrix_file,matrix171=receipt('formula-close')
    _,previous171=receipt('close-increment')
    _,batch105=receipt('signoff-105')
    require(formula['date']=='2026-12-21' and formula['rz']+formula['rq']==formula['total']==2224161628372
            and formula['controlledDeltaCNY']==100000000 and formula['notifications']==0
            and [v['width'] for v in formula['views']]==[1440,390]
            and all(c+' · 已读取 · 跨字段冲突' in v['blocked'] and '字段符合' not in v['blocked']
                    and c+' · 已读取 · 字段符合' in v['recovered']
                    for c in ['C01','C02','C17','C38'] for v in formula['views'])
            and matrix171['pushCalls']==0 and matrix171['cards']==40
            and all(matrix171[k]==previous171[k] for k in ('snapshot','breadthSha256','fields','routes','totals')),
            '公式冲突隔离或单次收盘实值矩阵异常')
    for entry in result:
        if entry['id']=='MD26':
            entry.update(state=1,basis=batch105['items'][0]['finding'],formulaProof=formula_file,formulaMatrix=matrix_file)
    identity_file,identity173=receipt('historical-identity')
    _,batch106=receipt('signoff-106')
    require(identity173['databaseSHA256']=='95601e2f1f5b62595a80e735a52da3a64c7446ebe7f8c984e3394b96f90e4778'
            and not identity173['live'] and identity173['retrospective'] and identity173['notifications']==0
            and identity173['denied']==['anonymous','viewer']
            and [(v['width'],v['date']) for v in identity173['views']]==[(w,d) for w in [1440,390] for d in ['2010-06-30','2014-03-31']]
            and all(v['text'].count('同名，按代码区分')==2 and all(k in v['text'] for k in
                    ['CN:SSE:600637','CN:SSE:600832']+(['日用电子器具','旅游业'] if v['date']=='2010-06-30' else ['I63','N78']))
                    for v in identity173['views']),'历史归属或同名证券隔离异常')
    for entry in result:
        if entry['id']=='SYS03':
            entry.update(state=1,basis=batch106['items'][0]['finding'],identityProof=identity_file)
    stage_file,stage176=receipt('frozen-stage-route')
    _,batch109=receipt('signoff-109')
    sel176=stage176['selection']
    require(stage176['day']=='2026-12-22' and stage176['received']==5582 and stage176['notifications']==0
            and stage176['anonymousAndViewerDenied'] and stage176['unchanged']
            and stage176['method']==405 and stage176['selectors']==400
            and sel176['signalId']=='965063c8efbf8d2bf280845260fb5905f7fc9ec7ab2e6075b6232dff1335f7de'
            and sel176['quoteAt']<=sel176['receivedAt']<=sel176['evaluatedAt']<=stage176['finishedAt']<=stage176['capturedAt']<=stage176['recordedAt']
            and sel176['score']==60 and sel176['threshold']==58 and sel176['missingMultiDayAllowed']
            and sel176['fallback'] is sel176['canTrade'] is sel176['canNotify'] is False
            and [v['width'] for v in stage176['views']]==[1440,390]
            and all(v['disconnectCleared'] and v['recovered'] and [(r['code'],r['stage']) for r in v['rows']]==
                     [('600884','not-prescreened'),('000837','published')] for v in stage176['views']),
            '历史策略判断、入池阶段或断线恢复证据不一致')
    for entry in result:
        if entry['id']=='FLOW03':
            require(entry['state']==2,'入池集成前状态不符')
            entry['state']=1
    daily_file,daily178=receipt('radar-daily-roots')
    require(daily178['sourceHash']=='1312f4778bcd6010de5ba460bd754616291ff945f7eb08faf918520b18d23dd5'
            and daily178['day']=='2026-12-22' and daily178['records']==694 and daily178['publicRoots']==17
            and daily178['anchors']==['000795','000796','603069','603712','603777','603955','605118']
            and daily178['anonymousAndViewerDenied'] and daily178['notifications']==0
            and [v['width'] for v in daily178['views']]==[1440,390]
            and daily178['views'][0]['pending']==daily178['views'][1]['pending']
            and all(v['targetDay']=='2026-12-23' and v['pending']['code']=='000795'
                    and v['pending']['source']=='tencent' and v['pending']['priceBasis']=='unadjusted'
                    and v['pending']['price']==9.17 and v['pending']['quoteAt']<=v['pending']['receivedAt']
                    <=v['pending']['discoveredAt']<=v['pending']['quoteAt']+15000
                    and v['cleared'] and v['recovered'] and v['counts']['samples']==17
                    and v['counts']['unknownByReason']=={'original-anchor-unknown':10}
                    and v['counts']['pending']==7 and v['counts']['observed']==0
                    and v['counts']['averagePriceChangePct'] is v['counts']['positiveRatePct'] is None
                    for v in daily178['views']),'每日雷达留存原根、缺证或待观察数量不符')
    for entry in result:
        if entry['id'] in ('R18','R20','FD116','FD176'):
            require(entry['state']==4,'待集成前置开发状态不符 '+entry['id'])
            entry['state']=2
        if entry['id']=='R19':
            entry.update(dailyRootProof=daily_file,
                basis='双宽从 C38 原卡读取 000795 首次确认、原报价及接收时点，核对腾讯未复权 9.17 元与原根。次日尚未收盘，未产生收益。',
                remainingCondition='核同一原根次日原价、来源和复盘结果，禁止用后取价格覆盖首次确认或推断送达。',
                reviewWindow='最早 2026-12-23 15:10 后核次日原价')
        if entry['id'] in ('R18','R20'):
            entry.update(dailyRootProof=daily_file,
                basis='C38 双宽回查 694 条原档、17 个公开根，7 待收盘、10 缺首次原价。无观察结果不填零，暂不排名。断线清旧和恢复已核。',
                remainingCondition='需原交易日可核的次日价格与完整归属，另按原条件核验盘中通知回执。'+
                    ('同源至少两个规则版本分列，每期各 8 个观察、3 个发现日和 80% 覆盖。' if entry['id']=='R20' else '按原发现日逐笔核对结果和未判定原因。'),
                reviewWindow='首批七个原根最早 2026-12-23 15:10 后核对，非完整验收日期')
        if entry['id']=='FD176':
            entry.update(basis='两身份实读 C03 六条件快照，覆盖不全原值 false，旧档恢复仍为否。保留原 true 契约缺口。',
                         remainingCondition='需原批实评非空、原时点同版、条件5可用且全部必需输入齐全，核对 completeForScope=true。')
    notice_file195,notice195=receipt('notice195')
    require(notice195['synthetic'] and not notice195['liveDelivery'] and not notice195['viewerAllowed']
            and not notice195['authorized']['accountMutated'] and not notice195['authorized']['canTrade']
            and notice195['authorized']['status']=='historical'
            and [v['width'] for v in notice195['views']]==[1536,390]
            and all(not v['external'] and not v['writes'] and v['reviewResponses']==[200] for v in notice195['views']),
            '计划回执隔离页面缺失或越界')
    for entry in result:
        if entry['id']=='FD017':
            require(entry['state']==4,'FD017 复核前置状态不符')
            entry.update(state=2,noticeDetailProof=notice_file195,
                         remainingCondition='缺同笔真实私密投递流水、原触发记录和观察归档。仅按授权核已有实值，不补发。')
    rem_file195,rem195=receipt('remaining195')
    require(rem195['rows']==rem195['unique']==sum(rem195['states'].values())==sum(rem195['closureActions'].values())==280
            and rem195['index']==659 and set(rem195['hashes'])=={'closure-actions.csv','closure-remaining.csv','evidence-index.csv'}
            and all(re.fullmatch('[0-9a-f]{64}',v) for v in rem195['hashes'].values()),'未签收项复验记录不完整')
    for entry in result:
        if entry['id']=='REPORT13':
            require(entry['state']==2,'REPORT13 必须由待集成进入候选')
            entry.update(state=1,closureProof=rem_file195)
    pages203=json.loads(read('fayo-1149-close-audit.json'))['cards']
    require(len(pages203)==40 and sum(len(r)-1 for r in pages203)==558 and
            all(len(r)>1 and r[0].split()[0]==f'C{i:02d}' for i,r in enumerate(pages203,1)),
            '原逐卡页面清单不完整')
    for entry in result:
        if entry['id']=='REPORT03':
            require(entry['state']==2,'逐卡清单状态不符')
            entry.update(state=1,pageChecklistProof='fayo-1149-close-audit.json',
                         basis='逐卡清单对齐40个原要求与558行历史页面记录，单轮、累计、无GET契约和写入未签收编号分列。只复核清单。')
    fixes_file,fixes=receipt('fixes216')
    ci215_file,ci215=receipt('ci215')
    up215_file,up215=receipt('upgrade215')
    require(ci215['commit']=='55faece906d27bd0313b2b1d9f9b44c54424bb7b' and ci215['commit']==up215['packages'][-1]['sha']
            and up215['packages'][-1]['sha256']=='137b0d0377526875cc861377bd329e5af70602fb78220e8a6ec65ba13d5aa20e'
            and not up215['completeForScope'] and [v['checked'] for v in up215['views']]==[13,25,13,25]
            and len(ci215['checks'])==25 and sum(v['conclusion']=='success' for v in ci215['checks'])==14
            and sum(v['conclusion']=='skipped' and bool(v['condition']) for v in ci215['checks'])==11,
            '候选运行包、CI及修复范围需要一致')
    require(len({r['commit'] for r in fixes['rows']})==len(fixes['rows'])==37
            and all(r['ids'] and set(r['ids'])<=set(tasks) and r['files'] and r['evidence']
                    and all(r[k].strip() for k in ('issue','cause','repair','result'))
                    and all(json.loads(read(name)) for name in r['evidence']) for r in fixes['rows']),
            '修复记录必须回指原号与验证依据')
    for entry in result:
        if entry['id']=='REPORT12':
            require(entry['state']==4,'修复记录原始状态不符')
            entry.update(state=1,repairProof=fixes_file,basis='本轮37条修复按原号、问题、根因、修复、提交、源文件和验证结果逐条映射。仅记录提复核。')
        if entry['id'] in ('REPORT14','SYS32','SYS49'):
            entry.update(upgrade215Proof=up215_file,ci215Proof=ci215_file)
    file247,pol247=receipt('policy247')
    upgrade247,up247=receipt('upgrade247')
    failures247,controls247,permissions247=pol247['interrupted'],pol247['regression'],pol247['permissions']
    require(pol247['commit']==fixes['rows'][25]['commit']==up247['packages'][-1]['sha']
            and up247['packages'][-1]['sha256']=='0c52e079c82eb33ff583cd176ddefbd0ae463800830278b4427e811cc6656b4b'
            and not up247['completeForScope'] and [v['checked'] for v in up247['views']]==[13,25,13,25]
            and all(r['isolated'] and not r['notifications'] and not r['errors'] for r in [failures247,controls247])
            and permissions247['viewerConfigDenied'] and permissions247['conflict']==409
            and permissions247['conflictingCapPreserved'] and not permissions247['pushCalls']
            and [(v['width'],v['phase']) for v in failures247['checks']]==[
                (w,phase) for w in (1440,390) for phase in ('read','before-send','after-commit','readback')]
            and [v['revision'] for v in failures247['checks']]==[0,0,1,2,3,3,4,5]
            and all(v['daily']==v['serverDaily']==[15,15,0,7,0,0,7,0][i]
                    and v['cards']==['C07','C25'] and (v['phase']=='read' or
                    v['requests']==[['POST',True],['GET',True]]) for i,v in enumerate(failures247['checks'])),
            '设置提交、回读、权限或升级验证不符')
    for entry in result:
        if entry['id']=='UI12':
            require(entry['state']==2 and not entry['signed'],'UI12 原状态变更')
            entry.update(state=1)
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade247Proof=upgrade247)
    counts = {s: sum(x['state'] == i for x in result) for i, s in enumerate(STATES, 1)}
    require(sum(counts.values()) == 1229, '状态未互斥覆盖')
    passed = sum(v == '已读取' for v in routes.values())
    matches = sum(s == 'ok' for f in fields.values() for s in f.values())
    totals = dict(read=passed, outstandingRoutes=68-passed, exactFields=matches, outstandingFields=297-matches,
                  distinctFieldGaps=sum(any(s != 'ok' for s in f.values()) for f in fields.values()))
    # A different day and symbol cannot amend an earlier single pass.
    pass_file,observed=receipt('card-pass')
    paired_file,paired_read=receipt('paired-read')
    require(observed['scope']=='isolated-original-browser-archive' and observed['cards']==40
            and observed['version']=='42725066c610c01f6f844f81d9d1fc0c935db6e9' and not observed['pushCalls']
            and observed['day']==extended['day']==paired_read['day']
            and observed['snapshot']==extended['snapshot']==paired_read['snapshot']
            and observed['code'] in extended['historyFiles'] and observed['routes'].keys()==fresh['routes'].keys()
            and len(observed['fields'])==297 and {tuple(r[:3]) for r in observed['fields']}==
                {tuple(r[:3]) for r in fresh['fields']},'单次核验缺少原卡、接口、字段位置或收盘批次')
    require(observed['routes']['/api/close-review-evidence']=='HTTP 400' and paired_read['oldStatus']==400
            and paired_read['calls']==[['/api/close-review-evidence?view=paired&retained=1&date='+observed['day'],503]]
            and paired_read['rejected']==3 and paired_read['views']==[['C40','HTTP 503']]
            and paired_read['notifications']==0,'复盘档案只读请求与无档案状态不符')
    previous_file,previous=pass_file,observed
    input_file,prior_level=receipt('ths-pass')
    pass_file,observed=receipt('ths-level-pass')
    require(prior_level['version']==observed['baseVersion']=='4440601c04e6c8e1a495fac26568db7332a56ec6'
            and observed['changes']['public/nova/muse-wiring-state.mjs']=='f128cdea1c55cf4cde54b62f0264638db0a940495e643b11610ad18fabd6873f',
            '层级标识核对缺少受测版本')
    for run,expected in [(previous,(50,194)),(prior_level,(52,197)),(observed,(54,220))]:
        require(run['cards']==40 and run['scope']==previous['scope'] and run['code']==previous['code']
                and run['day']==previous['day'] and run['pushCalls']==0
                and (run is previous or run['snapshot']==ca['snapshotId'])
                and run['routes'].keys()==previous['routes'].keys() and len(run['fields'])==297
                and {tuple(r[:3]) for r in run['fields']}=={tuple(r[:3]) for r in previous['fields']}
                and (sum(v=='已读取' for v in run['routes'].values()),sum(r[3]=='ok' for r in run['fields']))==expected
                and run['totals']==dict(read=expected[0],exactFields=expected[1]),'归档核验必须保留同一轮分母和来源')
    require({path for path,v in observed['routes'].items() if v!=prior_level['routes'][path]}=={'/api/analyze','/api/kline'}
            and all(r[0]=='C06' and r[1] in ('/api/analyze','/api/kline') for r in observed['fields'] if r not in prior_level['fields']),
            '层级修正影响了其他卡片')
    level_file,level_pass=pass_file,observed
    pass_file,observed=receipt('session-pass')
    rules_file,session_rules=receipt('session-rules')
    require(observed['baseVersion']=='db168dedf4d0172f9007a7ba7afe9923de0844c7'
            and observed['changes']['src/core/live-fourteen-evidence.js']=='e3e970af4cb40b3cc79ff1b10c2ff208146ac8824b8dc0c9bc46d00c5f1ae634'
            and all(observed[k]==level_pass[k] for k in ('scope','code','day','snapshot','cards','pushCalls','fields'))
            and observed['routes']=={**level_pass['routes'],'/api/research/strategy36':'已读取'}
            and session_rules['day']==observed['day'] and session_rules['snapshot']==observed['snapshot']
            and not session_rules['physicalDevice'] and session_rules['pushCalls']==0
            and [v['width'] for v in session_rules['views'] if v['code']=='600884' and v['earlyRejected']
                 and v['role']=='edit' and v['quoteRecordId']=='a6952b10029213fd8531c50e930fbecdba3255e78c58cf147750208f40d12713'
                 and v['availableAt']==1797852942308 and v['inputs']['turnoverPct']==1.23
                 and v['states']==dict(insufficient_data=35,not_matched=1)]==[1440,390],
            '当日收盘规则与原报价身份、时点、逐项口径或 40 卡归档不一致')
    for item in result:
        if item['id'] in ('C29','EV03','STR01','MD11'):
            item['sameDayRuleEvidence']=rules_file
    session_file,session_pass=pass_file,observed
    pass_file,observed=receipt('volume-pass')
    linked_file,linked=receipt('linked-observation')
    three_file,three=receipt('three-rules')
    require(session_pass['totals']==dict(read=55,exactFields=220)
            and observed['snapshot']=='bec29fb45c21c39f33df5a02'
            and observed['baseVersion']=='20c4c750b068fe5b7816f3166e2e5934997cd315'
            and observed['changes']['src/core/volume-consistency.js']=='892648dd7c35c66715f9691673fb15d2f00c5431cfc9c83103ffbeca8cbfbaa6'
            and all(observed[k]==session_pass[k] for k in ('scope','code','day','cards','pushCalls','fields'))
            and observed['routes']=={**session_pass['routes'],'/api/research/stock-observations':'已读取'}
            and all(v['snapshot']==observed['snapshot'] and v['day']==observed['day']
                    and not v['physicalDevice'] and v['pushCalls']==0 for v in (linked,three))
            and linked['readOnly'] and [(v['width'],v['route']) for v in linked['views']]==[(1440,'/'),(390,'/m')],
            '原档联读须使用同轮 40 卡，不得跨批拼字段')
    for view in linked['views']:
        matches=[r for r in three['views'] if r['width']==view['width'] and r['code']==observed['code'] and r['earlyRejected']]
        require(len(matches)==1 and view['code']==observed['code'] and view['boundReads']==1
                and matches[0]['states']==dict(research_candidate=2,not_matched=9,insufficient_data=25),
                'C26 与 C29 的当日规则判定不符')
        series=matches[0]['original']
        require(series['bars']==view['bars']==120 and series['hash']==view['observationHash']
                and series['provider']=='sina' and series['priceBasis']=='unadjusted'
                and series['volumeProof']==dict(shares=22578198,historyShares=22578198,lots=225782,
                    source='sina',confirmation='ths',quoteSource='tencent',decisionStable=True,
                    historyDifferenceShares=0,quoteDifferenceShares=2),'三源原值、精度或档案版本不符')
    for item in result:
        if item['id'] in ('C26','C29','MD11','MD12','MD21','STR01','EV03'):
            item['partialVolumeEvidence']=[three_file,linked_file,pass_file]
    volume_file,volume_pass=pass_file,observed
    pass_file,observed=receipt('paper-pass')
    journal=observed['paper']
    require(volume_pass['totals']==dict(read=56,exactFields=220)
            and observed['baseVersion']=='acff9a62df0edbb036bdbe001cf403f4766b3685'
            and observed['changes']['public/nova/paper-card-check.mjs']=='1b1e51ae7fedb5e2bf188fb9704fe870c4ab273a05562fe3224b3e6216382f10'
            and all(observed[k]==volume_pass[k] for k in ('scope','code','day','snapshot','cards','pushCalls','fields'))
            and observed['routes']=={**volume_pass['routes'],'/api/paper/execution-score':'已读取','/api/paper/execution-report':'已读取'}
            and journal['requests']=={'/api/paper':1,'/api/paper/execution-score':1,'/api/paper/execution-report':1}
            and journal['cards']==['C10','C27'] and journal['day']==observed['day'] and journal['version']==1
            and journal['hash']=='f770cddadb6b8ece454f55cc83cef4e25acbe591fc1db9dd6e25980abef18f2b'
            and journal['negativeControls']==5 and journal['accountMutated'] is False
            and journal['status']=='无冻结计划' and journal['score'] is None,'模拟盘同轮日报、原账户证据或评分不符')
    for item in result:
        if item['id'] in ('C10','C27'):
            item['paperArchivePass']=pass_file
    paper_file,paper_pass=pass_file,observed
    pass_file,observed=receipt('radar-pass')
    receiver_file,settings=receipt('radar-settings')
    receiver_path='/api/opportunity-radar/receiver'
    receiver_fields={'result.receiver.'+name for name in ['status','revision','focus','preferences.minimumPriority']}
    require(paper_pass['totals']==dict(read=58,exactFields=220)
            and observed['baseVersion']=='95e043c6ffd9293f5b6f91a9daf9a425753b2310'
            and observed['changes']['public/nova/radar-card-check.mjs']=='807c9a7d1ef5cbef14ecd22473df3f02371b5b0d43a96e7501b3c041b8898230'
            and all(observed[k]==paper_pass[k] for k in ('scope','code','day','snapshot','cards','pushCalls'))
            and observed['routes']=={**paper_pass['routes'],receiver_path:'已读取'}
            and observed['fields']==[[c,r,f,'ok' if c=='C38' and r==receiver_path and f in receiver_fields else v]
                                      for c,r,f,v in paper_pass['fields']]
            and observed['totals']==dict(read=59,exactFields=224)
            and observed['paper']=={**journal,'hash':'bebf51c9f4754c57ee88b5cdba8c6a1edecdaf603a37c5a1195daf9e94b960b8'},
            '单轮核验须只增加雷达接收设置，保留未扫描状态和模拟日报')
    editor,viewer=settings['views']
    require(settings['day']==observed['day'] and not settings['physicalDevice'] and settings['pushCalls']==0
            and editor['role']=='edit' and editor['frame']=='0|' and editor['status']=='not-yet-observed'
            and editor['settings']['revision']==0 and editor['settings']['focus']==[]
            and dict(editor['states'])==dict.fromkeys(receiver_fields,'ok')
            and viewer['role']=='view' and viewer['calls']==0,'接收版本与扫描批次或角色权限不符')
    for item in result:
        if item['id']=='C38':
            item['receiverSettingsEvidence']=[receiver_file,pass_file]
    path_file,path_controls=receipt('path-controls')
    require(path_controls['scope']=='manual-engineering-example' and path_controls['realMarket'] is False
            and path_controls['pushCalls']==0 and len(path_controls['views'])==10,
            '盘中工程对照不得计作真实行情')
    for width in (1440,390):
        examples=[x for x in path_controls['views'] if x['width']==width]
        require([x['task'] for x in examples]==['15.A','15.A','18.A','18.A','18.A']
                and '范围为指数、个股' in examples[0]['text']
                and all('未判定' in examples[i]['text'] for i in (1,2,4))
                and '先触涨停后触跌停' in examples[3]['text'] and '信号状态变化未判定' in examples[3]['text'],
                '分时窗口或触板顺序复算有误')
    for item in result:
        if item['id'] in ('15.a','18.a'):
            item['engineeringControls']=path_file
    holding_file,holding=receipt('holding-history')
    require(holding['bars']==900 and len(set(holding['codes']))==10
            and [row['days'] for row in holding['rows']]==[1,3,5,10,20]
            and all(row['coverage']==dict(sessions=62,observations=620,unusable=0,stale=0)
                    and row['ranked']==row['fills']==0 and row['status']=='no-buy-fills'
                    for row in holding['rows'])
            and [p['width'] for p in holding['panels']]==[1440,390]
            and all(p['visible']==5 and '不评价' in p['first'] for p in holding['panels']),
            '原研究回测零成交不得作为收益或实盘证据')
    for item in result:
        if item['id'] in ('STR02','STR03','STR07'):
            item['historicalScanCoverageOnly']=holding_file
    for item in result:
        if item['id']=='FLOW03':
            item['historicalDecisionToPool']=[reasons_file,pool_file]
            item['engineeringPublication']=publication_file
            item['basis']='688049 收盘判断与两池同批同凭证。原发布编号、归档摘要及重启已做工程核验，仍需自然盘中冻结原件'
    repair_file,repair=receipt('settle-recovery')
    drawer_file,drawer=receipt('settle-drawer')
    ref=repair['reference']
    require(repair['code']==drawer['code']==ref['code']=='600036' and
            repair['day']==drawer['date']==ref['tradeDate']=='2026-12-21' and
            repair['source']=='ths' and ref['quoteSource']=='tencent' and
            repair['knownAt']==ref['receivedAt'] and ref['price']==drawer['close']==42.52 and
            ref['volumeUnit']=='lots' and ref['volume']*100-repair['reportedShares']==3 and
            repair['preserved']==139 and not repair['failed']['ok'] and not repair['failed']['appended'] and
            repair['recovered']['ok'] and repair['recovered']['appended']==1 and
            repair['repeat']['ok'] and not any(repair['repeat'][k] for k in ('appended','fixed','dropped')) and
            repair['savedHash']==drawer['savedHash'] and drawer['readOnly'] and
            drawer['quality']['rebuiltTail'] and drawer['quality']['learningEligible'] is False and
            drawer['quality']['canTrade'] is False and drawer['quality']['verifiedLive'] is False and
            [p['width'] for p in drawer['panels']]==[1440,390] and
            all('不作原始学习样本' in p['label'] for p in drawer['panels']),
            '收盘校正、重试与隔离读取必须对应同一文件且不可冒充原始样本')
    for item in result:
        if item['id'] in ('MD14','MD18','SYS10','SYS22','SYS38'):
            item['partialDailyRecovery']=[repair_file,drawer_file]
    ref_file,lookup=receipt('closing-reference')
    require(lookup['inputHash']==repair['marketHash'] and lookup['lookups']==5574 and
            lookup['matched']==1520 and lookup['reads']==1 and lookup['exact'] is True,
            '收盘逐股查找回放须保持源记录和缺失状态一致')
    for item in result:
        if item['id'] in ('MD07','MD11','MD12','MD14','SYS38'):
            item['closingLookupEvidence']=ref_file
    budget_file,budget=receipt('close-supplier-budget')
    before_hold,after_hold=budget['stagedBefore'],budget['after']
    require(after_hold['dispatched']==0 and after_hold['rejectedBeforeStart']>0 and
            after_hold['poolPair']['compatible'] is False and after_hold['poolPair']['originalPairReceivedAt'] is None and
            after_hold['log']['fetchDTCount'][1] is False and after_hold['log']['fetchIdxRt'][1] is True and
            all(before_hold['log'][key][1]=='MARKET_QUEUE_TIMEOUT' and
                after_hold['log'][key][1:3]==['MARKET_QUEUE_TIMEOUT','shared-start-in-future'] and
                after_hold['log'][key][3]>after_hold['receivedAt']
                for key in ('2026-12-21sealed','2026-12-21broken','2026-12-18sealed')),
            '复盘限频不得绕过预约时点或将未获响应标为有效两池')
    wait_file,wait=receipt('shared-wait')
    held,released=wait['checks']
    gate=wait['before']
    earliest=after_hold['log']['2026-12-21sealed'][3]
    require(gate['calls']==wait['notifications']==wait['upstreamRequests']==0 and
            gate['code']=='MARKET_QUEUE_TIMEOUT' and gate['reason']=='shared-start-in-future' and
            gate['until']==gate['future']+1000 and wait['after']['original']==gate['future'] and
            held['at']<gate['until']<=wait['after']['at']<=released['at'] and wait['after']['calls']==1 and
            held['remaining']>0 and released['remaining'] is None and '共享限频等待至 UTC' in held['text']
            and '共享限频等待' not in released['text'] and '冷却 0 毫秒' in held['text']
            and after_hold['log']['2026-12-21broken'][3]==earliest<=recovered['poolReceivedAt']==continued['poolReceivedAt'],
            '本地预约、原页恢复或真实收盘接收时序不符')
    short_access_file,short_access=receipt('shortline-access')
    require(short_access['observed']==standalone['breadth']['observed'] and short_access['day']==standalone['breadth']['day'] and short_access['notifications']==0
            and short_access['positiveCandidatesVerified'] is False
            and [(r['role'],r['query']) for r in short_access['checks'] if r['locked'] and
                not set(r['fields']).intersection(('candidates','screening','items','snapshotDay','evidence'))]
                ==[(role,q) for role in ('anonymous','view') for q in ('','?archiveOnly=1','?scope=close')]
            and [(r['role'],r['path'],r['calls']) for r in short_access['pages']]==[('edit','/',['GET']),('view','/m',[])]
            and '未判定' in short_access['pages'][0]['text'] and '编辑权限' in short_access['pages'][1]['text'],
            '短线池隔夜档案与只读权限回执不符')
    observation55_file,observation55=receipt('market-observation')
    fallback55_file,fallback55=receipt('market-fallback')
    bound55=observation55['receipt']
    require(observation55['archiveHash']==standalone['archiveSHA256'] and
            all(standalone['breadth'][k]==v for k,v in bound55.items()) and
            all(observation55[k] for k in ('viewerDenied','changedDenied','mixedDenied')) and
            not observation55['notifications'] and not observation55['physicalDevice'] and
            [(r['width'],r['mode']) for r in observation55['paths']]==[(w,m) for w in (1440,390) for m in ('archive','upload')]
            and all(r['qualified']==r['invalid']==0 and r['observed']==5574 and r['missing']==8
                    and not r['decisionUsable'] for r in observation55['paths']),'市场观测与原名册、真实双宽读数不一致')
    views55=fallback55['views']
    require(not fallback55['notifications'] and
            [(r['endpoint'],r['status']) for r in views55]==[('decision-pipeline',503),('live-market',200),('eastmoney-breadth',200)]
            and all(not r['ok'] and r['archive']==views55[0]['archive'] and
                    r.get('undetermined',r.get('historicalOnly')) is True for r in views55)
            and all(int(views55[0]['archive'][key])==bound55[field] for key,field in
                    [('名册','total'),('有量样本','observed'),('上涨','adv'),('下跌','dec'),('平盘','flat')])
            and views55[0]['archive']['名册未覆盖']=='8','研究主链、交集与宽度历史回执未对齐')
    for item in result:
        if item['id']=='FN111':
            item['marketObservationProof']=observation55_file
        if item['id'] in ('FN112','FN113','FN114','RT065','RT071'):
            item['marketFallbackProof']=fallback55_file
    shared_file,shared=receipt('shared-market')
    require(shared['notifications']==0 and len(shared['pages'])==1 and shared['pages'][0]['pn']=='1'
            and shared['pages'][0]['status']==502 and shared['pages'][0]['at']<=shared['pages'][0]['end']
            and [(x['endpoint'],x['width'],x['status'],x['sourceFailed']) for x in shared['views']]==[
                ('decision-pipeline',1440,503,'eastmoney-market-snapshot'),
                ('live-market',390,200,'eastmoney-market-snapshot'),
                ('eastmoney-breadth',1440,200,'eastmoney-breadth')]
            and all(x['ok'] is False and x.get('undetermined',x.get('historicalOnly')) is True for x in shared['views']),
            '三入口原工作台并发读与主源异常隔离不符')
    short_timer_file,short_timer=receipt('shortline-expiry')
    require(short_timer==dict(controlled=True,live=False,widths=[1440,390]),'短线过期边界回执不符')
    for item in result:
        if item['id'] in ('POOL22','FD116'):
            item.update(shortTimerProof=short_timer_file,
                        basis='短线候选批次、原入选报价和有效期接入。双宽受控验证过期撤回。待真实盘中非空入选及同批逐股核对，未作实时认证。')
    for item in result:
        if item['id'] in ('RT095','POOL22','FD116'):
            item['shortlineAccessProof']=short_access_file
        if item['id'] in ('MD11','FN112','FN113','FN114','RT065','RT071'):
            item['sharedMarketProof']=shared_file
        if item['id']=='MD10':
            item.update(sharedWaitProof=wait_file,postWaitProof=recovered_file,
                        basis='共享预约拒发与到期恢复已核。真实两池回执在预约时间后收到，无法据接收时间倒推发起时间。待逐源许可与额度核实。')
        if item['id'] in ('MD10','SYS38','REVIEW04'):
            item['supplierWaitEvidence']=budget_file
    first,gap,last=[movement[key] for key in ('before','evicted','recovered')]
    require(movement['marketHash']==repair['marketHash'] and movement['historyHash']==repair['historyHash']
            and movement['code']==repair['code'] and movement['reads']==[1,1,2,3]
            and movement['repeat']==first and first['barsVersion']<gap['barsVersion']<last['barsVersion']
            and first['total']==last['total']==0 and first['byLayer']['memory']==last['byLayer']['memory']==1
            and gap['total'] is None and gap['missing']==1 and gap['evaluated']==0
            and movement['fresh']==dict(last,barsVersion=1)
            and [(v['step'],v['width'],v['displayVersion']) for v in movement['screens']]
                ==[('evict',390,2),('restore',1440,2),('fresh',1440,1)]
            and all(v['frozen'] and ('原命中 0 只' if v['step']=='fresh' else '命中数未判定') in v['text']
                    for v in movement['screens']),'异动缺失、恢复或冻结快照与行情原档不一致')
    for item in result:
        if item['id'] in ('SYS38','POOL08'):
            item['movementRevisionProof']=move_file
    radar_file,radar_observed=pass_file,observed
    pass_file,observed=receipt('core-close')
    scan=observed['productScan']
    rr=observed['ruleReceipt']
    volume=rr['originalHistory']['volumeProof']
    require(observed['scope']==radar_observed['scope'] and observed['code']==rr['code']=='600884'
            and observed['day']==scan['day']==rr['tradeDate']=='2026-12-22'
            and scan['snapshot']==observed['snapshot']==rr['snapshot']
            and observed['routes'].keys()==radar_observed['routes'].keys()
            and len(observed['fields'])==len({tuple(r[:3]) for r in observed['fields']})==297
            and {tuple(r[:3]) for r in observed['fields']}=={tuple(r[:3]) for r in radar_observed['fields']}
            and scan['historicalOnly'] and not scan['pushCalls'] and not observed['pushCalls']
            and scan['counts']['observed']==observed['breadth']['observed']==5574
            and scan['counts']['evaluated']==113 and not observed['breadth']['fullMarketVerified']
            and [(v['role'],v['width'],v['scores'],v['matches']) for v in scan['views']]
                ==[('edit',1440,105,21),('view',390,105,21)]
            and len(set(v['rowsHash'] for v in scan['views']))==1
            and rr['retrospective'] and not any(rr[k] for k in ('canTrade','canNotify','canTrain'))
            and rr['statuses']==dict(research_candidate=3,not_matched=12,insufficient_data=21)
            and rr['originalHistory']['bars']==120 and volume['decisionStable']
            and volume['historyShares']-volume['shares']==volume['historyDifferenceShares']==17
            and volume['shares']==rr['measures']['volumeShares']==23931700,
            '同批收盘扫描、策略原档或双端页面不一致')
    close_file,prior_close=pass_file,observed
    pass_file,observed=receipt('close-increment')
    linked_file,linked=receipt('linked-tencent')
    auto_file,auto=receipt('automatic-recovery')
    _,batch97=receipt('signoff-97')
    expanded=observed['productScan']
    require(observed['snapshot']==expanded['snapshot']==auto['snapshot']==linked['snapshot']
            and observed['day']==expanded['day']==auto['day']==linked['day']==prior_close['day']
            and observed['breadthSha256']==prior_close['breadthSha256']
            and observed['routes'].keys()==prior_close['routes'].keys()
            and sorted(r[:3] for r in observed['fields'])==sorted(r[:3] for r in prior_close['fields'])
            and expanded['historicalOnly'] and not expanded['pushCalls'] and not observed['pushCalls']
            and expanded['counts']['evaluated']==233 and expanded['counts']['missingHistory']==2754
            and [(v['role'],v['width'],v['scores'],v['matches']) for v in expanded['views']]
                ==[('edit',1440,225,33),('view',390,225,33)]
            and len(set(v['rowsHash'] for v in expanded['views']))==1
            and observed['ruleReceipt']['originalHistory']==rr['originalHistory']
            and observed['ruleReceipt']['statuses']==rr['statuses'],'增量复算原档或分页结果不符')
    require(auto['unchanged'] and not auto['pushCalls'] and not linked['pushCalls'] and linked['readOnly']
            and all(auto['denied'][k]['locked'] for k in ('anonymous','view'))
            and auto['denied']['POST']==405 and auto['denied']['&symbol=600036']==400
            and auto['denied']['&view=measurements&date=2000-01-01']==400
            and [v['width'] for v in auto['views']]==[v['width'] for v in linked['views']]==[1440,390]
            and all(v['failed']==v['successful']==w['boundReads']==1 and v['noStore']
                    and not v['canNotify'] and not v['canTrade'] and len(v['systems'])==4
                    and v['hash']==w['observationHash']==rr['originalHistory']['hash']
                    and w['rawHash']==auto['rawHash'] and v['barCount']==w['bars']==120
                    for v,w in zip(auto['views'],linked['views'])),'自动研究读取恢复或原始日线绑定失败')
    for entry in result:
        if entry['id']=='RT060':
            entry.update(basis=batch97['items'][0]['finding'],automaticRecovery=auto_file)
        if entry['id'] in ('C26','C29'):
            entry['linkedTencentProof']=linked_file
    full98file,full98=receipt('dashboard-close')
    zero98file,zero98=receipt('dashboard-empty')
    directory98file,directory98=receipt('directory-1222')
    _,batch98=receipt('signoff-98')
    require(full98['snapshot']==observed['snapshot']!=zero98['snapshot']
            and zero98['counts']['evaluated']==zero98['counts']['matched']==1
            and zero98['counts']['scored']==0 and expanded['counts']['scored']==225,
            '评分空集和缺失不可混用')
    for record98 in (full98,zero98):
        positive98=record98 is full98
        require(record98['sourceSha256']==observed['breadthSha256'] and not record98['live']
                and not record98['notifications'] and record98['day']==observed['day']
                and [(r['role'],r['width']) for r in record98['views']]==pairs92
                and record98['views'][0]['fields']==record98['views'][1]['fields'],'收盘面板范围不符')
        for view98 in record98['views']:
            labels98=view98['fields']
            require(set(view98['cards'])=={'C01','C02','C17','C38'} and view98['controls']==[True]*5
                    and record98['snapshot'] in labels98['reviewDashboard.snapshotId']
                    and all(labels98['dashboard.'+field]=='未提供' for field in ('indices','rows','mood.upRatio'))
                    and labels98['reviewDashboard.mood.upRatio']=='19.38%（上涨 1080 / 有效 5574）'
                    and len(set(view98['codes']))==len(view98['codes'])==(50 if positive98 else 0)
                    and labels98['reviewDashboard.rows']==('50 条：'+'、'.join(view98['codes']) if positive98 else '本批评分 0 条（不代表全市场无命中）')
                    and len(view98['indices'])==(4 if positive98 else 0)
                    and all(r['price']>0 and str(r['price']) in labels98['reviewDashboard.indices']
                            and r['tradeDate']==record98['day'] and not r['canTrade'] for r in view98['indices']),
                    '四卡收盘候选或指数不一致')
    require(all(not v['directoryComplete'] and not v['records'] and v['sameArchive']
                and [r['httpStatus'] for r in v['failures']]==[503,503] for v in directory98['pages']),
                '目录故障不得报告成功')
    for entry in result:
        if entry['id'] in ('FD138','FD139','FD140'):
            entry['closeFieldsProof']=[full98file,zero98file]
            entry['basis']=next((x['finding'] for x in batch98['items'] if x['id']==entry['id']),
                '同一收盘批次四卡双角色按1080/5574显示19.38%，缺值保留未提供。尚无真实零上涨样本。')
        if entry['id'] in ('C26','FN082','FN086','RT013'):
            entry['directoryFailureProof']=directory98file
            if entry['id']=='FN082':
                entry['basis']='12月22日编辑端获取行业、概念目录均503；原始失败记录已双宽回读，零条不代表空目录。'
        if entry['id']=='FD139':
            entry['remainingCondition']='补真实有效分母下零上涨的原始行情。复用已核实的四卡逐值、缺值和版本对照。'
    recovery_file,recovery99=receipt('capture-recovery')
    _,batch99=receipt('signoff-99')
    require(recovery99['scope']=='transport-aborted-before-dispatch' and recovery99['unchanged']
            and recovery99['denied']==['locked','locked',405,400,422] and not recovery99['notifications']
            and recovery99['snapshot']==linked['snapshot'] and
            [(v['width'],v['hash'],v['bars'],v['failedPosts'],v['readOnly']) for v in recovery99['views']]
            ==[(v['width'],v['observationHash'],120,1,True) for v in linked['views']],
            '采集断线恢复与原始证据不一致')
    for entry in result:
        if entry['id']=='RT088':
            entry.update(basis=batch99['items'][0]['finding'],captureRecovery=recovery_file)
    increment_file,increment=pass_file,observed
    pass_file,observed=receipt('matrix207')
    require(observed['baseVersion']=='0d0b8fb646a3652ec5d109b52ffbd63811fb378b'
            and observed['snapshot']==receipt('history199')[1]['views']['snapshot']
            and observed['day']==increment['day'] and observed['code']==increment['code']
            and observed['cards']==40 and observed['radar']==dict(day=observed['day'],status='observed',total=17)
            and not observed['live'] and not observed['physicalDevice'] and not observed['pushCalls']
            and not observed['paper']['accountMutated'] and observed['paper']['negativeControls']==5
            and observed['routes'].keys()==increment['routes'].keys()
            and sorted(r[:3] for r in observed['fields'])==sorted(r[:3] for r in increment['fields'])
            and observed['totals']==dict(read=58,exactFields=225),'同一时钟的单轮页面证据不完整')
    for entry in result:
        if entry['id'] in ('REPORT04','STATE06','REPORT14','SYS32'):
            entry['archiveMatrixProof']=pass_file
        if entry['id']=='REPORT04':
            entry.update(basis='600884 同一快照40卡实测，读取58/68、严格符合225/297。原单轮228单列，累计270不覆盖本轮。写入另核。',
                         remainingCondition='逐项核对单轮未符合的72处和118个写入位置。未核实原件不能按累计结果回填。')
    matrix_file207,matrix207=pass_file,observed
    pass_file,observed=receipt('matrix211')
    require(observed['version']=='741c98f0c749e88b7656a11f6c017174827e24ca'
            and observed['snapshot']==receipt('rank210')[1]['browser']['snapshot']
            and all(observed[k]==matrix207[k] for k in ('scope','fields','radar','day','archiveReplay','code','cards','live','physicalDevice','pushCalls'))
            and observed['routes']=={**matrix207['routes'],'/api/fast-stock-moves':'业务条件未满足'}
            and observed['paper']['negativeControls']==5 and not observed['paper']['accountMutated'],
            '同值排序修复后的同批字段、范围或身份不符')
    for entry in result:
        if entry['id'] in ('REPORT04','STATE06','REPORT14','SYS32','RT015'):
            entry['rankMatrixProof']=pass_file
        if entry['id']=='REPORT04':
            entry.update(basis='741c98f0，600884 同一历史批次40卡实测。读取57/68、严格符合225/297，含非交易时段异动快照缺失。累计270不覆盖本轮。写入另核。')
        if entry['id']=='SYS49':
            entry['basis']+=' 741c98f0 的 select 159509174101 和 commit-status-coverage 159509208883 均因安装限流失败。'
    matrix_file211,matrix211=pass_file,observed
    pass_file,observed=receipt('matrix218')
    up217file,up217=receipt('upgrade217')
    policy_path='/api/research/deep/capital-policy'
    require(observed['version']==up217['packages'][-1]['sha']=='7df006ce2ac13ffdcf5eb0f9942846e802238a8a'
            and up217['packages'][-1]['sha256']=='1f6b9f687be6eb2bf214e3e590e18d379948f0db1c3b46a267b32d3554fafaaa'
            and not up217['completeForScope'] and [v['checked'] for v in up217['views']]==[13,25,13,25]
            and all(observed[k]==matrix211[k] for k in ('scope','snapshot','radar','day','archiveReplay','code','cards','live','physicalDevice','pushCalls'))
            and observed['paper']['negativeControls']==5 and not observed['paper']['accountMutated']
            and observed['backgroundSources']==receipt('capital-readout')[1]['views'][0]['sources']
            and observed['routes']=={**matrix211['routes'],policy_path:'已读取','/api/fast-stock-moves':'已读取'}
            and observed['fields']==[[card,path,key,'ok' if card=='C18' and path==policy_path else value]
                                     for card,path,key,value in matrix211['fields']]
            and observed['totals']==dict(read=59,exactFields=230),'单轮月报原件、路由或逐卡字段不符')
    for entry in result:
        if entry['id'] in ('REPORT04','REPORT14','SYS32','SYS49','RT015','RT067','C18','FD096','FD097','FD098','FD099','FD100'):
            entry.update(matrix218Proof=pass_file)
        if entry['id'] in ('REPORT14','SYS32','SYS49'):
            entry.update(upgrade217Proof=up217file)
        if entry['id']=='REPORT04':
            entry.update(basis='7df006ce，600884 同一历史批次40卡实测。读取59/68、严格符合230/297。C18原月报5字段，非盘中资金证明。',
                         remainingCondition='核对本轮未符合的67处和118个写入位置。累计与单轮分列，不跨轮回填。')
        if entry['id']=='SYS49':
            entry['basis']+=' 7df006ce 提交覆盖检查159528941211触发安装限流，未计通过。'
    whole=dict(read=sum(v=='已读取' for v in observed['routes'].values()),
               exactFields=sum(r[3]=='ok' for r in observed['fields']))
    require(whole==observed['totals'],'单次总计与页面不符')
    field_ids={t['独立验收对象'].split(' GET ')[1]:k for k,t in tasks.items()
               if k in fields and ' GET ' in t['独立验收对象']}
    route_ids={t['独立验收对象'].split()[0]:k for k,t in tasks.items() if k in routes}
    missing_now=collections.defaultdict(list)
    for card,path,key,state in observed['fields']:
        fid=field_ids[path+' '+key]
        if state!='ok' and fields[fid][card]=='ok':
            missing_now[path].append([card,fid,state])
    isolated_pass=dict(proof=pass_file,day=observed['day'],code=observed['code'],scope=observed['scope'],
                       totals=whole,pairedReadAfterFix=paired_file,snapshot=observed['snapshot'],
                       priorPasses=[previous_file,input_file,level_file,session_file,volume_file,paper_file,radar_file,close_file,increment_file,matrix_file207,matrix_file211],
                       previouslyReadNowUnavailable=[path for path,value in observed['routes'].items()
                            if value!='已读取' and routes[route_ids[path]]=='已读取'],
                       previouslyExactNowUnavailable=dict(missing_now))
    pending={}
    for item in result:
        if item['state'] in (2,4):
            module=tasks[item['id']]['执行模块']
            group=pending.setdefault(module,dict(integration=[],development=[]))
            group['integration' if item['state']==2 else 'development'].append(item['id'])
    require(sum(len(ids) for module in pending.values() for ids in module.values())==
            counts[STATES[1]]+counts[STATES[3]],'待办按原模块核算不平')
    denial_file,denial=receipt('access-field-denials')
    grant_file,grant=receipt('editor-grant')
    cases=[('FD054','missing'),('FD055','mismatch'),('FD056','missing'),('FD057','missing'),
           ('FD058','mismatch'),('FD088','mismatch'),('FD089','missing'),('FD089','zero'),
           ('FD086','missing'),('FD086','zero')]
    require(denial['devicesUnchanged'] is True and denial['pushCalls']==0 and
            denial['checks']==[dict(width=w,id=k,case=c,rejected=True) for w in (1440,390) for k,c in cases]
            and grant==dict(isolated=True,grantWidth=1440,redeemTouchWidth=390,role='edit',expMin=5,
                displayedCodeMatched=True,redeemedRole='edit',revoked=1,countVisible=True,
                originalDevicesPreserved=True,revokedSessionDenied=True,pushCalls=0),
            '改密和设备字段的拒绝、兑换或撤权未闭环')
    for item in result:
        if item['id'] in access_fields:
            item['negativePageProof']=denial_file
        if item['id'] in ('FD086','FD088','FD089'):
            item['grantPageProof']=grant_file
    history_file,history=receipt('history-window')
    conflict_file,conflict=receipt('history-conflict')
    require(history['sha256']==repair['historyHash']==conflict['inputs']['600036']
            and history['unchanged'] and not history['live'] and not history['pushCalls']
            and [(v['width'],v['rows'],v['scanRows'],v['promoted']) for v in history['views']]
                ==[(1440,120,120,True),(390,140,140,True),(1440,140,140,False)]
            and all(v['sourceAt']==1797853191988 and v['reused']==1 and not v['fetched'] for v in history['views'])
            and conflict['denied']==[400]*3 and conflict['rejection']['code']=='600036'
            and conflict['unaffected']=='600410' and conflict['recovered']==['600036','600410']
            and not any(conflict[k] for k in ('republished','externalFetches','pushCalls')),
            '历史长窗复用、冲突隔离或恢复不符')
    history_volume_file,volume_window=receipt('history-volume')
    require({k:v for k,v in volume_window.items() if k!='views'}=={k:v for k,v in history.items() if k!='views'}
            and len(volume_window['views'])==len(history['views'])
            and all(v==dict(original,lastVolumeShares=74784297,chartLots=747843,diskMatched=True,
                        firstObservations={'sameDay':0,'late':0,'missing':original['rows']})
                    for original,v in zip(history['views'],volume_window['views'])),
            '双端内存、磁盘历史成交量或首次观测证据不符')
    clock_file,clock_window=receipt('history-observation-conflict')
    require({k:v for k,v in clock_window.items() if k!='negativeControls'}==volume_window
            and clock_window['negativeControls']==[
                dict(width=w,retained=n,injected='firstObservedAt',scope='temporary copy only',
                     unchangedFunnel=True,reason='同一接收时点的历史缓存不一致，未覆盖原缓存')
                for w,n in ((390,120),(1440,140))], '历史缓存同刻观测冲突未隔离或恢复后原件不一致')
    for item in result:
        if item['id'] in ('RT073','FN110','MD14'):
            item['historyWindowProof']=history_file
            item['historyConflictProof']=conflict_file
        if item['id'] in ('FN105','FN108','MD14','MD21'):
            item['historyVolumeProof']=history_volume_file
            item['historyClockConflictProof']=clock_file
    require(raw_close['source']['historyHash']==se['historyHash'] and all(
            v['check']['observationHash']==series['hash'] for v in raw_close['views']),
            '历史刷新不复权原档与同日三源核验不符')
    recovery_file,pool_retry=receipt('pool-reconnect')
    wash_retry_file,wash_retry=receipt('wash-reconnect')
    require(all(v['archivesUnchanged'] and not v['pushCalls'] and not v['physicalDevice'] and not v['live']
                for v in (pool_retry,wash_retry)) and
            wash_retry['rows'][1:]==[dict(role='view',anonymousAndViewerDenied=['GET','POST'])] and
            pool_retry['rows']+wash_retry['rows'][:1]==[
                dict(role=role,name=name,width=1440 if role=='edit' else 390,offline=True,sameQuery=True,noStore=True,
                     state='未判定',post='rejected-5-and-recovered' if role=='edit' else 'locked')
                for role,name in ([(r,n) for r in ('edit','view') for n in ('quant-picks','auction-resonance','intraday-strong')]
                                  +[('edit','wash-trend')])], '股票池断线重试或拒绝恢复不符')
    for item in result:
        if item['id'] in ('RT003','RT019','RT049','RT105'):
            item['reconnectProof']=wash_retry_file if item['id']=='RT105' else recovery_file
    settings_recovery_file,settings_retry=receipt('settings-recovery')
    require(settings_retry['release']=={name:dict(anonymousDenied=True,queryRejected=3,
                bodyRejected=0 if name=='command' else 5) for name in ('command','publish','update')}
            and settings_retry['emptyCommand'] and not settings_retry['queueCreated']
            and settings_retry['lostAck'] and settings_retry['retry']=='SOURCE_CHANGED'
            and settings_retry['backupPreserved'] and settings_retry['reloadedRevisionMatches']
            and settings_retry['notifications']==0,'设置保存或发布拒绝恢复不完整')
    for item in result:
        if item['id'] in ('FN064','RT097','RT053','RT054','RT056'):
            item['settingsRecoveryProof']=settings_recovery_file
    authority_file,authority=receipt('agent-authority')
    require(authority['journalUnchanged'] and authority['notifications']==0
            and authority['status']=='needs-data' and len(authority['fingerprint'])==64
            and authority['views']==[dict(width=w,route=r,negativeFlag=f,cleared=True,recovered=True)
                for w,r,f in [(1440,'strategies','productionStrategyChanged'),(390,'learning','shadowOnly')]],
            '代理权限冲突未隔离或未恢复')
    for item in result:
        if item['id'] in ('FN092','RT059','C21','C32','SYS39'):
            item['agentAuthorityProof']=authority_file
    for key,source in {'C14':'settings-visibility','C33':'settings-visibility','C34':'settings-visibility',
                       'C01':'refresh-visibility','C32':'runtime-capacity','FN102':'research-capacity'}.items():
        require(proofs[key]=='fayo-1149-'+source+'.json','原任务主证据错配 '+key)
    worker_file,worker_check=receipt('cache-workers')
    pages10=worker_check['pages']
    outcomes10=pages10[0]['results']
    require(set(worker_check['inputs'])=={'000586','002045'} and worker_check['notifications']==0
            and all(row['hash']==extended['historyFiles'][code] and row['last']==extended['day']
                    and row['bars']==101 for code,row in worker_check['inputs'].items())
            and [r['width'] for r in pages10]==[390,1440]
            and set(pages10[0]['retried'])==set(cache_routes.values()) and not pages10[1]['retried']
            and worker_check['boundaries']=={k:dict(denied=['anonymous','view'],method=405,
                   invalidScopes=2,ambiguous=2) for k in cache_routes.values()}
            and outcomes10==pages10[1]['results'] and outcomes10['cache-scan']==outcomes10['disk-scan']
            and len(set(outcomes10['disk-save']))==2 and len(worker_check['runs'])==4
            and all(r['observedAt']==worker_check['inputs'][r['symbol']]['receivedAt']
                    and r['priceBasis']=='qfq' and r['bars']==101 for r in outcomes10['disk-scan']['inputs'])
            and all(outcomes10[k]['cleared'] and [r['code'] for r in outcomes10[k]['denied']]==['000586','002045']
                    and all('未复权价格' in r['reason'] for r in outcomes10[k]['denied'])
                    for k in ['cache-ledger','disk-ledger']),'缓存后台工作进程回执与原始输入不一致')
    for item in result:
        if item['id'] in cache_routes.keys()|cache_business|{'C31'}:
            item['workerScopeProof']=worker_file
    # Disk payloads include cachedAt. Compare the original input bytes across runs,
    # and the two independently checked publication digests within this run.
    frozen_pages=frozen_cache['pages']
    published=frozen_pages[0]['results']['disk-save']
    require(frozen_cache['inputs']==worker_check['inputs'] and frozen_cache['notifications']==0
            and frozen_cache['boundaries']==worker_check['boundaries'] and len(frozen_cache['runs'])==4
            and len(published)==len(set(published))==2 and all(re.fullmatch('[0-9a-f]{64}',h) for h in published)
            and len(frozen_pages)==2 and frozen_pages[0]['results']==frozen_pages[1]['results']
            and all(page['entry']=='C31' and page['width']==prior['width'] and page['retried']==prior['retried']
                    and all(page['results'][key]==prior['results'][key] for key in ('cache-ledger','disk-ledger'))
                    and page['results']['cache-scan']==page['results']['disk-scan']
                    and [(r['symbol'],r['lastClose'],r['bars'],r['priceBasis'],r['observedAt']) for r in page['results']['cache-scan']['inputs']]
                        ==[(code,close,101,'qfq',worker_check['inputs'][code]['receivedAt']) for code,close in [('000586',12.61),('002045',14.81)]]
                    for page,prior in zip(frozen_pages,pages10,strict=True)), 'C31 两端缓存回执、账本拒绝或恢复与原档不一致')
    for item in result:
        if item['id'] in ('FN105','FN106','FN108','FN109','C31'):
            item['frozenLedgerProof']=frozen_cache_file
    inplace_file,inplace=receipt('close-inplace')
    require(inplace['day']=='2026-12-21' and inplace['code']=='600797'
            and inplace['before']==inplace['recovered']!=inplace['invalidated']
            and inplace['unchangedDirectoryClocks'] is True
            and inplace['counts']['evaluated']==34 and inplace['counts']['missingHistory']==2997
            and [(x['kind'],x['prior'],x['current']) for x in inplace['checks']]==[
                ('scores',30,29),('matches',16,15),('quant',16,15)]
            and all('快照' in x['rejected'] for x in inplace['checks']),
            '日线原地撤回必须阻止旧批次翻页，复原后恢复原始快照')
    for item in result:
        if item['id'] in ('SYS13','SYS42','ACT05'):
            item['partialCloseInvalidation']=inplace_file
    coverage_file,coverage=receipt('scan-observations')
    samples=coverage['sources']
    require(coverage['notifications']==0 and len(samples)==31
            and all(len(s['sha256'])==64 and s['bars']==101 and s['to']=='2026-12-21'
                    and s['receivedAt']>0 and len(s['inputs'])==10 for s in samples.values())
            and [(v['width'],v['kind'],v['displayed']) for v in coverage['views']]==[(390,'cache',31),(1440,'disk',31)]
            and all(v['firstObservations']=={code:{'sameDay':0,'late':0,'missing':101} for code in samples}
                    for v in coverage['views']),
            '逐日观测声明须与原始日线及两端研究回执一致')
    scan_clock_file,scan_clocks=receipt('scan-clocks')
    clock_inputs=scan_clocks['inputs']
    screens=scan_clocks['views']
    require(scan_clocks['notifications']==0 and set(clock_inputs)==set(worker_check['inputs'])
            and all(sample['hash']==worker_check['inputs'][code]['hash']
                    and sample['receivedAt']==worker_check['inputs'][code]['receivedAt']
                    and sample['bars']==101 and sample['to']==extended['day'] and len(sample['values'])==10
                    for code,sample in clock_inputs.items())
            and [(v['width'],v['source'],v['negativeField']) for v in screens]==[(390,'cache','observedAt'),(1440,'disk','to')]
            and all(v['cleared'] and v['recovered'] for v in screens)
            and screens[0]['results']==screens[1]['results']
            and [row['code'] for row in screens[0]['results']]==['000586','002045']
            and all(row['count']==17 and row['observedAt']==clock_inputs[row['code']]['receivedAt']
                    and row['config']==strategy['version'] and row['code']==strategy['symbol']
                    for row,strategy in zip(screens[0]['results'],outcomes10['cache-scan']['strategies'],strict=True)),
            '扫描时点、判据或策略版本未与双股原始回执对齐')
    for item in result:
        if item['id'] in ('FN105','FN108','C31','SYS38'):
            item['scanClockProof']=scan_clock_file
            item['firstObservationProof']=coverage_file
        if item['id'] in ('SYS40','STR08','C30'):
            item['historyClockProof']=clock_file
        if item['id'] in ('FN104','FN106','FN109','STR08'):
            item['openingLimitProof']=opening_file
    book12_file,book12=receipt('native-workbook')
    links12_file,links12=receipt('c26-links')
    queue12_file,queue12=receipt('workload-recovery')
    require(book12['source']['archiveSha256']==repair['marketHash'] and book12['viewerDenied']
            and book12['routes']==['/','/m'] and not book12['notifications']
            and book12['widths']=={w:dict(c26Href='/nova/index.html#/lab/sources?focus=workbook',
                openedForm=True,sheets=['600000','600519'],staleSheetRejected=True,selectedCode='600519',
                importRequests=4,persisted=False,canTrade=False) for w in ('390','1440')}
            and links12==dict(c26_entry,views=[dict(v,links=3) for v in c26_entry['views']]),
            '原工作台清单预览或独立入口未核对')
    restored12=queue12['restored']
    require(queue12['denied']==['anonymous','viewer'] and queue12['wrongMethod']==405
            and queue12['invalid']==4 and queue12['notifications']==0 and queue12['disconnectCleared']
            and queue12['invalidDueCleared'] and queue12['rawMatched'] and restored12['ok']
            and restored12['researchOnly'] and restored12['canTrade'] is restored12['canNotify'] is False
            and restored12['total']==restored12['followups']['total']==0,'队列边界或恢复异常')
    for item in result:
        if item['id'] in ('C26','FN117'):
            item['nativeWorkbookProof']=[links12_file,book12_file]
        if item['id'] in ('C26','FN080','RT085'):
            item['queueRecoveryProof']=queue12_file
    chart_file54,chart54=receipt('chart-learning')
    require(chart54['notifications']==0 and chart54['physicalDevice'] is False and
            [(r['role'],r['width'],r['code']) for r in chart54['views']]==
            [(role,width,code) for role,width in [('edit',1440),('view',390)] for code in ('000586','600036')],
            'C06 缺少两种学习资格的双角色回执')
    for result54 in chart54['views']:
        original=result54['code']=='000586'
        q54=result54['quality']
        require(result54['archiveHash']==(positive['historyFiles']['000586'] if original else repair['savedHash'])
                and result54['rows']==(101 if original else 140)
                and result54['hasMore'] is False and result54['nextEnd'] is None
                and q54['learningEligible'] is original and q54.get('rebuiltTail',False) is not original
                and q54['tradeDate']==repair['day'] and q54['securityIdentity']=='matched'
                and q54['priceBasis']=='qfq' and q54['quoteAt'] is None and q54['dailyBarFinalityUsable']
                and q54['amountMethod']==('close-times-volume-estimate' if original else 'reported')
                and not any(q54[key] for key in ('canTrade','canNotify','verifiedLive'))
                and ('日线学习资格 符合数据门槛' if original else '日线学习资格 不符合') in result54['label'],
                'C06 学习资格与原始及恢复档不一致')
    for item in result:
        if item['id'] in ('C06','FD027','FD028','FD030','FD032'):
            item['chartLearningProof']=chart_file54
    diagnostic_file,dual=receipt('diag-fields')
    page_file,positive=receipt('diag-financial-page')
    source_file,archive53=receipt('diag-financial-source')
    fin53=archive53['items']['financials']
    require(dual['clearedOnDisconnect'] and fin53['source']=='eastmoney'
            and fin53['coverage']=='provider-limited-latest-report-page'
            and positive['sample']['archiveSHA256']==hashlib.sha256((DOCS/source_file).read_bytes()).hexdigest()
            and positive['sample']['symbols']==[x['code'] for x in fin53['top']]
            and len(set(positive['sample']['symbols']))==fin53['total']==5
            and all(x['reportdate']==fin53['reportSeason'] and x['receivedAt']==fin53['receivedAt'] for x in fin53['top']),
            '诊断财报样本与原档不符')
    for report53,phases in [(dual,['initial','source-error']),(positive,['financial'])]:
        require(not report53['physicalDevice'] and not report53['notifications']
                and [(r['role'],r['width'],r['phase']) for r in report53['rows']]==
                [(role,width,phase) for role,width in [('edit',1440),('view',390)] for phase in phases],
                '诊断字段缺少角色、视口或场景')
        for row53 in report53['rows']:
            f53=row53['fields']
            expected53={'initial':None,'source-error':{'error':'financial-source-unavailable'},
                        'financial':dict(season=fin53['reportSeason'],receivedAt=fin53['receivedAt'],
                          source=fin53['source'],total=fin53['total'],updated=fin53['updated'],stale=False)}[row53['phase']]
            require(row53['cards']==['C01','C12'] and row53['reads']==1
                    and f53['ok'] is (row53['phase']!='source-error')
                    and f53['ts']==datetime.fromtimestamp(f53['at']/1000,timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
                    and f53['notificationArchive.receiverDeliveryCertified'] is False
                    and len(f53['backoff']['marketRequests'])==4 and f53['dayGuard']['dropped']==0
                    and f53['financial']==expected53 and (row53['phase']!='financial' or fin53['receivedAt']<=f53['at']),
                    'C01、C12 同批诊断时点、来源或未认证状态异常')
    for item in result:
        if item['id'] in ('C01','C12','FD001','FD002','FD003','FD004','FD005','FD006','FD007'):
            item['diagnosticFieldProof']=[diagnostic_file,page_file,source_file]
    shared_file,shared=receipt('shared-observation')
    require(shared['entry']=='C21' and shared['physicalDevice'] is False
            and all(shared[k]==clock_view[k] for k in ('code','day','observedAt','rawHash','observationHash'))
            and len({v['batchSha256'] for v in shared['views'] if len(v['batchSha256'])==64})==1 and shared['views'][0]['batchSha256']==shared['views'][-1]['batchSha256']
            and [v['width'] for v in shared['views']]==[1440,390], 'C21、C30 原始观测不符')
    for view in shared['views']:
        require(view['reads']==view['posts']==1 and view['cleared']==3 and view['viewerLocked']
                and view['crossDayRejected'] and view['imported']==dict(symbol=shared['code'],date=shared['day'],
                    unbound=['gpt','python'],status='incomplete-identity',verifiedLive=False)
                and [(r['id'],r['known'],r['total']) for r in view['systems'] if r['verdict']=='unknown']
                    ==[('fourteen',5,14),('bazi',1,4),('gpt',0,15),('python',0,1)]
                and view['missing']==dict.fromkeys(('qlib_cord20','qlib_vsumd20','qlib_wvma20','amihud_illiq20_rmb'),
                    ['SOURCE_METADATA_REQUIRED']), 'C21 归档共享、切股、独立输入或因子缺证状态异常')
    for item in result:
        if item['id'] in ('C21','FN093','FN115'):
            item['sharedObservationProof']=shared_file
    session_facts_file,facts57=receipt('session-facts')
    cases57=[(1440,'edit',False,False),(1440,'view',True,False),(390,'view',True,False)]
    cases57.extend((width,role,True,True) for width in (1440,390) for role in ('edit','view'))
    require(facts57['ownershipVerified'] is False and facts57['physicalDevice'] is False
            and [(v['card'],v['width'],v['role'],v['hasViewPassword'],v['hasBoundPhone']) for v in facts57['results']]
            ==[(card,*case) for case in cases57 for card in ('C13','C33')], '身份卡双宽及角色组合不符')
    for v in facts57['results']:
        edit=v['role']=='edit'
        require(v['hasPassword'] is True and v['appVer']=='20261217ao'
                and v['diagnosticReads']==(int(edit) if v['card']=='C33' else None)
                and v['rows']=={'当前会话':'编辑身份' if edit else '只读身份','编辑口令':'已设置',
                  '只读口令':'已设置' if v['hasViewPassword'] else '未设置',
                  '找回手机':'已配置，归属未验证' if v['hasBoundPhone'] else '未配置','服务端版本':v['appVer']},
                '身份字段或只读诊断隔离不符')
    for item in result:
        if item['id'] in ('C13','C33','FD048','FD049','FD050','FD051','FD053'):
            item['sessionFactsProof']=session_facts_file
    control_file,control=receipt('control-review')
    example_file,example=receipt('control-boundaries')
    sample_file,sample=receipt('close-partial')
    scan=control['independentScan']
    publication=scan['publication']
    require(control['viewerDenied'] and not control['notifications'] and not control['physicalDevice']
            and scan['day']==sample['day'] and control['source']=='close-partial'
            and scan['freshN']==publication['excluded']==publication['scanned']==len(sample['historyFiles'])==27
            and publication['screened']==publication['unjudged']==0
            and publication['skipped']==dict(suRun=15,trSealed=4,suGentle=7,suMa=1)
            and control['views']==[dict(width=w,day=d,status='no-freeze',counts=None,
              stamp=d+' · 当日没有冻结名单，入选数量未知') for w in (1440,390)
              for d in (scan['day'],'2026-12-18',scan['day'])], 'C37 独立扫描与中央冻结范围混用')
    require(example['synthetic'] is True and example['viewerDenied'] and not example['externalNotifications']
            and [(v['route'],v['width'],v['conflict']) for v in example['views']]
             ==[(path,w,c) for c in (False,True) for path,w in [('/',1440),('/m',390)]]
            and all(v['selected']==1 and v['freezeMatched'] and '600021 · 排除 · 报价门禁' in v['audit']
              and '分类及效果未知' in v['audit'] and ('后效待核对' if v['conflict'] else '毛变动 -10.00% · 超额 未知') in v['audit']
              and ('毛变动 -10.00%' in v['audit'])!=v['conflict'] for v in example['views']),
            'C37 隔离排除对照与冲突重读异常')
    for item in result:
        if item['id'] in ('C37','41.c','41.d','44.a','45.a','45.b'):
            item['controlReviewProof']=[control_file,sample_file]
            item['syntheticControlBoundaryProof']=example_file
    market_scope_file,scope59=receipt('market-scope')
    sector_scope_file,sector59=receipt('sector-scope')
    require(scope59['notifications']==0 and scope59['physicalDevice'] is False
            and scope59['views']==[dict(width=w,endpoint=ep,rejectedBeforeRequest=3,invalid=422,
              interrupted=True,retry=http,ok=False,failure='eastmoney-market-snapshot',historicalOnly=True)
              for w,ep,http in [(1440,'decision-pipeline',503),(390,'live-market',200)]],
            '市场与候选导入、断线或重试结果不符')
    selected59=['industry|BK0475','industry|BK0478']
    def missing59(ids):
        return dict(requested=len(ids),observed=0,missing=ids,status='unknown',tradeDate='2026-12-22')
    require(sector59['scope']=='empty-private-directory' and sector59['marketObservations']==0
            and sector59['evidence']==[dict(width=w,entry=route,initial=missing59(selected59),invalidDirectory='unavailable',
              retry=missing59(selected59[1:]),exportOffered=False,calls=[selected59,selected59[1:],selected59[1:]])
              for w,route in [(1440,'/'),(390,'/m')]], '板块空档、切换选择或异常恢复不符')
    for item in result:
        if item['id'] in ('C26','FN113','FN114','RT065'):
            item['marketScopeProof']=[market_scope_file,decision_file]
        if item['id'] in ('C26','RT082'):
            item['sectorScopeProof']=[sector_scope_file,file153]
    readout_file,readout=receipt('pool-readout')
    historical=d186['rows'][0]
    first=historical['items']
    require(len(first)==len({v['code'] for v in first})==50 and
            all(v['price']>0 and v['quoteAt']>0 and v['hitIds'] and
                [hit['id'] for hit in v['hit']]==v['hitIds'] for v in first),'量化首屏原件不完整')
    require(readout['projection']==file186 and readout['live'] is False and not readout['pushCalls']
            and readout['physicalDevice'] is False and
            [(v['role'],v['width'],v['pool'],v['projectionReplay']) for v in readout['rows']]==
            [(role,width,pool,False) for role,width in [('edit',1440)] for pool in ('quant','auction','intraday','wash')]
            +[('edit',1440,'quant',True)]+[('view',390,pool,False) for pool in ('quant','auction','intraday')]
            +[('view',390,'quant',True)],'股票池入口或回放来源不符')
    for v in readout['rows']:
        raw=v['raw']
        if v['projectionReplay']:
            require(all(historical['data'][k]==x for k,x in raw.items()) and
                    v['lines']==historical['text'].split('\n\n'),'历史投影与原页面不符')
        else:
            require(raw.get('count') is None and raw['snapshotDay'] is None and raw['freezeUnavailable'] is True
                    and raw['marketFrozen'] is True and raw['snapshotRetained'] is raw['boardFallback'] is False
                    and v['lines']==['读取结果 · 全部市场 · 交易日待核验','接口报告数量 待核验 · 返回 0 行 · 范围回退 否',
                    '收盘冻结 是 · 归档缺失 是 · 保留快照 否',raw['note']],'缺档被误读为已判定')
    for v in d186['rows']:
        if v['method']=='GET':
            require(v['text']==historical['text'] and v['data']['snapshotDay']=='20261221'
                    and all(v['data'][k] is False for k in ('marketFrozen','freezeUnavailable','snapshotRetained','boardFallback')),
                    '量化原批 GET 日期或状态不符')
    for item in result:
        if item['id'] in ('C03','FD178','FD179','FD180','FD181','FD183','FD184','FD185','FD186'):
            item['quantGetProof']=[file186,readout_file]
    turnover_file,turnover=receipt('theme-turnover')
    require(turnover['componentReplay'] is True and turnover['source']==themes113_file
            and turnover['widths']==[1440,390] and turnover['priorOnly'] is None
            and turnover['capitalFlowsVerified'] is False and '前日独有 未提供' in turnover['summary']
            and turnover['day']==c113['day'] and turnover['priorDay']==c113['priorDay']
            and turnover['rows']==[[r['name'],str(r['prior']),str(r['today']),str(r['today']-len(r['continued'])),
                str(r['prior']-len(r['continued'])),'、'.join(r['continued']) or '无'] for r in c113['rows']],
            '同窗封板题材逐行增减或历史缺项不符')
    for item in result:
        if item['id']=='20.a':
            item['themeTurnoverProof']=[themes113_file,turnover_file]
    auction_read_file,auction_read=receipt('auction-readout')
    require(auction_read['projection']==file183 and auction_read['live'] is False
            and auction_read['physicalDevice'] is False and auction_read['pushCalls']==0
            and [(v['role'],v['width'],v['projectionReplay']) for v in auction_read['rows']]==
            [(role,width,replay) for role,width in [('edit',1440),('view',390)] for replay in (True,False)],
            '竞价回放入口或来源不符')
    for v in auction_read['rows']:
        if v['projectionReplay']:
            original=next(r for r in d183['rows'] if r['method']=='GET' and r['role']==v['role'] and r['width']==v['width'])
            expected=original['text'].split('\n\n')+[r['code']+' · '+r['text'] for r in checked183]
        else:
            expected=next(r['lines'] for r in readout['rows'] if r['role']==v['role'] and r['pool']=='auction')
        require(v['lines']==expected,'竞价逐股原件或切池撤回不符')
    for item in result:
        if item['id'] in ('C03','FD196','FD197','FD198','FD199','FD203'):
            item['auctionReadoutProof']=[file183,auction_read_file]
    expiry_file,expiry=receipt('pool-expiry')
    require(expiry['replay'] is True and expiry['live'] is False and not expiry['pushCalls']
            and expiry['physicalDevice'] is False and [(v['pool'],v['width'],v['role']) for v in expiry['views']]==[
                ('wash',1440,'edit'),('intraday',1440,'edit'),('intraday',390,'view'),
                ('wash',390,'edit'),('intraday',390,'edit')],'双池原件回放角色与宽度不符')
    for v in expiry['views']:
        wash_case=v['pool']=='wash'
        raw=next(r for r in (d185['rows'] if wash_case else d200['paths']) if r['method']=='GET'
                 and r['width']==v['width'] and r.get('role','edit')==v['role'])
        data=raw['data']
        until=data['baseResearchUntil'] if wash_case else data['momentumScope']['validUntil']
        require(v['lines']==raw['text' if wash_case else 'receipt'].split('\n\n')
                and data['snapshotDay']=='20261221' and data['note']==v['lines'][-1]
                and all(data[k] is False for k in ('marketFrozen','boardFallback','freezeUnavailable','snapshotRetained'))
                and v['expiredAt']==until+1 and v['reReadRejected'] and v['missing']==(0 if wash_case else 164),
                '双池原始读取或到期清理不符')
    for item in result:
        if item['id'] in ('C03','POOL04','POOL20','FD227','FD228','FD230','FD231','FD232','FD233',
                          'FD245','FD246','FD247','FD248','FD249','FD250'):
            item['poolExpiryProof']=expiry_file
    order64_file,order64=receipt('paper-quote-order')
    require(order64['day']=='2026-12-21' and order64['provider']=='tencent'
            and order64['sourceSHA256']=='754ff50eb15d28ca63b2d7dcb5c9141e29db13b375293630c4963d40f5b22c06'
            and order64['projectionSHA256']=='8a0353f0f78667ff0ae98b3038358436e9062ae5d0c43991a2472370ee4e2a07'
            and order64['original']==dict(observed=5574,previous=5574,volume=5574,lots=4958,shares=616,blocked=5574)
            and order64['controls']==dict(numericText=5574,contradictions=5574,heldOlder=5574,sparse=5574)
            and order64['unchanged'] is True and order64['live'] is False and order64['orders']==order64['notifications']==0,
            '历史昨收与股手单位、时序或权限隔离不符')
    for item in result:
        if item['id'] in ('MD07','MD12','MD21'):
            item['paperQuoteOrderProof']=order64_file
    identity_files=[]
    for name,prior in [('score-identity',se),('score-close-identity',cl)]:
        identity_file,identity=receipt(name)
        identity_files.append(identity_file)
        expected=dict(prior,runId=identity['runId'],views=[dict(v,runId=identity['runId'],
                      stoppedId=identity['runId'] if v['waitStopped'] else None) for v in prior['views']])
        if 'archive' in expected:
            expected['archive']=dict(prior['archive'],snapshotId='709970ba46658b12f6a65b7a')
        require(identity==expected and identity['runId']!=prior['runId'] and
                re.fullmatch('[a-f0-9-]{36}',identity['runId']),'停止等待任务编号、回读或评分分母变化')
    for item in result:
        if item['id'] in ('C22','FN019'):
            item['scoreIdentityProof']=identity_files
    entry_file,learning_entry=receipt('learning-entry')
    runs=learning_entry['runs']
    require([r['width'] for r in runs]==[1440,390] and learning_entry['viewerAction'] is False
            and all(r['C23']['day']==r['C37']['day'] and r['C23']['status']==r['C37']['status']=='no-freeze'
                    and 0<r['C23']['asOf']<=r['C37']['asOf'] and r['cancelledPosts']==0 and r['confirmedPosts']==1
                    and r['newOutcomes']==0 and not any(r['receipt'].values())
                    and r['recovered']==['pick-review','learnall-status'] for r in runs),'学习与复盘同日入口证据不符')
    for item in result:
        if item['id'] in ('C23','C37','FN099','FD152','FD153','FD154','RT012','RT026'):
            item['learningEntryProof']=entry_file
    restored_file,restored_matches=receipt('restored-matches')
    restored_views=restored_matches['views']
    require([(x['role'],x['width']) for x in restored_views]==[('edit',1440),('view',390)]
            and len(set(restored_matches['codes']))==13 and restored_matches['pushCalls']==0
            and all(x['verified']==13 and x['status']=='restored-legacy' and x['stamp']=='历史快照'
                    and x['liveCertified'] is False and x['quantRows']==len(d186['rows'][0]['items'])==50
                    and x['expiredAt']==x['until']+1==d186['rows'][0]['data']['scanCoverage']['baseResearchUntil']+1
                    for x in restored_views),'旧档恢复、双端原价或基础研究到期回放不符')
    for item in result:
        if item['id'] in ('C03','SYS42','MD30','FN003','POOL02','POOL11','FD176','FD177'):
            item['restoredMatchProof']=restored_file
    split_file,split_prices=receipt('pool-price-split')
    split_views=split_prices['views']
    require(split_prices['synthetic'] is True and split_prices['liveCertified'] is False
            and [(x['role'],x['width'],x['name'],x['price']) for x in split_views]==[
                (role,width,name,price) for role,width in [('edit',1440),('edit',390),('view',390)]
                for name,price in [('quant',8.25),('auction',8.5),('intraday',8.75)]]
            and all(x['post']==(x['role']=='edit') and x['independent']==14.56
                    and x['visibleAtMs']==15000 and x['hiddenAtMs']==15001 for x in split_views),
            '三池原记录与独立报价分列、时效或权限控制不符')
    for item in result:
        if item['id'] in ('C03','FD182','FD191','FD200','FD209','FD229','FD238'):
            item['poolPriceSplitControl']=split_file
    speed_file,speed_control=receipt('momentum-speed')
    speed_views=speed_control['views']
    require(speed_control['synthetic'] is True and speed_control['liveCertified'] is False
            and [(x['role'],x['width']) for x in speed_views]==[('edit',1440),('view',390),('edit',390)]
            and all(x['post']==(x['role']=='edit') and x['missingSpeed']==2
                    and x['countText']=='接口报告数量 2 只 · 返回 2 行'
                    and [(r[0],r[1]) for r in x['rows']]==[('600001',0.345),('600000',0)]
                    and x['rows']==speed_views[0]['rows'] for x in speed_views),'原生涨速分离和发布时钟验证不符')
    for item in result:
        if item['id'] in ('C03','POOL04','FD225','FD226','FD234','FD235','FD238','MD07','MD12'):
            item['momentumSpeedControl']=speed_file
    sector_file,sector_control=receipt('wash-sectors')
    require(sector_control['synthetic'] is True and sector_control['liveCertified'] is False
            and sector_control['changedMembership']=='not-ready'
            and [x['width'] for x in sector_control['views']]==[1440,390]
            and all(x['role']=='edit' and x['postAndPublishedGet'] is True and x['count'] is None
                    and x['label']=='缺归属 3、缺热度 1' for x in sector_control['views']),'洗盘板块证据变更或缺项回执不符')
    for item in result:
        if item['id'] in ('C03','POOL20','FN006','FD243','FD244','FD251','FD252','MD25','SYS13'):
            item['washSectorControl']=sector_file
    picker_file,picker=receipt('sector-picker')
    require(picker['synthetic'] is True and picker['liveCertified'] is False and picker['anonymousAndViewerLocked'] is True
            and [(x['entry'],x['width']) for x in picker['evidence']]==[('/',1440),('/m',390)]
            and all(x['ids']==['industry|BS_GROUP_0','industry|BS_GROUP_1'] and x['withdrawn'] is True
                    and x['displayed'].split()==[x['ids'][0],'/',x['ids'][1],'0','24','0.5770'] for x in picker['evidence']),
            '冻结目录双宽选择、权限或撤回异常')
    for item in result:
        if item['id'] in ('C26','FN083','RT082'):
            item['sectorPickerControl']=picker_file
    daily_file,daily_check=receipt('daily-reference')
    daily_files=daily_check['files']
    require(len(daily_files)==36 and len({x['code'] for x in daily_files})==31
            and sum(x['comparisons'] for x in daily_files)==3951 and all(x['noAdjacentReference']==1 for x in daily_files),
            '日线前收独立复算范围变化')
    amounts_file,amounts_check=receipt('cache-amounts')
    raw_file,raw_check=receipt('cache-raw-check')
    require(raw_check['rawRemovalRejected'] and raw_check['ledgerDenied'] and raw_check['rawRowsChecked']==120
            and [(x['width'],x['kind']) for x in raw_check['views']]==[(w,k) for w in (1440,390) for k in ('cache','disk')]
            and all(x['evidence']['lastClose']==9.84 and x['evidence']['firstObservations']==dict(sameDay=1,late=119,missing=0)
                    for x in raw_check['views']),'未复权原档核对异常')
    require([v['width'] for v in amounts_check['pages']]==[390,1440] and amounts_check['notifications']==0,'成交额验证范围变化')
    for page in amounts_check['pages']:
        outcomes=page['results']
        tx,ths=outcomes['cache-scan']['inputs']
        require(outcomes['cache-scan']==outcomes['disk-scan'] and tx['symbol']=='000586' and ths['symbol']=='600884'
                and tx['lastAmount']==dict(status='estimate',method='close-times-volume-estimate',yuan=None)
                and ths['lastVolumeShares']==22578198 and ths['lastAmount']==dict(status='reported',method='reported',yuan=221017650)
                and all(outcomes[k]['cleared'] and len(outcomes[k]['denied'])==2 for k in ['cache-ledger','disk-ledger']),
                '日线实报和估算混用或前复权误入账本')
    for item in result:
        if item['id'] in cache_business|{'C31','MD07','MD12'}:
            item['amountCacheProof']=[amounts_file,raw_file]
        if item['id'] in ('MD20','MD33'):
            item['dailyReferenceProof']=daily_file
    expire_file,expire_check=receipt('close-page-expiry')
    expire_views=expire_check['views']
    require(expire_check['browserClockOnly'] and expire_check['historicalOnly'] and expire_check['liveCertified'] is False
            and not expire_check['pushCalls'] and [(v['role'],v['width']) for v in expire_views]==[('edit',1440),('view',390)]
            and len(set(expire_views[0]['codes']))==13 and all(v['codes']==expire_views[0]['codes']
            and v['lateRejected'] and v['visibleExpired'] for v in expire_views),'收盘页面迟到或开盘后未撤回')
    for item in result:
        if item['id'] in ('C03','UI11','ACT05'):
            item['closeBoundaryProof']=expire_file
    entry_file,entry_check=receipt('archive-entry')
    entry_views=entry_check['views']
    require(not entry_check['pushCalls'] and entry_check['snapshot']
            and [(v['role'],v['width']) for v in entry_views]==[('edit',1440),('view',1440),('edit',390),('view',390)]
            and all(v['privateReads']==0 for v in entry_views[1::2])
            and all(v['originalReplay']==archive['card']['receipt']['runId'] and v['nativeEmpty']
                    and v['wrongSymbolRejected'] and v['versionMismatchIsolated'] and v['cleared']
                    and v['recordsSymbol']=='600276' and not v['cardWrites']
                    and v['preferenceRevision']==revision and v['reloadedDays']==days
                    for v,revision,days in zip(entry_views[::2],(1,2),(20,5))), '档案卡身份、权限或偏好恢复异常')
    for item in result:
        if item['id'] in ('C24','FN076','FN077','RT089'):
            item['archiveEntryProof']=entry_file
    order_file,order=receipt('close-order')
    pages_file,order_pages=receipt('close-order-pages')
    collect_file,collect=receipt('collect-scope')
    pairs=[(w,r) for w in (1440,390) for r in ('edit','view')]
    require(order['day']==order_pages['day']=='2026-12-21' and
            order['snapshot']==order_pages['snapshot']==collect['snapshot'] and order['reversed']!=order['snapshot']
            and order['orderAgrees'] and order['changedRejected'] and order['conflictIsolated'] and order['historicalOnly']
            and order['counts']['evaluated']==30 and order['chartable']==order['sources']['ths']==9
            and [v['code'] for v in order['recovered']]==['600276','600376','600410','600797','600884']
            and all(v['amount']>0 and v['amount']!=v['estimate'] and v['shares']>0 and re.fullmatch('[a-f0-9]{64}',v['hash'])
                    for v in order['recovered']), '多来源日线优先级或冲突隔离异常')
    require(all([(v['width'],v['role']) for v in group['views']]==pairs for group in (order_pages,collect))
            and not order_pages['notifications'] and not collect['pushCalls']
            and all(v['close']=={'600276':45.17,'600410':21,'600797':9.45} and v['cleared']==3
                    and v['late']=='600410' and v['selected']=='600797' for v in order_pages['views'])
            and all(v['privateReads']==0 for v in collect['views'][1::2])
            and all(v['symbol']=='600884' and v['provider']=='sina' and v['bars']==120 and v['day']==order['day']
                    and v['close']==9.84 and v['observationHash']==archive_scan['observationHash']
                    and v['wrongSymbolRejected'] and v['wrongProviderRejected'] and v['providerCleared']
                    and v['recovered'] and not v['writes'] for v in collect['views'][::2]), '双端切股或采集归属异常')
    for item in result:
        if item['id'] in ('C05','C06','ACT01','MD18','MD21','MD22','FD025'):
            item['closeOrderProof']=[order_file,pages_file]
        if item['id'] in ('C26','RT084'):
            item['collectScopeProof']=collect_file
    chain_file,detail_chain=receipt('scan-detail-chain')
    hold_file,board_hold=receipt('board-hold')
    views=detail_chain['views']
    sample=detail_chain['sample']
    identity=views[0]['identity']
    require(detail_chain['historicalOnly'] and not detail_chain['notifications']
            and detail_chain['snapshot']==order['reversed']==board_hold['snapshot']
            and detail_chain['counts']==order['counts'] and detail_chain['market']['observed']==order['counts']['observed']
            and sample['code']=='600797' and sample['price']==9.45 and sample['tradeDate']==detail_chain['day']==board_hold['day']
            and sample['quoteAt']<=sample['receivedAt']<=detail_chain['market']['knownAt']
            and identity['historySource']=='ths' and identity['barCount']==141 and identity['historyThrough']==sample['tradeDate']
            and [h['id'] for h in identity['hit']]==['2'] and identity['unknown']==[5]
            and re.fullmatch('[a-f0-9]{64}',identity['quoteRecordId'])
            and [(v['role'],v['width'],v['pool'],v['ruleReads']) for v in views]==[
                ('edit',1440,'matches',1),('edit',1440,'scores',2),('view',390,'matches',0),('view',390,'scores',0)]
            and all(v['receipt']==dict(code=sample['code'],day=sample['tradeDate'],snapshotId=detail_chain['snapshot'],
                       quoteRecordId=identity['quoteRecordId'],reportedBarsVisible=True) and v['identity']==identity
                    and v['fourteen']==14 and v['known']==6 and v['rules']==(
                        {'insufficient_data':35,'not_matched':1} if v['role']=='edit' else None) for v in views),
            '市场、扫描、选股、详情及规则的同股证据不一致')
    require(not board_hold['notifications'] and [(v['role'],v['width'],v['pool']) for v in board_hold['views']]==[
                (role,width,key) for role,width in [('edit',1440),('view',390)] for key in ('pre','buzhang')]
            and all('未判定' in v['original'] and v['heldWithoutRetap'] and v['recovered'] for v in board_hold['views']),
            '板块池缺证切换异常')
    for item in result:
        if item['id'] in ('FLOW01','FLOW02','FLOW03','FLOW04','FLOW05','C06'):
            item['historicalChainProof']=chain_file
        if item['id'] in ('POOL17','POOL18','MD26'):
            item['boardHoldProof']=hold_file
            if item['id']!='MD26':
                item['basis']='上轮名单隔离、未判定与恢复已核。待真实同批候选及排除、风险依据，未以空档或负控签收。'
    iso_file,isolation=receipt('authority-isolation')
    require(isolation['viewerDenied']==['holdings?view=declared','paper','push-log?n=200','release/command']
            and set(isolation['unchangedBooks'])=={'pool','pre'} and isolation['localMutedDeclaration']==100
            and isolation['paperTrades']==isolation['pushCalls']==isolation['releaseQueue']==0
            and [(v['entry'],v['width'],v['privateRowsRemoved'],v['role'],v['writes']) for v in isolation['views']]
            ==[('/',1440,True,'view',0),('/m',390,True,'view',0)],'账户与发布隔离回读不符')
    for item in result:
        if item['id'] in ('C13','C35','SYS28'):
            item['authorityIsolationProof']=iso_file
        if item['id']=='C13':
            item['basis']='双端跨页身份切换清旧、撤权、退出与迟到回包隔离。FD052 另核临时标识脱敏，不验证真实号码归属。'
    window_file,logs78=receipt('accepted-window')
    window78=logs78['window']
    require(window78['outboundShown']==200 and window78['acceptedShown']==1 and window78['viewerDenied']
            and window78['pushCalls']==logs78['localPairing']['readCallsToPush']==logs78['private']['pushCalls']==0
            and logs78['localPairing']['unchangedAfterRecovery'] and not logs78['private']['originalReceiptVerified']
            and [(v['entry'],v['width'],v['accepted'],v['deviceConfirmed'],v['writes']) for v in window78['views']]
            ==[('/',1440,1,False,0),('/m',390,1,False,0)], '网关受理窗口证据有误')
    for item in result:
        if item['id'] in ('C11','SYS24','FD017','RT048','FN050','FD013','FD014','FD015','FD016'):
            item['receiptWindowProof']=window_file
        if item['id'] in ('C11','SYS24'):
            item['basis']='冻结页双宽已接服务端先核受理再分页。隔离样本区分拒绝、失败、超时与受理。无真实单条计划通知或设备实收凭据，未签。'
        if item['id']=='FD017':
            item['basis']='C11 原生计划详情已接入。双宽隔离样例读取历史结果，拒绝矛盾状态及失序报价。未计真实送达或实值。'
    bound_file,bound=receipt('bound-rules')
    require(bound['snapshot']==detail_chain['snapshot']==bound['switch']['snapshot']
            and all(detail_chain['sample'][k]==v for k,v in bound['original'].items())
            and bound['notifications']==bound['switch']['notifications']==0 and bound['historicalOnly']
            and {(v['width'],v['role']) for v in bound['switch']['views'] if v['cleared']==3 and v['selected']==bound['original']['code']}
            =={(w,r) for w in (390,1440) for r in ('edit','view')}
            and [(v['width'],v['rules'],v['criteria'],v['rejectedControl'],v['restored']) for v in bound['views']]
            ==[(1440,36,100,'price',True),(390,36,100,'receivedAt',True)]
            and all(v['receipt']==row['receipt']['quoteRecordId'] for v in bound['views'] for row in detail_chain['views']),
            '个股、日线、池与规则跨端凭据不符')
    for item in result:
        if item['id'] in ('MD11','C29','EV03'):
            item['boundQuoteProof']=bound_file
    split_file,split80=receipt('split-review')
    viewer_file,viewer80=receipt('research-viewer')
    require(split80['expected']=={'inSample':2320,'outOfSample':1200,'unassigned':80}
            and split80['maturedTrades']==0 and split80['costs'] is None and not split80['pushCalls']
            and [v['width'] for v in split80['views']]==[1440,390]
            and all(v['uniqueEvaluations']==3600 and v['split']['lastTrainingExit']<v['split']['splitDate']==v['split']['firstValidationSignal']
                    and all(v['split']['groups'][k]['unknown']==count for k,count in split80['expected'].items())
                    for v in split80['views']),'样本分界核对不符')
    require(viewer80['editorModelDisabled'] and viewer80['editorMonitors']==2 and viewer80['pushCalls']==0
            and {(v['entry'],v['card']) for v in viewer80['views']
                 if v['permissionLabel'] and v['privateReads']==v['editorActions']==v['writes']==0}
            =={(e,k) for e in ('/','/m') for k in ('C21','C30')},'研究任务两身份入口核对不符')
    for item in result:
        if item['id'] in ('C21','C30'):
            item['researchViewerProof']=viewer_file
        if item['id'] in ('STR11','C30'):
            item['splitReviewProof']=split_file
        if item['id']=='STR11':
            item['basis']='原策略回放双端独立核对 10 股 90 日四体系共 3600 条，80 条跨界剔除。全部未判定，缺成熟命中、实际成本与亏损案例复算，未签。'
    frozen_file,freeze81=receipt('frozen-conflicts')
    quote81,worker81,retry81=[freeze81[k] for k in ('quotes','workers','retry')]
    require(quote81['historicalOnly'] and not quote81['pushCalls'] and len(quote81['views'])==4
            and {(v['role'],v['code']) for v in quote81['views']}=={(r,c) for r in ('edit','view') for c in ('000586','600036')}
            and all((v['isolated'] and v['displayed']=='—' and
                     [(t['deltaMs'],t['dated'],t['quarantined']) for t in v['timingControls']]==
                     [(-1000,True,True),(0,True,True),(1000,False,True),(1000,True,False)])
                    if v['code']=='000586' else not v['isolated'] and v['displayed']=='42.52' for v in quote81['views']),
            '个股同刻隔离或恢复回执不符')
    require(worker81['snapshot']==retry81['snapshot']==detail_chain['snapshot'] and worker81['counts']==detail_chain['counts']
            and worker81['scanStarts']==worker81['readStarts']==1 and worker81['refreshCalls']==worker81['subscribers']==32
            and worker81['aborted']==worker81['completed']==16 and worker81['reviewed']==26
            and all(worker81[k] for k in ('reopenedWithNewIdentity','allCancelledUnpublished','changedSessionRejected','forcedTimeoutIsolated','shutdownReleased'))
            and worker81['stats']['active']==retry81['active']==0 and retry81['unchangedCounts']
            and retry81['admissions']==2 and retry81['additionalRefreshes']==100 and retry81['warnings']==['CLOSE_TIMEOUT']
            and retry81['retryDelayMs']>=990,'收盘共享、失效及重试复验不符')
    for item in result:
        if item['id'] in ('MD12','MD07','SYS09'):
            item['frozenConflictProof']=frozen_file
    dispute_file,dispute=receipt('index-disputes')
    views=dispute['views']
    require(dispute['live'] is False and dispute['pushCalls']==0 and len(views)==6 and
            {(v['role'],v['case']) for v in views}=={(r,c) for r in ('edit','view') for c in ('original','wrongCode','wrongLabel')},
            '指数身份回放缺项')
    for v in views:
        skip=int(v['case']!='original')
        base=next(b for b in views if b['role']==v['role'] and b['case']=='original')
        require(v['codes']==['1.000001','0.399001','0.399006','1.000688'][skip:]
                and v['rejected']==({'sh':'code-mismatch'} if skip else {})
                and all(len(v[k])==4-skip and v[k]==base[k][skip:] for k in ('home','card'))
                and all('仅作历史参考' in text for text in v['card']),'四指数单项隔离不符')
    next(x for x in result if x['id']=='MD31')['disputeProof']=dispute_file
    cap_file,cap=receipt('cap-boundaries')
    history_cap=cap['history']
    stats_cap=history_cap['coverage']
    require(history_cap['hash']==lookup['inputHash'] and history_cap['stocks']==5574 and
            history_cap['eligibleBeforeCap']==574 and history_cap['excluded']==stats_cap['belowCap']==75 and
            stats_cap['unjudged']==stats_cap['sectorGaps']['membership']==499 and history_cap['count'] is None and
            [(x['code'],x['floatCap']) for x in history_cap['boundary']]==[('300096',3999000000)],'历史市值边界不符')
    for key,widths in [('washControl',[1440,390]),('momentumControl',[1440,390,390])]:
        control=cap[key]
        require(control['synthetic'] is True and control['liveCertified'] is False and
                [v['width'] for v in control['views']]==widths and
                all(v['belowCap']==v['missingCap']==1 and
                    (v['postAndPublishedGet'] and v['atFloorAccepted'] and v['count'] is None if key=='washControl'
                     else v['missingCapShown'] and v['missingSpeed']==2 and len(v['rows'])==2)
                    for v in control['views']),'市值控制组不符')
    for item in result:
        if item['id'] in ('C03','POOL04','POOL20','FD225','FD226','FD234','FD235','FD238','FD243','FD244','FD251','FD252'):
            item['capitalBoundaryProof']=cap_file
    _,shared_page=receipt('shared-history')
    repair_page_file,repair_page=receipt('page-repair')
    require(repair_page['inputHash']==lookup['inputHash'] and repair_page['source']=='tencent'
            and repair_page['live'] is False and repair_page['state']=='historical-snapshot'
            and repair_page['pages']==56 and repair_page['requests']==59 and repair_page['repeated']==[7,24,44]
            and repair_page['affected']==[[7,'returned',99],[24,'empty',0],[44,'no-winner',0],
                                         [7,'returned',1],[24,'returned',100],[44,'returned',100]]
            and repair_page['publications']==1 and repair_page['recovered']==5574
            and repair_page['snapshot']==shared_page['snapshot'] and repair_page['counts']==shared_page['counts'],
            '补页去重、重启回读与原双端扫描不一致')
    next(x for x in result if x['id']=='MD14')['pageRepairProof']=repair_page_file
    pressure_file,load85=receipt('scan-pressure')
    views=load85['views']
    require(load85['inputHash']==lookup['inputHash'] and load85['live'] is False and load85['controlledPressure']
            and load85['rows']==load85['stale']==5574 and load85['batches']==56 and load85['overlapping']>0
            and load85['assessed']==load85['errors']==load85['activeAfter']==load85['waitingAfter']==0
            and load85['admissions']>=2 and load85['extraResearchRejected']
            and load85['http']['canTrade'] is load85['http']['writesAccount'] is False
            and [(r['role'],r['width']) for r in views]==[('edit',1440),('view',390)]
            and all(r['receiptReplay'] and r['batches']==56 and r['version']==views[0]['version']
                    and r['snapshotAt']<=r['publishedAt'] for r in views),'扫描压力、过期隔离或双端分批回执不一致')
    for item in result:
        if item['id'] in ('SYS08','SYS12','FD137'):item['pressureProof']=pressure_file
    marks_file,marks86=receipt('chart-marks')
    retry_file,retry86=receipt('chart-retry')
    screens=marks86['views']
    require(marks86['snapshot']==retry86['snapshot'] and marks86['live'] is False and marks86['notifications']==0
            and [(v['width'],v['role']) for v in screens]==[(1440,'edit'),(390,'view')]
            and screens[0]['cases']==screens[1]['cases']
            and [(r['code'],r['bars'],len(r['checked'])) for r in screens[0]['cases']]==
                [('600276',60,7),('600410',60,47),('600797',60,28)]
            and len(retry86['results'])==2 and all(r['wrongChartRejected'] and r['stayedAway'] and
                r['lateSearchIgnored'] and r['retry']=='600797' for r in retry86['results']),'冻结图表逐日标记或切换恢复不一致')
    for item in result:
        if item['id'] in ('ACT13','EV06'):item['chartProof']=[marks_file,retry_file]
    volume_file,volume87=receipt('volume-readout')
    volume_views=volume87['views']
    require(volume87['inputHash']==lookup['inputHash'] and volume87['live'] is False
            and volume87['snapshot']==marks86['snapshot'] and volume87['day']==marks86['day']
            and [(v['width'],v['role']) for v in volume_views]==[(1440,'edit'),(390,'view')]
            and volume_views[0]['cases']==volume_views[1]['cases']
            and [v['sourceHash'] for v in volume_views[0]['cases']]==[r['sha256'] for r in screens[0]['cases']]
            and all(r['quoteAt']<r['historyAt'] and len(r['baseline'])==5 and
                    '盘后复算量比' in r['screen'] and '换手率倍数' in r['screen'] and '盘中量比' not in r['screen']
                    for r in volume_views[0]['cases']),'五日成交量或换手基准与冻结图表不一致')
    for item in result:
        if item['id'] in ('MD21','MD24','EV06'):item['volumeReadoutProof']=volume_file
    pages_file,pages88=receipt('daily-cursor')
    negative_file,negative88=receipt('daily-rejections')
    page_views=pages88['views']
    require(pages88['notifications']==negative88['notifications']==0 and negative88['negativeControlsOnly']
            and [(v['role'],v['width'],v['code'],v['points']) for v in page_views]==
                [(role,width,code,n) for role,width in [('edit',1440),('view',390)] for code,n in [('688008',250),('600276',140)]]
            and all(a['checked']==b['checked'] and a['sha256']==b['sha256'] for a,b in zip(page_views[:2],page_views[2:]))
            and all('已到当前档案起点' in v['last'] for v in page_views)
            and all(v['pages']==[240,10] and v['cursor']=='20251224' and v['cursor'] in v['first'] and
                    v['faults']==['offline','badCursor','missingFlag','version'] for v in page_views[::2])
            and [(v['role'],v['volume'],v['amount']) for v in negative88['checks']]==
                [(role,label,'未知') for role in ('edit','view') for label in ('未知','单位或数量冲突')],
            '日线分页、分源逐根核验或故障对照不完整')
    for item in result:
        if item['id'] in ('C06','FD024','FD025','FD027','FD028','FD032','MD21'):
            item['dailyPageProof']=[pages_file,negative_file]
        if item['id']=='FD025':item['basis']='已核带身份原始同花顺 140 根实报额、腾讯估算分列。仍缺有证券标识的真实零成交额，故障对照不替代。'
    capacity_file,watch89=receipt('watch-capacity')
    require(watch89['inputHash']==lookup['inputHash'] and watch89['notifications']==0
            and watch89['capacityRejected'] and watch89['invalidConditionUnchanged']
            and watch89['readbackMismatchCleared'] and watch89['manualRecovery']==[19,20]
            and len({v['code'] for v in watch89['full']})==watch89['limit']==20
            and watch89['removedConditionOnly']=={'code':'600276','name':'恒瑞医药'}
            and watch89['saved'][0]['condition']['approachDistance']==0
            and watch89['checks'][-2:]==[['/','editor',20],['/m','editor',20]], '自选配置或容量核验缺失')
    for item in result:
        if item['id'] in ('C07','C38','RT016',*(f'FD{i}' for i in range(159,167))):
            item['watchCapacityProof']=capacity_file
    recovery_file,watch90=receipt('watch-recovery')
    require(watch90['sourceHash']==hashlib.sha256((DOCS/capacity_file).read_bytes()).hexdigest()
            and watch90['notifications']==0 and len({r['bytesHash'] for r in watch90['checks']})==3
            and [(r['phase'],r['items']) for r in watch90['checks']]==[
                ('cold-start-after-link',20),('reread-after-rename',19),('new-page-write',18)],
            '自选写入中断恢复证据不完整')
    for item in result:
        if item['id']=='SYS22':
            item['watchRecoveryProof']=recovery_file
            item['basis']='自选暂存、备份、替换、目录同步四阶段进程中断及实际页面恢复已核。仍缺物理断电及其他存储路径的完整恢复实证。'
    withdrawal_file,withdrawal=receipt('pool-withdrawal')
    require(withdrawal['day']==observed_picks['day'] and withdrawal['sample']==['002045','002724']
            and withdrawal['serverFocused']==[2,1] and withdrawal['notifications']==0
            and [(v['role'],v['width'],v['pool'],v['counts']) for v in withdrawal['checks']]==
                [(role,width,pool,[2,1,2]) for role,width in [('edit',1440),('view',390)] for pool in (1,10)],
            '两池撤回及恢复对照不完整')
    for item in result:
        if item['id'] in ('POOL01','POOL10'):
            item['withdrawalProof']=withdrawal_file
            item['basis']='真实收盘行受控入池、单股撤回与恢复双端核对。仍需自然盘中同批入池、排除与风险原证据。'
    inspection_file,inspection=receipt('frozen-inspection')
    detail_file,detail=receipt('detail-inspection')
    require(inspection['empty'] and inspection['viewerDenied'] and inspection['configUnchanged']
            and inspection['privateChannel']==detail['privateChannel']=='unconfigured'
            and not inspection['notifications'] and not detail['delivered'] and detail['posts']==2
            and [(v['entry'],v['width'],v['interceptedMissing']) for v in inspection['checks']]==
                [('/',1440,'fired'),('/m',390,'time')]
            and all(v['serverWrites']==1 and v['canceledWrites']==0 for v in inspection['checks'])
            and [(v['width'],v['missingRejected']) for v in detail['rows']]==[(390,'fired'),(1440,'time')]
            and all(v['cards']==['C09','C08','C07'] and v['priorCleared'] and type(v['fired']) is int
                    and v['fired']==0 and re.fullmatch(r'([01]?[0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]',v['time'])
                    for v in inspection['checks']+detail['rows'])
            and all(v['time'] in v['display'] and '触发 0 项' in v['display'] for v in detail['rows']),
            '巡检回执及跨卡展示证据不完整')
    for item in result:
        if item['id'] in ('C07','C08','C09','FN032','FD114','FD115','UI12'):
            item['manualInspectionProof']=[inspection_file,detail_file]
    terms_file,terms=receipt('declaration-terms')
    require(terms['inputHash']==lookup['inputHash'] and terms['declaredCode']=='600276'
            and terms['declaredCost']==45.17 and terms['pagePosts']==['cfg','cfg'] and terms['viewerDenied']
            and terms['brokerVerified'] is False and terms['canTrade'] is False and terms['notifications']==0
            and [(v['width'],v['populated'],v['missingAuthority']) for v in terms['checks']]==
                [(1440,False,'brokerVerified'),(390,True,'canTrade')]
            and terms['checks'][0]['values']==dict(capital=9876.54,maxPosPct=67.5,stopPct=-7.5,reducePct=-3.5,takePct=16.5)
            and terms['checks'][1]['values']==dict.fromkeys(terms['checks'][0]['values'],0)
            and len({v['revision'] for v in terms['checks']})==2
            and all(v['cards']==['C07','C08','C09'] and v['missingCleared'] and '未经券商核验 · 不可交易' in v['display']
                    and all(str(n)+(' 元' if field=='capital' else '%') in v['display'] for field,n in v['values'].items())
                    for v in terms['checks']), '申报资金、权限及风险参数展示不符')
    for item in result:
        if item['id'] in ('C07','C08','C09','UI12','FD103',*(f'FD{n}' for n in range(107,113))):
            item['declarationTermsProof']=terms_file
    mute_file,mute94=receipt('holding-mute')
    require(mute94['inputHash']==lookup['inputHash'] and mute94['code']=='600276' and mute94['cost']==45.17
            and not mute94['notifications'] and mute94['rejected']==['string','missing']
            and [(v['entry'],v['width'],v['muted']) for v in mute94['checks']]==
                [(entry,width,muted) for entry,width in [('/',1440),('/m',390)] for muted in [True,False]]
            and all(type(v['muted']) is bool and v['staleRejected'] and v['cards']==['C07','C08','C09']
                    for v in mute94['checks']) and len({v['revision'] for v in mute94['checks']})==2,
            '静音布尔回执或版本拒绝未核对')
    for item in result:
        if item['id'] in ('C07','C08','C09','FD113','UI12'):
            item['holdingMuteProof']=mute_file
    marks_file,marks95=receipt('holding-valuation')
    expiry_file,expiry177=receipt('declaration-expiry')
    require([v['exposure'] for v in expiry177['views']]==['0%']+['估值不完整，仓位未知']*3
            and dict(expiry177,views=[{k:x for k,x in v.items() if k!='exposure'}
                                       for v in expiry177['views']])==marks95,
            '原持仓估值与风控总仓位展示不一致')
    pending_file,pending95=receipt('holding-pending')
    for report,expected in [
        (marks95,[(1440,'empty',0,0,0),(1440,'valued',4517,-43,None),
                  (390,'valued',4517,0,None),(390,'incomplete',None,None,None)]),
        (pending95,[(1440,'pending',None,None,None),(1440,'valued',4517,0,None)])]:
        require(report['inputHash']==lookup['inputHash'] and report['notifications']==0
                and report['quoteAt']==1797840544000 and report['omittedForControl']=='600884'
                and [(v['width'],v['status'],v['market'],v['profit'],v['positionPct']) for v in report['views']]==expected,
                '申报估值与原始报价或缺价对照不符')
    require(all(v['revision']==marks95['views'][2]['revision'] for v in pending95['views']),'冷启动估值申报版本不符')
    for item in result:
        if item['id'] in ('C07','C08','C09','FD101','FD102','FD104','FD105','FD106'):
            item['valuationProof']=[marks_file,pending_file]
        if item['id']=='FD104':
            item['expiryProof']=expiry_file
            item['basis']='C07、C08、C09 及风控总仓位共享最早报价期限，双宽空仓真零及历史缺价未知已核；15 秒到期对照不代替盘中非零实测。'
    policy_file,policy96=receipt('push-policy')
    start_file,start96=receipt('policy-start')
    checks96=policy96['checks']
    require(policy96['notifications']==0 and policy96['isolated'] and not policy96['errors']
            and start96['viewerConfigDenied'] and start96['conflict']==409 and start96['conflictingCapPreserved']
            and not start96['pushCalls'] and start96['unchangedQuietAndCooldown']
            and [v['phase'] for v in checks96]==['read','save','omit-cfgSet','omit-revision','omit-investmentAssistant',
               'read','save','omit-cfgRange','omit-writable','omit-investmentAssistant']
            and checks96[4]['readControl']=='missingRange' and checks96[9]['readControl']=='readonly'
            and all(v['cards']==['C07','C25'] and v['width']==(1440 if i<5 else 390)
                    and v['revision']==i and v['writable'] is True and v['settings']==5 and v['ranges']==10
                    and v['digestSilent']==(i>=5) and v['daily']==v['serverDaily']==[15,0,7,0,7,0,7,0,7,0][i]
                    for i,v in enumerate(checks96)), '双卡设置权限、联动额度或版本回读不符')
    for item in result:
        if item['id'] in ('C07','C25','UI12','RT009') or 'FD259'<=item['id']<='FD268':
            item['policyProof']=[policy_file,start_file]
    channel_file,channel97=receipt('channel-entry')
    require(channel97['viewerDenied']==403 and channel97['notifications']==0 and channel97['writes']==[]
            and not channel97['errors'] and channel97['checks']==[
                dict(width=w,revision=0,private=False,public=False,http503Cleared=True,cancel=True,reread=True)
                for w in [1440,390]],'C25 双端入口或权限、失败恢复证据不符')
    for item in result:
        if item['id'] in ('C25','UI12'):
            item['channelEntryProof']=channel_file
            item['basis']='冻结双端进入原双通道设置并重读版本，取消、503 清旧及观看 403 已验。写入回执仅隔离传输对照，待获授权的真实通道验证。'
    cohort_file,cohort98=receipt('review-cohort')
    empty_file,empty98=receipt('review-empty')
    require(cohort98['synthetic'] is True and cohort98['viewerDenied'] and not cohort98['externalNotifications']
            and len(cohort98['views'])==4 and {(v['width'],v['conflict']) for v in cohort98['views']
                if v['dayChangedCleared'] and v['detailFits'] and v['freezeMatched'] and v['originalZeroPreserved']
                and v['missingPriceAndWindows']==v['conflict'] and v['mature']==int(not v['conflict'])
                and re.search(r'600000 · 冻结价 10 元 · 冻结记录 [a-f0-9]{64} · ',v['sharedEvidence'])
                and re.findall(r'T[+]([0-9]+) ',v['sharedEvidence'])==['1','3','5','10','20']
                and ('T+1 多个原始版本冲突' if v['conflict'] else 'T+1 平盘 0%') in v['sharedEvidence']}
                =={(w,c) for w in (390,1440) for c in (True,False)},'冻结入选两卡日期、平盘或冲突验证不符')
    require(not empty98['viewerAction'] and {v['width'] for v in empty98['runs']
            if v['C23']['status']==v['C37']['status']=='no-freeze' and v['C23']['day']==v['C37']['day']
            and not v['cancelledPosts'] and v['confirmedPosts']==1 and not v['newOutcomes']}=={390,1440},
            '缺少冻结入选时学习入口未复核')
    for item in result:
        if item['id'] in ('FD155','FD156','FD157','FD158','C23','C37'):
            item['reviewCohortProof']=[cohort_file,empty_file]
    integrity_file,integrity99=receipt('export-integrity')
    require(integrity99['commit']=='9f0907b495cd9f92468bf33b2d06f9a8d8bf2e41'
            and integrity99['packageSHA256']=='34b138c436dc99611b5c1b6be8fa5504da85ba80b572e20980b32e2eda4b05e0'
            and [integrity99[k] for k in ('cards','routes','reads','writes','indexed','cumulative','single')]==[40,68,297,118,498,270,224]
            and integrity99['rejected']==['wrongCommit','sameTotals','signoffFinding','duplicate','missing'],
            '受测版本、签收依据或验收包完整性未复核')
    for item in result:
        if item['id'] in ('REPORT03','REPORT04','REPORT13','REPORT14'):
            item['exportIntegrityProof']=integrity_file
        if item['id']=='REPORT14':
            item['basis']='逐提交重建并比对全部包内文件，已拒绝错版、等总数换项、改签收依据、重复与缺件。待最终候选全回归、CI 和产品证据统一归档。'
    rank_file,rank100=receipt('turnover-roster')
    rc=rank100['counts']
    require(rank100['historicalOnly'] and not rank100['pushCalls'] and rank100['day']=='2026-12-21'
            and [rc[k] for k in ('roster','observed','marketTurnoverInputs','evaluated','matched','scored')]==[5582,5574,9,83,40,79]
            and [(v['role'],v['width']) for v in rank100['views']]==[('edit',1440),('view',390)]
            and len({v['rowsHash'] for v in rank100['views']})==1 and all(
                v['rankRanges']=={code:[i,i+5573] for code,i in [('600797',1),('600410',2),('600376',3),
                    ('600276',5),('601318',6),('600519',8),('600000',9)]} for v in rank100['views']),
            '两日换手名册排名或双端证据不符')
    for item in result:
        if item['id'] in ('C03','C20','STR01','EV04','MD13','FD176','POOL10'):
            item['turnoverRosterProof']=rank_file
    precedence_file,precedence101=receipt('history-precedence')
    browser101=precedence101['browser']
    for name,view in [('original',rank100),('reversed',browser101)]:
        run=precedence101[name]
        inv=run['inventory']
        require(inv['bySource']==run['sources']=={'tx':74,'ths':9}
                and run['snapshotId']==view['snapshot'] and inv['day']==view['day']=='2026-12-21'
                and run['priorDay']=='2026-12-18' and inv['inspect'] and inv['requested']==3031
                and inv['retained']==run['evaluated']==83 and inv['remaining']==run['missingHistory']==2948
                and run['invalidHistory']==inv['quarantined']==inv['received']==0 and run['shadowQuarantined'],
                '日线清点和收盘扫描选源不一致')
    require(browser101['counts']==rc and browser101['historicalOnly'] and not browser101['pushCalls']
            and len({v['rowsHash'] for v in browser101['views']})==1
            and [{k:x for k,x in v.items() if k!='rowsHash'} for v in browser101['views']]==
                    [{k:x for k,x in v.items() if k!='rowsHash'} for v in rank100['views']],
            '切换日线目录顺序后两端扫描业务摘要不一致')
    for item in result:
        if item['id'] in ('C03','C20','STR01','MD13','MD18','SYS13'):
            item['historyPrecedenceProof']=precedence_file
    theme_item=next(item for item in result if item['id']=='C36')
    theme_item.update(frozenThemeProof='fayo-1149-frozen-theme.json',basis='冻结页 1440 鼠标及 390 触控，编辑和观看身份均从菜单进入 C36，浅色、跟随系统、深色逐个切换及重载，验证激活按钮、系统配色变化与无横向溢出。独立浏览器配置默认深色，未写入服务端偏好。')
    periods_file,periods103=receipt('frozen-periods')
    a,b=periods103['results']
    require(periods103['snapshot']==rank100['snapshot'] and periods103['day']==rank100['day']
            and [(r['role'],r['width']) for r in (a,b)]==[('edit',1440),('view',375)]
            and a['checks']==b['checks'] and [(x['mode'],x['count']) for x in a['checks']]==[('month',8),('year',1),('day',60)]
            and all(r['stack']==['view-home','view-stock'] and r['returned']==r['stack'][0] and r['symbol']=='600276'
                    and r['clearedOnFailure'] and r['retryVisible'] and r['retried'] and r['retryCount']==1 for r in (a,b)),
            '冻结图表双端跳转、切换或恢复证据不一致')
    for item in result:
        if item['id'] in ('ACT06','ACT10','ACT16'):
            item.update(frozenPeriodsProof=periods_file,basis='双端首页跳转 600276，点选日月年 K 核实周期、样本范围及复权，月线中断清空后一次恢复。375 为触摸浏览器。')
    minute_file,minute104=receipt('frozen-minutes')
    desktop104,touch104=minute104['results']
    require(minute104['snapshot']==periods103['snapshot'] and minute104['day']==periods103['day']
            and minute104['code']=='600276' and minute104['rawReads']==1
            and minute104['rawHash']=='d56984bd580c17039b00261b249b11adeb67f391643cb255bab31a1abc4eda1b'
            and [(r['role'],r['width']) for r in minute104['results']]==[('edit',1440),('view',375)]
            and desktop104['periods']==touch104['periods']
            and all(r['week']==31 and r['wrongDayRejected'] and r['dailyRestored'] for r in minute104['results'])
            and all(desktop104['periods'][str(step)]['bars']==240//step and
                    '未复权 · V6/sina' in desktop104['periods'][str(step)]['last'] for step in (5,15,30,60)),
            '冻结七档图表共享、口径或日期隔离证据不符')
    for item in result:
        if item['id'] in ('C06','MD11','MD14','ACT10'):
            item['minuteReplayProof']=minute_file
    restart_file,restart105=receipt('minute-restart')
    files105=restart105['unchangedFiles']
    require(restart105['first']==minute104 and restart105['offlineRestart']=={**minute104,'rawReads':0}
            and set(files105)=={'stock-600276-5m.json.gz','links-600276.json.gz'}
            and all(f['bytes']>0 and len(f['sha256'])==64 and f['mtime']>0 for f in files105.values()),
            '分钟原档重启后重复取数或双端结果变化')
    for item in result:
        if item['id'] in ('C06','MD11','MD14','SYS34'):
            item['minuteRestartProof']=restart_file
    roll_file,roll106=receipt('turnover-rollover')
    require(roll106['day']==capital_case['day'] and roll106['roster']==capital_case['roster']
            and roll106['batchSha256']==audit['batchSha256'] and not roll106['pushCalls']
            and [(r['role'],r['width']) for r in roll106['views']]==[('edit',1440),('view',390)]
            and all(v['clockDay']=='2026-12-22' and v['archiveOnly'] and v['archiveDay']==roll106['day']
                    and v['batchAt']==north['availableAt'] and v['nextOpenAt']==1797902100000
                    and v['marketOverviewMatched'] and v['pageHashes']==18 for v in roll106['views']),
            '盘前历史换手率跨日复核缺失')
    for item in result:
        if item['id'] in ('C02','MD23'):
            item['turnoverRolloverProof']=roll_file
            if item['id']=='MD23':
                item['basis']='北交所 360 只独立复算，350 相符、10 差异保留。盘前双端与市场总览一致。沪市名册无流通股本，盘中分母变化待核。'
    return_file,nav107=receipt('frozen-return')
    require(nav107['snapshot']==rank100['snapshot'] and nav107['day']==rank100['day'] and not nav107['pushCalls']
            and [(r['role'],r['width'],r['entry']) for r in nav107['views']]==[('edit',1440,'/'),('view',390,'/m')],
            '扫描导航原批次或双端入口不一致')
    for r in nav107['views']:
        saved=r['saved']
        require(r['beforeCount']==40 and r['afterCount']==len(set(saved['visible']))==len(saved['visible'])==24
                and saved['filter']=='2' and saved['expanded']==[r['code']] and r['code']==r['forward']=='600797'
                and r['code'] in saved['visible'] and r['expandedHeight']>r['collapsedHeight']>0
                and r['contentVisible'] and r['collapseHidesContent'] and r['switchedPoolRejected']
                and saved==r['back']==r['returned'] and saved['scroll']>0,'筛选、展开或返回恢复不完整')
    for item in result:
        if item['id'] in ('ACT02','ACT04','ACT07'):
            item.update(frozenReturnProof=return_file,basis='双端同批扫描 40 筛至 24，600797 展开收起、前进返回、滚动恢复和换池隔离通过。')
    receiver111,rd=receipt('receiver-fields')
    require(rd['notifications']==0 and rd['recovered'] and rd['unavailable']['fields']==dict(status='unavailable',
            revision=None,preferences=None,focus=None) and '不可用' in rd['unavailable']['screen']
            and '待核对' in rd['unavailable']['codes'] and len(rd['views'])==2,'接收配置异常未撤下旧值')
    for screen,role,width,rev,level,focus in zip(rd['views'],['view','edit'],[390,1440],[0,2],[3,2],[[],['002077']]):
        require(screen['role']==role and screen['width']==width,'雷达身份或设备不符')
        for step,key in enumerate(['initial','confirmed']):
            v=screen[key]
            require(v['fields']==dict(status='available',revision=rev+step,preferences=dict(popup=False,
                    sound=False,desktop=False,minimumPriority=level-step),focus=focus)
                    and '设置可用 · 版本 '+str(rev+step) in v['screen'] and '最低优先级 '+str(level-step) in v['screen']
                    and v['codes']=='本身份雷达关注代码 · '+('、'.join(focus) or '暂无'),'雷达接收回读不符')
    require(rd['peer']==dict(rd['views'][0]['confirmed']['fields'],revision=3),'观看设置被编辑覆盖')
    live111,run111=receipt('intraday-108')
    require(run111['end']-run111['start']>=1350000 and len({x['rosterSha256'] for x in run111['observations']})==1
            and [x['listings']['covered'] for x in run111['observations']]==[5582,2400,2400]
            and any((r[-1] or 0)>10000 for r in run111['tencentWindows']),'连续竞价缺口或超时记录缺失')
    plan111,order111=receipt('market-priority')
    file112,replay112=receipt('market-publication')
    published112=replay112['response']
    breadth112=published112['analysis']['breadth']
    require(replay112['rawSha256']==order111['rawSha256'] and replay112['viewerReadOnly'] is True
            and [s['width'] for s in replay112['screens']]==[1440,390]
            and published112['marketReceipt']=={k:order111['receipt'][k] for k in ('snapshotVersion','rosterSha256','publishedAt')}
            and published112['asOf']==order111['receipt']['publishedAt']
            and breadth112['qualifiedObserved']==breadth112['observed']==2316
            and breadth112['universeSize']==5582 and published112['matched']==2400 and published112['missing']==3182
            and not breadth112['decisionUsable'] and not published112['analysis']['usable']
            and all(published112[k] is False for k in ('canTrade','canNotify','canTrain','verifiedLive')),
            'FN111 盘中回放绑定或权限证据有误')
    next(item for item in result if item['id']=='FN111')['marketPublicationProof']=file112
    require(order111['receipt']['rosterSha256']==order111['observedNext']['receipt']['rosterSha256']
            and order111['observedNext']['overlap']==order111['original']['repeatedFirst']==1800
            and order111['adjusted']==dict(missedFirst=2400,repeatedFirst=0,blocks=10),'同名册补缺对照不符')
    for item in result:
        if item['id'] in {'RT042','UI09',*(f'FD{i}' for i in range(124,132))}:item['receiverFieldsProof']=receiver111
        if item['id'] in ('MD13','MD15','MD16','MD36','FD137','FD209','SYS08','SYS12'):
            item['openingRunProof']=live111
        if item['id']=='MD36':
            item['basis']='连续竞价有同股同源推进样本，也有超过十秒实收间距，待验证轮转和漏轮。'
        if item['id']=='MD13':
            item.update(priorityProof=plan111,basis='同名册三轮实收 5582、2400、2400，后两轮重叠 1800。优先补缺仅离线验证，待新顺序自然盘中连续覆盖。')
    access113,versions113=receipt('version-access')
    require(versions113['sourceRequests']==0 and versions113['editorMenuMatched'] and not versions113['viewerLink']
            and [(r['width'],r['role'],r['card']) for r in versions113['results']]==[
                (w,role,card) for w in (1440,390) for role in ('edit','view') for card in ('C33','C34')], '版本与授权双端回执不全')
    for item in result:
        if item['id'] in ('C33','C34'):item['versionAccessProof']=access113
    age114_file,age114=receipt('published-age')
    capture114,=age114['observations']
    require(age114['liveEnd']-age114['liveStart']>=1080000 and not age114['continuousCoverageCertified']
            and capture114['rosterSha256']==order111['receipt']['rosterSha256']
            and capture114['base10m']['backupRecovered']==capture114['listings']['expected']==5582
            and capture114['baseInputs']['missingSpeed']==5582
            and capture114['batches'][0]['outcome']=='failed'
            and [s['width'] for s in age114['liveScreens']]==[1440,390]
            and [s['width'] for s in age114['offlineReplay']]==[1440,390]
            and all(s['version']==capture114['snapshotVersion'] for s in age114['liveScreens']+age114['offlineReplay'])
            and all('同时段有效 2312 · 收到时已超时 208 · 收到后至发布超时 3062' in s['coverage']
                    for s in age114['offlineReplay']), '基础行情与发布时点归因不一致')
    for item in result:
        k=item['id']
        if k in ('MD13','MD15','MD16'):
            item['publishedAgeProof']=age114_file
            if k=='MD13':item['basis']+=' 新轮18分钟仅见一次发布，5582 家均缺涨速，未验证连续达标。'
            if k=='MD15':item['basis']='东财首批失败，腾讯十批补回5582家，发布时15秒内2312家。待同名册连续核验及授权和独立性证据。'
            if k=='MD16':item['basis']='09:59:29 同名册5582家基础有效，接收已超时208，接收后超时3062，同时段有效2312。原始时点复算与双宽回放一致，待连续盘中重点及即时确认核验。'
    capital116_file,capital116=receipt('capital-readout')
    require([(v['width'],v['role'],v['requests']) for v in capital116['views']]==[
        (1440,'edit',1),(1440,'view',0),(390,'edit',1),(390,'view',0)] and
        capital116['negativeControl']=='canTrade=true rejected','资金研究权限或次数不符')
    for v in capital116['views']:
        if v['role']=='view':
            require(v['restricted'] and 'fields' not in v,'观看身份取得资金研究')
            continue
        r=v['contract']
        require(r['mode']==v['fields'][0]=='capital-policy-readout-v1' and r['researchOnly'] is True and
                r['canNotify'] is False and r['canTrade'] is False and v['fields'][2:5]==['仅研究','禁止','禁止']
                and [m['month'] for m in v['sources']]==['2025-03','2025-04']
                and all(m['availableAt']<=r['asOf'] for m in v['sources'])
                and '159915 · 2025-03 成交 5254497.96 万元 · 2025-04 成交 6684564.1 万元 · 环比 27.22%' in v['fields'],
                '资金研究来源、权限与页面不一致')
    for item in result:
        if item['id'] in ('C18','FD096','FD097','FD098','FD099','FD100','RT067'):item['capitalReadoutProof']=capital116_file
    entry118_file,entry118=receipt('template-entry')
    require([(v['width'],v['role']) for v in entry118['results']]==[
        (1440,'view'),(1440,'edit'),(390,'view'),(390,'edit')],'共享模板角色不全')
    for v in entry118['results']:
        cards=['C24','C40'] if v['width']==1440 else ['C40','C24']
        if v['role']=='view':
            require(v['hidden']==cards and 'template' not in v,'观看身份取得模板入口')
        else:
            require(v['cards']==cards and v['save']==v['read']==1 and v['delete']==2
                    and v['activeAfter']==0 and len(v['template'])==64 and v['raw'],'共享模板跨入口读写不一致')
    for item in result:
        if item['id'] in ('FD090','FD091','FD092','FD093','FD094','FD095','RT072'):item['templateEntryProof']=entry118_file
    storage_file,record=receipt('scan-storage')
    prior,last=record['versions']
    require(last['storage']['lastAttemptAt']-prior['storage']['lastAttemptAt']==600000 and
            last['sample']['rosterSha256']==prior['sample']['rosterSha256'] and
            last['sample']['batches'][-1]['outcome']=='admission-held' and
            record['focusOverruns']['tencent']['maxMs']==16038 and
            {'MD36','FD182'}<=set(record['unverified']),'实收超时与未派发证据缺失')
    for data,n in [(prior,5582),(last,3600)]:
        a,r=data['sample'],data['storage']
        require(a['snapshotVersion']==r['persistedVersion']==r['consumerVersion'] and
                a['listings']['covered']==n==r['acceptedRows']==a['baseInputs']['missingSpeed'] and
                a['listings']['missing']==5582-n and a['baseInputs']['complete']==0,'落盘消费版本与实收不符')
    observation=record['FD182']
    q,=observation['quotes']
    require(observation['version']==last['sample']['snapshotVersion'] and q['code']=='000678' and
            q['price']==19.81 and q['volumeShares']==80203300 and
            q['quoteAt']<=q['receivedAt']<=q['publishedAt']<=observation['at']<=q['quoteAt']+15000 and
            not record['fullPoolPageVerified'] and '超过15秒' in record['projectionReplay'][-1]['text'],
            '量化池独立报价与原始时效不符')
    for item in result:
        k=item['id']
        if k in ('MD13','MD15','MD16','MD36','FD182','SYS13'):
            item['scanStorageProof']=storage_file
            if k=='MD13':item['basis']='10:20、10:30 同名册派发相隔600秒，落盘消费一致。覆盖5582、3600，第二轮备源本地拒发。缺涨速，未验证连续完整初筛。'
            if k=='MD36':item['basis']='调度修改前相邻实收最长16038毫秒，旧脚本曾保留合格片段。本轮保留超时，改为慢轮结束后接续，待新版本自然盘及轮转验证。'
            if k=='FD182':item['basis']='量化池 GET 000678 真实同版报价与原始快照一致，浏览器投影回放15秒有效、15001毫秒隐藏。待自然盘整卡双宽联验。'
    entry121_file,entry121=receipt('state-entry')
    require(len(entry121['views'])==4 and entry121['notifications']==0,'状态页证据不足')
    for v,(width,role,rev) in zip(entry121['views'],[(1440,'edit',0),(390,'view',None),(390,'edit',1),(1440,'view',None)]):
        raw=v['raw']
        require(v['width']==width and raw['sessionRole']==role and raw['snapshotSchemaVersion']==1
                and raw['marketClock']['trading'] is True and raw['snapshotDay']==''
                and set(v['cards'])=={'C01','C02','C17','C38'},'状态原始响应不符')
        require(('configRevisionHint' not in raw if rev is None else raw['configRevisionHint']==rev)
                and all(('configRevisionHint' not in card if rev is None else card['configRevisionHint']==str(rev))
                        and card['marketClock.day']==raw['marketClock']['day'] and card['snapshotDay']=='未提供'
                        for card in v['cards'].values()),'状态页配置权限、版本或时点不符')
    for item in result:
        if item['id'] in ('FD132','FD133','FD134','FD135','FD136','FD151'):item['stateEntryProof']=entry121_file
    drawer_file,drawer=receipt('refresh-entry')
    require(len(drawer['views'])==4 and drawer['notifications']==0 and
            all(v['cards']==original['cards'] and v['raw']==original['raw'] and
                all(word in v['hint'] for word in ['页面读取','10 分钟','5 至 10 秒','15 秒'])
                for v,original in zip(drawer['views'],entry121['views'])),'读取间隔与后台时效混淆')
    rounds_file,rounds=receipt('pool-session')
    snapshots=rounds['versions']
    require(len(snapshots)==2 and not rounds['errors'] and rounds['pairedEmptyMeasured'] is False
            and len(rounds['rawTraceSHA256'])==64 and rounds['end']>rounds['start']
            and snapshots[0]['sample']['rosterSha256']==snapshots[1]['sample']['rosterSha256']
            and snapshots[1]['storage']['lastAttemptAt']-snapshots[0]['storage']['lastAttemptAt']==600005,
            '连续采集或名册证据缺失')
    for v,(expected,early,waiting,valid,recovered) in zip(snapshots,[
            ('failed',400,1312,3870,5582),('circuit-held',429,2610,2543,None)]):
        a=v['sample']
        quality=a['rosterQuality']
        require(v['storage']['consumerVersion']==v['storage']['persistedVersion']==a['snapshotVersion']
                and len(v['sha256'])==64 and a['listings']['covered']==a['base10m']['eligible']==5582
                and a['baseInputs']['missingSpeed']==5582 and a['baseInputs']['complete']==0
                and a['batches'][0]['outcome']==expected and a['base10m']['backupRecovered']==recovered
                and (quality['beforeReceipt'],quality['afterReceipt'],quality['usableTime'])==(early,waiting,valid),
                '分批报价、熔断或超时归因不符')
    require([v['width'] for v in rounds['coverage']]==[1440,390] and
            all(v['version']==snapshots[0]['sample']['snapshotVersion'] and '同时段有效 3870' in v['coverage']
                for v in rounds['coverage']),'盘中双端覆盖读数不一致')
    qpage,=rounds['poolScreens']['FD182']
    require(qpage['version']==snapshots[0]['sample']['snapshotVersion'] and qpage['width']==1440
            and len(qpage['quotes'])==len(qpage['cards'])==qpage['rows']==6 and
            all(q['quoteAt']<=q['receivedAt']<=q['publishedAt']<=qpage['at']<=q['quoteAt']+15000
                and q['canTrade'] is q['canNotify'] is q['verifiedLive'] is False
                and any(c['code']==q['code'] and c['current']==q['price'] and c['record']>0 for c in qpage['cards'])
                for q in qpage['quotes']),'量化池桌面整卡报价证据不符')
    for item in result:
        k=item['id']
        if k in ('C01','UI04'):item['refreshEntryProof']=drawer_file
        if k in ('C01','C03','C12','MD13','MD15','MD16','MD36','SYS13','FD182'):
            item['poolSessionProof']=rounds_file
            if k=='MD13':item['basis']='10:40、10:50 同名册两轮各5582股，十分钟基础报价有效，均缺涨速，初筛输入不完整。'
            if k=='MD15':item['basis']='10:40 主源失败、备源补回5582。10:50 主源熔断未派发，净救回未知。待独立性与授权核对。'
            if k=='MD16':item['basis']='10:40 双宽抽屉同批核验。两轮收到时已超时400/429，发布等待新增1312/2610。待连续重点与即时确认。'
            if k=='MD36':item['basis']='调度调整后腾讯同股实收最长11061毫秒，仍超10秒，缺双源同名单空轮及轮转证据，不以相邻有效报价推断连续覆盖。'
            if k=='FD182':item['basis']='10:40 桌面量化池六股 GET、整卡与快照同版核对。已验15秒边界，390整卡未取得有效报价证据。'
    require(rounds['overruns']['tencent']['maxMs']==11061>=rounds['peak']['timing']['receivedGapMs']['max']>10000,
            '重点股超时记录被覆盖')
    for item in result:
        if item['id'] in ('SYS08','SYS12','MD36','FD182','FD200','FD229'):
            item['liveContentionProof']=contention_file
        if item['id']=='MD36':
            item['basis']=f"两源同名单{live_pressure['empty']['batches']}批窗口中有{live_pressure['empty']['count']}轮均无有效报价，腾讯相邻最长{live_pressure['overruns']['tencent']['maxMs']}毫秒。未达标。"
        if item['id']=='FD182':item['basis']+=' 11:00 触控六行中缺三条当前报价，未用原记录价替代。'
    base_file,base125=receipt('frozen-base')
    clock_file,clock125=receipt('clock-fields')
    archive125=live_pressure['nextVersion']
    require(base125['live'] is False and base125['archiveSHA256']==archive125['sha256']
            and base125['snapshotVersion']==archive125['sample']['snapshotVersion']
            and [(view['width'],view['role']) for view in base125['views']]==[(1440,'edit'),(390,'view')]
            and base125['views'][0]['rows']==base125['views'][1]['rows'],'基础价原始批次或双宽不一致')
    stamp=datetime.fromtimestamp(archive125['sample']['stockSnapshotAt']/1000,timezone.utc).astimezone(
        timezone(timedelta(hours=8))).isoformat(' ',timespec='milliseconds')[:23]
    for v in base125['views']:
        require(v['evaluated']==26 and len(v['rows'])==len({r['code'] for r in v['rows']})==10
                and all('仅供观察' in r['text'] and '10 分钟基础价 %.2f'%r['price'] in r['text']
                        and '独立观察' not in r['text'] and len(r['recordId'])==64 for r in v['rows'])
                and v['after']==['已过期','命中快照研究期限已到，请重新读取。',[]]
                and set(v['clocks'])=={'C01','C02','C17','C38'} and all(stamp in line for line in v['clocks'].values()),
                '基础报价、过期清除或面板时点不符')
    require(len(clock125['views'])==4 and all(v['raw']['observedAt'] is None and len(v['cards'])==4
            and all(c['dashboard.observedAt']=='未提供' for c in v['cards'].values())
            for v in clock125['views']),'缺失时点不能由页面时钟代填')
    for item in result:
        if item['id'] in ('C03','FD182','FD200','FD229','FD137'):item['frozenBaseProof']=base_file
        if item['id']=='FD137':
            item.update(clockProof=clock_file)
    decline_file,decline=receipt('decline-entry')
    dist_file,dist=receipt('receipt-distribution')
    require(decline['historicalOnly'] and not decline['notifications'] and len(decline['views'])==6 and
            dist['notifications']==0 and dist['viewerDenied'] and dist['changedDenied'] and dist['mixedDenied']
            and len(dist['paths'])==4 and dist['receipt']['observed']==5574 and dist['receipt']['dec']==776,
            '历史分布来源或身份隔离不符')
    for j,v in enumerate(decline['views']):
        day,total,n,down=[('2025-04-03',5141,5128,3054),('2025-04-07',5141,5126,5033),
                          ('2025-04-08',5142,5126,2045)][j%3]
        q=v['distribution']
        require(v['width']==(1440 if j<3 else 390) and v['day']==day and v['total']==total and
                v['observed']==n and v['down']==down and v['qualified']==0 and
                v['display']==decline['views'][j%3]['display'] and len(v['display'])==6 and
                q['downShare']==down/n and q['minimumDownShare']==down/total and
                q['maximumDownShare']==(down+total-n)/total and
                v['excluded']==([dict(code='603257',pctChange=386.8421,tradeDate=day)] if j%3==2 else []),
                '沪深涨跌分布分母或超界原值不符')
    for v in dist['paths']:
        require(v['qualified']==0 and v['observed']==5574 and v['missing']==8 and
                (v['display']==dist['paths'][0]['display'] if v['mode']=='archive' else v['display'] is None),
                '收盘分布泄漏至独立输入')
    for item in result:
        if item['id'] in ('11.a','FN111','C26'):
            item.update(distributionProof=[decline_file,dist_file])
        if item['id']=='11.a':
            item['basis']='沪深三日回溯分布已进 C26，4 月 7 日 5126 只中 5033 只下跌。仍缺同日全市场名册、恐慌抛售与策略集体退化证据。'
        if item['id']=='FN111':
            item['basis']+=' C26 进入市场环境双宽导入实测，历史样本独立于后台刷新，拒绝参与决策。'
    limit_file,limit_views=receipt('limit-flags')
    require(len(limit_views['views'])==6 and limit_views['notifications']==0 and all(
            v['limits']==dict(limitUp=None,limitDown=None,limitUpFlagObserved=0,limitDownFlagObserved=0)
            and {k:x for k,x in v.items() if k!='limits'}==old
            for v,old in zip(limit_views['views'],decline['views'])), '涨跌停缺标记或原分布变更')
    interrupted_file,interrupted=receipt('state-interrupted')
    points=interrupted['samples']
    require(interrupted['completed'] is False and len(points)==57 and 1680<points[-1]['elapsed']<1690
            and all(x['sequence']==i and x['role']==('view' if i%2 else 'edit')
                    and x['sha']==points[0]['sha'] for i,x in enumerate(points))
            and all(0<b['wall']-a['wall']<33 for a,b in zip(points,points[1:])), '中断采样证据变化')
    for item in result:
        if item['id'] in ('11.a','12.a','13.a','C26','FN111'):
            item['limitFlagProof']=limit_file
        if item['id']=='SYS30':
            item.update(interruptedProof=interrupted_file,reviewProof=state_file,earlierTrial=partial['SYS30'])
    books_file,books=receipt('authority-entry')
    guard_file,guard=receipt('authority-boundary')
    views=books['views']
    require(books['scope']=='isolated-paper' and books['privateRequests']==books['notifications']==0
            and books['unchanged'] and books['members']==86 and books['sourceDay']<books['day']
            and books['symbol']=='000573' and len(views)==4 and len(books['denied'])==7
            and all(pair==[200,403] for pair in books['denied'].values()),'双账隔离与原授权不符')
    for i,row in enumerate(views):
        require(row['width']==(1440 if i<2 else 390) and row['account']==('pool' if i%2==0 else 'pre')
                and row['cash']==(100000 if i%2==0 else 500000) and row['auditTotal']==0
                and row['display'][1]==row['display'][5]==f"¥ {row['cash']:,.2f}"
                and row['display'][7]==str(row['revision']),'双账读数不符')
    require(views[1]['fingerprint']==views[3]['fingerprint'] and views[0]['finalHash']==views[2]['fingerprint']
            and [(r['revision'],r['configured'],r['finalRevision'],r['cap'],r['readyBefore'],r['readyAfter'],r['duplicateDisabled'])
                 for r in views[::2]]==[(1,2,3,25,False,True,True),(3,4,4,26,True,True,True)],'风控版本与行业凭据不符')
    event=guard['audit']
    require(guard['notifications']==0 and guard['brokerConnected'] is False and guard['accountFilesUnchanged']
            and len(guard['denied'])==14 and all(pair==[dict(http=200,locked=True),dict(http=403,locked=True)]
            for pair in guard['denied'].values()) and len(guard['rejected'])==guard['recovered']==6
            and event['action']=='settle' and event['reasonCodes']==['BUSINESS_REJECTED']
            and [v['width'] for v in guard['views']]==[1440,390]
            and all('权益结算' in v['text'] and event['fingerprint'] in v['text'] and 'BUSINESS_REJECTED' in v['text']
                    for v in guard['views']),'权限边界或拒单证据错误')
    for item in result:
        if item['id'] in ('C27','C28','FN040','FN041','FN042','FN044','FN045','FN046','RT078'):
            item.update(authorityEntryProof=books_file,authorityBoundaryProof=guard_file)
    afternoon_file,afternoon=receipt('afternoon-base')
    def verify_afternoon(run):
        require(run['live'] and run['session']==['2026-12-22','afternoon-continuous-window']
                and len(run['scans'])>=2 and run['windows'] and all(
                s['rosterSha256']==afternoon['scans'][0]['rosterSha256'] and len(s['snapshotFileSHA256'])==64
                and s['listings']['expected']==s['listings']['covered']==s['replay']['screened']==s['base10m']['eligible']==5582
                and s['cadence']['instantMaxAgeMs']==15000 and s['cadence']['baseMs']==600000
                and s['replay']['expiredGranted']==0 and s['replay']['expired']==s['rosterQuality']['beforeReceipt']+s['rosterQuality']['afterReceipt']
                and s['replay']['expired']+s['rosterQuality']['usableTime']==5582
                and any(e['receipt']['persistedVersion']==e['receipt']['consumerVersion']==s['snapshotVersion']
                        for e in run['storageChanges']) for s in run['scans']),'午后原始收件与发布时效失配')
    verify_afternoon(afternoon)
    require(afternoon['focusOverruns']['tencent']['maxMs']==53293 and 'MD36' in afternoon['unverified']
            and [a['replay']['revoked'] for a in afternoon['scans']]==[0,105]
            and [a['width'] for a in afternoon['batchScreens']]==[1440,390]
            and all(a['version']==afternoon['scans'][0]['snapshotVersion'] for a in afternoon['batchScreens']),
            '午后双端首轮或过期门禁证据不符')
    for item in result:
        if item['id'] in ('MD07','MD13','MD14','MD15','MD16','MD30','MD36','FD182','FD200','FD229'):
            item['afternoonProof']=afternoon_file
        if item['id']=='MD16':
            item['basis']='午后双宽首轮同版。两轮收到时已超时182/268，发布新增1722/2522。第二轮快照形成后新增过期105条均已拒绝。待连续重点与即时确认。'
        if item['id']=='MD36':
            item['basis']='13:00 至13:13 同股同源相邻实收最长53293毫秒。已限制重点行情重试与排队，待新版本实测。'
    focus_file,focus_runs=receipt('focus-afternoon')
    for run in [focus_runs['queueOnly'],focus_runs['fairStart']]:
        verify_afternoon(run)
        require('MD36' in run['unverified'] and run['emptyPairedWindow']['count']>0
                and not run['errors'] and all(a['baseInputs']['missingSpeed']==5582 for a in run['scans']),
                '缺报轮次或涨速缺口丢失')
    screens=focus_runs['fairStart']['focusScreens']
    require([s['width'] for s in screens]==[1440,390] and all(
            q['batches']==128 and q['pairedEmpty']==19 and q['latest']==dict(requested=6,auditable=0,eligible15s=0)
            and '读取时仍在 15 秒内 未知' in q['display'] and '最近一批时效覆盖 未知' in q['display']
            and '实收间隔样本 2,932' in q['display'] and q['timing']['abnormalOrder']==3
            and q['timing']['receivedGapMs']==dict(count=2932,min=3129,max=6243)
            and q['timing']['advancedReceived5To10']==1882
            for q in (s['providers']['tencent'] for s in screens)),'双宽 C12 时效与实收回执不符')
    for item in result:
        if item['id'] in ('MD07','MD13','MD16','MD30','MD36','C12','FD182','FD200','FD229'):
            item['focusAfternoonProof']=focus_file
        if item['id']=='MD36':
            item['basis']='13:40 双宽 C12 实收 2932 对，最大 6243 毫秒。128 批中 19 轮两源均空，最新 6 股均不可核，持续刷新未达标。'
    order_file,focus_order=receipt('focus-order')
    run=focus_order['order']
    trace=run['nomination']
    pair=focus_order['timing']['timing']
    require(len(trace)==17 and all(row['nominated']==row['pending']==row['laterFresh']==row['missingSpeed']==80
            and row['admitted']==row['withdrawn']==row['missingDispatch']==0
            and row['version']==focus_order['scans'][0]['snapshotVersion']
            and row['publishedAt']<=row['startedAt']<=row['checkedAt'] for row in trace),'提名与复取链不符')
    require([v['width'] for v in focus_order['nominationScreens']]==[1440,390] and all(
            v['observedVersion']==row['version'] and v['servedAt']>=row['checkedAt']
            and all(row[k]==n for k,n in v['confirmation'].items())
            and '公开提名 80 只，复核准入 0，撤回 0，待核 80' in v['display']
            for v,row in zip(focus_order['nominationScreens'],trace)),'实盘页面提名口径不符')
    require(run['control']==dict(tested=84,invalid=84,afterGap=0,resumed=84)
            and run['stats']['verified']==run['stats']['returned']==pair['eligible']==1589
            and run['stats']['advances']==pair['sourceAdvanceMs']['count']==1471
            and run['stats']['repeats']==pair['sourceRepeated']==33
            and focus_order['scans'][0]['replay']['revoked']==981,'同源实收与乱序回放不符')
    for item in result:
        if item['id'] in ('MD07','MD13','MD16','MD30','MD36'):
            item['focusOrderProof']=order_file
        if item['id']=='MD30':
            item['basis']='沿用排名过期与跨段拒绝实证。自然盘中双宽 17 轮提名共1360股次定向复取，时点前进但缺原生涨速，全部待核。待即时信号准入正例。'
        if item['id']=='MD07':
            item['basis']='补齐异动观察席位逆序保护，84 股逐股真实收件交换顺序后拒旧且恢复。未将回放当作自然主备切换正例。'
    old,new=history_run['before'],focus_live
    verify_afternoon(new)
    for observed in (old,new):
        require(observed['live'] and observed['session']==['2026-12-22','afternoon-continuous-window']
                and observed['scans'] and len(observed['rawSHA256'])==64
                and all(scan['replay']['expiredGranted']==0 for scan in observed['scans']),
                '历史接口隔离实测缺少原始行情或错误放行')
        for provider,status in [('eastmoney',503),('tencent',501)]:
            triple=observed['transport'][provider]['firstHistoryHold']['lastThreeHTTP']
            require(len(triple)==3 and all(r[1:4]==[provider,'history',status] for r in triple),
                    '历史接口失败归因不符')
    old_tx=old['transport']['tencent']
    new_tx=new['transport']['tencent']
    hold=new_tx['firstHistoryHold']
    trip=hold['lastThreeHTTP'][-1][0]
    require(old_tx['refused']['focus/transport-circuit']==25 and old_tx['firstHistoryHold']['localRefused30s']['focus']==6
            and hold['localRefused30s']=={'history':25}
            and all(any(trip<r[0]<trip+30000 and r[1:5]==['tencent',kind,200,True]
                        for r in hold['following30s']) for kind in ('focus','quotes'))
            and any(r[0]>=trip+30000 and r[1:6]==['tencent','history',200,True,True] for r in new_tx['probes']),
            '历史接口本地退避、普通报价、重点报价或自然恢复缺证')
    require([v['width'] for v in new['focusScreens']]==[1440,390] and all(
            p['health']['historyCircuit']['recoveries']>=1 and p['health']['historyCircuit']['refused']>=25
            and '供应商整体' in p['display'] and '历史行情接口' in p['display']
            for p in (screen['providers']['tencent'] for screen in new['focusScreens'])),
            'C12 双宽未核到历史接口退避及恢复')
    for provider in ('eastmoney','tencent'):
        starts=new['transport'][provider]['starts']
        recent=new['readTimings'][-1]['recent'][provider]
        require(starts['minGapMs']>=1000 and 0<starts['maxPer60s']<=60
                and recent['count']==recent['transferSamples']>0 and recent['queueP95Ms']>0
                and 0<recent['transferP95Ms']<=recent['transportP95Ms'],
                '实际发起、排队和传输回调时钟不一致')
    for item in result:
        if item['id'] in ('MD03','MD04','MD09','MD10','MD13','MD36','SYS13','C12'):
            item['historyCircuitProof']=history_circuit_file
        if item['id']=='MD36':
            item['basis']='14:02 起连续跨 14:10 扫描，双宽 C12 115/116 批无整轮双空。腾讯 6789 对最大 6958 毫秒，3843 对在 5–10 秒内且原钟推进，157 次重复、4 次乱序。保留此前缺轮，待事件到首个有效价及轮转逐票核对。'
        if item['id']=='MD09':
            item['basis']='自然盘中腾讯历史主机三次 501 后仅拦历史，普通和重点报价仍返回，后续历史半开试读 200，C12 双宽核对恢复计数。跨进程仍待核。'
    for item in result:
        if item['id'] in live_review['findings']:
            item['basis']=live_review['findings'][item['id']]
        if item['id']=='FD191':
            item['basis']='14:33 触控真实 POST 50 行缺 50 条即时价。未用初筛价替代，待双端完整同批报价。'
        if item['id']=='FD209':
            item['basis']='桌面原重算超时，14:41 触控返回零行。不能据此验收即时字段，待双端实际入选股。'
    for item in result:
        if item['id'] in closing['remaining']:
            item['basis']=closing['remaining'][item['id']]
    shared_file,shared=receipt('shared-circuit')
    _,batch101=receipt('signoff-101')
    multi=shared['processes']
    steps=multi['rows']
    require(multi['mode']=='loopback-only' and multi['calls']==['/fail']*3+['/quote','/probe','/after']
            and [r['kind'] for r in steps]==['fail']*3+['observe','early','quote','second','probe','after']
            and [r['failures'] for r in steps]==[1,2,3,3,3,3,3,0,0]
            and steps[2]['resumeAt']==steps[3]['resumeAt']>steps[4]['at']
            and steps[5]['result']==200 and steps[6]['at']>=steps[2]['resumeAt']
            and all(not steps[i]['sent'] and steps[i]['result']=='transport-circuit' for i in (4,6))
            and all(x['recoveries']==1 and x['resumeAt'] is None for x in steps[-2:]),'跨进程历史隔离不符')
    dashboard=shared['ui']
    require(dashboard['live'] is False and dashboard['blocked']==['transport-circuit']*8
            and [r['phase'] for r in dashboard['rows']]==['暂停','试读中','未熔断']
            and all(r['scope']=='shared-provider-directory' and r['http429']==1 for r in dashboard['rows'])
            and dashboard['rows'][-1]['circuit']['recoveries']==1,'C12 故障恢复不符')
    for item in result:
        if item['id'] in ('MD09','C12','SYS31'):
            item['sharedCircuitProof']=shared_file
        if item['id']=='MD09':
            item['basis']=batch101['items'][0]['finding']
    chain_file,chain=receipt('news-risk-chain')
    _,batch102=receipt('signoff-102')
    screens=chain['screens']
    require(chain['account']=='pool' and chain['symbol']=='603228' and chain['revision']==3 and chain['events']==575
            and chain['notifications']==0 and not chain['trade'] and chain['anonymousAndViewerDenied']
            and chain['separateAccountAndCode'] and chain['unchangedJournal']
            and [x['width'] for x in screens]==[1440,390] and screens[0]['rows']==screens[1]['rows']
            and len(screens[0]['rows'])==len({r['root'] for r in screens[0]['rows']})==2
            and {r['sourceId'] for r in screens[0]['rows']}=={'202612213960391362','202612213960556435'}
            and all(r['status']=='unknown' and r['publisher']=='eastmoney-fast-news'
                    and r['publishedAt']<=r['receivedAt']<=r['knownAt']<=v['journalAt']<=v['riskAt']
                    and len(r['eventHash'])==len(r['revision'])==64 for v in screens for r in v['rows']),
            '新闻持仓双宽关联凭证不符')
    for item in result:
        if item['id']=='FLOW06':
            item.update(basis=batch102['items'][0]['finding'],holdingNewsProof=chain_file)
    zero_file,zero=receipt('daily-zero')
    _,batch103=receipt('signoff-103')
    expected=['2023-06-16','2023-06-19','2023-06-20','2023-06-21']
    require(zero['sourceKey']=='CN:SSE:688065' and zero['code']=='688065' and zero['amountMethod']=='reported'
            and zero['sourceSHA256']=='95601e2f1f5b62595a80e735a52da3a64c7446ebe7f8c984e3394b96f90e4778'
            and zero['amountUnit']=='CNY' and zero['notifications']==0 and zero['anchorFactor']==1.416401
            and [r['date'] for r in zero['sample'] if r['tradeStatus']==r['amount']==r['reportedVolumeShares']==0]==expected
            and [r['amount'] for r in zero['sample'] if r['amount']>0]==[19589785.99,510513312.35]
            and [(v['width'],v['role']) for v in zero['views']]==[(1440,'edit'),(390,'view')]
            and len({v['checked'] for v in zero['views']})==1
            and all(v['points']==82 and [p[0] for p in v['zeroReadouts']]==expected and
                    all(p[1]=='0 股（原报）' and p[2].endswith('供应商成交额 0 元') for p in v['zeroReadouts'])
                    for v in zero['views']),'日线成交额原始零值或页面对应关系异常')
    for item in result:
        if item['id']=='FD025':
            item.update(basis=batch103['items'][0]['finding'],zeroAmountProof=zero_file)
    field_file,fields170=receipt('fields170')
    _,batch104=receipt('signoff-104')
    require(fields170['day']=='2026-12-22' and fields170['cards']==23 and fields170['paths']==32
            and fields170['notifications']==0 and fields170['assignments']=={'GET':297,'POST':118}
            and fields170['references']['FD104']==['FD105','FD103']
            and fields170['references']['FD145']==['FD143','FD144','FD146','FD147','FD148']
            and [(v['width'],v['checked']) for v in fields170['views']]==[(1440,268),(390,268)]
            and '未能核对' in fields170['interrupted']
            and all(c+' · 已读取 · 字段符合' in v['receipt'] for v in fields170['views']
                    for c in ['C01','C02','C17','C38']),'MD27 反查或四卡读取异常')
    for item in result:
        if item['id']=='MD27':
            item.update(basis=batch104['items'][0]['finding'],dependencyProof=field_file)
    cap_file,cap174=receipt('archive-capacity')
    _,batch107=receipt('signoff-107')
    usage174=cap174['controlledStorage']
    require(cap174['independentProcessRead'] and cap174['notifications']==0
            and [v['width'] for v in cap174['views']]==[1440,390]
            and all(v['usage']=='120 / 500 根 · 1 / 500 版' and
                    v['hash']=='eeb912612163ca0e93076c9449bb29559ed16dc69351717f8cda45806936841f' for v in cap174['views'])
            and usage174['symbol']=='600884' and usage174['provider']=='FREE_DATA_v0'
            and usage174['count']==500 and usage174['revisions']==len(set(usage174['hashes']))==2
            and usage174['unchanged'] and usage174['last']=='2026-09-23' and usage174['rejected']=='2026-09-24'
            and usage174['inputSHA256']=='ae5f946140fd77ff2dcacbf25a8e1c91515271c407beadbe5000373120ca8172',
            '原始研究观察档容量边界不符')
    for entry in result:
        if entry['id']=='SYS17':
            entry.update(basis=batch107['items'][0]['finding'],capacityProof=cap_file)
    _,batch108=receipt('signoff-108')
    for entry in result:
        if entry['id']=='SYS21':
            entry.update(basis=batch108['items'][0]['finding'])
    risk_link_file,risk176=receipt('risk-links')
    require(risk176['symbol']=='603228' and risk176['unchangedJournal'] and risk176['notifications']==0
            and risk176['anonymousAndViewerDenied'] and risk176['separateAccountAndCode']
            and [v['width'] for v in risk176['screens']]==[1440,390] and all(v['rows'] for v in risk176['screens']),
            '持仓原文凭据或隔离失效')
    for entry in result:
        if entry['id'] in ('RT010','FLOW03'):
            entry.update(frozenStageProof=stage_file,basis=next(x['finding'] for x in batch109['items'] if x['id']==entry['id']))
        if entry['id']=='SYS41':
            entry.update(linkProof=risk_link_file,basis='C09 已接同账估值最大单股和原文时点，隔离模拟持仓 603228 双宽核对原文。缺盘中非零估值、避险权重来源及公告联动。')
    decline180,exposure=receipt('close-declines')
    require(exposure['historicalOnly'] and exposure['snapshot']=='a4e1d4d29bbbec6a01406d98'
            and exposure['sourceSha256']=='5447f109c521261f8a639aaac04924a6e234be6dff59b7603f41a4a12366f362'
            and [(r['width'],r['role'],r['matched']) for r in exposure['views']]==[(1440,'edit',33),(390,'view',33)]
            and exposure['views'][0]['lines']==exposure['views'][1]['lines']
            and '4404/5574' in exposure['views'][0]['lines'][0] and '151/233' in exposure['views'][0]['lines'][0]
            and exposure['downside']['declines']==151 and len(exposure['coverage'])==len(exposure['downside']['rules'])==6
            and all(sum(r.values())==151 and all(0<=r[k]<=c[k] for k in ('hits','misses','unknown'))
                    for r,c in zip(exposure['downside']['rules'],exposure['coverage'])), '同批当日下跌分组回执不符')
    for entry in result:
        if entry['id']=='11.a':
            entry.update(declineProof=decline180,basis='12 月 22 日实收有效报价 5574/5582，下跌 4404。双宽对照参与复算 233 只中下跌 151 只。未覆盖全市场，恐慌抛售及策略集体退化仍待证。')
        if entry['id']=='11.b':
            entry.update(declineProof=decline180,basis='六条件按命中、未命中、未判定分列当日下跌占比，双宽逐只核 33 只命中股。须另补事前入选、过滤对照与同期限结果，不能用当日占比判错选。')
    intake181,h181=receipt('history-intake-181')
    evidence181=h181['views']
    counts181=evidence181['counts']
    require(h181['sourceSha256']==exposure['sourceSha256'] and h181['close']['snapshotId']==evidence181['snapshot']=='55b9afd5ca0d9dfc79cf6c94'
            and h181['reused']==233 and counts181['evaluated']==h181['reused']+h181['added']==485
            and counts181['missingHistory']==2502 and not counts181['invalidHistory']
            and h181['close']['inventory']==h181['prior']['inventory']
            and h181['prior']['copied']==h181['seed']['files']==468 and not h181['seed']['liveQuote']
            and h181['prior']['calendarGap']==8 and h181['prior']['notDirect']==9
            and counts181['scored']==355 and counts181['matched']==63 and evidence181['historicalOnly']
            and not evidence181['pushCalls'] and not evidence181['physicalDevice']
            and [(r['width'],r['role'],r['signals']) for r in evidence181['views']]==[(1440,'edit',63),(390,'view',63)]
            and len({r['rowsHash'] for r in evidence181['views']})==1
            and not h181['offline']['live'] and h181['offline']['repeatedCalls']==0,'日线续采、双宽收盘批次或前一日原档不符')
    queue_file181,q181=receipt('queue-resume-181')
    require(q181['controlledReplay'] and not q181['live'] and not q181['triggerCertified'] and q181['viewerDenied']
            and q181['widths']==[390,1440] and q181['resumed']['calls']==1 and not q181['reopenCalls']
            and [(r['pending'],r['done']) for r in q181['checkpoints']]==[(1,1),(1,1),(0,2),(0,2)]
            and len({r['id'] for r in q181['resumed']['rows']})==2
            and {r['history']['provider'] for r in q181['resumed']['rows'] if r['bars']==120
                 and r['attempts']==r['observation']['revision']==1}=={'sina','tencent'},'断点续跑研究回读不符')
    for entry in result:
        if entry['id'] in ('MD18','C03','C20','FD176','STR01'):
            entry['historyIntakeProof']=intake181
        if entry['id']=='MD18':
            entry.update(basis='12 月 22 日原名册 5582 只，实收 5574。复用 233，补入 252，复算 485，双宽核 355 评分和 63 命中。缺历史 2502。次日只读备选 468，另 9 只非直接日线、8 只不连续，均未导入。')
        if entry['id']=='SYS10':
            entry.update(queueRecoveryProof=queue_file181,basis='隔离副本中两个 600884 研究任务各 120 根原档，第二个尝试提交前强停。新实例保留待办，仅恢复 1 笔，再读未重复。双宽核对完成 2。待真实任务触发及跨队列恢复。')
    intake182,h182=receipt('history-priority-182')
    release=h182['views']
    coverage182=release['counts']
    require(release['day']==evidence181['day'] and release['snapshot']==h182['frozen']['snapshotId']=='51e4d8028e3a42479911cc4e'
            and release['historicalOnly'] and not release['physicalDevice'] and not release['pushCalls']
            and h182['prior']['inventory']==h182['frozen']['inventory']
            and coverage182['evaluated']==233+h182['added']==594 and coverage182['missingHistory']==2393
            and not coverage182['invalidHistory'] and coverage182['prescreened']==503
            and coverage182['scored']==counts181['scored']+h182['firstScreenAdded']==454
            and coverage182['matched']==81 and coverage182['marketTurnoverInputs']==242
            and h182['priority']['missing']==49 and h182['priority']['received']==99
            and h182['prior']['copied']==503 and h182['prior']['notDirect']==82 and h182['prior']['calendarGap']==9
            and [(v['width'],v['role']) for v in release['views']]==[(1440,'edit'),(390,'view')]
            and len({v['rowsHash'] for v in release['views']})==1,'初筛优先补缺及收盘业务复核不符')
    for entry in result:
        if entry['id'] in ('MD18','C03','C20','FD176','STR01'):
            entry['priorityHistoryProof']=intake182
        if entry['id']=='MD18':
            entry.update(basis='12 月 22 日原名册 5582 只，实收 5574。复用 233，新增 361，复算 594，仍缺日线 2393。双宽逐股核 81 命中、初筛评分 454/503。原始日线连续 503 只与初筛范围并非同一组。')
    amount_file183,h183=receipt('history-amount-183')
    pairs183=h183['amt']['pairs']
    close183=h183['views']
    require(h183['amt']['counts']==dict(beijing=360,others=5214,belowTenThousandStep=356)
            and h183['amt']['adjacentStepRejected'] and len({r['code'] for r in pairs183})==9
            and all(r['code'].startswith('920') and (r['historyAmountYuan']+50)//100*100==r['amountYuan']
                    and not r['hits'] for r in pairs183)
            and close183['snapshot']==h183['frozen']['snapshotId']=='ff948c4e9c71065a852a9acf'
            and close183['historicalOnly'] and not close183['pushCalls'] and not close183['physicalDevice']
            and close183['counts']['evaluated']==1001 and close183['counts']['missingHistory']==1986
            and not close183['counts']['invalidHistory'] and close183['counts']['scored']==454
            and close183['counts']['matched']==132 and h183['prior']['copied']==578
            and [r['width'] for r in close183['views']]==[1440,390]
            and len({v['rowsHash'] for v in close183['views']})==1,'北交所成交额精度、盘后分母或双宽扫描回执不符')
    for entry in result:
        if entry['id'] in ('MD18','C03','C20','FD176','STR01'):
            entry['amountHistoryProof']=amount_file183
        if entry['id']=='MD18':
            entry.update(basis='12 月 22 日原名册 5582，实收 5574。复用 233，新增 768，收盘复算 1001，缺 1986。双宽逐股核 132 命中、初筛评分 454/503。北交所 9 只原档按百元核对，均未命中。')
    batch185_file,h185=receipt('history-batch-185')
    v185=h185['views']
    c185=v185['counts']
    require(v185['snapshot']==h185['frozen']['snapshotId']=='4fe1e4d3d6fc69f6e497b99a'
            and v185['historicalOnly'] and not v185['physicalDevice'] and not v185['pushCalls']
            and [v['width'] for v in v185['views']]==[1440,390]
            and len({v['rowsHash'] for v in v185['views']})==1
            and [c185[k] for k in ('evaluated','missingHistory','invalidHistory','prescreened','scored','matched')]==[1662,1324,1,503,502,232]
            and h185['prior']['copied']==1155 and h185['intake']['failures']=={'close-conflict':1}
            and h185['intake']['received']==h185['intake']['reused']==1,'收盘补缺、初筛评分或隔离回执不符')
    for entry in result:
        if entry['id'] in ('MD18','C03','C20','FD176','STR01'):
            entry['batchHistoryProof']=batch185_file
        if entry['id']=='MD18':
            entry.update(basis='12 月 22 日复用 233，新增 1429，收盘复算 1662，缺 1324、隔离 1。双宽逐股核 232 命中、初筛评分 502/503。')
    file187,h187=receipt('history-batch-187')
    v187=h187['views']
    require(v187['snapshot']==h187['frozen']['snapshotId']=='9af5dbd9a2af9dd95f25c9b8'
            and v187['historicalOnly'] and not v187['physicalDevice'] and not v187['pushCalls']
            and [v['width'] for v in v187['views']]==[1440,390]
            and len({v['rowsHash'] for v in v187['views']})==1
            and [v187['counts'][k] for k in ('evaluated','missingHistory','invalidHistory','prescreened','scored','matched')]==[2455,531,1,503,502,314]
            and h187['prior']['copied']==h187['seed']['files']==1931 and not h187['seed']['liveQuote'],
            '第二轮收盘复算或次日底稿不符')
    for entry in result:
        if entry['id'] in ('MD18','C03','C20','FD176','STR01'):
            entry['batchHistoryProof']=file187
        if entry['id']=='MD18':
            entry.update(basis='12 月 22 日复用 233，新增 2222，收盘复算 2455，缺 531、隔离 1。双宽逐股核 314 命中、初筛评分 502/503。')
    position_file,position=receipt('declared-position-pm')
    pv=position['views']
    require(position['window']==['2026-12-23','afternoon-continuous-window']
            and position['scope']=='temporary manual declaration, no broker' and position['notifications']==0
            and [v['width'] for v in pv]==[1440,390]
            and pv[0]['original']['revision']==pv[1]['original']['revision']
            and pv[0]['original']['quoteAt']<pv[1]['original']['quoteAt'],'申报仓位时段或版本不符')
    for v in pv:
        o,f,e=v['original'],v['fresh'],v['expired']
        require(o['symbol']=='600519' and o['quoteSource']=='tencent' and o['shares']==100 and o['capital']==1000000
                and o['market']==round(o['price']*o['shares'],2) and o['pct']==round(o['market']/o['capital']*100,1)==15.3
                and o['quoteAt']<=o['receivedAt']<=f['at']<=o['quoteAt']+15000<e['at']
                and f['exposure']=='15.3%' and e['exposure']=='报价已过期，仓位未知'
                and all(f['cards'][c].endswith('仓位 15.3%') and e['cards'][c].endswith('仓位 未知')
                        for c in ('07','08','09')),'申报估值与三卡或到期保护不符')
    for entry in result:
        if entry['id']=='FD104':
            entry.update(livePositionProof=position_file,basis=receipt('signoff-110')[1]['items'][0]['finding'])
    pm_file,pm23=receipt('pm-20261223')
    scans23=pm23['scans']
    require(hashlib.sha256((DOCS/pm_file).read_bytes()).hexdigest()=='f758ac47d2782b252fa6d8ad30bb63485c72ece7772c0b2baa6f0ae6acdf8ddf'
            and pm23['live'] and pm23['session']==['2026-12-23','afternoon-continuous-window']
            and len(scans23)==7 and len({s['snapshotVersion'] for s in scans23})==7
            and all(s['rosterSha256']==pm23['rosterSHA256'] and s['base10m']['eligible']==s['replay']['screened']==5583
                    and s['baseInputs']['missingSpeed']==5583 and not s['replay']['expiredGranted'] for s in scans23)
            and not pm23['snapshotOnly']['pageVerified'] and not pm23['auction']['amProof'],
            '午后实测、服务端留档与竞价边界不符')
    notes23={
        'FD182':'12 月 23 日下午桌面量化 GET 50 行，5 行缺报价、28 行超时。待同批完整双宽即时价。',
        'FD191':'午后 390 宽三次量化 POST 各 50 行，代码与七项字段同批核对，均缺 50 条即时价。待双宽有效回执。',
        'FD200':'早盘未留存原始取证。午后 18 条回溯记录不能证明当时竞价 GET 与候选即时价，待真实竞价双宽。',
        'FD209':'午后竞价 POST 零行或调用异常。待真实竞价窗口核实重算及入选股双宽即时价。',
        'FD229':'7 轮发布均缺全名册原生涨速，强势池未取得有效入选行，不能判零命中。',
        'R17':'下午 215 条公开雷达记录均无原模型评分，待真实带分事件逐因子核验。',
        'MD14':'下午未出现失败分页同页修复并新增入版股的可核证样本。主源 3 轮失败、4 轮熔断未派发。',
        'MD15':'下午 3 轮主源实际失败，备用源各补 5583 只基础报价，4 轮未派发不计净救回。待主备独立性及使用授权核实。',
        'MD13':'下午 7 批发布各 5583 只满足基础时效，均缺原生涨速。另 2 批仅服务端快照，不代替发布。',
        'MD36':'104 个重叠窗口内腾讯最长相邻实收 9822 毫秒，存在重复源时钟，双宽检测页超时，待完整验证。'}
    for entry in result:
        if entry['id'] in notes23:
            entry.update(afternoon23Proof=pm_file,basis=notes23[entry['id']])
            if entry['id'] in ('FD200','FD209'):
                entry['reviewWindow']='下一实际交易日 09:15–09:25 采集，开盘后核入选及即时价'
    up_file196,up196=receipt('upgrade196')
    ci_file196,ci196=receipt('ci196')
    recovery_file196,recovery196=receipt('shared-market-recovery')
    require(up196['packages'][1]['sha']==rem195['commit']==ci196['prior']['commit']
            and not up196['completeForScope'] and not up196['physicalDevice']
            and [x['checked'] for x in up196['views']]==[13,25,13,25]
            and all(not x['production'] and x['files']==2642 for x in up196['packages']),'相邻包样本不符')
    require(sum(x['conclusion']=='success' for x in ci196['checks'])==14
            and sum(x['conclusion']=='skipped' and bool(x['condition']) for x in ci196['checks'])==11
            and ci196['livePreviewRechecked'] and ci196['preview']['matchingPrefixBytes']==476513
            and ci196['preview']['suffixBytes']==680 and not ci196['preview']['wholeDocumentEqual']
            and len(ci196['originalChecks'])==17 and ci196['originalStatus']['v6/per-commit-smoke']=='success'
            and receipt('prototype-identity')[1]['sha256']==[ci196['prototypeSha256']]*2,
            '原型或 CI 分项不符')
    require(len(recovery196['pages'])==1 and recovery196['pages'][0]['status']==502
            and not recovery196['samePublication'] and not recovery196['notifications']
            and {x['endpoint'] for x in recovery196['views']}=={'eastmoney-breadth','live-market','decision-pipeline'}
            and all(x['outputCleared'] and x['sourceErrorVisible'] and not x['ok'] for x in recovery196['views']),
            '共享市场失败证据不符')
    for entry in result:
        k=entry['id']
        if k=='REPORT13':
            entry.update(basis='92040233 原包逐项核验280个未签收原号、状态、依据和复验条件，659份原件摘要与 Git 对齐。已提交候选复核。',
                         remainingCondition='复核候选，后续版本按同一 SHA 重建核验，不代表其他任务通过。')
        if k=='FD007':
            entry.update(basis='两角色1440/390、初始/来源错误/财报三场景，C01和C12每批共享一次GET，原布尔false与可见值一致。',
                         remainingCondition='提请复核诊断字段本身。未认证不证明实收，实收另按通知原任务核验。')
        if k in ('REPORT14','SYS49','UI02','SYS32'):entry.update(checkRunProof=ci_file196)
        if k in ('SYS32','REPORT14'):entry.update(upgrade196Proof=up_file196)
        if k=='UI02':
            entry.update(basis='12月24日重新核对#1146原件，17检查及1状态成功。公开内页前476513字节相符，尾部新增680字节跨域点击脚本，整页哈希不同。',
                         remainingCondition='保留整页差异，须由预览方提供与原件完全一致的内页或确认注入脚本的交付范围。')
        if k=='SYS32':
            entry.update(basis='2531f20f 与 92040233 各2642文件核对，隔离升级前后双角色同样本13命中、25评分相符。仅历史样本。')
        if k=='SYS49':
            entry.update(basis='59425412 CI 14通过、11条件跳过。保留92040233并发取代取消及PR头变化失败，不代表精确候选完整回归。')
        if k in ('RT065','RT071'):
            entry.update(sharedRecoveryProof=recovery_file196,remainingCondition='三入口共用一次实际请求，东财502，已核清旧。待上游恢复后核全页、同批身份、分母及展示。')
        if k=='RT082':
            entry['remainingCondition']='原目录无冻结成员，缺同一行业与概念连续至少20个有效匹配期。24期受控样例不作实证。'
    wick_file198,wick198=receipt('wick198')
    require(wick198['symbol']=='600000' and wick198['exactChecks']==wick198['prefixes']*2==228
            and wick198['disagreements']==0 and wick198['oldDifferences']==39
            and wick198['oldPredicateDifferences']==[dict(type='predicate-state',date='2026-11-18',
                id='pattern/shooting-star',expected='matched',actual='not_matched')],'影线算术边界与独立验证不符')
    fast_file198,fast198=receipt('rt015-198')
    fast_rc=fast198['recovery']
    require(fast198['reportSHA256']==pm23['reportSHA256'] and fast198['views']==13
            and fast198['pairedWindows']==6 and fast198['distinctWindows']==7
            and fast_rc['noStore'] and fast_rc['width']==390 and fast_rc['servedAt']-fast_rc['interruptedAt']==4987
            and fast_rc['observed']==46 and fast_rc['confirmation']['nominated']==fast_rc['confirmation']['pending']==44
            and fast_rc['confirmation']['admitted']==0 and '复核准入 0，撤回 0，待核 44' in fast_rc['display'],
            '盘中提名路由恢复记录不符')
    cold_file199,cold199=receipt('cold199')
    require([(r['role'],r['width']) for r in cold199['results']]==[('edit',1440),('view',390)]
            and not cold199['notifications'] and all(not r['errors'] and not r['blocked']
                and not r['hiddenFocusable'] and not r['unavailable'] and
                {v['view'] for v in r['visited'] if v['length']>0}==
                set('home opp stock review push assets detect account research advanced more api'.split())
                for r in cold199['results']),'首开十二页角色、焦点或写操作异常')
    for entry in result:
        key=entry['id']
        if key in ('16.a','16.b','17.a','22.b'):
            entry.update(wickProof=wick_file198,
                basis='研究谓词边界已修复，114个截点双谓词独立分数复核一致。'+entry['basis'].split(' · ')[-1],
                remainingCondition=entry['basis'].split(' · ')[-1]+' 不把日线模式当盘中路径。')
        if key=='RT015':
            entry.update(nominationProof=fast_file198,
                basis='原GET匿名、观看、编辑、错误方法与重复参数已核。12月23日13次真实盘中页面读取，390中断后4987毫秒恢复，46只观察、44待核。',
                remainingCondition='复核只读路由及恢复，角色验证与实际盘中编辑端取证分别留档。无策略准入及送达结论。')
        if key=='RT013':
            entry['remainingCondition']='缺同日板块主力净额及成员原档。只读拒绝、降级和重读已核，不以缺数代替业务正例。'
        if key in ('UI03','UI04','STATE02'):
            entry.update(coldNavigationProof=cold_file199)
            if key in ('UI03','UI04'):
                entry['basis']='空目录编辑1440、观看390各12页实点，默认live，指定演示标记未出现，隐藏菜单焦点数均为0。未代替逐卡字段核对。'
    history_file199,h199=receipt('history199')
    replay199=h199['views']
    count199=replay199['counts']
    require(not h199['live'] and replay199['historicalOnly'] and not replay199['physicalDevice'] and not replay199['pushCalls']
            and replay199['snapshot']=='41e22afc2b9320a0010e134e' and replay199['day']==h199['prior']['inventory']['day']=='2026-12-22'
            and len(set(h199['missingCodes']))==len(h199['missingCodes'])==count199['missingHistory']==334
            and count199['evaluated']==h199['prior']['inventory']['retained']==2652 and count199['invalidHistory']==1
            and count199['evaluated']+count199['missingHistory']+count199['invalidHistory']==h199['prior']['inventory']['requested']
            and count199['evaluated']==h199['prior']['notDirect']+h199['prior']['calendarGap']+h199['seed']['files']
            and h199['seed']['files']==h199['prior']['copied']==2127 and not h199['seed']['liveQuote']
            and [(v['role'],v['width']) for v in replay199['views']]==[('edit',1440),('view',390)]
            and len({v['rowsHash'] for v in replay199['views']})==1
            and all(v['scores']==count199['scored']==502 and v['matches']==count199['matched']==330
                    and len(v['common'])==75 and v['pages']==dict(scores=11,matches=7)
                    and v['retryStable'] and v['wrongCursors']==2 for v in replay199['views']),
            '历史日线复算或双端逐股回执不符')
    for entry in result:
        if entry['id'] in ('MD18','C03','C20','FD176','STR01','SYS42'):
            entry['history199Proof']=history_file199
        if entry['id']=='MD18':
            entry.update(basis='12月22日复算2652/2987，复用旧档233，累计补入2419。缺334、隔离1。编辑及观看各核502评分、330命中；2127份连续直采底稿已核摘要。',
                         remainingCondition='按原件 missingCodes 续核334只，先区分停牌及上市日期，601988冲突单独处理。不覆盖现有有效日线。')
    hfile200,h200=receipt('history200')
    added200={v['code'] for v in h200['inputs']}
    require(h200['originalSnapshot']==replay199['snapshot'] and h200['day']==replay199['day']
            and not h200['live'] and h200['downloaded']==0 and len(added200)==h200['received']==6
            and all(v['source']=='ths' and v['rows']==95 and v['receivedAt']<=h200['knownAt']
                    and re.fullmatch('[a-f0-9]{64}',v['sha256']) for v in h200['inputs'])
            and set(h200['remaining'])==set(h199['missingCodes'])-added200
            and len(h200['remaining'])==h200['counts']['missingHistory']==h200['market']['positiveVolumeAndAmount']==328
            and h200['market']['listingDates']==0 and h200['counts']['invalidHistory']==1
            and h200['counts']['evaluated']==count199['evaluated']+6
            and h200['counts']['marketTurnoverInputs']==count199['marketTurnoverInputs']+6,
            '晚收日线与原缺口、时间或复算不符')
    for entry in result:
        if entry['id']=='MD18':
            entry.update(history200Proof=hfile200,
                         basis='原双端批次2652；另将次日实收6份日线补入独立历史复算至2658。未改首次可知时间，未用后取数据补签原批。',
                         remainingCondition='原件 remaining 中328只当日均有量额，缺上市日期及合格完整序列。需原上市及停牌区间和独立日线核准。601988冲突隔离。')
    upfile201,up201=receipt('upgrade201')
    offFile202,off202=receipt('offline202')
    require([p['sha'] for p in up201['packages']]==['6a327f116ac516ceb01781369a79723a20e9b374',off202['coverageFailure']['commit']]
            and all(p['files']==2644 and not p['production'] for p in up201['packages'])
            and not up201['completeForScope'] and not up201['physicalDevice']
            and [v['checked'] for v in up201['views']]==[13,25,13,25],'升级样本变化')
    require(not off202['live'] and not off202['physicalDevice']
            and [v['width'] for v in off202['views']]==[1440,390]
            and all(v['offlineDisabled'] and v['automaticPosts']==0 and v['manualPosts']==1
                    and v['recovery']==200 and v['reported']==66 and v['returned']==50 for v in off202['views'])
            and [v['width'] for v in off202['staleReplay']]==[1440,1440,390,390]
            and all('当日竞价证据不可用' in v['auction'] if i%2 else v['sameBatch'] and v['sameCodes']
                    for i,v in enumerate(off202['staleReplay'])),'重连重算回执不匹配')
    for entry in result:
        k=entry['id']
        if k in ('SYS32','REPORT14'):
            entry.update(upgrade201Proof=upfile201)
        if k=='SYS32':
            entry.update(basis='6a327f11 与 6cee552b 各2644文件核对，隔离升级双角色原样本13命中、25评分一致。后续断网修复不在此包内。')
        if k in ('STATE03','STATE05','STATE08','UI13','SYS49'):
            entry.update(offline202Proof=offFile202)
        if k in ('STATE05','STATE08','UI13'):
            entry['basis']+=' 量化池历史回放双宽断网禁重算，重连状态200，自动0次、手动各1次。未替代自然盘中验证。'
        if k=='SYS49':
            entry['basis']+=' 6cee552b 覆盖检查159493902061触发GitHub安装限流，未计通过。'
    mixed_file,mixed=receipt('mix208')
    require(not mixed['live'] and [mixed['inputs'][k] for k in ('news','past','codes','signals','stock')]==[486,483,17,694,1]
            and set(mixed['baseline'])==set(mixed['changed'])=={'news','stock','cutoff','radar','radarId'}
            and all(r['hash']==mixed['baseline'][k]['hash'] and len(r['ms'])==len(mixed['baseline'][k]['ms'])==5
                    for k,r in mixed['changed'].items()),'跨库历史截点与读回不一致')
    for entry in result:
        if entry['id'] in ('SYS16','STR08'):
            entry.update(archiveMixProof=mixed_file)
        if entry['id']=='SYS16':
            entry['basis']+=' 另核486条新闻和17股694条雷达，按时间截点保留483条，五类查询完整回包摘要一致。未证长期并发。'
            entry['remainingCondition']='新闻、雷达和单条索引已在实档交替读，待多进程读写竞争、其他库及长期增长实测。'
    decimal_file,decimal209=receipt('decimal209')
    require(not decimal209['live'] and decimal209['snapshot']==h199['views']['snapshot']
            and decimal209['outputHash']==decimal209['priorOutputHash']
            and decimal209['publishedMembershipMismatches']==[] and decimal209['quarantined']==['601988']
            and decimal209['counts']['evaluated']==2652 and decimal209['counts']['matched']==330
            and [(r['hits'],r['misses'],r['unknown']) for r in
                 (decimal209['rules'][k] for k in ('2','3','4','6'))]==
                [(247,2405,0),(4,1646,1002),(2,1648,1002),(83,2569,0)],'独立计算与原批命中不符')
    for entry in result:
        if entry['id'] in ('EV04','STR01','STATE04'):
            entry.update(decimalScanProof=decimal_file)
        if entry['id']=='EV04':
            entry.update(basis='同一历史批次2652股按原输入用十进制独立核2、3、4、6四条。逐股命中与三态总数一致，未补缺失换手。原两股17项研究形态仅独立抽样。',
                         remainingCondition='未独立重算1、5的全市场排名和板块条件。待全策略、历史首次可知时间与Muse编辑链路。')
    rank_file210,rank210=receipt('rank210')
    dec210,views210=rank210['decimal'],rank210['browser']
    require(dec210['snapshot']==views210['snapshot']=='b230795f6c1dddcb60c87a93'
            and views210['counts']==decimal209['counts']==dec210['counts']
            and views210['historicalOnly'] and views210['batchRead'] and not views210['live']
            and not views210['physicalDevice'] and not views210['pushCalls']
            and dec210['outputHash']==rank210['priorOutputHash'] and not dec210['publishedMembershipMismatches']
            and len(dec210['rules'])==6 and sum(r['hits'] for r in dec210['rules'].values())==336
            and all(dec210['rules'][k]==v for k,v in decimal209['rules'].items())
            and [(v['role'],v['width']) for v in views210['views']]==[('edit',1440),('view',390)]
            and len(dec210['rankChecks'])==2 and len({v['rowsHash'] for v in views210['views']})==1,
            '六条件复算和双端排名证据不符')
    for old,new,check in zip(h199['views']['views'],views210['views'],dec210['rankChecks']):
        before,after=old['rankRanges'],new['rankRanges']
        require(before.keys()==after.keys() and len(after)==check['compared']==282
                and check['rowsHash']==new['rowsHash'] and new['signals']==336
                and new['scores']==502 and new['matches']==330
                and len(check['changes'])==6 and check['changes']=={k:[before[k],v] for k,v in after.items() if v!=before[k]},
                '排名修正范围异常')
    for entry in result:
        if entry['id'] in ('EV04','STR01','MD30','C03','C20','SYS42'):
            entry.update(rank210Proof=rank_file210)
        if entry['id']=='EV04':
            entry.update(basis='2652股按归档口径独立复算六条件，逐股命中名单与三态合计相符。双宽各核282个排名区间并修正6处同值偏移。',
                         remainingCondition='全市场排名及板块无正例，需完整换手与板块批次、全策略及首次可知时间证据。')
    ci_file,ci=receipt('ci212')
    upgrade_file,upgrade=receipt('upgrade212')
    target=upgrade['packages'][-1]
    require(ci['commit']==target['sha']=='8ad99488f37c2aff52251bb62de5290f04ebebd1'
            and target['sha256']=='e12ca8bdda28d65112215648c4cb3bd7abcfdb25dc44646a72d8d8de59bb0d26'
            and [sum(x['conclusion']==state for x in ci['checks']) for state in ('success','skipped')]==[14,11]
            and len(ci['checks'])==25 and not upgrade['completeForScope']
            and (upgrade['counts']['matched'],upgrade['counts']['scored'])==(13,25),'核对候选包与逐提交检查范围')
    radar_file,radar=receipt('radar213')
    cov=radar['coverage']
    require(not radar['live'] and not radar['pushCalls'] and radar['archivedRoots']==8
            and cov['day']=='2026-12-23' and cov['listed']==cov['processedListed']==5583
            and not cov['fullMarketCertified'] and not cov['canTrade']
            and [(p['role'],p['width']) for p in radar['paths']]==[('edit',1440),('view',390)]
            and all('处理中' in p['states'][0]['queue'] and '待处理已清空' in p['states'][-1]['queue']
                    and p['states'][-1]['levels']==[[5583,5583]]*2
                    and all(x['version']==cov['snapshotVersion'] for x in p['states']) for p in radar['paths']),
            '12月23日历史队列批次或双宽进度不符')
    for entry in result:
        k=entry['id']
        if k in ('SYS32','REPORT14','SYS49'):
            entry.update(upgrade212Proof=upgrade_file,ci212Proof=ci_file)
        if k=='SYS32':
            entry['basis']='0bb477d3 到 8ad99488 隔离升级回放，双角色13命中25评分，原样本缺数据，未证明全量覆盖。'
        if k=='SYS49':
            entry['basis']+=' 8ad99488 检查14通过，10项L4验收及1项合并历史跳过，非全量回归。'
        if k in ('R07','R14','R15'):
            entry.update(queue213Proof=radar_file,basis='12月23日原名册5583只，双宽同批队列从处理中到清空，8条原档案根标识不变。缺同批新信号联动，非盘中验收。')
    session214_file,session214=receipt('session214')
    require(session214['temporary'] and not session214['physicalDevice'] and not session214['pushCalls']
            and [(v['entry'],v['width']) for v in session214['observations']
                 if v['privateDomRemoved'] and not v['writes'] and v['roles']==['view','edit','anonymous','view']]
                ==[('/',1440),('/m',390)],'双入口会话恢复或退出清理异常')
    for entry in result:
        if entry['id'] in ('STATE07','STATE08'):
            entry.update(sessionRecoveryProof=session214_file,authorityIsolationProof=iso_file,
                         isolatedSessionTransitionProof=transition_file,browserSessionProof=session_file)
            entry['basis']+=' 双入口跨页只读转编辑、清凭证回安全入口、恢复只读，页面写入0。复用降权清持仓、迟到历史和研究回包隔离证据。'
    provider_file,provider=receipt('provider215')
    aligned=provider['aligned']
    require(provider['retry']['viewerDenied'] and provider['retry']['anonymousDenied']
            and not provider['retry']['providerAvailable'] and not aligned['samePublication']
            and not aligned['notifications'] and len(aligned['pages'])==1
            and aligned['pages'][0]['transport']=='TypeError'
            and [(v['endpoint'],v['status']) for v in aligned['views']
                 if not v['ok'] and v['outputCleared'] and v['sourceErrorVisible'] and not v['invalidated']]
                ==[('decision-pipeline',503),('live-market',200),('eastmoney-breadth',200)],
            '三入口未保留真实来源错误，或误计同批供数')
    for entry in result:
        if entry['id'] in ('RT065','RT071'):
            entry.update(providerFailureProof=provider_file,
                         remainingCondition='东财前次502，本次并发共一次首屏传输失败。已清旧并展示来源错误，待取得同批全页、核对分母及展示。')
    for entry in result:
        if entry['id'] in ('REPORT14','SYS32','SYS49'):
            entry['basis']+=' 55faece9 相邻升级双角色原样本13命中25评分，CI 14通过、11跳过，未代替全量回归。'
    file217_channel,channel217=receipt('channel217')
    require(channel217['localFixture'] and not channel217['externalDelivery']
            and [(r['width'],r['drop']) for r in channel217['views']
                 if r['posts']==r['localInbox']==r['revision']==1 and r['restored'] and r['cleared'] and r['privateUnchanged']]
            ==[(w,loss) for w in (1440,390) for loss in ('post','readback')]
            and all(channel217['control'][k]==v for k,v in channel84.items() if k!='at'),
            '通道中断后草稿、版本、重复写或重启恢复异常')
    for entry in result:
        if entry['id'] in ('UI12','C25','STATE06','STATE08'):
            entry.update(channelInterruptionProof=file217_channel)
            entry['basis']+=' 本地禁外连实例双宽各测写入回执丢失和读回中断，清除敏感草稿，单次写入，重启保留。未验证真实送达。'
    decline_file219,decline219=receipt('decline219')
    down219=decline219['downside']
    require(decline219['historicalOnly'] and not decline219['live'] and decline219['sourceSha256']==exposure['sourceSha256']
            and decline219['snapshot']==dec210['snapshot'] and down219['declines']==1930
            and [(v['width'],v['role'],v['pages'],v['matched']) for v in decline219['views']]==[(1440,'edit',7,330),(390,'view',7,330)]
            and decline219['views'][0]['lines']==decline219['views'][1]['lines']
            and '4404/5574' in decline219['views'][0]['lines'][0] and '1930/2652' in decline219['views'][0]['lines'][0]
            and len(down219['rules'])==len(decline219['coverage'])==6
            and all(c==dict(dec210['rules'][str(i)],id=i) and sum(v.values())==1930
                    and all(0<=v[k]<=c[k] for k in ('hits','misses','unknown'))
                    for i,(v,c) in enumerate(zip(down219['rules'],decline219['coverage']),1)),
            '两宽七页下跌样本及三态分母与同一快照独立核算不一致')
    for entry in result:
        if entry['id'] in ('11.a','11.b'):
            entry.update(declineExpandedProof=decline_file219,rank210Proof=rank_file210)
        if entry['id']=='11.a':
            entry.update(basis='12月22日下跌4404/5574，扩大历史复算下跌1930/2652。两宽原页面与六条件分母一致。',
                         remainingCondition='原名册仍有8只缺有效报价。缺同范围盘中恐慌扩散、抛售时序及策略退化依据。')
        if entry['id']=='11.b':
            entry.update(basis='历史双宽各7页330只命中代码与涨跌逐一核对。六条件逐项区分无样本、真零与未判定。',
                         remainingCondition='需事前真实入选和同股同期限过滤前后对照，不能用当日下跌比例判错选。')
    file220,threshold220=receipt('threshold220')
    require(threshold220['scope']=='manual-engineering-example' and not threshold220['realMarket']
            and not threshold220['pushCalls'] and threshold220['inputs']['stockEnd']==[4.9,4.900001,4.900001]
            and [v['width'] for v in threshold220['views']]==[1440]*3+[390]*3
            and all(v['task']=='15.A' and expected in v['text'] for v,expected in zip(threshold220['views'],
                    ['范围为指数、板块、个股 ·','范围为指数、板块 ·','未判定']*2)),
            '同窗跌幅边界或不一致样本的双宽判定不符')
    for entry in result:
        if entry['id']=='15.a':
            entry.update(thresholdProof=file220,remainingCondition='人工边界双宽已核，仍缺指数、板块、个股同步原生行情和系统实际排队时点。')
    transitions_file,shifts=receipt('transition221')
    up220file,up220=receipt('upgrade220')
    require(fixes['rows'][13]['commit']==up220['packages'][-1]['sha']=='d1daa440919571a0fe337b4be88f316e14a4115b'
            and up220['packages'][-1]['sha256']=='5e6809720dfec27b6b57a35d16d36154e17442ce46623334787aa2be54145822'
            and not up220['completeForScope'] and [v['checked'] for v in up220['views']]==[13,25,13,25],
            '升级记录未对齐修复清单范围')
    require(shifts['day']=='2026-12-23' and shifts['cutoff']==1798009020000
            and (shifts['files'],shifts['symbols'])==(215,9) and not shifts['live'] and not shifts['pushCalls']
            and not shifts['limitPathVerified'] and len({v['sourceSha256'] for v in shifts['transitions']})==7
            and all(v['elapsedMs']>0 for v in shifts['transitions'])
            and [(v['role'],v['width']) for v in shifts['paths']]==[('edit',1440),('view',390)]
            and all(v['shown']=={'000573':8,'000795':2,'002191':40,'002338':15} for v in shifts['paths']),
            '确认至失效的原始记录与角色读屏不一致')
    for entry in result:
        if entry['id'] in ('REPORT14','SYS32','SYS49'):
            entry.update(upgrade220Proof=up220file)
        if entry['id'] in ('18.a','SYS06','R23'):
            entry.update(invalidationProof=transitions_file)
        if entry['id']=='18.a':
            entry.update(basis='12月23日215份公开原件9股，4股7次同信号相邻确认至失效，双宽已核各股最近一组间隔。',
                         remainingCondition='缺同期逐笔或足以确认先后顺序的双向触限原价与同一信号时点，不能用日线或事后记录代替。')
    turnover_file222,t222=receipt('turnover222')
    series222=t222['samples']
    require(t222['day']=='2026-12-23' and t222['historicalOnly'] and not t222['decisionUsable'] and not t222['verifiedLive']
            and len(series222)==len({x['sha256'] for x in series222})==7
            and [x['at'] for x in series222]==sorted({x['at'] for x in series222})
            and all(x['rows']==5583 and x['unavailable']==2320 and set(x['stats'])=={'szse','bse'}
                    and all(v['consistent']+v['different']==(360 if k=='bse' else 2903)
                            and not v['smallBoundary'] and v['within005']+len(v['boundary'])<=v['different']
                            for k,v in x['stats'].items()) for x in series222)
            and [sum(v[key] for x in series222 for v in x['stats'].values())
                 for key in ('consistent','different','within005')]==[20722,2119,1408]
            and sum(len(x['stats']['szse']['boundary']) for x in series222)==40
            and not any(x['stats']['bse']['boundary'] for x in series222),'MD23 历史逐股换手样本或边界记录不一致')
    for entry in result:
        if entry['id']=='MD23':
            entry.update(turnoverReplayProof=turnover_file222)
            entry['basis']+=' 12月23日午后7批深北22841条可复算，1408条微差无绝对阈值跨界，另40条跨界待核。'
    session_file225,s225=receipt('session225')
    manual_file226,manual226=receipt('session226')
    require(manual226['views']==[dict(v,manualReread=True) for v in s225['views']]
            and manual226['historicalSha256']==s225['historicalSha256']
            and manual226['isolated'] and not manual226['externalDelivery'],'自选手动读回与重载不一致')
    upgrade_file224,up224=receipt('upgrade224')
    require(up224['packages'][-1]['sha']==s225['commit']==fixes['rows'][14]['commit']
            and up224['packages'][-1]['sha256']=='baff6eafe9a10aab99f381937f963d3233d8fab9ba764a71c3e0e22329d6f192'
            and [v['checked'] for v in up224['views']]==[13,25,13,25] and not up224['completeForScope']
            and s225['isolated'] and s225['sessionAbortControl'] and not s225['externalDelivery']
            and [(v['width'],v['code'],v['items']) for v in s225['views']]==[(1440,'600884',1),(390,'600276',2)]
            and all(v['calls']==['POST','GET'] and v['saved'] and '请勿重复' in v['duplicate']
                    and '会话已失效' in v['expired'] for v in s225['views']),'跨视图重复写入控制、过期会话或升级样本不符')
    for entry in result:
        if entry['id'] in ('UI13','STATE07','STATE08'):
            entry.update(sessionWriteProof=session_file225,manualWatchProof=manual_file226)
            entry['basis']+=' 双宽隔离自选写入各一次，模拟同会话不同视图及撤权，原页手动重新读取、刷新与雷达读回一致。'
        if entry['id'] in ('REPORT14','SYS32','SYS49'):
            entry.update(upgrade224Proof=upgrade_file224)
    pressure_file229,stress=receipt('pressure229')
    file227,up227=receipt('upgrade227')
    file228,up228=receipt('upgrade228')
    require(stress['synthetic'] and not stress['brokerConnected'] and not stress['live'] and stress['inputsUnchanged']
            and stress['openingSell']==dict(locked=1000,oneTickInside=1000)
            and stress['buy']==dict(orders=1004,blocked=1003,filled=1,cash=0,repeatedFills=0)
            and up227['packages'][-1]['sha']==up228['packages'][0]['sha']==fixes['rows'][15]['commit']
            and up228['packages'][-1]['sha']==fixes['rows'][16]['commit']
            and up228['packages'][-1]['sha256']=='06dcfa8fd6e4331faf2ccdb1074d91d17f538df51b0fdbdd30fbb71ffe617f8c'
            and all(not r['completeForScope'] and [v['checked'] for v in r['views']]==[13,25,13,25] for r in (up227,up228)),
            '离线压力验证或候选运行包不匹配')
    for entry in result:
        if entry['id'] in ('12.a','13.a'):
            entry.update(limitPressureProof=pressure_file229)
            entry['basis']+=' 人工压力核对千笔触限拦截、参与量、滑点、剩余现金与续跑不重复。无真实排队依据。'
        if entry['id'] in ('REPORT14','SYS32','SYS49'):
            entry.update(upgrade227Proof=file227,upgrade228Proof=file228)
    market_file230,market230=receipt('radar230')
    _,previous213=receipt('radar213')
    paths230=market230['paths']
    require(not market230['live'] and not market230['pushCalls']
            and market230['at']==previous213['replayAt']==series222[-1]['at']+300000
            and market230['sha256']==series222[-1]['sha256']
            and [(p['role'],p['width']) for p in paths230]==[('edit',1440),('view',390)]
            and paths230[0]['codes']==paths230[1]['codes']
            and all(len(set(p['codes']))==len(p['codes'])==previous213['archivedRoots']==8
                and p['counts']==dict(batchAt=series222[-1]['at'],rising=688,falling=4831,flat=55,changeUnknown=9)
                and p['coverage']=={k:previous213['coverage'][k] for k in ('snapshotVersion','rosterSha256','processedListed','fullMarketCertified')}
                and '5583 / 5583' in p['label'] and '可交易数待核验' in p['label'] for p in paths230),
            '原行情与雷达往返、名册版本、报价批次或历史信号不一致')
    for entry in result:
        if entry['id'] in ('R01','R02'):
            entry.update(marketReturnProof=market_file230,queue213Proof=radar_file,
                         basis='12月23日14:30:35原件同批回放。编辑与观看均从雷达进入原行情总览，5583只名册版本一致。返回8只原信号无重复、无丢失，全部保持非当前。',
                         remainingCondition='仅复核新版入口复用与历史查阅。新信号、盘中时效及全策略进度另核。')
    ci_file231,ci231=receipt('ci231')
    require(ci231['commit']=='df83537ed943a36e0ff6f234bfa183a85b9fed10'
            and len(ci231['checks'])==len({v['id'] for v in ci231['checks']})==25
            and sum(c['conclusion']=='success' for c in ci231['checks'])==14
            and {c['name']:c['condition'] for c in ci231['checks'] if c['conclusion']=='skipped'}
                =={c['name']:c['condition'] for c in ci215['checks'] if c['conclusion']=='skipped'}
            and {a['id'] for a in ci231['artifacts']}=={17780829536,17780818937},
            '候选安装包或条件跳过与该次CI不符')
    for entry in result:
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(ci231Proof=ci_file231)
            entry['basis']+=' df83537e 14项通过，10项L4和1项合并历史跳过，保留安装包和一键包原件索引。'
    denial_file232,d232=receipt('maintenance232')
    require(d232['isolated'] and not d232['realAnomaly'] and not d232['pushCalls'] and d232['booksUnchanged']
            and d232['views']==[dict(width=w,requests=0,controls=0) for w in (1440,390)]
            and len(d232['denials'])==8 and {(v['account'],v['action'],v['role']) for v in d232['denials']}
                =={(a,k,r) for a in ('pool','pre') for k in ('repairPositions','archivePhantomTrades') for r in ('anonymous','view')}
            and all(v['status']==200 and v['locked'] and (v['readOnly'] is True and v['ok'] is False
                    if v['role']=='view' else v['needPassword'] and v['ok'] is None) for v in d232['denials']),
            '双模拟盘维护拒权与页面隔离不完整')
    for entry in result:
        if entry['id'] in ('FN038','FN039','UI13','STATE07'):
            entry.update(maintenanceDenialProof=denial_file232)
            entry['basis']+=' 双宽观看无维护控件或私账请求，双盘两个动作共8次拒权，版本与指纹未变。'
        if entry['id'] in ('FN038','FN039'):
            entry.update(remainingCondition='需脱敏的真实异常模拟盘历史副本及完整原流水，隔离核对操作前后与重启，不接入真实账户。')
    notice_file233,n233=receipt('notice233')
    require(n233['isolated'] and n233['localCallbacks']==1 and not n233['receiverConfirmed']
            and n233['externalMessages']==n233['foreignRows']==n233['duplicateReservations']==0
            and n233['states']==['unconfirmed','gateway-accepted']
            and n233['sha256']=='d3418d7c6b4dd99ab2b76a8aebef1578a3cdae7490515cdff616f3edd833e921','隔离通知防重或错期验证与实收边界不符')
    for entry in result:
        if entry['id'] in ('SYS23','SYS24','FLOW07'):
            entry.update(coldNoticeProof=notice_file233,
                         remainingCondition='需同一真实风险事件、收件身份及设备原始回执，既有脱敏原件优先，无授权不外发。')
            entry['basis']+=' 隔离计划关联观察与投递编号。跨进程超时与迟到回执均未重排，错期拒绝，非设备实收。'
    contention_file234,c234=receipt('contention234')
    sample234=c234['browser']
    require(c234['historicalOnly'] and c234['before']==mixed['inputs']['past']==483
            and c234['after']==mixed['inputs']['news']==486 and c234['reused']==3
            and c234['peer']==dict(readBlocked=True,writeBlocked=True,visibleFiles=484,radarHash=mixed['baseline']['radar']['hash'])
            and c234['pastHash']==mixed['baseline']['cutoff']['hash'] and c234['fullHash']==mixed['baseline']['news']['hash']
            and sample234['symbol']==mixed['inputs']['sample'] and sample234['asOf']<=mixed['inputs']['asOf']
            and sample234['lockControl'] and not sample234['live'] and not sample234['pushCalls']
            and sample234['views']==[dict(width=w,statuses=[200,422,200],oldTitleCleared=True) for w in (1440,390)],
            '新闻跨进程锁、雷达分离、旧截点或页面恢复证据不一致')
    for entry in result:
        if entry['id'] in ('SYS16','STR08','STATE06','STATE08'):
            entry.update(newsContentionProof=contention_file234)
            entry['basis']+=' 新闻末批写入期间跨进程拒读拒写，雷达694条摘要未变。双宽000560遇422清旧，原截点恢复。'
        if entry['id']=='SYS16':
            entry.update(remainingCondition='已核新闻写锁与雷达并行读，仍需其他存储的多写者竞争与跨窗口增长记录。')
    file235,signals235=receipt('signal235')
    upgrade235,up235=receipt('upgrade235')
    require(signals235['day']==mixed['inputs']['day'] and not signals235['live']
            and signals235['originalsEqual'] and len(signals235['totals'])==2
            and signals235['total']==mixed['inputs']['signals']==694
            and all(r['reused']+r['added']==694 for r in signals235['totals'])
            and all(sum(r[k] for r in signals235['totals'])==694 for k in ('reused','added'))
            and signals235['commit']==fixes['rows'][17]['commit']==up235['packages'][-1]['sha']
            and up235['packages'][-1]['sha256']=='5b8f5d0d107f0787268a9892238df7cd2a08ff5163d24a85a205fca2d2d5636b'
            and not up235['completeForScope'] and [v['checked'] for v in up235['views']]==[13,25,13,25],
            '雷达信号跨进程新增、复用与候选包不一致')
    for entry in result:
        if entry['id'] in ('SYS16','R08','SYS06','STATE04'):
            entry.update(signalContentionProof=file235)
            entry['basis']+=' 17股694条雷达历史原件，两进程并写，新增与复用各694，逐条一致。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade235Proof=upgrade235)
    file236,pwd236=receipt('password236')
    upgrade236,up236=receipt('upgrade236')
    require(pwd236['viewerDisabled'] and pwd236['isolated'] and not pwd236['externalDelivery']
            and pwd236['beforeBlockedRole']=='edit' and [v['width'] for v in pwd236['views']]==[1440,390]
            and all(v['roles']==['view'] and v['navigationCleared'] and v['viewPending']
                    and v['editorUnchanged'] for v in pwd236['views'])
            and pwd236['commit']==fixes['rows'][18]['commit']==up236['packages'][-1]['sha']
            and up236['packages'][-1]['sha256']=='9912eff6ed9d5cf0165369d76d925147bb0a88ccf4d03a01123ba05c06a87603'
            and not up236['completeForScope'] and [v['checked'] for v in up236['views']]==[13,25,13,25],
            '口令目标、实际账户回读或候选包不一致')
    for entry in result:
        if entry['id'] in ('UI04','UI13','STATE07'):
            entry.update(passwordRoleProof=file236)
            entry['basis']+=' C14两宽隔离服务实测只读口令变更、编辑口令保留与只读身份禁用。未验证真实验证码送达。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade236Proof=upgrade236)
    file237,device237=receipt('device237')
    upgrade237,up237=receipt('upgrade237')
    require(device237['isolated'] and not device237['externalDelivery']
            and [(v['width'],v['allowed'],v['revoked'],v['actions']) for v in device237['views']]==[
                (390,True,True,['pending-approve','revoke']),(1440,False,False,['pending-approve'])]
            and all(v['cancelNoWrite'] and v['readBack'] and v['pendingRecovered'] for v in device237['views'])
            and device237['commit']==fixes['rows'][19]['commit']==up237['packages'][-1]['sha']
            and up237['packages'][-1]['sha256']=='53017ed9013631d536e86cf17da1a4aa634ae1be3c0a5d8e5289e98a41342ea8'
            and not up237['completeForScope'] and [v['checked'] for v in up237['views']]==[13,25,13,25],
            '设备审批、撤销、回读或候选包不一致')
    for entry in result:
        if entry['id'] in ('UI13','STATE07','STATE08','STATE06'):
            entry.update(deviceActionProof=file237)
            entry['basis']+=' C15临时设备取消无写，审批列表中断后恢复，390批准和单台撤销后会话失效，1440拒绝。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade237Proof=upgrade237)
    file238,grant238=receipt('grant238')
    upgrade238,up238=receipt('upgrade238')
    require(grant238['isolated'] and not grant238['externalDelivery'] and grant238['invalidRolesRejected']
            and grant238['before']=={'requests':['edit'],'blocked':True}
            and [(v['width'],v['sessionRole']) for v in grant238['views']]==[(390,'view'),(1440,'edit')]
            and all(v['cancelNoWrite'] and v['cleared'] and v['secondRejected']
                    and v['requested']==[v['redeemed']]==[v['sessionRole']] for v in grant238['views'])
            and grant238['commit']==fixes['rows'][20]['commit']==up238['packages'][-1]['sha']
            and up238['packages'][-1]['sha256']=='c28135b5494e62c1bf77e6b801c70ce7fb757cae2607f8142e1b7c92c85f36aa'
            and not up238['completeForScope'] and [v['checked'] for v in up238['views']]==[13,25,13,25],
            '一次性授权身份、会话角色或候选包不一致')
    for entry in result:
        if entry['id'] in ('UI13','STATE07','UI04'):
            entry.update(grantRoleProof=file238)
            entry['basis']+=' C15修复只读误发编辑请求，两宽临时授权码签发、兑换、会话角色一致，重复兑换拒绝。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade238Proof=upgrade238)
    file239,logs239=receipt('logs239')
    upgrade239,up239=receipt('upgrade239')
    require(logs239['isolated'] and not logs239['externalDelivery']
            and logs239['readChecks']['viewerDenied'] and logs239['readChecks']['readCallsToPush']==0
            and logs239['before']=={'serverCount':6,'pageCount':4}
            and [v['width'] for v in logs239['views']]==[390,1440]
            and all(v['cleared'] and v['sentToday']==0 and v['initial']<v['filteredTotal']==v['recovered']
                    for v in logs239['views'])
            and logs239['commit']==fixes['rows'][21]['commit']==up239['packages'][-1]['sha']
            and up239['packages'][-1]['sha256']=='7c9a3915aa046c53596a6f638cca48c55189612bc1f747b6ca846ac7dad06e74'
            and not up239['completeForScope'] and [v['checked'] for v in up239['views']]==[13,25,13,25],
            '推送记录刷新、计数、恢复或候选包不一致')
    for entry in result:
        if entry['id'] in ('C07','C11','STATE05','STATE08','UI12'):
            entry.update(logRefreshProof=file239)
            entry['basis']+=' C07/C11两宽临时设备流水更新后切回全部、断网清旧、恢复逐行核对，外发0。未验证真实送达。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade239Proof=upgrade239)
    file240,scan240=receipt('radar240')
    upgrade240,up240=receipt('upgrade240')
    c240,h240=scan240['coverage'],scan240['hits']
    require(not scan240['live'] and not scan240['pushCalls'] and not scan240['archivedInputRoots']
            and c240['receivedAt']==1798005030870 and c240['rosterReceivedAt']<=c240['receivedAt']
            and c240['listed']==c240['processedListed']==c240['evaluatedListed']==5583
            and not c240['fullMarketCertified'] and not c240['canTrade']
            and len(h240)==7 and {code for code,v in h240.items() if v['sameBatch']}==
                {'000795','002101','002104','002191','002338','002519'}
            and all(v['quoteAt']<=v['receivedAt']<=c240['receivedAt']<=scan240['admittedAt']
                    <=v['discoveredAt']<=v['quoteAt']+15000 and v['rules'] for v in h240.values())
            and [(p['role'],p['width']) for p in scan240['paths']]==[('edit',1440),('view',390)]
            and all('处理中' in p['states'][0]['queue'] and '待处理已清空' in p['states'][-1]['queue']
                    and p['states'][-1]['levels']==[[5583,5583]]*2 and set(p['cards'])==set(h240)
                    and all(x['version']==c240['snapshotVersion'] for x in p['states'])
                    and all(any(rule in line and version in line for line in p['cards'][code])
                            for code,v in h240.items() for rule,version in v['rules'].items()) for p in scan240['paths'])
            and scan240['commit']==fixes['rows'][22]['commit']==up240['packages'][-1]['sha']
            and up240['packages'][-1]['sha256']=='40b8d84fbf76899a11dd5d82b16c09d736447a54fbfbbbd279ed70ca857d3b80'
            and not up240['completeForScope'] and [v['checked'] for v in up240['views']]==[13,25,13,25],
            '雷达空库回放、原行情联动、进度或候选包不一致')
    for entry in result:
        if entry['id'] in ('R03','R04','R07','R08','R09','R14','R15'):
            entry.update(radarDiscoveryProof=file240)
            entry['basis']=entry['basis'].replace('缺同批新信号联动，非盘中验收。','')+' 12月23日13:50:30原件，空信号库回放5583只。两宽同批处理中至清空，核七只股票的页面规则和版本，其中六只与历史同批首见，000573原先已出现。'
            if entry['id']=='R07':
                entry.update(remainingCondition='仅复核迁移后进度真实性。全策略认证、盘中实测及投递均未据此通过。',reviewWindow='已有历史原件及页面证据，可复核')
            else:
                entry.update(remainingCondition='待真实盘中同批队列、信号和日志现场核验。运行版本与历史版本分别保留。')
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade240Proof=upgrade240)
    ci_file241,ci241=receipt('ci241')
    panel_file241,panel241=receipt('queue241')
    require(ci241['commit']=='e52be6784827d61d4318732461df0f5f0a115256'
            and len(ci241['checks'])==25 and sum(x['conclusion']=='success' for x in ci241['checks'])==14
            and sum(x['conclusion']=='skipped' and bool(x['condition']) for x in ci241['checks'])==11
            and len({x['head'] for x in ci241['smokeRetries'] if x['second']=='success'})==13
            and not panel241['live'] and panel241['archiveProjection']
            and panel241['stamp']['snapshotVersion']==c240['snapshotVersion']
            and [p['width'] for p in panel241['panels']]==[1440,390]
            and all(p['queue']['version']==c240['snapshotVersion'] and p['queue']['logContainsBatch']
                    and p['queue']['levels']==[[5583,5583]]*2 for p in panel241['panels']),
            'CI、限流重试或新版盘中取证的离线验证不符')
    for entry in result:
        if entry['id'] in ('R03','R04','R07','R14','R15'):
            entry.update(queuePanelProof=panel_file241)
        if entry['id'] in ('REPORT14','SYS32','SYS49'):
            entry.update(ci241Proof=ci_file241)
            entry['basis']+=' e52be678 的25项远端检查14成功、11按条件跳过。此前13项逐提交冒烟因安装限流失败，重试成功。'
    file242,h242=receipt('history242')
    file243,a243=receipt('amount243')
    upgrade243,up243=receipt('upgrade243')
    ui243,dec243=a243['archive'],a243['decimal']
    require(set(h242['missingCodes'])==set(h242['listingDates'])==set(h200['remaining'])
            and all(h242['listingDates'].values()) and h242['downloaded']==0 and h242['retained']==2658
            and h242['shortListings']==[dict(code='301661',listedDate='2026-12-08',maxBars=11)]
            and h242['commit']==fixes['rows'][23]['commit']==up243['packages'][0]['sha']
            and a243['commit']==fixes['rows'][24]['commit']==up243['packages'][-1]['sha']
            and up243['packages'][-1]['sha256']=='ab3f750e1287ab408403957ea2f971c85a08b88b9439a7de811ec5fd517dcc38'
            and not up243['completeForScope'] and [v['checked'] for v in up243['views']]==[13,25,13,25]
            and a243['before']['matchedDigest']==a243['after']['matchedDigest']
            and a243['after']['snapshot']=='1a48c0815785a8ee0150ffb1'
            and a243['after']['counts']['evaluated']==2659 and a243['after']['counts']['invalidHistory']==0
            and ui243['snapshot']==dec243['snapshot']=='0e68cff9016f842566b44e8f'
            and ui243['counts']==dec243['counts'] and ui243['counts']['evaluated']==2653
            and not dec243['publishedMembershipMismatches'] and not ui243['live'] and not ui243['pushCalls']
            and [(v['width'],v['scores'],v['matches']) for v in ui243['views']]==[(1440,502,330),(390,502,330)]
            and all(v['compared']==282 for v in dec243['rankChecks']), '上市核验、半档收盘复算或升级记录不一致')
    for entry in result:
        if entry['id'] in ('MD18','C03','C20','STR01'):
            entry.update(amount243Proof=file243)
        if entry['id']=='MD18':
            entry.update(history242Proof=file242,basis='601988半档核验后，当晚原件复算2653，次日增量库独立复算2659。两批均保留原取证时点。',
                         remainingCondition='328只已查得上市日。301661截至当日最多11根。其余327只需合格历史或停牌等依据。')
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade243Proof=upgrade243)
    file244,m244=receipt('matrix244')
    require(m244['version']==a243['commit'] and m244['snapshot']==ui243['snapshot']
            and not m244['live'] and not m244['pushCalls'] and not m244['paper']['accountMutated']
            and m244['cards']==40 and len(m244['routes'])==68 and len(m244['fields'])==297
            and sum(s=='已读取' for s in m244['routes'].values())==58
            and sum(row[-1]=='ok' for row in m244['fields'])==225
            and ['C03','/api/v6/matches','completeForScope','invalid'] in m244['fields'],
            '冻结批页面取证版本、覆盖缺口或字段数变化')
    for entry in result:
        if entry['id'] in ('REPORT04','C03','C20','REPORT14'):
            entry.update(matrix244Proof=file244)
    require(controls247['checks']==checks96,'设置回执与原双宽正常及残缺回执对照不符')
    for entry in result:
        if entry['id'] in ('UI12','C07','C25','STATE05','STATE06','STATE08'):
            entry.update(policy247Proof=file247)
            entry['basis']+=' C07/C25 双宽隔离设置写前中断、丢回执、回读失败重载，版本与双卡核对，409保留并发值。'
        if entry['id']=='UI12':
            entry.update(paperRevisionProof=paper193_file,
                         reviewWindow='配置、巡检和回读回执已备，可复核',
                         remainingCondition='仅复核写入回执迁移，覆盖隔离双盘、持仓静音与风险巡检。真实外发、验证码和通道送达另按原号待验。')
    file248,chart248=receipt('ticks248')
    upgrade248,up248=receipt('upgrade248')
    period248,cache248=chart248['periods'],chart248['minutes']
    minute248=cache248['first']
    require(chart248['commit']==fixes['rows'][26]['commit']==up248['packages'][-1]['sha']
            and up248['packages'][-1]['sha256']=='6fd79b71d541d04017c260891f09b5ec7a98c0f4bcf55861fefa26e9f154766c'
            and not up248['completeForScope'] and [v['checked'] for v in up248['views']]==[13,25,13,25]
            and chart248['before'][-1]['right']>640 and period248['snapshot']==minute248['snapshot']
            and not period248['live'] and not minute248['live'] and minute248['rawHash']==minute104['rawHash']
            and minute248['rawReads']==1 and cache248['offlineRestart']==dict(minute248,rawReads=0)
            and len(cache248['unchangedFiles'])==2,'图表、分钟恢复或候选包版本不符')
    def inside248(ticks):
        return bool(ticks) and all(0<=t['left']<t['right']<=640 and t['bottom']<=250 for t in ticks) and all(
            a['right']<b['left'] for a,b in zip(ticks,ticks[1:]))
    for chart,original in ((period248,periods103),(minute248,minute104)):
        require(chart['day']==original['day'] and len(chart['results'])==2,'图表交易日或双宽分母不符')
        for current,prior in zip(chart['results'],original['results']):
            compared=json.loads(json.dumps(current))
            if 'weekTicks' in compared:require(inside248(compared.pop('weekTicks')),'周线刻度越界')
            for row in compared.get('checks',[]) + list(compared.get('periods',{}).values()):
                require(inside248(row.pop('ticks')),'日期或时间刻度越界')
            require(compared==prior,'图表点选量价或跳转与原件不符')
    for entry in result:
        if entry['id'] in ('UI03','STATE08'):
            entry.update(chart248Proof=file248)
            entry['basis']+=' 600276 双宽日周月年及四档分钟周期刻度、量价、月线重试和分钟恢复已核。并发查询一次超时原因待核。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade248Proof=upgrade248)
    file249,m249=receipt('match249')
    upgrade249,up249=receipt('upgrade249')
    require(m249['commit']==fixes['rows'][27]['commit']==up249['packages'][-1]['sha']
            and up249['packages'][-1]['sha256']=='32a02b4ea523133c7e74f8c651a883fc34985dd2f3379c55fdaa6db12afc75a1'
            and not up249['completeForScope'] and [v['checked'] for v in up249['views']]==[13,25,13,25]
            and m249['historicalOnly'] and not m249['allStrategies'] and m249['sameContent']
            and m249['concurrent']==dict(status='save-failed',checksum=False)
            and m249['acrossDay']==m249['afterRestart']=='snapshot-changed' and m249['staleWrite']=='superseded'
            and [(v['sourceSnapshot'],v['pages'],v['scanned'],v['matched'],v['signals']) for v in m249['batches']]
                ==[(period248['snapshot'],4,83,40,40),(ui243['snapshot'],33,2653,330,336)]
            and len(m249['searchFollowup']['runs'])==2 and m249['searchFollowup']['priorTimeoutUnresolved']
            and all([v['role'] for v in run]==['edit']*3+['view']*3 and
                    all(v['error'] is None and {r[0] for r in v['log'] if r[1]==200}==
                        {'/api/search','/api/analyze','/api/kline-marks','/api/kline'} for v in run)
                    for run in m249['searchFollowup']['runs']),'命中库并发、跨日游标、搜索响应或升级核对失败')
    for entry in result:
        if entry['id'] in ('SYS16','SYS42','STATE08'):
            entry.update(match249Proof=file249)
            entry['basis']+=' 六条件归档12月21和22日共370只，分37页核对，跨进程首次写入互斥，跨日及重启旧游标拒绝。'
            if entry['id']=='SYS42':
                entry['remainingCondition']='六条件库已核跨日和重启。仍需全策略原始命中库的各来源行、母数、版本和对应产品入口核验。'
        if entry['id'] in ('UI03','SYS49'):
            entry.update(searchFollowupProof=file249)
            entry['basis']+=' 两个隔离进程双宽12次搜索600276均取得行情分析与K线，原超时未归因。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade249Proof=upgrade249)
    file251,d251=receipt('device251')
    upgrade251,up251=receipt('upgrade251')
    require(d251['commit']==fixes['rows'][28]['commit']==up251['packages'][-1]['sha']
            and up251['packages'][-1]['sha256']=='4ccfed10ef83cef2e0d78deb4e016cae3d326cf611c9f47b111fc242804583d4'
            and not up251['completeForScope'] and [v['checked'] for v in up251['views']]==[13,25,13,25]
            and d251['isolated'] and not d251['externalDelivery'] and d251['tests']==15 and not d251['skipped']
            and [(v['width'],v['allowed'],v['actions']) for v in d251['views']]==
                [(390,True,['pending-approve','revoke']),(1440,False,['pending-approve'])]
            and all(all(v[k] for k in ('unknownOnPartial','staleActionsCleared','pendingRecovered',
                'confirmedEmpty','cancelNoWrite','readBack')) for v in d251['views']),'设备审批读回、断网恢复或升级核对失败')
    for entry in result:
        if entry['id'] in ('UI04','UI13','STATE02','STATE05','STATE08'):
            entry.update(device251Proof=file251)
            entry['basis']+=' 设备页两宽断开待批或设备读取后标明未确认，恢复回读核对批准、撤销及拒绝。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade251Proof=upgrade251)
    file252,c252=receipt('case252')
    upgrade252,up252=receipt('upgrade252')
    require(c252['commit']==fixes['rows'][29]['commit']==up252['packages'][-1]['sha']
            and up252['packages'][-1]['sha256']=='0fb588a6063d7638fbbb81738cfca0b5ff722286a055412ade468403082c0d1d'
            and not up252['completeForScope'] and [v['checked'] for v in up252['views']]==[13,25,13,25]
            and c252['tests']==114 and not c252['skipped'] and c252['before']['syntheticOnly'] and c252['after']['syntheticOnly']
            and c252['before']['rows'][0]['study']==0
            and [(r['scenario'],r['features'],r['study'],r['studyUnknown']) for r in c252['after']['rows']]==
                [('valid',1,1,0),('expired',0,0,1),('missing',0,0,1)]
            and c252['archive']['day']=='2026-12-23' and len({r['hash'] for r in c252['archive']['central']})==15
            and all(r['status']=='unavailable' and not r['selected'] and not r['controls'] for r in c252['archive']['central']),
            '四类案例核验或中央冻结依据不符')
    for entry in result:
        if entry['id']=='80.i':
            entry.update(case252Proof=file252,pickJournalProof=file88,
                basis='同批复核时间与归档转交已修。12月22日5批中央覆盖不全，23日15批中央均无选中及对照行，独立策略不能替代。',
                remainingCondition='缺完整中央冻结与选中、排除身份、预先声明的成功及漏选阈值和同期限真实后效。',
                reviewWindow='首个合格冻结的约定窗口成熟后，起点尚未确定')
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade252Proof=upgrade252)
    file253,l253=receipt('layout253')
    upgrade253,up253=receipt('upgrade253')
    nav253=l253['navigation']['results']
    require(l253['commit']==fixes['rows'][30]['commit']==up253['packages'][-1]['sha']
            and up253['packages'][-1]['sha256']=='8fefc44be913b81c3e0ee8299d131f02a752a13938e5dd25dd7e9c846ae6753b'
            and not up253['completeForScope'] and [v['checked'] for v in up253['views']]==[13,25,13,25]
            and len({x['head'] for x in l253['smokeRetries'] if x['second']=='success'})==12
            and l253['tests']==15 and not l253['skipped'] and not l253['notifications'] and not l253['navigation']['notifications']
            and [(v['role'],v['widths']) for v in l253['views']]==[('edit',[1440,390,1440]),('view',[390,1440,390])]
            and all(v['reads']==1 and v['samePanel'] and not v['errors'] and v['stamp'].startswith('部分未接通') for v in l253['views'])
            and [(v['role'],v['width'],sum(x['layout']['back'] for x in v['visited'])) for v in nav253]==[('edit',1440,0),('view',390,7)]
            and all(not v['errors'] and not v['unavailable'] and not v['blocked'] and not v['hiddenFocusable']
                    and [x['view'] for x in v['visited']]==[x['view'] for x in prior['visited']]
                    and all(not x['layout']['outside'] and x['layout']['overflow']<=1 for x in v['visited'])
                    for v,prior in zip(nav253,cold199['results'])),'双宽菜单、返回、雷达读数保留或升级不符')
    for entry in result:
        if entry['id'] in ('UI03','UI04'):
            entry.update(layout253Proof=file253)
            entry['basis']+=' 两宽各12页无整页横溢，移动抽屉七次返回。C38修复桌面隐藏，切宽保留同一读取区及部分缺项提示。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade253Proof=upgrade253,layout253Proof=file253)
    file254,s254=receipt('sector254')
    upgrade254,up254=receipt('upgrade254')
    ci254=s254['before']['checks']
    require(s254['commit']==fixes['rows'][31]['commit']==up254['packages'][-1]['sha']
            and up254['packages'][-1]['sha256']=='d77d869590827e2531fefb7090a54ad175833496351544d2c421980a7de2a482'
            and not up254['completeForScope'] and [v['checked'] for v in up254['views']]==[13,25,13,25]
            and s254['before']['commit']==up254['packages'][0]['sha'] and s254['before']['staleVisible']
            and len(ci254)==25 and sum(c['conclusion']=='success' for c in ci254)==14
            and sum(c['conclusion']=='skipped' and bool(c['condition']) for c in ci254)==11
            and s254['tests']==21 and not s254['skipped'] and not s254['notifications'] and s254['syntheticOnly']
            and [(v['role'],v['width']) for v in s254['views']]==[('edit',1440),('view',390)]
            and all(not v['staleVisible'] and all(v['cases'][k]==[] for k in ('wrong','missing','mismatch','staleRow','mock'))
                    and v['cases']['mixed']==v['cases']['sameDay']==[['测试',1.2,None,2]] for v in s254['views']),
            '板块日期隔离或升级回放证据不符')
    for entry in result:
        if entry['id'] in ('UI04','STATE02','STATE03','STATE04'):
            entry.update(sector254Proof=file254)
            entry['basis']+=' 双宽隔离核板块日期，旧日、缺日及模拟行不回填，同日涨跌幅与资金缺项分开处理。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade254Proof=upgrade254,sector254Proof=file254)
    file255,r255=receipt('radarAge255')
    upgrade255,up255=receipt('upgrade255')
    require(r255['commit']==fixes['rows'][32]['commit']==up255['packages'][-1]['sha']
            and up255['packages'][-1]['sha256']=='f5930f6dce2431952c24ae037a4e475a4138c88927d94950316b64a0b24a0cff'
            and not up255['completeForScope'] and [v['checked'] for v in up255['views']]==[13,25,13,25]
            and r255['before']==dict(commit=up255['packages'][0]['sha'],green=3)
            and r255['tests']==19 and not r255['skipped'] and not r255['notifications'] and not r255['writes']
            and r255['syntheticOnly'] and r255['width']==390 and r255['agesMs']==[15000,1000,15001]
            and [(v['step'],v['active']) for v in r255['steps']]==[
                ('boundary',[1,2]),('expired',[2]),('offline',[]),('failed',[]),('recover',[1,2])],
            '首页异动时效和恢复或升级回放不符')
    for entry in result:
        if entry['id'] in ('STATE03','STATE05','STATE06','STATE08'):
            entry.update(radarAge255Proof=file255)
            entry['basis']+=' 首页异动逐行跨15秒、断网、失败轮与恢复已隔离核对，未作盘中验收。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade255Proof=upgrade255)
    file256,p256=receipt('poolCheck256')
    ci256=p256['priorChecks']
    require(p256['commit']=='9b961b7fd3580cea5dc9d283908c492db445bda4' and p256['tests']==28
            and p256['prior']=='b8c2aefaa77cde588f9d77ca231483737b2c15c3'
            and len(ci256)==25 and sum(c['conclusion']=='success' for c in ci256)==14
            and sum(c['conclusion']=='skipped' and bool(c['condition']) for c in ci256)==11
            and not p256['live'] and not p256['physicalDevice'] and not p256['notifications']
            and p256['sourceSha256']==sampler['sourceSha256']
            and [x['width'] for x in p256['observations']]==[1440,1440,390,390]
            and all(x['missingReceipt'] and x['rows']==0 for x in p256['observations'][1::2]),
            '股票池重算取证来源或历史边界不符')
    for obs256,orig256 in zip(p256['observations'][::2],sampler['observations'][::2]):
        post256=obs256['postReceipt']
        require(obs256['missing']==obs256['rows']==obs256['baseOnly']==50 and obs256['reason']=='unverified'
                and post256['sameBatch'] and post256['sameCodes'] and len(post256['fieldComparisons'])==7
                and all(post256['fieldComparisons'].values()) and all(r['visible'] and r['current'] is None for r in post256['rows'])
                and [(r['code'],r['record']) for r in post256['rows']]==[(r['code'],r['record']) for r in orig256['postReceipt']['rendered']]
                and sorted((r['code'],r['record']) for r in post256['rows'])==sorted((r['code'],r['price']) for r in orig256['postReceipt']['records']),
                '两宽入选代码、价格、可见性或即时价缺项与原样本不符')
    for entry in result:
        if entry['id'] in ('FD182','FD191','FD200','FD209','FD229','FD238','UI13','STATE03','STATE04'):
            entry.update(poolCheck256Proof=file256)
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(checkRun256Proof=file256)
    file257,r257=receipt('move257')
    upgrade257,up257=receipt('upgrade257')
    require(r257['commit']==fixes['rows'][33]['commit']==up257['packages'][-1]['sha']
            and up257['packages'][-1]['sha256']=='1ed113bbea081e154e9a846514a43a20a50f4b862f4355a5856b727bf3049aae'
            and not up257['completeForScope'] and [v['checked'] for v in up257['views']]==[13,25,13,25]
            and r257['before']==dict(commit=up257['packages'][0]['sha'],failed=1)
            and r257['tests']==23 and not r257['skipped'] and not r257['notifications']
            and r257['syntheticOnly'] and [(v['role'],v['width']) for v in r257['views']]==[('edit',1440),('view',390)]
            and all(v[k] is True for v in r257['views'] for k in ('withdrawn','restored','boundaryIncluded','expiredBoth','historyRetained')),
            '异动轨迹撤回、到期与恢复或升级回放不符')
    for entry in result:
        if entry['id'] in ('EV11','STATE03','STATE08'):
            entry.update(move257Proof=file257)
            entry['basis']+=' 异动轨迹同日名单变化、报价到期和原件保留已隔离核对，未作盘中验收。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade257Proof=upgrade257)
    file258,r258=receipt('refresh258')
    upgrade258,up258=receipt('upgrade258')
    require(r258['commit']==fixes['rows'][34]['commit']==up258['packages'][-1]['sha']
            and up258['packages'][-1]['sha256']=='676521949f4985c7ad803fe909775e532bd0cde3a22335401c6ddb2fc87a0b1a'
            and not up258['completeForScope'] and [v['checked'] for v in up258['views']]==[13,25,13,25]
            and r258['before']==dict(commit=up258['packages'][0]['sha'],failed=1)
            and r258['tests']==26 and not r258['skipped'] and not r258['notifications']
            and r258['syntheticOnly'] and [(v['role'],v['width'],v['pool']) for v in r258['views']]==[
                (role,width,label) for role,width in [('edit',1440),('view',390)] for label in
                ['十四条件','全市场扫描','稳态上行','形态前沿','小阳线','趋势轨道','涨停图谱']+(['一进二','二进三','连板接力'] if role=='edit' else [])]
            and all(v['withdrawn'] is True and v['restored'] is True for v in r258['views']),
            '同日机会池撤回与恢复或升级回放不符')
    for entry in result:
        if entry['id'] in ('C03','STATE02','STATE08'):
            entry.update(refresh258Proof=file258)
            entry['basis']+=' 同日机会池撤回及恢复已隔离验证编辑10池、查看7池，未作真实入选或信号验收。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade258Proof=upgrade258)
    file259,r259=receipt('links259')
    upgrade259,up259=receipt('upgrade259')
    links259={'C20','C21','C22','C23','C24','C26','C39','C40'}|{f'C{i}' for i in range(27,36)}
    require(r259['commit']==fixes['rows'][35]['commit']==up259['packages'][-1]['sha']
            and up259['packages'][-1]['sha256']=='0441dbb97e8458245a6eecc328ed972081afc11997786648020c257d12c4deb4'
            and not up259['completeForScope'] and [v['checked'] for v in up259['views']]==[13,25,13,25]
            and r259['before']['commit']==up259['packages'][0]['sha'] and set(r259['before']['desktop'])==links259-{'C26'}
            and r259['tests']==15 and not r259['skipped'] and not r259['notifications']
            and r259['prototypeSha256']==ci196['prototypeSha256'] and r259['originalTargets']['C26']=='res:collect'
            and [(v['role'],v['width']) for v in r259['results']]==[('edit',1440),('view',390)]
            and all(v['index']==[f'C{i:02}' for i in range(1,41)] and set(v['index'])==set(r259['originalTargets'])
                    and sorted(v['visited'])==sorted(links259)==sorted(v['direct']) for v in r259['results']),
            '原目录编号、研究与高级分区直达或升级回放不符')
    for entry in result:
        if entry['id'] in ('UI03','C26'):
            entry.update(links259Proof=file259)
            entry['basis']+=' 两宽40编号比对、17个研究和高级卡片目录落点与C26菜单实点已核，未替代字段或采集验收。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade259Proof=upgrade259)
    file260,r260=receipt('catalog260')
    upgrade260,up260=receipt('upgrade260')
    require(r260['commit']==fixes['through']==fixes['rows'][-1]['commit']==up260['packages'][-1]['sha']
            and up260['packages'][-1]['sha256']=='a2306575154c146fccc79c7c99ac17e9fce7678f5158d48f553d672486ce4574'
            and not up260['completeForScope'] and [v['checked'] for v in up260['views']]==[13,25,13,25]
            and r260['before']==dict(commit=up260['packages'][0]['sha'],absent='C01')
            and r260['tests']==15 and not r260['skipped'] and not r260['notifications']
            and [(v['role'],v['width'],v['restricted']) for v in r260['results']]==[('edit',1440,[]),('view',390,['C37'])]
            and all(sorted(v['visited']+v['research']+v['restricted'])==v['ids']==sorted(r259['originalTargets'])
                    and sorted(v['research'])==sorted(links259) for v in r260['results']),
            '40卡目录、角色落点或升级回放不符')
    for entry in result:
        if entry['id'] in ('UI03','C37'):
            entry.update(catalog260Proof=file260)
            entry['basis']+=' 目录实点1440编辑40项、390查看39项及C37仅编辑限制。仅核入口，未推定数据或写链通过。'
        if entry['id'] in ('SYS32','SYS49','REPORT14'):
            entry.update(upgrade260Proof=upgrade260)
    signed_count=apply_signoffs(result,tasks)
    retention_file223,ret223=receipt('retention223')
    _,inv223=receipt('integration211')
    remaining223=[k for k in inv223['requiresFurtherEvidence'] if k not in {r['id'] for r in result if r['signed']}]
    require(ret223['original']==inv223['secondParent'] and ret223['current']=='365b7c2203864a2d4a8320141488ed6533639941'
            and ret223['paths']==141 and len(set(ret223['changedAfterIntegration']))==34
            and {r['file'] for r in ret223['modules']}=={p for group in inv223['actions'].values()
                 for p in group if p.startswith('V6_BO/src/') and p.endswith('.js')}
            and sum(r['original'] for r in ret223['modules'])==138
            and all(r['wasReachable'] and r['reachable'] and not r['missing'] and r['importers'] for r in ret223['modules'])
            and ret223['oldRoutes']==156 and ret223['currentRoutes']==158 and not ret223['removedComparisons'],
            '#1148 原路径、模块入口或显式路由判断缺失')
    for entry in result:
        if entry['id'] in ('REPORT11','SYS50'):
            entry.update(retentionProof=retention_file223,
                         basis='#1148 保留141路径，22模块138导出和156个显式路由判断静态可追踪。未推断业务等价。',
                         remainingCondition='对照迁移后34条变更路径与业务实证。原14个补证编号尚未签收：'+'、'.join(remaining223)+'。')
    # Conditions are instructions for the next evidence collection, never pass flags.
    next_checks = {
        'MD01':'逐路对照 126-sources.csv 与供应商原条款，注明允许场景、额度、留存和再分发限制，未明不启用。',
        'MD02':'按交易所、证券类型抽取同日原报文，核实际字段、单位、证券身份和不支持的范围。',
        'MD03':'按源保留请求起止、退避、成功及连续失败计数，按同一采集窗口复算频率和成功率。',
        'MD07':'取自然主源失败与备用返回的同股两次原报价，核切换、恢复时均未覆盖更新版本。',
        'MD08':'追溯主源与校验源的原始上游，排除同源转发，按同股同刻最小报价单位核价并保留冲突。',
        'MD17':'从原条款明确允许的免费渠道选缺失字段，按原采集限额留小样本，对照原接口验证单位和延迟。',
        'MD18':'逐股比对交易日历与已有日线，先分离停牌和未上市日，仅在来源限制解除后补缺页，复扫比较实评分母。',
        'MD23':'补沪市有效股本与盘中变更时点，核对深市40条跨界分母及五日均值，不据阈值变化推断命中。',
        'MD25':'同一交易日保存行业成分、指数与涨停池原件，对照 C17、C38 和复盘页的代码、分母及时间。',
        'MD30':'跨过原报价 10 分钟和午休边界，核排名和初筛撤回，再核定向复取至发布不超过 15 秒。',
        'SYS06':'同一信号记录原报价、规则版本、命中与排除、风险判据及通知决策，核对只读复查可重现原判断。',
        'SYS10':'在研究队列提交和落盘之间中断隔离进程，重启后核任务游标、未决记录和幂等键，查漏做与重做。',
        'SYS11':'隔离实例关闭两个浏览器，按自然周期核后台扫描、跟踪与复盘落盘，再开双端核版本与时间。',
        'SYS14':'隔离注入通知失败、队列积压与资源不足，查本地告警、退避和恢复，禁止外发。',
        'SYS22':'在可安全断电的隔离设备分写入阶段验证，重启核各存储日志、原件摘要和业务回读，进程中断单列。',
        'SYS23':'由隔离实例恢复通知队列，核收件身份、幂等键、重启前后未决补偿和重复抑制，禁止真实发送。',
        'SYS24':'按同一流水号对账网关受理、失败、未知与接收端原始回执，缺实收只记未知。外发须另获授权。',
        'SYS31':'跨交易窗口记录网络、存储、缓存、队列和历史目录增量，对照故障前后延迟及恢复时间。',
        'SYS40':'逐笔比对冻结规则、样本原件、首次可知时间和注册时点，事后补入的样本不得用于事前验证。',
        'SYS42':'跨日逐页核多策略原始命中、去重键与分母，旧游标跨快照必须拒绝，刷新从新批第一页开始。',
        'SYS47':'用私有 HTTPS 入口核移动窄屏登录、刷新、权限和重连，保存零新增费用依据，单列实机豁免范围。',
        'EV05':'风险提示逐笔反查原始报价、来源、计算时钟和策略版本，触发阈值两侧复算并核展示。',
        'EV06':'按复盘截点导出原行，逐值核对图表、结论与复权基准，撤回后到数据再比较差异。',
        'EV15':'同股关联公告、政策、新闻及资金原件，核首次可知时间与修订沿革，截点之后不得入选。',
        'UI03':'以冻结原型为基准，按原卡路径核两宽布局、交互、图表与返回状态，保存差异及影响。',
        'UI04':'在新私有目录逐模块核首次打开与缺数据页，排除演示、占位行情和未经授权写入。',
        'UI12':'从 C07 到 C11、C25 在隔离配置核保存、拒权、失败回滚与刷新回读，不调用真实发送。',
        'UI13':'按 post-open.csv 的原编号与接口补编辑写入、查看拒绝、重复点击和重启回读。已签收位置不重做，禁止真实外发与交易。',
        'FLOW07':'按风险事件 ID 关联通知决策、收件身份及去重键；仅核已有回执，涉及实际外发须另获授权。',
        'REPORT01':'汇总十二层调用入口、数据契约、复用分支与异常隔离结果，逐条定位未覆盖原编号。',
        'REPORT03':'按同一提交逐行回查原页面与字段、写入和正式记录，清单不代替卡片验收。',
        'REPORT12':'按 repairs.csv 复核本轮修复与原件，不据此签收关联业务。',
        'REPORT13':'对本提交导出的未签收编号、状态、阻断、复验路径和证据链接做独立核对，不合并跨版本结果。',
    }
    for idx,action in enumerate((
        '沿同一业务标识从真实输入核到卡片结果与证据时间',
        '撤去单项必要输入，核下游未判定且其他股票继续处理',
        '跨报价时效和交易段，核下游撤回旧判断并保留历史标签',
        '保留两份矛盾原件，核异常隔离与同批无关证券继续处理',
        '断网后核旧快照标记、写操作限制和重连后的权威回读',
        '逐依赖注入超时、错误码和坏回包，核独立模块继续读取',
        '撤销会话及降权后核私有数据清理、迟到响应丢弃和写入拒绝',
        '从失败、断网和撤权状态恢复，核重新授权、同批回读与无重复写入',
    ),1):
        next_checks[f'STATE{idx:02d}']=action+'。按实际市场、策略、风险、模拟盘与研究入口留存双宽操作及原响应。'
    quant_file,quant23=receipt('quant-post-20261223')
    require(quant23['reportSHA256']==pm23['reportSHA256'] and quant23['instantVerified'] is False
            and [b['count'] for b in quant23['batches']]==[255,232,242]
            and len({b['version'] for b in quant23['batches']})==3
            and all(b['width']==390 and b['rows']==50 and set(b['fields'])==
                    set('count boardFallback marketFrozen snapshotRetained freezeUnavailable snapshotDay note'.split())
                    for b in quant23['batches']),'量化 POST 单宽原件不一致')
    # Earliest evidence windows, not acceptance dates or commitments.
    watch_23=set('C12 FD104 FD116 FD179 FD187 FD188 FD189 FD190 FD192 FD193 FD194 FD195 FD205 FD206 FD207 FD208 FD212 MD07 MD13 MD30 MD36 RT015 POOL04 POOL22 SYS11'.split())
    for entry in result:
        if entry['signed']:continue
        key=entry['id']
        if key in watch_23 and entry['state']!=5:
            entry['reviewWindow']='下一实际交易窗口，须出现合格真实批次或事件，未触发则顺延'
        if key in {f'FD{i}' for i in range(187,196)}:
            entry.update(quantPostProof=quant_file,reviewWindow='下一真实连续交易窗口')
            if key!='FD191':
                entry.update(basis='12月23日午后三批量化主动重算，390视口共150行来源、报价时刻、记录价、原因及七字段与同批原件相符。仅基础研究。',
                             remainingCondition='补同一自然盘中批次的双端逐值验证。单页改宽仅补布局证据，不代替双端或即时价。')
        if key=='RT015':entry['reviewWindow']='原盘中恢复回执已取得，可复核'
        if key=='SYS10':
            entry['remainingCondition']='已验证600884隔离中断续跑。待真实触发及跨队列中断时游标、幂等键和待办一致性核对。'
        if key=='SYS11':
            entry.update(reviewWindow='下一真实交易日下午14:42前进入原守候，观察至复盘落盘或16:00',
                         remainingCondition='原隔离守候启用 --sys11，核双端关闭后原服务扫描、跟踪、复盘和重开双端版本。')
        if key=='UI13':
            entry.update(paperRevisionProof=paper193_file,openPostIndex='post-open.csv',
                         basis=entry['basis'].removeprefix('原代码完整待集成 ').strip()+' 模拟盘本金调整、重置、改本金并清空已核对连续版本、双账隔离、旧请求拒绝及390丢失回执回读。其余写入按原清单继续。')
        if key=='REVIEW12':
            entry['remainingCondition']='已拦截矛盾及不合法日期。仍需同日完整来源、正式冻结计划及下一交易日历史留档逐值验证。'
        if key in ('SYS01','SYS02'):
            entry['reviewWindow']='下一交易日零时、盘前及开盘取证，休市分支另需真实休市窗口'
        if key=='ACT14':
            entry['reviewWindow']='最早 2026-12-26 周六，需前一交易日真实信号'
        if key in next_checks:
            entry.setdefault('remainingCondition',next_checks[key])
        if entry['basis']=='原代码完整待集成':
            historical=tasks[key]['历史结论或独立补证'] or tasks[key]['证据或现状']
            if historical:entry['basis']='原台账留证（待集成复核） · '+historical
    candidate_count=sum(not t['signed'] and t['state']==1 for t in result)
    exclusive={'正式签收':signed_count,'候选完成':candidate_count,
               **{s:counts[s] for s in STATES[1:]}}
    require(sum(exclusive.values())==1229 and signed_count+candidate_count==counts[STATES[0]],'状态未互斥')
    return dict(source='fayo-168-20261217/items.csv', proof=proof, signed=signed_count, total=1229,
                signoffBatches=SIGNOFFS, exclusiveCounts=exclusive,
                candidateReview=review84_file,
                intradayReview=['MD14','MD15','MD16','MD24','MD36','ACT13','FD182','FD191','FD200','FD209','FD229'],
                states={i: s for i, s in enumerate(STATES, 1)}, counts=counts,
                remainingByModule=pending, candidateRun=fresh_totals, latestArchivePass=isolated_pass, candidateVerified=candidate_count, totals=totals, tasks=result)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true')
    result = build()
    if parser.parse_args().write:
        TARGET.write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
    else:
        require(json.loads(TARGET.read_text(encoding='utf8')) == json.loads(json.dumps(result)), '台账不同步')
    print(result['exclusiveCounts'], result['totals'])
