# batch87 统一收口（2026-12-19）

基线远端 head `ed3412f`（草稿 PR #1149，分支 `feat/muse-frontend-wiring-20261218`）。
本批单次推送本地并行线未推快照 150 文件 + 本凭据，共 151 文件，不小批推送。

## 优先修复：batch86 全量 5 fail

batch86 全量 2145 pass / 2151、fail 5（并行未推送文件：muse-task12 弱 ok、
muse-live-entry 判定真源、complex52 needs-backend×3）。并行线本地整改后
本批复跑：三文件专项 22/22 pass；本地全量（257 个测试文件）
2188 pass / 2189、fail 0、cancelled 0、skipped 1。原 5 fail 已消失，
未改测试口径、未放宽判定：拒绝信封降计数、needs-backend 不冒充 consumed。

## 本批 10 组（攒批统一测试审查）

1. task12 / live-entry / complex52 五 fail 整改（判定真源、弱 ok、needs-backend）。
2. 行情源 wave6–wave12、field-router、core-bridge、radar-zzshare、
   openbox/efunds focus guard、wudao/waizao、zhitu/biying、eastmoney 后续。
3. P1-A internal closure / ledger7 / integration。
4. P1-B authority route、backend10/ledger isolation、threshold、
   research16/38a/38b、dispatch/manifest wiring。
5. P2-A date coverage（internal7 / 45）、card-candidate、fdget158、complex52。
6. P3-A/P3-BC write contract、pool35、sensitive isolated、authority、
   closeout/ev/evidence 后续。
7. backend producers、server permission/preauth/recon。
8. multitimeframe kline。
9. candidate / integration-hub / dispatch-truth / wave20 central 接线。
10. 224/369 reclassify 与 wave20 各线凭据文档。

## 三计数分开

- 专项/全量测试：2188 pass / 2189，fail 0，cancelled 0，skipped 1。
- 功能完成数：本批不新增宣称；分布不变（453+362+390+24=1229）。
- 正式签收：453/1229，新增 0。未合并、未部署、不签收。

## 未验 / 遗留

- wave13（source/test/doc 3 文件）于全量运行中途落盘，未纳入本批已测快照，
  留待下一批攒批；禁止小批单推。
- partial 真实回包逐卡、正式入口集成、真机双端、盘中、飞书实发、
  写闭环仍未验，不冒充。
- research 扩充已冻结，本批未扩。

- API sol 整批单次小审查：461 tokens，空返回不重试。
