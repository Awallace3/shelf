'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const http=require('node:http');
const {build}=require('../lib/catalog');
const create=require('../lib/new');

async function test() {
  const {default:puppeteer}=await import('puppeteer-core');
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'shelf-browser-'));
  const browser=await puppeteer.launch({executablePath:process.env.CHROME || '/usr/bin/google-chrome',
    args:process.env.CHROME_NO_SANDBOX?['--no-sandbox']:[]});
  const files=new Map();
  const server=http.createServer((req,res)=>{
    if (!files.has(req.url)) {res.writeHead(204);res.end();return;}
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end(files.get(req.url));
  });
  try {
    fs.cpSync(path.join(__dirname,'../examples'),temp,{recursive:true});
    build(temp);
    create(temp,'trial.html');
    const read=file=>fs.readFileSync(path.join(temp,file),'utf8');
    files.set('/',read('shelf.html'));
    files.set('/trial',read('trial.html'));
    const context=Array.from({length:20},(_,i)=>`# line ${i+1}`).join('\n')+'\n';
    files.set('/fold',read('trial.html').replaceAll('>def f(x',`>${context}def f(x`).replace('data-hl="11"','data-hl="31"'));
    files.set('/inline',read('trial.html').replace('id="pane-demo"','id="pane-demo" data-display="inline"'));
    if (process.env.PERSONAL_TEMPLATE) files.set('/personal',fs.readFileSync(process.env.PERSONAL_TEMPLATE,'utf8'));
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
    const url='http://127.0.0.1:'+server.address().port;
    const page=await browser.newPage(), errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
    page.on('request',r=>{if(!r.url().startsWith(url) && !r.url().startsWith('data:')) errors.push(r.url());});
    page.setDefaultTimeout(6000);
    const shot=async name=>{
      if (process.env.SCREENSHOTS) await page.screenshot({path:path.join(process.env.SCREENSHOTS,name+'.png')});
    };
    await page.setViewport({width:1260,height:820});
    await page.goto(url);
    await page.waitForSelector('article');
    await shot('library');
    await page.select('#outcome','negative');
    await page.waitForFunction('document.querySelectorAll("article").length===3');
    assert.equal(await page.$$eval('.finding .positive',els=>els.length),0);
    await page.click('#clear');
    await page.click('#theme');
    await page.click('#graph');
    await page.waitForSelector('#map[open] circle');
    await shot('graph');
    await page.click('#similar');
    await page.click('#plus');
    await page.click('#fit');
    await page.click('#info button');
    await page.keyboard.press('Escape');
    assert.equal(await page.$('#map[open]'),null);
    await page.setViewport({width:420,height:850});
    await page.click('#graph');
    await shot('graph-phone');
    for (const route of ['/trial','/fold',...(files.has('/personal')?['/personal']:[])]) {
      if (route==='/personal') {
        // Test the user's template with the same local assets as the packaged one.
        const assets=files.get('/trial').split('</script>')[0];
        const rendered=files.get('/trial').slice(assets.length+'</script>'.length).split('<script type="application/json" id="shelf-metadata">')[0];
        files.set(route,files.get(route).replace(/<link rel="stylesheet"[\s\S]*?(?=<style>)/,()=>rendered));
      }
      await page.goto(url+route);
      assert.equal(await page.$('dialog[open]'),null);
      await page.waitForSelector('.katex');
      assert.equal(await page.$('.katex-error'),null);
      await page.click('#menuBtn');
      await page.waitForFunction('Math.abs(document.querySelector("#toc").getBoundingClientRect().left)<1');
      await shot('drawer');
      await page.click('#tocNav a');
      await page.click('.code-open');
      await page.waitForSelector('dialog[open] .body table');
      assert.equal(await page.$eval('.codepane',n=>n.dataset.view),'unified');
      await shot('diff-phone');
      await page.keyboard.press('Escape');
      assert(await page.$('.code-open:focus'));
      await page.click('[data-line="11"]');
      assert.equal(await page.$eval('tr.flash .ln',n=>n.textContent),'11');
      await page.click('.close-code');
    }
    await page.setViewport({width:1260,height:820});
    await page.goto(url+'/trial');
    await page.click('.code-open');
    await page.waitForSelector('.split');
    await shot('diff');
    await page.click('[data-m="unified"]');
    await page.click('.wrapb');
    await page.click('.close-code');
    await page.goto(url+'/inline');
    await page.click('.codepane .expand');
    await page.waitForSelector('.codepane.expanded');
    await page.keyboard.press('Escape');
    assert.equal(await page.$('.codepane.expanded'),null);
    assert.deepEqual(errors,[]);
    console.log('Library, graph, offline math, modal, folded line and inline checks passed.');
  } finally {
    server.close();
    await browser.close();
    fs.rmSync(temp,{recursive:true,force:true});
  }
}
test().catch(err=>{console.error(err);process.exitCode=1;});
