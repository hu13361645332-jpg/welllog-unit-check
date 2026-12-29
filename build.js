"use strict";
const fs = require("node:fs");
const path = require("node:path");
const read = name=>fs.readFileSync(path.join(__dirname,name),"utf8").replace(/\r\n/g,"\n");
const {audit}=require("./check.js");
const plot=require("./tracks.js");
const demo = ["alpha.las","bravo.csv","alpha-test.csv","fold.split.csv"].map(name=>({name,text:read("examples/"+name)}));
const report=audit(demo,true);
if(report.errors.length)throw Error("Broken demo");
fs.writeFileSync(path.join(__dirname,"docs","tracks.svg"),plot(report.logs[1],false)+"\n");
const js = "const examples = "+JSON.stringify(demo,null,2).replace(/</g,"\\u003c")+";\n";
fs.writeFileSync(path.join(__dirname,"examples.js"),js);
const page = read("index.html").replace(/<script src="([^"]+)"><\/script>/g,
  (_,file)=>"<script>\n"+read(file)+"</script>");
fs.writeFileSync(process.argv[2] || "welllog-offline.html",page);
