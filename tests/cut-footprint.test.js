const test=require('node:test');
const assert=require('node:assert/strict');
const {sections}=require('../cut-footprint.js');
const sim=require('../simulator.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);

test('2D footprint excludes rapid and above-surface motion',()=>{
  const r=sim.simulate('G90 G21\nT1 M06\nG00 Z5\nG01 X10 F100\nG01 Z-2\nG01 X20\nG00 X30');
  const all=sections(r.moves);assert.ok(all.length>=2);
  assert.ok(all.every(s=>s.line!==4&&s.line!==7));
  assert.ok(all.some(s=>s.line===6&&s.start.x===10&&s.end.x===20));
});

test('crossing Z0 clips the XY cut footprint at the surface',()=>{
  const move={type:'cut',toolNumber:1,toolType:'endmill',toolDiameter:6,points:[{x:0,y:0},{x:10,y:0}],tipStart:{z:2},tipEnd:{z:-2},line:7};
  const s=sections([move])[0];near(s.start.x,5);near(s.end.x,10);near(s.radius,3);near(s.depth,-2);
});

test('drill produces a point footprint and corrected center uses physical diameter',()=>{
  const drill={type:'cut',toolNumber:2,toolType:'drill',toolDiameter:4,points:[{x:3,y:4},{x:3,y:4}],tipStart:{z:1},tipEnd:{z:-5},line:2};
  const s=sections([drill])[0];near(s.start.x,3);near(s.end.y,4);near(s.radius,2);
  const comp={...drill,toolType:'endmill',toolDiameter:6,points:[{x:0,y:3},{x:10,y:3}],tipStart:{z:-1},tipEnd:{z:-1}};
  near(sections([comp])[0].radius,3);
  assert.equal(sections([comp],0).length,0);
  assert.equal(sections([{...comp,toolType:'chamfer'}]).length,0);
});

test('ball and angled drill make depth-dependent footprints',()=>{
  const base={type:'cut',toolNumber:2,toolDiameter:6,points:[{x:3,y:4},{x:3,y:4}],tipStart:{z:1},tipEnd:{z:-1},line:2};
  const ball=sections([{...base,toolType:'ball'}])[0];
  near(ball.radius,Math.sqrt(5));
  const drill90=sections([{...base,toolType:'drill',toolTipAngle:90}])[0];
  near(drill90.radius,1);
  const drill118=sections([{...base,toolType:'drill',toolTipAngle:118}])[0];
  assert.ok(drill118.radius>drill90.radius);
  near(sections([{...base,toolType:'ball',tipEnd:{z:-4}}])[0].radius,3);
});
