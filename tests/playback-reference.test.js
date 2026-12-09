const test=require('node:test');
const assert=require('node:assert/strict');
const sim=require('../simulator.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);

test('G91 G28 Z0 keeps the intermediate point and returns only Z to machine reference',()=>{
  const r=sim.simulate('G21 G90\nG00 X10 Y20 Z8\nG91 G28 Z0\nG28 Y0',{referenceX:5,referenceY:40,referenceZ:75,machineOriginX:100,machineOriginY:200,machineOriginZ:20});
  assert.equal(r.aborted,false,JSON.stringify(r.messages));
  const zMoves=r.moves.filter(m=>m.line===3),yMoves=r.moves.filter(m=>m.line===4);
  assert.equal(zMoves.length,1);near(zMoves[0].machineEnd.z,75);near(zMoves[0].machineEnd.x,110);near(zMoves[0].machineEnd.y,220);
  assert.equal(yMoves.length,1);near(yMoves[0].machineEnd.y,40);near(yMoves[0].machineEnd.z,75);
});

test('G90 G28 Y0 visits work intermediate before machine reference',()=>{
  const r=sim.simulate('G90 G00 X10 Y20 Z8\nG28 Y0',{machineOriginY:100,referenceY:25});
  assert.equal(r.aborted,false);
  const path=r.moves.filter(m=>m.line===2);assert.equal(path.length,2);
  near(path[0].machineEnd.y,100);near(path[1].machineStart.y,100);near(path[1].machineEnd.y,25);
  near(path[1].machineEnd.x,10);near(path[1].machineEnd.z,8);
});

test('G80 and G28 may share the return block after a canned cycle',()=>{
  const r=sim.simulate('G90 G00 Z5\nG99 G81 X10 R2 Z-2 F100\nG80 G91 G28 Z0',{referenceZ:60});
  assert.equal(r.aborted,false,JSON.stringify(r.messages));
  near(r.moves.at(-1).machineEnd.z,60);
  assert.equal(r.blocks.at(-1).kind,'G28 回參考點');
});

test('G28 cancels effective G43 vector at reference and records two moves',()=>{
  const catalog={tools:[{number:1,type:'endmill',diameter:6,length:50,fluteLength:16,hNumber:1,dNumber:null,label:'T1'}],hOffsets:{1:50},dOffsets:{}};
  const r=sim.simulate('G21 G90\nT1 M06\nG00 Z100\nG43 H1\nG91 G28 Z0',{catalog,machineOriginZ:10,referenceZ:200});
  assert.equal(r.aborted,false,JSON.stringify(r.messages));
  const home=r.moves.at(-1);near(home.machineEnd.z,200);near(home.hOffset,0);near(home.tipMachineEnd.z,150);
  assert.ok(r.messages.some(m=>m.text.includes('取消刀長補正向量')));
});

test('M01 is a playback marker, retains original line and allows later geometry',()=>{
  const r=sim.simulate('G90 G00 X1 (first)\nM01 (inspect tool)\nG00 X2 (continue)');
  assert.equal(r.aborted,false);assert.equal(r.moves.length,2);
  const marker=r.blocks.find(b=>b.optionalStop);assert.equal(marker.line,2);assert.equal(marker.endMove,1);
  assert.equal(r.moves[1].lineNumber,3);assert.equal(r.moves[1].sourceLine,'G00 X2 (continue)');
});

test('invalid G28 forms stop rather than emit an ambiguous route',()=>{
  for(const code of ['G28','G28 G02 X1 I1','G81 R2 Z-1 F100\nG28 X0']){
    const r=sim.simulate(`G90 G00 Z5\n${code}`);assert.equal(r.aborted,true);assert.ok(r.messages.some(m=>m.level==='error'));
  }
});
