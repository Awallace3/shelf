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
function notices(item,doc) {
  if (doc.reviewAfter && doc.reviewAfter<=new Date().toISOString().slice(0,10))
    item.append(el('div','Review due '+doc.reviewAfter,'hint'));
  for (const path of doc.supersededBy||[]) {
    const note=el('div','Superseded by ','hint');
    note.append(link({path},path));
    item.append(note);
  }
}

async function start() {
  const bytes=Uint8Array.from(atob(JSON.parse($('catalog').textContent)),c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const catalog=await new Response(stream).json();
  const {docs,title}=catalog, model=library(catalog);
  if (title!=='SHELF') $('name').textContent=title;
  document.title=title;
  function theme(light) {
    document.documentElement.dataset.theme=light?'light':'dark';
    $('theme').textContent=light?'Dark':'Light';
  }
  theme(document.documentElement.dataset.theme==='light');
  $('theme').onclick=()=>{
    theme($('theme').textContent==='Light');
    try { localStorage.setItem('docs-theme',document.documentElement.dataset.theme); } catch {}
  };
  const fields=['q','outcome','tag','pr','period','sort'];
  const params=new URLSearchParams(location.hash.slice(1));
  let project=params.get('project')||'';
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
    notices(item,r);
    for (const f of r.findings.slice(0,3)) item.append(finding(r,f));
    if (r.findings.length>3) {
      const extra=el('details');
      extra.append(el('summary',`${r.findings.length-3} more findings`));
      for (const f of r.findings.slice(3)) extra.append(finding(r,f));
      item.append(extra);
    }
    if (r.passage?.snippet && !r.findings.length) {
      const p=el('p','','snippet');
      if (r.passage.label) p.append(link(r,r.passage.label,r.passage.id),' · ');
      p.append(r.passage.snippet);
      item.append(p);
    }
    const bottom=el('div','','row below');
    bottom.append(el('span',r.path,'path'),button('Connections ↗',()=>graph(r.i),'subtle'));
    item.append(bottom);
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
    const hash=new URLSearchParams(filter).toString();
    if (location.hash.slice(1)!==hash) history.replaceState(null,'',location.href.split('#')[0]+(hash?'#'+hash:''));
    const day=new Date(), today=day.toLocaleDateString('sv-SE');
    day.setDate(day.getDate()-6);
    const earliest=day.toLocaleDateString('sv-SE');
    const rows=model.query({...filter,project:''}).filter(r=>!filter.period || (filter.period==='week'
      ? r.created>=earliest && r.created<=today : r.created.startsWith(filter.period)));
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
  $('graph').onclick=()=>graph();
  $('close').onclick=()=>$('map').close();
  function reset() { fields.forEach(f=>$(f).value=''); project=''; }
  $('clear').onclick=()=>{reset(); refresh();};
  $('week').onclick=()=>{$('period').value=$('period').value==='week'?'':'week'; refresh();};
  let timer;
  for (const id of fields) {
    $(id).value=params.get(id)||'';
    $(id).oninput=()=>{clearTimeout(timer); timer=setTimeout(refresh,id==='q'?100:0);};
  }
  document.onkeydown=e=>{
    if ($('map').open) return;
    if (e.key==='Escape' && main.inert) drawer(false);
    if (e.key==='/' && e.target!==$('q') && !e.metaKey && !e.ctrlKey) {
      e.preventDefault(); drawer(false); $('q').focus();
    }
  };
  refresh();
}

start().catch(e=>{console.error(e);$('count').textContent='Cannot open the index. Rebuild with shelf build and use a modern browser.';});
