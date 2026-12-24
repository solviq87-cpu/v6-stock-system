"""Export one committed #1149 snapshot, including the original reference crosswalk."""
import argparse
import collections
import csv
import io
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[2]
DOCS = 'docs/validation/'
ORIGINAL = 'fayo-168-20261217/'


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def source_review(read, registry):
    # Separate original evidence, same-upstream observations and later route-specific
    # measurements. Do not infer independent coverage from SDK registration counts.
    raw = read(ORIGINAL+'source-review.csv')
    rows = list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
    sources = {s['id']:s for s in registry['sources']}
    require(len(rows)==len({r['登记ID'] for r in rows})==len(registry['sources'])==len(sources)==126
            and sources.keys()=={r['登记ID'] for r in rows}, '数据源清单不唯一或缺项')
    require(all(registry[k] is False for k in ('productionEntitlementGranted','autoEnableNewProviders','defaultCanTrade')),
            '源登记用途边界已变，需重新核对')
    quality = json.loads(read('fayo-1149-focus-quality.json'))
    sample = {}
    for item in quality['rows']:
        key = item['provider']
        r = item['receipt']
        require(r==sample.setdefault(key,r),'双宽读取的同批质量回执不一致')
    require(quality['live'] is False and set(sample)=={'tencent','eastmoney'} and
            len({r['asOf'] for r in sample.values()})==1 and all(r['batches']==1 and r['requested']==3
            and r['inWindow']==0 for r in sample.values()) and sample['tencent']['staleAtReceipt']==3
            and sample['eastmoney']['unavailable']==3,'重点报价成功、过期与不可用分母不符')
    close = json.loads(read('fayo-1149-bundle164.json'))['historicalOnly']
    c = close['counts']
    require(c['observed']+c['unobserved']==c['roster']==5582 and c['observed']==5577 and
            close['market']['source']=='腾讯收盘行情 · 新浪名册','收盘覆盖证据变化')
    retry = {
        'credentials-required':'仅在已有账户授权和零额外费用额度明确后按登记字段核对，未授权保持停用',
        'client-required':'核对已授权客户端、市场权限和本地连接，未具备条件保持停用',
        'permission-review':'按登记用途核对条款、展示和存储权限，优先核对已有原件，未明确前不扩大调用',
        'guarded-research':'仅在原研究范围按原时点回查，补齐来源与独立复算后再评估',
        'registered-only':'仅保留登记，按原适配范围核实接口、免费额度和授权，不自动启用',
    }
    failed = {'eastmoney-stock-flow','eastmoney','sina','baostock','mootdx','eastmoney-public-history'}
    related = {'nbs','sse-disclosure','szse-disclosure','bse-disclosure','cninfo'}
    evidence = set('eastmoney-financials tencent tencent-global efinance akshare-em-daily akshare-em-minute akshare-sina-minute easyquotation-sina bse-calendar worldbank ecb szse-fund efinance-fund us-treasury-yield-curve'.split())
    require({r['登记ID'] for r in rows if r['实际结果']!='未验证'}==failed|related|evidence|{'tushare'},'原始来源证据变化')
    for r in rows:
        k = r['登记ID']
        s = sources[k]
        require(all(r[col]==s[field] for col,field in [('类型','dataClass'),('市场','market'),
            ('访问登记','access'),('上游组（非独立认证）','upstreamGroup')]),'原始来源身份不符 '+k)
        scope = ('历史取样有返回' if k in evidence else '原请求失败或无返回' if k in failed else
                 '部分范围或关联原件' if k in related else '仅文档' if k=='tushare' else '无匹配回执')
        action = retry[s['access']]
        if k in failed:
            action+='。保留原失败，服务或权限恢复后再以相同口径核对缺项'
        elif k in related:
            action+='。按登记端点逐项对照字段和时点，关联原件不替代原接口'
        elif k in evidence:
            action+='。对照原样本范围、缺失行和跨时段连续性，不外推长期可用'
        extra,proof='',''
        if k in sample:
            q=sample[k]
            extra=f"重点报价回执 {q['asOf']}，请求 {q['requested']}，有效窗口 {q['inWindow']}，到达已过期 {q['staleAtReceipt']}，不可用 {q['unavailable']}。非盘中认证。"
            proof='fayo-1149-focus-quality.json'
        if k in ('tencent','sina'):
            extra+=f"另批 {close['day']} {close['snapshotId']}，新浪名册 {c['roster']}，腾讯观察 {c['observed']}，缺报价 {c['unobserved']}。新浪仅供名册。"
            proof+=('、' if proof else '')+'fayo-1149-bundle164.json'
        if k=='eastmoney-stock-flow':
            action+='。只补同源同统计口径的原始资金时间与单位，不以报价时间替代'
        yield [k,scope,r['市场'],r['类型'],r['上游组（非独立认证）'],r['适配阶段'],s['access'],
               r['证据分类'],r['证据日期'],r['证实返回字段'],r['实测覆盖或样本'],r['实际结果'],r['回执局限'],
               extra,proof,r['使用限制及鉴权'],r['收费及免费额度'],r['已查限制与替代'],action,r['原证据位置']]


