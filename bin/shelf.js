#!/usr/bin/env node
'use strict';
const path = require('node:path');
const {parseArgs} = require('node:util');
const {build,load} = require('../lib/catalog');
const {library} = require('../lib/search');
const skills = require('../lib/skills');

const help = `SHELF · Searchable HTML, Embedded & Local-First
Usage: shelf <command> [arguments] [--dir DIR]

  init [DIR] [--title TITLE]             Create a library configuration
  serve [DIR] [--port N]                Preview indexed HTML on loopback
  watch [DIR]                           Rebuild whenever reports change
  doctor [DIR] [--json]                 Check links, IDs, metadata and freshness
  export DEST [--dir DIR]               Copy a portable library outside DIR
  new <file.html> [--title TITLE] [--clean]  Create a starter with or without examples
  build [DIR]                           Write shelf.html next to your reports
  check [DIR]                           Validate metadata, graph and freshness
  search [terms] [--outcome positive|negative|inconclusive|na]
                 [--status due|superseded|current] [--relation TYPE]
                 [--tag TAG] [--pr any|OWNER/REPO#N] [--project NAME] [--limit N] [--json]
  read <file.html> [--section ID] [--json]
  links <file.html> [--json]           Show incoming and outgoing links
  meta <file.html> [--suggest] [--set JSON | --add-pr URL]  Inspect or patch live report metadata
  review [--json]                       List reports due for review
  skills install [--dir PATH]           Copy missing skills to ~/.agents/skills or PATH

Search, read, links, review and candidate matches use the last build.
Meta returns compact JSON. --set replaces only named fields (whole arrays); rebuild after edits.`;

async function run() {
  const {positionals:[command,...args],values} = parseArgs({
    allowPositionals:true,options:{
      ...Object.fromEntries(['dir','title','outcome','tag','pr','project','limit','section','set','status','relation','port'].map(key=>[key,{type:'string'}])),
      'add-pr':{type:'string',multiple:true},
      clean:{type:'boolean'},json:{type:'boolean'},suggest:{type:'boolean'},help:{type:'boolean',short:'h'}
    }
  });
  if (values.help || command==='help') return console.log(help);
  if (!values.json && [undefined,'new','build','check','search','read','links','review'].includes(command))
    await skills.offer();
  if (!command) return console.log(help);
  const building = ['build','check'].includes(command);
  const workspace=['init','serve','watch','doctor','export'].includes(command);
  const root = path.resolve(values.dir || ((building || (workspace && command!=='export')) && args[0]) || '.');
  if (values.pr!==undefined && command!=='search') throw Error('Use --pr with search');
  if (command==='meta') return console.log(JSON.stringify(require('../lib/meta')(root,args[0],values)));
  if (values.set!==undefined || values.suggest || values['add-pr']) throw Error('Use --set, --add-pr or --suggest with meta');
  if (workspace) {
    const {init,watch,serve,doctor,exportLibrary}=require('../lib/workspace');
    if (command==='init') {
      init(root,values.title);
      return console.log(`Created ${path.join(root,'shelf.config.json')}. Run shelf build after adding reports.`);
    }
    if (command==='watch') return watch(root,c=>console.log(`Built ${c.docs.length} reports`),e=>console.error(e.message));
    if (command==='serve') {
      const server=serve(root,Number(values.port??8080));
      server.on('error',e=>{console.error(e.message);process.exitCode=1;});
      return server.on('listening',()=>console.log(`http://127.0.0.1:${server.address().port}/`));
    }
    if (command==='export') {
      if (args.length!==1) throw Error('Use shelf export DEST [--dir DIR]');
      const dest=path.resolve(args[0]);
      return console.log(`Exported ${exportLibrary(root,dest)} reports to ${dest}`);
    }
    const issues=doctor(root);
    if (issues.some(i=>i.severity==='error')) process.exitCode=1;
    return console.log(values.json?JSON.stringify(issues):issues.map(i=>`${i.severity}: ${i.file}: ${i.message}`).join('\n')||'No issues');
  }
  if (command==='skills') {
    if (args.length!==1 || args[0]!=='install') throw Error('Use shelf skills install [--dir PATH]');
    const result=skills.install(values.dir?root:undefined);
    return console.log(values.json?JSON.stringify(result):skills.summary(result));
  }
  if (command==='new') {
    require('../lib/new')(root,args[0],values.title,values);
    return console.log(`Created ${args[0]}. ${values.clean?'Add results':'Replace the examples'} and fill in shelf-metadata.`);
  }
  if (building) {
    const {docs,edges} = build(root,command==='check');
    return console.log(`${docs.length} reports · ${docs.flatMap(d=>d.findings).length} findings · ${edges.length} connections · ${path.join(root,'shelf.html')}`);
  }
  if (!['search','read','links','review'].includes(command)) throw Error(help);
  const catalog = load(root), {docs,edges} = catalog;
  const output = (data,text)=>console.log(values.json ? JSON.stringify(data,null,2) : text);
  const today=new Date().toISOString().slice(0,10);
  if (command==='review') {
    const due=docs.filter(d=>d.reviewAfter && d.reviewAfter<=today)
      .map(({path,title,reviewAfter,supersededBy})=>({path,title,reviewAfter,supersededBy}))
      .sort((a,b)=>a.reviewAfter.localeCompare(b.reviewAfter));
    return output(due,due.map(d=>`${d.reviewAfter} · ${d.path} · ${d.title}`).join('\n')||'No scheduled reviews due');
  }
  if (command==='search') {
    const limit = Number(values.limit || 10);
    if (!Number.isSafeInteger(limit) || limit<1) throw Error('Use a positive integer limit');
    const rows = library(catalog).query({...values,q:args.join(' ')});
    const results = rows.slice(0,limit).map(({i,...r})=>r);
    return output({total:rows.length,results},results.map(r=>[
      `${r.title} · ${r.path}${r.suggested?' (suggested)':''}`,
      ...r.tags.filter(t=>t.startsWith('pr:')).map(t=>`  ${t} · https://github.com/${t.slice(3).replace('#','/pull/')}`),
      ...(r.supersededBy?[`  Superseded by ${r.supersededBy.join(', ')}`]:[]),
      ...(r.reviewAfter && r.reviewAfter<=today?[`  Review due ${r.reviewAfter}`]:[]),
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

run().catch(e=>{console.error(`shelf: ${e.message}`); process.exitCode = 1;});
