"use strict";
// 守门：修改请求收箱器 _collect_changes.js（2026-10-27）
const fs = require("fs");
const path = require("path");
const os = require("os");
const assert = require("assert");

// 隔离联动状态文件，防止测试污染真实 changes_state.json
process.env.CHANGES_STATE_FILE = path.join(os.tmpdir(), "collect-changes-state-test-" + Date.now() + ".json");

const C = require("./_collect_changes.js");
let n = 0;
function ok(cond, msg) { n++; assert(cond, "断言失败: " + msg); }

// 沙箱目录（绝不碰真实收件箱）
const SANDBOX = fs.mkdtempSync(path.join(os.tmpdir(), "collect-test-"));

// ① parseRequest 解析提交脚本生成的 md 格式
const md = [
  "# 修改请求：选股体系", "",
  "- 提交时间：2026/10/27 22:00:00",
  "- 空间/模块：选股体系",
  "- 改动文件与函数：server.js:quantPicksScan",
  "- 改动摘要：精选池加入筹码峰过滤",
  "- 影响面：仅选股链路",
  "- 自测结果：node --check 过",
  "- 是否急修：否",
  "- 状态：pending（待「量化看盘·发布上线」收箱汇总）", ""
].join("\n");
const r1 = C.parseRequest(md, "a.md");
ok(r1.space === "选股体系" && r1.files === "server.js:quantPicksScan" && r1.summary.includes("筹码峰"), "parseRequest 字段解析");
ok(r1.urgent === false, "urgent=false 解析");
const mdUrgent = md.replace("是否急修：否", "是否急修：是（线上故障级，请优先处理）");
ok(C.parseRequest(mdUrgent, "b.md").urgent === true, "urgent=true 解析");

// ①b 状态解析：pending / confirmed / published-版本号 / rejected
ok(C.parseRequest(md, "a.md").status === "pending", "状态 pending 解析");
ok(C.parseRequest(md.replace("状态：pending（待", "状态：confirmed（已确认"), "b.md").status === "confirmed", "状态 confirmed 解析");
ok(C.parseRequest(md.replace("状态：pending（待", "状态：published-20261027mq"), "b.md").status.indexOf("published") === 0, "状态 published-版本号 解析");
ok(C.parseRequest(md.replace("状态：pending（待", "状态：rejected（已驳回"), "b.md").status === "rejected", "状态 rejected 解析");

// ② diffNew 只挑未通知的
const all = [{ file: "a.md" }, { file: "b.md" }, { file: "c.md" }];
ok(C.diffNew(all, ["a.md"]).length === 2 && C.diffNew(all, ["a.md"])[0].file === "b.md", "diffNew 过滤已通知");

// ③ buildListHtml 含全部行、急修红底、转义
const html = C.buildListHtml([
  { ts: "t", space: "选股体系", files: "s.js:x", summary: "含<script>", impact: "无", test: "ok", urgent: true },
  { ts: "t2", space: "推送模块", files: "p.js:y", summary: "普通", impact: "无", test: "ok", urgent: false }
], "2026-10-27");
ok(html.includes("待发布清单 2026-10-27") && html.includes("共 2 个请求"), "清单标题与计数");
ok(html.includes("&lt;script&gt;") && !html.includes("<script>"), "HTML 转义防注入");
ok(html.includes("fdecea") && html.includes("🔥急修"), "急修红底标记");
ok(html.indexOf("选股体系") < html.indexOf("推送模块"), "按文件名排序输出");

// ③b 发布看板：四区分区 + 统计 + 状态徽标
const board = C.buildBoardHtml([
  { ts: "t", space: "选股体系", files: "s.js:x", summary: "改A", impact: "无", test: "ok", urgent: true, status: "pending" },
  { ts: "t2", space: "推送模块", files: "p.js:y", summary: "改B", impact: "无", test: "ok", urgent: false, status: "pending" },
  { ts: "t3", space: "复盘模块", files: "r.js:z", summary: "改C", impact: "无", test: "ok", urgent: false, status: "confirmed" },
  { ts: "t4", space: "竞价模块", files: "a.js:w", summary: "改D", impact: "无", test: "ok", urgent: false, status: "published-20261027mq" }
], "2026-10-27");
ok(board.includes("待你确认") && board.includes("已确认 · 待发布") && board.includes("已发布") && board.includes("已驳回"), "看板四分区齐全");
ok(board.indexOf("待你确认") < board.indexOf("已确认 · 待发布"), "分区按流转顺序排列");
ok(board.includes("已发布 20261027mq"), "已发布卡片显示版本号");
ok(board.includes("border-left:4px solid #e53e3e"), "急修卡片红边标记");
ok(board.includes("待确认 <b>2</b>") && board.includes("已确认待发布 <b>1</b>"), "顶部统计正确");
ok(board.indexOf("改A") < board.indexOf("改B"), "看板卡片区内排序稳定");

// 隔离收箱快照的最终传输和联检，不运行实际发布。
const captures = [];
const fakePost = async (host, route, body, headers) => {
  captures.push({route, body, headers});
  return {ok:true,body:{ok:true}};
};
(async () => {
  const linkage=require("./_module_linkage.js");
  const previous=linkage.checkFiles;
  let checked=0;
  linkage.checkFiles=async()=>{checked++;return {ok:true,moduleDetail:[]};};
  try {
    const file="20261027-220000-选股体系.md", listDir=path.join(SANDBOX,"list");
    const historical=path.join(SANDBOX,".notified.json");
    const history=JSON.stringify({files:["old.md"]});
    fs.writeFileSync(historical,history);
    fs.writeFileSync(path.join(SANDBOX,file),md,"utf8");
    const options={box:SANDBOX,listDir,noAutoPublish:true,token:"fixture-service",postImpl:fakePost,
      now:new Date(2026,9,27,22,30)};
    const dry=await C.main({...options,dry:true});
    ok(dry.newCount===1 && dry.total===1,"dry 识别新请求");
    ok(fs.existsSync(path.join(listDir,"待发布清单-2026-10-27.html")),"生成当日清单");
    ok(captures.length===0 && checked===0,"dry 不同步、不联检");
    const first=await C.main(options);
    ok(first.collected.length===1 && first.notified.length===0,"仅记录收箱");
    const again=await C.main(options);
    ok(again.newCount===0 && again.total===1 && checked===1,"幂等收箱");
    ok(captures.length===2 && captures.every(c=>c.route==="/api/release/sync-box"),"维护凭据仅用于同步快照");
    ok(captures.every(c=>c.headers["X-QD-Token"]===options.token && !JSON.stringify(c.body).includes(options.token)),"凭据仅进入请求头");
    ok(captures.every(c=>c.body.requests.length===1),"手机发布看板仍能读取请求快照");
    ok(fs.readFileSync(historical,"utf8")===history,"原通知回执不变");
    const tracker=require("./_change_tracker.js");
    ok(!tracker.hasStage(tracker.getTimeline(file),"notified"),"未伪造通知");
    ok(!fs.existsSync(path.join(SANDBOX,".auto_publish.json")),"没有实际发布");
    console.log("结果："+n+" 通过 / 0 失败");
  } finally {
    linkage.checkFiles=previous;
    fs.rmSync(SANDBOX,{recursive:true,force:true});
    fs.rmSync(process.env.CHANGES_STATE_FILE,{force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
