"use strict";
// The vertical coordinate is true depth in the file's own units, increasing down.
function plotSVG(log,cn) {
  const engine=typeof module==="undefined"?WellLog:require("./check.js");
  const {tracks,lines}=engine.trace(log);
  const depth=tracks.find(t=>t.curve.kind==="DEPTH");
  const series=tracks.filter(t=>t!==depth&&t.curve.min!==null).slice(0,5);
  if(!series.length||depth.curve.min===null)return "";
  const d=depth.curve, w=194, width=94+w*series.length, top=65, height=305;
  const y=v=>top+(v-d.min)/(d.max-d.min||1)*height;
  const label=v=>String(+v.toPrecision(7));
  const safe=s=>String(s).replace(/[&<>"']/g,a=>"&#"+a.charCodeAt(0)+";");
  const text=(x,y,s,color="#385359",size=12,anchor="middle")=>
    '<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="'+size+'" text-anchor="'+anchor+'">'+safe(s)+'</text>';
  let svg='<svg xmlns="http://www.w3.org/2000/svg" class="tracks" viewBox="0 0 '+width+' 396" font-family="Consolas, monospace" role="img"><title>'+safe(log.name)+'</title><rect width="100%" height="100%" fill="#fff"/>';
  svg+=text(40,26,d.name,"#16434b",14)+text(40,47,d.rawUnit||"?");
  for(let i=0;i<=10;i++) {
    const yy=top+height*i/10;
    svg+='<path d="M80 '+yy+'H'+(width-14)+'" stroke="#d8e3e4"/>';
    if(d.min!==d.max||i===0)svg+=text(72,yy+4,label(d.min+(d.max-d.min)*i/10),"#536e77",11,"end");
  }
  series.forEach((t,i)=>{
    const c=t.curve, left=80+i*w;
    const color=({CAL:"#9c5416",CNL:"#007b66",AC:"#4256b4"})[c.kind]||"#924381";
    const x=v=>left+10+(c.min===c.max ? 0.5 : (v-c.min)/(c.max-c.min))*(w-20);
    svg+=text(left+w/2,26,c.name+"  "+(c.rawUnit||"?"),color,14);
    svg+=text(left+9,49,label(c.min),color,11,"start")+text(left+w-9,49,label(c.max),color,11,"end");
    for(let j=0;j<5;j++)svg+='<path d="M'+(left+j*w/5)+' '+top+'v'+height+'" stroke="'+(j?"#ecf0f2":"#bdcdd1")+'"/>';
    let path="",dots="",previous=null;
    // Keep at most the first, last, min and max in each contiguous depth pixel bin.
    const points=[];
    let bin=[],bucket;
    function flush() {
      if(!bin.length)return;
      let min=bin[0],max=min;
      for(const q of bin){if(q.v<min.v)min=q;if(q.v>max.v)max=q;}
      points.push(...[...new Set([bin[0],min,max,bin.at(-1)])].sort((a,b)=>a.index-b.index));
      bin=[];
    }
    for(let k=0;k<t.values.length;k++){
      const v=t.values[k],z=depth.values[k];
      const broken=v===null||z===null||previous===null||Math.abs(z-previous)>1.5*log.step;
      if(broken||bucket!==Math.floor(y(z)))flush();
      if(v===null||z===null){previous=null;continue;}
      bucket=Math.floor(y(z));bin.push({v,z,index:k,broken});previous=z;
    }
    flush();
    for(const p of points){
      const xx=x(p.v).toFixed(2),yy=y(p.z).toFixed(2);
      path+=(p.broken?"M":"L")+xx+" "+yy;
      if(points.length<150||p.broken){
        const desc=(cn?"行 ":"Line ")+lines[p.index]+" | "+d.name+" "+p.z+" | "+c.name+" "+p.v+" "+c.rawUnit;
        dots+='<circle cx="'+xx+'" cy="'+yy+'" r="2.6" fill="'+color+'"><title>'+safe(desc)+'</title></circle>';
      }
    }
    svg+='<path d="'+path+'" stroke="'+color+'" stroke-width="1.9" fill="none" stroke-linejoin="round"/>'+dots;
  });
  return svg+'</svg>';
}
if(typeof module!=="undefined")module.exports=plotSVG;
