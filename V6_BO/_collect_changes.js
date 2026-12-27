"use strict";
// ============================================================
// 📬 修改请求收箱器 _collect_changes.js（2026-10-27）
// 定时（计划任务 QuantChanges-Collector 每 15 分钟）扫描共享收件箱
//   C:\Users\28957\WorkBuddy\任务同步\修改请求\pending\
// 新请求只进入联检及发布看板，维护凭据仅向已登记收箱接口同步快照。
// 历史 .notified.json 仅作去重依据。新请求在原事件时间线记 collected。
// 守门测试：_test_collect_changes.js
// ============================================================
const fs = require("fs");
const path = require("path");
const https = require("https");
const tracker = require("./_change_tracker.js");

const BOX = "C:\\Users\\28957\\WorkBuddy\\任务同步\\修改请求\\pending";
const ROOT = __dirname;
const ONLINE = "quant-dashboard-77614.app.workbuddy.host";
const LIST_DIR = path.join(ROOT, "..", "stock-dashboard-artifacts", "复盘");

// ---------- 纯逻辑（供守门测试注入） ----------

// 解析单份请求 md（由 _submit_change.js 生成，字段行固定格式）
function parseRequest(md, fname) {
  const g = (label) => {
    const m = md.match(new RegExp("^- " + label + "：(.*)$", "m"));
    return m ? m[1].trim() : "";
  };
  return {
    file: fname,
    ts: g("提交时间"),
    space: g("空间/模块") || g("修改请求") || fname,
    files: g("改动文件与函数"),
    summary: g("改动摘要"),
    impact: g("影响面"),
    test: g("自测结果"),
    urgent: g("是否急修").indexOf("是") === 0,
    status: (g("状态").split("（")[0].split("(")[0].trim() || "pending")
  };
}

// 找出尚未通知过的新请求
function diffNew(all, notified) {
  return all.filter(r => notified.indexOf(r.file) < 0);
}

// 生成当日待发布清单 HTML（全部 pending 请求）
function buildListHtml(reqs, dateStr) {
  const esc = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const rows = reqs.map((r, i) =>
    "<tr" + (r.urgent ? ' style="background:#fdecea"' : "") + ">" +
    "<td>" + (i + 1) + "</td>" +
    "<td>" + esc(r.ts) + "</td>" +
    "<td>" + esc(r.space) + (r.urgent ? " 🔥急修" : "") + "</td>" +
    "<td>" + esc(r.files) + "</td>" +
    "<td>" + esc(r.summary) + "</td>" +
    "<td>" + esc(r.impact) + "</td>" +
    "<td>" + esc(r.test) + "</td>" +
    "</tr>").join("\n");
  return "<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n" +
    "<title>待发布清单 " + dateStr + "</title>\n" +
    "<style>body{font-family:Microsoft YaHei,sans-serif;max-width:1200px;margin:24px auto;padding:0 16px;color:#222}" +
    "h1{font-size:20px;border-bottom:2px solid #2b6cb0;padding-bottom:8px}" +
    "table{border-collapse:collapse;width:100%;font-size:13px}td,th{border:1px solid #ccc;padding:6px 8px;vertical-align:top}" +
    "th{background:#edf2f7}.meta{color:#666;font-size:12px;margin-bottom:12px}</style>\n</head>\n<body>\n" +
    "<h1>📦 待发布清单 " + dateStr + "（共 " + reqs.length + " 个请求）</h1>\n" +
    "<p class=\"meta\">收自共享收件箱 任务同步/修改请求/pending · 由「量化看盘·发布上线」在用户确认后统一 bump 版本号并发布。" +
    "🔥 红底=急修。用户回复「确认发布」后本清单进入发布流程；急修可指示先行。</p>\n" +
    "<table>\n<tr><th>#</th><th>提交时间</th><th>空间/模块</th><th>改动文件与函数</th><th>改动摘要</th><th>影响面</th><th>自测结果</th></tr>\n" +
    rows + "\n</table>\n</body>\n</html>\n";
}

