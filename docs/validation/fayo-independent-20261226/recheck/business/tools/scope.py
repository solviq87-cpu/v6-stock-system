import csv,sys
from pathlib import Path
validation=Path(sys.argv[1])/'docs/validation'
p=validation/'fayo-unified-20261226'
from collections import Counter
import openpyxl,re
signed={r['编号']:r['互斥结论']=='正式签收' for r in csv.DictReader((p/'ids.csv').open(encoding='utf-8-sig'))}
assert len(signed)==1229 and sum(signed.values())==953
tasks={r['编号']:r for r in csv.DictReader((validation/'fayo-168-20261217/items.csv').open(encoding='utf-8-sig'))}
assert set(tasks)==set(signed)
w=openpyxl.load_workbook(validation/'fayo-muse-handoff-20261215/FAYO.xlsx',read_only=True,data_only=True)
def sheet(s):
 x=w[s];x.reset_dimensions();return list(x.values)[3:]
fd,fn=sheet('页面字段'),sheet('原117')
assert len(fd)==268 and len(fn)==117
scope={}
def record(n,impact,now,next_,prefix=''):
 row=tasks[n]
 scope[n]=(n,impact,('已签历史保留' if signed[n] else '未签')+'｜'+prefix+row['独立验收对象'],now,next_)
def group(ids,impact,now,next_):
 for n in ids.split():record(n,impact,now,next_)
owner='唯一所有者'
for n,t in tasks.items():
 a,g,path=t['独立验收对象'],t['未完动作或边界'],t['关联路径']
 if n.startswith('C') and '双角色' in g:
  record(n,'原双角色条件','由本人所有者完成原卡业务，保留双端及数据条件。','只复核涉及身份的入口、切换与数据清除。受限状态以未登录、失效或撤权模拟。')
 if n.startswith('POOL') and '两身份' in g:
  record(n,'原两身份条件','本人双端读取原池，保留原批次、分母、证据和失败处理。','新候选核本人路径有效、失效会话停止读取，不增加第二个用户。')
 if n.startswith('RT'):
  perm=a.split('权限及异常边界')[-1].strip()
  if any(ch in perm.split() for ch in ('V','M')) or 'M、' in perm or 'V、' in perm:
   record(n,'原查看或分角色接口','原已授权读取仅对本人，动作权限和敏感字段保护独立保留。','在新候选核本人原方法、失效拒绝和旧查看会话失权。')
  else:record(n,'权限回归关联','沿用原方法和用途。仅本人可作用户操作，保留独立校验或内部同步边界。','只检查实际改动涉及的授权路径及原拒绝条件，不重验无关业务。')
 if n.startswith('FD'):
  method,endpoint,key,kind,role=fd[int(n[2:])-1][:5];assert key in a and endpoint in a,(n,a,endpoint,key)
  if role in ('V','M') or any(x in g for x in ('两角色','两身份','只读不发重算')):
   record(n,'字段可见性','保留原字段类型与业务口径，在本人对应操作核对。','本人获取原字段，失效时不保留私有旧值。只读读取仍不触发重算。',str(role)+'｜')
 if n.startswith('FN'):
  key,desc,method,endpoint,role=fn[int(n[2:])-1][:5]
  assert key in a,(n,key,a)
  if role=='view':record(n,'原查看功能','保留读取功能，仅允许本人使用。','核本人原入口访问、未授权时无私有数据。取消外部查看身份，不取消只读业务行为。')
  elif role=='edit' and '编辑' in g or '只读入口禁止写入' in g:
   record(n,'编辑动作关联','原有授权动作归本人，预览和实际提交继续分开。','本人执行原操作，失效会话、只读预览和旧版本不得写入。')
 if path and path.startswith(('/api/lock/','/api/auth/','/api/devices')):
  record(n,'身份与设备','仅本人身份。保留本人设备审批、会话有效期及敏感操作保护。','新候选核本人设备和恢复路径，旧查看身份不能登录、换取授权或接收私有数据。')
 if path and path.startswith(('/api/test-push','/api/push-log','/api/settings/feishu')):
  record(n,'私密回执','只保留本人私密通道。保留历史结果原义。','新候选核本人有权读回。实发只读 WorkBuddy 同一笔原凭据，不推断本人已收到。')
 if path and path.startswith(('/api/release/','/api/config')):
  record(n,'敏感配置关联','保留原管理和同步边界，涉及用户动作仅本人执行。','核本人、版本、确认和权限失效处理，发布凭据与原受控同步不变，不执行发布。')
