"use strict";
const BUILD_RELEASE=null; // Stamped only by an explicit release build.
const el = id => document.getElementById(id);
let zh = navigator.language.toLowerCase().startsWith("zh");
let data, sample=true, busy=false, active=0;
const tr=(cn,en)=>zh?cn:en;
const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const num=n=>n==null?"—":String(+n.toPrecision(7));
function table(headers,rows) {
  return '<div class="scroll"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join("")+
    '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
}
function render() {
  document.documentElement.lang=zh?"zh":"en";
  const texts={
    lang:tr("English","中文"),
    title:tr("合并测井数据前，先核对单位","Check units before merging well logs"),
    sub:tr("对照中子孔隙度、声波时差、井径与深度，定位空值和深度异常。文件只在本机处理。","Compare neutron porosity, sonic slowness, caliper and depth. Find missing data and depth issues locally."),
    hint:tr("拖入一份或多份测井文件","Drop one or more well logs here"),
    formats:tr("LAS 1.2 / 2.0 或 CSV · 每批合计最多 10 MiB","LAS 1.2 / 2.0 or CSV · up to 10 MiB per batch"),
    pick:tr("选择文件","Choose files"),demo:tr("双井示例","Two wells"),fold:tr("划分示例","Split demo"),
    foot:tr("单位来自表头，实际含义须对照原始资料核实。工具只读，不改写数据。报告可能包含文件名、井号和数值范围，分享前请脱敏。","Units are read from headers. Verify them against the source. No data is modified. Redact file names, well IDs and ranges before sharing reports.")+" · "+(BUILD_RELEASE?tr("离线发行版 ","Offline release ")+BUILD_RELEASE:tr("源代码构建（非冻结发行版）","Source checkout (not a frozen release)"))
  };
  for(const [k,v] of Object.entries(texts)) el(k).textContent=v;
  el("status").textContent=busy?tr("正在检查…","Checking…"):sample?tr("当前为合成数据演示。选择文件可替换全部示例。","Synthetic demo. Choose files to replace all examples."):tr("当前显示所选文件的检查结果。","Showing results for the selected files.");
  const {logs,conflicts,errors}=data;
  let out='<div class="row"><h2>'+tr("已检查 "+logs.length+" 份文件 · "+conflicts.length+" 组单位差异","Checked "+logs.length+" files · "+conflicts.length+" unit differences")+'</h2><div class="actions"><button id="save">'+tr("导出 JSON","Export JSON")+'</button><button id="print">'+tr("打印 / PDF","Print / PDF")+'</button></div></div>';
  const s=data.split;
  const metrics=[[tr("采样行数","Sample rows"),logs.reduce((n,l)=>n+l.rows,0)],
    [tr("缺失单元格","Missing cells"),logs.reduce((n,l)=>n+l.curves.reduce((v,c)=>v+c.missing,0),0)],
    [tr("同井跨集合文件对","Cross-split well pairs"),s&&s.roles.length>1?s.findings.length:tr("未查","N/A")],
    [tr("单位差异组","Unit differences"),conflicts.length]];
  out='<div class="metrics">'+metrics.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join("")+'</div>'+out;
  const why={ 
    SPLIT_INCOMPLETE:tr("清单须覆盖所有文件","List all log files in the manifest"),
    SPLIT_FILE:tr("清单中的文件名不存在或重复","Missing or duplicate file name"),
    SPLIT_HEADER:tr("清单列名应为 file,well_id,split","Expected file,well_id,split"),
    ROW_WIDTH:tr("数据列数与表头不符","Column count mismatch"),
    DEPTH_COLUMN:tr("需要且只能有一个 DEPT、DEPTH 或 MD 列；LAS 第一列必须为深度","Expected exactly one DEPT, DEPTH or MD; LAS must have depth as its first curve"),
    LAS_VERSION_WRAP:tr("需要 VERS 1.2 或 2.0 及 WRAP 声明","Requires LAS 1.2 or 2.0 and WRAP"),
    NO_DATA:tr("未读到数据行","No data rows"),
    TOO_LARGE:tr("总大小超过 10 MiB，请拆分检查或用命令行","Over 10 MiB. Split the batch or use the CLI."),
    READ_ERROR:tr("无法读取文件","Could not read file"),
    INVALID_UTF8:tr("无效 UTF-8，请重新导出为 UTF-8 LAS 或逗号分隔 CSV","Invalid UTF-8. Re-export as UTF-8 LAS or comma-separated CSV.")
  };
  for(const e of errors) out+='<div class="note warn">'+esc(e.name)+" · "+esc(why[e.error.split(" ")[0]]||tr("无法解析","Cannot parse"))+" ("+esc(e.error)+')</div>';
  if(logs.length) {
    out+='<section class="panel"><div class="row head"><h2>'+tr("深度曲线","Depth tracks")+'</h2><div class="actions"><select id="well" aria-label="Well file">'+
      logs.map((l,i)=>'<option value="'+i+'" '+(i===active?"selected":"")+'>'+esc(l.name)+'</option>').join("")+
      '</select><button id="svg">↓ SVG</button></div></div><div id="tracks" class="scroll"></div><p class="note">'+tr("原始单位，各道独立刻度。最多显示五道，缺失值或采样间隔过大时断线。","Native units, independent scales, up to five tracks. Missing samples and large gaps break the line.")+'</p></section>';
    out+='<section class="panel"><div class="head"><h2>'+tr("跨井验证检查","Well split audit")+'</h2><p>'+
      (!s?tr("未检查。将 *.split.csv 清单和所有测井文件一起导入。表头为 file,well_id,split，可打开划分示例。","Not checked. Include a *.split.csv manifest with file,well_id,split. See Split demo."):
       s.roles.length<2?tr("仅有一种划分，无法对照。","Only one split supplied."):
       s.findings.length?tr("同一井出现在不同集合。若目标是预测新井，请按井重新划分，即使深度没有重叠。","A well spans splits. For unseen-well evaluation, regroup by well even if depths are disjoint."):
       tr("清单内未发现跨集合井号。","No shared well IDs in this manifest."))+'</p></div>';
    if (s?.findings.length)out+=table([tr("井号","Well"),tr("文件 A","File A"),tr("文件 B","File B"),tr("相同深度点（毫米分箱）","Shared depth bins (mm)")],
      s.findings.map(f=>[f.well,f.a.file+" · "+f.a.role,f.b.file+" · "+f.b.role,f.sharedDepths??tr("无法比较","N/A")]));
    out+='</section>';
  }
  if (conflicts.length) {
    const rows=conflicts.flatMap(g=>g.members.map(m=>[g.kind,m.name,m.curve,m.unit,"× "+num(m.factor)+" → "+g.reference]));
    out+='<section class="panel"><div class="head"><h2>'+tr("单位对照","Unit comparison")+'</h2><p>'+tr("同类曲线使用了不同单位。表中系数仅供核对，未执行转换。","Declared units differ within a curve family. Factors are for review only.")+'</p></div>'+
      table([tr("类别","Family"),tr("文件","File"),tr("曲线","Curve"),tr("声明单位","Unit"),tr("换算参考","Reference")],rows)+'</section>';
  }
  const labels={
    MISSING:tr("缺失值","Missing"),NON_NUMERIC:tr("非数字","Non-numeric"),
    UNIT_UNKNOWN:tr("单位缺失或未识别","Unit missing or unknown"),
    STEP_UNIT_MISMATCH:tr("STEP 单位与深度单位冲突，已采用观测中位数","STEP unit conflicts with depth unit; using observed median"),
    STEP_VALUE_UNVERIFIED:tr("STEP 数值缺失或无效，采用可用的观测间距","STEP value missing or invalid; using observed spacing when available"),
    STEP_UNIT_UNVERIFIED:tr("STEP 单位缺失或不可识别，已采用观测中位数","STEP unit missing or unrecognized; using observed median"),
    STEP_DECLARATION_CONFLICT:tr("STEP 重复声明相互矛盾，采用可用的观测间距","Conflicting repeated STEP declarations; using observed spacing when available"),
    STEP_DIRECTION_MISMATCH:tr("STEP 声明方向与单调观测深度相反，已采用观测方向及间距","Declared STEP direction contradicts monotone depths; using observed direction and spacing"),
    STEP_SPACING_MISMATCH:tr("STEP 声明步长明显大于重复观测间距，已采用观测中位数","Declared STEP is much larger than repeated observed spacing; using observed median"),
    STRT_UNIT_MISMATCH:tr("STRT 单位与深度索引单位冲突","STRT unit conflicts with depth-index unit"),
    STOP_UNIT_MISMATCH:tr("STOP 单位与深度索引单位冲突","STOP unit conflicts with depth-index unit"),
    STRT_DEPTH_MISMATCH:tr("STRT 声明与实测首深度不一致","STRT declaration differs from first recorded depth"),
    STOP_DEPTH_MISMATCH:tr("STOP 声明与实测末深度不一致","STOP declaration differs from last recorded depth"),
    DUPLICATE_DEPTH:tr("重复深度","Duplicate depth"),DEPTH_GAP:tr("疑似深度缺口","Possible depth gap"),
    DEPTH_REVERSED:tr("深度方向反转","Depth reversal"),DEPTH_INSUFFICIENT:tr("深度点不足","Insufficient depth variation")
  };
  for(const log of logs) {
    out+='<section class="panel"><div class="row head"><h2>'+esc(log.name)+'</h2><small>'+log.format+' · '+log.rows+tr(" 行 · 步长 "," rows · step ")+num(log.step)+'</small></div>';
    for(const i of log.issues) out+='<div class="note warn">'+esc(i.curve)+" · "+labels[i.code]+(i.code==="STEP_SPACING_MISMATCH"?tr("；声明 ","; declared ")+num(i.declared)+" "+esc(i.unit)+tr("，观测中位数 ",", observed median ")+num(i.observed)+" "+esc(i.unit)+tr("，支持间隔 ",", supporting intervals ")+i.support+"/"+i.intervals:i.code==="STEP_DIRECTION_MISMATCH"?tr("；声明方向 ","; declared direction ")+(i.declaredDirection==="increasing"?tr("递增","increasing"):tr("递减","decreasing"))+tr("，观测方向 ",", observed direction ")+(i.observedDirection==="increasing"?tr("递增","increasing"):tr("递减","decreasing")):i.code==="STRT_UNIT_MISMATCH"||i.code==="STOP_UNIT_MISMATCH"?tr("；声明单位 ","; declared unit ")+esc(i.declaredUnit)+tr("，深度索引单位 ",", depth-index unit ")+esc(i.depthUnit):i.declared!=null?tr("；声明 ","; declared ")+i.declared+" "+esc(i.unit)+tr("，实测 ",", recorded ")+i.observed+" "+esc(i.unit)+tr("（数据行 "," (data line ")+i.recordLine+")":"")+(i.lines.length?" × "+i.count+tr("　行号 ","　Lines ")+i.lines.join(", ")+(i.count>5?" …":""):"")+'</div>';
    if (!log.issues.length) out+='<div class="note ok">'+tr("单文件检查未发现异常","No file-level findings")+'</div>';
    out+=table([tr("曲线","Curve"),tr("原单位","Raw unit"),tr("最小值","Min"),tr("最大值","Max"),tr("缺失","Missing"),tr("非数字","Invalid")],log.curves.map(c=>[c.name,c.rawUnit||"—",num(c.min),num(c.max),c.missing,c.invalid]))+'</section>';
  }
  el("report").innerHTML=out;
  if(logs.length) {
    const draw=()=>{
      const svg=plotSVG(logs[active],zh);
      el("tracks").innerHTML=svg||'<div class="note">'+tr("没有可绘制的曲线","No supported curves to plot")+'</div>';
      el("svg").disabled=!svg;
      el("svg").onclick=()=>download(svg,"image/svg+xml","tracks.svg");
    };
    el("well").onchange=e=>{active=Number(e.target.value);draw();};
    draw();
  }
  el("save").onclick=()=>download(JSON.stringify(data,null,2),"application/json",sample?"demo-report.json":"welllog-report.json");
  el("print").onclick=()=>window.print();
}
function download(content,type,name){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([content],{type}));
    a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
