// All analysis runs locally. Consumers supply text, never a file path or URL.
"use strict";
const WellLog = (() => {
  const traces = new WeakMap();
  const aliases = {
    DEPTH: ["DEPT", "DEPTH", "MD"],
    CNL: ["CNL", "NPHI", "NEUT", "NPH"],
    AC: ["AC", "DT", "DTC"],
    CAL: ["CAL", "CALI", "CALIPER"]
  };
  // Multiply by factor to express in the reference unit, for comparison only.
  const units = {
    DEPTH: [["m", 1, "m meter meters metre metres"], ["ft", .3048, "ft f feet foot"]],
    CNL: [["v/v", 1, "v/v vol/vol fraction frac dec"], ["%", .01, "% percent pct pu p.u."]],
    AC: [["us/m", 1, "us/m usec/m us/meter"], ["us/ft", 1/.3048, "us/ft usec/ft us/f"]],
    CAL: [["mm", 1, "mm"], ["in", 25.4, 'in inch inches "'], ["cm", 10, "cm"]]
  };
  const numeric = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  function number(s) {
    return numeric.test(s) && Number.isFinite(Number(s)) ? Number(s) : null;
  }
  function column(name, rawUnit = "") {
    name = name.trim().toUpperCase();
    rawUnit = rawUnit.trim();
    const kind = Object.keys(aliases).find(k => aliases[k].includes(name)) || null;
    const token = rawUnit.toLowerCase().replace(/[µμ]/g, "u").replace(/\s/g,"");
    const match = kind && units[kind].find(u => u[2].split(" ").includes(token));
    return { name, rawUnit, kind, unit: match?.[0] ?? null, factor: match?.[1] ?? null };
  }
  function csvRow(line, n) {
    const out = [];
    let i = 0;
    while (true) {
      let value = "";
      if (line[i] === '"') {
        i++;
        while (true) {
          if (i >= line.length) throw Error("CSV_QUOTE @" + n);
          if (line[i] !== '"') value += line[i++];
          else if (line[i+1] === '"') { value += '"'; i+=2; }
          else { i++; break; }
        }
        if (i < line.length && line[i] !== ",") throw Error("CSV_QUOTE @" + n);
      } else {
        while (i < line.length && line[i] !== ",") {
          if (line[i] === '"') throw Error("CSV_QUOTE @" + n);
          value += line[i++];
        }
      }
      out.push(value.trim());
      if (i === line.length) return out;
      i++;
    }
  }
  function parse(text) {
    const lines = text.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
    const las = lines.find(s => s.trim() && !s.trim().startsWith("#"))?.trim().startsWith("~");
    const columns = [], rows = [];
    const endpoints = {STRT:[],STOP:[]};
    let pending=null, stepSection=null;
    const stepHeaders=[];
    let section = "", nullValue = -999.25, step = null, stepUnit = "", stepLine = null, version = "", wrap = "", ascii = false;
    for (let i=0; i<lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith("#")) continue;
      if (!las && !columns.length) {
        for (const h of csvRow(line,i+1)) {
          const m = h.match(/^([^\[\]()]+?)(?:\s*(?:\[([^\]]+)\]|\(([^)]+)\)))?$/);
          if (!m) throw Error("CSV_HEADER @" + (i+1));
          columns.push(column(m[1], m[2] || m[3]));
        }
        continue;
      }
      if (las) {
        if (line.startsWith("~")) {
          if (ascii) throw Error("LAS_MULTIPLE_SECTIONS");
          section = line[1]?.toUpperCase();
          if (section === "A") {
            if(!/^(?:1\.20*|2(?:\.0+)?)$/.test(version)||!["YES","NO"].includes(wrap))throw Error("LAS_VERSION_WRAP");
            if(columns[0]?.kind!=="DEPTH")throw Error("DEPTH_COLUMN");
            ascii=true;
          }
          continue;
        }
        if (section === "C") {
          const match = line.match(/^([^\s.]+)\s*\.([^\s:]*)/);
          if (!match) throw Error("LAS_CURVE @" + (i+1));
          columns.push(column(match[1], match[2]));
          continue;
        }
        if (section === "V" || section === "W") {
          const m = line.split(":")[0].match(/^(\S+?)\s*\.(\S*)\s+(\S+)/);
          if (/^STEP\s*\./i.test(line)) stepHeaders.push({section,unit:m?.[2]||"",value:m?number(m[3]):null,line:i+1});
          const endpoint = section === "W" && line.match(/^(STRT|STOP)\s*\./i)?.[1].toUpperCase();
          if (endpoint) endpoints[endpoint].push({unit:m?.[2] || "",value:m?number(m[3]):null,line:i+1});
          if (m) {
            switch (m[1].toUpperCase()) {
              case "WRAP": wrap = m[3].toUpperCase(); break;
              case "VERS": version = m[3]; break;
              case "NULL":
                nullValue = number(m[3]);
                if (nullValue === null) throw Error("LAS_NULL");
                break;
              case "STEP": step = number(m[3]); stepUnit = m[2]; stepLine = i+1; stepSection = section; break;
            }
          }
          continue;
        }
        if (!ascii) continue;
      }
      const cells = las ? line.split(/\s+/) : csvRow(line,i+1);
      if(las && wrap==="YES"){
        if(!pending){
          if(cells.length!==1)throw Error("LAS_WRAPPED_DEPTH @"+(i+1));
          pending={cells,line:i+1};
        } else pending.cells=pending.cells.concat(cells);
        if(pending.cells.length>columns.length)throw Error("ROW_WIDTH @"+pending.line);
        if(pending.cells.length===columns.length){rows.push(pending);pending=null;}
        continue;
      }
      if (cells.length !== columns.length) throw Error("ROW_WIDTH @" + (i+1));
      rows.push({ cells, line: i+1 });
    }
    if(pending)throw Error("ROW_WIDTH @"+pending.line);
    if (!rows.length) throw Error("NO_DATA");
    if (columns.some(c => !c.name) || new Set(columns.map(c=>c.name)).size !== columns.length)
      throw Error("COLUMN_NAMES");
    if (columns.filter(c=>c.kind==="DEPTH").length !== 1) throw Error("DEPTH_COLUMN");
    return {columns, rows, nullValue, step, stepUnit, stepLine, stepHeaders, stepSection, endpoints, format:las?(Number(version)===1.2?"LAS 1.2":"LAS 2.0"):"CSV"};
  }
  function median(a) {
    if (!a.length) return null;
    a.sort((x,y)=>x-y);
    const i = a.length >> 1;
    return a.length % 2 ? a[i] : a[i-1]/2+a[i]/2;
  }
  function inspect(name, text, plot=false) {
    const {columns, rows, nullValue, step, stepUnit, stepLine, stepHeaders, stepSection, endpoints, format} = parse(text);
    const curves = columns.map(c=>({...c, missing:0, invalid:0, min:null, max:null}));
    const issues = [];
    const flag = (code,curve,count=1,lines=[]) => issues.push({code,curve,count,lines:lines.slice(0,5)});
    const depths = [];
    const tracks = [];
    const coordinates = [];
    curves.forEach((c,i)=>{
      const missing=[], invalid=[];
      const track = plot && (c.kind || c.name==="GR") ? [] : null;
      if (track) tracks.push({curve:c,values:track});
      if (c.kind && !c.unit) flag("UNIT_UNKNOWN",c.name);
      for (const row of rows) {
        const value = row.cells[i], n = number(value);
        if (track) track.push(n===nullValue?null:n);
        if (/^(?:na|n\/a|null|nan)?$/i.test(value) || n === nullValue) missing.push(row.line);
        else if (n === null) invalid.push(row.line);
        else {
          c.min = c.min === null ? n : Math.min(n,c.min);
          c.max = c.max === null ? n : Math.max(n,c.max);
          if (c.kind === "DEPTH") {
            depths.push({n,line:row.line});
            if (c.factor) coordinates.push(n*c.factor);
          }
        }
      }
      c.missing=missing.length; c.invalid=invalid.length;
      if (missing.length) flag("MISSING",c.name,missing.length,missing);
      if (invalid.length) flag("NON_NUMERIC",c.name,invalid.length,invalid);
    });
    const depth = curves.find(c=>c.kind==="DEPTH");
    if (format === "LAS 2.0" && depth.unit) {
      for (const [key,row] of [["STRT",rows[0]],["STOP",rows.at(-1)]]) {
        if (endpoints[key].length !== 1) continue;
        const {unit,value,line} = endpoints[key][0];
        if (value === null || value === nullValue) continue;
        const declaredUnit = column("DEPTH",unit).unit;
        // A recognized conflicting header unit is a warning independent of
        // the boundary sample. Do not convert or compare its numeric value.
        if (declaredUnit && declaredUnit !== depth.unit) {
          issues.push({code:key+"_UNIT_MISMATCH",curve:depth.name,count:1,lines:[line],declaredUnit:unit,depthUnit:depth.rawUnit});
          continue;
        }
        const observed = number(row.cells[0]);
        if (observed === null || observed === nullValue || declaredUnit !== depth.unit) continue;
        const tolerance = Math.max(1e-8,8*Number.EPSILON*Math.max(Math.abs(value),Math.abs(observed)));
        if (Math.abs(value-observed)>tolerance)
          issues.push({code:key+"_DEPTH_MISMATCH",curve:depth.name,count:1,lines:[line],declared:value,observed,unit:depth.unit,recordLine:row.line});
      }
    }
    const seen = new Set(), duplicates=[], deltas=[];
    for (let i=0;i<depths.length;i++) {
      const {n,line}=depths[i];
      if (seen.has(n)) duplicates.push(line);
      seen.add(n);
      if (i && n!==depths[i-1].n) deltas.push({delta:n-depths[i-1].n,line});
    }
    if (duplicates.length) flag("DUPLICATE_DEPTH",depth.name,duplicates.length,duplicates);
    // An explicitly present but invalid sole LAS 2.0 well-header STEP
    // is not a usable numeric declaration. Report it instead of silently falling back.
    if (format==="LAS 2.0" && stepHeaders.length===1 && stepHeaders[0].section==="W" && stepHeaders[0].value===null)
      flag("STEP_VALUE_UNVERIFIED",depth.name,1,[stepHeaders[0].line]);
    const declaredStepUnit = column("DEPTH",stepUnit).unit;
    const stepMismatch = stepLine !== null && declaredStepUnit && depth.unit && declaredStepUnit !== depth.unit;
    if (stepMismatch) flag("STEP_UNIT_MISMATCH",depth.name,1,[stepLine]);
    const stepUnverified = format === "LAS 2.0" && depth.unit && stepLine !== null && Number.isFinite(step) && step !== 0 && !declaredStepUnit;
    if (stepUnverified) flag("STEP_UNIT_UNVERIFIED",depth.name,1,[stepLine]);
    // Contradictory valid same-unit LAS 2.0 well-header declarations have
    // no authoritative last value. Keep the raw header and estimate spacing.
    const stepConflict = format==="LAS 2.0" && depth.unit && stepHeaders.length>1 &&
      stepHeaders.every(h=>h.section==="W" && h.value!==null && h.value!==nullValue && column("DEPTH",h.unit).unit===depth.unit) &&
      new Set(stepHeaders.map(h=>h.value)).size>1;
    if (stepConflict) flag("STEP_DECLARATION_CONFLICT",depth.name,stepHeaders.length,stepHeaders.map(h=>h.line));
    let usableStep = stepMismatch || stepUnverified || stepConflict ? null : step;
    // A single valid STEP sign contradicted by every interval of a complete,
    // strictly monotone trace is a header conflict, not per-record reversals.
    if (format==="LAS 2.0" && stepHeaders.length===1 && stepSection==="W" && depth.unit && declaredStepUnit===depth.unit &&
        Number.isFinite(usableStep) && usableStep!==0 && usableStep!==nullValue &&
        depths.length===rows.length && !duplicates.length && deltas.length>=4 &&
        deltas.every(d=>Number.isFinite(d.delta) && Math.sign(d.delta)===-Math.sign(usableStep))) {
      issues.push({code:"STEP_DIRECTION_MISMATCH",curve:depth.name,count:1,lines:[stepLine],
        declaredDirection:usableStep>0?"increasing":"decreasing",observedDirection:usableStep>0?"decreasing":"increasing"});
      usableStep=null;
    }
    // Conservative disagreement check: a single known, nonzero declaration,
    // complete monotone depths, and a repeated tight cohort of shorter deltas.
    // Do not claim missing rows, or infer spacing from ambiguous data.
    if (format==="LAS 2.0" && stepHeaders.length===1 && stepSection==="W" && depth.unit && declaredStepUnit===depth.unit &&
        usableStep && depths.length===rows.length && !duplicates.length && deltas.length>=4 &&
        deltas.every(d=>Math.sign(d.delta)===Math.sign(usableStep))) {
      const observed=median(deltas.map(d=>Math.abs(d.delta)));
      if (Number.isFinite(observed) && observed>0 && Math.abs(usableStep)>1.5*observed) {
        const tolerance=Math.max(1e-8,0.01*observed);
        const support=deltas.filter(d=>Math.abs(Math.abs(d.delta)-observed)<=tolerance).length;
        if (support>=4 && support/deltas.length>=0.8) {
          issues.push({code:"STEP_SPACING_MISMATCH",curve:depth.name,count:1,lines:[stepLine],
            declared:usableStep,observed:Math.sign(usableStep)*observed,unit:depth.unit,support,intervals:deltas.length});
          usableStep=null;
        }
      }
    }
    const typical = usableStep ? Math.abs(usableStep) : median(deltas.map(d=>Math.abs(d.delta)));
    const sign = Math.sign(usableStep || median(deltas.map(d=>Math.sign(d.delta))) || deltas[0]?.delta || 0);
    if (!deltas.length) flag("DEPTH_INSUFFICIENT",depth.name);
    const reversals = deltas.filter(d=>Math.sign(d.delta)!==sign).map(d=>d.line);
    const gaps = deltas.filter(d=>Math.sign(d.delta)===sign && Math.abs(d.delta)>1.5*typical).map(d=>d.line);
    if (reversals.length) flag("DEPTH_REVERSED",depth.name,reversals.length,reversals);
    if (gaps.length) flag("DEPTH_GAP",depth.name,gaps.length,gaps);
    const result={name,format,rows:rows.length,nullValue,step:typical,stepSource:usableStep?"LAS":"median",curves,issues};
    traces.set(result,{tracks,coordinates,lines:plot?rows.map(r=>r.line):[],sign});
    return result;
  }
  // A manifest makes group assignment explicit, even when LAS names differ.
  function checkSplit(input,logs) {
    const lines=input.text.replace(/^\uFEFF/,"").split(/\r\n?|\n/);
    const header=csvRow(lines[0],1).map(v=>v.toUpperCase());
    if (header.length!==3 || ["FILE","WELL_ID","SPLIT"].some((v,i)=>v!==header[i])) throw Error("SPLIT_HEADER");
    const groups=new Map(), seen=new Set(), assignments=[], findings=[];
    for (let i=1;i<lines.length;i++) {
      if(!lines[i].trim())continue;
      const row=csvRow(lines[i],i+1);
      const [file,id,role]=row;
      if(row.length!==3||!file||!id||!/^(train|validation|test)$/i.test(role))throw Error("SPLIT_ROW @"+(i+1));
      if(seen.has(file)||logs.filter(l=>l.name===file).length!==1)throw Error("SPLIT_FILE @"+(i+1));
      seen.add(file);
      const key=id.toUpperCase();
      if(!groups.has(key))groups.set(key,[]);
      const entry={file,well:key,role:role.toLowerCase()};
      assignments.push(entry);
      groups.get(key).push(entry);
    }
    if (!assignments.length || seen.size!==logs.length)throw Error("SPLIT_INCOMPLETE");
    const byName=new Map(logs.map(l=>[l.name,l]));
    for (const [well,group] of groups) {
      for(let i=0;i<group.length;i++) for(let j=i+1;j<group.length;j++) {
        const a=group[i], b=group[j];
        if(a.role===b.role)continue;
        const x=traces.get(byName.get(a.file)).coordinates;
        const y=traces.get(byName.get(b.file)).coordinates;
        let sharedDepths=null;
        if(x.length&&y.length){
          const bins=values=>new Set(values.map(d=>Math.round(d*1000)));
          const sx=bins(x);
          sharedDepths=0;
          for(const d of bins(y)) if(sx.has(d))sharedDepths++;
        }
        findings.push({code:"WELL_IN_MULTIPLE_SPLITS",well,a,b,sharedDepths});
      }
    }
    return {assignments,findings,roles:[...new Set(assignments.map(a=>a.role))]};
  }
  function audit(files,plot=false) {
    const logs=[], errors=[], conflicts=[];
    const manifests=files.filter(f=>/\.split\.csv$/i.test(f.name));
    for (const f of files) {
      if(manifests.includes(f))continue;
      try { logs.push(inspect(f.name,f.text,plot)); }
      catch (e) { errors.push({name:f.name,error:e.message}); }
    }
    for (const kind of Object.keys(aliases)) {
      const members = logs.flatMap((log,index)=>log.curves.filter(c=>c.kind===kind && c.unit)
        .map(c=>({index,name:log.name,curve:c.name,unit:c.unit,factor:c.factor})));
      if (new Set(members.map(m=>m.unit)).size>1)
        conflicts.push({kind,reference:units[kind][0][0],members});
    }
    let split=null;
    if(manifests.length){
      try {
        if(manifests.length!==1)throw Error("SPLIT_MULTIPLE");
        if(errors.length)throw Error("SPLIT_INVALID_LOG");
        split=checkSplit(manifests[0],logs);
      } catch(e) {errors.push({name:manifests[0].name,error:e.message});}
    }
    return {version:"0.1.3",logs,errors,conflicts,split};
  }
  return {audit,inspect,trace:log=>traces.get(log)};
})();
if (typeof module !== "undefined") module.exports = WellLog;
