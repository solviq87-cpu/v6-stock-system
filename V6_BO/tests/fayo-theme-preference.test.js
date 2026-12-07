'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=import('../public/nova/ui.js');
function fixture(saved,{failRead=false,failWrite=false,signal}={}){
 const element={dataset:{fyTheme:'dark',unrelated:'keep'}},writes=[];
 const preference=createThemePreference(element,{read:()=>{if(failRead)throw Error('blocked');return saved;},write:value=>{if(failWrite)throw Error('blocked');writes.push(value);},signal});
 return {element,writes,preference};
}
let createThemePreference;
test("unknown saved preference follows the system",async()=>{({createThemePreference}=await api);assert.equal((()=>{const {element,preference,writes}=fixture('bad');return preference.mode==='system'&&!('fyTheme'in element.dataset)&&element.dataset.unrelated==='keep'&&writes.length===0;})(),true);});
test("stored light overrides an OS preference without an initial write",async()=>{({createThemePreference}=await api);assert.equal((()=>{const {element,preference,writes}=fixture('light');return preference.mode==='light'&&element.dataset.fyTheme==='light'&&!writes.length;})(),true);});
test("stored dark is restored",async()=>{({createThemePreference}=await api);assert.equal((()=>{const {element,preference}=fixture('dark');return preference.mode==='dark'&&element.dataset.fyTheme==='dark';})(),true);});
test("light dark system changes only the theme and saves the chosen mode",async()=>{({createThemePreference}=await api);assert.equal((()=>{const {element,preference,writes}=fixture(null);return preference.setMode('light')&&element.dataset.fyTheme==='light'&&preference.setMode('dark')&&element.dataset.fyTheme==='dark'&&preference.setMode('system')&&!('fyTheme'in element.dataset)&&writes.join(',')==='light,dark,system'&&element.dataset.unrelated==='keep';})(),true);});
test("invalid and duplicate choices do not write",async()=>{({createThemePreference}=await api);assert.equal((()=>{const {element,preference,writes}=fixture('light');return !preference.setMode('invalid')&&preference.setMode('light')&&element.dataset.fyTheme==='light'&&!writes.length;})(),true);});
test("unavailable storage does not prevent local switching",async()=>{({createThemePreference}=await api);assert.equal((()=>{const {element,preference,writes}=fixture(null,{failRead:true,failWrite:true});return preference.mode==='system'&&preference.setMode('dark')&&element.dataset.fyTheme==='dark'&&!writes.length;})(),true);});
test("ended session cannot change the preference",async()=>{({createThemePreference}=await api);assert.equal((()=>{const controller={signal:{aborted:false}};const {element,preference,writes}=fixture('light',{signal:controller.signal});controller.signal.aborted=true;return !preference.setMode('dark')&&element.dataset.fyTheme==='light'&&!writes.length;})(),true);});
test("already ended session cannot mutate the document",async()=>{({createThemePreference}=await api);assert.equal((()=>{const {element,preference,writes}=fixture('light',{signal:{aborted:true}});return element.dataset.fyTheme==='dark'&&!preference.setMode('system')&&!writes.length;})(),true);});
