#!/usr/bin/env node
'use strict';
const path = require('node:path');
const {parseArgs} = require('node:util');
const {build,load} = require('../lib/catalog');
const {library} = require('../lib/search');

const help = `SHELF · Searchable HTML, Embedded & Local-First
Usage: shelf <command> [arguments] [--dir DIR]

  new <file.html> [--title TITLE]       Create an offline report starter
  build [DIR]                           Write shelf.html next to your reports
  check [DIR]                           Validate metadata, graph and freshness
  search [terms] [--outcome positive|negative|inconclusive]
                 [--tag TAG] [--project NAME] [--limit N] [--json]
  read <file.html> [--section ID] [--json]
  links <file.html> [--json]           Show incoming and outgoing links

Search, read and links use the last build, not live files.`;

function run() {
  const {positionals:[command,...args],values} = parseArgs({
    allowPositionals:true,options:{
      ...Object.fromEntries(['dir','title','outcome','tag','project','limit','section'].map(key=>[key,{type:'string'}])),
      json:{type:'boolean'},help:{type:'boolean',short:'h'}
    }
  });
  if (!command || values.help || command==='help') return console.log(help);
  const building = ['build','check'].includes(command);
  const root = path.resolve(values.dir || (building && args[0]) || '.');
  if (command==='new') {
    require('../lib/new')(root,args[0],values.title);
    return console.log(`Created ${args[0]}. Replace the examples and fill in shelf-metadata.`);
  }
  if (building) {
    const {docs,edges} = build(root,command==='check');
    return console.log(`${docs.length} reports · ${docs.flatMap(d=>d.findings).length} findings · ${edges.length} connections · ${path.join(root,'shelf.html')}`);
  }
  if (!['search','read','links'].includes(command)) throw Error(help);
  const catalog = load(root), {docs,edges} = catalog;
  const output = (data,text)=>console.log(values.json ? JSON.stringify(data,null,2) : text);
  if (command==='search') {
    const limit = Number(values.limit || 10);
    if (!Number.isSafeInteger(limit) || limit<1) throw Error('Use a positive integer limit');
    const rows = library(catalog).query({...values,q:args.join(' ')});
    const results = rows.slice(0,limit).map(({i,...r})=>r);
    return output({total:rows.length,results},results.map(r=>[
      `${r.title} · ${r.path}${r.suggested?' (suggested)':''}`,
      ...r.findings.map(f=>`  ${f.outcome} #${f.section}: ${f.claim}`),
      ...(r.passage?.snippet ? [`  ${r.passage.snippet}`] : [])
    ].join('\n')).join('\n\n')||'No matches');
  }
  const i = docs.findIndex(d=>d.path===args[0]), doc = docs[i];
  if (!doc) throw Error('Report not indexed. Use a path returned by shelf search.');
  if (command==='links') {
    const links = edges.filter(e=>e.from===i || e.to===i).map(e=>({
      from:docs[e.from].path,relation:e.relation,to:docs[e.to].path
    }));
    return output(links,links.map(e=>`${e.from} → ${e.relation} → ${e.to}`).join('\n')||'No links');
  }
  const sections = doc.sections.filter(s=>!values.section || s[0]===values.section)
    .map(([id,heading,text])=>({id,heading,text}));
  if (!sections.length && values.section) throw Error(`No section #${values.section}`);
  output({path:doc.path,title:doc.title,sections},[`# ${doc.title}`,...sections.map(s=>
    (s.heading?`## ${s.heading}\n`:'')+s.text)].join('\n\n'));
}

try { run(); } catch (e) { console.error(`shelf: ${e.message}`); process.exitCode = 1; }
