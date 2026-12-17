'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {load}=require('../lib/catalog');

function setup(t) {
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-trial-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  function cli(args,input='') {
    return spawnSync(process.execPath,[require.resolve('../bin/shelf.js'),...args],{cwd,input,encoding:'utf8',timeout:12000});
  }
  return {cwd,cli};
}

test('templates stay unclassified until an author records a finding',t=>{
  const {cwd,cli}=setup(t);
  for (const name of ['experiment','benchmark','math','code-review']) {
    const r=cli(['new',name+'.html','--template',name]);
    assert.equal(r.status,0,r.stderr);
  }
  assert.equal(cli(['new','bad.html','--template','unknown']).status,1);
  assert.equal(cli(['new','bad.html','--template','math','--clean']).status,1);
  const {docs}=require('../lib/catalog').build(cwd);
  assert.equal(docs.length,4);
  for (const doc of docs) assert(!doc.informational && !doc.findings.length && doc.sections.length>=3);
});

test('guided setup escapes author text, records a finding and leaves other libraries alone',t=>{
  const {cwd,cli}=setup(t);
  const claim='Cost < 10 ms </script><script>alert(1)</script> & $&';
  const input=`Lab\nPROJECT timings\n${claim}\nwrong\nnegative\n`;
  const first=cli(['start','trial'],input);
  assert.equal(first.status,0,first.stderr);
  const root=path.join(cwd,'trial');
  assert(!fs.readFileSync(path.join(root,'first.html'),'utf8').includes('<script>alert(1)'));
  const {docs,title}=load(root);
  assert.equal(title,'Lab');
  assert.match(docs[0].title,/PROJECT timings/);
  assert.deepEqual(docs[0].findings,[{outcome:'negative',section:'results',claim}]);
  assert.equal(cli(['start','trial'],input).status,1);
  assert.equal(cli(['start','cancelled'],'Test\n').status,1);
  assert(!fs.existsSync(path.join(cwd,'cancelled')));
});

test('export preview inventories the actual files without writing them or disclosing payloads',t=>{
  const {cwd,cli}=setup(t);
  fs.writeFileSync(path.join(cwd,'shelf.config.json'),'{"exclude":["skip.html"]}');
  fs.writeFileSync(path.join(cwd,'skip.html'),'omitted');
  fs.writeFileSync(path.join(cwd,'draft.html'),`<style>p{background:url(data:image/png;base64,YQ==)}</style>
    <img src="plot.png"><script src="https://example.org/run.js"></script>
    <script type="application/json">{"password":"example-secret"}</script><script>throw Error("never execute")</script>`);
  const result=cli(['export','../unused','--dry-run','--json']);
  assert.equal(result.status,0,result.stderr);
  assert.doesNotMatch(result.stdout,/example-secret/);
  const {files}=JSON.parse(result.stdout);
  assert.equal(files.length,2);
  assert(!fs.existsSync(path.join(cwd,'shelf.html')));
  assert.deepEqual(files[1].embedded,{styles:1,scripts:1,json:1,dataURLs:1});
  for (const re of [/filename/,/credential/,/Remote/,/missing/]) assert(files[1].warnings.some(w=>re.test(w)));
  const dest=path.join(cwd+'-copy');
  t.after(()=>fs.rmSync(dest,{recursive:true,force:true}));
  assert.equal(cli(['export',dest]).status,0);
  for (const file of files) assert.equal(fs.statSync(path.join(dest,file.path)).size,file.bytes);
});
