"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {audit}=require("../check.js");
const plot=require("../tracks.js");
const data=["alpha.las","bravo.csv","alpha-test.csv","fold.split.csv"].map(name=>({name,text:fs.readFileSync(path.resolve(__dirname,"../examples",name),"utf8")}));
const simple=(role="test",unit="ft",id="a")=>[
  {name:"a.csv",text:"MD[m]\n3.048\n6.096"},
  {name:"b.csv",text:"MD["+unit+"]\n10\n20"},
  {name:"s.split.csv",text:"file,well_id,split\na.csv,A,train\nb.csv,"+id+","+role}
];
test("split demo finds exactly five shared bins",()=>{
  const r=audit(data);
  assert.deepEqual(r.errors,[]);
  assert.equal(r.split.findings.length,1);
  assert.equal(r.split.findings[0].sharedDepths,5);
  assert.equal(r.split.findings[0].well,"SYNTHETIC-A");
});
test("compare feet to metres before binning",()=>assert.equal(audit(simple()).split.findings[0].sharedDepths,2));
test("well-level overlap persists with disjoint depths",()=>assert.equal(audit(simple("test","m")).split.findings[0].sharedDepths,0));
test("cannot count matching bins without depth units",()=>assert.equal(audit(simple("test","x")).split.findings[0].sharedDepths,null));
test("separate groups and same role do not trigger a finding",()=>{
  assert.deepEqual(audit(simple("test","ft","b")).split.findings,[]);
  assert.deepEqual(audit(simple("train")).split.findings,[]);
});
test("reject a split header containing one quoted field with commas",()=>{
  const files=simple();
  files[2].text=files[2].text.replace(/^file,well_id,split/,'"FILE,WELL_ID,SPLIT"');
  const r=audit(files);
  assert.equal(r.split,null);
  assert.deepEqual(r.errors,[{name:"s.split.csv",error:"SPLIT_HEADER"}]);
});
test("accept three separate split header fields regardless of case or quoting",()=>{
  for(const header of ['file,well_id,split','"FILE","WELL_ID","SPLIT"']){
    const files=simple();
    files[2].text=files[2].text.replace(/^file,well_id,split/,header);
    const r=audit(files);
    assert.deepEqual(r.errors,[]);
    assert.equal(r.split.findings[0].sharedDepths,2);
  }
});
test("incomplete mapping fails closed",()=>{
  const files=simple();
  files.push({name:"c.csv",text:"MD[m]\n1\n2"});
  const r=audit(files);
  assert.equal(r.split,null);
  assert.equal(r.errors[0].error,"SPLIT_INCOMPLETE");
});
test("reject unsupported roles, repeated files and multiple manifests",()=>{
  for(const f of [simple("val"),[...simple(),simple()[0]],[...simple(),simple()[2]]]){
    assert.equal(audit(f).errors.length,1);
  }
});
test("SVG breaks lines at nulls, escapes labels and omits raw tracks from JSON",()=>{
  const r=audit([{name:"<img>",text:"MD[m],CAL[in]\n1,7\n2,8\n3,NA\n4,7\n5,7"}],true);
  const svg=plot(r.logs[0],false);
  assert.doesNotMatch(svg,/<img>|NaN|Infinity/);
  assert.match(svg,/d="M[\d. ]+L[\d. ]+M[\d. ]+L/);
  assert.doesNotMatch(JSON.stringify(r),/coordinates|tracks/);
});
