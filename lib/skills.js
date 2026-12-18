'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');

const names=['docs-html','shelf-search','shelf-setup'];
// Original npm release predates managed installs. Only exact, unedited copies
// are eligible for in-place upgrades. User-owned skills are never merged.
const legacy={
  'docs-html':'603970d599c54abb53ad70f65c541734a9c0e2253095f3a823058fa886d617c4',
  'shelf-search':'25491a0efe24ba37cdfd5c61ee11ba5f8dfa88328e8313199131222ec6f16f79'
};
const source=name=>path.join(__dirname,'../skills',name);
const marker='.shelf-sha256';
function fingerprint(dir) {
  const hash=require('node:crypto').createHash('sha256');
  for (const file of fs.readdirSync(dir).sort()) {
    const full=path.join(dir,file);
    if (!fs.lstatSync(full).isFile()) return null;
    if (file!==marker) hash.update(file+'\0').update(fs.readFileSync(full)).update('\0');
  }
  return hash.digest('hex');
}
function copy(name,target) {
  fs.cpSync(source(name),target,{recursive:true,force:false,errorOnExist:true});
  fs.writeFileSync(path.join(target,marker),fingerprint(source(name)),{flag:'wx'});
}
function status(dir=destination(),update=false) {
  return names.map(name=>{
    const target=path.join(dir,name), stat=fs.lstatSync(target,{throwIfNoEntry:false});
    if (!stat) return {name,state:'missing'};
    const digest=stat.isDirectory() && fingerprint(target);
    if (digest===fingerprint(source(name))) return {name,state:'current'};
    const stamp=path.join(target,marker);
    if (!digest || (digest!==legacy[name] && (!fs.existsSync(stamp) || fs.readFileSync(stamp,'utf8')!==digest)))
      return {name,state:'custom'};
    if (!update) return {name,state:'outdated'};
    const staging=fs.mkdtempSync(path.join(dir,'.shelf-update-'));
    const backup=path.join(staging,'previous');
    const next=path.join(staging,'next');
    copy(name,next);
    fs.renameSync(target,backup);
    try { fs.renameSync(next,target); }
    catch (e) { fs.renameSync(backup,target); throw e; }
    return {name,state:'updated',backup};
  });
}
const destination=()=>path.join(os.homedir(),'.agents','skills');

function install(dir=destination()) {
  fs.mkdirSync(dir,{recursive:true});
  const installed=[], skipped=[];
  for (const name of names) {
    const target=path.join(dir,name);
    // Reserve a new directory. Never merge, overwrite, or follow a skill symlink.
    try { fs.mkdirSync(target); }
    catch (e) {
      if (e.code!=='EEXIST') throw e;
      skipped.push(target);
      continue;
    }
    copy(name,target);
    installed.push(target);
  }
  return {installed,skipped};
}

function summary({installed,skipped}) {
  return [...installed.map(p=>`Installed ${p}`),...skipped.map(p=>`Kept existing ${p}`)].join('\n');
}

module.exports={install,summary,status};
