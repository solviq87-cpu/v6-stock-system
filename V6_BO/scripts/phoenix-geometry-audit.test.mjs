// phoenix-geometry-audit 同名测试：用临时夹具验证判定口径，不依赖真实页面现状
// （真实页面 FAIL 项由协调者裁定，测试不得把现状写死成期望）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { audit, parseCss } from "./phoenix-geometry-audit.mjs";

function fixture(tianshuCss, liveCss, tianshuBody = "", liveBody = "") {
  const dir = mkdtempSync(join(tmpdir(), "phoenix-geo-"));
  const page = (css, body) =>
    `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body>${body}</body></html>`;
  writeFileSync(join(dir, "tianshu.html"), page(tianshuCss, tianshuBody));
  writeFileSync(join(dir, "muse-live.html"), page(liveCss, liveBody));
  writeFileSync(join(dir, "muse-live.js"), "// fixture\n");
  return audit(dir);
}
const find = (rs, surface, needle) =>
  rs.filter((r) => r.surface.includes(surface) && (r.check + r.detail).includes(needle));

test("parseCss 处理 @media 嵌套与 :is() 逗号", () => {
  const rules = parseCss(
    "body.light :is(.a,button){color:red} @media (max-width:640px){.b{font-size:16px}}",
    "x.html",
  );
  assert.deepEqual(rules.map((r) => r.selector), ["body.light :is(.a,button)", ".b"]);
  assert.deepEqual(rules[1].media, ["(max-width:640px)"]);
});

test("断点：显式存在 PASS，仅被大断点覆盖 FAIL 并注明", () => {
  const rs = fixture("@media (max-width:375px){.a{color:red}} @media (max-width:900px){.b{color:red}}", "");
  assert.equal(find(rs, "tianshu", "断点 375px")[0].status, "PASS");
  const r402 = find(rs, "tianshu", "断点 402px")[0];
  assert.equal(r402.status, "FAIL");
  assert.match(r402.detail, /max-width:900px/);
});

test("触控/证据/输入/toast 层级判定", () => {
  const rs = fixture(
    `.btn{padding:4px 10px;font-size:12px} .btn.small{min-height:44px}
     .card-src{font-size:11px} .input{font-size:16px;padding:10px}
     .toast{z-index:120} .modal-back{z-index:150} html,body{overflow-x:hidden}`,
    `button,input{font-size:15px;min-height:44px} #toast{z-index:51} .overlay.show{z-index:50}
     @media (max-width:640px){button,input{font-size:16px}}`,
    `<input type="date" id="d">`,
  );
  assert.ok(find(rs, "tianshu", ".btn 高").some((r) => r.status === "FAIL"));
  assert.ok(find(rs, "tianshu", ".btn.small").some((r) => r.status === "PASS"));
  assert.ok(find(rs, "tianshu", ".card-src 11px").some((r) => r.status === "FAIL"));
  assert.ok(find(rs, "tianshu", "toast 高于 modal").some((r) => r.status === "FAIL"));
  assert.ok(find(rs, "tianshu", "overflow-x:hidden").some((r) => r.status === "FAIL"));
  assert.ok(find(rs, "tianshu", "无 .input 类输入").some((r) => r.status === "FAIL"));
  // muse-live 基础 15px FAIL、移动覆盖 16px PASS、toast 51>50 PASS
  assert.ok(find(rs, "muse-live", "input 基础规则").some((r) => r.status === "FAIL"));
  assert.ok(find(rs, "muse-live", "input @media").some((r) => r.status === "PASS"));
  assert.ok(find(rs, "muse-live", "toast 高于 modal").some((r) => r.status === "PASS"));
  // 真机/真实渲染永远未验证，不假绿
  assert.ok(rs.filter((r) => r.check.includes("真实渲染")).every((r) => r.status === "未验证"));
});
