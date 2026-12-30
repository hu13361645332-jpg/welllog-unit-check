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
  const context=vm.createContext({document,navigator:{language:"zh-CN"},Blob,TextDecoder,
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
  const browserFile=(name,bytes)=>({name,size:bytes.length,arrayBuffer:async()=>Uint8Array.from(bytes).buffer,text:async()=>Buffer.from(bytes).toString("utf8")});
  await context.load([browserFile("<x>.csv",Buffer.from("MD[m],NPHI[%]\n1,23\n2,19"))]);
  assert.match(ids.report.innerHTML,/&lt;x&gt;/);
  assert.doesNotMatch(ids.report.innerHTML,/<x>/);
  ids.save.onclick();
  assert.ok(clicked);
  assert.equal(JSON.parse(await blob.text()).logs[0].curves[1].min,19);
  const valid=browserFile("good.csv",Buffer.from("\uFEFFMD[m],自然伽马\n1000,12\n1000.5,13"));
  const bad=browserFile("bad.csv",Buffer.concat([Buffer.from("MD[m],"),Buffer.from([0xff]),Buffer.from("\n1000,12\n1000.5,13")]));
  const manifest=browserFile("fold.split.csv",Buffer.from("file,well_id,split\ngood.csv,SYNTH,train\nbad.csv,SYNTH,test"));
  await context.load([valid,bad,manifest]);
  assert.match(ids.report.innerHTML,/INVALID_UTF8/);
  assert.match(ids.report.innerHTML,/Re-export as UTF-8/);
  assert.match(ids.report.innerHTML,/自然伽马/);
  assert.match(ids.report.innerHTML,/Not checked/);
  ids.save.onclick();
  const mixed=JSON.parse(await blob.text());
  assert.equal(mixed.logs.length,1);
  assert.equal(mixed.split,null);
  assert.ok(mixed.errors.some(e=>e.name==="bad.csv"&&e.error==="INVALID_UTF8"));
  ids.lang.onclick();
  assert.match(ids.report.innerHTML,/重新导出为 UTF-8/);
  await context.load([{name:"unreadable.csv",size:1,arrayBuffer:async()=>{throw Error("read failed");},text:async()=>{throw Error("read failed");}}]);
  assert.match(ids.report.innerHTML,/READ_ERROR/);
  await context.load([{name:"big.csv",size:11*1024*1024}]);
  assert.match(ids.report.innerHTML,/TOO_LARGE/);
});
