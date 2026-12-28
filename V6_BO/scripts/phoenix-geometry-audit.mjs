#!/usr/bin/env node
// phoenix-geometry-audit.mjs — 凤凰 UI 线批次 G：双端静态几何审计（零费用，不下载浏览器）。
//
// 覆盖两面：tianshu.html（40 卡面）与 muse-live（muse-live.html + muse-live.js 联调面）。
// 只做静态源码审计：断点显式存在性、触控目标、证据文字、输入字号、
// overflow-x:hidden 假绿风险、toast/modal 层级。真实渲染 / 真机 / boundingBox
// 出界与遮挡一律标「未验证」，不冒充通过（见里程碑2清单双端条）。
//
// 用法：node V6_BO/scripts/phoenix-geometry-audit.mjs [--json] [--root <nova目录>]
// 退出码：有 FAIL 时 1（可作门禁），全 PASS/未验证时 0。本脚本只报告，不改业务文件。

import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const BREAKPOINTS = [375, 402, 430, 1024, 1280, 1440];
export const TOUCH_MIN = 44; // 主操作触控目标下限 px
export const EVIDENCE_MIN = 12; // 证据文字下限 px
export const INPUT_MIN = 16; // 输入字号下限 px（低于此 iOS 聚焦自动放大）

const SURFACES = [
  { id: "tianshu", label: "tianshu.html（40卡面）", files: ["tianshu.html"] },
  { id: "muse-live", label: "muse-live（联调面）", files: ["muse-live.html", "muse-live.js"] },
];

// ---------- 基础工具 ----------
const lineOf = (text, index) => text.slice(0, index).split("\n").length;
const px = (v) => {
  if (v == null) return null;
  const t = String(v).trim(); if (t === "0") return 0;
  const m = t.match(/^(-?[\d.]+)px$/);
  return m ? Number(m[1]) : null;
};

// 去注释但保留换行，使行号与原文件一致。
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, " "));
}

// ---------- CSS 解析（够用即可：规则、@media 嵌套、声明） ----------
// 返回 [{selector, decls:{prop:value}, media:[条件...], file, line}]
export function parseCss(css, file, lineOffset = 0) {
  const text = stripComments(css);
  const rules = [];
  function parseBlock(start, end, media) {
    let i = start;
    while (i < end) {
      const open = text.indexOf("{", i);
      if (open === -1 || open >= end) break;
      const prelude = text.slice(i, open).trim();
      // 找配对 }
      let depth = 1, j = open + 1;
      while (j < end && depth > 0) {
        if (text[j] === "{") depth++;
        else if (text[j] === "}") depth--;
        j++;
      }
      const bodyStart = open + 1, bodyEnd = j - 1;
      if (/^@media/i.test(prelude)) {
        parseBlock(bodyStart, bodyEnd, [...media, prelude.replace(/^@media/i, "").trim()]);
      } else if (/^@/.test(prelude)) {
        // @keyframes 等跳过（内部百分比块不是选择器规则）
      } else if (prelude) {
        const decls = {};
        for (const part of text.slice(bodyStart, bodyEnd).split(";")) {
          const c = part.indexOf(":");
          if (c > 0) decls[part.slice(0, c).trim().toLowerCase()] = part.slice(c + 1).trim();
        }
        for (const sel of splitSelectorList(prelude)) {
          const selector = sel.trim();
          if (selector) rules.push({ selector, decls, media, file, line: lineOffset + lineOf(text, i + text.slice(i, open).search(/\S/)) });
        }
      }
      i = j;
    }
  }
  parseBlock(0, text.length, []);
  return rules;
}

function splitSelectorList(prelude) {
  const parts = []; let depth = 0, cur = "";
  for (const ch of prelude) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { parts.push(cur); cur = ""; } else cur += ch;
  }
  if (cur) parts.push(cur);
  return parts;
}