async function load(files) {
  if(busy||!files.length)return;
  busy=true;active=0;sample=false;data=WellLog.audit([]);render();
  el("report").innerHTML="";
  try {
    if(files.reduce((s,f)=>s+f.size,0)>10*1024*1024) data.errors.push({name:"Batch",error:"TOO_LARGE"});
    else {
      const input=[], errors=[];
      for(const f of files) {
        let bytes;
        try { bytes=await f.arrayBuffer(); }
        catch { errors.push({name:f.name,error:"READ_ERROR"}); continue; }
        try { input.push({name:f.name,text:new TextDecoder("utf-8",{fatal:true}).decode(bytes)}); }
        catch { errors.push({name:f.name,error:"INVALID_UTF8"}); }
      }
      data=WellLog.audit(input,true);
      data.errors.push(...errors);
      if(errors.length)data.split=null;
    }
  } finally { busy=false;render(); }
}
el("pick").onclick=()=>el("files").click();
el("files").onchange=e=>{load([...e.target.files]);e.target.value="";};
el("lang").onclick=()=>{zh=!zh;render();};
el("demo").onclick=()=>{if(!busy){active=0;data=WellLog.audit(examples.slice(0,2),true);sample=true;render();}};
el("fold").onclick=()=>{if(!busy){active=0;data=WellLog.audit(examples,true);sample=true;render();}};
el("drop").ondragover=e=>{e.preventDefault();el("drop").classList.add("over");};
el("drop").ondragleave=()=>el("drop").classList.remove("over");
el("drop").ondrop=e=>{e.preventDefault();el("drop").classList.remove("over");load([...e.dataTransfer.files]);};
el("demo").onclick();
