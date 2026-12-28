"""只读候选评审。仅生成独立清单，不提供写回签收的操作。"""
import argparse
import csv
import hashlib
import io
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
DOC=ROOT/'docs/validation'
BASE='36fb97c7e5b0b8d7c033e1451f68d6c47394f53c'
PREFIX='fayo-1149-'
LEDGER=DOC/(PREFIX+'development.json')
OUT=DOC/(PREFIX+'acceptance-01.csv')
READY,PAGE,MARKET,OTHER=('已满足正式签收条件','尚缺实际产品页面验证','尚缺真实行情验证','尚缺集成或其他必要证据')
GROUPS={}
def batch(name,ids,proof,scope):
    for code in ids.split():
        if code in GROUPS:
            raise ValueError(code)
        GROUPS[code]=(name,proof,scope)

# 人工逐组核对原对象。每项锁定到指定回执，不能靠字段数量、路由状态或证据文件存在自动晋级。
batch('A 账户与权限','FN057 FN058 FN059 FN060 FN067 FN068 FN069 FN071','access-workflow',
      '隔离账户原页面登录、信任、签码、改密及撤权。改动原生布尔回执后重跑 verify_access49.py，结果与存档逐字节相同。只确认所列动作。')
batch('A 账户与权限','SYS25 SYS26 SYS27','device-isolation',
      '三会话同出口，双申请独立批准，非法角色与短前缀均拒绝，撤销一台后另两台有效。回执调整后 --isolation 复验一致。')
batch('A 账户与权限','RT005 RT035','recovery-access',
      '仅签码及撤权接口边界。原匿名与只读拒绝、拒绝后签发、重放拒绝及独立回读，结合本版同出口复验。')
batch('B 备份与诊断','SYS18 SYS19','restored-devices',
      '加密轮换三次留二，空目录恢复四文件、两设备与两角色，拒绝覆盖及私有读取。备份脚本与设备恢复逻辑未变。')
batch('B 备份与诊断','SYS15','diagnostic-journal',
      '故障位置保留、写入失败后恢复、容量轮换与30天清理，脱敏未保留凭据。日志落盘及留存处理未改。')
batch('B 备份与诊断','FN048 FN049','settings-readback',
      '编辑双宽原设置页读取在线设备及手机未绑定状态，查看者未取私有数据。仅确认状态读取，不含绑定或投递。')
batch('C 研究与审计','SYS05','parameters',
      '腾讯两股同输入两次封存，五策略及十四规则参数散列相同，改配置并重启后原版本可导出。只核版本复现。')
batch('C 研究与审计','SYS35','dtl-continuity',
      '原 DTL 绑定、资产引用及原台账摘要复核，模板版本冲突和删除重放均有回执。仅核历史绑定及回读。')
batch('C 研究与审计','UI10','template-roundtrip',
      '双宽度档案及模板版本1至3回读、冲突拒绝、删除重放未增加版本。相关模板读写与恢复路径未变。')
batch('C 研究与审计','UI07','paper-audit-pages',
      '模拟账本拒单102笔，100加2分页，跨页漂移与断链拦截，双账指纹不变、查看者403。只核分页。')
batch('C 研究与审计','RT074','workbook-import',
      '真实两股工作簿、错误方法和格式、越权拒绝、断线恢复及手动重试。仅核导入接口权限与异常边界。')
batch('D 操作与只读保护','ACT12','appearance',
      '两身份、两宽度实际操作普通和专业模式，重载读回，零业务写入。仅核模式切换，不含跨设备同步。')
batch('D 操作与只读保护','SYS37','pool-actions',
      '只读洗盘查档、切板、错误请求恢复，生产扫描和通知计数均为零。新版本双端复核无越权请求。只核只读保护。')

# 每组仅给出当前首要补证动作。保留原始边界和全部证据，不把主缺口解释为唯一缺口。
REVIEW={}
def needs(status,reason,names):
    for name in names.split():
        if name in REVIEW:
            raise ValueError(name)
        REVIEW[name]=(status,reason)

needs(MARKET,'补自然盘中同批原行情、报价时间与实际刷新间隔，不能以收盘重放认证实时。',
      'refresh-visibility pulse-close indices index-identity rank197 candidate-window watch-settings sector-links')
needs(MARKET,'按同日成交、源时点和价格口径逐股核对，补独立原档、缺值与冲突分支。',
      'stock-marks basis150 price-receipts financial market-close fields158 radar192 daily-themes')
needs(MARKET,'补自然盘中完整发布、实评范围及未判定分母。回放记录不能证明全量或即时触发。',
      'pool183 pool-actions preseal182 short189 review181 shortline-close quant184 momentum193 wash185 paths188 relay-ranking pool198 pool-comparisons matches187 trend-boards shape-pools trend-scan limits190 scan-reasons pool-review closing-continuation')
