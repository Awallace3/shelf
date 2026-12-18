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
      const name=key(i);
      if (!buckets.has(name)) buckets.set(name,[]);
      buckets.get(name).push(i);
    }
    return [...buckets].map(([name,ids])=>({name,ids}))
      .sort((a,b)=>b.ids.length-a.ids.length || a.name.localeCompare(b.name));
  }
  // Keep every ancestor, including folders with no reports directly inside.
  // Adapters can still supply a curated collection instead of a file path.
  const paths=docs.map(d=>{
    if (d.collection) return [d.collection];
    const parts=d.path.split('/').slice(0,-1);
    if (parts[0]?.toLowerCase()===d.project.toLowerCase()) parts.shift();
    return parts;
  });
  function layout(project,parent,depth) {
    const disks=groups(parent.ids,i=>paths[i][depth]||'');
    for (const g of disks) {
      if (g.name) {
        g.label=g.name;
        g.trail=[...parent.trail,g.name];
        project.groups.push(g);
        layout(project,g,depth+1);
        continue;
      }
      // Direct reports form an unlabeled disk alongside child subprojects.
      const n=g.ids.length;
      g.r=0;
      g.ids.sort((a,b)=>docs[a].path.localeCompare(docs[b].path)).forEach((i,k)=>{
        const angle=n<=8?2*Math.PI*k/n-Math.PI/2:k*2.399963;
        const radius=n===1?0:n<=8?20/Math.sin(Math.PI/n):21*Math.sqrt(k+.4);
        points[i]={i,x:radius*Math.cos(angle),y:radius*Math.sin(angle),group:parent,project};
        g.r=Math.max(g.r,radius+19);
      });
    }
    pack(disks,1,7);
    const center=mapBounds(disks);
    parent.r=0;
    parent.disks=disks;
    const leaf=disks.length===1 && !disks[0].name;
    const padding=parent===project?15:leaf?0:12;
    for (const g of disks) {
      g.x-=center.x; g.y-=center.y;
      parent.r=Math.max(parent.r,Math.hypot(g.x,g.y)+g.r+padding);
    }
  }
  function place(parent,offset=0) {
    for (const g of parent.disks) {
      g.x+=parent.x; g.y+=parent.y+offset;
      if (g.disks) place(g);
      else for (const i of g.ids) {
        points[i].x+=g.x;
        points[i].y+=g.y;
      }
    }
    delete parent.disks;
  }
  const projects=groups(docs.map((_,i)=>i),i=>docs[i].project);
  projects.forEach((project,index)=>{
    project.hue=Math.round((252+index*137.508)%360);
    project.groups=[];
    project.trail=[project.name];
    layout(project,project,0);
  });
  pack(projects,1.65,17,neighbors);
  for (const p of projects) place(p,7);
  return {points,projects};
}

if (typeof module!=='undefined') module.exports={reportMap,mapBounds};