def evidence_names(value):
    """Keep all ledger-linked receipts, including list and mapping values."""
    if isinstance(value, dict):
        for child in value.values():
            yield from evidence_names(child)
    elif isinstance(value, list):
        for child in value:
            yield from evidence_names(child)
    elif isinstance(value, str) and value.startswith('fayo-1149-') and value.endswith('.json'):
        yield value


def card_checks(ledger, tasks, meta, latest):
    reference = ledger['latestArchivePass']
    require(all(latest[k]==reference[k] for k in ('code','day','snapshot','scope','totals'))
            and latest['cards']==40, '单轮证据归属不符')
    observed = {(card,path,key):state for card,path,key,state in latest['fields']}
    require(len(observed)==len(latest['fields'])==297, '单轮字段缺失或重复')
    reads, writes, routes = {}, {}, {}
    for k,t in tasks.items():
        title=meta[k]['独立验收对象']
        if 'read' in t:
            path=title.split()[0]
            require(path not in routes and path in latest['routes'], '接口范围错误 '+k)
            routes[path]=k
        if not k.startswith('FD'):
            continue
        scope,method,path,key=title.split()
        cards=scope.split('、')
        require(method in ('GET','POST') and all(c in tasks for c in cards)
                and set(t.get('fields',{}))==(set(cards) if method=='GET' else set()), '字段归属不符 '+k)
        index=reads if method=='GET' else writes
        for card in cards:
            location=(card,path,key)
            require(location not in index,'字段位置重复 '+k)
            index[location]=k
    require(reads.keys()==observed.keys() and routes.keys()==latest['routes'].keys()
            and len(routes)==68 and len(set(writes.values()))==87 and len(writes)==118,'原卡片契约位置不完整')
    require(sum(v=='ok' for v in observed.values())==latest['totals']['exactFields']
            and sum(v=='已读取' for v in latest['routes'].values())==latest['totals']['read'],'单轮合计不符')
    lost={(path,card,reads[card,path,key],value) for (card,path,key),value in observed.items()
          if value!='ok' and tasks[reads[card,path,key]]['fields'][card]=='ok'}
    require(lost=={(path,*v) for path,rows in reference['previouslyExactNowUnavailable'].items() for v in rows}
            and {path for path,k in routes.items() if tasks[k]['read']=='已读取' and latest['routes'][path]!='已读取'}
            ==set(reference['previouslyReadNowUnavailable']), '单轮与累计差异未对齐')
    return {(k,card):observed[card,path,key] for (card,path,key),k in reads.items()},writes


