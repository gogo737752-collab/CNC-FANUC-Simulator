const test = require('node:test');
const assert = require('node:assert/strict');
const sim = require('../simulator.js');
const geo = require('../cutter-comp.js');
const library = require('../tool-library.js');

const near = (a,b,tol=1e-4) => assert.ok(Math.abs(a-b)<tol, `${a} ≠ ${b}`);
const catalog = (d=3,h=50) => ({tools:[{number:1,type:'endmill',diameter:6,length:50,fluteLength:16,hNumber:1,dNumber:1,label:'T1'}],hOffsets:{1:h},dOffsets:{1:d}});
const run = (body, settings={}) => sim.simulate(`G21 G17 G90\nT1 M06\nS1000 M03\nF100\n${body}\nM30`,{stockX:200,stockY:200,stockZ:20,startX:-10,startY:0,startZ:60,catalog:catalog(),...settings});
const move = (r,line) => r.moves.find(m=>m.command.includes(line));

test('G41/G42 straight center path uses D radius numerically', () => {
  for(const [g,expected] of [[41,3],[42,-3]]){
    const r=run(`G01 G${g} D1 X0\nG01 X20\nG40 G01 X30`);
    assert.equal(r.aborted,false,JSON.stringify(r.messages));
    const contour=move(r,'G01 X20');near(contour.start.y,expected);near(contour.end.y,expected);
    near(contour.programmedStart.y,0);near(contour.programmedEnd.y,0);
    near(r.finalToolCenter.y,0);
  }
});

test('G41 and G42 offset counterclockwise and clockwise arcs', () => {
  for(const [g,arc,expected] of [[41,'G03',7],[42,'G03',13],[41,'G02',13],[42,'G02',7]]){
    const sign=arc==='G03'?-1:1;
    const r=run(`G00 X10 Y${20*sign}\nG01 G${g} D1 X10 Y${10*sign}\nG01 X10 Y0\n${arc} X0 Y${-10*sign} I-10 J0\nG40 G01 X-10 Y${-10*sign}`);
    assert.equal(r.aborted,false,JSON.stringify(r.messages));
    const m=move(r,arc+' X0');for(const p of [m.start,m.end,...m.points.slice(0,1)])near(Math.hypot(p.x,p.y),expected,0.01);
  }
});

test('inside corner trims to line-line intersection', () => {
  const r=run('G41 G01 D1 X0\nG01 X20\nG01 Y20\nG40 G01 Y30');
  assert.equal(r.aborted,false,JSON.stringify(r.messages));
  const a=move(r,'G01 X20'),b=move(r,'G01 Y20');near(a.end.x,17);near(a.end.y,3);near(b.start.x,17);near(b.start.y,3);
});

test('outside line-line corners meet at the offset-line intersection', () => {
  for(const [mode,y,expectedY] of [[41,-20,3],[42,20,-3]]){
    const r=run(`G${mode} G01 D1 X0\nG01 X20\nG01 Y${y}\nG40 G01 Y${y+(y<0?-10:10)}`);
    assert.equal(r.aborted,false,JSON.stringify(r.messages));
    const a=move(r,'G01 X20'),b=move(r,`G01 Y${y}`);
    near(a.end.x,23);near(a.end.y,expectedY);near(b.start.x,23);near(b.start.y,expectedY);
    assert.equal(b.points.length,2);
  }
});

test('line-arc and arc-arc intersection solvers return numeric roots', () => {
  const lc=geo.lineCircle({x:-10,y:0},{x:10,y:0},{x:0,y:0},5);near(lc[0].x,-5);near(lc[1].x,5);
  const cc=geo.circleCircle({x:0,y:0},5,{x:6,y:0},5);near(cc[0].x,3);near(Math.abs(cc[0].y),4);
  const ll=geo.lineLine({x:0,y:0},{x:10,y:0},{x:5,y:-5},{x:5,y:5});near(ll[0].x,5);near(ll[0].y,0);
  const miter=geo.intersectOffsetLines({x:0,y:3},{x:20,y:3},{x:23,y:0},{x:23,y:-20});near(miter.x,23);near(miter.y,3);
  assert.equal(geo.intersectOffsetLines({x:0,y:3},{x:20,y:3},{x:0,y:4},{x:20,y:4}),null);
  const small=geo.intersectOffsetLines({x:0,y:0},{x:0.0001,y:0},{x:0.00005,y:-0.0001},{x:0.00005,y:0.0001});near(small.x,0.00005,1e-9);
});

test('arc-arc inside corner resolves a common center-path junction', () => {
  const first={start:{x:10,y:0,z:0},end:{x:0,y:10,z:0},arc:{center:{x:0,y:0},radius:10,clockwise:false},compMode:41,compRadius:3};
  const second={start:{x:0,y:10,z:0},end:{x:-10,y:20,z:0},arc:{center:{x:-10,y:10},radius:10,clockwise:true},compMode:41,compRadius:3};
  const a=geo.primitive(first),b=geo.primitive(second);
  assert.equal(geo.join(a,b),null);
  near(a.end.x,b.start.x);near(a.end.y,b.start.y);
  near(Math.hypot(a.end.x,a.end.y),7);near(Math.hypot(b.start.x+10,b.start.y-10),13);
});

test('mixed line and arc contour keeps geometric radius', () => {
  const r=run('G00 X-10 Y0\nG41 G01 D1 X0 Y0\nG01 X10 Y0\nG03 X0 Y10 I-10 J0\nG40 G01 X-10 Y10');
  assert.equal(r.aborted,false,JSON.stringify(r.messages));
  const arc=move(r,'G03 X0');near(Math.hypot(arc.end.x,arc.end.y),7,0.01);
  assert.ok(arc.points.length>10);
});

