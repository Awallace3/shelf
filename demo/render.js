'use strict';
const fs = require('node:fs');
const path = require('node:path');
const reports = require('./reports');
const {highlightAssets} = require('../lib/new');
const template = fs.readFileSync(path.join(__dirname,'../skills/docs-html/template.html'),'utf8');
const json = data => JSON.stringify(data,null,2).replaceAll('<','\\u003c');
const comparison = `<div class="codepane" id="memo" data-path="example.py" data-lang="python"
  data-change="modified" data-before-label="No cache" data-before-rev="illustration A"
  data-after-label="Unbounded cache" data-after-rev="illustration B" data-start="10" data-hl="12">
<script type="text/plain" class="before">def lookup(query):
    return search(query)
</script>
<script type="text/plain" class="after">def lookup(query):
    if query not in results:
        results[query] = search(query)
    return results[query]
</script>
</div>`;

function section({id,heading,claim,chart,caption,text,diff},i) {
  return `<h2 id="${id}" data-summary="${claim}">${i+1} · ${heading}</h2>
<div class="fig" id="fig-${id}">
  <div class="fig-head"><span class="t">${chart.title} (${chart.unit})</span>
    <span class="tag illustrative">illustrative</span><button class="expand" type="button">⤢ Expand</button>
  </div>
  <div class="legend"></div>
  <svg class="chart" role="img" aria-label="${claim}"></svg>
  <p class="cap">${caption}</p>
  <details class="data"><summary>Data</summary><div class="tablewrap"></div></details>
</div>
<p>${text}</p>${diff?'\n'+comparison:''}`;
}

// This function runs inside the docs-html template, including for local file:// URLs.
function figures() {
  for (const [id,{unit,rows,reference,label}] of Object.entries(DATA)) {
    const fig = document.getElementById('fig-'+id);
    const svg = $('svg.chart',fig);
    const legend = $('.legend',fig);
    const ref = `${label}: ${reference} ${unit}`;
    table($('.tablewrap',fig),['Variant',`Value (${unit})`,`${label} (${unit})`],
      rows.map(([name,value])=>[name,value,reference]),String);
    function draw() {
      const accent=css('--s1'), rule=css('--s4');
      legend.innerHTML=`<span><i class="sw" style="background:${accent}"></i>Variant</span>
        <span>${swatchSvg({color:rule,dash:'5 4'})}${ref}</span>`;
      const width=Math.max(300,Math.round(svg.clientWidth)), left=width<480?89:125;
      const height=rows.length*52+44, base=height-30;
      const step=Math.ceil(Math.max(reference,...rows.map(r=>r[1]))/40)*10;
      const x=value=>left+(width-left-65)*value/(step*4);
      svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
      let marks='';
      for(let i=0;i<=4;i++) {
        const pos=x(i*step);
        marks+=`<line class="gridline" x1="${pos}" x2="${pos}" y1="8" y2="${base}"/>
          <text x="${pos}" y="${base+20}" text-anchor="middle">${i*step}</text>`;
      }
      rows.forEach(([name,value],i)=>{
        const y=33+i*52;
        const gap=x(reference)-x(value);
        const labelX=(gap>0 && gap<62 ? x(reference) : x(value))+7;
        marks+=`<g data-mark="${i}" tabindex="0" aria-label="${name}: ${value} ${unit}">
          <text x="${left-10}" y="${y+5}" text-anchor="end" style="fill:var(--text-secondary)">${name}</text>
          <rect x="${left}" y="${y-12}" width="${x(value)-left}" height="24" rx="3" fill="${accent}"/>
          <text x="${labelX}" y="${y+5}" style="fill:var(--text-primary);font-weight:600">${value} ${unit}</text></g>`;
      });
      svg.innerHTML=marks+`<line x1="${x(reference)}" x2="${x(reference)}" y1="5" y2="${base}"
        stroke="${rule}" stroke-width="2" stroke-dasharray="5 4" pointer-events="none"/>`;
      for (const g of $$('[data-mark]',svg)) {
        const [name,value]=rows[g.dataset.mark], change=value-reference;
        const show=e=>tip(e,`<b>${name}: ${value} ${unit}</b><br>${change>0?'+':''}${change} ${unit} vs ${label.toLowerCase()}`);
        g.onmousemove=g.onclick=show;
        g.onfocus=()=>{const box=g.getBoundingClientRect();show({clientX:box.left,clientY:box.top});};
        g.onblur=g.onmouseleave=()=>tip();
      }
    }
    draw();
    new ResizeObserver(draw).observe(svg);
    window.addEventListener('themechange',draw);
  }
}

function render({title,project,created,tags,related=[],sections}) {
  const findings=sections.filter(s=>s.outcome).map(({id:section,outcome,claim})=>({section,outcome,claim}));
  const data=Object.fromEntries(sections.map(s=>[s.id,s.chart]));
  const body=sections.map(section).join('\n\n')+`

<h2 id="glossary" data-summary="Definitions and units for this synthetic request replay.">Glossary</h2>
<dl class="gloss">
  <dt data-g="tail" data-match="95th percentile|tail latency">95th percentile</dt><dd>Response time at or below which 95% of requests finish.</dd>
  <dt data-g="ms" data-match="ms">ms</dt><dd>Milliseconds, the unit of response time.</dd>${sections.some(s=>s.chart.unit==='MB')?`
  <dt data-g="mb" data-match="MB">MB</dt><dd>Megabytes, the unit of peak memory use.</dd>`:''}
  <dt data-g="replay" data-match="replay|Replay">Replay</dt><dd>Running a recorded sequence of requests against each variant.</dd>
</dl>
<footer>SHELF · Synthetic retrieval study · demo/reports.js · ${created}</footer>`;
  // None of these reports need math; only the comparison needs highlighting.
  const assets=sections.some(s=>s.diff) ? highlightAssets() : '';
  return template
    .replace(/<!-- shelf:sections -->[\s\S]*?<!-- \/shelf:sections -->/,()=>body)
    .replace(/\/\* shelf:plot \*\/[\s\S]*?\/\* \/shelf:plot \*\//,()=>`(${figures})();`)
    .replace(/(<script type="application\/json" id="shelf-metadata">)[\s\S]*?<\/script>/,(_,start)=>
      start+json({project,created,tags,findings,related})+'</script>')
    .replace('{"demo": []}',()=>json(data))
    .replace('<title>TOPIC · YYYY-MM-DD</title>',`<title>${title}</title>`)
    .replace('<p class="sub">','<p class="sub"><a href="shelf.html">← SHELF</a> · ')
    .replaceAll('TOPIC',title).replaceAll('PROJECT',project).replaceAll('YYYY-MM-DD',created)
    .replace(/<!-- shelf:assets -->[\s\S]*?<!-- \/shelf:assets -->/,()=>`<!-- Generated by demo/render.js -->\n${assets}`);
}

for (const report of reports) {
  const dest=path.join(__dirname,'../examples',report.file);
  const html=render(report);
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(dest,'utf8')!==html) throw Error(`${report.file} is stale. Run npm run demo:synthetic.`);
  } else fs.writeFileSync(dest,html);
}
