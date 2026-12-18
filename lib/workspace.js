'use strict';
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {build,collectTree,render}=require('./catalog');
const {discover}=require('./views');
const demoRoot=path.join(__dirname,'../demo/psi4');

function copyDemo(dest) {
  fs.mkdirSync(dest);
  try {
    for (const file of require('../package.json').files.filter(f=>f.startsWith('demo/psi4/')).concat('LICENSE'))
      fs.copyFileSync(path.join(__dirname,'..',file),path.join(dest,path.basename(file)),fs.constants.COPYFILE_EXCL);
    build(dest);
    return path.join(dest,'shelf.html');
  } catch (e) {
    fs.rmSync(dest,{recursive:true,force:true});
    throw e;
  }
}

function preview(root,port,options) {
  const server=serve(root,port,options);
  server.on('error',e=>{
    console.error(e.code==='EADDRINUSE'?`Port ${port} is busy. Use --port 0 for an available port.`:e.message);
    process.exitCode=1;
  });
  return server.on('listening',()=>console.log(`http://127.0.0.1:${server.address().port}/`));
}

function init(root,title) {
  fs.mkdirSync(root,{recursive:true});
  const config={title:title||path.basename(root)||'SHELF',exclude:[],synonyms:[]};
  fs.writeFileSync(path.join(root,'shelf.config.json'),JSON.stringify(config,null,2)+'\n',{flag:'wx'});
}

// Serve an explicit set of reports, never the containing folder. Re-check the
// real path on each read so a replaced directory can't redirect a request.
function reportPath(root,name) {
  const file=path.join(root,name);
  if (fs.realpathSync(file)!==file || !fs.statSync(file).isFile()) throw Error(`Not a regular report: ${name}`);
  return file;
}

const types={
  '.html':'text/html; charset=utf-8','.htm':'text/html; charset=utf-8',
  '.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json',
  '.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg',
  '.webp':'image/webp','.gif':'image/gif','.avif':'image/avif','.ico':'image/x-icon',
  '.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf',
  '.wasm':'application/wasm','.pdf':'application/pdf','.csv':'text/csv',
  '.txt':'text/plain; charset=utf-8','.md':'text/plain; charset=utf-8',
  '.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg'
};
function libraryReader(root) {
  root=fs.realpathSync(root);
  const tree=collectTree(root);
  const indexes=new Map();
  for (const [file,catalog] of tree) indexes.set(file,Buffer.from(render(catalog)));
  const allowed=new Set(tree.get('shelf.html').docs.map(d=>d.path));
  return name=>{
    if (indexes.has(name)) return indexes.get(name);
    if (allowed.has(name)) return fs.readFileSync(reportPath(root,name));
  };
}

function serve(root,port=8080,{select,expect}={}) {
  if (!Number.isInteger(port) || port<0 || port>65535) throw Error('Invalid port');
  const read=select?require('./selected')(root,select).reader(expect):libraryReader(root);
  return http.createServer((req,res)=>{
    const host=`127.0.0.1:${req.socket.localPort}`;
    if (req.headers.host!==host || !['HEAD','GET'].includes(req.method)) {
      res.writeHead(403).end(); return;
    }
    try {
      const name=decodeURIComponent(req.url.split('?')[0].slice(1));
      const file=!name || name.endsWith('/')?name+'shelf.html':name;
      const bytes=read(file);
      if (!bytes) throw Error('Not indexed');
      const type=types[path.extname(file).toLowerCase()]||'application/octet-stream';
      res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
        'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'});
      res.end(bytes);
    } catch { res.writeHead(404).end(); }
  }).listen(port,'127.0.0.1');
}

function exportLibrary(root,dest) {
  root=fs.realpathSync(root);
  dest=path.join(fs.realpathSync(path.dirname(dest)),path.basename(dest));
  if (dest===root || dest.startsWith(root+path.sep)) throw Error('Export outside the library');
  const tree=collectTree(root),catalog=tree.get('shelf.html');
  fs.mkdirSync(dest);
  try {
    for (const doc of catalog.docs) {
      const file=path.join(dest,doc.path);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.copyFileSync(reportPath(root,doc.path),file,fs.constants.COPYFILE_EXCL);
    }
    for (const [index,view] of tree) {
      const file=path.join(dest,index);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,render(view),{flag:'wx'});
    }
  } catch (e) {
    fs.rmSync(dest,{recursive:true,force:true});
    throw e;
  }
  return catalog.docs.length;
}

function watch(root,onBuild,onError,interval=1000) {
  let last, lastError;
  const cache=new Map();
  function scan() {
    try {
      const {files,configs}=discover(root);
      const paths=[...files,...configs];
      const fingerprint=JSON.stringify(paths.map(file=>{
        const s=fs.statSync(path.join(root,file));
        return [file,s.size,s.mtimeMs,s.ctimeMs];
      }));
      if (last===fingerprint && !lastError) return;
      const catalog=build(root,false,cache);
      last=fingerprint;
      lastError=undefined;
      onBuild(catalog);
    } catch (e) {
      if (lastError!==e.message) onError(e);
      lastError=e.message;
    }
  }
  scan();
  return setInterval(scan,interval);
}

function doctor(root) {
  const pages=new Map(), issues=[];
  const issue=(file,message,severity='error')=>issues.push({file,message,severity});
  const {files,views}=discover(root);
  const indexes=new Set(views.map(v=>v.index));
  for (const file of files) {
    const html=fs.readFileSync(path.join(root,file),'utf8');
    if (/<!-- (Generated by SHELF|library:redirect)/.test(html.slice(0,200))) continue;
    const ids=new Set(), links=[];
    let metadata=false;
    function visit(node) {
      const attrs=Object.fromEntries((node.attrs||[]).map(a=>[a.name,a.value]));
      if (attrs.id) {
        if (ids.has(attrs.id)) issue(file,`Duplicate ID #${attrs.id}`);
        ids.add(attrs.id);
        if (node.tagName==='script' && attrs.id==='shelf-metadata') metadata=true;
      }
      if (node.tagName==='a' && attrs.href) links.push(attrs.href);
      for (const child of node.childNodes||[]) visit(child);
    }
    visit(require('parse5').parse(html));
    if (!metadata) issue(file,'No shelf-metadata block','warning');
    pages.set(file,{ids,links});
  }
  for (const [file,{links}] of pages) for (const href of links) {
    if (/^(?:[a-z][\w+.-]*:|\/)/i.test(href)) continue;
    try {
      const [part,fragment]=href.split('#');
      const relative=decodeURIComponent(part.split('?')[0]);
      const target=relative?path.posix.join(path.posix.dirname(file),relative):file;
      if (indexes.has(target) || !/\.html?$/i.test(target)) continue;
      const page=pages.get(target);
      if (!page || (fragment && !page.ids.has(decodeURIComponent(fragment)))) issue(file,`Broken link: ${href}`);
    } catch { issue(file,`Malformed link: ${href}`); }
  }
  try { build(root,true); } catch (e) { issue('shelf.html',e.message); }
  return issues;
}
module.exports={init,serve,watch,doctor,exportLibrary,demoRoot,copyDemo,preview};
