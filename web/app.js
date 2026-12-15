'use strict';
const $ = id=>document.getElementById(id);
const el = (tag,text='',cls='')=>{
  const e = document.createElement(tag);
  e.className=cls;
  e.textContent=text;
  return e;
};
function button(text,action,cls='') {
  const b=el('button',text,cls);
  b.onclick=action;
  return b;
}
function link(doc,title,section='',cls='') {
  const a=el('a',title,cls);
  a.href='./'+doc.path.split('/').map(encodeURIComponent).join('/')+(section?'#'+encodeURIComponent(section):'');
  return a;
}
function finding(doc,f) {
  const row=el('div','','finding');
  row.append(el('b',f.outcome,f.outcome),link(doc,f.claim,f.section));
  return row;
}

async function start() {
  const bytes=Uint8Array.from(atob(JSON.parse($('catalog').textContent)),c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const catalog=await new Response(stream).json();
  const {docs,title}=catalog, model=library(catalog);
  if (title!=='SHELF') $('name').textContent=title;
  document.title=title;
  function theme(light) {
    document.documentElement.classList.toggle('light',light);
    $('theme').textContent=light?'Dark':'Light';
  }
  theme(localStorage.getItem('docs-theme')==='light');
  $('theme').onclick=()=>{
    localStorage.setItem('docs-theme',$('theme').textContent.toLowerCase());
    theme($('theme').textContent==='Light');
  };
  const fields=['q','outcome','project','tag','period'];
  const params=new URLSearchParams(location.hash.slice(1));
  const options=(id,values)=>[...new Set(values)].sort().forEach(v=>$(id).add(new Option(v,v)));
  options('project',docs.map(d=>d.project));
  options('tag',docs.flatMap(d=>d.tags));
  options('period',docs.map(d=>d.created.slice(0,7)));
  let matches=[], limit=24;
  function graph(focus) {
    drawGraph(catalog,model,matches.map(r=>r.i),focus);
    $('map').showModal();
  }
  function card(r) {
    const item=el('article'), meta=el('div','','row meta');
    meta.append(el('span',r.project));
    for (const t of r.tags) meta.append(button('#'+t,()=>{ $('tag').value=t; refresh(); scrollTo(0,0); }));
    if (r.suggested) meta.append(el('span','Suggested match'));
    meta.append(el('time',r.created));
    item.append(meta,link(r,r.title,'','heading'));
    for (const f of r.findings) item.append(finding(r,f));
    if (r.passage?.snippet && !r.findings.length) {
      const p=el('p','','snippet');
      if (r.passage.label) p.append(link(r,r.passage.label,r.passage.id),' · ');
      p.append(r.passage.snippet);
      item.append(p);
    }
    const bottom=el('div','','row');
    bottom.append(el('span',r.path,'path'),button('Connections ↗',()=>graph(r.i),'subtle'));
    item.append(bottom);
    return item;
  }
  function list() {
    $('results').replaceChildren(...matches.slice(0,limit).map(card));
    $('more').hidden=limit>=matches.length;
  }
  function refresh() {
    const filter=Object.fromEntries(fields.filter(f=>$(f).value).map(f=>[f,$(f).value]));
    const hash=new URLSearchParams(filter).toString();
    if (location.hash.slice(1)!==hash) history.replaceState(null,'',location.href.split('#')[0]+(hash?'#'+hash:''));
    const day=new Date(), today=day.toLocaleDateString('sv-SE');
    day.setDate(day.getDate()-6);
    const earliest=day.toLocaleDateString('sv-SE');
    matches=model.query(filter).filter(r=>!filter.period || (filter.period==='week'
      ? r.created>=earliest && r.created<=today : r.created.startsWith(filter.period)));
    const n=matches.length, k=matches.reduce((s,r)=>s+r.findings.length,0);
    $('count').textContent=n ? `${n} report${n===1?'':'s'} · ${k} recorded finding${k===1?'':'s'}` :
      docs.length?'No matches. Try another term or clear the filters.':'No reports yet. Add HTML and run shelf build.';
    $('graph').disabled=!n;
    $('clear').hidden=!hash;
    limit=24;
    list();
  }
  $('more').onclick=()=>{limit+=24; list();};
  $('graph').onclick=()=>graph(matches[0].i);
  $('close').onclick=()=>$('map').close();
  $('clear').onclick=()=>{ fields.forEach(f=>$(f).value=''); refresh(); };
  let timer;
  for (const id of fields) {
    $(id).value=params.get(id)||'';
    $(id).oninput=()=>{clearTimeout(timer); timer=setTimeout(refresh,id==='q'?100:0);};
  }
  document.onkeydown=e=>{
    if (e.key==='/' && e.target!==$('q') && !$('map').open && !e.metaKey && !e.ctrlKey) {
      e.preventDefault(); $('q').focus();
    }
  };
  refresh();
}

// Bounded force layout: keep a stable view while moving between neighboring reports.
function layout(ids,edges) {
  const points=new Map(ids.map((id,k)=>[id,{
    x:360+Math.cos(k*2.4)*24*Math.sqrt(k),y:265+Math.sin(k*2.4)*24*Math.sqrt(k)
  }]));
  const nodes=[...points.values()];
  function pull(a,b,strength) {
    const dx=b.x-a.x,dy=b.y-a.y;
    a.x+=dx*strength; a.y+=dy*strength;
    b.x-=dx*strength; b.y-=dy*strength;
  }
  for (let t=0;t<100;t++) {
    for (const {from,to} of edges) pull(points.get(from),points.get(to),.033);
    nodes.forEach((p,i)=>{
      for (let j=0;j<i;j++) {
        const q=nodes[j],r2=(p.x-q.x)**2+(p.y-q.y)**2;
        pull(p,q,-Math.min(.4,Math.min(1400,14000/nodes.length)/(r2+1)));
      }
      p.x=Math.max(85,Math.min(635,p.x*.98+360*.02));
      p.y=Math.max(48,Math.min(470,p.y*.98+260*.02));
    });
  }
  return points;
}
function drawGraph({docs,edges},model,ids,focus) {
  const svg=$('network'),select=$('focus'),info=$('info');
  const matched=new Set(ids);
  const neighbor=(edge,i)=>edge.from===i?edge.to:edge.to===i?edge.from:null;
  function paint() {
    const context=edges.map(e=>neighbor(e,focus)).filter(i=>i!==null);
    const shown=[...new Set([focus,...context,...ids])].slice(0,100);
    const set=new Set(shown);
    const lines=edges.filter(e=>set.has(e.from)&&set.has(e.to));
    if ($('similar').checked) {
      for (const i of shown) for (const {j} of model.related(i).slice(0,2)) {
        if (set.has(j) && !lines.some(e=>neighbor(e,i)===j)) lines.push({from:i,to:j,relation:'suggested'});
      }
    }
    const points=layout(shown.sort((a,b)=>a-b),lines);
    const shape=(tag,attrs,parent=svg)=>{
      const s=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for (const [k,v] of Object.entries(attrs)) s.setAttribute(k,v);
      parent.append(s);
      return s;
    };
    svg.replaceChildren();
    for (const {from,to,relation} of lines) {
      const a=points.get(from),b=points.get(to);
      const line=shape('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y});
      if (from===focus || to===focus) line.classList.add('active');
      if (relation==='suggested') line.classList.add('suggestion');
      shape('title',{},line).textContent=`${docs[from].title} → ${relation} → ${docs[to].title}`;
    }
    const choose=i=>{focus=i;paint();};
    for (const [i,p] of points) {
      const doc=docs[i],types=[...new Set(doc.findings.map(f=>f.outcome))];
      const color=types.length>1?'mixed':types[0]||'unmarked';
      const group=shape('g',{role:'button',tabindex:0,'aria-label':doc.title,
        class:color+(i===focus?' selected':''),transform:`translate(${p.x} ${p.y})`});
      shape('circle',{r:i===focus?14:10},group);
      shape('title',{},group).textContent=doc.title;
      if (shown.length<=14 || i===focus || context.includes(i))
        shape('text',{y:33},group).textContent=doc.title.length>24?doc.title.slice(0,22)+'…':doc.title;
      group.onclick=()=>choose(i);
      group.onkeydown=e=>{if (e.key==='Enter'||e.key===' ') {e.preventDefault(); choose(i); select.focus();}};
    }
    select.replaceChildren(...[...new Set([...ids,...context,focus])].map(i=>new Option(docs[i].title,i)));
    select.value=focus;
    select.onchange=()=>choose(+select.value);
    const doc=docs[focus];
    info.replaceChildren(el('p',doc.created+' · '+doc.project+(matched.has(focus)?'':' · outside filters')),link(doc,doc.title));
    for (const f of doc.findings) info.append(finding(doc,f));
    info.append(el('p','Connections · arrows follow the author’s link'));
    const connections=lines.filter(e=>neighbor(e,focus)!==null);
    if (!connections.length) info.append(el('p','No links yet. Add a report link or a related entry.'));
    for (const e of connections) {
      const other=neighbor(e,focus);
      const direction=e.relation==='suggested'?'≈':e.from===focus?'→':'←';
      info.append(button(`${direction} ${e.relation} · ${docs[other].title}`,()=>choose(other)));
    }
    info.parentElement.scrollTop=0;
    $('legend').replaceChildren(`${shown.length} nodes (max 100) · Report outcomes: `);
    for (const type of [...outcomes,'mixed','unmarked']) $('legend').append(el('span',`● ${type} `,type));
    $('legend').append(' · Solid: linked · Dashed: text similarity, not evidence');
  }
  let scale=1,x=0,y=0;
  function view() {
    svg.setAttribute('viewBox',`${360+x-360/scale} ${275+y-275/scale} ${720/scale} ${550/scale}`);
  }
  $('plus').onclick=()=>{scale=Math.min(4,scale*1.4); view();};
  $('minus').onclick=()=>{scale=Math.max(.7,scale/1.4); view();};
  $('fit').onclick=()=>{scale=1; x=y=0; view();};
  svg.onpointerdown=e=>{
    if(e.target.closest('g')) return;
    svg.setPointerCapture(e.pointerId);
    const ratio=1/svg.getScreenCTM().a, startX=x, startY=y;
    svg.onpointermove=ev=>{x=startX+(e.clientX-ev.clientX)*ratio;y=startY+(e.clientY-ev.clientY)*ratio;view();};
    svg.onlostpointercapture=()=>{svg.onpointermove=null;};
  };
  $('similar').onchange=paint;
  view(); paint();
}

start().catch(e=>{console.error(e);$('count').textContent='Cannot open the index. Rebuild with shelf build and use a modern browser.';});
