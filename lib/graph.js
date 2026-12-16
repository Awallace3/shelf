// One map for the entire catalog. A filter changes visibility, not coordinates.
'use strict';

function mapBounds(items) {
  const left=Math.min(...items.map(p=>p.x-p.r)), right=Math.max(...items.map(p=>p.x+p.r));
  const top=Math.min(...items.map(p=>p.y-p.r)), bottom=Math.max(...items.map(p=>p.y+p.r));
  return {x:(left+right)/2,y:(top+bottom)/2,width:right-left,height:bottom-top};
}

// Place disks largest-first. Favor nearby linked regions, but never overlap.
// A spiral fallback bounds the work for folders with hundreds of subfolders.
function pack(items,aspect,gap,neighbors) {
  const placed=[];
  for (const item of items.slice().sort((a,b)=>b.r-a.r)) {
    let best=Infinity;
    const linked=placed.filter(p=>neighbors?.get(item.name)?.has(p.name));
    const fits=(x,y)=>placed.every(p=>(p.x-x)**2+(p.y-y)**2 >= (p.r+item.r+gap-.01)**2);
    function tryPoint(x,y) {
      let score=Math.hypot(x/aspect,y);
      if (score>=best || !fits(x,y)) return;
      for (const p of linked) score+=.35*Math.hypot(p.x-x,p.y-y)/linked.length;
      if (score<best) { best=score; item.x=x; item.y=y; }
    }
    if (!placed.length) tryPoint(0,0);
    else if (placed.length<60) {
      for (const p of placed) for (let k=0;k<48;k++) {
        const angle=k*Math.PI/24, d=p.r+item.r+gap;
        tryPoint(p.x+d*Math.cos(angle),p.y+d*Math.sin(angle));
      }
    }
    for (let k=placed.length;!Number.isFinite(best);k++) {
      const d=(item.r+gap)*Math.sqrt(k);
      tryPoint(aspect*d*Math.cos(k*2.4),d*Math.sin(k*2.4));
    }
    placed.push(item);
  }
}

function reportMap(docs,edges) {
  const points=[],neighbors=new Map();
  for (const {from,to} of edges) {
    const a=docs[from].project,b=docs[to].project;
    if (a===b) continue;
    for (const [x,y] of [[a,b],[b,a]]) {
      if (!neighbors.has(x)) neighbors.set(x,new Set());
      neighbors.get(x).add(y);
    }
  }
  function groups(ids,key) {
    const buckets=new Map();
    for (const i of ids) {
      const name=key(docs[i]);
      if (!buckets.has(name)) buckets.set(name,[]);
      buckets.get(name).push(i);
    }
    return [...buckets].map(([name,ids])=>({name,ids}))
      .sort((a,b)=>b.ids.length-a.ids.length || a.name.localeCompare(b.name));
  }
  const projects=groups(docs.map((_,i)=>i),d=>d.project);
  projects.forEach((project,index)=>{
    project.hue=Math.round((252+index*137.508)%360);
    project.groups=groups(project.ids,d=>d.collection||d.path.split('/').slice(0,-1).join('/'));
    for (const g of project.groups) {
      const n=g.ids.length;
      g.label=g.name.split('/').at(-1);
      if (g.label.toLowerCase()===project.name.toLowerCase()) g.label='';
      g.r=0;
      g.ids.sort((a,b)=>docs[a].path.localeCompare(docs[b].path)).forEach((i,k)=>{
        const angle=n<=8?2*Math.PI*k/n-Math.PI/2:k*2.399963;
        const radius=n===1?0:n<=8?20/Math.sin(Math.PI/n):21*Math.sqrt(k+.4);
        points[i]={i,x:radius*Math.cos(angle),y:radius*Math.sin(angle),group:g,project};
        g.r=Math.max(g.r,radius+19);
      });
    }
    pack(project.groups,1,7);
    const center=mapBounds(project.groups);
    project.r=0;
    for (const g of project.groups) {
      g.x-=center.x; g.y-=center.y;
      project.r=Math.max(project.r,Math.hypot(g.x,g.y)+g.r+15);
    }
  });
  pack(projects,1.65,17,neighbors);
  for (const p of projects) for (const g of p.groups) {
    g.x+=p.x; g.y+=p.y+7;
    for (const i of g.ids) {
      points[i].x+=g.x;
      points[i].y+=g.y;
    }
  }
  return {points,projects};
}

if (typeof module!=='undefined') module.exports={reportMap,mapBounds};
