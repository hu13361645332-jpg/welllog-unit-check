#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {audit} = require("./check.js");
const args = process.argv.slice(2);
if (!args.length || args.includes("--help")) {
  console.log("node cli.js [--strict] well.las [well.csv ...]\nWrites JSON to stdout. Exit 2 for file errors, 1 for findings with --strict, otherwise 0.");
  process.exitCode = args.length ? 0 : 2;
} else {
  const files = [], errors = [];
  for (const file of args.filter(s=>s!=="--strict")) {
    const name=path.basename(file);
    try { files.push({name,text:fs.readFileSync(file,"utf8")}); }
    catch (e) { errors.push({name,error:e.code}); }
  }
  const report=audit(files);
  report.errors.push(...errors);
  if(errors.length)report.split=null;
  if (!files.length && !errors.length) report.errors.push({name:"",error:"NO_INPUT"});
  console.log(JSON.stringify(report,null,2));
  if (report.errors.length) process.exitCode=2;
  else if (args.includes("--strict") && (report.conflicts.length || report.split?.findings.length || report.logs.some(l=>l.issues.length)))
    process.exitCode=1;
}