def scan_report(read, save, sources):
    from datetime import datetime, timezone, timedelta
    zone=timezone(timedelta(hours=8))
    def clock(ms):
        return datetime.fromtimestamp(ms/1000,zone).isoformat(timespec='milliseconds')
    rows=[]
    roster=None
    versions=set()
    for source in sources:
        record=json.loads(read(source))
        for version in record['versions']:
            a=version['sample']
            b,q,l,inputs=a['base10m'],a['rosterQuality'],a['listings'],a['baseInputs']
            saved=version['storage']
            expected=l['expected']
            identity=(l['day'],a['rosterSha256'],expected)
            if roster is None:roster=identity
            require(identity==roster and expected>0 and l['covered']+l['missing']==expected
                    and q['absent']+q['duplicate']==l['missing'] and not q['conflict'] and not q['outside']
                    and b['eligible']+b['expired']+b['unverified']==expected and b['maxAgeMs']==600000
                    and b['checkedAt']==a['publishedAt'] and a['cadence']['instantMaxAgeMs']==15000
                    and q['usableTime']+q['beforeReceipt']+q['afterReceipt']+q['unclassified']==l['covered']
                    and inputs['sameRound']==inputs['complete']+inputs['missingSpeed']==l['covered']
                    and saved['persistedVersion']==saved['consumerVersion']==a['snapshotVersion']
                    and saved['acceptedRows']==l['covered'] and a['snapshotVersion'] not in versions,
                    '扫描范围、时效或原始批次不符')
            versions.add(a['snapshotVersion'])
            first=a['batches'][0]
            require(first['provider']=='eastmoney' and
                    ((first['outcome']=='circuit-held' and a.get('primarySkipped') and b['backupRecovered'] is None)
                     or (first['outcome']=='failed' and b['backupRecovered']==b['eligible'])),
                    '主源未派发不能认定为净救回')
            rows.append([clock(a['startedAt']),clock(a['publishedAt']),a['cadence']['elapsedMs'],expected,
                         l['covered'],l['missing'],q['outside'],q['conflict'],b['eligible'],f"{100*b['eligible']/expected:.2f}%",
                         b['expired'],b['unverified'],q['usableTime'],q['beforeReceipt'],q['afterReceipt'],q['unclassified'],
                         inputs['missingSpeed'],inputs['complete'],'未核实',first['outcome'],
                         b['backupRecovered'] if b['backupRecovered'] is not None else '未派发，未知',
                         '、'.join(sorted({t['outcome'] for t in a['batches'] if t['provider']=='tencent'})),
                         a['rosterSha256'],a['snapshotVersion'],version['sha256'],source])
    require(rows,'无自然盘原件')
    save('scan-coverage.csv','开始（北京）|发布（北京）|耗时毫秒|原名册|收到|缺失|名册外|冲突|10分钟有效|10分钟有效占名册|10分钟过期|10分钟未核|发布时15秒内（诊断）|收到已超15秒|收到后至发布超15秒|超时未归因|缺涨速|异动初筛输入齐全|全策略完成覆盖|东财状态|备用净救回（10分钟）|腾讯状态|名册摘要|消费与落盘版本|原始快照摘要|证据原件',sorted(rows))


