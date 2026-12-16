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
  function run(args,{answer='y',tty=true,hook=false,env={}}={}) {
    const source=hook?'../lib/skills.js':'../bin/shelf.js';
    const script=`for (const s of [process.stdin,process.stdout,process.stderr])
      Object.defineProperty(s,'isTTY',{value:true});`;
    const preload=tty?['--import','data:text/javascript,'+encodeURIComponent(script)]:[];
    const result=spawnSync(process.execPath,[...preload,require.resolve(source),...args],{
      input:answer+'\n',encoding:'utf8',timeout:5000,
      env:{...process.env,HOME:home,USERPROFILE:home,XDG_CONFIG_HOME:path.join(home,'.config'),
        CI:'',SHELF_NO_PROMPT:'',npm_command:'install',npm_config_global:'true',...env}
    });
    assert.equal(result.status,0,result.error?.message||result.stderr);
    return result;
  }
  return {dir,run};
}

test('global foreground install asks once and copies complete skill folders',t=>{
  const {dir,run}=sandbox(t);
  const result=run([],{hook:true,answer:'yes'});
  assert.match(result.stderr,/Install agent skills .* \[y\/N\]/);
  for (const name of ['docs-html/SKILL.md','docs-html/template.html','docs-html/code-diffs.md','shelf-search/SKILL.md'])
    assert.ok(fs.existsSync(path.join(dir,name)));
  assert.doesNotMatch(run([]).stderr,/Install agent skills/);
});

test('hidden install defers to interactive use, default is no and explicit install still works',t=>{
  const {dir,run}=sandbox(t);
  for (const options of [{tty:false},{env:{CI:'true'}},{env:{npm_config_global:'false'}}])
    assert.equal(run([],{hook:true,...options}).stderr,'');
  assert.equal(run(['--help']).stderr,'');
  const reports=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-empty-'));
  t.after(()=>fs.rmSync(reports,{recursive:true,force:true}));
  require('../lib/catalog').build(reports);
  assert.equal(run(['search','--dir',reports,'--json']).stderr,'');
  assert.equal(run([],{tty:false}).stderr,'');
  assert.match(run([],{answer:''}).stderr,/Skipped/);
  assert.doesNotMatch(run([]).stderr,/Install agent skills/);
  assert.ok(!fs.existsSync(dir));
  assert.equal(JSON.parse(run(['skills','install','--json']).stdout).installed.length,2);
});

test('existing custom skills and symlinks are never overwritten',t=>{
  const {dir,run}=sandbox(t);
  const original=path.join(dir,'docs-html');
  fs.mkdirSync(original,{recursive:true});
  fs.writeFileSync(path.join(original,'SKILL.md'),'custom');
  fs.symlinkSync(original,path.join(dir,'shelf-search'),'junction');
  const result=JSON.parse(run(['skills','install','--json']).stdout);
  assert.equal(result.skipped.length,2);
  assert.deepEqual(JSON.parse(run(['skills','update','--json']).stdout).map(r=>r.state),['custom','custom']);
  assert.deepEqual(fs.readdirSync(original),['SKILL.md']);
  assert.equal(fs.readFileSync(path.join(original,'SKILL.md'),'utf8'),'custom');
  const other=path.join(dir,'elsewhere');
  assert.equal(JSON.parse(run(['skills','install','--dir',other,'--json']).stdout).installed.length,2);
});

test('managed upgrades preserve a backup and refuse local edits',t=>{
  const {dir,run}=sandbox(t);
  const rows=cmd=>JSON.parse(run(['skills',cmd,'--json']).stdout);
  rows('install');
  assert.deepEqual(rows('status').map(r=>r.state),['current','current']);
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