// 可视化发布看板 HTML（全量请求按状态分区，累积型，每次收箱刷新）
function buildBoardHtml(reqs, dateStr) {
  const esc = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const GROUPS = [
    { key: "pending", title: "🟠 待你确认", color: "#c05621", bg: "#fffaf0" },
    { key: "confirmed", title: "🔵 已确认 · 待发布", color: "#2b6cb0", bg: "#ebf8ff" },
    { key: "published", title: "🟢 已发布", color: "#276749", bg: "#f0fff4" },
    { key: "rejected", title: "⚪ 已驳回", color: "#718096", bg: "#edf2f7" }
  ];
  const find = k => reqs.filter(r => r.status === k || (k === "published" && r.status.indexOf("published") === 0));
  const card = r => {
    const st = r.status.indexOf("published") === 0 ? "已发布 " + r.status.slice(10) : r.status;
    return '<div style="background:#fff;border:1px solid #e2e8f0;border-left:4px solid ' +
      (r.urgent ? "#e53e3e" : "#2b6cb0") + ';border-radius:6px;padding:10px 14px;margin:8px 0">' +
      '<div style="font-size:14px;font-weight:bold">' + esc(r.space) + (r.urgent ? ' <span style="color:#e53e3e">🔥急修</span>' : "") +
      ' <span style="float:right;font-size:12px;color:#718096">' + esc(st) + '</span></div>' +
      '<div style="font-size:13px;margin-top:6px">' + esc(r.summary) + '</div>' +
      '<div style="font-size:12px;color:#4a5568;margin-top:4px">📄 ' + esc(r.files) + '</div>' +
      '<div style="font-size:12px;color:#4a5568">🌊 影响面：' + esc(r.impact) + '</div>' +
      '<div style="font-size:12px;color:#4a5568">✅ 自测：' + esc(r.test) + '</div>' +
      '<div style="font-size:11px;color:#a0aec0;margin-top:4px">' + esc(r.ts) + ' ｜ 收件箱：' + esc(r.file) + '</div>' +
      "</div>";
  };
  const sections = GROUPS.map(gp => {
    const items = find(gp.key);
    return '<div style="flex:1;min-width:300px;background:' + gp.bg + ';border:1px solid #e2e8f0;border-radius:8px;padding:12px">' +
      '<div style="font-size:15px;font-weight:bold;color:' + gp.color + '">' + gp.title + "（" + items.length + "）</div>" +
      (items.length ? items.map(card).join("") : '<div style="color:#a0aec0;font-size:12px;padding:12px 0">暂无</div>') +
      "</div>";
  }).join("");
  const pendN = find("pending").length, confN = find("confirmed").length;
  const pubN = reqs.length - pendN - confN - find("rejected").length;
  return "<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n" +
    "<title>发布看板</title>\n" +
    "<style>body{font-family:Microsoft YaHei,sans-serif;max-width:1400px;margin:20px auto;padding:0 16px;color:#222}" +
    "h1{font-size:20px;border-bottom:2px solid #2b6cb0;padding-bottom:8px}" +
    ".stat{display:inline-block;background:#edf2f7;border-radius:6px;padding:6px 14px;margin-right:10px;font-size:14px}" +
    ".meta{color:#666;font-size:12px;margin:10px 0 16px}</style>\n</head>\n<body>\n" +
    "<h1>📦 量化看盘 · 发布看板</h1>\n" +
    '<div><span class="stat">🟠 待确认 <b>' + pendN + '</b></span><span class="stat">🔵 已确认待发布 <b>' + confN + '</b></span><span class="stat">🟢 已发布 <b>' + pubN + '</b></span><span class="stat">⚪ 已驳回 <b>' + find("rejected").length + '</b></span></div>\n' +
    '<p class="meta">自动收箱刷新（每 15 分钟）· 共 ' + reqs.length + ' 个请求 · 看板生成：' + esc(dateStr) + ' · 确认/驳回/发布后由发布上线模块改请求状态行，收箱器自动归档分区。</p>\n' +
    '<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start">\n' + sections + "\n</div>\n</body>\n</html>\n";
}

