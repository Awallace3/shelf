'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {unzipSync}=require('fflate');
const {once}=require('node:events');
const {build,load}=require('../lib/catalog');
const {serve}=require('../lib/workspace');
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

test('review names omitted HTML and CSS resources without probing or copying them',t=>{
  const {root,manifest,list,put}=fixture(t);
  put('papers/a.html',`<link href="layout.css" rel="stylesheet">
    <style>.hero{background:url("../images/a b.png?key=not-for-output")}</style>
    <script src="../scripts/tool.js#part"></script><img src="../images/a%20b.png">
    <img src="/home/not-for-output"><img src="../../not-for-output">
    <img src="https://not-for-output.example/a"><img src="../.not-for-output">`);
  put('papers/layout.css',`@import url("colors.css"); @import 'print.css';
    @font-face{src:url(../fonts/font.woff2?v=not-for-output)}
    body{background:url(../figure.png)} .x{background:url(data:image/png;base64,QUJD)}`);
  list(['papers/a.html'],['papers/layout.css','figure.png']);
  const {plan}=select(root,manifest);
  assert.deepEqual(plan.files[0].missingAssets,['images/a b.png','scripts/tool.js']);
  assert.deepEqual(plan.files[1].missingAssets,['papers/colors.css','papers/print.css','fonts/font.woff2']);
  assert.match(plan.files[0].warnings.join(' '),/Remote/);
  assert.doesNotMatch(JSON.stringify(plan),/not-for-output/);
  assert.equal(plan.files.length,6);
});

test('selection preview serves only the reviewed bytes, with asset MIME types and no source scan',async t=>{
  const {root,manifest,list,put,zip}=fixture(t);
  put('papers/theme.css','p{color:blue}');
  put('chart.js','// trusted');
  list(['papers/a.html'],['papers/theme.css','figure.png','chart.js']);
  const {plan,write}=select(root,manifest);
  write(zip);
  const entries=unzipSync(fs.readFileSync(zip));
  const options={select:manifest,expect:plan.digest};
  const server=serve(root,0,options);
  t.after(()=>server.close());
  await once(server,'listening');
  const url=`http://127.0.0.1:${server.address().port}/`;
  put('papers/a.html','Changed after preview');
  put('chart.js','// modified');
  assert.throws(()=>serve(root,0,options),/changed/);
  for (const [file,bytes] of Object.entries(entries)) {
    const response=await fetch(url+file);
    assert.equal(response.status,200);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()),bytes);
  }
  for (const [name,type] of [['','text/html'],['chart.js','text/javascript'],['papers/theme.css','text/css'],['figure.png','image/png']])
    assert.equal((await fetch(url+name,{method:'HEAD'})).headers.get('content-type').split(';')[0],type);
  for (const file of ['other.html','unindexed.html','papers/b.htm','constructor','%2e%2e%2flist.json'])
    assert.equal((await fetch(url+file)).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,403);
});
