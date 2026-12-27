"""Overlay eight item-level technical suggestions. Retain the previous 50-row receipt unchanged."""
from pathlib import Path
import sys,csv,hashlib
market=Path(sys.argv[1]);target=Path(sys.argv[2])
source=market/'rows.csv'
assert hashlib.sha256(source.read_bytes()).hexdigest()=='31d55f92b793b3cd75af51d7ff4226a79c586c95f7ead13bde5a884863978e56'
current=list(csv.DictReader(source.open(encoding='utf-8-sig',newline='')))
assert len(current)==len({r['id'] for r in current})==50
p='建议通过';b='保留'
extra={
'MD01':(b,'terms/scope.csv、legal.json 对照126路线、81登记上游组和14项配置。三所网站允许依声明非商业浏览下载。东财行情复制、演示需事先书面同意。新浪仅明示用户获知信息用途，腾讯入口未得接口条款。','核正在使用的接口对应本人自用、留存范围及额度。未核定的候选保持关闭。'),
'MD06':(b,'terms/route.json 12/22原18批每批84股。东财1512股次中1344未发，余168不足连续三整批。腾讯1511在窗。12/25午后末屏主源2019股次均未发。原调序正例仍属受控。','同一已准用来源一次自然窗口保留配对资格、原先后顺序、接管与恢复，未发不作失败。'),
'MD07':(p,'terms/order.json 12/22 600519 腾讯与新浪源时相差426秒，旧值在原核查时仍满足10分钟。原价原钟正逆序提交，有新值时旧值均判冲突，只有新值可纳入。早1ms、未来交易日及跨日倒用均被拒。','仅防止主备旧包覆盖。回放次序受控，MD06和MD15仍单核自然切换及回切。'),
'MD08':(b,'terms/votes.json 12/22 600519 双源同秒同价。受控加入同源包装仍报2组，源时后600001ms两条均过期却报1组。terms/MD08-votes.diff 临时副本32/32，完整性和交易未放行。','修正交叉计数并核准实际供应链独立性。行业、个股、批次和时钟分隔见 terms/partition.json。'),
'MD10':(b,'terms/starts.json 双进程四组16次本地调度，12段起始间隔1002–1038ms。terms/contract.json 强制冷却取较长值，原进程过冷却406ms恢复。供应商限额与自然429未证。','按启用接口的实际许可核首发与额度，利用已发生的限流记录查停发和恢复，不主动撞限。'),
'MD13':(b,'terms/route.json 12/25原23轮从启动到发布20.901–51.662秒，11/21相邻发布间隔超600秒。午后67008股次原时在窗，早盘缺逐股核证。12/22完整23/26，12/23完整7/7。','同轮逐股核名册、报价、字段、计算和扫描完成时点。15秒即时门不代替十分钟合同。'),
'MD17':(p,'terms/legal.json、samples.json 官网非商业历史小样在候选实际读回，沪普通A2317、深2906、北359，深市身份与股本逐行一致。AKShare与efinance同源五日价量额一致，两源200个分钟标签仅10组OHLC全同。','限本人非商业官网样本、开源原回执和失败边界核查。未新增授权，不将异源分钟线混用，不启用未核定路线。'),
'REPORT02':(b,'terms/scope.csv、samples.json、route.json 按126条复核。两套同上游日线5根价量额相同。不同来源200个同标签中收盘同92组。交易所样本复核有效，持续许可、额度与独立性未齐。','报告分列官方档、同源封装和各自时效，补实际使用权、额度与独立上游关系。')}
seen=[]
for r in current:
 if r['id'] not in extra:continue
 r['decision'],r['evidence'],r['next']=extra[r['id']];seen.append(r)
assert len(seen)==8 and sum(q['decision']==p for q in current)==17
for name,rows in [('changes.csv',seen),('rows.csv',current)]:
 with (target/name).open('w',encoding='utf8',newline='') as f:
  w=csv.DictWriter(f,list(rows[0]),lineterminator='\n');w.writeheader();w.writerows(rows)
