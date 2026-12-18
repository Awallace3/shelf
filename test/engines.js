'use strict';
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {firefox,webkit}=require('playwright');
const {serve,demoRoot}=require('../lib/workspace');

async function smoke(engine,url) {
  const browser=await engine.launch();
  try {
    const page=await browser.newPage();
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',e=>errors.push(page.url()+': '+e.message));
    await page.goto(url);
    await page.waitForSelector('article');
    assert.equal(await page.locator('article').count(),9);
    await page.fill('#q','pr:Awallace3/psi4#76');
    await page.selectOption('#outcome','negative');
    await page.waitForFunction(()=>document.querySelectorAll('article').length===2);
    await page.click('#export');
    await page.click('#selection-all');
    await page.click('#selection-next');
    assert.equal(await page.locator('#selection-list input:checked').count(),2);
    await page.keyboard.type('Trade-offs / DFHelper');
    assert.equal(await page.inputValue('#selection-title'),'Trade-offs / DFHelper');
    await page.keyboard.press('Escape');
    await page.click('#graph');
    assert.equal(await page.locator('#dots circle').count(),2);
    await page.keyboard.press('Escape');
    await page.click('a[href="./dfhelper.html#cost"]');
    await page.waitForSelector('#cost');
    await page.click('[data-line="71"]');
    await page.waitForSelector('dialog[open] tr.flash');
    for (const width of [390,1280,390]) {
      await page.setViewportSize({width,height:844});
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      await page.waitForFunction(()=>[...document.querySelectorAll('svg.chart')].every(svg=>
        svg.viewBox.baseVal.width===Math.max(285,svg.clientWidth)));
    }
    await page.goto(url);
    await page.click('#menu');
    await page.click('#dismiss');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log(`${engine.name()} passed`);
  } finally { await browser.close(); }
}

async function main() {
  const server=serve(demoRoot,0);
  try {
    await once(server,'listening');
    for (const engine of [firefox,webkit]) await smoke(engine,`http://127.0.0.1:${server.address().port}/`);
  } finally { server.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
