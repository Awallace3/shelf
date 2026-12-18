'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {once}=require('node:events');
const {init,serve,watch,doctor,exportLibrary}=require('../lib/workspace');
const {build,load}=require('../lib/catalog');

test('the bundled demo copies only reviewed files and rebuilds a complete local index',t=>{
  const {copyDemo}=require('../lib/workspace');
  const {dest}=fixture(t);
  assert.equal(copyDemo(dest),path.join(dest,'shelf.html'));
  assert.throws(()=>copyDemo(dest),/EEXIST/);
  const {docs,edges}=load(dest);
  assert.equal(docs.length,9);
  assert.equal(edges.length,10);
  assert(docs.every(d=>d.tags.some(tag=>tag.startsWith('pr:'))));
  for (const name of ['COPYING','COPYING.LESSER','LICENSE','shelf.config.json']) assert(fs.existsSync(path.join(dest,name)));
});

function fixture(t) {
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-tools-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const root=path.join(base,'source'),dest=path.join(base,'export');
  init(root,'Example');
  fs.writeFileSync(path.join(root,'shelf.config.json'),JSON.stringify({exclude:['skip.html']}));
  for (const file of ['keep me.html','skip.html','.hidden.html','private.txt'])
    fs.writeFileSync(path.join(root,file),'<title>Test</title>');
  return {root,dest};
}

test('nested indexes share reports but have independent project roots and preview scopes',async t=>{
  const {root}=fixture(t);
  const child=path.join(root,'Psi4');
  fs.mkdirSync(path.join(child,'SCF'),{recursive:true});
  fs.writeFileSync(path.join(child,'SCF','test.html'),'<title>Run</title>');
  build(child);
  build(root);
  assert.deepEqual(load(child).docs.map(d=>[d.path,d.project]),[['SCF/test.html','SCF']]);
  assert.deepEqual(load(root).docs.map(d=>[d.path,d.project]),[['Psi4/SCF/test.html','Psi4'],['keep me.html','General']]);
  const server=serve(root,0);
  t.after(()=>server.close());
  await once(server,'listening');
  const url=`http://127.0.0.1:${server.address().port}/Psi4/`;
  assert.equal((await fetch(url+'SCF/test.html')).status,200);
  assert.equal((await fetch(url+'shelf.html')).status,404);
});

test('init and export do not overwrite files or copy unrelated material',t=>{
  const {root,dest}=fixture(t);
  assert.throws(()=>init(root),/EEXIST/);
  assert.throws(()=>exportLibrary(root,path.join(root,'nested')),/outside/);
  assert.equal(exportLibrary(root,dest),1);
  assert.deepEqual(fs.readdirSync(dest).sort(),['keep me.html','shelf.html']);
  assert.equal(load(dest).docs[0].title,'Test');
  assert.throws(()=>exportLibrary(root,dest),/EEXIST/);
});

test('preview exposes only indexed reports, not later symlink replacements',async t=>{
  const {root}=fixture(t);
  const server=serve(root,0);
  t.after(()=>server.close());
  await once(server,'listening');
  const url=`http://127.0.0.1:${server.address().port}/`;
  for (const name of ['','shelf.html','keep%20me.html']) assert.equal((await fetch(url+name)).status,200);
  fs.unlinkSync(path.join(root,'keep me.html'));
  fs.symlinkSync('skip.html',path.join(root,'keep me.html'));
  for (const name of ['keep%20me.html','skip.html','.hidden.html','shelf.config.json','private.txt','%2e%2e%2fsecret'])
    assert.equal((await fetch(url+name)).status,404);
});

test('doctor reports duplicate IDs, bad anchors, missing metadata and stale builds',t=>{
  const {root}=fixture(t);
  build(root);
  fs.appendFileSync(path.join(root,'keep me.html'),'<p id="a"></p><p id="a"></p><a href="#missing">x</a>');
  const issues=doctor(root);
  for (const re of [/Duplicate/,/Broken link/,/stale/,/No shelf-metadata/])
    assert(issues.some(i=>re.test(i.message)));
});

test('watch keeps the previous build on errors and resumes after a fix',{timeout:5000},async t=>{
  const {root}=fixture(t);
  const file=path.join(root,'keep me.html');
  await new Promise((resolve,reject)=>{
    let count=0;
    const timer=watch(root,c=>{
      if (++count===1) fs.writeFileSync(file,'<script id="shelf-metadata">bad</script>');
      else if (c.docs[0].title==='Fixed') resolve();
    },e=>{
      if (load(root).docs[0].title!=='Test') return reject(e);
      fs.writeFileSync(file,'<title>Fixed</title>');
    },25);
    t.after(()=>clearInterval(timer));
  });
});