test('lead in, G40 lead out and cancellation reset correction', () => {
  const r=run('G41 G01 D1 X0\nG01 X20\nG40 G01 X30\nG01 X40');
  assert.equal(r.aborted,false,JSON.stringify(r.messages));
  const entry=move(r,'G41 G01');const exit=move(r,'G40 G01');const later=move(r,'G01 X40');
  near(entry.start.x,-10);near(entry.end.y,3);near(exit.end.y,0);near(later.end.y,0);
  assert.equal(later.compensated,false);
});

test('missing D/H, missing tool and unsupported startup fail explicitly', () => {
  const missingD=run('G41 G01 D2 X0\nG01 X20\nG40 G01 X30');assert.equal(missingD.aborted,true);assert.match(missingD.messages.at(-1).text,/D2.*未設定/);
  const missingH=run('G43 H2');assert.equal(missingH.aborted,true);assert.match(missingH.messages.at(-1).text,/H2.*未設定/);
  const missingTool=sim.simulate('G41 G01 D1 X10',{catalog:catalog()});assert.equal(missingTool.aborted,true);assert.match(missingTool.messages.map(m=>m.text).join(' '),/立銑刀/);
  const arcStart=run('G02 G41 D1 X0 Y10 I0 J5');assert.equal(arcStart.aborted,true);
});

test('syntax error during compensation removes unfinished raw tool path', () => {
  const r=run('G41 G01 D1 X0\nG01 X20\nG29 X0');
  assert.equal(r.aborted,true);assert.ok(r.moves.every(m=>!m.compMode));
  near(r.finalPosition.x,-10);
});

test('offset exceeding arc radius and U turn stop misleading path', () => {
  const tiny=run('G00 X2 Y0\nG41 G01 D1 X2 Y-10\nG01 X2 Y0\nG03 X0 Y2 I-2 J0\nG40 G01 X-10 Y2');
  assert.equal(tiny.aborted,true);assert.match(tiny.messages.map(m=>m.text).join(' '),/過切|干涉|交點|翻轉/);
  const u=run('G41 G01 D1 X0\nG01 X10\nG01 X0\nG40 G01 X-10');assert.equal(u.aborted,true);
});

test('near reversal rejects an excessively long outside miter', () => {
  const r=run('G41 G01 D1 X0\nG01 X20\nG01 X0 Y-0.01\nG40 G01 X-10 Y-0.01');
  assert.equal(r.aborted,true);
  assert.match(r.messages.map(m=>m.text).join(' '),/交點距離過長|尖角補正/);
});

test('actual cutter radius greater than D reports possible overcut', () => {
  const small=catalog(2,50);
  const r=run('G41 G01 D1 X0\nG01 X20\nG40 G01 X30',{catalog:small});
  assert.equal(r.aborted,false);assert.match(r.messages.map(m=>m.text).join(' '),/可能過切/);
  near(move(r,'G01 X20').end.y,2);
});

test('G43 and G49 keep programmed, spindle machine and tip work coordinates distinct', () => {
  const r=run('G43 H1\nG01 Z5\nG49',{machineOriginX:100,machineOriginY:200,machineOriginZ:300,startZ:30});
  assert.equal(r.aborted,false,JSON.stringify(r.messages));
  const g43=move(r,'G43 H1'),cut=move(r,'G01 Z5'),g49=move(r,'G49');
  near(g43.programmedEnd.z,30);near(g43.machineEnd.z,380);near(g43.tipEnd.z,30);
  near(cut.programmedEnd.z,5);near(cut.machineEnd.z,355);near(cut.tipEnd.z,5);
  near(g49.programmedEnd.z,5);near(g49.machineEnd.z,305);near(g49.tipEnd.z,-45);
  near(cut.machineEnd.x,90);near(cut.machineEnd.y,200);
});

test('tool library persists physical geometry separately from H/D tables', () => {
  const memory=new Map(),storage={getItem:k=>memory.has(k)?memory.get(k):null,setItem:(k,v)=>memory.set(k,v)};
  const input=catalog(2.75,49.8);input.tools.push({number:2,type:'drill',diameter:4,length:70,fluteLength:30,hNumber:2,dNumber:null,label:'drill'});
  input.tools.push({number:3,type:'chamfer',diameter:8,length:65,fluteLength:10,hNumber:3,dNumber:null,label:'chamfer'});
  library.save(storage,input);const saved=library.load(storage);
  near(saved.tools[0].diameter,6);near(saved.dOffsets[1],2.75);near(saved.hOffsets[1],49.8);
  assert.equal(saved.tools[1].type,'drill');assert.equal(saved.tools[2].type,'chamfer');
  assert.throws(()=>library.normalizeCatalog({...input,dOffsets:{1:'oops'}}),/有限數值/);
  assert.throws(()=>library.normalizeCatalog({...input,hOffsets:{1:1e308}}),/超過/);
});

test('floating precision and degenerate geometry are handled', () => {
  const roots=geo.circleCircle({x:0,y:0},5,{x:10,y:0},5);assert.equal(roots.length,1);near(roots[0].x,5);
  assert.equal(geo.lineCircle({x:-10,y:5+1e-4},{x:10,y:5+1e-4},{x:0,y:0},5).length,0);
  const r=run('G41 G01 D1 X0.1\nG01 X20.1\nG40 G01 X30.1');assert.equal(r.aborted,false);near(move(r,'X20.1').end.y,3);
});