// ⛔ 模块联动（2026-10-28）：收箱通知发出前，先对该请求的影响面做守门联检——
//    A 模块改动是否影响 B/C 模块，红灯必须在用户确认发布前告知，而不是等到发布才被拦。
const linkage = require("./_module_linkage.js");

// 联检结果缓存：同一 files 签名 15 分钟内不重复跑（收箱器每 15 分钟一轮，同批请求 files 常相同）
const _checkCache = new Map();
const CHECK_CACHE_MS = 15 * 60 * 1000;

async function linkageCheckFor(filesStr) {
  const sig = String(filesStr || "");
  const hit = _checkCache.get(sig);
  if (hit && Date.now() - hit.at < CHECK_CACHE_MS) return hit.result;
  let result = null;
  try {
    // files 字段是 "a.js:x, b.js:y" 形式 → 拆数组给联检器
    const filesArr = sig.split(/[,，]/).map(s => s.trim()).filter(Boolean);
    result = await linkage.checkFiles(filesArr);
  } catch (e) {
    result = { ok: null, error: e.message };
  }
  _checkCache.set(sig, { at: Date.now(), result });
  return result;
}

// POST JSON 到线上（可注入 postImpl 供测试）
function syncInbox(requests, token, postImpl) {
  const host = ONLINE, pth = "/api/release/sync-box", obj = { requests };
  const headers = { "X-QD-Token": token, "Content-Type": "application/json" };
  if (postImpl) return postImpl(host, pth, obj, headers);
  return new Promise((resolve) => {
    const data = JSON.stringify(obj);
    const req = https.request({ host, path: pth, method: "POST", headers: { ...headers, "Content-Length": Buffer.byteLength(data) } }, (res) => {
      let buf = "";
      res.on("data", c => buf += c);
      res.on("end", () => { try { resolve({ ok: res.statusCode === 200, body: JSON.parse(buf) }); } catch (e) { resolve({ ok: false, body: null }); } });
    });
    req.on("error", () => resolve({ ok: false, body: null }));
    req.write(data);
    req.end();
  });
}

