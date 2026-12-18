'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {unzipSync}=require('fflate');
const {build,load}=require('../lib/catalog');
const select=require('../lib/selected');

function fixture(t) {
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-zip-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const root=path.join(base,'reports'), manifest=path.join(base,'list.json'),zip=path.join(base,'selection.zip');
  const put=(file,text)=>fs.writeFileSync(path.join(root,file),text);
  const list=(reports,assets=[])=>fs.writeFileSync(manifest,JSON.stringify({title:'Shared',reports,assets}));
  fs.mkdirSync(path.join(root,'papers'),{recursive:true});
  put('papers/a.html','<title>A</title><img src="../figure.png"><a href="b.htm">More</a>');
  put('papers/b.htm','<title>B</title><script id="shelf-metadata">{"related":[{"path":"../other.html","relation":"tests"}]}</script>');
  put('other.html','<title>Private experiment</title><script id="shelf-metadata">{"related":[{"path":"papers/a.html","relation":"supersedes"}]}</script>');
  put('figure.png','image');
  build(root);
  put('papers/a.html','<title>Latest</title><img src="../figure.png"><a href="b.htm">More</a>');
  put('unindexed.html','<script id="shelf-metadata">invalid!</script>');
  put('shelf.config.json','invalid; selections must not scan the tree');
  list(['papers/a.html','papers/b.htm'],['figure.png']);
  return {base,root,manifest,zip,put,list};
}

test('a selected ZIP reindexes only listed live reports, with no data from outside the selection',t=>{
  const {base,root,manifest,zip}=fixture(t);
  const cli=(...args)=>execFileSync(process.execPath,[require.resolve('../bin/shelf.js'),'export','--dir',root,'--select',manifest,...args]);
  const plan=JSON.parse(cli('--dry-run','--json'));
  assert(!fs.existsSync(zip));
  assert.equal(plan.files.length,6);
  assert.deepEqual(plan.files[0].warnings,[]);
  assert.match(plan.files[1].warnings.join(' '),/outside/);
  cli(zip,'--expect',plan.digest);
  const entries=unzipSync(fs.readFileSync(zip));
  assert.deepEqual(Object.keys(entries).sort(),['SHELF-LICENSE.txt','figure.png','papers/a.html','papers/b.htm','shelf.config.json','shelf.html']);
  assert.deepEqual(JSON.parse(Buffer.from(entries['shelf.config.json'])),{title:'Shared'});
  for (const file of plan.files) assert.equal(entries[file.path].length,file.bytes);
  fs.writeFileSync(path.join(base,'shelf.html'),entries['shelf.html']);
  const catalog=load(base);
  assert.equal(catalog.title,'Shared');
  assert.equal(catalog.docs[0].title,'Latest');
  assert.equal(catalog.edges.length,1);
  assert.equal(catalog.vectors.length,2);
  assert.doesNotMatch(JSON.stringify(catalog),/Private experiment|other\.html|supersededBy/);
  assert.throws(()=>select(root,manifest).write(zip),/EEXIST/);
});

test('selection rejects changed plans, unindexed HTML, unsafe paths, aliases and symlinks',t=>{
  const {root,manifest,zip,put,list}=fixture(t);
  const read=()=>select(root,manifest);
  const {plan}=read();
  put('figure.png','changed');
  assert.throws(()=>read().write(zip,plan.digest),/changed/);
  assert.throws(()=>read().write(path.join(root,'out.zip')),/outside/);
  fs.symlinkSync('figure.png',path.join(root,'alias.png'));
  for (const asset of ['alias.png','../list.json','papers/../../list.json','/etc/passwd','C:\\file','other.html',
    'shelf.config.json','SHELF-LICENSE.txt','papers/A.html','.env']) {
    list(['papers/a.html'],[asset]);
    assert.throws(read);
  }
  list(['unindexed.html']);
  assert.throws(read,/not indexed/);
  list(['papers/a.html']);
  assert.match(read().plan.files[0].warnings.join(' '),/Linked asset.*Local link/);
  assert(!fs.existsSync(zip));
});

test('a self-contained selection can be rebuilt independently of the original library',t=>{
  const {base,root,manifest,zip,list,put}=fixture(t);
  put('papers/b.htm','<title>Second</title>');
  list(['papers/b.htm','papers/a.html'],['figure.png']);
  select(root,manifest).write(zip);
  const copy=path.join(base,'copy');
  for (const [file,bytes] of Object.entries(unzipSync(fs.readFileSync(zip)))) {
    const dest=path.join(copy,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,bytes);
  }
  assert.doesNotThrow(()=>build(copy,true));
});