// 从 HTML 抽 <style> 块并解析；JS 文件只扫内联样式声明（font-size/min-height 等）。
export function collectRules(surface, read) {
  const rules = [], texts = {};
  for (const f of surface.files) {
    const text = read(f);
    texts[f] = text;
    if (f.endsWith(".html")) {
      for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) {
        rules.push(...parseCss(m[1], f, lineOf(text, m.index + m[0].indexOf(m[1])) - 1));
      }
    }
  }
  return { rules, texts };
}

// 同选择器后写覆盖先写（粗级联：忽略特异性，body.mobi/desk/rail 前缀归一后合并）。
const normSel = (s) => s.replace(/^body\.(mobi|desk|rail)\s+/, "").trim();
function mergedBySelector(rules) {
  const map = new Map();
  for (const r of rules) {
    const key = normSel(r.selector);
    const prev = map.get(key) || { selector: key, decls: {}, sources: [], propSources: {} };
    Object.assign(prev.decls, r.decls);
    for (const prop of Object.keys(r.decls)) prev.propSources[prop] = `${r.file}:${r.line}`;
    prev.sources.push(`${r.file}:${r.line}${r.media.length ? ` @media ${r.media.join(" ")}` : ""}`);
    map.set(key, prev);
  }
  return map;
}

// padding 简写 -> [上, 右, 下, 左] px（非 px 返回 null）
function paddingBox(v) {
  if (!v) return null;
  const parts = v.trim().split(/\s+/).map(px);
  if (parts.some((p) => p == null)) return null;
  if (parts.length === 1) return [parts[0], parts[0], parts[0], parts[0]];
  if (parts.length === 2) return [parts[0], parts[1], parts[0], parts[1]];
  if (parts.length === 3) return [parts[0], parts[1], parts[2], parts[1]];
  return parts.slice(0, 4);
}

// 触控高度估算：显式 height/min-height 优先；否则 padding 上下 + 字号×行高。
// 多行/纵向 flex 内容估算不可靠，返回 {h:null, why} 交未验证，不假判。
function estimateHeight(decls, baseDecls) {
  const d = { ...baseDecls, ...decls };
  const explicit = Math.max(px(d["min-height"]) ?? 0, px(d.height) ?? 0);
  if (explicit > 0) return { h: explicit, why: `显式 ${d["min-height"] ? "min-height" : "height"}=${explicit}px` };
  if (d["flex-direction"] === "column") return { h: null, why: "纵向 flex 多行内容，静态估算不可靠" };
  const pad = paddingBox(d.padding);
  const font = px(d["font-size"]);
  if (pad && font) {
    const lh = d["line-height"] && /^[\d.]+$/.test(d["line-height"]) ? Number(d["line-height"]) : 1.55;
    return { h: Math.round((pad[0] + pad[2] + font * lh) * 10) / 10, why: `估算 padding ${pad[0]}+${pad[2]} + 字号 ${font}×行高 ${lh}` };
  }
  if (pad) return { h: null, why: "有 padding 无字号，继承字号未知" };
  return { h: null, why: "无显式高度/padding，靠内容撑高" };
}