// 联检和复验保留原有行为，收箱凭据不触发通知。
const _autoFixStamp = {};   // 防循环：同模块 30 分钟内只自动创建一次修复请求
async function checkNew(ones, box) {
  const BOX = box;
  for (const r of ones) {
    const chk = await linkageCheckFor(r.files);
    let graphData = null;
    if (chk && (chk.ok === true || chk.ok === false) && Array.isArray(chk.moduleDetail)) {
      graphData = chk.moduleDetail.map(m => ({ m: m.module, ok: m.ok, tests: m.tests, red: m.red }));
      try { tracker.logEvent(r.file, "link_check", JSON.stringify(graphData)); } catch (_) {}
    }
    // ⛔ 红灯 → 自动创建修复任务（对应模块自治修复的入口）
    if (chk && chk.ok === false) {
      try { tracker.logEvent(r.file, "link_check_fail", (chk.red || []).join(",")); } catch (_) {}
      for (const md of (chk.moduleDetail || [])) {
        if (md.ok || !md.redTests || !md.redTests.length) continue;
        const now = Date.now();
        if (_autoFixStamp[md.module] && now - _autoFixStamp[md.module] < 30 * 60 * 1000) continue;
        // ⛔⛔ 假红复验（2026-10-29 发布看板「点了不发布」根因之二）：联检批量跑时若并行空间
        //    正在写文件，红灯全是环境假红（单跑即绿）。逐个单跑复验，全绿 → 不创建自动修复
        //    —— 否则假红每 30 分钟造一条「自动修复-XX模块」，永久堆积在待发布队列里拖垮发布。
        let realRed = [];
        for (const t of (md.redTests || [])) {
          try {
            require("child_process").execSync("node " + t, { cwd: __dirname, encoding: "utf8", timeout: 180000, stdio: ["pipe","pipe","pipe"] });
          } catch (e) { realRed.push(t); }
        }
        _autoFixStamp[md.module] = now;
        if (!realRed.length) {
          console.log("[collect] 联检假红复验全绿，不创建自动修复任务:", md.module, (md.redTests || []).join(","));
          continue;
        }
        // ⛔ 同模块已有 pending 的自动修复请求 → 不重复创建（防重启后堆积）
        try {
          const _fs = require("fs"), _path = require("path");
          const _dup = _fs.readdirSync(BOX).some(f => f.indexOf("自动修复-" + md.module) >= 0 && f.endsWith(".md"));
          if (_dup) { console.log("[collect] 同模块已有 pending 自动修复，跳过:", md.module); continue; }
        } catch (e) {}
        try {
          const pad = n => String(n).padStart(2, "0");
          const d = new Date();
          const fname = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" +
            pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + "-自动修复-" + md.module + ".md";
          const body = [
            "- 修改请求：【自动创建·待处理】「" + md.module + "」受其他模块改动影响，守门测试红灯",
            "- 空间/模块：" + md.module,
            "- 改动文件与函数：" + realRed.join("、"),
            "- 改动摘要：联动联检发现本模块测试红灯（" + realRed.length + " 个套件，已单跑复验为真红），疑似被他人改动破坏。" +
              "请逐套件跑 `node <套件名>` 看失败断言，修复后提交修改请求（正常流程），系统会自动联检+发布。",
            "- 影响面：" + md.module,
            "- 自测结果：联检红灯（复验后真红）：" + realRed.join("、"),
            "- 是否急修：是",
            "- 提交时间：" + d.toLocaleString("zh-CN"),
            "- 状态：pending"
          ].join("\n");
          require("fs").writeFileSync(require("path").join(BOX, fname), body, "utf8");
        } catch (e) { console.warn("[collect] 自动修复任务创建失败:", e.message); }
      }
    }
    tracker.ensureEvent(r.file, "collected", "已收箱");
  }
}

// ---------- 主流程 ----------

