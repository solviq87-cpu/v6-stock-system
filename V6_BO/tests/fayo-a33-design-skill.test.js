'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const cfg=require('../config/intelligence-skills.json');
const root=path.resolve(__dirname,'..');
const local='docs/skills/fayo-design/SKILL.md';
test('A33 repository-local design skill is reachable from the actual developer instructions and original unique registry',()=>{
 const c=cfg.candidates[32],files=cfg.groups[c.group].files;
 assert.equal(c.number,33);assert.equal(c.id,'fayo-design-skill');assert.equal(c.policy,'reference');
 assert.equal(cfg.candidates.length,51);assert.equal(cfg.maxNewExternalFeeCny,0);assert.equal(cfg.autoEnable,false);
 assert.equal(files.filter(x=>x===local).length,1);
 const s=fs.readFileSync(path.join(root,local),'utf8'),a=fs.readFileSync(path.join(root,'AGENTS.md'),'utf8');
 assert.match(a,/\(docs\/skills\/fayo-design\/SKILL\.md\)/);
 for(const marker of ['name: fayo-design','同股同口径','原始时钟','普通/专业模式','不宣称已连接','不安装付费','不绕过原发布门禁','fayo-ux-acceptance-group1.test.mjs'])assert.ok(s.includes(marker),marker);
 assert.ok(fs.existsSync(path.join(root,'tests/fayo-ux-acceptance-group1.test.mjs')));
});
