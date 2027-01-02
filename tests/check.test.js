"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {spawnSync}=require("node:child_process");
const {inspect,audit}=require("../check.js");
const root=path.join(__dirname,"..");
const demo=["alpha.las","bravo.csv"].map(name=>({name,text:fs.readFileSync(path.join(root,"examples",name),"utf8")}));
const one=s=>inspect("input",s);
const codes=s=>one(s).issues.map(i=>i.code);
test("demo has three unit families and source line numbers",()=>{
  const r=audit(demo);
  assert.deepEqual(r.errors,[]);
  assert.deepEqual(r.logs.map(l=>l.rows),[21,20]);
  assert.deepEqual(r.logs[0].issues,[]);
  assert.deepEqual(r.conflicts.map(c=>c.kind),["CNL","AC","CAL"]);
  assert.deepEqual(r.logs[1].issues.map(i=>i.lines),[[6,7],[13],[8,14]]);
  assert.equal(r.conflicts[0].members[1].factor,.01);
  assert.equal(r.conflicts[1].members[0].factor,1/.3048);
  assert.equal(r.conflicts[2].members[0].factor,25.4);
});
test("LAS NULL, negative values and STEP",()=>{
  const r=one(demo[0].text.replace("0.200","-999").replace("0.197","-0.02"));
  assert.equal(r.curves[1].missing,1);
  assert.equal(r.curves[1].min,-.02);
  assert.equal(r.stepSource,"LAS");
});
test("mislabeled wrapping and unsupported versions are rejected",()=>{
  for(const s of ["WRAP. YES","VERS. 3.0"]){
    const t=demo[0].text.replace(s.startsWith("WRAP")?"WRAP. NO":"VERS. 2.0",s);
    assert.throws(()=>one(t),/LAS_VERSION_WRAP|LAS_WRAPPED_DEPTH/);
  }
});
test("quoted headers, BOM and decimal exponents",()=>{
  const r=one('\uFEFF"Depth (ft)","DT[µs/ft]","GR, extra"\r\n1,7.2e1,0\r\n2,90,12');
  assert.equal(r.curves[0].factor,.3048);
  assert.equal(r.curves[1].unit,"us/ft");
  assert.equal(r.curves[1].min,72);
});
test("descending depth is valid",()=>assert.deepEqual(codes("MD[m]\n5\n4\n3\n2"),[]));
test("reversal and duplicate are independent",()=>assert.deepEqual(codes("MD[m]\n1\n2\n3\n2\n4"),["DUPLICATE_DEPTH","DEPTH_REVERSED","DEPTH_GAP"]));
test("CWLS neutron VOL/VOL is a fraction, not an unknown unit",()=>{
  const las=unit=>({name:"fraction.las",text:"~V\nVERS. 2.0 :\nWRAP. NO :\n~W\nSTRT.M 635 :\nSTOP.M 634.875 :\nSTEP.M -0.125 :\nNULL. -999.25 :\n~C\nDEPT.M :\nNPHI."+unit+" :\n~A\n635 0.18\n634.875 0.18"});
  const csv=(unit,value)=>({name:"reference.csv",text:"MD[m],CNL["+unit+"]\n635,"+value+"\n634.875,"+value});
  const r=audit([las("VOL/VOL"),csv("%",18)]);
  assert.deepEqual(r.errors,[]);
  assert.deepEqual(r.logs.map(l=>l.issues),[[],[]]);
  const c=r.logs[0].curves[1];
  assert.deepEqual([c.rawUnit,c.unit,c.factor,c.min,c.max],["VOL/VOL","v/v",1,.18,.18]);
  assert.equal(r.logs[1].curves[1].min,18);
  assert.equal(r.conflicts.length,1);
  assert.equal(r.conflicts[0].kind,"CNL");
  assert.equal(r.conflicts[0].reference,"v/v");
  assert.deepEqual(r.conflicts[0].members.map(m=>[m.curve,m.unit,m.factor]),[["NPHI","v/v",1],["CNL","%",.01]]);
  assert.deepEqual(audit([las("VOL/VOL"),csv("v/v",.18)]).conflicts,[]);
  const unknown=audit([las("VOL/WT"),csv("%",18)]);
  assert.deepEqual(unknown.logs[0].issues.map(i=>i.code),["UNIT_UNKNOWN"]);
  assert.equal(unknown.logs[0].curves[1].factor,null);
  assert.deepEqual(unknown.conflicts,[]);
});
test("NPH neutron mnemonic uses the same explicit units and preserves raw values",()=>{
  const las=unit=>({name:"nph.las",text:"~V\nVERS. 2.0 :\nWRAP. NO :\n~W\nSTRT.M 1000 :\nSTOP.M 1002 :\nSTEP.M 1 :\nNULL. -999.25 :\n~C\nDEPT.M :\nNPH."+unit+" : NEUTRON POROSITY\n~A\n1000 0.18\n1001 0.18\n1002 0.18"});
  const csv=(name,unit,value)=>({name:"ref.csv",text:"MD[m],"+name+"["+unit+"]\n1000,"+value+"\n1001,"+value+"\n1002,"+value});
  for(const unit of ["V/V","VOL/VOL"]){
    for(const alias of ["CNL","NPHI","NEUT"]){
      const r=audit([las(unit),csv(alias,"%",18)]);
      assert.deepEqual(r.errors,[]);
      assert.deepEqual(r.logs.map(l=>l.issues),[[],[]]);
      const c=r.logs[0].curves[1];
      assert.deepEqual([c.name,c.rawUnit,c.unit,c.factor,c.min,c.max],["NPH",unit,"v/v",1,.18,.18]);
      assert.equal(r.logs[1].curves[1].min,18);
      assert.equal(r.conflicts.length,1);
      assert.equal(r.conflicts[0].kind,"CNL");
      assert.deepEqual(r.conflicts[0].members.map(m=>[m.curve,m.unit,m.factor]),[["NPH","v/v",1],[alias,"%",.01]]);
      assert.deepEqual(audit([las(unit),csv(alias,"v/v",.18)]).conflicts,[]);
    }
  }
  const unknown=audit([las("VOL/VO"),csv("CNL","%",18)]);
  assert.deepEqual(unknown.logs[0].issues.map(i=>i.code),["UNIT_UNKNOWN"]);
  assert.equal(unknown.logs[0].curves[1].rawUnit,"VOL/VO");
  assert.equal(unknown.logs[0].curves[1].factor,null);
  assert.deepEqual(unknown.conflicts,[]);
  assert.equal(audit([csv("NPH","v/v",.18)]).logs[0].curves[1].kind,"CNL");
});
test("unknown units stay unknown",()=>{
  const r=one("DEPT[m],CAL,CNL[x]\n1,8,22\n2,9,20");
  assert.deepEqual(r.issues.map(i=>i.code),["UNIT_UNKNOWN","UNIT_UNKNOWN"]);
  assert.equal(r.curves[1].factor,null);
});
test("non-numeric values are separate from null values",()=>{
  const r=one("DEPT[m],CNL[%]\n1,NA\n2,-999.25\n3,1foo\n4,0");
  assert.equal(r.curves[1].missing,2);
  assert.equal(r.curves[1].invalid,1);
  assert.equal(r.curves[1].min,0);
});
test("failed file does not suppress valid results",()=>{
  const r=audit([{name:"bad",text:"x,y\n1"},demo[0]]);
  assert.equal(r.logs.length,1);
  assert.equal(r.errors[0].error,"ROW_WIDTH @2");
});
test("reject ambiguous headers and malformed input",()=>{
  for(const [s,err] of [["a\n1",/DEPTH_COLUMN/],["MD,MD\n1,2",/COLUMN_NAMES/],["MD,DEPT\n1,2",/DEPTH_COLUMN/],['"MD\n1',/CSV_QUOTE/],["",/NO_DATA/]])assert.throws(()=>one(s),err);
});
test("null depths leave no calculable step",()=>{
  const r=one("MD[m]\nNA\nNULL");
  assert.equal(r.step,null);
  assert.equal(r.curves[0].max,null);
  assert.equal(r.issues.at(-1).code,"DEPTH_INSUFFICIENT");
});
test("equivalent spellings do not conflict",()=>{
  const r=audit(["DEPTH[feet],AC[μs/m]","MD[ft],DTC[us/m]"].map(name=>({name,text:name+"\n1,30\n2,35"})));
  assert.equal(r.logs.length,2);
  assert.deepEqual(r.conflicts,[]);
});
test("CLI exits cleanly, reports strict findings and preserves readable input",()=>{
  const cli=(...args)=>spawnSync(process.execPath,["cli.js",...args],{cwd:root,encoding:"utf8"});
  assert.equal(cli("--strict","examples/alpha.las").status,0);
  assert.equal(cli("--strict","examples/bravo.csv").status,1);
  const r=cli("examples/alpha.las","missing.las");
  assert.equal(r.status,2);
  assert.equal(JSON.parse(r.stdout).logs.length,1);
});
test("CLI rejects malformed UTF-8 bytes and withholds split clearance",t=>{
  const dir=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"welllog-utf8-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const valid=path.join(dir,"good.csv"),bad=path.join(dir,"bad.csv"),manifest=path.join(dir,"fold.split.csv");
  fs.writeFileSync(valid,"\uFEFFMD[m],自然伽马\n1000,12\n1000.5,13");
  fs.writeFileSync(bad,Buffer.concat([Buffer.from("MD[m],"),Buffer.from([0xff]),Buffer.from("\n1000,12\n1000.5,13")]));
  fs.writeFileSync(manifest,"file,well_id,split\ngood.csv,SYNTH,train\nbad.csv,SYNTH,test");
  const cli=(...args)=>spawnSync(process.execPath,["cli.js",...args],{cwd:root,encoding:"utf8"});
  const single=cli(valid);
  assert.equal(single.status,0);
  assert.equal(JSON.parse(single.stdout).logs[0].curves[1].name,"自然伽马");
  const mixed=cli(valid,bad,manifest);
  assert.equal(mixed.status,2);
  const r=JSON.parse(mixed.stdout);
  assert.equal(r.logs.length,1);
  assert.equal(r.split,null);
  assert.ok(r.errors.some(e=>e.name==="bad.csv"&&e.error==="INVALID_UTF8"));
});
test("LAS requires depth as the first index curve, unlike CSV",()=>{
  const header=wrap=>"~V\nVERS. 2.0\nWRAP. "+wrap+"\n~W\nSTRT.S 0\nSTOP.S 2\nSTEP.S 1\n~C\nTIME.S\nDEPT.M\nGR.API\n~A\n";
  assert.throws(()=>one(header("NO")+"0 1000 40\n1 1000.5 41\n2 1001 42"),/DEPTH_COLUMN/);
  assert.throws(()=>one(header("YES")+"0\n1000 40\n1\n1000.5 41"),/DEPTH_COLUMN/);
  const ordinary=one("GR[API],MD[m]\n40,1000\n41,1000.5");
  assert.equal(ordinary.step,.5);
  assert.equal(ordinary.curves[1].kind,"DEPTH");
});
test("LAS single-letter feet units share depth bins with metre CSV",()=>{
  const las=unit=>"~V\nVERS. 2.0\nWRAP. NO\n~W\nSTRT."+unit+" 1000\nSTOP."+unit+" 1001\nSTEP."+unit+" 1\n~C\nDEPT."+unit+"\nGR.API\n~A\n1000 40\n1001 41";
  const inputs=unit=>[
    {name:"feet.las",text:las(unit)},
    {name:"meter.csv",text:"MD[m],GR[API]\n304.8,40\n305.1048,41"},
    {name:"fold.split.csv",text:"file,well_id,split\nfeet.las,SYNTH,train\nmeter.csv,SYNTH,test"}
  ];
  for(const unit of ["F","FT"]){
    const r=audit(inputs(unit));
    assert.deepEqual(r.errors,[]);
    assert.equal(r.logs[0].curves[0].unit,"ft");
    assert.equal(r.logs[0].curves[0].factor,.3048);
    assert.ok(!r.logs[0].issues.some(i=>i.code==="UNIT_UNKNOWN"));
    assert.equal(r.split.findings[0].sharedDepths,2);
  }
  const unknown=audit(inputs("X"));
  assert.ok(unknown.logs[0].issues.some(i=>i.code==="UNIT_UNKNOWN"));
  assert.equal(unknown.split.findings[0].sharedDepths,null);
});
test("wrapped LAS 1.2 tracks physical record starts and fails on truncation",()=>{
  const s="~V\nVERS. 1.2\nWRAP. YES\n~C\nDEPT.M\nCAL.IN\nDT.US/FT\n~A\n1\n8 72\n2\n-999.25\n68";
  const log=one(s);
  assert.equal(log.format,"LAS 1.2");
  assert.equal(log.rows,2);
  assert.deepEqual(log.issues[0].lines,[11]);
  assert.throws(()=>one(s.slice(0,-3)),/ROW_WIDTH/);
});
test("LAS STEP with conflicting known units uses observed spacing and direction",()=>{
  const las=(step,unit="M",depths=[1000,1000.1524,1000.3048,1000.6096,1000.762])=>"~V\nVERS. 2.0\nWRAP. NO\n~W\nSTRT."+unit+" "+depths[0]+"\nSTOP."+unit+" "+depths.at(-1)+"\nSTEP."+step+"\n~C\nDEPT."+unit+"\nGR.API\n~A\n"+depths.map(d=>d+" 40").join("\n");
  for(const step of ["FT 0.5","F -0.5","FT 0"]){
    const r=one(las(step));
    assert.equal(r.stepSource,"median");
    assert.ok(Math.abs(r.step-.1524)<1e-9);
    assert.deepEqual(r.issues.map(i=>[i.code,i.lines]),[["STEP_UNIT_MISMATCH",[7]],["DEPTH_GAP",[15]]]);
  }
  for(const step of ["M 0.1524","M 0"]){
    const r=one(las(step));
    assert.deepEqual(r.issues.map(i=>i.code),["DEPTH_GAP"]);
    assert.equal(r.stepSource,step==="M 0"?"median":"LAS");
  }
  const descending=one(las("M -0.5","M",[1001,1000.5,1000]));
  assert.equal(descending.stepSource,"LAS");
  assert.deepEqual(descending.issues,[]);
  const alias=one(las("F 0.5","FT",[1000,1000.5,1001]));
  assert.equal(alias.stepSource,"LAS");
  assert.deepEqual(alias.issues,[]);
});
test("LAS 2.0 unknown or absent STEP units cannot hide observed gaps",()=>{
  const las=(step,depths=[1000,1000.1524,1000.3048,1000.6096,1000.762],unit="M",version="2.0")=>
    ["~V","VERS. "+version,"WRAP. NO","~W","STRT."+unit+" "+depths[0],"STOP."+unit+" "+depths.at(-1),
     "STEP."+step,"NULL. -999.25","~C","DEPT."+unit,"GR.API","~A",...depths.map((d,i)=>d+" "+(80+i))].join("\n");
  for(const step of ["CM 15.24"," 15.24","CM -15.24"]){
    const r=one(las(step));
    assert.equal(r.stepSource,"median");
    assert.ok(Math.abs(r.step-.1524)<1e-9);
    assert.deepEqual(r.issues.map(i=>[i.code,i.lines]),[["STEP_UNIT_UNVERIFIED",[7]],["DEPTH_GAP",[16]]]);
  }
  const desc=one(las("CM 15.24",[1000.762,1000.6096,1000.3048,1000.1524,1000]));
  assert.deepEqual(desc.issues.map(i=>[i.code,i.lines]),[["STEP_UNIT_UNVERIFIED",[7]],["DEPTH_GAP",[15]]]);
  for(const step of ["CM 0"," 0"]){
    const r=one(las(step)); assert.equal(r.stepSource,"median");
    assert.deepEqual(r.issues.map(i=>i.code),["DEPTH_GAP"]);
  }
  assert.deepEqual(one(las("CM invalid")).issues.map(i=>[i.code,i.lines]),[["STEP_VALUE_UNVERIFIED",[7]],["DEPTH_GAP",[16]]]);
  assert.equal(one(las("CM 15.24",undefined,"X")).stepSource,"LAS");
  assert.equal(one(las("CM 15.24",undefined,"M","1.2")).stepSource,"LAS");
});
test("LAS 2.0 repeated shorter spacings contradict one oversized STEP",()=>{
  const trace=[1000,1000.25,1000.5,1001,1001.25,1001.5];
  const f=(steps,depths=trace,version="2.0")=>
    ["~V","VERS. "+version,"WRAP. NO","~W","STRT.M "+depths[0],"STOP.M "+depths.at(-1),
     ...steps,"NULL. -999.25","~C","DEPT.M","GR.API","~A",...depths.map((d,i)=>d+" "+(70+i))].join("\n");
  const r=one(f(["STEP.M 1"]));
  assert.equal(r.stepSource,"median");assert.equal(r.step,.25);
  assert.deepEqual(r.issues,[{code:"STEP_SPACING_MISMATCH",curve:"DEPT",count:1,lines:[7],declared:1,observed:.25,unit:"m",support:4,intervals:5},
    {code:"DEPTH_GAP",curve:"DEPT",count:1,lines:[16]}]);
  const descending=one(f(["STEP.M -1"],[...trace].reverse()));
  assert.equal(descending.stepSource,"median");
  assert.equal(descending.issues[0].observed,-.25);
  assert.deepEqual(descending.issues[1].lines,[16]);
  const rounded=one(f(["STEP.M 1"],[1000,1000.2498,1000.5,1001,1001.2499,1001.5]));
  assert.equal(rounded.stepSource,"median");
  assert.ok(Math.abs(rounded.step-.25)<.002);
  for(const [steps,depths,source] of [
    [["STEP.M 1"],[1000,1001,1002,1003,1004,1005],"LAS"],
    [["STEP.M .25"],trace,"LAS"],[["STEP.M 0"],trace,"median"],
    [["STEP.M 1"],[1000,1000.25,1000.5,1000.75],"LAS"],
    [["STEP.M 1"],[1000,1000.25,1000.5,1001,1001.25,1002.25],"LAS"],
    [["STEP.M 1"],[1000,1000.25,1000.5,1000.25,1000.75,1001],"LAS"],
    [["STEP.M 1"],[1000,1000.25,1000.25,1000.5,1001,1001.25,1001.5],"LAS"],
    [["STEP.M 1"],[1000,1000.25,1000.5,"NA",1001,1001.25,1001.5],"LAS"],
    [["STEP.M .25","STEP.M 1"],trace,"median"],[["STEP.M 1","STEP.M .25"],trace,"median"],
    [["STEP.M 1","STEP.M 1"],trace,"LAS"],[["STEP.M","STEP.M 1"],trace,"LAS"]
  ]){
    const control=one(f(steps,depths));
    assert.equal(control.stepSource,source);
    assert.ok(!control.issues.some(x=>x.code==="STEP_SPACING_MISMATCH"));
  }
  const contradictory=one(f(["STEP.M .25","STEP.M 1"]));
  assert.deepEqual(contradictory.issues,[{code:"STEP_DECLARATION_CONFLICT",curve:"DEPT",count:2,lines:[7,8]},
    {code:"DEPTH_GAP",curve:"DEPT",count:1,lines:[17]}]);
  assert.deepEqual(one(f(["STEP.M 1","STEP.M .25"])).issues,contradictory.issues);
  assert.equal(one(f(["STEP.M 1"],trace,"1.2")).stepSource,"LAS");
});
test("LAS 2.0 conflicting repeated STEP declarations ignore header order, not units",()=>{
  const f=(steps,depths=[1000,1000.25,1000.50,1001,1001.25,1001.50],unit="M",version="2.0")=>
    ["~V","VERS. "+version,"WRAP. NO","~W","STRT."+unit+" "+depths[0],"STOP."+unit+" "+depths.at(-1),
    ...steps,"NULL. -999.25","~C","DEPT."+unit,"GR.API","~A",...depths.map(d=>d+" 70")].join("\n");
  const codes=r=>r.issues.map(i=>i.code);
  for(const [steps,depths,unit] of [
    [["STEP.M .25","STEP.M 1"],undefined,"M"],[["STEP.M 1","STEP.M .25"],undefined,"M"],
    [["STEP.M 0","STEP.M 1"],undefined,"M"],[["STEP.M -.25","STEP.M .25"],undefined,"M"],
    [["STEP.M -.25","STEP.M 1"],[1001.5,1001.25,1001,1000.5,1000.25,1000],"M"],
    [["STEP.F .25","STEP.FT 1"],undefined,"FT"],[["STEP.M .25","STEP.M 1","STEP.M .25"],undefined,"M"]
  ]){
    const r=one(f(steps,depths,unit));assert.equal(r.stepSource,"median");assert.equal(r.step,.25);
    assert.deepEqual(codes(r),["STEP_DECLARATION_CONFLICT","DEPTH_GAP"]);
    assert.equal(r.issues[0].count,steps.length);
    assert.deepEqual(r.issues[0].lines,steps.map((_,i)=>7+i));
    assert.deepEqual(r.issues[1].lines,[15+steps.length]);
  }
  const noSpacing=one(f(["STEP.M 1","STEP.M .25"],[1000]));
  assert.equal(noSpacing.step,null);assert.deepEqual(codes(noSpacing),["STEP_DECLARATION_CONFLICT","DEPTH_INSUFFICIENT"]);
  for(const [steps,unit,version] of [
    [["STEP.M 1","STEP.M 1.0"],"M","2.0"],[["STEP.F .25","STEP.FT .25"],"FT","2.0"],
    [["STEP.M invalid","STEP.M 1"],"M","2.0"],[["STEP.M","STEP.M 1"],"M","2.0"],
    [["STEP.M -999.25","STEP.M 1"],"M","2.0"],[["STEP.FT .25","STEP.M 1"],"M","2.0"],
    [["STEP.CM .25","STEP.M 1"],"M","2.0"],[["STEP.M .25","STEP.M 1"],"X","2.0"],
    [["STEP.M .25","STEP.M 1"],"M","1.2"]
  ]){
    const r=one(f(steps,undefined,unit,version));assert.equal(r.stepSource,"LAS");
    assert.ok(!codes(r).includes("STEP_DECLARATION_CONFLICT"));
  }
});
test("LAS 2.0 boundary declarations are compared in physical file order",()=>{
  const las=(headers,values,wrap="NO",unit="M")=>"~V\nVERS. 2.0\nWRAP. "+wrap+"\n~W\n"+headers.join("\n")+"\n~C\nDEPT."+unit+"\nGR.API\n~A\n"+values.map(d=>d+(wrap==="YES"?"\n":" ")+"40").join("\n");
  const h=["STRT.M 1000","STOP.M 1004","STEP.M 1"];
  const boundary=r=>r.issues.filter(i=>/^(STRT|STOP)_DEPTH_MISMATCH$/.test(i.code));
  const trailing=one(las(h,[1000,1001,1002,1003]));
  assert.deepEqual(trailing.issues,[{code:"STOP_DEPTH_MISMATCH",curve:"DEPT",count:1,lines:[6],declared:1004,observed:1003,unit:"m",recordLine:15}]);
  const leading=one(las(h,[1001,1002,1003,1004]));
  assert.deepEqual(leading.issues,[{code:"STRT_DEPTH_MISMATCH",curve:"DEPT",count:1,lines:[5],declared:1000,observed:1001,unit:"m",recordLine:12}]);
  assert.deepEqual(one(las(h,[1000,1001,1002,1003,1004])).issues,[]);
  assert.deepEqual(one(las(["STRT.M 1004.000","STOP.M 1e3","STEP.M -1"],[1004,1003,1002,1001,1000])).issues,[]);
  assert.deepEqual(one(las(["STRT.F 1000.0","STOP.FT 1002","STEP.F 1"],[1000,1001,1002],"NO","FT")).issues,[]);
  const wrapped=one(las(h,[1000,1001,1002,1003],"YES"));
  assert.equal(boundary(wrapped)[0].recordLine,18);
  for(const headers of [["STEP.M 1"],["STRT.FT 999","STOP.X 1004","STEP.M 1"],["STRT.M 999","STRT.M","STOP.M 1004","STOP.M 1005","STEP.M 1"],["STRT.M bogus","STOP.M 1e999","STEP.M 1"]])
    assert.deepEqual(boundary(one(las(headers,[1000,1001,1002,1003]))),[]);
  assert.deepEqual(boundary(one(las(h,["NA",1001,1002,-999.25]))),[]);
  assert.deepEqual(boundary(one(las(h,[1000,1001,1002,1003],"NO","X"))),[]);
  assert.deepEqual(boundary(one(las(h,[1000,1001,1002,1003]).replace("VERS. 2.0","VERS. 1.2"))),[]);
});

