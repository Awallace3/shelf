'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {build,load}=require('../lib/catalog');
const {library}=require('../lib/search');
const extract=require('../lib/extract');

test('PR tags are exact, offline, fork-aware and independent of topical search',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-pr-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const cli=(...args)=>JSON.parse(execFileSync(process.execPath,
    [path.join(__dirname,'../bin/shelf.js'),...args,'--json'],{cwd:root}));
  const file=path.join(root,'a.html');
  const url='https://github.com/Org/Lib-name.js/pull/7';
  const metadata={tags:['timing'],findings:[{section:'speed',outcome:'positive',claim:'Faster'}]};
  fs.writeFileSync(file,`<head><script type="application/json" id="shelf-metadata">${JSON.stringify(metadata)}</script></head><h2 id="speed">Timing</h2>`);
  fs.writeFileSync(path.join(root,'b.html'),'<head><title>Other</title></head>');
  fs.writeFileSync(path.join(root,'c.html'),`<title>Citation</title><a href="${url}">PR #7</a>`);
  const after=cli('meta','a.html','--add-pr',url,'--add-pr','org/lib-name.js#7','--add-pr','org/other#8');
  assert.deepEqual(after.metadata.tags,['timing','pr:org/lib-name.js#7','pr:org/other#8']);
  assert.deepEqual(after.metadata.findings,metadata.findings);
  const before=fs.readFileSync(file,'utf8');
  cli('meta','a.html','--add-pr',url+'#discussion_r123');
  assert.equal(fs.readFileSync(file,'utf8'),before);
  cli('meta','b.html','--add-pr','fork/lib-name.js#7');
  build(root);
  const model=library(load(root)), paths=opts=>model.query(opts).map(r=>r.path).sort();
  for (const q of ['has:pr','pr:7']) assert.deepEqual(paths({q}),['a.html','b.html']);
  for (const q of [url,'ORG/Lib-name.js#7','pr:org/lib-name.js#7','has:pr "Timing"','pr:7 pr:8'])
    assert.deepEqual(paths({q}),['a.html']);
  assert.deepEqual(paths({q:'pr:70'}),[]);
  assert.deepEqual(paths({q:'pr:bad'}),[]);
  assert.deepEqual(paths({pr:'any',outcome:'positive',tag:'timing'}),['a.html']);
  assert.deepEqual(paths({pr:url,project:'elsewhere'}),[]);
  assert.equal(cli('search','--pr','any').total,2);
  assert.equal(cli('search','--pr',url).results[0].path,'a.html');
  assert.equal(cli('search','--tag','pr:Fork/Lib-name.js#7').results[0].path,'b.html');
});

test('reject invalid or non-GitHub PR identities',()=>{
  const parse=tags=>extract(`<script id="shelf-metadata">${JSON.stringify({tags})}</script>`,'x.html').tags;
  assert.deepEqual(parse(['pr:Org/Lib#1','pr:https://github.com/org/lib/pull/1']),['pr:org/lib#1']);
  for (const bad of ['pr:org/lib#0','pr:org/..#1','pr:#1','pr:https://example.org/me/r/pull/1',
    'pr:https://github.com/me/r/issues/7','pr:javascript:alert(1)'])
    assert.throws(()=>parse([bad]),/Expected pr:/);
});