needs(MARKET,'补同一时点真实异动、来源与成分有效期，核对逐股触发及未命中。',
      'radar-native queue194 radar191 scope205 patterns195 radar202')
needs(MARKET,'核对原始历史、可知截点和可交易状态，补完整样本及负例。不得用未知收益推断胜率。',
      'strategy-comparison integrated score-run forward-seal native-capture sector223 linked-study observe adaptive-report original-bars calendar-boundaries')
needs(MARKET,'补独立可用性、真实故障及重启后的恢复证据，单次观察不代表长期性能。',
      'transport-clocks governor-resume')
needs(PAGE,'在冻结入口用对应身份逐字段对照原值、日期、缺失和真实零，保留可见页面证据。',
      'close-audit read-delta business masked-read declared-scope candidate-cards device-grant')
needs(PAGE,'在原入口补实际操作、持久化回读及越权拒绝。涉及真机的原要求仍须真机。只用隔离账户。',
      'declaration-version paper-day diagnostics-batch browser-session phone220 authority-menus paging book book-risk risk-workflow paper-maintenance authority devices settings-readback log-scope access access-workflow recovery-ui preferences')
needs(PAGE,'补当前版本冻结页面与实际设备的入口、切换、异常恢复和返回后同批次核对。',
      'workspace research-workspaces paper-history archive-identity chart-points stock-navigation research-receipts radar-receiver-recovery chart-workspaces scan-navigation refresh222 appearance')
needs(OTHER,'按路由核对异常参数、鉴权、重试或断线恢复和无副作用证据。另核对应业务动作。',
      'read-roles boundaries-access recovery-access close-recovery brief-recovery supply learn-recovery radar-access research-retry cache-chain report-coverage refresh152 capture-archive factors-scope sector153 short-scope risk-preferences news-receipts')
needs(OTHER,'核对当前接口与持久化或异步执行回执，区分未配置、空结果、拒绝与成功，不触发真实外发。',
      'runtime-capacity release-inbox assistant-boundary workload agent-scope learn-workflow cache-recovery holding-check receiver privacy210 receiver196 flow-receipts stockrisk-scope')
needs(OTHER,'对照最新候选提交核对受影响的调用链、隔离恢复和回滚范围，不沿用旧版本结论。',
      'rule-criteria experiment-tasks disk-confirm close-workers shape-restart history-restore cash159 bundle174 home-archive prototype-identity bundle164 sources170 crosswalk windows165')

def classify(t,original):
    code=t['id']
    source=t['proof'].removeprefix(PREFIX).removesuffix('.json')
    if code in GROUPS:
        group,proof,note=GROUPS[code]
        if proof!=source:
            raise ValueError('主证据已变 '+code)
        return READY,group,note
    status,reason=REVIEW[source]
    if code.startswith('RT'):
        status,reason=REVIEW['read-roles']
        if '仅验证所列分支' in original['未完动作或边界']:
            reason='补原调用结果与拒绝原因，核对断线重试、恢复后版本和副作用。'
    elif code.startswith('FD'):
        n=int(code[2:])
        if 187<=n<=258 and source in {'quant184','pool183','wash185','momentum193','preseal182'}:
            status,reason=REVIEW['quant184']
        elif n in (24,25,46,138,139,140,141,142,143,144,145,146,147):
            status,reason=REVIEW['price-receipts']
        else:
            status,reason=REVIEW['close-audit']
    elif code=='FN006':
        status,reason=MARKET,'查档与只读保护有证据，另补自然盘中日线和编辑重算同批洗盘结果。'
    elif code=='C01':
        status,reason=MARKET,'补原指数源时点及重点行情自然盘中可见性切换前后对照。'
    elif code in ('SYS01','SYS02','SYS09','SYS20'):
        status=OTHER
        reason={'SYS01':'当前日历来源与受控回放范围分列，核对原休市边界与可用年度。',
                'SYS02':'补跨日任务取消、版本隔离与当前自然时段回读。',
                'SYS09':'收盘任务合并与日线缺口分支有变，补满负荷并发取消及超时后恢复。',
                'SYS20':'历史恢复后学习口径有变，复核原判断批次与策略回读。'}[code]
    elif code in ('C32','FN098','FN100','FN102'):
        status,reason=OTHER,'学习预检和回执校验有变，补当前成功、拒绝及恢复结果对照，预检不等于实际运行。'
    elif code in ('FN053','FN064','FN073','FN074','FN075','FN061','C16','FN032','FN043'):
        status,reason=OTHER,'核实原业务成功边界及外部条件。仅保留隔离实操证据，不进行真实投递、发布或账户写入。'
    elif code in ('FN021','FLOW04','FLOW05','MD27'):
        status,reason=REVIEW['close-audit']
    elif code in ('FN070','FN072') or ('真机' in original['未完动作或边界'] and status==PAGE):
        status,reason=PAGE,'补实际设备原入口、角色边界与操作后回读。浏览器触控模拟仅作补证。'
    elif code.startswith('OUT'):
        status=OTHER
        reason={'OUT01':'旧包的版本与当前提交不同，须绑定最终候选包及其回退验证。',
                'OUT02':'核对126路清单同本次更新的能力用途与剩余缺口。',
                'OUT03':'原交叉表统计为早期版本，需与最新签收集合及五类台账逐项对齐。',
                'OUT04':'刷新逐项证据、依赖及复验窗口后再确认最终批次。'}[code]
    return status,'',reason