group('FN060 FD050 FD084','取消原查看专用能力','原观看密码、观看空闲时长不再作为可用目标。原号和旧证据保留。','新候选不再提供对外观看设置或可用旧凭据。历史已签不冲销，不新增通过数。')
group('SYS25 SITE02 STATE07 C13 C14 C15 SYS26 SYS27 SYS28 UI14','所有者访问','只保留本人。设备、退出、失效、拒绝、旧数据清除仍须有效。','新候选核本人恢复和撤权，原观看入口、旧会话和迟到回包不能恢复已撤权限。实地身份仍仅 SITE02 等原现场项。')
group('C16 UI06 FN061 FN073 FN074 FN075 RT027 RT030 RT031 RT034 RT039 '+' '.join('FD%03d'%i for i in range(66,80)),'本人恢复','恢复对象仅为本人，原时限、一次性使用、脱敏与绑定要求保留。','新候选核签发、过期、冷却、重放拒绝和本人私密绑定。实收或真机仅按原号现场要求。')
group('C07 C25 FN062 RT094 UI12','取消公共通道','仅本人私密通道。去掉公共路由和切换要求，保留原版本确认和不重发。','保留 feishuPrivateOwnerBinding。核旧公共配置不再可用，私密缺失时停止，拒绝或未知不自动重试，保留取消和重读。')
group('C11 FD007 FD008 FD009 FD010 FD011 FD012 FD013 FD014 FD015 FD016 FD017 FN063 RT048 RT103 SYS24 SITE03','私密回执','仅本人私密通道，保留 feishuPrivateOwnerBinding、原单笔字段与回执语义。','仅核 WorkBuddy 唯一获准发出的「绯曜系统测试」原有脱敏证据。生成、发送、网关、本人实收逐级区分，本线不发不重发。')
record('FD017','私密计划详情','仅既有私密计划详情的 result。普通测试消息不包含计划凭据。','核同笔 planNotice、deliveryId、signalRefs 的原触发及观察记录，不联系收件人。')
record('FD076','本人恢复','原 ownershipVerified 字段固定为 false。','只有合法绑定的实际结果仍明确未证实归属方可核定。绑定成功不改变该字段。')
record('FD007','私密回执','核原字段未认证值 false，不要求公共路径。','新候选仍按原接口诚实报告，不因网关成功改写设备实收。')
group('C06 C08 C34 C35 UI13 REPORT09 SYS19 SYS32 SYS33 SITE01 SYS47','所有者权限关联','本人独占原功能，保留私有资料隔离、原真机或现场要求。','按原范围复核本人访问、受限时不泄漏、退出后无法重开。备份或回退不能让旧查看身份重新生效。')
group('01.k 06.h 14.b 15.b 24.e 37.c 62.a 62.b 62.c 62.d 62.e 62.f 62.g 66.e 70.a 71.d 74.c C09 C38 EV10 FD162 FLOW07 FLOW08 R10 R21 SYS06 SYS14 SYS21 SYS23 UI09','私密链路关联','原通知、去重或接收配置仅涉及本人私密通道。保留历史原件及原业务门槛。','只核原条目所涉路由、时点、同号、异常或恢复。旧公共目的地不复活，不向外发送。')
group('SYS37','只读业务保留','禁止只读洗盘触发扫描或通知的约束仍有效。','核本人只读查询无副作用。取消观看身份不等于允许读取引发写入或通知。')
with open(sys.argv[2],'w',encoding='utf-8-sig',newline='') as f:
 w=csv.writer(f,lineterminator='\n');w.writerow(('id','impact','previous','new_scope','next'));w.writerows(scope[k] for k in sorted(scope))
print(len(scope),sum(not signed[n] for n in scope),Counter(v[1] for v in scope.values()));print('OPEN',','.join(n for n in sorted(scope) if not signed[n]))
