'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {build,load} = require('../lib/catalog');
const {library} = require('../lib/search');
const create = require('../lib/new');

function tmp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'shelf-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return root;
}
function demo(t) {
  const root=tmp(t);
  fs.cpSync(path.join(__dirname,'../examples'),root,{recursive:true,filter:p=>path.basename(p)!=='shelf.html'});
  build(root);
  return root;
}
function cli(root,...args) {
  return JSON.parse(execFileSync(process.execPath,[path.join(__dirname,'../bin/shelf.js'),...args,'--json'],{cwd:root}));
}
test('coverage is snapshot-only and distinguishes missing, unclassified and informational reports',t=>{
  const root=tmp(t);
  fs.writeFileSync(path.join(root,'a.html'),'<h1>Legacy</h1><a href="b.html">See B</a>');
  fs.writeFileSync(path.join(root,'b.html'),'<script id="shelf-metadata">{"project":"Study","tags":["lab"],"reviewAfter":"2001-01-01"}</script>');
  fs.writeFileSync(path.join(root,'c.html'),'<script id="shelf-metadata">{"project":"Study","findings":[]}</script><a href="lost.html">Missing</a>');
  build(root);
  fs.writeFileSync(path.join(root,'lost.html'),'<p>Not indexed yet</p>');
  const {total,reports}=cli(root,'coverage');
  assert.deepEqual(total,{reports:3,withFindings:0,informational:1,native:2,unknown:0,missing:1,
    unclassified:2,isolated:1,unresolved:1,due:1,backfilled:0});
  assert.equal(cli(root,'coverage','--project','Study').total.unclassified,1);
  const catalog=load(root),model=library(catalog);
  for (const {path:file,flags} of reports) {
    for (const status of flags) assert(model.query({status}).some(d=>d.path===file));
  }
  assert.deepEqual(cli(root,'search','--status','unresolved').results.map(d=>d.path),['c.html']);
  catalog.docs[0].backfilled=true;
  const {coverage}=require('../lib/search');
  assert.equal(coverage(catalog).total.missing,0);
  assert.equal(coverage(catalog).total.backfilled,1);
  assert.equal(coverage(catalog).total.native,2);
  delete catalog.docs[1].hasMetadata;
  assert.equal(coverage(catalog).total.unknown,1);
});
test('reviewed metadata requires the same live file and proposed edit',t=>{
  const root=demo(t), meta=require('../lib/meta'),file='cache.html',full=path.join(root,file);
  const before=fs.readFileSync(full,'utf8');
  const set=JSON.stringify({findings:[{section:'memory',claim:'Used 144 MB',outcome:'negative'}]});
  const preview=cli(root,'meta',file,'--set',set,'--dry-run');
  assert.equal(preview.changed,true);
  assert.equal(preview.evidence[0].citation,'cache.html#memory');
  assert.match(preview.evidence[0].excerpt,/144 MB/);
  assert.equal(preview.before.findings.length,2);
  const approve=preview.approval;
  assert.throws(()=>meta(root,file,{approve,set:'{"findings":[]}'}),/differs/);
  assert.equal(fs.readFileSync(full,'utf8'),before);
  fs.appendFileSync(full,'\n');
  assert.throws(()=>meta(root,file,{approve,set}),/differs/);
  assert.equal(fs.readFileSync(full,'utf8'),before+'\n');
  const retry=meta(root,file,{set,'dry-run':true});
  assert.deepEqual(cli(root,'meta',file,'--set',set,'--approve',retry.approval).metadata,retry.metadata);
  assert.deepEqual(meta(root,file,{}).metadata.findings,JSON.parse(set).findings);
});
test('a mixed trial contributes only matching evidence to each filtered query',t=>{
  const root=demo(t), model=library(load(root));
  const rows=model.query({outcome:'negative',tag:'memory'});
  assert.equal(rows.length,1);
  assert.equal(rows[0].path,'cache.html');
  assert.deepEqual(rows[0].findings.map(f=>f.section),['memory']);
  assert.deepEqual(model.query({outcome:'negative',q:'"72 ms"'}),[]);
  assert(!model.query({outcome:'negative',q:'latency'}).some(r=>r.path==='cache.html'));
  assert.equal(model.query({outcome:'positive',q:'"72 ms"'})[0].path,'cache.html');
  assert.equal(model.query({outcome:'inconclusive'})[0].path,'idle.html');
  assert.equal(model.query({project:'Retrieval'}).length,3);
  assert.throws(()=>model.query({outcome:'unsupported'}));
  assert.deepEqual(cli(root,'search','--outcome','negative','--tag','memory').results[0].findings,rows[0].findings);
  assert.match(cli(root,'read','cache.html','--section','memory').sections[0].text,/144 MB/);
  assert.equal(cli(root,'links','cache.html').length,3);
});
test('quoted phrases are mandatory even alongside other terms and filters',t=>{
  const model=library(load(demo(t)));
  assert.equal(model.query({q:'cache "nonexistent phrase"'}).length,0);
  assert.equal(model.query({q:'cache "peak memory"'}).length,3);
  assert.deepEqual(model.query({q:'"peak memory" "144 MB"',outcome:'negative'}).map(r=>r.path),['cache.html']);
  assert.equal(model.query({q:'latency "72 ms"',outcome:'negative'}).length,0);
});
test('agents can inspect the schema, cite evidence and distinguish suggestions from links',t=>{
  const root=demo(t);
  assert.equal(cli(root,'schema').properties.schemaVersion.const,1);
  assert.throws(()=>require('../lib/meta')(root,'cache.html',{set:'{"schemaVersion":2}'}),/schemaVersion/);
  const {results}=cli(root,'search','"144 MB"','--context','--outcome','negative');
  assert.equal(results[0].citation,'cache.html#memory');
  assert.match(results[0].text,/144 MB/);
  assert.equal(results[0].outcome,'negative');
  const links=cli(root,'links','cache.html').flatMap(e=>[e.from,e.to]);
  assert(cli(root,'links','cache.html','--suggest').every(r=>!links.includes(r.path)));
});
test('typed links supersede ordinary anchors; links also work without metadata',t=>{
  const root=demo(t), catalog=load(root);
  assert.equal(catalog.edges.length,7);
  assert.equal(catalog.edges.filter(e=>e.relation==='links').length,1);
  assert.equal(catalog.edges.filter(e=>e.relation==='builds-on').length,3);
  assert.ok(catalog.vectors.flat().every(Number.isFinite));
  assert.ok(library(catalog).query({q:'RAM'}).length);
  assert.doesNotThrow(()=>build(root,true));
  fs.appendFileSync(path.join(root,'baseline.html'),'<p>A change.</p>');
  assert.throws(()=>build(root,true),/stale/);
  fs.unlinkSync(path.join(root,'bounded.html'));
  assert.throws(()=>build(root),/unresolved/);
  assert.deepEqual(load(root),catalog);
});
test('skip private folders, symlinks and scripts; preserve ordinary non-English HTML',t=>{
  const root=tmp(t);
  build(root);
  assert.deepEqual(library(load(root)).query({q:'absent'}),[]);
  fs.writeFileSync(path.join(root,'index.html'),'<title>科学</title><script>throw Error("secret")</script><h1>📚</h1><p>Étude</p>');
  fs.writeFileSync(path.join(root,'.draft.html'),'secret');
  fs.symlinkSync('index.html',path.join(root,'alias.html'));
  fs.mkdirSync(path.join(root,'node_modules'));
  fs.writeFileSync(path.join(root,'node_modules/page.html'),'secret');
  const catalog=build(root);
  assert.equal(catalog.docs.length,1);
  assert.doesNotMatch(JSON.stringify(catalog),/secret/);
  assert.equal(library(catalog).query({q:'科学'})[0].title,'科学');
  assert.equal(library(catalog).query({q:'etude'}).length,1);
  assert.equal(library(catalog).query({outcome:'negative'}).length,0);
});
test('reject bad finding targets, refuse clobbers, and bundle offline dependencies',t=>{
  const root=tmp(t);
  const file=path.join(root,'bad.html');
  fs.writeFileSync(file,'<script id="shelf-metadata">{"findings":[{"section":"missing","outcome":"positive","claim":"x"}]}</script>');
  assert.throws(()=>build(root),/bad.html: Missing finding section/);
  assert.throws(()=>create(root,'bad.html'),/EEXIST/);
  assert.throws(()=>create(root,'../bad.html'));
  create(root,'runs/new.html','A <test>');
  const page=fs.readFileSync(path.join(root,'runs/new.html'),'utf8');
  assert.match(page,/A &lt;test&gt;/);
  assert.match(page,/data:font\/woff2/);
  assert.doesNotMatch(page,/<(?:link|script) [^>]*(?:src|href)="https:/);
  fs.writeFileSync(path.join(root,'shelf.html'),'do not replace');
  assert.throws(()=>build(root),/overwrite/);
});

test('N/A is explicit, searchable and distinct from missing metadata',t=>{
  const root=demo(t);
  fs.writeFileSync(path.join(root,'legacy.html'),'<title>Legacy</title>');
  build(root);
  assert.deepEqual(cli(root,'search','--outcome','na').results.map(r=>r.path),['baseline.html']);
  assert.equal(cli(root,'search','--outcome','na','--project','Scheduling').total,0);
  assert.equal(cli(root,'search').total,7);
});

test('compact live edits preserve report content, suggest paths and surface review and replacement',t=>{
  const root=demo(t), file='new/note.html', full=path.join(root,file);
  fs.mkdirSync(path.dirname(full));
  const original='<!doctype html><html><head><title>Cache latency</title></head><body><h2 id="memory">Memory</h2>α</body></html>';
  fs.writeFileSync(full,original);
  const before=cli(root,'meta',file,'--suggest');
  assert.deepEqual(before.sections,['memory']);
  assert.ok(before.candidates.some(c=>c.path==='../cache.html'));
  const related=[{path:'../cache.html',relation:'supersedes'}];
  const patch={related,findings:[],reviewAfter:'2000-01-01',tags:['</script>']};
  cli(root,'meta',file,'--set',JSON.stringify(patch));
  const after=cli(root,'meta',file,'--set','{"project":"Retrieval"}','--suggest');
  assert.deepEqual(after.metadata.related,related);
  assert.equal(after.metadata.tags[0],'</script>');
  assert.ok(!after.candidates.some(c=>c.path==='../cache.html'));
  assert.equal(fs.readFileSync(full,'utf8').replace(/<script[^>]+>[\s\S]*?<\/script>\n/,''),original);
  build(root);
  assert.deepEqual(cli(root,'review').map(d=>d.path),[file]);
  assert.deepEqual(cli(root,'search','--status','due').results.map(d=>d.path),[file]);
  assert.deepEqual(cli(root,'search','--status','superseded').results.map(d=>d.path),['cache.html']);
  assert.deepEqual(cli(root,'search','--relation','supersedes','--status','current').results.map(d=>d.path),[file]);
  assert.deepEqual(cli(root,'search').results.find(d=>d.path==='cache.html').supersededBy,[file]);
  cli(root,'meta',file,'--set','{"reviewAfter":""}');
  assert.throws(()=>build(root,true),/stale/);
  build(root);
  assert.deepEqual(cli(root,'review'),[]);
});

test('invalid patches never modify the file or follow symlinks',t=>{
  const root=demo(t), meta=require('../lib/meta'), file='cache.html';
  const original=fs.readFileSync(path.join(root,file));
  for (const patch of [{reviewAfter:'2026-02-29'},{unknown:1},{findings:[{section:'bad',claim:'x',outcome:'positive'}]},
    {related:[{path:'missing.html',relation:'tests'}]}]) {
    assert.throws(()=>meta(root,file,{set:JSON.stringify(patch)}));
  }
  fs.symlinkSync(file,path.join(root,'alias.html'));
  for (const f of ['alias.html','../cache.html','shelf.html']) assert.throws(()=>meta(root,f,{set:'{"tags":[]}'}));
  assert.deepEqual(fs.readFileSync(path.join(root,file)),original);
});

test('a watched rebuild matches a cold build after relationship removal and deletion',t=>{
  const root=demo(t), cache=new Map();
  const file=path.join(root,'replacement.html');
  fs.writeFileSync(file,'<script id="shelf-metadata">{"related":[{"path":"cache.html","relation":"supersedes"}]}</script>');
  const cold=build(root,false,cache);
  assert.deepEqual(cold.docs.find(d=>d.path==='cache.html').supersededBy,['replacement.html']);
  const previous=cache.get(path.join(root,'cache.html'));
  fs.unlinkSync(file);
  const next=build(root,false,cache);
  assert.equal(cache.get(path.join(root,'cache.html')),previous);
  assert(!cache.has(file));
  assert.deepEqual(next,build(root,true));
});

test('large libraries use sparse neighbors and preserve literal and outcome constraints',t=>{
  const root=tmp(t);
  for (let i=0;i<513;i++) fs.writeFileSync(path.join(root,`report-${i}.html`),
    `<title>Experiment ${i}</title><h2>Series${Math.floor(i/2)}</h2><p>${i===0?'unique run':'other'}</p>`);
  build(root);
  const catalog=load(root), model=library(catalog);
  assert.equal(catalog.vectors,null);
  assert.equal(catalog.docs[model.related(0)[0].j].path,'report-1.html');
  assert(model.query({q:'unique'}).some(r=>r.path==='report-1.html' && r.suggested));
  assert.equal(model.query({q:'"unique run"'}).length,1);
  assert.equal(model.query({q:'unique',outcome:'negative'}).length,0);
});
