"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const os=require("node:os");
const {execFileSync}=require("node:child_process");
test("single-file build, simulated DOM: demo, language, local files, export, size limit",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"welllog-test-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"offline.html");
  execFileSync(process.execPath,[path.resolve(__dirname,"../build.js"),file]);
  const html=fs.readFileSync(file,"utf8");
  assert.doesNotMatch(html.replaceAll('http://www.w3.org/2000/svg',''),/<script src|https?:\/\//i);
  const ids=Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(m=>[m[1],{}]));
  let blob,clicked=false;
  const document={documentElement:{},getElementById(id){return ids[id];},
    createElement(){return {click(){clicked=true;}};}};
  Object.defineProperty(ids.report,"innerHTML",{
    set(v){this.value=v;for(const m of v.matchAll(/ id="(\w+)"/g))ids[m[1]]={};},
    get(){return this.value;}
  });
  const context=vm.createContext({document,navigator:{language:"zh-CN"},Blob,
    URL:{createObjectURL(b){blob=b;return "blob:test";}},setTimeout(){}});
  const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length,4);
  for(const s of scripts)vm.runInContext(s[1],context);
  assert.match(ids.report.innerHTML,/3 组单位差异/);
  assert.match(ids.tracks.innerHTML,/<svg/);
  ids.fold.onclick();
  assert.match(ids.report.innerHTML,/SYNTHETIC-A/);
  ids.lang.onclick();
  assert.match(ids.report.innerHTML,/3 unit differences/);
  await context.load([{name:"<x>.csv",size:40,text:async()=>"MD[m],NPHI[%]\n1,23\n2,19"}]);
  assert.match(ids.report.innerHTML,/&lt;x&gt;/);
  assert.doesNotMatch(ids.report.innerHTML,/<x>/);
  ids.save.onclick();
  assert.ok(clicked);
  assert.equal(JSON.parse(await blob.text()).logs[0].curves[1].min,19);
  await context.load([{name:"big.csv",size:11*1024*1024}]);
  assert.match(ids.report.innerHTML,/TOO_LARGE/);
});
