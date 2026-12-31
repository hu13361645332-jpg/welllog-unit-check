"use strict";
const fs = require("node:fs");
const path = require("node:path");
const read = name=>fs.readFileSync(path.join(__dirname,name),"utf8").replace(/\r\n/g,"\n");
const {audit}=require("./check.js");
const plot=require("./tracks.js");
const demo = ["alpha.las","bravo.csv","alpha-test.csv","fold.split.csv"].map(name=>({name,text:read("examples/"+name)}));
const report=audit(demo,true);
const args=process.argv.slice(2);
const output=args[0]||"welllog-offline.html";
const release=args.length===3&&args[1]==="--release"?args[2]:null;
if(output.startsWith("--")||(args.length>1&&!release))
  throw Error("Usage: node build.js [output.html [--release vX.Y.Z]]");
if(release&&(!/^v\d+\.\d+\.\d+$/.test(release)||release!=="v"+report.version))
  throw Error("Release label must match the report version: v"+report.version);
if(report.errors.length)throw Error("Broken demo");
fs.writeFileSync(path.join(__dirname,"docs","tracks.svg"),plot(report.logs[1],false)+"\n");
const js = "const examples = "+JSON.stringify(demo,null,2).replace(/</g,"\\u003c")+";\n";
fs.writeFileSync(path.join(__dirname,"examples.js"),js);
const page = read("index.html").replace(/<script src="([^"]+)"><\/script>/g,
  (_,file)=>{
    let source=read(file);
    if(file==="ui.js"&&release){
      const anchor="const BUILD_RELEASE=null;";
      if(source.split(anchor).length!==2)throw Error("Missing unique build-label anchor");
      source=source.replace(anchor,"const BUILD_RELEASE="+JSON.stringify(release)+";");
    }
    return "<script>\n"+source+"</script>";
  });
fs.writeFileSync(output,page);
