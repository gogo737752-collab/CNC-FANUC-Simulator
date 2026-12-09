'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sim = require('../simulator.js');
const {createRegistry} = require('../extensions.js');

const prefix = 'G21 G17 G90\nT1 M6\nS1000 M3\nG00 Z5\n';
const run = (body, setup) => sim.simulate(prefix + body, setup);
const errors = r => r.messages.filter(m => m.level === 'error');
const warnings = r => r.messages.filter(m => m.level === 'warn');
const length = points => points.slice(1).reduce((n,p,i)=>n+Math.hypot(p.x-points[i].x,p.y-points[i].y),0);

test('G90 absolute and G91 incremental coordinates', () => {
  const r = run('G00 X10 Y5\nG91 G01 X2 Y-3 F100\nG90 G01 X1 Y1');
  assert.equal(r.aborted,false);
  assert.deepEqual(r.finalPosition,{x:1,y:1,z:5});
  assert.deepEqual(r.moves.at(-2).end,{x:12,y:2,z:5});
});
test('G20 inch and G21 millimeter conversion', () => {
  const r = run('G20 G00 X1 Y0.5\nG91 G01 X0.5 F10\nG21 G90 G01 X10');
  assert.equal(r.finalPosition.x,10);
  assert.equal(r.moves.at(-2).end.x,38.1);
  assert.equal(r.moves.at(-2).end.y,12.7);
});
test('straight line and I/J arc end at programmed coordinates', () => {
  const r = run('G00 X10 Y0\nG01 Z-1 F100\nG03 X0 Y10 I-10 J0');
  assert.equal(r.aborted,false);
  assert.deepEqual(r.finalPosition,{x:0,y:10,z:-1});
  assert(r.moves.at(-1).points.length>20);
});
test('I/J-only G02 and G03 create complete circles', () => {
  for(const g of [2,3]){
    const r=run(`G00 X10 Y0\nG01 Z-1 F100\nG0${g} I-10 J0`);
    assert.equal(r.aborted,false);
    const arc=r.moves.at(-1);
    assert.deepEqual(arc.start,arc.end);
    assert(Math.abs(length(arc.points)-2*Math.PI*10)<0.1);
    assert(arc.points.some(p=>p.x<-9.9));
  }
});
test('positive R chooses short arc and negative R chooses long arc', () => {
  const short=run('G00 X10 Y0\nG01 Z-1 F100\nG03 X0 Y10 R10').moves.at(-1);
  const long=run('G00 X10 Y0\nG01 Z-1 F100\nG03 X0 Y10 R-10').moves.at(-1);
  assert(Math.abs(length(short.points)-Math.PI*5)<0.1);
  assert(Math.abs(length(long.points)-Math.PI*15)<0.1);
});
test('R full circle and geometrically impossible arcs stop subsequent path', () => {
  for(const arc of ['G02 R10','G03 X20 R3']){
    const r=run(`G00 X10 Y0\nG01 Z-1 F100\n${arc}\nG01 X30`);
    assert.equal(r.aborted,true);
    assert.equal(r.finalPosition.x,10);
    assert(errors(r).length>0);
  }
});
test('G90 cycle uses absolute R/Z, G99 returns R and G98 returns initial level', () => {
  const r=run('G99 G81 X1 Y2 R2 Z-4 F100\nX3\nG98 X5\nG80');
  assert.equal(r.aborted,false);
  assert.deepEqual(r.moves.filter(m=>m.type==='cut').map(m=>m.end.z),[-4,-4,-4]);
  assert.deepEqual(r.moves.filter(m=>m.type==='cut').map(m=>m.start.z),[2,2,2]);
  assert.equal(r.moves.at(-1).end.z,5);
  assert.equal(r.moves.filter(m=>m.line===5).at(-1).end.z,2);
});
test('G91 cycle R is relative to initial level and Z relative to R', () => {
  const r=run('G91 G99 G81 X10 R-3 Z-4 F100\nX10\nG98 X10');
  assert.equal(r.aborted,false);
  const cuts=r.moves.filter(m=>m.type==='cut');
  assert.deepEqual(cuts.map(m=>m.start.z),[2,2,2]);
  assert.deepEqual(cuts.map(m=>m.end.z),[-2,-2,-2]);
  assert.equal(r.finalPosition.x,30);
  assert.equal(r.finalPosition.z,5);
});
test('G81 rejects missing depth and R above Z requirement', () => {
  for(const code of ['G81 X1 R2 F100','G81 X1 R2 Z3 F100']){
    const r=run(code+'\nG00 X20');
    assert.equal(r.aborted,true);
    assert(errors(r).length>0);
    assert.equal(r.finalPosition.x,0);
  }
});
test('G83 positive Q pecks, R retract and controller d reapproach', () => {
  const r=run('G99 G83 X1 R2 Z-8 Q3 F100\nG80',{g83Clearance:1});
  assert.equal(r.aborted,false);
  const cuts=r.moves.filter(m=>m.type==='cut');
  assert.deepEqual(cuts.map(m=>m.end.z),[-1,-4,-7,-8]);
  assert.deepEqual(cuts.map(m=>m.start.z),[2,0,-3,-6]);
  assert.equal(r.finalPosition.z,2);
});
test('G83 rejects zero or negative Q and excessive pecks', () => {
  for(const code of ['G83 X1 R2 Z-8 Q0 F100','G83 X1 R2 Z-8 Q-1 F100','G83 X1 R2 Z-8 Q0.001 F100']){
    const r=run(code);
    assert.equal(r.aborted,true);
    assert(errors(r).length>0);
  }
});
test('unsupported G and M codes are explicit errors and stop later moves', () => {
  for(const command of ['G29 X0','M98 P1234','G41 D1 X2','G43 H1 Z2']){
    const r=run('G00 X3\n'+command+'\nG01 X9 F100');
    assert.equal(r.aborted,true);
    assert.equal(r.finalPosition.x,3);
    assert(errors(r).some(m=>/未支援/.test(m.text)));
  }
});
test('serious syntax and duplicate addresses stop before motion', () => {
  for(const command of ['G01 X1 Y','G01 X1 X2 F100','G01 X2 (unterminated','G90 G91 G01 X2 F100']){
    const r=run(command+'\nG01 X10 F100');
    assert.equal(r.aborted,true);
    assert.equal(r.finalPosition.x,0);
  }
});
test('rapid line crossing stock is found even with endpoints outside', () => {
  const r=run('G00 X-10\nG01 Z-1 F100\nG00 X10',{stockX:10,stockY:10,stockZ:5,toolD:2});
  assert(warnings(r).some(m=>m.line===7&&m.text.includes('掃掠')));
});
test('tool radius detects near miss of centerline', () => {
  const r=run('G00 X-10 Y6\nG01 Z-1 F100\nG00 X10',{stockX:10,stockY:10,stockZ:5,toolD:4});
  assert(warnings(r).some(m=>m.line===7&&m.text.includes('掃掠')));
});
test('arc interior crossing stock below bottom is detected', () => {
  const r=run('G00 X10 Y0\nG01 Z-6 F100\nG03 X-10 Y0 I-10 J0',{stockX:4,stockY:2,stockZ:5,originY:10,toolD:2});
  assert(r.moves.at(-1).points.some(p=>p.y>9.9));
  assert(warnings(r).some(m=>m.line===7&&m.text.includes('底面')));
});
test('rapid below the stock bottom is reported', () => {
  const r=run('G00 X0\nG01 Z-20 F100',{stockZ:16});
  assert(warnings(r).some(m=>m.text.includes('底面')));
});
test('cutting without spindle or active tool is warned', () => {
  const r=sim.simulate('G21 G90\nG00 Z5\nG01 Z-1 F100');
  assert(warnings(r).some(m=>m.text.includes('主軸')));
  assert(warnings(r).some(m=>m.text.includes('刀具')));
});
test('invalid feed blocks motion and unusually high feed is warned', () => {
  for(const code of ['G01 Z-1','G01 Z-1 F0','G01 Z-1 F-1']){
    const r=run(code);
    assert.equal(r.aborted,true);
  }
  assert(warnings(run('G01 Z-1 F20000')).some(m=>m.text.includes('10000')));
});
test('invalid stock, tool and clearance inputs do not silently fall back', () => {
  for(const setup of [{stockX:0},{stockY:''},{stockZ:-1},{toolD:0},{originX:'abc'},{g83Clearance:-1}]){
    const r=run('G01 X1 F100',setup);
    assert.equal(r.aborted,true);
    assert.equal(r.moves.length,0);
    assert(errors(r).length>0);
  }
});
test('bundled teaching example remains parseable without warnings', () => {
  const app=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
  const match=app.match(/const example = `([\s\S]*?)`;/);
  assert(match);
  const r=sim.simulate(match[1]);
  assert.equal(r.aborted,false);
  assert.equal(errors(r).length,0);
  assert.equal(warnings(r).length,0);
  assert(r.moves.length>10);
  assert.deepEqual(r.finalPosition,{x:0,y:0,z:15});
});
test('future extension interfaces start without claimed capabilities', () => {
  const registry=createRegistry();
  assert.deepEqual(registry.capabilities(),{cutterCompensation:false,toolLengthCompensation:false,toolLibrary:false,materialRemoval3D:false});
  assert.equal(registry.get('materialRemoval3D'),null);
  assert.throws(()=>registry.register('materialRemoval3D',{}),TypeError);
});