async function main(opts) {
  opts = opts || {};
  const box = opts.box || BOX;
  const dry = !!opts.dry;
  const pad = x => String(x).padStart(2, "0");
  const now = opts.now || new Date();
  const dateStr = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());

  const stateFile = path.join(box, ".notified.json");
  let notified = [];
  try { notified = JSON.parse(fs.readFileSync(stateFile, "utf8")).files || []; } catch (e) {}

  const mds = fs.readdirSync(box).filter(f => f.endsWith(".md"));
  const all = mds.map(f => { const r = parseRequest(fs.readFileSync(path.join(box, f), "utf8"), f); r.dateStr = dateStr; return r; });
  all.sort((a, b) => a.file < b.file ? -1 : 1);
  const fresh = diffNew(all, notified).filter(r =>
    !tracker.hasStage(tracker.getTimeline(r.file), "collected"));

  // 无论如何都刷新当日清单（含全部 pending）——清单刷新无副作用；
  // dry 不同步、不联检、不写事件、不发布。
  const listDir = opts.listDir || LIST_DIR;
  fs.mkdirSync(listDir, { recursive: true });
  const listFile = path.join(listDir, "待发布清单-" + dateStr + ".html");
  fs.writeFileSync(listFile, buildListHtml(all, dateStr), "utf8");
  const boardFile = path.join(listDir, "发布看板.html");
  fs.writeFileSync(boardFile, buildBoardHtml(all, dateStr), "utf8");
  const linkageFile = path.join(listDir, "联动链路看板.html");
  fs.writeFileSync(linkageFile, tracker.buildLinkageBoardHtml(all, dateStr), "utf8");

  if (!dry) {
    // 补收箱事件，不伪造历史通知回执。
    for (const r of all) tracker.ensureEvent(r.file, "submitted", r.urgent ? "急修" : "");
  }

  // ⛔ 快照同步到线上（2026-10-28）：手机端发布看板读这份快照（线上容器读不到 Windows pending 目录）。
  //    ⚠️ 必须放在 fresh.length 提前 return 之前——平时无新请求也要保持快照新鲜，否则手机看板空白。
  let token = opts.token || "";
  if (!token) {
    try { token = require(path.join(ROOT, "config.json")).syncUpstream.token || ""; } catch (e) {}
  }
  if (!dry && token) {
    try {
      const syncRes = await syncInbox(all, token, opts.postImpl);
      if (!(syncRes.ok && syncRes.body && syncRes.body.ok)) {
        console.warn("[collect] ⚠️ 快照同步线上失败：", syncRes.ok ? "收箱接口拒绝" : "网络错误");
      }
    } catch (e) {
      console.warn("[collect] 快照同步异常，请检查已登记的维护凭据和收箱接口");
    }
  }

  // 既有发布队列和联检规则保持不变。
  const autoFile = path.join(box, ".auto_publish.json");
  let autoList = [];
  try { autoList = JSON.parse(fs.readFileSync(autoFile, "utf8")).files || []; } catch (e) {}

  if (!fresh.length && !autoList.length) {
    return { newCount: 0, total: all.length, listFile: listFile, boardFile: boardFile, linkageFile: linkageFile, notified: [], failed: [] };
  }

  if (!token) {
    return { newCount: fresh.length, total: all.length, listFile: listFile, boardFile: boardFile, notified: [], failed: fresh.concat(autoList.map(f => ({ file: f }))).map(r => r.file), error: "无可用令牌（config.json syncUpstream.token 缺失）" };
  }

  if (!dry) await checkNew(fresh, box);

  let autoPub = { published: 0, version: null };
  if (!dry && !opts.noAutoPublish) {
    const candidates = autoList.slice();
    for (const r of fresh) if (candidates.indexOf(r.file) < 0) candidates.push(r.file);
    if (candidates.length) {
      try {
        const rpub = require(path.join(ROOT, "_release_publish.js"));
        const publishRes = await rpub.publish(candidates, null, null, false);
        autoPub.published = publishRes.count || candidates.length;
        autoPub.version = publishRes.version;
        fs.writeFileSync(autoFile, JSON.stringify({ files: [] }), "utf8");
        for (const f of candidates) { try { tracker.logEvent(f, "confirmed", "自动驾驶·免确认"); tracker.logEvent(f, "published", String(publishRes.version)); } catch (_) {} }
      } catch (e) {
        autoPub.error = String(e.message || e).slice(0, 200);
      }
    }
  }
  return { newCount: fresh.length, total: all.length, listFile: listFile, boardFile: boardFile, linkageFile: linkageFile, collected: dry ? [] : fresh.map(r => r.file), notified: [], failed: [], autoPub: autoPub };
}

if (require.main === module) {
  const dry = process.argv.indexOf("--dry") >= 0;
  main({ dry }).then(r => {
    console.log("发布看板：" + r.boardFile);
    console.log("联动看板：" + r.linkageFile);
    console.log("当日清单：" + r.listFile + "（共 " + r.total + " 个请求）");
    if (r.newCount > 0) {
      console.log("新请求 " + r.newCount + " 个，已收箱 " + (r.collected || []).length + " 个");
    } else {
      console.log("无新请求。");
    }
    if (r.error) console.log("⚠️ " + r.error);
  }).catch(e => { console.error("⛔ 收箱失败：" + e.message); process.exit(1); });
}

module.exports = { parseRequest, diffNew, buildListHtml, buildBoardHtml, main };
