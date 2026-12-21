"""Export one committed #1149 snapshot, including the original reference crosswalk."""
import argparse
import collections
import csv
import io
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


def export(out):
    sha = git('rev-parse', 'HEAD').decode().strip()

    def read(name):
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
    external = {r['id']:r for r in json.loads(read('fayo-1149-external-conditions.json'))['rows']}
    require(tasks.keys()==meta.keys() and len(meta)==len(originals)==len(ledger['tasks'])==1229, '原编号范围异常')
    require(sum(t['signed'] for t in tasks.values())==453, '签收数异常')
    require({k for k,t in tasks.items() if t['state']==5}==external.keys(), '外部阻断不一致')

    def status(k):
        return ledger['states'][str(tasks[k]['state'])]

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
    for line in git('log',sha,'--format=@%H %cI','--name-only','--',DOCS+'fayo-1149-*.json').decode().splitlines():
        if line.startswith('@'):
            commit=line[1:]
        elif line.startswith(DOCS):
            evidence_commits.setdefault(line[len(DOCS):],commit)
    def followup(k,t,source,ex):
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
        rows.append([k,source['执行模块'],obj,status(k),'是' if t['signed'] else '否',t['basis'],
                     proof or source['代码或证据入口'],t.get('read',''),
                     json.dumps(t['fields'],ensure_ascii=False) if 'fields' in t else '',other,
                     ex.get('outstanding',''),ex.get('requiredAuthorization',''),sha,
                     '、'.join(t.get('references',[])),source['原要求定位'],'、'.join(t.get('checks',[])),
                     '、'.join(dict.fromkeys(evidence_commits[f] for f in [proof,other,t.get('writeProof')] if f in evidence_commits)),
                     *followup(k,t,source,ex)])
        if 'read' in t:
            routes.append([k,obj,t['read'],status(k),proof,other])
        for card,value in t.get('fields',{}).items():
            fields.append([card,k,obj,value,'是' if value=='ok' else '否',proof,other])
    for i in range(1,41):
        k = f'C{i:02d}'
        t = tasks[k]
        subset = [r for r in fields if r[0]==k]
        gaps = [r[1]+' '+r[3] for r in subset if r[3]!='ok']
        cards.append([k,meta[k]['独立验收对象'],status(k),len(subset)-len(gaps) if subset else '未纳入',
                      len(subset),'、'.join(gaps),t.get('reviewProof',t.get('proof','')),'是' if t['signed'] else '否'])
    require(len(routes)==68 and sum(r[2]=='已读取' for r in routes)==ledger['totals']['read'], '接口分母或读取不符')
    require(len(fields)==sum(r[4] for r in cards)==297 and sum(r[3]=='ok' for r in fields)==ledger['totals']['exactFields'],
            '字段位置或结果不符')
    save('FAYO-1149.csv','原编号|模块|原验收对象|候选状态|原正式签收|候选依据|本次或既有核对|接口读取|字段逐卡结果|补充核验|仍需外部条件|授权或资料|候选提交|原归并引用|原要求定位|复核缺口|证据入库提交与时间|依赖或已核依据|下一复验窗口',rows)
    save('40-cards.csv','卡片|原要求|整卡候选状态|严格符合|关联字段位置|未符合编号与状态|补充证据|签收',cards)
    save('297-fields.csv','卡片|原编号|原契约|逐卡实测|符合|证据文件|补充证据',sorted(fields))
    save('68-routes.csv','原编号|原接口|累计读取|候选业务状态|证据文件|补充证据',routes)
    save('64-external.csv','原编号|任务|已核对|仍缺条件|具体授权或外部资料',
         ([k,r['originalTask'],'、'.join(r['zeroCostActions']),r['outstanding'],r['requiredAuthorization']] for k,r in external.items()))
    package = out/'FAYO-1149-evidence.zip'
    with zipfile.ZipFile(package,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for path in sorted(out.glob('*.csv')):
            z.write(path,path.name)
        for name in ['items.csv','scope.csv','overlaps.csv','counts.csv']:
            z.writestr('original/'+name,read(ORIGINAL+name))
        for path in git('ls-tree','--name-only',sha+':'+DOCS.rstrip('/')).decode().splitlines():
            if path.startswith('fayo-1149-') and path.endswith('.json'):
                z.writestr('evidence/'+path,read(path))
        z.writestr('README.txt',f'#1149 {sha}\n正式签收 453。候选数字跨批累计，未执行最终整体验收。\n'
                   '证据入库提交与时间为仓库记录时间，数据首次可知时间以原始回执为准。复验窗口不增加预约或签收。\n'
                   '原表 452 项加 908 条当日输入，扣除 34 条复用和 97 条重复引用，净计 1229 项。'
                   '168-references.csv 将 131 条引用展开为 211 条对应关系，均不增加验收项。\n'
                   'original 保留较早版本的原始签收状态。当前签收集合由 track-1149.py 校验。\n'
                   '字段仅 ok 严格符合，空集合或空值不计实值。未纳入分母的卡片仍须独立验收。\n'
                   'chart-workspaces 保留初次失败，stock-focus 和 chart-points 是后续修复验证。\n')
    with zipfile.ZipFile(package) as z:
        require(z.testzip() is None, '证据压缩包损坏')
        available = set(z.namelist())
        for t in tasks.values():
            for key in ('proof','reviewProof','writeProof'):
                if key in t:
                    require('evidence/'+t[key] in available, '未打包 '+t[key])
    print(sha,len(rows),len(mapping),ledger['counts'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    output = parser.parse_args().output.resolve()
    output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output) as folder:
        staging = Path(folder)
        export(staging)
        for path in sorted(staging.iterdir(),key=lambda p:p.suffix=='.zip'):
            path.replace(output/path.name)
