'use strict';

// Insert just the report-specific content into the common offline template.
// Example values are deliberately unclassified, never evidence in the index.
function figure(title,control,caption) {
  return `<div class="fig" id="comparison">
  <div class="fig-head"><span class="t">${title}</span><span class="tag illustrative">illustrative</span>
    <button class="expand" type="button">⤢ Expand</button></div>
  <div class="controls">${control}</div>
  <div class="legend"></div>
  <svg class="chart" id="plot" viewBox="0 0 880 340" role="img" aria-label="${title}"></svg>
  <p class="cap">${caption}</p>
  <details class="data"><summary>Data</summary><div class="tablewrap" id="values"></div></details>
</div>`;
}

const starters={
  experiment:{
    sections:`<h2 id="question">Question and decision rule</h2>
<p>State the hypothesis, primary endpoint and threshold before inspecting the results.</p>
<h2 id="results">Paired results</h2>
${figure('Paired response by run','<label><input type="checkbox" id="difference"> Show treatment minus control</label>',
    'Each pair shares a run ID. Replace both series with observations in the same units.')}
<h2 id="limits">Uncertainty and limitations</h2>
<p>Describe the controls, independent replicates, exclusions and plausible alternative explanations.</p>`,
    data:{pairs:[[1,6,8],[2,9,8],[3,7,10],[4,8,11]]},
    plot:`function draw() {
  const delta=$('#difference').checked;
  const rows=DATA.pairs.map(([id,a,b])=>[id,a,b,b-a]);
  const columns=['Run','Control','Treatment','Difference'];
  const series=(delta?[3]:[1,2]).map(i=>({name:columns[i],color:css('--s'+i),pts:rows.map(r=>[r[0],r[i]])}));
  lineChart($('#plot'),series,{xlab:'Run',ylab:delta?'Difference':'Response'});
  table($('#values'),columns,rows);
}
$('#difference').onchange=draw;`
  },
  benchmark:{
    sections:`<h2 id="setup">Comparison protocol</h2>
<p>Identify both revisions, hardware, dataset, warm-up, repetitions and aggregation rule.</p>
<h2 id="results">Runtime and memory</h2>
${figure('Baseline vs candidate','<label>Metric <select id="metric"><option>Wall time (s)</option><option>Peak RSS (GiB)</option></select></label>',
    'Switch metrics to inspect the cost of a speedup. Lower is better for both.')}
<h2 id="correctness">Correctness and trade-offs</h2>
<p>Report the reference output, tolerance and any regression before recommending a change.</p>`,
    data:{sizes:[100,200,400,800],seconds:[[2,6,17,52],[2,4,10,32]],gib:[[1,2,4,8],[2,3,6,12]]},
    plot:`function draw() {
  const metric=$('#metric'), values=metric.selectedIndex?DATA.gib:DATA.seconds;
  const series=values.map((ys,i)=>({name:i?'Candidate':'Baseline',color:css('--s'+(i+1)),pts:DATA.sizes.map((x,j)=>[x,ys[j]])}));
  const unit=metric.value;
  lineChart($('#plot'),series,{xlab:'Problem size',ylab:unit});
  table($('#values'),['Size','Baseline · '+unit,'Candidate · '+unit],DATA.sizes.map((x,i)=>[x,values[0][i],values[1][i]]));
}
$('#metric').onchange=draw;`
  },
  math:{
    sections:`<h2 id="model">Exponential decay</h2>
<div class="eq">$$y(t) = y_0 e^{-kt}, \\qquad t_{1/2}=\\frac{\\ln 2}{k}$$</div>
<p>For a positive rate k, doubling the rate halves the time needed to reach half the initial value.</p>
<h2 id="limits">Explore the rate</h2>
${figure('Fraction remaining','<label>Rate k (s⁻¹) <input type="range" id="rate" min="0.1" max="2" step="0.1" value="0.5"></label> <output for="rate" id="half"></output>',
    'The curve is calculated from the equation, not a fitted measurement.')}
<h2 id="glossary">Notation</h2>
<dl class="gloss"><dt>\\(y_0\\)</dt><dd>Initial amount, nonzero.</dd><dt>\\(k\\)</dt><dd>Constant decay rate in inverse seconds.</dd><dt>\\(t\\)</dt><dd>Elapsed time in seconds.</dd></dl>`,
    plot:`function draw() {
  const k=Number($('#rate').value);
  $('#half').textContent=k.toFixed(1)+' · half-life '+(Math.LN2/k).toFixed(2)+' s';
  const pts=Array.from({length:41},(_,i)=>[i/4,Math.exp(-k*i/4)]);
  lineChart($('#plot'),[{name:'y / y₀',color:css('--s1'),pts}],{xlab:'Time (s)',ylab:'Fraction'});
  table($('#values'),['Time (s)','Fraction'],pts);
}
$('#rate').oninput=draw;`
  },
  'code-review':{
    sections:`<h2 id="decision">Decision and rationale</h2>
<p>The illustrative guard at <a href="#guard" data-pane="guard" data-line="2">L2</a> makes the empty-input policy explicit. Replace the example with exact source and revision IDs.</p>
<div class="codepane" id="guard" data-lang="python" data-path="example.py" data-change="modified"
  data-before-rev="example-before" data-after-rev="example-after" data-start-before="1" data-start="1" data-hl="2-3">
<script type="text/plain" class="before">def mean(values):
    return sum(values) / len(values)
</script>
<script type="text/plain" class="after">def mean(values):
    if not values:
        raise ValueError("empty input")
    return sum(values) / len(values)
</script>
</div>
<h2 id="validation">Regression tests</h2>
<p>List the failing case, expected behavior, test commands and observed results.</p>
<h2 id="risks">Compatibility and risks</h2>
<p>Which callers rely on the old behavior? State what was not tested.</p>`
  }
};

module.exports=function starter(template,name) {
  if (name!==undefined && !Object.hasOwn(starters,name)) throw Error('Choose --template '+Object.keys(starters).join(', '));
  const {sections,data={},plot}=starters[name]||{};
  const body=name===undefined?`<h2 id="results" data-summary="">Results</h2>
<p><!-- shelf:result --></p>
<footer>PROJECT · YYYY-MM-DD</footer>`:`<p class="cap">Illustrative starter · replace examples and provenance before sharing.</p>
${sections}
<footer>PROJECT · YYYY-MM-DD · Add inputs and source revision.</footer>`;
  return template
    .replace(/<!-- shelf:sections -->[\s\S]*?<!-- \/shelf:sections -->/,()=>body)
    .replace(/\/\* shelf:plot \*\/[\s\S]*?\/\* \/shelf:plot \*\//,()=>plot?`${plot}\nwindow.addEventListener('themechange',draw);\ndraw();`:'')
    .replace('{"demo": []}',()=>JSON.stringify(data))
    .replace('"findings":[],','');
};
