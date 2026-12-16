'use strict';
// Synthetic end-to-end timings, not a substitute for a real library profile.
const {build}=require('../lib/catalog');
const {library}=require('../lib/search');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {performance}=require('node:perf_hooks');

function measure(fn) {
  const start=performance.now();
  fn();
  return Math.round(performance.now()-start);
}
for (const count of [100,1000,10000]) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-bench-'));
  try {
    const cache=new Map();
    for (let i=0;i<count;i++) {
      fs.writeFileSync(path.join(root,`run-${i}.html`),
        `<title>Cache experiment ${i}</title><h2 id="time">Latency group${i%100}</h2>`+
        `<p>Configuration trial${i%53} reduced response time by ${i%80} ms.</p>`);
    }
    let catalog,model;
    const cold=measure(()=>{catalog=build(root,false,cache);});
    fs.appendFileSync(path.join(root,'run-0.html'),'<p>Updated</p>');
    const edit=measure(()=>{catalog=build(root,false,cache);});
    const open=measure(()=>{model=library(catalog);});
    const search=measure(()=>model.query({q:'group12'}));
    console.log({count,coldMs:cold,editMs:edit,openMs:open,searchMs:search,
      indexKB:Math.round(fs.statSync(path.join(root,'shelf.html')).size/1024),
      rssMiB:Math.round(process.memoryUsage().rss/1024**2)});
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
