#!/usr/bin/env node
'use strict';
const path = require('node:path');
const {parseArgs} = require('node:util');
const skills = require('../lib/skills');

const help = `SHELF · Searchable HTML, Embedded & Local-First
Usage: shelf <command> [arguments] [--dir DIR]

  --version                            Print the installed version
  demo [DEST]                          Preview Psi4 locally or copy to a new folder
  start DIR                            Guided first report in a new library
  init [DIR] [--title TITLE]             Create a library configuration
  serve [DIR] [--port N]                Preview indexed HTML on loopback
  serve [DIR] --select FILE.json [--expect DIGEST]  Preview only the selected ZIP contents
  watch [DIR]                           Rebuild whenever reports change
  doctor [DIR] [--json]                 Check links, IDs, metadata and freshness
  coverage [DIR] [--project NAME] [--json]  Audit metadata in the last snapshot
  export DEST [--dir DIR]               Copy a portable library outside DIR
  export --dry-run [--json]             Review files, embedded data and sharing warnings
  export --select FILE.json --dry-run [--json]  Review an explicit selection from the last index
  export DEST.zip --select FILE.json [--expect DIGEST]  Package selected reports and assets
  new <file.html> [--title TITLE] [--clean]  Create a starter with or without examples
      [--template experiment|benchmark|math|code-review]
  build [DIR]                           Write shelf.html here and in configured child libraries
  check [DIR]                           Validate metadata, graph and all nested indexes
  search [terms] [--outcome positive|negative|inconclusive|na]
                 [--status due|superseded|current|missing|unclassified|isolated|unresolved|backfilled]
                 [--relation TYPE] [--context]
                 [--tag TAG] [--pr any|OWNER/REPO#N] [--project NAME] [--limit N] [--json]
  read <file.html> [--section ID] [--json]
  links <file.html> [--suggest] [--json]  Show links or unlinked candidates
  schema                                Print the v1 metadata JSON Schema
  meta <file.html> [--suggest] [--set JSON | --add-pr URL]  Inspect or patch live report metadata
       [--dry-run | --approve HASH]     Preview an edit or apply the exact reviewed change
  review [--json]                       List reports due for review
  skills install [--dir PATH]           Copy missing skills to ~/.agents/skills or PATH
  skills status|update [--dir PATH]     Check or upgrade unmodified skills

Search, read, links, review and candidate matches use the last build.
Meta returns compact JSON. --set replaces only named fields (whole arrays); rebuild after edits.`;

