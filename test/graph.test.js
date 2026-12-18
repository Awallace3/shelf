'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {reportMap,mapBounds}=require('../lib/graph');

test('subprojects nest under all ancestors and distinguish repeated folder names',()=>{
  const docs=['Psi4/intro.html','Psi4/SCF/setup.html','Psi4/SCF/GPU/timing.html','Psi4/DF/GPU/timing.html']
    .map(path=>({path,project:'Psi4'}));
  const {points,projects:[project]}=reportMap(docs,[]);
  assert.deepEqual(points.map(p=>p.group.trail.join('/')),['Psi4','Psi4/SCF','Psi4/SCF/GPU','Psi4/DF/GPU']);
  assert.equal(project.groups.length,4);
  for (const group of project.groups) {
    const parent=group.trail.length===2?project:project.groups.find(g=>g.name===group.trail[1]);
    assert.ok(Math.hypot(group.x-parent.x,group.y-parent.y)+group.r<parent.r);
    for (const point of points)
      assert.equal(Math.hypot(point.x-group.x,point.y-group.y)<group.r,group.ids.includes(point.i));
  }
});

test('all reports have deterministic positions inside disjoint project regions',()=>{
  const docs=Array.from({length:800},(_,i)=>({
    project:'Project '+(i%23),path:`p${i%23}/folder-${i%5}/${i}.html`
  }));
  const edges=docs.slice(1).map((_,from)=>({from,to:from+1}));
  const {points,projects}=reportMap(docs,edges);
  assert.equal(projects.length,23);
  assert.equal(points.length,800);
  const bounds=mapBounds(projects);
  assert.ok(bounds.width>0 && bounds.height>0);
  for (const [k,p] of projects.entries()) {
    for (const q of projects.slice(0,k)) assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>p.r+q.r);
    for (const i of p.ids) {
      const dot=points[i];
      assert.equal(dot.project,p);
      assert.equal(docs[dot.i].project,p.name);
      assert.ok(Math.hypot(dot.x-p.x,dot.y-p.y)<p.r);
      assert.equal(dot.group.label,`folder-${i%5}`);
    }
  }
  assert.deepEqual(points,reportMap(docs,edges).points);
});

test('collections span folders without hiding singleton projects or isolated reports',()=>{
  const docs=[
    {project:'A',path:'a/one.html',collection:'Trial'},
    {project:'A',path:'b/two.html',collection:'Trial'},
    {project:'B',path:'three.html'}
  ];
  const {points,projects}=reportMap(docs,[]);
  assert.equal(points[0].group,points[1].group);
  assert.equal(points[1].group.label,'Trial');
  assert.deepEqual(projects[1].ids,[2]);
  assert.ok(new Set(points.map(p=>[p.x,p.y].join(','))).size===3);
});

test('large flat directories need no interaction to reveal their reports',()=>{
  const docs=Array.from({length:800},(_,i)=>({project:'Runs',path:`runs/${i}.html`}));
  const {points,projects}=reportMap(docs,[]);
  assert.equal(projects.length,1);
  assert.equal(points.length,800);
  assert.ok(points.every(p=>Number.isFinite(p.x+p.y)));
});