test("LAS 2.0 recognized endpoint units must agree with the depth index",()=>{
  const las=(headers,unit="M",values=[1000,1001,1002,1003],version="2.0",wrap="NO")=>
    ["~V","VERS. "+version,"WRAP. "+wrap,"~W",...headers,"STEP."+unit+" 1","NULL. -999.25","~C","DEPT."+unit,"GR.API","~A",...values.map(d=>d+(wrap==="YES"?"\n":" ")+"75")].join("\n");
  const both=one(las(["STRT.FT 1000","STOP.F 1003"]));
  const start={code:"STRT_UNIT_MISMATCH",curve:"DEPT",count:1,lines:[5],declaredUnit:"FT",depthUnit:"M"};
  const stop={code:"STOP_UNIT_MISMATCH",curve:"DEPT",count:1,lines:[6],declaredUnit:"F",depthUnit:"M"};
  assert.deepEqual(both.issues,[start,stop]);
  assert.equal(both.step,1);
  assert.equal(both.curves[0].rawUnit,"M");
  assert.deepEqual(one(las(["STRT.M 999","STOP.F 1003"])).issues,[
    {code:"STRT_DEPTH_MISMATCH",curve:"DEPT",count:1,lines:[5],declared:999,observed:1000,unit:"m",recordLine:13},stop]);
  assert.deepEqual(one(las(["STRT.FT 999","STOP.M 1004"])).issues,[
    start,{code:"STOP_DEPTH_MISMATCH",curve:"DEPT",count:1,lines:[6],declared:1004,observed:1003,unit:"m",recordLine:16}]);
  assert.deepEqual(one(las(["STRT.F 1000","STOP.FT 1003"],"FT")).issues,[]);
  assert.deepEqual(one(las(["STRT.M 1000","STOP.M 1003"],"M",undefined,"2.0","YES")).issues,[]);
  assert.deepEqual(one(las(["STRT.FT 1000","STOP.F 1003"],"M",undefined,"2.0","YES")).issues,[start,stop]);
  const invalidBound=one(las(["STRT.FT 1000","STOP.F 1003"],"M",["NA",1001,1002,-999.25]));
  const mismatches=r=>r.issues.filter(i=>/^(STRT|STOP)_UNIT_MISMATCH$/.test(i.code));
  assert.deepEqual(mismatches(invalidBound),[start,stop]);
  for(const headers of [["STRT.X 1000","STOP. 1003"],["STRT.FT -999.25","STOP.F bogus"],["STRT.FT 1000","STRT.M 1000","STOP.F 1003","STOP.F"],["STRT.FT","STOP.F 1e999"]])
    assert.deepEqual(mismatches(one(las(headers))),[]);
  assert.deepEqual(mismatches(one(las(["STRT.FT 1000","STOP.F 1003"],"M",undefined,"1.2"))),[]);
  assert.deepEqual(mismatches(one(las(["STRT.FT 1000","STOP.F 1003"],"X"))),[]);
});

