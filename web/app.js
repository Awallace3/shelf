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
function highlight(item,terms) {
  if (!terms.size) return;
  const walker=document.createTreeWalker(item,NodeFilter.SHOW_TEXT);
  const nodes=[];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text=node.data, parts=[];
    let last=0;
    for (const {0:word,index} of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
      if (!terms.has(normalize(word))) continue;
      parts.push(text.slice(last,index),el('mark',word));
      last=index+word.length;
    }
    if (parts.length) node.replaceWith(...parts,text.slice(last));
  }
}

function savedSet(name) {
  const key=`shelf:${location.pathname}:${name}`;
  let items=new Set();
  const warn=()=>{ $('storage-note').textContent='Browser storage unavailable. Changes last only until you reload.'; };
  try {
    const stored=JSON.parse(localStorage.getItem(key)||'[]');
    items=new Set(stored.filter(x=>typeof x==='string'));
  } catch { warn(); }
  return {items,toggle(value) {
    if (!items.delete(value)) items.add(value);
    try { localStorage.setItem(key,JSON.stringify([...items])); } catch { warn(); }
  }};
}
function notices(item,doc) {
  if (doc.reviewAfter && doc.reviewAfter<=new Date().toISOString().slice(0,10))
    item.append(el('div','Review due '+doc.reviewAfter,'hint'));
  for (const path of doc.supersededBy||[]) {
    const note=el('div','Superseded by ','hint');
    note.append(link({path},path));
    item.append(note);
  }
  if (doc.outside?.length) {
    const details=el('details','','outside');
    details.append(el('summary',`Across libraries (${doc.outside.length})`));
    for (const edge of doc.outside) {
      const text=`${edge.incoming?'←':'→'} ${edge.relation} · ${edge.path}`;
      details.append(link(edge,text));
    }
    item.append(details);
  }
}

// A static snapshot can name the files to export, but can't read the live
// reports or their dependencies. Keep choices in this tab, not in bookmarks.
function exportPicker(docs) {
  const dialog=$('selection'), selected=new Set(), title=$('selection-title');
  const list=$('selection-list'), next=$('selection-next');
  let matches,review=false;
  function update() {
    $('export').textContent=selected.size?`Export (${selected.size})`:'Export';
    $('selection-count').textContent=`${selected.size} selected`;
    $('selection-clear').disabled=!selected.size;
    next.disabled=!selected.size || (review && !title.value.trim());
  }
  function show(revising) {
    review=revising;
    $('selection-heading').textContent=review?'Review selection':'Select reports';
    $('selection-help').textContent=review?
      'The ZIP will contain whole reports, even if you filtered by a single finding. Uncheck anything you want to leave out.':
      'Choose from all matching reports, including those below Show more. Close to change filters without losing your selection.';
    $('selection-review').hidden=!review;
    $('selection-back').textContent=review?'Back':'Change filters';
    next.textContent=review?'Download selection JSON':'Review selection';
    const all=$('selection-all');
    all.hidden=review;
    all.disabled=!matches.length;
    all.textContent=matches.length===1?'Select 1 match':`Select all ${matches.length} matches`;
    const rows=review?docs.filter(d=>selected.has(d.path)):matches;
    list.replaceChildren(...rows.map(doc=>{
      const label=el('label'),check=el('input'),text=el('span',doc.title);
      check.type='checkbox';
      check.checked=selected.has(doc.path);
      check.onchange=()=>{
        if (check.checked) selected.add(doc.path);
        else selected.delete(doc.path);
        update();
      };
      text.append(el('small',doc.path));
      label.append(check,text);
      return label;
    }));
    list.scrollTop=0;
    update();
  }
  $('selection-close').onclick=()=>dialog.close();
  $('selection-back').onclick=()=>review?show(false):dialog.close();
  $('selection-all').onclick=()=>{
    for (const row of matches) selected.add(row.path);
    show(false);
  };
  $('selection-clear').onclick=()=>{selected.clear();show(false);};
  title.oninput=update;
  next.onclick=()=>{
    if (!review) { show(true); title.focus(); title.select(); return; }
    const reports=docs.filter(d=>selected.has(d.path)).map(d=>d.path);
    const manifest={title:title.value.trim(),reports,assets:[]};
    const a=el('a');
    a.download='shelf-selection.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify(manifest,null,2)+'\n'],{type:'application/json'}));
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  };
  return rows=>{
    matches=rows;
    show(!rows.length && selected.size>0);
    dialog.showModal();
  };
}

