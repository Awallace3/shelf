'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createInterface}=require('node:readline');
const {init}=require('./workspace');
const {build}=require('./catalog');
const create=require('./new');
const meta=require('./meta');

module.exports=async function start(root) {
  if (fs.existsSync(root)) throw Error('Choose a new directory for shelf start. For an existing library use shelf new.');
  const rl=createInterface({input:process.stdin,output:process.stderr});
  const lines=rl[Symbol.asyncIterator]();
  async function ask(prompt,choices) {
    for (;;) {
      process.stderr.write(prompt+' ');
      const {value,done}=await lines.next();
      if (done) throw Error('Cancelled. No library created.');
      const text=value.trim();
      if (choices?choices.includes(text):text) return text;
      process.stderr.write(choices?'Choose a listed outcome or press Enter.\n':'Enter a nonempty answer.\n');
    }
  }
  let library,title,result,outcome;
  try {
    library=await ask('Library name:');
    title=await ask('First report title:');
    result=await ask('One result (include baseline, units and conditions):');
    outcome=await ask('Outcome (positive, negative, inconclusive, or Enter to leave unclassified):',
      ['positive','negative','inconclusive','']);
  } finally { rl.close(); }
  fs.mkdirSync(root);
  try {
    init(root,library);
    create(root,'first.html',title,{clean:true,result});
    if (outcome) meta(root,'first.html',{set:JSON.stringify({findings:[{section:'results',outcome,claim:result}]})});
    build(root);
  } catch (e) {
    fs.rmSync(root,{force:true,recursive:true});
    throw e;
  }
  console.log(`Open ${path.join(root,'shelf.html')}\nIn that folder, try: shelf search${outcome?' --outcome '+outcome:''}\nEdit first.html and its shelf-metadata, then run shelf build.`);
};
