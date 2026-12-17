'use strict';

// Build once per page, including reports outside the current search. Only
// explicit navigation moves the camera; checkboxes just mask the world.
function createMap({docs,edges},model) {
  const {points,projects}=reportMap(docs,edges);
  const svg=$('network'), select=$('focus'), info=$('info');
  const measure=document.createElement('canvas').getContext('2d');
  const sizes=new Map(), related=new Map(), checks=new Map(), outlines=new Map();
  const count=(n,word)=>`${n} ${word}${n===1?'':'s'}`;
  const allBounds=mapBounds(projects);
  let key, eligible, visible, regions, lines, focus, frame;
  const timeline=$('history'), edgeType=$('edge-type'), query=$('map-query');
  for (const name of [...new Set(edges.map(e=>e.relation))].sort())
    edgeType.add(new Option(name,name));
  function chronology() {
    timeline.replaceChildren();
    if (timeline.hidden) return;
    const byDate=[...visible].sort((a,b)=>docs[a].created.localeCompare(docs[b].created) || a-b);
    const outgoing=new Map();
    for (const e of lines) {
      if (!outgoing.has(e.from)) outgoing.set(e.from,[]);
      outgoing.get(e.from).push(e);
    }
    for (const i of byDate) {
      const doc=docs[i], row=el('li');
      const title=button(doc.title,()=>choose(i,true));
      title.dataset.i=i;
      row.append(el('time',doc.created),title);
      for (const e of outgoing.get(i)||[]) row.append(el('small',`${e.relation} → ${docs[e.to].title}`));
      timeline.append(row);
    }
  }
  $('timeline').onclick=()=>{
    timeline.hidden=!timeline.hidden;
    $('timeline').setAttribute('aria-pressed',!timeline.hidden);
    $('export-map').disabled=!timeline.hidden;
    chronology();
    choose(focus);
  };
  // Serialize only the visible SVG, with computed colors and sizes instead of
  // page-specific CSS variables. Never attach the underlying report catalog.
  $('export-map').onclick=()=>{
    view();
    const copy=svg.cloneNode(true), nodes=copy.querySelectorAll('*');
    copy.setAttribute('width',svg.clientWidth);
    copy.setAttribute('height',svg.clientHeight);
    copy.style.background=getComputedStyle(svg.parentElement).backgroundColor;
    svg.querySelectorAll('*').forEach((node,i)=>{
      const style=getComputedStyle(node);
      for (const name of ['fill','fill-opacity','stroke','stroke-width','stroke-dasharray','stroke-opacity',
        'font','text-anchor','paint-order','stroke-linejoin','vector-effect','opacity','display','r'])
        nodes[i].style.setProperty(name,style.getPropertyValue(name));
    });
    const a=el('a');
    a.download='shelf-graph.svg';
    a.href=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:'image/svg+xml'}));
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  };
  let cx=0,cy=0,scale=1;
  function shape(parent,tag,attrs) {
    const s=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [k,v] of Object.entries(attrs)) s.setAttribute(k,v);
    parent.append(s);
    return s;
  }
  function tint(element,p) {
    element.classList.add('project-color');
    element.style.setProperty('--hue',p.hue);
    return element;
  }
  function fitScale(b) {
    return Math.max(.001,Math.min((svg.clientWidth-38)/b.width,(svg.clientHeight-38)/b.height));
  }
  function fit(bounds) {
    cx=bounds.x; cy=bounds.y; scale=Math.min(6,fitScale(bounds));
    view();
  }
  function zoom(factor,x=0,y=0) {
    const next=Math.max(fitScale(allBounds)*.65,Math.min(12,scale*factor));
    cx+=x*(1/scale-1/next);
    cy+=y*(1/scale-1/next);
    scale=next;
    schedule();
  }
  function schedule() {
    if (!frame) frame=requestAnimationFrame(()=>{frame=0;view();});
  }
  function view() {
    if (!$('map').open) return;
    const w=svg.clientWidth,h=svg.clientHeight;
    const tx=w/2-cx*scale,ty=h/2-cy*scale;
    $('world').setAttribute('transform',`translate(${tx} ${ty}) scale(${scale})`);
    $('zoom').textContent=Math.round(100*scale/Math.min(6,fitScale(allBounds)))+'%';
    const radius=Math.min(w<560?12:9,Math.max(3,scale*(w<560?8:6)));
    $('dots').style.setProperty('--radius',`${radius/scale}px`);
    $('regions').classList.toggle('detail',scale>=.85);

    // Labels live in screen space, not in the scaled SVG. Prioritize the
    // selected title, then project and directory names, then nearby reports.
    const boxes=[], labels=document.createDocumentFragment();
    const dots=[...visible].map(i=>({i,x:points[i].x*scale+tx,y:points[i].y*scale+ty}))
      .filter(p=>p.x>=-radius && p.x<=w+radius && p.y>=-radius && p.y<=h+radius);
    function label(text,x,y,kind,p) {
      const font=kind==='project'?`650 ${w<560?12:15}px system-ui`:kind==='directory'?'600 13px system-ui':'13px system-ui';
      const token=font+':'+text;
      if (!sizes.has(token)) {
        measure.font=font;
        sizes.set(token,measure.measureText(text).width/2+5);
      }
      const half=sizes.get(token);
      if (x<half || x>w-half || y<10 || y>h-10 ||
          boxes.some(b=>Math.abs(y-b.y)<21 && Math.abs(x-b.x)<half+b.half) ||
          dots.some(d=>Math.abs(y-d.y)<radius+(w<560?6:9) && Math.abs(x-d.x)<half+radius)) return false;
      boxes.push({x,y,half});
      const tag=shape(labels,'text',{class:kind,x,y:y+5});
      tag.style.font=font;
      tag.textContent=text;
      tint(tag,p);
      return true;
    }
    function title(d) {
      const point=points[d.i], max=Math.min(56,Math.max(16,Math.floor(12*scale)));
      const text=docs[d.i].title;
      const offset=radius+13;
      for (let length=Math.min(text.length,max);length>0;length-=8) {
        const short=text.length>length?text.slice(0,length-1)+'…':text;
        if (label(short,d.x,d.y+offset,'report',point.project) ||
            label(short,d.x,d.y-offset,'report',point.project)) return true;
        if (length<20) break;
      }
      return false;
    }
    const selected=dots.find(d=>d.i===focus);
    if (selected) title(selected);
    function regionLabel(p,text,x,y,r,kind) {
      if (x+r<0 || y+r<0 || x-r>w || y-r>h) return;
      const offset=Math.max(16,r-(kind==='project'?12:2));
      for (const dy of [-offset,-r-2,offset,r+2,-r-13,r+13]) {
        for (const dx of [0,-.35,.35]) {
          if (label(text,x+dx*r,y+dy,kind,p)) return;
        }
      }
    }
    for (const p of regions) {
      regionLabel(p,p.name,p.x*scale+tx,p.y*scale+ty,p.r*scale,'project');
    }
    if (scale>=.85) for (const p of regions) for (const g of p.groups) {
      if (p.groups.length>1 && g.label && g.ids.some(i=>visible.has(i)))
        regionLabel(p,g.label,g.x*scale+tx,g.y*scale+ty,g.r*scale,'directory');
    }
    if (scale>=1.35 || visible.size<=12) {
      for (const d of dots) if (d!==selected) title(d);
    }
    $('labels').replaceChildren(labels);
  }
  function describe() {
    info.replaceChildren();
    info.hidden=focus===undefined;
    if (info.hidden) return;
    const doc=docs[focus], point=points[focus];
    const top=el('div','','row spread');
    top.append(el('span',[doc.project,doc.collection||point.group.label].filter(Boolean).join(' / ')),
      button('✕',()=>{
        const dot=$('dots').querySelector('.selected');
        choose(undefined);
        (timeline.hidden?dot:$('timeline'))?.focus();
      },'subtle'));
    top.lastChild.setAttribute('aria-label','Clear selection');
    info.append(tint(top,point.project),link(doc,doc.title),el('div',doc.created,'muted'));
    notices(info,doc);
    for (const f of eligible.get(focus).findings) info.append(finding(doc,f));
    const connections=lines.filter(e=>e.from===focus || e.to===focus);
    info.append(el('p',connections.length?'Links · arrows follow the author':'No links in this selection.'));
    for (const e of connections) {
      const out=e.from===focus, other=out?e.to:e.from;
      const direction=e.relation==='suggested'?'≈':out?'→':'←';
      info.append(button(`${direction} ${e.relation} · ${docs[other].title}`,()=>{
        choose(other,true);
        info.querySelector('a').focus();
      },'connection'));
    }
    info.scrollTop=0;
  }
  function choose(i,locate=false) {
    focus=i;
    for (const b of timeline.querySelectorAll('button')) {
      b.setAttribute('aria-pressed',+b.dataset.i===i);
      if (+b.dataset.i===i && locate) b.scrollIntoView({block:'nearest'});
    }
    select.value=i??'';
    const adjacent=new Set();
    for (const line of $('edges').children) {
      const e=lines[+line.dataset.index];
      const active=e.from===i || e.to===i;
      if (active) adjacent.add(e.from===i?e.to:e.from);
      line.classList.toggle('active',active);
    }
    svg.classList.toggle('tracing',i!==undefined);
    for (const dot of $('dots').children) {
      dot.setAttribute('tabindex',+dot.dataset.i===i || (i===undefined && !dot.previousElementSibling)?0:-1);
      dot.classList.toggle('selected',+dot.dataset.i===i);
      dot.setAttribute('aria-pressed',+dot.dataset.i===i);
      dot.classList.toggle('neighbor',adjacent.has(+dot.dataset.i));
    }
    if (locate && i!==undefined) {
      cx=points[i].x; cy=points[i].y;
      scale=Math.max(scale,2.4);
    }
    describe();
    view();
  }
  function paint() {
    const words=normalize(query.value).split(' ').filter(Boolean);
    function matches(i) {
      if (!eligible.has(i)) return false;
      if (!words.length) return true;
      const d=eligible.get(i);
      const text=normalize([d.title,d.project,d.path,...d.tags,...d.findings.map(f=>f.claim)].join(' '));
      return words.every(w=>text.includes(w));
    }
    regions=[...checks].filter(([,input])=>input.checked).map(([p])=>p);
    visible=new Set(regions.flatMap(p=>p.ids.filter(matches)));
    regions=regions.filter(p=>p.ids.some(i=>visible.has(i)));
    if (!visible.has(focus)) focus=undefined;
    lines=edges.filter(e=>visible.has(e.from)&&visible.has(e.to)&&(!edgeType.value || edgeType.value===e.relation));
    const total=lines.length;
    $('similar').disabled=!!edgeType.value;
    if ($('similar').checked && !edgeType.value) {
      const pair=(a,b)=>Math.min(a,b)+':'+Math.max(a,b);
      const linked=new Set(lines.map(e=>pair(e.from,e.to)));
      for (const i of visible) {
        if (!related.has(i)) related.set(i,model.related(i).slice(0,2));
        for (const {j} of related.get(i)) if (visible.has(j)&&!linked.has(pair(i,j))) {
          linked.add(pair(i,j));
          lines.push({from:i,to:j,relation:'suggested'});
        }
      }
    }
    $('empty').hidden=!!regions.length;
    $('empty').textContent=words.length?'No matching reports in the selected projects.':'Check a project to show its reports.';
    $('fit').disabled=!regions.length;
    $('graph-stats').textContent=[count(regions.length,'project'),count(visible.size,'report'),count(total,'link'),
      ...(eligible.size<docs.length?['filtered']:[])].join(' · ');
    for (const id of ['regions','edges','dots']) $(id).replaceChildren();
    outlines.clear();
    select.replaceChildren(new Option('Locate a report…',''));
    for (const p of regions) {
      outlines.set(p,tint(shape($('regions'),'circle',{class:'region',cx:p.x,cy:p.y,r:p.r}),p));
      if (p.groups.length>1) for (const g of p.groups) {
        if (g.ids.length>1 && g.ids.some(i=>visible.has(i)))
          tint(shape($('regions'),'circle',{class:'folder',cx:g.x,cy:g.y,r:g.r}),p);
      }
    }
    lines.forEach((e,k)=>{
      const a=points[e.from],b=points[e.to];
      shape($('edges'),'line',{'data-index':k,'data-relation':e.relation,x1:a.x,y1:a.y,x2:b.x,y2:b.y,
        class:e.relation==='suggested'?'suggestion':a.project!==b.project?'cross':''});
    });
    for (const i of visible) {
      const doc=docs[i],point=points[i];
      const dot=tint(shape($('dots'),'circle',{'data-i':i,cx:point.x,cy:point.y,
        role:'button',tabindex:-1,'aria-label':doc.title}),point.project);
      shape(dot,'title',{}).textContent=doc.project+' · '+doc.title;
      dot.onfocus=()=>{
        $('dots').querySelector('[tabindex="0"]')?.setAttribute('tabindex',-1);
        dot.setAttribute('tabindex',0);
        const {x,y}=point;
        if (Math.abs(x-cx)*scale>svg.clientWidth/2-16 || Math.abs(y-cy)*scale>svg.clientHeight/2-16) {
          cx=x; cy=y; view();
        }
      };
      dot.onkeydown=e=>{
        if (e.key==='Enter'||e.key===' ') { e.preventDefault(); choose(i); return; }
        const first=$('dots').firstElementChild,last=$('dots').lastElementChild;
        const next={ArrowDown:dot.nextElementSibling||first,ArrowRight:dot.nextElementSibling||first,
          ArrowUp:dot.previousElementSibling||last,ArrowLeft:dot.previousElementSibling||last,
          Home:first,End:last}[e.key];
        if (next) { e.preventDefault(); next.focus({preventScroll:true}); }
      };
      select.add(new Option(doc.project+' / '+doc.title,i));
    }
    chronology();
    choose(focus);
  }
  function options(project) {
    checks.clear();
    $('choices').replaceChildren();
    for (const p of projects) {
      const n=p.ids.filter(i=>eligible.has(i)).length;
      if (!n) continue;
      const row=tint(el('div','','project-row'),p), label=el('label'), input=el('input');
      row.onmouseenter=()=>outlines.get(p)?.classList.add('highlight');
      row.onmouseleave=()=>outlines.get(p)?.classList.remove('highlight');
      row.addEventListener('focusin',row.onmouseenter);
      row.addEventListener('focusout',row.onmouseleave);
      input.type='checkbox';
      input.value=p.name;
      input.checked=!project || project===p.name;
      input.onchange=paint;
      checks.set(p,input);
      label.append(input,el('span',p.name),el('small',String(n)));
      const locate=button('⌖',()=>{
        if (!input.checked) { input.checked=true; paint(); }
        fit(mapBounds([p]));
      },'subtle');
      locate.title='Zoom to '+p.name;
      locate.setAttribute('aria-label',locate.title);
      row.append(label,locate);
      $('choices').append(row);
    }
  }
  for (const id of ['all','none']) $(id).onclick=()=>{
    for (const input of checks.values()) input.checked=id==='all';
    paint();
  };
  select.onchange=()=>choose(select.value===''?undefined:+select.value,true);
  $('similar').onchange=paint;
  query.oninput=paint;
  edgeType.onchange=paint;
  $('fit').onclick=()=>fit(mapBounds(regions));
  $('reset-map').onclick=()=>fit(allBounds);
  $('plus').onclick=()=>zoom(1.5);
  $('minus').onclick=()=>zoom(1/1.5);
  const local=e=>{
    const b=svg.getBoundingClientRect();
    return {x:e.clientX-b.left-b.width/2,y:e.clientY-b.top-b.height/2};
  };
  svg.addEventListener('wheel',e=>{
    e.preventDefault();
    const p=local(e), delta=e.deltaY*(e.deltaMode?16:1);
    zoom(Math.exp(Math.max(-.55,Math.min(.55,-delta*.0025))),p.x,p.y);
  },{passive:false});
  const pointers=new Map();
  let tap;
  function gesture() {
    const [a,b=a]=pointers.values();
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
  }
  svg.onpointerdown=e=>{
    if (e.button!==0) return;
    const p=local(e);
    pointers.set(e.pointerId,p);
    tap=pointers.size===1?{...p,id:e.target.dataset.i}:null;
    svg.setPointerCapture(e.pointerId);
  };
  svg.onpointermove=e=>{
    if (!pointers.has(e.pointerId)) return;
    const before=gesture(),p=local(e);
    if (tap && Math.hypot(tap.x-p.x,tap.y-p.y)<4) return;
    tap=null;
    pointers.set(e.pointerId,p);
    const after=gesture();
    cx+=(before.x-after.x)/scale;
    cy+=(before.y-after.y)/scale;
    zoom(before.d && after.d?after.d/before.d:1,after.x,after.y);
  };
  svg.onpointerup=svg.onlostpointercapture=svg.onpointercancel=e=>{
    if (!pointers.delete(e.pointerId)) return;
    if (tap && e.type==='pointerup') choose(tap.id===undefined?undefined:+tap.id);
    tap=null;
  };
  let lastFit;
  function resize() {
    if (!$('map').open) return;
    const next=Math.min(6,fitScale(allBounds));
    if (lastFit && next!==lastFit) scale=Math.min(12,scale*next/lastFit);
    lastFit=next;
    view();
  }
  new ResizeObserver(resize).observe(svg);
  return (rows,project,initial)=>{
    eligible=new Map(rows.map(r=>[r.i,r]));
    const scope=JSON.stringify([project,[...eligible.keys()]]);
    if (key!==scope) {
      key=scope;
      query.value=edgeType.value='';
      options(project);
      focus=undefined;
      lastFit=Math.min(6,fitScale(allBounds));
      paint();
      fit(mapBounds(regions));
    } else { paint(); resize(); }
    if (initial!==undefined) {
      if (!visible.has(initial)) {query.value='';paint();}
      const input=checks.get(points[initial].project);
      if (!input.checked) { input.checked=true; paint(); }
      choose(initial,true);
    }
  };
}