def check(ok,why):
    if not ok:
        raise ValueError(why)

def git(*args):
    return subprocess.check_output(['git',*args],cwd=ROOT)

def rows():
    subprocess.run([sys.executable,str(ROOT/'V6_BO/scripts/track-1149.py')],cwd=ROOT,
                   stdout=subprocess.DEVNULL,check=True)
    ledger=json.loads(LEDGER.read_text(encoding='utf8'))
    with (DOC/ledger['source']).open(encoding='utf8') as stream:
        original={r['编号']:r for r in csv.DictReader(stream)}
    signed={t['id'] for t in ledger['tasks'] if t['signed']}
    candidates=[t for t in ledger['tasks'] if not t['signed'] and t['state']==1]
    ids={t['id'] for t in candidates}
    check(len(original)==len(ledger['tasks'])==1229 and len(signed)==453 and not ids & signed
          and len(ids)==len(candidates)==480 and GROUPS.keys()<=ids,'本批范围已变，需建立下一评审批次')
    names={t['proof'] for t in candidates}
    check(len(names)==147,'主证据集合变化')
    versions={}
    log=git('log',BASE,'--format=@%H','--name-only','--',*['docs/validation/'+f for f in sorted(names)])
    for line in log.decode().splitlines():
        if line.startswith('@'):
            commit=line[1:]
        elif line:
            versions.setdefault(Path(line).name,commit)
    evidence={}
    for name in names:
        raw=(DOC/name).read_bytes()
        check(raw==git('show',BASE+':docs/validation/'+name) and json.loads(raw),'原证据有变 '+name)
        evidence[name]=hashlib.sha256(raw).hexdigest()
    # 评审只对固定产品快照有效。阻止后续代码无复核地沿用本批确认建议。
    paths=['V6_BO/server.js','V6_BO/src','V6_BO/public','V6_BO/scripts/secure-backup.js','V6_BO/*.js']
    check(not git('diff','--name-only',BASE,'--',*paths),'产品变更后须先复核受影响项，不能沿用本批建议')
    result=[]
    for t in candidates:
        code=t['id']
        o=original[code]
        status,group,note=classify(t,o)
        proof=t['proof']
        extras=[v for k,v in t.items() if k.endswith('Proof') and isinstance(v,str)]
        check(all((DOC/v).is_file() for v in extras),code+' 补证不存在')
        result.append({'确认批组':group,'编号':code,'执行模块':o['执行模块'],'首要结论':status,
                       '原验收对象':o['独立验收对象'],'评审依据或下一动作':note,'现有证据边界':t['basis'],
                       '原台账待办或边界':o['未完动作或边界'],'原要求定位':o['原要求定位'],
                       '关联字段或路由':','.join(t.get('fields',{})) or o['关联路径'],
                       '主证据':proof,'补充证据':' | '.join(extras),'证据入库提交':versions[proof],
                       '主证据SHA256':evidence[proof],'产品核对提交':BASE,'正式签收':'未签收'})
    check({r['执行模块'][:2] for r in result}=={f'{i:02}' for i in range(1,13)},'模块覆盖不完整')
    return sorted(result,key=lambda r:(r['确认批组'] or 'Z',r['执行模块'],r['编号']))

def export(data):
    out=io.StringIO(newline='')
    writer=csv.DictWriter(out,fieldnames=list(data[0]),lineterminator='\n')
    writer.writeheader()
    for r in data:
        check(not any(str(v).startswith(('=','+','-','@')) for v in r.values()),'清单包含公式前缀 '+r['编号'])
        writer.writerow(r)
    return out.getvalue().encode('utf-8-sig')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write',action='store_true',help='只写独立评审 CSV')
    args=parser.parse_args()
    data=rows()
    encoded=export(data)
    if args.write:
        OUT.write_bytes(encoded)
    else:
        check(OUT.read_bytes()==encoded,'批次清单与证据不一致')
    print(Counter(r['首要结论'] for r in data))