async function run() {
  const {positionals:[command,...args],values} = parseArgs({
    allowPositionals:true,options:{
      ...Object.fromEntries(['dir','title','outcome','tag','pr','project','limit','section','set','status','relation','port'].map(key=>[key,{type:'string'}])),
      'add-pr':{type:'string',multiple:true},
      select:{type:'string'},expect:{type:'string'},
      version:{type:'boolean',short:'v'},
      'dry-run':{type:'boolean'},approve:{type:'string'},
      template:{type:'string'},
      context:{type:'boolean'},clean:{type:'boolean'},json:{type:'boolean'},suggest:{type:'boolean'},help:{type:'boolean',short:'h'}
    }
  });
  if (values.version) return console.log(require('../package.json').version);
  if (!command || values.help || command==='help') return console.log(help);
  if (values.select!==undefined && (!['export','serve'].includes(command) || !values.select)) throw Error('Use --select FILE.json with export or serve');
  if (values.expect!==undefined && (!values.select || values['dry-run'])) throw Error('Use --expect with a selection preview or ZIP');
  if (values['dry-run'] && !['export','meta'].includes(command)) throw Error('Use --dry-run with export or meta');
  if (values.approve!==undefined && command!=='meta') throw Error('Use --approve with meta');
  if (values.template!==undefined && command!=='new') throw Error('Use --template with new');
  if (command==='start') {
    if (args.length!==1 || values.dir) throw Error('Use shelf start NEW_DIRECTORY');
    return require('../lib/start')(path.resolve(args[0]));
  }
  const {build,load} = require('../lib/catalog');
  const {library,coverage,coverageLabels} = require('../lib/search');
  if (command==='schema') return console.log(JSON.stringify(require('../lib/metadata-v1.schema.json'),null,2));
  if (values.context && command!=='search') throw Error('Use --context with search');
  if (command==='demo') {
    if (args.length>1 || values.dir || (args.length && values.port)) throw Error('Use shelf demo [--port N] or shelf demo DEST');
    const {demoRoot,copyDemo,preview}=require('../lib/workspace');
    if (!args.length) return preview(demoRoot,Number(values.port??0));
    console.log(`Open ${copyDemo(path.resolve(args[0]))}`);
    return;
  }
  if (command==='coverage') {
    if (args.length>1 || (args.length && values.dir)) throw Error('Use shelf coverage [DIR] [--project NAME] [--json]');
    const audit=coverage(load(path.resolve(values.dir||args[0]||'.')),values.project);
    if (values.json) return console.log(JSON.stringify(audit,null,2));
    const {total,projects}=audit;
    console.log(`${total.reports} reports · ${total.withFindings} with findings · ${total.informational} informational · ${total.native} native metadata`);
    if (total.unknown) console.log('Metadata presence unknown in older snapshots. Rebuild to audit missing metadata.');
    const columns=['reports',...Object.keys(coverageLabels)];
    console.log(['Project',...columns].join('\t'));
    for (const row of [{project:'All',...total},...projects]) console.log([row.project,...columns.map(k=>row[k])].join('\t'));
    return;
  }
  const building = ['build','check'].includes(command);
  const workspace=['init','serve','watch','doctor','export'].includes(command);
  const root = path.resolve(values.dir || ((building || (workspace && command!=='export')) && args[0]) || '.');
  if (values.pr!==undefined && command!=='search') throw Error('Use --pr with search');
  if (command==='meta') return console.log(JSON.stringify(require('../lib/meta')(root,args[0],values)));
  if (values.set!==undefined || (values.suggest && command!=='links') || values['add-pr']) throw Error('Use --set or --add-pr with meta and --suggest with meta or links');
  if (workspace) {
    const {init,watch,preview,doctor,exportLibrary}=require('../lib/workspace');
    if (command==='init') {
      init(root,values.title);
      return console.log(`Created ${path.join(root,'shelf.config.json')}. Run shelf build after adding reports.`);
    }
    if (command==='watch') return watch(root,c=>console.log(`Built ${c.docs.length} reports`),e=>console.error(e.message));
    if (command==='serve') return preview(root,Number(values.port??8080),values);
    if (command==='export') {
      if (values.select) {
        if (args.length>1 || (!values['dry-run'] && !args.length)) throw Error('Use export --select FILE.json with --dry-run or DEST.zip');
        const {plan,write}=require('../lib/selected')(root,values.select);
        if (values['dry-run']) return console.log(values.json?JSON.stringify(plan,null,2):require('../lib/sharing').format(plan));
        write(path.resolve(args[0]),values.expect);
        return console.log(values.json?JSON.stringify(plan,null,2):`Exported ${plan.files.length} files to ${args[0]}`);
      }
      if (values['dry-run']) {
        if (args.length>1) throw Error('Use shelf export [DEST] --dry-run');
        const {inspect,format}=require('../lib/sharing');
        const plan=inspect(root);
        return console.log(values.json?JSON.stringify(plan,null,2):format(plan));
      }
      if (args.length!==1) throw Error('Use shelf export DEST [--dir DIR]');
      const dest=path.resolve(args[0]);
      return console.log(`Exported ${exportLibrary(root,dest)} reports to ${dest}`);
    }
    const issues=doctor(root);
    if (issues.some(i=>i.severity==='error')) process.exitCode=1;
    return console.log(values.json?JSON.stringify(issues):issues.map(i=>`${i.severity}: ${i.file}: ${i.message}`).join('\n')||'No issues');
  }
  if (command==='skills') {
    if (args.length===1 && ['status','update'].includes(args[0])) {
      const rows=skills.status(values.dir?root:undefined,args[0]==='update');
      const lines=rows.map(r=>`${r.name}: ${r.state}${r.backup?' (backup: '+r.backup+')':''}`);
      if (rows.some(r=>r.state==='missing')) lines.push('Run shelf skills install with the same --dir to add missing skills.');
      if (rows.some(r=>r.state==='outdated')) lines.push('Run shelf skills update with the same --dir to upgrade.');
      return console.log(values.json?JSON.stringify(rows):lines.join('\n'));
    }
    if (args.length!==1 || args[0]!=='install') throw Error('Use shelf skills install [--dir PATH]');
    const result=skills.install(values.dir?root:undefined);
    return console.log(values.json?JSON.stringify(result):skills.summary(result));
  }
  if (command==='new') {
    require('../lib/new')(root,args[0],values.title,values);
    return console.log(`Created ${args[0]}. ${values.clean?'Add results':'Replace the examples'} and fill in shelf-metadata.`);
  }
  if (building) {
    const {docs,edges,children} = build(root,command==='check');
    for (const child of children||[]) console.log(`${child.title} · ${child.reports} report${child.reports===1?'':'s'} · ${child.path}`);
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
    if (values.context) {
      const evidence=results.map(r=>{
        const f=r.findings.find(f=>f.section===r.passage?.id) || (!r.passage && r.findings[0]);
        const id=r.passage?.id || f?.section;
        return {citation:r.path.split('/').map(encodeURIComponent).join('/')+(id?'#'+encodeURIComponent(id):''),
          title:r.title,outcome:f?.outcome,text:r.passage?.snippet||f?.claim||r.passage?.label||r.title,
          suggested:r.suggested,supersededBy:r.supersededBy,reviewAfter:r.reviewAfter};
      });
      return output({total:rows.length,results:evidence},evidence.map(e=>
        `[${e.citation}] ${e.suggested?'Suggested · ':''}${e.outcome?e.outcome+': ':''}${e.text}`+
        (e.supersededBy?` (superseded by ${e.supersededBy.join(', ')})`:'')+
        (e.reviewAfter<=today?` (review due ${e.reviewAfter})`:'')).join('\n')||'No matches');
    }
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
    if (values.suggest) {
      const linked=new Set(edges.filter(e=>e.from===i||e.to===i).map(e=>e.from===i?e.to:e.from));
      const candidates=library(catalog).related(i).filter(({j})=>!linked.has(j))
        .map(({j,score})=>({path:docs[j].path,title:docs[j].title,score}));
      return output(candidates,candidates.map(r=>`Suggested: ${r.path} · ${r.title}`).join('\n')||'No suggestions');
    }
    const links = edges.filter(e=>e.from===i || e.to===i).map(e=>({
      from:docs[e.from].path,relation:e.relation,to:docs[e.to].path
    }));
    for (const {incoming,path,relation} of doc.outside||[])
      links.push({from:incoming?path:doc.path,relation,to:incoming?doc.path:path,outside:true});
    return output(links,links.map(e=>`${e.from} → ${e.relation} → ${e.to}`).join('\n')||'No links');
  }
  const sections = doc.sections.filter(s=>!values.section || s[0]===values.section)
    .map(([id,heading,text])=>({id,heading,text}));
  if (!sections.length && values.section) throw Error(`No section #${values.section}`);
  output({path:doc.path,title:doc.title,sections},[`# ${doc.title}`,...sections.map(s=>
    (s.heading?`## ${s.heading}\n`:'')+s.text)].join('\n\n'));
}

run().catch(e=>{
  const hint={
    MODULE_NOT_FOUND:'Missing package files or dependencies. Reinstall SHELF, or run npm ci in the source checkout.',
    ENOENT:'Check the path and its parent directory. Use --dir to select the library.',
    EEXIST:'Choose a new name. Existing files and directories are not overwritten.',
    EACCES:'Check permissions or choose a directory you own.'
  }[e.code];
  console.error(`shelf: ${e.message.split('\nRequire stack:')[0]}`+(hint?`\n${hint}`:''));
  process.exitCode=1;
});