def export(out, sha=None):
    if sha is None:
        sha = git('rev-parse', 'HEAD').decode().strip()
    # Resolve the snapshot once. The same evidence is often used by many batches.
    names = [name for name in git('ls-tree','--name-only',sha+':'+DOCS.rstrip('/')).decode().splitlines()
             if name.startswith('fayo-1149-') and name.endswith('.json')]
    refs = ''.join(sha+':'+DOCS+name+'\n' for name in names)
    stream = io.BytesIO(subprocess.check_output(['git','cat-file','--batch'],cwd=ROOT,input=refs.encode()))
    snapshots = {}
    for name in names:
        _,kind,size = stream.readline().split()
        require(kind==b'blob','证据不是文件 '+name)
        snapshots[name] = stream.read(int(size))
        require(stream.read(1)==b'\n','读取证据不完整 '+name)
    require(not stream.read(1),'提交原件集合不符')

    def read(name):
        if name in snapshots:
            return snapshots[name]
        return git('show', sha+':'+DOCS+name)

    def table(name):
        return list(csv.DictReader(io.StringIO(read(ORIGINAL+name).decode('utf-8-sig'))))

    def save(name, header, rows):
        with (out/name).open('w', encoding='utf-8-sig', newline='') as stream:
            writer = csv.writer(stream)
            writer.writerow(header.split('|'))
            for row in rows:
                writer.writerow(["'"+v if isinstance(v,str) and v.lstrip().startswith(('=','+','-','@')) else v for v in row])

    ledger = json.loads(read('fayo-1149-development.json'))
    tasks = {t['id']:t for t in ledger['tasks']}
    originals = table('items.csv')
    meta = {r['编号']:r for r in originals}
    baseline = {r['id']:r for r in json.loads(read('fayo-1149-external-conditions.json'))['rows']}
    reviewed = {r['id']:r for r in json.loads(read('fayo-1149-external-review.json'))['rows']}
    require(len(baseline)==64 and baseline.keys()==reviewed.keys(),'外部复核原编号范围异常')
    external = {k:dict(baseline[k],outstanding=v['previousGap'],requiredAuthorization=v['need'])
                for k,v in reviewed.items() if v['state']==5}
    require(tasks.keys()==meta.keys() and len(meta)==len(originals)==len(ledger['tasks'])==1229, '原编号范围异常')
    decisions={}
    for name,expected in ledger['signoffBatches'].items():
        raw=read(name)
        require(hashlib.sha256(raw).hexdigest()==expected,'签收批次摘要错误')
        batch=json.loads(raw)
        for key,digest in batch['evidenceSHA256'].items():
            require(hashlib.sha256(read(key)).hexdigest()==digest,'签收证据变化 '+key)
        for row in batch['items']:
            k=row['id']
            require(k not in decisions and tasks[k].get('signoff')==name and tasks[k]['signed']
                    and tasks[k]['state']==1 and meta[k]['独立验收对象']==row['subject'],'签收记录不匹配 '+k)
            decisions[k]=[k,batch['batch'],row['group'],row['subject'],row['decision'],row['finding'],
                row.get('exception',''),batch['reviewedAt'],batch['reviewer'],batch['authorization'],
                batch['reviewedCommit'],name,'、'.join(row['evidence'])]
    require(sum(t['signed'] for t in tasks.values())==ledger['signed']==453+len(decisions), '签收数异常')
    save('formal-signoffs.csv','原编号|批次|组别|验收对象|决定|依据|例外|签收时刻|执行者|授权|核对版本|批次文件|证据',decisions.values())
    require({k for k,t in tasks.items() if t['state']==5}==external.keys(), '外部阻断不一致')

    pass_file=ledger['latestArchivePass']['proof']
    latest=json.loads(read(pass_file))
    observed,writes=card_checks(ledger,tasks,meta,latest)
    def status(k):
        return ledger['states'][str(tasks[k]['state'])]

    def exclusive(k):
        t=tasks[k]
        return '正式签收' if t['signed'] else '候选完成' if t['state']==1 else status(k)
    proofs={}
    for k,t in tasks.items():
        names=list(evidence_names(t))
        if k in external:
            names.append('fayo-1149-external-conditions.json')
        if k in decisions:
            names.extend(decisions[k][-1].split('、'))
        proofs[k]=list(dict.fromkeys(names))
    def links(k):
        return '、'.join(proofs[k])
    require(collections.Counter(map(exclusive,tasks))==ledger['exclusiveCounts'],'互斥状态不符')

    # Keep the old review as a historical snapshot and filter it by current status.
    prior={r['编号']:r for r in csv.DictReader(io.StringIO(read('fayo-1149-acceptance-01.csv').decode('utf-8-sig')))}
    review=[]
    for k,t in tasks.items():
        if t['signed'] or t['state']!=1:
            continue
        old=prior.get(k,{})
        gap=old.get('首要结论','待核对当前证据')
        if gap=='已满足正式签收条件':
            gap='待复核'
        proof=links(k)
        review.append([k,meta[k]['执行模块'],meta[k]['独立验收对象'],gap,
                       old.get('评审依据或下一动作','按原验收对象逐项核实'),proof,t['basis']])
    require(len(review)==ledger['candidateVerified'],'候选范围错误')
    save('candidate-review.csv','原编号|模块|原验收对象|上次评审首要缺口|上次建议|当前证据|当前开发依据',
         sorted(review,key=lambda r:(r[1],r[3],r[0])))

    require(collections.Counter(map(status,tasks))==ledger['counts'], '状态分布异常')
    mapping, reverse = [], collections.defaultdict(list)
    for ref in table('overlaps.csv'):
        for k in ref['归入编号'].split(','):
            reverse[k].append(ref['引用'])
            mapping.append([ref['引用'],ref['原要求'],ref['原因'],k,meta[k]['来源'],status(k),
                            tasks[k].get('proof',meta[k]['代码或证据入口']),tasks[k].get('reviewProof','')])
    require(len(mapping)==211 and len(reverse)==167 and all(
        t.get('references',[])==reverse.get(k,[]) for k,t in tasks.items()), '原归并表与逆向索引不符')
    save('168-references.csv','原引用|原要求|归并原因|原编号|归入来源|候选状态|依据|补充证据',mapping)
    # Record evidence commits separately from the export SHA and the time
    # of observation. A revision to an archive is not a fresh market event.
    evidence_commits={}
    for line in git('log','--first-parent',sha,'--format=@%H %cI','--name-only','--',DOCS+'fayo-1149-*.json').decode().splitlines():
        if line.startswith('@'):
            commit=line[1:]
        elif line.startswith(DOCS):
            evidence_commits.setdefault(line[len(DOCS):],commit)
    def followup(k,t,source,ex):
        if k in decisions:
            return decisions[k][5],'关联功能变更或反馈问题后'
        if t['signed']:
            return '原正式签收保留','关联功能变更后'
        if t['state']==1:
            return t['basis'],'统一回归或原依赖变更后'
        if ex:
            return ex['outstanding'],'取得所列授权或外部资料后'
        routes={
            'RT004':('原始集合竞价信号与当日归档','归档可回查后复验竞价复盘'),
            'RT024':('实时确认且观察期已满的融合样本','样本成熟并通过时点核对后'),
            'RT052':('有明确策略归属的原始候选记录','候选归因可追溯后复验分组统计'),
            'RT075':('已授权本地模型与首次可知时间明确的私有历史','模型与历史就绪后复验读写及恢复'),
            'RT091':('风险工作台未判定项的原始风险证据','对应风险输入齐备后复验工作台'),
        }
        if k in routes:
            return routes[k]
        if k=='SYS22':
            return '独立断电试验设备与可恢复存储副本','取得隔离试验条件后'
        if k=='MD12':
            return '自然发生的同源行情更正与同刻回包','真实行情出现可对照更正时'
        if k=='SYS30':
            return '授权设备连续运行、双身份分页及进程资源采样','完整连续观察窗口结束后'
        dependency=' · '.join(filter(None,[source['关联路径'],source['未完动作或边界'],'、'.join(t.get('checks',[]))]))
        if t['state']==3:
            return dependency or t['basis'],'既定自然交易时段，按原号实测'
        return dependency or source['独立验收对象'],('对应模块接入原页面及服务后' if t['state']==2 else '公共依赖补齐并完成该模块开发后')
    rows, routes, fields, cards = [], [], [], []
    for k,t in tasks.items():
        source, ex = meta[k], external.get(k,{})
        obj, proof, other = source['独立验收对象'], t.get('proof',''), t.get('reviewProof','')
        rows.append([k,source['执行模块'],obj,exclusive(k),'是' if t['signed'] else '否',t['basis'],
                     proof or source['代码或证据入口'],t.get('read',''),
                     json.dumps(t['fields'],ensure_ascii=False) if 'fields' in t else '',other,
                     ex.get('outstanding',''),ex.get('requiredAuthorization',''),sha,
                     '、'.join(t.get('references',[])),source['原要求定位'],'、'.join(t.get('checks',[])),
                     '、'.join(dict.fromkeys(evidence_commits[f] for f in proofs[k] if f in evidence_commits)),
                     *followup(k,t,source,ex),links(k)])
        if 'read' in t:
            routes.append([k,obj,t['read'],exclusive(k),proof,other,latest['routes'][obj.split()[0]],pass_file,links(k)])
        for card,value in t.get('fields',{}).items():
            fields.append([card,k,obj,value,'是' if value=='ok' else '否',proof,other,observed[k,card],exclusive(k),pass_file,links(k)])
    # The original browser capture predates the single-run field sample.
    # Keep it separately attributed, including cards without a GET contract.
    page_report=tasks['REPORT03'].get('pageChecklistProof')
    headings=''
    if page_report:
        pages=json.loads(read(page_report))['cards']
        require(len(pages)==40 and all(len(row)>1 and row[0].startswith(f'C{i:02d} ')
                for i,row in enumerate(pages,1)), '卡片原页面记录缺失或串卡')
        headings='|历史页面原件|历史页面标题|历史页面逐行记录（不计入单轮）|单轮缺口中累计曾符合|单轮核对原件|本次清单提交'
    for i in range(1,41):
        k = f'C{i:02d}'
        t = tasks[k]
        subset = [r for r in fields if r[0]==k]
        gaps = [r[1]+' '+r[3] for r in subset if r[3]!='ok']
        single_gaps=[r[1]+' '+r[7] for r in subset if r[7]!='ok']
        post_ids=[fid for (card,_,_),fid in writes.items() if card==k]
        cards.append([k,meta[k]['独立验收对象'],exclusive(k),len(subset)-len(gaps) if subset else '未纳入',
                      len(subset),'、'.join(gaps),links(k),'是' if t['signed'] else '否',
                      len(subset)-len(single_gaps) if subset else '未纳入','、'.join(single_gaps),
                      len(post_ids),'、'.join(fid for fid in post_ids if not tasks[fid]['signed']),
                      t['basis'],meta[k]['未完动作或边界']])
        if page_report:
            page=pages[i-1]
            lost=[r[1] for r in subset if r[3]=='ok' and r[7]!='ok']
            cards[-1].extend([page_report,page[0],json.dumps(page[1:],ensure_ascii=False),
                              '、'.join(lost),pass_file if subset else '未纳入',sha])
    save('post-fields.csv','卡片|原编号|写入契约|当前互斥状态|核验依据|证据索引|原验收边界',
         ([card,k,meta[k]['独立验收对象'],exclusive(k),tasks[k]['basis'],links(k),meta[k]['未完动作或边界']]
          for (card,_,_),k in sorted(writes.items())))
    require(len(routes)==68 and sum(r[2]=='已读取' for r in routes)==ledger['totals']['read'], '接口分母或读取不符')
    require(len(fields)==sum(r[4] for r in cards)==297 and sum(r[3]=='ok' for r in fields)==ledger['totals']['exactFields'],
            '字段位置或结果不符')
    save('FAYO-1149.csv','原编号|模块|原验收对象|当前互斥状态|正式签收|候选依据|本次或既有核对|接口读取|字段逐卡结果|补充核验|仍需外部条件|授权或资料|候选提交|原归并引用|原要求定位|复核缺口|证据入库提交与时间|依赖或已核依据|下一复验窗口|全部关联证据',rows)
    save('40-cards.csv','卡片|原要求|整卡互斥状态|累计严格符合|读取字段位置|累计未符合编号与状态|整卡关联证据|签收|单轮严格符合|单轮未符合编号与状态|写入字段位置|未签收写入字段|当前依据|原验收边界'+headings,cards)
    save('297-fields.csv','卡片|原编号|原契约|累计逐卡实测|累计符合|证据文件|补充证据|单轮实测|字段任务互斥状态|单轮原件|全部关联证据',sorted(fields))
    save('68-routes.csv','原编号|原接口|累计读取|业务互斥状态|证据文件|补充证据|单轮读取|单轮原件|全部关联证据',routes)
    # Old commit exports must remain reproducible for independent review.
    intraday=ledger.get('intradayReview')
    if intraday is not None:
        require(len(intraday)==len(set(intraday))==11 and set(intraday)<=tasks.keys(),'盘中交接编号异常')
        def intraday_rows(keys):
            for k in keys:
                yield [k,meta[k]['独立验收对象'],meta[k]['未完动作或边界'],exclusive(k),
                       decisions[k][5] if k in decisions else tasks[k]['basis'],links(k),tasks[k].get('signoff','')]
        columns='原编号|验收对象|原动作或边界|当前状态|实测与待补条件|取证文件|签收文件'
        save('intraday-11.csv',columns,intraday_rows(intraday))
        save('current-intraday.csv',columns,intraday_rows(k for k,t in tasks.items() if t['state']==3))
    if ledger.get('candidateReview'):
        batch_review=json.loads(read(ledger['candidateReview']))['items']
        gaps={r['id']:r['missing'] for r in batch_review if r['missing']}
        save('candidate-review-84.csv','原编号|原验收对象|批次结论|当时证据|待补条件|证据原件',
             ([r['id'],r['subject'],r['decision'],r['basis'],r['missing'],'、'.join(r['proofs'])] for r in batch_review))
        def remaining_rows():
            for k,t in tasks.items():
                if t['signed']:
                    continue
                m=meta[k]
                group=m['执行模块']
                need=t.get('remainingCondition') or gaps.get(k) or m['未完动作或边界']
                basis=t['basis']
                if basis=='307 原号':
                    basis=m['历史结论或独立补证'] or m['证据或现状']
                when='条件满足并取得原页面实证后，日期未定'
                if k in external:
                    group=reviewed[k]['group']
                    need=reviewed[k]['need'] or reviewed[k]['previousGap']
                    if k=='STR12':
                        when=('12月22日27个独立策略信号 T+1/3/5 登记为12月23/25/29日15:10，T+10/20 缺跨年交易日历，最早完整验收日期未定'
                              if t.get('pickJournalProof') else '若12月22日首个合格信号，T+20暂估2027-01-20，实际起点待证')
                    elif k=='ACT14':
                        when='最早2026-12-26周六，需前一交易日真实信号'
                    elif k=='SYS46':
                        when='若12月22日冻结，随后60个交易日暂估2027-03-25，实际起点待证'
                elif t['state']==3 or k in ('C12','FD104','MD36'):
                    when='下一实际连续交易窗口，需真实触发，未触发则顺延'
                    if t['state']==3:
                        need=basis
                if k not in external and t.get('reviewWindow'):
                    when=t['reviewWindow']
                yield [k,m['独立验收对象'],exclusive(k),group,m['复用分类'],basis,need,when,links(k) or m['代码或证据入口']]
        save('closure-remaining.csv','原编号|任务|状态|依赖或模块|原复用分类|已有进展与阻断|解除条件|最早复验（北京时间）|证据或入口',remaining_rows())
        actions='fayo-1149-closure-actions.json'
        if actions in snapshots:
            routes_by_id={}
            for g in json.loads(read(actions)):
                for key in g['ids']:
                    require(key in tasks and key not in routes_by_id,'执行分流原号重复或未知 '+key)
                    routes_by_id[key]=(g['mode'],g['action'])
            def assignments():
                for k,title,status_name,group,_,basis,need,when,source in remaining_rows():
                    state=tasks[k]['state']
                    if state==3: mode,action='原盘中待验',need
                    elif state==5: mode,action='原外部阻断',need
                    else: mode,action=routes_by_id[k]
                    yield [k,title,status_name,mode,action,basis,need,when,source,sha]
            save('closure-actions.csv','原编号|任务|互斥状态|本轮可执行性|本轮处理|已有依据|具体缺口与复核条件|最早复验（北京）|证据或入口|受测提交',assignments())
            if tasks['UI13'].get('openPostIndex')=='post-open.csv':
                # A shared write can appear on several cards. Keep all entry
                # points but only one work item per unsigned original field.
                locations={}
                for (card,_,_),key in sorted(writes.items()):
                    locations.setdefault(key,[]).append(card)
                require(len(locations)==87,'写入原编号分母不符')
                save('post-open.csv','原编号|卡片位置|接口|原契约|状态|执行条件|已核依据|缺口|最早复验|证据或入口|提交',
                     ([key,'、'.join(locations[key]),title.split()[2],title,status,mode,basis,need,when,source,version]
                      for key,title,status,mode,_,basis,need,when,source,version in assignments() if key in locations))
            if tasks['REPORT14'].get('ci231Proof'):
                ready=[]
                for k,title,state,mode,action,basis,need,when,source,version in assignments():
                    if mode!='提交复核':
                        continue
                    require(state=='候选完成' and proofs[k] and all(f in snapshots for f in proofs[k]),
                            '复核必须为未签候选且有原件 '+k)
                    ready.append([k,meta[k]['执行模块'],title,action,basis,need,source,version])
                save('ready-review.csv','原编号|模块|原验收对象|本次复核范围|本轮证据|复核边界|包内原件|提交版本',ready)
    repairs=tasks['REPORT12'].get('repairProof')
    if repairs:
        report=json.loads(read(repairs))
        save('repairs.csv','关联原号|问题|根因|修复|验证与边界|修复提交|涉及文件|验证原件|起始提交（不含）|截至提交',
             ([' '.join(row['ids']),row['issue'],row['cause'],row['repair'],row['result'],row['commit'],
               ' '.join(row['files']),' '.join(row['evidence']),report['base'],report['through']] for row in report['rows']))
    def review_rows(keys):
        return ([k,baseline[k]['originalTask'],exclusive(k),reviewed[k]['group'],reviewed[k]['previousGap'],
                 decisions[k][5] if intraday is not None and k in decisions else reviewed[k]['action'],
                 reviewed[k]['need'] if intraday is None or k in external else '',links(k)] for k in keys)
    review_columns='原编号|任务|当前互斥状态|共同条件|原阻断条件|本次处理|仍需授权或外部资料|证据'
    save('64-external.csv',review_columns,review_rows(baseline))
    save('current-external.csv',review_columns,review_rows(external))
    registry=git('show',sha+':V6_BO/config/data-source-registry-2026.json')
    save('126-sources.csv','登记ID|原证据范围|市场|类型|上游组（非独立认证）|适配阶段|访问登记|证据分类|证据日期|证实返回字段|实测覆盖或样本|实际结果|回执局限|补充观测（不同批次分列）|补充回执|使用限制及鉴权|收费及免费额度|已查限制与替代|缺口处理|原证据位置',
         source_review(read,json.loads(registry)))
    source_check=json.loads(read('fayo-1149-sources170.json'))
    require(hashlib.sha256((out/'126-sources.csv').read_bytes()).hexdigest()==source_check['reportSha256']
            and hashlib.sha256(read(ORIGINAL+'source-review.csv')).hexdigest()==source_check['sourceSha256'],
            '来源证据已变化，应复核范围及对应回执')
    scans=tasks['REPORT05'].get('scanReportProof')
    if scans:
        scan_report(read,save,scans)
        require(hashlib.sha256((out/'scan-coverage.csv').read_bytes()).hexdigest()==tasks['REPORT05']['reportSHA256'],
                '扫描报告与原件复算不符')
    package = out/'FAYO-1149-evidence.zip'
    with zipfile.ZipFile(package,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for path in sorted(out.glob('*.csv')):
            z.write(path,path.name)
        for path in ['AGENTS.md','docs/requirements/fayo-stock-deep-analysis.md',
                     'docs/requirements/fayo-online-ai-integration.md','docs/validation/fayo-1149-handoff-latest.md']:
            z.writestr(path,git('show',sha+':'+path))
        if tasks['REPORT04'].get('rankMatrixProof'):
            path='docs/validation/fayo-1149-handoff-199.md'
            z.writestr(path,git('show',sha+':'+path))
        z.writestr('original/data-source-registry-2026.json',registry)
        for name in ['source-review.csv','items.csv','scope.csv','overlaps.csv','counts.csv']:
            z.writestr('original/'+name,read(ORIGINAL+name))
        manifest=[]
        for path,content in snapshots.items():
            z.writestr('evidence/'+path,content)
            revision,stamp=evidence_commits[path].split()
            manifest.append([path,hashlib.sha256(content).hexdigest(),revision,stamp])
        save('evidence-index.csv','包内原件|SHA256|本分支可追溯提交（第一父链）|提交时刻',manifest)
        z.write(out/'evidence-index.csv','evidence-index.csv')
        z.writestr('README.txt',f'#1149 {sha}\n正式签收 {ledger["signed"]}，候选完成 {ledger["candidateVerified"]}。新增签收见 formal-signoffs.csv。候选数字跨批累计，未执行最终整体验收。\n'
                   '126-sources.csv 逐项保留原覆盖和缺口。历史样本、部分原件、失败与未知分列。未认证持续可用、授权或独立性。\n'
                   'evidence-index.csv 可按原件名查 SHA256 和第一父链最近可追溯提交，浅克隆边界不认定为首次入库。外阻原件按任务编号查阅，仅说明缺口。\n'
                   '证据入库提交与时间为仓库记录时间，数据首次可知时间以原始回执为准。复验窗口不增加预约或签收。\n'
                   '原表 452 项加 908 条当日输入，扣除 34 条复用和 97 条重复引用，净计 1229 项。'
                   '168-references.csv 将 131 条引用展开为 211 条对应关系，均不增加验收项。\n'
                   'original 保留较早版本的原始签收状态。当前签收集合由 track-1149.py 校验。\n'
                   f"单轮原件 {pass_file}，{latest['day']}，证券 {latest['code']}，快照 {latest['snapshot']}，仅为该轮历史观察。\n"
                   '297-fields 为 GET，post-fields 为 87 条 POST 在 118 个卡片位置的独立索引，不计入 GET 或新增任务。\n'
                   '字段仅 ok 严格符合，空集合或空值不计实值。未纳入分母的卡片仍须独立验收。\n'
                   'chart-workspaces 保留初次失败，stock-focus 和 chart-points 是后续修复验证。\n')
    with zipfile.ZipFile(package) as z:
        require(z.testzip() is None, '证据压缩包损坏')
        available = set(z.namelist())
        require(len(available)==len(z.namelist()),'证据文件重复')
        for name,digest,_,_ in manifest:
            require(hashlib.sha256(z.read('evidence/'+name)).hexdigest()==digest,'原件摘要错误 '+name)
        for path in {name for names in proofs.values() for name in names}|{pass_file}:
            require('evidence/'+path in available and path in evidence_commits, '未打包或缺提交 '+path)
    return sha,len(rows),len(mapping),ledger['counts']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    output = parser.parse_args().output.resolve()
    output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output) as folder:
        staging = Path(folder)
        print(*export(staging))
        for path in sorted(staging.iterdir(),key=lambda p:p.suffix=='.zip'):
            path.replace(output/path.name)