test("LAS 2.0 a contradicted STEP sign does not hide gaps in strictly monotone depths",()=>{
  const trace=[1006,1005,1004,1002,1001,1000];
  const f=(steps,depths=trace,version="2.0",unit="M",wrap="NO")=>
    ["~V","VERS. "+version,"WRAP. "+wrap,"~W","STRT."+unit+" "+depths[0],"STOP."+unit+" "+depths.at(-1),
      ...steps,"NULL. -999.25","~C","DEPT."+unit,"GR.API","~A",...depths.map(d=>d+(wrap==="YES"?"\n":" ")+"75")].join("\n");
  const warning=(declaredDirection,observedDirection)=>({code:"STEP_DIRECTION_MISMATCH",curve:"DEPT",count:1,lines:[7],declaredDirection,observedDirection});
  const gap={code:"DEPTH_GAP",curve:"DEPT",count:1,lines:[16]};
  const descending=one(f(["STEP.M 1"]));assert.equal(descending.step,1);assert.equal(descending.stepSource,"median");
  assert.deepEqual(descending.issues,[warning("increasing","decreasing"),gap]);
  assert.deepEqual(one(f(["STEP.M -1"],[...trace].reverse())).issues,[warning("decreasing","increasing"),gap]);
  assert.deepEqual(one(f(["STEP.M 1"],[1005,1004,1003,1002,1001,1000])).issues,[warning("increasing","decreasing")]);
  assert.deepEqual(one(f(["STEP.F 1"],trace,"2.0","FT")).issues,descending.issues);
  assert.deepEqual(one(f(["STEP.M 1"],trace,"2.0","M","YES")).issues,[warning("increasing","decreasing"),{...gap,lines:[19]}]);
  for(const step of ["STEP.M -1","STEP.M 0"])assert.deepEqual(one(f([step])).issues,[gap]);
  assert.deepEqual(one(f(["STEP.M 1"],[1000,1001,1002,1001.5,1003,1004])).issues,[{code:"DEPTH_REVERSED",curve:"DEPT",count:1,lines:[16]}]);
  for(const r of [
    one(f(["STEP.M 1"],trace.slice(0,4))),
    one(f(["STEP.M 1"],[1006,1005,1005,1004,1002,1001,1000])),
    one(f(["STEP.M 1"],[1006,1005,1004,"NA",1002,1001,1000])),
    one(f(["STEP.M 1"],[1006,1005,1004,"bad",1002,1001,1000])),
    one(f(["STEP.M 1","STEP.M 1"],trace)),
    one(f(["STEP.M -1","STEP.M 1"],trace)),
    one(f(["STEP.M -999.25"],[...trace].reverse())),
    one(f(["STEP.X 1"],trace)),one(f(["STEP.F 1"],trace)),
    one(f(["STEP.M 1"],trace,"2.0","X")),one(f(["STEP.M 1"],trace,"1.2"))
  ])assert.ok(!r.issues.some(i=>i.code==="STEP_DIRECTION_MISMATCH"));
});


