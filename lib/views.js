'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {defaultProject}=require('./extract');
const hidden=new Set(['node_modules','vendor','shelf-assets','coverage']);

function settings(root) {
  const config=path.join(root,'shelf.config.json');
  const stat=fs.lstatSync(config,{throwIfNoEntry:false});
  if (!stat) return;
  if (!stat.isFile()) throw Error(`${config}: expected a regular configuration file`);
  let data;
  try { data=JSON.parse(fs.readFileSync(config,'utf8')); }
  catch (e) { throw Error(`${config}: ${e.message}`); }
  if (!data || typeof data!=='object' || Array.isArray(data)) throw Error(`${config}: expected a JSON object`);
  const {title,exclude=[],synonyms=[]}=data;
  const strings=a=>Array.isArray(a) && a.every(s=>typeof s==='string' && s.trim());
  if ((title!==undefined && typeof title!=='string') || !strings(exclude) || !Array.isArray(synonyms) || !synonyms.every(strings))
    throw Error('Expected title, exclude (paths) and synonyms (arrays of phrases)');
  return {title,exclude,synonyms};
}

// One walk defines the allowlist for all views. Never rediscover a child
// separately: doing so would drop the exclusions of its ancestors.
function discover(root) {
  const files=[],configs=[],views=[],excluded=new Set();
  function walk(dir,parent) {
    const full=path.join(root,dir), prefix=dir?dir+'/':'';
    const config=settings(full);
    if (config) {
      configs.push(prefix+'shelf.config.json');
      for (const name of config.exclude) excluded.add(prefix+name);
    }
    const index=prefix+'shelf.html';
    if (!dir || (config && !excluded.has(index))) {
      parent={dir,index,parent,title:config?.title || path.posix.basename(dir) || 'SHELF',synonyms:config?.synonyms||[]};
      views.push(parent);
    }
    const entries=fs.readdirSync(full,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:1);
    for (const item of entries) {
      const file=prefix+item.name;
      if (item.name.startsWith('.') || hidden.has(item.name) || excluded.has(file)) continue;
      if (item.isDirectory()) walk(file,parent);
      if (item.isFile() && /\.html?$/i.test(item.name) && file!==parent.index) files.push(file);
    }
  }
  walk('',null);
  return {files,configs,views};
}

// Resolve links once against the full tree. Keep only local dots in each
// graph, but retain both directions of every link crossing its boundary.
function projectView({docs,edges},{dir}) {
  const local=[],indices=new Map(),links=[];
  const relative=file=>path.posix.relative(dir,file);
  docs.forEach((doc,i)=>{
    if (!doc.path.startsWith(dir+'/')) return;
    const file=relative(doc.path);
    indices.set(i,local.length);
    const copy={...doc,path:file};
    if (!doc.explicitProject) copy.project=defaultProject(file);
    if (doc.supersededBy) copy.supersededBy=doc.supersededBy.map(relative);
    local.push(copy);
  });
  for (const edge of edges) {
    const from=indices.get(edge.from),to=indices.get(edge.to);
    if (from!==undefined && to!==undefined) links.push({...edge,from,to});
    else if (from!==undefined || to!==undefined) {
      const incoming=from===undefined;
      const target=docs[incoming?edge.from:edge.to];
      (local[from??to].outside??=[]).push({incoming,relation:edge.relation,path:relative(target.path)});
    }
  }
  return {docs:local,edges:links};
}

module.exports={discover,projectView};
