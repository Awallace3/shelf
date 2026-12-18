'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {once}=require('node:events');
const {execFileSync}=require('node:child_process');
const {build,load,render}=require('../lib/catalog');
const {coverage,library}=require('../lib/search');
const {serve,exportLibrary,doctor,watch}=require('../lib/workspace');
const {inspect}=require('../lib/sharing');

function fixture(t) {
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-tree-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const root=path.join(tmp,'library'),child=path.join(root,'Lab #1'),deep=path.join(child,'SCF','GPU');
  const dest=path.join(tmp,'export');
  const write=(file,html)=>{
    const full=path.join(root,file);
    fs.mkdirSync(path.dirname(full),{recursive:true});
    fs.writeFileSync(full,html);
  };
  write('shelf.config.json','{"title":"Research","exclude":["Lab #1/parent-only.html","archived"]}');
  write('Lab #1/shelf.config.json','{"title":"Lab","exclude":["drafts"],"synonyms":[["graphics","timings"]]}');
  write('Lab #1/SCF/GPU/shelf.config.json','{}');
  write('Lab #1/SCF/GPU/timing.html','<title>Timings</title><a href="../../../overview.html">Overview</a>');
  write('Lab #1/SCF/baseline.html','<title>Baseline</title><script id="shelf-metadata">{"project":"Lab #1","related":[{"path":"GPU/timing.html","relation":"tests"}]}</script>');
  write('overview.html','<title>Overview</title><a href="Lab%20%231/shelf.html">Child</a><script id="shelf-metadata">{"related":[{"path":"Lab%20%231/SCF/baseline.html","relation":"supersedes"}]}</script>');
  write('Lab #1/parent-only.html','secret');
  write('Lab #1/drafts/hidden.html','secret');
  write('Lab #1/drafts/shelf.config.json','invalid');
  write('archived/shelf.config.json','invalid');
  return {root,child,deep,dest,write};
}

test('configured descendants have independent projects, navigation and cross-library evidence',t=>{
  const {root,child,deep}=fixture(t);
  const main=build(root), lab=load(child), gpu=load(deep);
  assert.deepEqual(main.children,[{title:'Lab',path:'Lab #1/shelf.html',reports:2}]);
  assert.deepEqual(lab.parent,{title:'Research',path:'../shelf.html'});
  assert.deepEqual(lab.children,[{title:'GPU',path:'SCF/GPU/shelf.html',reports:1}]);
  assert.deepEqual(gpu.parent,{title:'Lab',path:'../../shelf.html'});
  assert.equal(main.docs.length,3);
  assert.equal(main.edges.length,3);
  assert.equal(lab.edges.length,1);
  assert.equal(gpu.edges.length,0);
  assert.equal(main.docs.find(d=>d.title==='Timings').project,'Lab #1');
  assert.equal(lab.docs.find(d=>d.title==='Timings').project,'SCF');
  assert.equal(gpu.docs[0].project,'General');
  assert.equal(lab.docs.find(d=>d.title==='Baseline').project,'Lab #1');
  assert.deepEqual(lab.docs.find(d=>d.title==='Baseline').supersededBy,['../overview.html']);
  assert.equal(library(lab).query({relation:'supersedes',status:'superseded'}).length,1);
  assert.equal(library(lab).query({q:'graphics'})[0].title,'Timings');
  assert.equal(coverage(gpu).total.isolated,0);
  assert.equal(coverage(main).total.unresolved,0);
  assert.equal(doctor(root).filter(i=>i.severity==='error').length,0);
  const links=JSON.parse(execFileSync(process.execPath,[require.resolve('../bin/shelf.js'),'links','timing.html','--dir',deep,'--json']));
  assert.deepEqual(links,[
    {from:'timing.html',relation:'links',to:'../../../overview.html',outside:true},
    {from:'../baseline.html',relation:'tests',to:'timing.html',outside:true}
  ]);
  assert.doesNotMatch(JSON.stringify([main,lab,gpu]),/secret|parent-only|drafts/);
  assert.doesNotThrow(()=>build(root,true));
});

test('one preview and portable export use fresh scoped indexes, never stale files on disk',async t=>{
  const {root,child,deep,dest,write}=fixture(t);
  const preview=inspect(root);
  assert.equal(preview.files.length,6);
  assert.equal(preview.files.filter(f=>f.generated).length,3);
  for (const dir of [root,child,deep]) assert(!fs.existsSync(path.join(dir,'shelf.html')));
  build(root);
  write('Lab #1/SCF/GPU/timing.html','<title>Updated</title>');
  const server=serve(root,0);
  t.after(()=>server.close());
  await once(server,'listening');
  const url=`http://127.0.0.1:${server.address().port}/Lab%20%231/`;
  assert.equal(exportLibrary(root,dest),3);
  const exported=load(path.join(dest,'Lab #1'));
  assert.ok(exported.docs.some(d=>d.title==='Updated'));
  for (const file of ['','shelf.html']) assert.equal(await (await fetch(url+file)).text(),render(exported));
  for (const file of ['SCF/GPU/','SCF/GPU/shelf.html','SCF/GPU/timing.html']) assert.equal((await fetch(url+file)).status,200);
  for (const file of ['drafts/hidden.html','parent-only.html','shelf.config.json','SCF/','SCF/shelf.html']) {
    assert.equal((await fetch(url+file)).status,404);
    if (!file.endsWith('/')) assert(!fs.existsSync(path.join(dest,'Lab #1',file)));
  }
  assert.equal((await fetch(url+'%2e%2e%2fsecret')).status,404);
});

test('check detects stale child indexes and validation failures leave every existing index alone',t=>{
  const {root,child,deep,write}=fixture(t);
  build(root);
  const before=load(root), previous=load(child);
  fs.unlinkSync(path.join(deep,'shelf.html'));
  assert.throws(()=>build(root,true),/stale Lab #1\/SCF\/GPU\/shelf.html/);
  write('Lab #1/SCF/GPU/shelf.html','Handwritten');
  write('Lab #1/extra.html','<title>New</title>');
  assert.throws(()=>build(root),/overwrite/);
  assert.deepEqual(load(root),before);
  assert.deepEqual(load(child),previous);
  assert.equal(fs.readFileSync(path.join(deep,'shelf.html'),'utf8'),'Handwritten');
  fs.unlinkSync(path.join(deep,'shelf.html'));
  fs.symlinkSync('timing.html',path.join(deep,'shelf.html'));
  assert.throws(()=>build(root),/symlink output/);
  fs.unlinkSync(path.join(deep,'shelf.html'));
  fs.unlinkSync(path.join(deep,'shelf.config.json'));
  fs.symlinkSync('timing.html',path.join(deep,'shelf.config.json'));
  assert.throws(()=>build(root),/regular configuration/);
});

test('watch detects new configs and changes to child exclusions',{timeout:5000},async t=>{
  const {root,child,write}=fixture(t);
  await new Promise((resolve,reject)=>{
    let builds=0;
    const timer=watch(root,main=>{
      if (++builds===1) write('Lab #1/SCF/shelf.config.json','{"title":"Methods"}');
      else if (builds===2) {
        assert.equal(load(child).children[0].title,'Methods');
        write('Lab #1/shelf.config.json','{"title":"Renamed","exclude":["drafts","extra"]}');
        write('Lab #1/extra/test.html','secret');
      } else {
        assert.equal(main.children[0].title,'Renamed');
        assert.equal(main.docs.length,3);
        assert.deepEqual(build(root,true),main);
        resolve();
      }
    },reject,20);
    t.after(()=>clearInterval(timer));
  });
});