async function start() {
  const bytes=Uint8Array.from(atob(JSON.parse($('catalog').textContent)),c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const catalog=await new Response(stream).json();
  const {docs,title}=catalog, model=library(catalog);
  if (title!=='SHELF') $('name').textContent=title;
  document.title=title;
  const nav=$('libraries');
  if (catalog.parent || catalog.children?.length) {
    nav.hidden=false;
    if (catalog.parent) nav.append(link(catalog.parent,'↑ '+catalog.parent.title));
    if (catalog.children?.length) nav.append(el('span','Child libraries'));
    for (const child of catalog.children||[]) {
      const a=link(child,child.title);
      a.append(el('small',String(child.reports)));
      a.title=child.path;
      nav.append(a);
    }
  }
  function theme(light) {
    document.documentElement.dataset.theme=light?'light':'dark';
    $('theme').textContent=light?'Dark':'Light';
  }
  theme(document.documentElement.dataset.theme==='light');
  $('theme').onclick=()=>{
    theme($('theme').textContent==='Light');
    try { localStorage.setItem('docs-theme',document.documentElement.dataset.theme); } catch {}
  };
  const fields=['q','outcome','tag','pr','period','sort','status','relation'];
  const bookmarks=savedSet('bookmarks'), saved=savedSet('searches');
  const params=new URLSearchParams(location.hash.slice(1));
  for (const [key,label] of Object.entries(coverageLabels)) $('status').add(new Option(label,key));
  const audit=$('coverage');
  audit.ontoggle=()=>{
    if (!audit.open) return;
    const {total,projects}=coverage(catalog);
    const columns={reports:'Reports',...coverageLabels};
    if (!total.backfilled) delete columns.backfilled;
    $('audit-note').textContent=`Whole library · ${total.withFindings} reports with findings · ${total.informational} informational · ${total.native} with native metadata. Select a count to replace the current filters.`;
    const head=el('tr');
    for (const title of ['Project',...Object.values(columns)]) head.append(el('th',title));
    audit.querySelector('thead').replaceChildren(head);
    const body=audit.querySelector('tbody');
    body.replaceChildren();
    for (const group of [total,...projects]) {
      const row=el('tr'), title=group.project||'All projects';
      row.append(el('th',title));
      for (const [key,label] of Object.entries(columns)) {
        const n=group[key], cell=el('td');
        if (!n) cell.textContent='0';
        else {
          const drill=button(String(n),()=>{
            reset();
            $('status').value=key==='reports'?'':key;
            audit.open=false;
            choose(group.project||'');
            audit.querySelector('summary').focus({preventScroll:true});
          },'subtle');
          drill.setAttribute('aria-label',`${title}: ${label} (${n})`);
          cell.append(drill);
        }
        row.append(cell);
      }
      body.append(row);
    }
  };
  let project=params.get('project')||'';
  let starred=params.get('stars')==='1', terms=new Set();
  const relations=new Set(catalog.edges.map(e=>e.relation));
  for (const doc of docs) for (const edge of doc.outside||[]) relations.add(edge.relation);
  for (const name of [...relations].sort())
    $('relation').add(new Option(name,name));
  function savedSearches() {
    $('saved').replaceChildren();
    if (!saved.items.size) return;
    $('saved').append(el('div','Saved searches','eyebrow'));
    for (const value of saved.items) {
      const filters=new URLSearchParams(value);
      const label=[...filters].map(([k,v])=>k==='q'?v:k==='stars'?'★':`${k}: ${v}`).join(' · ');
      const row=el('div','','saved-row');
      const remove=button('×',()=>{saved.toggle(value);refresh();});
      remove.setAttribute('aria-label','Remove '+label);
      row.append(button(label,()=>{
        fields.forEach(f=>$(f).value=filters.get(f)||'');
        starred=filters.get('stars')==='1';
        choose(filters.get('project')||'');
      }),remove);
      $('saved').append(row);
    }
  }
  const allTags=[...new Set(docs.flatMap(d=>d.tags))].sort();
  const tags=allTags.filter(t=>!t.startsWith('pr:'));
  const prs=allTags.filter(t=>t.startsWith('pr:'));
  const requested=prTag(params.get('pr')||'');
  if (requested && !prs.includes(requested)) prs.push(requested);
  if (requested) params.set('pr',requested);
  for (const tag of prs) $('pr').add(new Option(tag.slice(3),tag));
  $('pr').hidden=!prs.length && !params.has('pr');
  for (const tag of tags) $('tag').add(new Option(tag,tag));
  for (const m of [...new Set(docs.map(d=>d.created.slice(0,7)))].sort().reverse()) {
    const label=new Date(m+'-01T12:00:00').toLocaleDateString('en',{month:'long',year:'numeric'});
    $('period').add(new Option(label,m));
  }
  const main=document.querySelector('main');
  function drawer(open) {
    document.body.classList.toggle('open',open);
    $('menu').setAttribute('aria-expanded',open);
    main.inert=open;
    if(open) $('dismiss').focus();
    else if ($('drawer').contains(document.activeElement)) $('menu').focus();
  }
  $('menu').onclick=()=>drawer(true);
  $('dismiss').onclick=$('veil').onclick=()=>drawer(false);
  matchMedia('(max-width:900px)').onchange=()=>drawer(false);
  function choose(name) {
    project=name;
    drawer(false);
    refresh();
    scrollTo(0,0);
  }
  function projects(rows) {
    const counts=new Map();
    for (const r of rows) counts.set(r.project,(counts.get(r.project)||0)+1);
    if (project && !counts.has(project)) counts.set(project,0);
    function item(name,n) {
      const b=button(name||'All projects',()=>choose(name));
      b.setAttribute('aria-pressed',name===project);
      b.append(el('small',String(n)));
      return b;
    }
    const sorted=[...counts].sort(([a,x],[b,y])=>y-x || a.localeCompare(b));
    $('projects').replaceChildren(item('',rows.length),el('div','Projects','eyebrow'),
      ...sorted.map(([name,n])=>item(name,n)));
  }
  if (tags.length) $('examples').append('Try',...tags.slice(0,3).map(t=>button(t,()=>{
    reset(); $('q').value=t; refresh();
  },'subtle')));
  let matches=[], graphRows=[], limit=24, openMap;
  function graph(focus) {
    $('map').showModal();
    openMap ||= createMap(catalog,model);
    openMap(graphRows,project,focus);
  }
  function card(r) {
    const item=el('article'), meta=el('div','','row meta');
    meta.append(button(r.project,()=>choose(r.project),'subtle'));
    for (const t of r.tags) {
      if (!t.startsWith('pr:')) {
        meta.append(button('#'+t,()=>{ $('tag').value=t; refresh(); scrollTo(0,0); },'subtle'));
        continue;
      }
      const ref=t.slice(3);
      const chip=button('PR '+ref,()=>{ $('pr').value=t; refresh(); scrollTo(0,0); },'subtle');
      chip.title='Show reports for '+ref;
      const url=el('a','↗');
      url.href='https://github.com/'+ref.replace('#','/pull/');
      url.title='Open '+ref+' on GitHub';
      url.setAttribute('aria-label',url.title);
      meta.append(chip,url);
    }
    if (r.suggested) meta.append(el('span','Suggested match'));
    meta.append(el('time',r.created));
    item.append(meta,link(r,r.title,'','heading'));
    notices(item,docs[r.i]);
    for (const f of r.findings.slice(0,3)) item.append(finding(r,f));
    if (r.findings.length>3) {
      const extra=el('details');
      extra.append(el('summary',`${r.findings.length-3} more findings`));
      for (const f of r.findings.slice(3)) extra.append(finding(r,f));
      item.append(extra);
    }
    if (r.passage?.snippet) {
      const p=el('p','','snippet');
      if (r.passage.label) p.append(link(r,r.passage.label,r.passage.id),' · ');
      p.append(r.passage.snippet);
      item.append(p);
    }
    const bottom=el('div','','row below');
    const star=button(bookmarks.items.has(r.path)?'★':'☆',()=>{
      bookmarks.toggle(r.path);
      refresh();
    },'subtle star');
    star.setAttribute('aria-label','Bookmark '+r.title);
    star.setAttribute('aria-pressed',bookmarks.items.has(r.path));
    bottom.append(el('span',r.path,'path'),button('Connections ↗',()=>graph(r.i),'subtle'),star);
    item.append(bottom);
    for (const field of item.querySelectorAll('.heading,.finding a,.snippet')) highlight(field,terms);
    return item;
  }
  function list() {
    $('results').replaceChildren(...matches.slice(0,limit).map(card));
    $('more').hidden=limit>=matches.length;
  }
  function refresh() {
    if (!$('q').value && $('sort').value==='newest') $('sort').value='';
    const filter=Object.fromEntries(fields.filter(f=>$(f).value).map(f=>[f,$(f).value]));
    if (project) filter.project=project;
    if (starred) filter.stars='1';
    terms=new Set(normalize(prQuery(filter.q||'').text).split(' ').filter(Boolean));
    const hash=new URLSearchParams(filter).toString();
    $('stars').setAttribute('aria-pressed',starred);
    $('save').hidden=!hash;
    $('save').textContent=saved.items.has(hash)?'Unsave search':'Save search';
    $('save').onclick=()=>{saved.toggle(hash); refresh();};
    savedSearches();
    if (location.hash.slice(1)!==hash) history.replaceState(null,'',location.href.split('#')[0]+(hash?'#'+hash:''));
    const day=new Date(), today=day.toLocaleDateString('sv-SE');
    day.setDate(day.getDate()-6);
    const earliest=day.toLocaleDateString('sv-SE');
    const rows=model.query({...filter,project:''}).filter(r=>
      (!starred || bookmarks.items.has(r.path)) && (!filter.period || (filter.period==='week'
        ? r.created>=earliest && r.created<=today : r.created.startsWith(filter.period))));
    projects(rows);
    graphRows=rows;
    matches=rows.filter(r=>!project || project===r.project);
    $('week').setAttribute('aria-pressed',filter.period==='week');
    $('sort').options[0].textContent=filter.q?'Best match':'Newest first';
    $('sort').options[1].hidden=!filter.q;
    if (filter.sort) matches.sort((a,b)=>(filter.sort==='oldest'?1:-1)*a.created.localeCompare(b.created));
    const n=matches.length, k=matches.reduce((s,r)=>s+r.findings.length,0);
    const summary=n ? `${n} report${n===1?'':'s'} · ${k} recorded finding${k===1?'':'s'}` :
      docs.length?'No matches. Try another term or clear the filters.':'No reports yet. Add HTML and run shelf build.';
    $('count').textContent=project ? project+' / '+summary : summary;
    $('graph').disabled=!n;
    $('clear').hidden=!hash;
    limit=24;
    list();
  }
  $('more').onclick=()=>{limit+=24; list();};
  const pick=exportPicker(docs);
  $('export').onclick=()=>{clearTimeout(timer);refresh();pick(matches);};
  $('graph').onclick=()=>graph();
  $('close').onclick=()=>$('map').close();
  $('stars').onclick=()=>{starred=!starred;refresh();};
  function reset() { fields.forEach(f=>$(f).value=''); project=''; starred=false; }
  $('clear').onclick=()=>{reset(); refresh();};
  $('week').onclick=()=>{$('period').value=$('period').value==='week'?'':'week'; refresh();};
  let timer;
  for (const id of fields) {
    $(id).value=params.get(id)||'';
    $(id).oninput=()=>{clearTimeout(timer); timer=setTimeout(refresh,id==='q'?100:0);};
  }
  document.onkeydown=e=>{
    if ($('map').open || $('selection').open) return;
    if ((e.target===$('q') || e.target.matches('.heading')) && ['ArrowDown','ArrowUp'].includes(e.key)) {
      e.preventDefault();
      if (e.target===$('q')) {clearTimeout(timer);refresh();}
      const links=[...$('results').querySelectorAll('.heading')];
      const next=links.indexOf(e.target)+(e.key==='ArrowDown'?1:-1);
      if (next<0) $('q').focus();
      else {
        if (next===links.length && !$('more').hidden) $('more').click();
        $('results').querySelectorAll('.heading')[next]?.focus();
      }
    }
    if (e.key==='Escape' && main.inert) drawer(false);
    if (e.key==='/' && e.target!==$('q') && !e.metaKey && !e.ctrlKey) {
      e.preventDefault(); drawer(false); $('q').focus();
    }
  };
  refresh();
}

start().catch(e=>{console.error(e);$('count').textContent='Cannot open the index. Rebuild with shelf build and use a modern browser.';});
