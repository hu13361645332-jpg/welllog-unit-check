"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const os=require("node:os");
const {execFileSync,spawnSync}=require("node:child_process");
const release="v"+require("../check.js").audit([]).version;
for(const stamp of [null,release])test("single-file "+(stamp?"release":"source")+" build, simulated DOM: demo, language, local files, export, size limit",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"welllog-test-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"offline.html");
  execFileSync(process.execPath,[path.resolve(__dirname,"../build.js"),file,...(stamp?["--release",stamp]:[])]);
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
  assert.ok(ids.foot.textContent.endsWith(stamp?"离线发行版 "+stamp:"源代码构建（非冻结发行版）"));
  assert.match(ids.tracks.innerHTML,/<svg/);
  ids.fold.onclick();
  assert.match(ids.report.innerHTML,/SYNTHETIC-A/);
  ids.lang.onclick();
  assert.match(ids.report.innerHTML,/3 unit differences/);
  assert.ok(ids.foot.textContent.endsWith(stamp?"Offline release "+stamp:"Source checkout (not a frozen release)"));
  const browserFile=(name,bytes)=>({name,size:bytes.length,arrayBuffer:async()=>Uint8Array.from(bytes).buffer,text:async()=>Buffer.from(bytes).toString("utf8")});
  await context.load([browserFile("<x>.csv",Buffer.from("MD[m],NPHI[%]\n1,23\n2,19"))]);
  assert.match(ids.report.innerHTML,/&lt;x&gt;/);
  assert.doesNotMatch(ids.report.innerHTML,/<x>/);
  ids.save.onclick();
  assert.ok(clicked);
  const exported=JSON.parse(await blob.text());
  assert.equal(exported.logs[0].curves[1].min,19);
  assert.deepEqual(Object.keys(exported),["version","logs","errors","conflicts","split"]);
  assert.equal("v"+exported.version,release);
  await context.load([
    browserFile("fraction.las",Buffer.from("~V\nVERS. 2.0\nWRAP. NO\n~W\nSTEP.M -0.125\n~C\nDEPT.M\nNPHI.VOL/VOL\n~A\n635 0.18\n634.875 0.18")),
    browserFile("percent.csv",Buffer.from("MD[m],CNL[%]\n635,18\n634.875,18"))
  ]);
  assert.match(ids.report.innerHTML,/1 unit differences/);
  assert.match(ids.report.innerHTML,/VOL\/VOL/);
  assert.match(ids.report.innerHTML,/× 0\.01 → v\/v/);
  ids.lang.onclick();
  assert.match(ids.report.innerHTML,/1 组单位差异/);
  ids.lang.onclick();
  ids.save.onclick();
  const vol=JSON.parse(await blob.text());
  assert.equal(vol.logs[0].curves[1].rawUnit,"VOL/VOL");
  assert.equal(vol.logs[0].curves[1].min,.18);
  assert.deepEqual(vol.conflicts[0].members.map(m=>m.factor),[1,.01]);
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
  await context.load([browserFile("step.las",Buffer.from("~V\nVERS. 2.0\nWRAP. NO\n~W\nSTEP.FT 0.5\n~C\nDEPT.M\nGR.API\n~A\n1000 40\n1000.1524 41\n1000.3048 42\n1000.6096 43\n1000.762 44"))]);
  assert.match(ids.report.innerHTML,/STEP 单位与深度单位冲突/);
  assert.match(ids.report.innerHTML,/观测中位数/);
  ids.lang.onclick();
  assert.match(ids.report.innerHTML,/STEP unit conflicts with depth unit/);
  assert.match(ids.report.innerHTML,/observed median/);
  ids.save.onclick();
  const step=JSON.parse(await blob.text()).logs[0];
  assert.equal(step.stepSource,"median");
  assert.deepEqual(step.issues.map(i=>i.code),["STEP_UNIT_MISMATCH","DEPTH_GAP"]);
  ids.lang.onclick();
  await context.load([browserFile("unknown-step.las",Buffer.from("~V\nVERS. 2.0\nWRAP. NO\n~W\nSTRT.M 1000\nSTOP.M 1000.762\nSTEP.CM 15.24\nNULL. -999.25\n~C\nDEPT.M\nGR.API\n~A\n1000 80\n1000.1524 81\n1000.3048 82\n1000.6096 83\n1000.762 84"))]);
  assert.match(ids.report.innerHTML,/STEP 单位缺失或不可识别/);
  assert.match(ids.report.innerHTML,/疑似深度缺口/);
  ids.lang.onclick();
  assert.match(ids.report.innerHTML,/STEP unit missing or unrecognized/);
  assert.match(ids.report.innerHTML,/Possible depth gap/);
  ids.save.onclick();
  const unknown=JSON.parse(await blob.text()).logs[0];
  assert.equal(unknown.stepSource,"median");
  assert.deepEqual(unknown.issues.map(i=>[i.code,i.lines]),[["STEP_UNIT_UNVERIFIED",[7]],["DEPTH_GAP",[16]]]);
  ids.lang.onclick();
  await context.load([browserFile("oversized-step.las",Buffer.from("~V\nVERS. 2.0\nWRAP. NO\n~W\nSTRT.M 1000\nSTOP.M 1001.5\nSTEP.M 1\nNULL. -999.25\n~C\nDEPT.M\nGR.API\n~A\n1000 70\n1000.25 71\n1000.5 72\n1001 73\n1001.25 74\n1001.5 75"))]);
  assert.match(ids.report.innerHTML,/STEP 声明步长明显大于重复观测间距/);
  assert.match(ids.report.innerHTML,/支持间隔 4\/5/);
  assert.match(ids.report.innerHTML,/疑似深度缺口/);
  ids.lang.onclick();
  assert.match(ids.report.innerHTML,/Declared STEP is much larger/);
  assert.match(ids.report.innerHTML,/supporting intervals 4\/5/);
  ids.save.onclick();
  const oversized=JSON.parse(await blob.text()).logs[0];
  assert.equal(oversized.step,.25);
  assert.deepEqual(oversized.issues.map(i=>[i.code,i.lines]),[["STEP_SPACING_MISMATCH",[7]],["DEPTH_GAP",[16]]]);
  ids.lang.onclick();
  await context.load([browserFile("clipped.las",Buffer.from("~V\nVERS. 2.0\nWRAP. NO\n~W\nSTRT.M 1000\nSTOP.M 1004\nSTEP.M 1\n~C\nDEPT.M\nGR.API\n~A\n1000 40\n1001 41\n1002 42\n1003 43"))]);
  assert.match(ids.report.innerHTML,/STOP 声明与实测末深度不一致/);
  assert.match(ids.report.innerHTML,/1004.*1003/);
  ids.lang.onclick();
  assert.match(ids.report.innerHTML,/STOP declaration differs from last recorded depth/);
  ids.save.onclick();
  const b=JSON.parse(await blob.text()).logs[0].issues[0];
  assert.deepEqual([b.code,b.lines,b.declared,b.observed,b.recordLine],["STOP_DEPTH_MISMATCH",[6],1004,1003,15]);
  await context.load([{name:"unreadable.csv",size:1,arrayBuffer:async()=>{throw Error("read failed");},text:async()=>{throw Error("read failed");}}]);
  assert.match(ids.report.innerHTML,/READ_ERROR/);
  await context.load([{name:"big.csv",size:11*1024*1024}]);
  assert.match(ids.report.innerHTML,/TOO_LARGE/);
});

test("build rejects an invalid or mismatched release label before writing output",t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"welllog-bad-stamp-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"offline.html");
  for(const stamp of ["v999.999.999","<script>"]){
    const result=spawnSync(process.execPath,[path.resolve(__dirname,"../build.js"),file,"--release",stamp],{encoding:"utf8"});
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/Release label must match the report version/);
    assert.equal(fs.existsSync(file),false);
  }
});
