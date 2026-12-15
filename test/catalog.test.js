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
  fs.cpSync(path.join(__dirname,'../examples'),root,{recursive:true,filter:p=>!p.endsWith('/shelf.html')});
  build(root);
  return root;
}
function cli(root,...args) {
  return JSON.parse(execFileSync(process.execPath,[path.join(__dirname,'../bin/shelf.js'),...args,'--json'],{cwd:root}));
}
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
