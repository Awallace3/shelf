'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createInterface}=require('node:readline');

const names=['docs-html','shelf-search'];
const destination=()=>path.join(os.homedir(),'.agents','skills');
const decision=()=>path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(),'.config'),'shelf','skills-choice');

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
    fs.cpSync(path.join(__dirname,'../skills',name),target,{recursive:true,force:false,errorOnExist:true});
    installed.push(target);
  }
  return {installed,skipped};
}

function summary({installed,skipped}) {
  return [...installed.map(p=>`Installed ${p}`),...skipped.map(p=>`Kept existing ${p}`)].join('\n');
}

function remember(answer) {
  const file=decision();
  fs.mkdirSync(path.dirname(file),{recursive:true});
  try { fs.writeFileSync(file,answer+'\n',{flag:'wx'}); }
  catch (e) { if (e.code!=='EEXIST') throw e; }
}

async function offer({input=process.stdin,output=process.stderr,stdout=process.stdout}={}) {
  if (!input.isTTY || !output.isTTY || !stdout.isTTY || process.env.CI || process.env.SHELF_NO_PROMPT) return;
  try {
    if (fs.existsSync(decision())) return;
    const pending=names.filter(n=>!fs.lstatSync(path.join(destination(),n),{throwIfNoEntry:false}));
    if (!pending.length) return;
    const rl=createInterface({input,output});
    try {
      output.write(`SHELF: Install agent skills (${pending.join(', ')}) in ${destination()}? [y/N] `);
      for await (const line of rl) {
        const answer=line.trim().toLowerCase();
        if (['y','yes'].includes(answer)) {
          output.write(summary(install())+'\n');
          remember('yes');
        } else if (['','n','no'].includes(answer)) {
          remember('no');
          output.write('Skipped. To install later, run: shelf skills install\n');
        } else {
          output.write('Please enter y or n. [y/N] ');
          continue;
        }
        break;
      }
    } finally { rl.close(); }
  } catch (e) {
    // Optional onboarding must not break npm install or an ordinary CLI command.
    output.write(`SHELF: ${e.message}. Retry with shelf skills install.\n`);
  }
}

// npm usually runs dependency scripts without a terminal. Never open /dev/tty
// or force an install-time prompt in a project, CI or a background process.
if (require.main===module && process.env.npm_config_global==='true' && process.env.npm_command==='install')
  offer();

module.exports={install,summary,offer};
