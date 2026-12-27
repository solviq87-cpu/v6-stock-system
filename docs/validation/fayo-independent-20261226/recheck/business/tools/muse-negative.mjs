// Static metatests, run only on disposable files via muse.py.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const source = name => 'public/nova/'+name;
const {dualViewportSimulation:test} = await import(pathToFileURL(source('muse-closure-batch5.mjs')));
const report={};
for(const page of ['muse-candidate.html','muse-live.html']){
  const html=readFileSync(source(page),'utf8');
  const base=test(html);
  assert.ok(base.pass && !base.realDeviceVerified);
  const root='html,body{max-width:100%}';
  const noRoot=html.replace(root,'');
  const cases={
    noRoot,
    rootInComment:html.replace(root,'/*'+root+'*/'),
    rootInTemplate:noRoot+'<template><style>'+root+'</style></template>',
    rootInScript:noRoot+'<script>const omitted="<style>'+root+'</style>"</script>',
    noRootWithOtherHidden:noRoot+'<style>.secondary{overflow-x:hidden}</style>',
    globalHidden:html.replace(root,'html,body{max-width:100%;overflow-x:hidden}'),
    clipped:html+'<style>body{overflow:clip}</style>',
    nestedCrop:html+'<style>@media(max-width:640px){body{overflow-x:hidden}}</style>',
    globalScroll:html+'<style>body{overflow-x:scroll}</style>',
    globalAuto:html+'<style>html{overflow-x:auto}</style>',
    visible:html+'<style>body{overflow-x:visible}</style>',
    noTableScroll:html.replace('.twrap{overflow-x:auto','.twrap{overflow-x:clip'),
    noSecondTableScroll:html.replace('.fy-table-wrap{overflow-x:auto','.fy-table-wrap{overflow-x:clip'),
    noWrap:html.replace('overflow-wrap:anywhere','overflow-wrap:normal'),
    noMinWidth:html.replace('min-width:0;overflow-wrap','min-width:60px;overflow-wrap'),
    noViewport:html.replace('width=device-width','width=1200'),
    noSafeArea:html.replace('viewport-fit=cover','viewport-fit=auto'),
    noMobileRules:html.replaceAll('@media(max-width:640px)','@media(max-width:0px)'),
    tinyButtons:html.replaceAll('min-height:44px','min-height:21px'),
    desktopUnbounded:html.replaceAll('max-width:1120px','max-width:none'),
    hugeColumn:html+'<style>.override{width:2000px}</style>',
    hugeFractionalColumn:html+'<style>.override{width:2000.5px}</style>',
    hugePercent:html+'<style>.override{width:201%}</style>',
    hugeInline:html+'<div style="width:1500px">extra</div>'
  };
  const blocked=[];
  for(const [fault,bad] of Object.entries(cases)){
    assert.notEqual(bad,html,fault);
    const x=test(bad);
    assert.equal(x.pass,false,fault);
    assert.equal(x.realDeviceVerified,false);
    blocked.push(fault);
  }
  report[page]={base:base.pass,realDeviceVerified:base.realDeviceVerified,blocked};
}
console.log(JSON.stringify(report,null,2));