// ---------- 各检查 ----------
function checkBreakpoints(surface, rules, texts, out) {
  const mediaConds = [...new Set(rules.flatMap((r) => r.media))];
  const jsText = Object.values(texts).join("\n");
  // 补验收B 分类修正（依据：里程碑2要求的是 375/402/430/1024/1280/1440
  // 矩阵实测，不是每个宽度各写一条媒体查询；流式布局由更宽的 max-width
  // 查询覆盖即生效，为凑显式断点加空查询属形式主义）。显式/覆盖/桌面基础
  // 布局均判覆盖 PASS，矩阵未实测另列未验证；但固定宽布局（html/body/
  // main/.shell 等 width/min-width 超过该宽度且无覆盖查询）仍 FAIL。
  const fixedLayout = rules.filter((r) =>
    /^(html|body|main|\.shell|#shell|#main)$/.test(r.selector) &&
    [px(r.decls.width), px(r.decls["min-width"])].some((v) => v != null));
  for (const w of BREAKPOINTS) {
    const explicitMedia = mediaConds.filter((c) => new RegExp(`(?:max|min)-width\\s*:\\s*${w}px`).test(c));
    const explicitJs = new RegExp(`innerWidth\\s*(?:>=|>|<=|<|===?)\\s*${w}\\b|matchMedia\\([^)]*${w}px`).test(jsText);
    const covering = mediaConds.filter((c) => {
      const m = c.match(/max-width\s*:\s*([\d.]+)px/);
      return m && Number(m[1]) >= w;
    });
    const fixedWide = fixedLayout.filter((r) =>
      [px(r.decls.width), px(r.decls["min-width"])].some((v) => v != null && v > w));
    if (fixedWide.length && !covering.length && !explicitMedia.length) {
      out.push({ surface, check: `断点 ${w}px 覆盖`, status: "FAIL",
        detail: `固定宽布局 ${fixedWide.map((r) => `${r.selector} (${r.file}:${r.line})`).join("、")} ` +
          `超过 ${w}px 且无覆盖查询，该宽度必然横向溢出` });
    } else if (explicitMedia.length || explicitJs) {
      out.push({ surface, check: `断点 ${w}px 覆盖`, status: "PASS",
        detail: explicitMedia.length ? `显式 @media ${explicitMedia.join(" / ")}` : `JS innerWidth 与 ${w} 比较（双版本切换）` });
    } else if (covering.length) {
      out.push({ surface, check: `断点 ${w}px 覆盖`, status: "PASS",
        detail: `无 ${w}px 显式断点，由 ${covering.join(" / ")} 流式覆盖（显式空查询不作要求）；该宽度几何实测见矩阵未验证项` });
    } else if (w >= 1024) {
      out.push({ surface, check: `断点 ${w}px 覆盖`, status: "PASS",
        detail: `靠基础（桌面）流式布局，无固定宽布局超过 ${w}px；该宽度几何实测见矩阵未验证项` });
    } else {
      out.push({ surface, check: `断点 ${w}px 覆盖`, status: "FAIL",
        detail: `无 ${w}px 显式断点且无更宽 max-width 查询覆盖，移动宽度无响应式规则` });
    }
  }
  out.push({ surface, check: "断点矩阵实测（375/402/430/1024/1280/1440×明暗×edit/view）", status: "未验证",
    detail: "本地无 playwright 且零费用不下载；靠推送后 CI V6 UI Browser Geometry + 真机，静态审计不冒充" });
}

const TARGET_CLASS = new Set(["btn","icon-btn","identity-btn","drawer-close","refresh-capsule","switch","chan","pool","step","ditem","dgroup-head","quote-row","desk-identity","more"]);
function isInteractive(selector) {
  if (/:(hover|focus|active|disabled|checked|visited|focus-visible)/.test(selector)) return false;
  if (/::/.test(selector)) return false;
  const last = selector.split(/[\s>+~]+/).pop();
  if (/^(button|a|input|select|textarea|summary)([.:#[]|$)/.test(last)) return true;
  const classes = [...last.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((m) => m[1]);
  return classes.some((c) => TARGET_CLASS.has(c)) && /^[.#]/.test(last);
}
const VARIANT_RE = /\.(active|done|current|sel|stale|failed|danger|primary|ghost|live|warn|show|open|collapsed|main)$/;

function checkTouch(surface, rules, out) {
  const merged = mergedBySelector(rules);
  // 裸元素基础规则（如 muse-live button,input{...min-height:44px}）供控件继承。
  const baseFor = (sel) => {
    const el = sel.match(/(button|input|select|textarea|summary|a)\b/)?.[1];
    const base = el && merged.has(el) ? { ...merged.get(el).decls } : {};
    const stripped = sel.replace(VARIANT_RE, "");
    if (stripped !== sel && merged.has(stripped)) Object.assign(base, merged.get(stripped).decls);
    const last = sel.split(/[\s>+~]+/).pop().replace(/:[a-z-]+(\([^)]*\))?/g, "");
    for (const m of last.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
      const cls = "." + m[1];
      if (cls !== sel && merged.has(cls)) Object.assign(base, merged.get(cls).decls);
    }
    return base;
  };
  const pass = [], fail = [], unknown = [];
  for (const { selector, decls, sources } of merged.values()) {
    if (!isInteractive(selector)) continue;
    // 纯状态变体（.btn.primary 等）与基控件同一目标，变体未改几何则不重复计。
    const stripped = selector.replace(VARIANT_RE, "");
    if (stripped !== selector && merged.has(stripped) &&
        !["height","min-height","padding","font-size","width"].some((p) => p in decls)) continue;
    if (/\.switch input$/.test(selector)) { // 高度=父 .switch 固定高
      const sw = merged.get(".switch")?.decls || {};
      const h = px(sw.height);
      (h != null && h < TOUCH_MIN ? fail : unknown).push(`${selector} 父.switch 高 ${h ?? "?"}px (${sources.at(-1)})`);
      continue;
    }
    if (/checkline input$/.test(selector)) {
      unknown.push(`${selector} 复选框本体 ${decls.width || "?"}×${decls.height || "?"}，整行 label 是否可点静态不可判 (${sources.at(-1)})`);
      continue;
    }
    const { h, why } = estimateHeight(decls, baseFor(selector));
    const w = px(decls.width);
    const entry = `${selector} 高${h ?? "?"}px${w != null ? ` 宽${w}px` : ""}（${why}）(${sources.at(-1)})`;
    if (h == null) unknown.push(entry);
    else if (h < TOUCH_MIN && h >= TOUCH_MIN - 1 && why.startsWith("估算")) unknown.push(entry + "（估算距44px不足1px，行高假设误差内）");
    else if (h < TOUCH_MIN || (w != null && w < TOUCH_MIN && px(decls.height) != null)) fail.push(entry);
    else pass.push(entry);
  }
  out.push({ surface, check: `触控目标 ≥${TOUCH_MIN}px（达标 ${pass.length} 个选择器）`, status: pass.length ? "PASS" : "未验证",
    detail: pass.join("；") || "无可静态判定达标的控件选择器" });
  for (const f of fail) out.push({ surface, check: `触控目标 ≥${TOUCH_MIN}px`, status: "FAIL", detail: f });
  for (const u of unknown) out.push({ surface, check: `触控目标 ≥${TOUCH_MIN}px`, status: "未验证", detail: u });
}

const EVIDENCE_RE = /(ev-|evidence|card-src|chan-sub|score-row|sf-hint|sf-foot|bind-row|clue|hub-card \.ids|tabs button \.fresh|demo-inline|\.tag\b|chart-note|detect-item \.meta|strat-card \.meta|kpi \.sub|pool \.st|kv span|\.meta\b|stamp)/;
function checkEvidenceText(surface, rules, texts, out) {
  const merged = mergedBySelector(rules);
  const bad = [], ok = [], otherSmall = [];
  for (const { selector, decls, sources } of merged.values()) {
    const fs = px(decls["font-size"]);
    if (fs == null) continue;
    const entry = `${selector} ${fs}px (${sources.at(-1)})`;
    if (EVIDENCE_RE.test(selector)) (fs < EVIDENCE_MIN ? bad : ok).push(entry);
    else if (fs < EVIDENCE_MIN) otherSmall.push(entry);
  }
  // 内联 style 小字（HTML/JS 模板）
  for (const [file, text] of Object.entries(texts)) {
    for (const m of text.matchAll(/style\s*=\s*["'][^"']*?font-size:\s*([\d.]+)px/g)) {
      if (Number(m[1]) < EVIDENCE_MIN) {
        otherSmall.push(`内联 font-size:${m[1]}px (${file}:${lineOf(text, m.index)})`);
      }
    }
  }
  out.push({ surface, check: `证据文字 ≥${EVIDENCE_MIN}px（达标 ${ok.length} 个选择器）`, status: ok.length ? "PASS" : "未验证",
    detail: ok.join("；") || "未识别到证据类选择器" });
  for (const b of bad) out.push({ surface, check: `证据文字 ≥${EVIDENCE_MIN}px`, status: "FAIL", detail: b });
  if (otherSmall.length) out.push({ surface, check: `非证据小字 <${EVIDENCE_MIN}px 清单（装饰/导航类，是否豁免待裁定）`, status: "未验证",
    detail: [...new Set(otherSmall)].join("；") });
}

function checkInputs(surface, rules, texts, out) {
  const merged = mergedBySelector(rules);
  for (const sel of ["input", "select", "textarea", ".input", "select.input", "textarea.input"]) {
    let fs = null, src = null;
    for (const r of rules) {
      if (r.media.length || normSel(r.selector) !== sel) continue;
      const v = px(r.decls["font-size"]);
      if (v != null) { fs = v; src = `${r.file}:${r.line}`; }
    }
    if (fs == null) continue;
    out.push({ surface, check: `输入字号 ≥${INPUT_MIN}px（${sel} 基础规则）`, status: fs >= INPUT_MIN ? "PASS" : "FAIL",
      detail: `${sel} font-size:${fs}px (${src})` });
  }
  // 移动端媒体查询内的输入字号覆盖
  for (const r of rules) {
    if (!r.media.some((c) => /max-width/.test(c))) continue;
    if (!/^(button,)?(input|select|textarea|\.input)/.test(r.selector) && !/^(input|select|textarea)$/.test(r.selector)) continue;
    const fs = px(r.decls["font-size"]);
    if (fs != null) out.push({ surface, check: `输入字号 ≥${INPUT_MIN}px（${r.selector} @media ${r.media.join(" ")}）`,
      status: fs >= INPUT_MIN ? "PASS" : "FAIL", detail: `font-size:${fs}px (${r.file}:${r.line})` });
  }
  // HTML 中无 .input 类、又无裸元素规则兜底的文本类输入：字号靠浏览器默认。
  const hasBareInputRule = merged.has("input") && px(merged.get("input").decls["font-size"]) != null;
  if (!hasBareInputRule) {
    for (const [file, text] of Object.entries(texts)) {
      if (!file.endsWith(".html")) continue;
      for (const m of text.matchAll(/<input\b[^>]*>/gi)) {
        const tag = m[0];
        const type = (tag.match(/type=['"]([^'"]+)['"]/i)?.[1] || "text").toLowerCase();
        if (["checkbox", "radio", "hidden", "file", "range", "color"].includes(type)) continue;
        if (/class=['"][^'"]*\binput\b/.test(tag)) continue;
        out.push({ surface, check: `输入字号 ≥${INPUT_MIN}px（无 .input 类输入）`, status: "FAIL",
          detail: `${tag.slice(0, 90)} 无 .input 类且无裸 input 字号规则，靠浏览器默认字号（iOS 放大风险）(${file}:${lineOf(text, m.index)})` });
      }
    }
  }
}

function checkOverflow(surface, rules, texts, out) {
  const globalHidden = rules.filter((r) =>
    /^(html|body)(,|$)/.test(r.selector) || r.selector === "html" || r.selector === "body")
    .filter((r) => /hidden/.test(r.decls["overflow-x"] || ""));
  // 宽内容风险点：min-width / 固定 width 超过最小手机宽 375
  const wide = [];
  for (const r of rules) {
    for (const prop of ["min-width", "width"]) {
      const v = px(r.decls[prop]);
      if (v != null && v > 375) wide.push(`${r.selector} ${prop}:${v}px (${r.file}:${r.line})`);
    }
    const mm = (r.decls["grid-template-columns"] || "").match(/minmax\(([\d.]+)px/);
    if (mm && Number(mm[1]) > 375) wide.push(`${r.selector} grid minmax:${mm[1]}px (${r.file}:${r.line})`);
  }
  const scrollContainers = [...new Set(rules.filter((r) => /auto|scroll/.test(r.decls["overflow-x"] || ""))
    .map((r) => `${r.selector} (${r.file}:${r.line})`))];
  // 补验收B 分类修正：overflow-x:hidden 本身不是缺陷（防装饰出血的合法护栏），
  // 缺陷是它掩盖未隔离的宽内容。宽表若有横向滚动容器（.twrap/.fy-table-wrap
  // 等 overflow-x:auto 规则）视为已隔离；其余 width/min-width>375 且无
  // max-width 护栏者为未隔离宽内容。hidden+未隔离=掩盖实证 FAIL；
  // 未隔离宽内容无论有无 hidden 均 FAIL；hidden 单独存在=未验证
  // （boundingBox 未实测另列），无 hidden 且无未隔离宽内容=PASS。
  const hasTableWrap = rules.some((r) =>
    /(twrap|table-wrap)/.test(r.selector) && /auto|scroll/.test(r.decls["overflow-x"] || r.decls.overflow || ""));
  const uncontained = [];
  for (const r of rules) {
    for (const prop of ["min-width", "width"]) {
      const v = px(r.decls[prop]);
      if (v == null || v <= 375) continue;
      if (/^(table|\.fy-table|\.dash-table)$/.test(r.selector) && hasTableWrap) continue;
      if (r.decls["max-width"] && /100%|100vw|calc\(|min\(/.test(r.decls["max-width"])) continue;
      uncontained.push(`${r.selector} ${prop}:${v}px (${r.file}:${r.line})`);
    }
    const mm = (r.decls["grid-template-columns"] || "").match(/minmax\(([\d.]+)px/);
    if (mm && Number(mm[1]) > 375)
      uncontained.push(`${r.selector} grid minmax:${mm[1]}px (${r.file}:${r.line})`);
  }
  const wideNote = `宽内容风险点 ${wide.length} 处：${[...new Set(wide)].slice(0, 12).join("；") || "无"}` +
    `；横向滚动容器（已隔离）：${scrollContainers.join("；") || "无"}`;
  if (uncontained.length) {
    out.push({ surface, check: "overflow-x:hidden 假绿风险", status: "FAIL",
      detail: (globalHidden.length
        ? `全局 ${globalHidden.map((r) => `${r.selector} (${r.file}:${r.line})`).join("、")} 掩盖未隔离宽内容，只查 scrollWidth 必假绿；`
        : "存在未隔离宽内容，窄屏必然横向溢出；") +
        `未隔离：${[...new Set(uncontained)].slice(0, 12).join("；")}。${wideNote}` });
  } else if (globalHidden.length) {
    out.push({ surface, check: "overflow-x:hidden 假绿风险", status: "未验证",
      detail: `全局 ${globalHidden.map((r) => `${r.selector} (${r.file}:${r.line})`).join("、")} 存在，` +
        `但静态未发现未隔离宽内容；是否掩盖真实溢出须 boundingBox 实测，不冒充通过。${wideNote}` });
  } else {
    out.push({ surface, check: "overflow-x:hidden 假绿风险", status: "PASS",
      detail: `无全局 overflow-x:hidden 且无未隔离宽内容（宽表由滚动容器隔离）；${wideNote}` });
  }
  out.push({ surface, check: "横向出界/遮挡实测（boundingBox）", status: "未验证",
    detail: "静态审计无法判定真实布局出界与遮挡；待 CI 几何检查/真机" });
}

function checkLayers(surface, rules, out) {
  const merged = mergedBySelector(rules);
  const zOf = (sels) => {
    for (const s of sels) {
      const hit = merged.get(s);
      const z = hit && /^-?\d+$/.test(hit.decls["z-index"] || "") ? Number(hit.decls["z-index"]) : null;
      if (z != null) return { sel: s, z, src: hit.propSources["z-index"] || hit.sources.at(-1) };
    }
    return null;
  };
  const toast = zOf([".toast", "#toast"]);
  const modal = zOf([".modal-back", ".overlay.show", ".overlay", "#mask.show"]);
  const others = [".locked", ".side-drawer", ".side-back", ".refresh-drawer", ".drawer-back", ".bottomnav", "#bottomNav", ".bottombar", ".topbar", ".centerHead"]
    .map((s) => zOf([s, ...[...merged.keys()].filter((k) => k.startsWith(s + ":") || k.startsWith(s + "."))])).filter(Boolean);
  if (!toast || !modal) {
    out.push({ surface, check: "toast/modal 层级", status: "未验证",
      detail: `toast=${toast ? toast.z : "未找到"} modal=${modal ? modal.z : "未找到"}，静态不可判` });
    return;
  }
  out.push({ surface, check: "toast 高于 modal（不被遮挡）", status: toast.z > modal.z ? "PASS" : "FAIL",
    detail: `${toast.sel} z-index:${toast.z} (${toast.src}) vs ${modal.sel} z-index:${modal.z} (${modal.src})` +
      (toast.z > modal.z ? "" : "；modal 打开时 toast 被遮挡") });
  const above = others.filter((o) => o.z > toast.z);
  out.push({ surface, check: "toast 与其它浮层层级清单", status: above.length ? "未验证" : "PASS",
    detail: others.map((o) => `${o.sel}:${o.z}`).join(" ") +
      (above.length ? `；高于 toast 的有 ${above.map((o) => `${o.sel}:${o.z}`).join(" ")}，是否应遮 toast 待裁定（如 locked 锁屏）` : "；均低于 toast") });
}

// ---------- 主流程 ----------
export function audit(rootDir) {
  const out = [];
  for (const surface of SURFACES) {
    const read = (f) => {
      const p = join(rootDir, f);
      if (!existsSync(p)) throw new Error(`缺文件 ${p}`);
      return readFileSync(p, "utf8");
    };
    const { rules, texts } = collectRules(surface, read);
    const label = surface.label;
    // viewport
    const html = texts[surface.files[0]];
    const vp = html.match(/<meta name="viewport" content="([^"]+)"/i)?.[1];
    out.push({ surface: label, check: "viewport meta（width=device-width）",
      status: vp && /width=device-width/.test(vp) ? "PASS" : "FAIL", detail: vp || "未找到 viewport meta" });
    checkBreakpoints(label, rules, texts, out);
    checkTouch(label, rules, out);
    checkEvidenceText(label, rules, texts, out);
    checkInputs(label, rules, texts, out);
    checkOverflow(label, rules, texts, out);
    checkLayers(label, rules, out);
    out.push({ surface: label, check: "真实渲染/真机（iOS Safari、安卓、桌面浏览器）", status: "未验证",
      detail: "静态审计不等于真机；40 卡逐卡几何、明暗×edit/view 组合均未实测" });
  }
  return out;
}

function main() {
  const args = process.argv.slice(2);
  const rootArg = args.indexOf("--root");
  const root = rootArg >= 0 ? resolve(args[rootArg + 1])
    : join(dirname(fileURLToPath(import.meta.url)), "..", "public", "nova");
  const results = audit(root);
  if (args.includes("--json")) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    let cur = "";
    for (const r of results) {
      if (r.surface !== cur) { cur = r.surface; console.log(`\n== ${cur} ==`); }
      console.log(`[${r.status}] ${r.check} — ${r.detail}`);
    }
    const n = (s) => results.filter((r) => r.status === s).length;
    console.log(`\n汇总：PASS ${n("PASS")} / FAIL ${n("FAIL")} / 未验证 ${n("未验证")}（共 ${results.length} 项）`);
    console.log("说明：FAIL 只报告不改业务文件，交协调者裁定；未验证=静态审计判不了，待 CI 几何/真机。");
  }
  process.exit(results.some((r) => r.status === "FAIL") ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
