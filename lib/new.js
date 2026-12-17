'use strict';
const fs = require('node:fs');
const path = require('node:path');

const read = (dir,name)=>fs.readFileSync(path.join(dir,name),'utf8');
const embed = (dir,name)=>`<script>${read(dir,name).replace(/<\/script/ig,'<\\/script')}</script>`;
function highlightAssets() {
  const hl = path.dirname(require.resolve('@highlightjs/cdn-assets/highlight.min.js'));
  return [
    `<!-- highlight.js\n${read(hl,'LICENSE')} -->`,
    ...['dark','light'].map(mode=>`<style id="hljs-${mode}">${read(hl,`styles/github${mode==='dark'?'-dark':''}.min.css`)}</style>`),
    embed(hl,'highlight.min.js')
  ].join('\n');
}

// Bundle fonts, math and highlighting so a single report can travel independently.
function create(root,file,title,{clean=false,result=''}={}) {
  if (!file || !/\.html$/i.test(file) || file==='shelf.html' || path.isAbsolute(file) ||
      file.split(/[\\/]/).some(part=>!part || part.startsWith('.'))) throw Error('Use a relative report path, e.g. runs/trial.html');
  const target = path.join(root,file);
  let parent = root;
  for (const part of file.split(/[\\/]/).slice(0,-1)) {
    parent = path.join(parent,part);
    if (fs.lstatSync(parent,{throwIfNoEntry:false})?.isSymbolicLink()) throw Error('Refusing symlink directory');
  }
  const katex = path.dirname(require.resolve('katex'));
  const css = read(katex,'katex.min.css').replace(/url\((fonts\/[^)]+\.woff2)\)[^;}]+/g,(_,font)=>
    `url(data:font/woff2;base64,${fs.readFileSync(path.join(katex,font)).toString('base64')}) format("woff2")`);
  const assets = [
    `<!-- KaTeX\n${read(katex,'../LICENSE')} -->`,
    `<style>${css}</style>`,embed(katex,'katex.min.js'),embed(katex,'contrib/auto-render.min.js'),
    highlightAssets()
  ].join('\n');
  const today = new Date().toISOString().slice(0,10);
  const escape = s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  let template=read(__dirname,'../skills/docs-html/template.html');
  if (clean) template=template
    .replace(/<!-- shelf:sections -->[\s\S]*?<!-- \/shelf:sections -->/,`<h2 id="results" data-summary="">Results</h2>
<p></p>
<footer>PROJECT · YYYY-MM-DD</footer>`)
    .replace(/\/\* shelf:plot \*\/[\s\S]*?\/\* \/shelf:plot \*\//,'')
    .replace('{"demo": []}','{}').replace('"findings":[],','');
  const fields={TOPIC:title || path.basename(file,'.html'),'YYYY-MM-DD':today,
    PROJECT:file.includes('/')?file.split('/')[0]:'General'};
  if (clean) template=template.replace('<p></p>','<p><!-- shelf:result --></p>');
  const page = template
    .replace(/TOPIC|YYYY-MM-DD|PROJECT|<!-- shelf:result -->/g,key=>escape(fields[key]??result))
    .replace(/<!-- shelf:assets -->[\s\S]*?<!-- \/shelf:assets -->/,()=>assets);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,page,{flag:'wx'});
}
module.exports = create;
module.exports.highlightAssets = highlightAssets;
