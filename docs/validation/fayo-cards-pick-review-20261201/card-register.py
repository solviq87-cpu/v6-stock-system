"""Convert the isolated native DOM receipt and original function map to a field/route register."""
import csv
import json
import re
import sys
from pathlib import Path

source, dest = map(Path, sys.argv[1:3])
root = Path(__file__).resolve().parents[3]
run = json.loads(source.read_text())
routes = {}
for line in (root / 'docs/validation/fayo-final-ui-20261201/FUNCTION_MAP.md').read_text().splitlines():
    parts = [x.strip() for x in line.strip('|').split('|')]
    if len(parts) == 7 and parts[3].startswith('/#/'):
        routes.setdefault(parts[3][3:], []).append((parts[1], parts[5], parts[6]))
home = {
    '确认成交持仓': ('account-summary', 'positions.open, lastFillAt, revision', '人工确认成交持仓期；最近一次成交时点'),
    '模拟账本': ('account-summary', 'pool.last, pre.last, lastDay, authoritative', '原精选、预选模拟账本；成交流水时点'),
    '私密通知': ('account-summary', 'notice.sendingAt, acceptedAt, unknownAt, failedAt', '助理既有回执；设备送达和已读未知'),
    '上一交易日选股复盘': ('account-summary + pick-review', 'pickReview.day, counts, rows[].windows, freezeHash', '冻结名单、档案接收时点、所属交易所交易日'),
    '行情来源': ('state', 'dashboard.indices[], marketRecovery.indexSeries[]', '供应商原时点、交易日与接收时点；指数观测'),
    '市场行情': ('state', 'marketDistribution.observed, total, adv', '同日分布或清楚标记的行情样本'),
    '板块强弱': ('state / decision-sector-context', 'state.sectors[].pct, same-day rows', '同日可比板块，成分权重缺证据时未知'),
    '参与条件': ('decision-center', 'scan, cards[].plan, blockedCounts', '原策略扫描完成时点和独立报价'),
    '选股覆盖范围与缺口': ('decision-center', 'scan.receipt.coverage.groups', '原始快照与预筛时点，挂牌分母需原股票池'),
    '重大事件是否已有原文': ('state', 'goodNews.items, badNews.items, dashboard.riskEvidence.news', '发布时点、原始出处；接收或修订未知另列'),
    '决策摘要': ('decision-center', 'calculatedAt, cards, weather, scan', '原始策略、独立报价与各自时点'),
    '模拟持仓风险': ('state / risk-workbench', 'paper.pool.positions', '模拟持仓数，独立风险面板保存触发回执')
}
with dest.open('w', encoding='utf-8-sig', newline='') as f:
    out = csv.writer(f)
    out.writerow(['提交','身份','视口','实际入口','序号','卡片或操作','DOM类别','实际渲染位置','可见','含折叠','字段关联证据','接口','字段','来源及时点','页面已有接口映射','本次路由观测请求','隔离场景显示','正式验收','渲染调用位置','同渲染行实读字段（含子组件）'])
    for view in run['reports']:
        for route in view['rows']:
            path = route['route']
            observed = ','.join(sorted({r['path'] for r in route['responsePaths']}))
            registered = ', '.join(sorted({r[0] for r in routes.get(path, [])}))
            cards = route['cards'] or [{'index': 0, 'label':route['firstHeading'] or route['primary'], 'action':'页面级出现，未定位数据卡','excerpt':'','visible':True}]
            for c in cards:
                label = c['label']
                mapping = next((v for key,v in home.items() if path=='pulse/overview' and label.startswith(key)), None)
                out.writerow([run['sha'],view['role'],view['width'],('/m' if view['width']==390 else '/')+'#/'+path,c['index'],label,
                    c.get('action'),c.get('component',''),c.get('visible'),c.get('hasDisclosure'), '已核对渲染字段' if mapping else '操作或跳转' if c.get('action')=='操作或跳转' else '同一渲染代码行实读，字段归属须结合子组件' if c.get('observedFields') else '路由级，字段仍待核对',
                    *(mapping or ('待核对','待核对','待核对')), registered,observed,c.get('excerpt',''), '未验', ' → '.join(c.get('renderFrames',[])), ', '.join(c.get('observedFields',[]))])
