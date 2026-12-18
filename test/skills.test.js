'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');

function sandbox(t) {
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-onboard-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const dir=path.join(home,'.agents','skills');
  function run(args) {
    const script=`for (const s of [process.stdin,process.stdout,process.stderr])
      Object.defineProperty(s,'isTTY',{value:true});`;
    const preload=['--import','data:text/javascript,'+encodeURIComponent(script)];
    const result=spawnSync(process.execPath,[...preload,require.resolve('../bin/shelf.js'),...args],{
      input:'yes\n',encoding:'utf8',timeout:5000,
      env:{...process.env,HOME:home,USERPROFILE:home,XDG_CONFIG_HOME:path.join(home,'.config'),CI:''}
    });
    assert.equal(result.status,0,result.error?.message||result.stderr);
    return result;
  }
  return {dir,run};
}

test('only explicit install copies complete skills, even in an interactive terminal',t=>{
  const {dir,run}=sandbox(t);
  const pkg=require('../package.json');
  assert.equal(pkg.scripts.postinstall,undefined);
  assert.equal(run(['--version']).stdout.trim(),pkg.version);
  assert.equal(run([]).stderr,'');
  assert.equal(run(['build','--dir',path.resolve(dir,'../..')]).stderr,'');
  assert(!fs.existsSync(dir));
  assert.equal(JSON.parse(run(['skills','install','--json']).stdout).installed.length,3);
  for (const name of ['docs-html/SKILL.md','docs-html/template.html','docs-html/code-diffs.md','shelf-search/SKILL.md','shelf-setup/SKILL.md'])
    assert.ok(fs.existsSync(path.join(dir,name)));
  assert.match(fs.readFileSync(path.join(dir,'shelf-setup/SKILL.md'),'utf8'),/^---\nname: shelf-setup\n/);
});

test('existing custom skills and symlinks are never overwritten',t=>{
  const {dir,run}=sandbox(t);
  const original=path.join(dir,'docs-html');
  fs.mkdirSync(original,{recursive:true});
  fs.writeFileSync(path.join(original,'SKILL.md'),'custom');
  fs.symlinkSync(original,path.join(dir,'shelf-search'),'junction');
  const result=JSON.parse(run(['skills','install','--json']).stdout);
  assert.equal(result.skipped.length,2);
  assert.deepEqual(JSON.parse(run(['skills','update','--json']).stdout).map(r=>r.state),['custom','custom','current']);
  assert.deepEqual(fs.readdirSync(original),['SKILL.md']);
  assert.equal(fs.readFileSync(path.join(original,'SKILL.md'),'utf8'),'custom');
  const other=path.join(dir,'elsewhere');
  assert.equal(JSON.parse(run(['skills','install','--dir',other,'--json']).stdout).installed.length,3);
});

test('two-skill installations can add setup without replacing existing skills',t=>{
  const {dir,run}=sandbox(t);
  run(['skills','install']);
  const setup=path.join(dir,'shelf-setup');
  fs.rmSync(setup,{recursive:true});
  assert.match(run(['skills','update']).stdout,/shelf-setup: missing[\s\S]*shelf skills install/);
  assert.deepEqual(JSON.parse(run(['skills','install','--json']).stdout).installed,[setup]);
});

test('managed upgrades preserve a backup and refuse local edits',t=>{
  const {dir,run}=sandbox(t);
  const rows=cmd=>JSON.parse(run(['skills',cmd,'--json']).stdout);
  rows('install');
  assert.deepEqual(rows('status').map(r=>r.state),['current','current','current']);
  const target=path.join(dir,'shelf-search');
  const file=path.join(target,'SKILL.md');
  fs.writeFileSync(file,'previous');
  assert.equal(rows('update')[1].state,'custom');
  assert.equal(fs.readFileSync(file,'utf8'),'previous');
  const digest=require('node:crypto').createHash('sha256').update('SKILL.md\0previous\0').digest('hex');
  fs.writeFileSync(path.join(target,'.shelf-sha256'),digest);
  assert.equal(rows('status')[1].state,'outdated');
  const updated=rows('update')[1];
  assert.equal(updated.state,'updated');
  assert.equal(fs.readFileSync(path.join(updated.backup,'SKILL.md'),'utf8'),'previous');
  assert.equal(rows('status')[1].state,'current');
});