test("LAS 2.0 reports an explicitly invalid sole well-header STEP without losing the fallback",()=>{
  const f=(headers,values=[1000,1001,1002,1004,1005,1006],version="2.0",wrap="NO")=>
    ["~V","VERS. "+version+" :","WRAP. "+wrap+" :","~W","STRT.M "+values[0]+" :","STOP.M "+values.at(-1)+" :",...headers,
      "NULL. -999.25 :","~C","DEPT.M :","GR.API :","~A",...values.map((d,i)=>d+(wrap==="YES"?"\n":" ")+(70+i))].join("\n");
  const warning={code:"STEP_VALUE_UNVERIFIED",curve:"DEPT",count:1,lines:[7]};
  const gap={code:"DEPTH_GAP",curve:"DEPT",count:1,lines:[16]};
  for(const step of ["STEP.M invalid :","STEP.M :","STEP.M","STEP.M 1e999 :","STEP.M NaN :","STEP.M Infinity :"]){
    const r=one(f([step]));
    assert.equal(r.step,1);assert.equal(r.stepSource,"median");
    assert.deepEqual(r.issues,[warning,gap]);
  }
  assert.deepEqual(one(f(["STEP.M :"],[1000])).issues,[warning,{code:"DEPTH_INSUFFICIENT",curve:"DEPT",count:1,lines:[]}]);
  assert.deepEqual(one(f(["STEP.M invalid :"],undefined,"2.0","YES")).issues,[warning,{...gap,lines:[19]}]);
  assert.deepEqual(one(f(["STEP.M invalid :"],[1006,1005,1004,1002,1001,1000])).issues,[warning,gap]);
  for(const r of [one(f(["STEP.M 0 :"])),one(f(["STEP.M 1 :"])),one(f([])),one(f(["STEP.M invalid :"],undefined,"1.2")),one(f(["STEP.M invalid :","STEP.M 1 :"])),one(f(["STEP.X 1 :"]))])
    assert.ok(!r.issues.some(i=>i.code==="STEP_VALUE_UNVERIFIED"));
});
