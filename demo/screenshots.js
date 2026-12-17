'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

// Exercise the same local files a reader opens after extracting the demo.
async function capture() {
  const {default:puppeteer} = await import('puppeteer-core');
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => {
      if (!/^(file|data|blob):/.test(r.url())) errors.push(r.url());
    });
    await page.setOfflineMode(true);
    await page.setViewport({width:1350, height:900});
    const url = file => pathToFileURL(path.join(__dirname,'psi4',file)).href;
    async function shot(name, target=page) {
      await page.mouse.move(0,0);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      });
      await target.screenshot({path:path.join(__dirname,'../docs',name+'.png')});
    }

    await page.goto(url('shelf.html'));
    await page.waitForSelector('article');
    const reports = await page.$$eval('article .heading', nodes => nodes.map(n => n.href));
    assert.equal(reports.length,9);
    assert(reports.includes(url('cdk2.html')));
    await shot('library');
    await page.click('#graph');
    await page.$eval('#dots [aria-label="DFHelper · Inside the sparse transform"]',dot => dot.focus());
    await page.keyboard.press('Enter');
    await page.waitForSelector('#dots .selected');
    await shot('idea-graph');

    for (const report of reports) {
      await page.goto(report);
      assert.equal(await page.$('.katex-error'),null,report);
      if (report === url('cdk2.html')) {
        await page.waitForSelector('#shell:not(:empty)');
        await page.click('[data-layout="split"]');
        await page.waitForSelector('#C canvas',{visible:true});
        await shot('cdk2',await page.$('#viewer'));
        await page.click('[data-name="C14"]');
        assert.match(await page.$eval('#picked',n => n.textContent),/C14/);
        const stub = await page.evaluateOnNewDocument(() => {
          const original = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function(type,...args) {
            return type.includes('webgl') ? null : original.call(this,type,...args);
          };
        });
        await page.reload();
        await page.waitForSelector('#shell a[href="#offsets"]');
        assert.equal(await page.$$eval('#offset details[open] td',cells => cells.length),48);
        await page.removeScriptToEvaluateOnNewDocument(stub.identifier);
      }
    }
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
  }
}
capture().catch(e => { console.error(e); process.exitCode=1; });
